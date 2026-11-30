import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { Chips } from "../../components/filtros";
import { fmtCantidad } from "../../lib/format";
import { enfocaSolo } from "../../lib/nutricion/foco";
import { recetasActivas } from "../../lib/recetas/donde";
import { insumosSinStock } from "../../lib/rubro";
import { contiene } from "../../lib/texto";
import { useAuth } from "../../store/AuthContext";
import type { ArticuloMovimiento } from "../../types";

/** «Todo · Insumos · Productos», para no recorrer la lista mezclada (30-nov). */
type Tipo = "todo" | "insumos" | "productos";

const OPC_TIPO = [
  ["todo", "Todo"],
  ["insumos", "Insumos"],
  ["productos", "Productos"],
] as const satisfies readonly (readonly [Tipo, string])[];

/** Cómo se nombra lo que se está mirando, para decir que no hay. */
const NOMBRE_TIPO: Record<Tipo, string> = { todo: "artículo", insumos: "insumo", productos: "producto" };

/**
 * Elegir un artículo escribiendo, en vez de recorrer un desplegable.
 *
 * El desplegable de siempre listaba el catálogo entero por orden alfabético
 * —bebidas, insumos y platos mezclados— y encontrar "Coca Cola 2L" entre ocho
 * Coca Colas era leer la lista de arriba abajo. Acá se escribe y la lista se
 * achica: cada palabra cuenta por separado ("coca 2" encuentra "Coca Cola 2L")
 * y no importan las tildes ni las mayúsculas.
 *
 * Tocar el campo vacío (o la flecha abajo) muestra todo, como el desplegable:
 * quien no sabe cómo se llama algo todavía puede recorrer la lista.
 *
 * La lista va DEBAJO del campo y no flotando encima del formulario: este
 * buscador vive al pie de un modal que se desplaza, y una lista flotante
 * quedaba cortada por el borde del modal.
 *
 * Cuando la lista trae insumos Y productos, arriba van tres botones para ver
 * de a uno; el elegido se queda mientras se cargan varios. En un negocio sin
 * insumos no aparecen.
 */
export default function ElegirArticulo({
  articulos,
  onElegir,
  bloqueado,
  autoFocus,
  placeholder = "Buscá el artículo para agregarlo…",
}: {
  articulos: ArticuloMovimiento[];
  onElegir: (articulo: ArticuloMovimiento) => void;
  /** Por qué todavía no se puede elegir ("Elegí primero un almacén…"). */
  bloqueado?: string;
  autoFocus?: boolean;
  /** Lo que dice el campo vacío. Sin esto, el de Movimientos. La merma (29-nov) pregunta qué se perdió. */
  placeholder?: string;
}) {
  const { rubro, negocio } = useAuth();
  // Restaurante: el renglón de un insumo va sin stock. Ahí vender un plato no
  // lo descuenta y el número es la suma de todas las compras: al cargar una
  // compra de aceite, "340 L" a la derecha se leía como lo que había en la
  // cocina. Los productos (las bebidas) sí lo muestran: ésos se venden.
  // Con las recetas del plato prendidas (27-nov) la venta sí los descuenta: el
  // stock vuelve a ser un dato y se muestra.
  const sinStockInsumos = insumosSinStock(rubro) && !recetasActivas(negocio);
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [marcado, setMarcado] = useState(0);
  const idLista = useId();
  const campo = useRef<HTMLInputElement>(null);
  const [tipo, setTipo] = useState<Tipo>("todo");
  // Elegido uno, los botones se quedan aunque ya se hayan agregado todos los de
  // ese tipo: si no, desaparecían solos y la lista volvía a mezclarse.
  const conFiltro =
    tipo !== "todo" || (articulos.some((a) => a.esInsumo) && articulos.some((a) => !a.esInsumo));

  const encontrados = useMemo(() => {
    const delTipo = tipo === "todo" ? articulos : articulos.filter((a) => !!a.esInsumo === (tipo === "insumos"));
    const palabras = q.trim().split(/\s+/).filter(Boolean);
    if (palabras.length === 0) return delTipo;
    return delTipo.filter((a) => palabras.every((p) => contiene(a.nombre, p)));
  }, [articulos, q, tipo]);

  const visible = abierto && !bloqueado;
  const idOpcion = (i: number) => `${idLista}-${i}`;

  // Al abrirse, la lista entera a la vista: el buscador está al pie del modal
  // y en el celular los resultados quedaban debajo del borde, sin que nadie
  // supiera que había que deslizar. jsdom no tiene scrollIntoView: de ahí el `?.`.
  useEffect(() => {
    if (visible) document.getElementById(idLista)?.scrollIntoView?.({ block: "nearest" });
  }, [idLista, visible]);

  // Con las flechas, el marcado tiene que quedar a la vista aunque la lista se
  // desplace.
  useEffect(() => {
    if (!visible) return;
    document.getElementById(`${idLista}-${marcado}`)?.scrollIntoView?.({ block: "nearest" });
  }, [idLista, marcado, visible]);

  function elegir(a: ArticuloMovimiento) {
    onElegir(a);
    // El campo queda listo para el siguiente: en una compra se cargan varios.
    setQ("");
    setAbierto(false);
    setMarcado(0);
  }

  return (
    <div>
      {conFiltro && !bloqueado && (
        // Sin el preventDefault, tocar un botón le sacaba el foco al campo y la
        // lista se cerraba sola.
        <div className="mb-2" onMouseDown={(e) => e.preventDefault()}>
          <Chips
            envolver
            valor={tipo}
            opciones={OPC_TIPO}
            onChange={(v) => {
              setTipo(v);
              setMarcado(0);
              setAbierto(true);
              // En la PC se sigue escribiendo; con el dedo el teclado no sube solo.
              if (enfocaSolo()) campo.current?.focus();
            }}
          />
        </div>
      )}
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-texto-4">
          <Icon name="search" size={17} />
        </span>
        <input
          ref={campo}
          value={q}
          disabled={!!bloqueado}
          autoFocus={autoFocus}
          onChange={(e) => {
            setQ(e.target.value);
            setAbierto(true);
            setMarcado(0);
          }}
          // Se abre al tocarlo, al escribir o con la flecha; NO al recibir el
          // foco. El foco también llega solo (al abrirse el modal, o al volver
          // a la ventana con un clic justo encima del campo), y la lista que
          // aparecía en ese instante agrandaba el modal: el campo se corría y
          // el clic caía sobre un artículo, que quedaba elegido sin querer.
          onClick={() => setAbierto(true)}
          // Un momento antes de cerrar: si no, el toque en la opción no llega.
          onBlur={() => window.setTimeout(() => setAbierto(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              // Con la lista abierta, Escape cierra la lista y nada más: si
              // llegaba al modal, cerraba el formulario con todo lo cargado.
              if (visible) {
                e.stopPropagation();
                setAbierto(false);
              }
              return;
            }
            if (!visible) {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setAbierto(true);
              }
              return;
            }
            if (encontrados.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setMarcado((m) => (m + 1) % encontrados.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setMarcado((m) => (m - 1 + encontrados.length) % encontrados.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              elegir(encontrados[Math.min(marcado, encontrados.length - 1)]);
            }
          }}
          role="combobox"
          aria-expanded={visible}
          aria-controls={idLista}
          aria-autocomplete="list"
          aria-activedescendant={visible && encontrados.length ? idOpcion(marcado) : undefined}
          aria-label="Buscar artículo"
          placeholder={bloqueado ?? placeholder}
          className="w-full rounded-xl border border-borde bg-white py-2.5 pl-10 pr-3.5 text-sm text-texto outline-none transition-colors placeholder:text-texto-4 focus:border-primary focus:ring-2 focus:ring-primary-100 disabled:bg-muted"
        />
      </div>

      {visible && (
        <ul
          id={idLista}
          role="listbox"
          aria-label="Artículos"
          className="mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-borde bg-white py-1"
        >
          {encontrados.length === 0 ? (
            <li className="px-3.5 py-2.5 text-[13px] text-texto-3">
              {q.trim()
                ? `Ningún ${NOMBRE_TIPO[tipo]} coincide con «${q.trim()}».`
                : `No quedan ${NOMBRE_TIPO[tipo]}s para agregar.`}
            </li>
          ) : (
            encontrados.map((a, i) => (
              <li key={a.id} id={idOpcion(i)} role="option" aria-selected={marcado === i}>
                <button
                  type="button"
                  tabIndex={-1}
                  // mousedown y no click: se adelanta al blur del campo.
                  onMouseDown={(e) => {
                    e.preventDefault();
                    elegir(a);
                  }}
                  className={`flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm ${
                    marcado === i ? "bg-primary-50 text-texto" : "text-texto-2 hover:bg-muted"
                  }`}
                >
                  <span className="min-w-0 truncate font-semibold">{a.nombre}</span>
                  {/* Un preparado (con «Preparaciones y producción» prendido) se marca así: no es un insumo que se compra. */}
                  {a.sePrepara === true ? (
                    <span className="shrink-0 rounded-md bg-primary-50 px-1.5 py-0.5 text-[11px] font-semibold text-primary-700">
                      preparado
                    </span>
                  ) : (
                    a.esInsumo && (
                      <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-texto-3">
                        insumo
                      </span>
                    )
                  )}
                  <span className="ml-auto shrink-0 text-xs text-texto-3">
                    {/* La unidad sí: dice en qué se compra (kg, litro, bolsa).
                        Vendiendo sin control de stock tampoco va el número:
                        "-30 u" no es lo que hay en la heladera. */}
                    {(a.esInsumo && sinStockInsumos) || a.vendeSinStock ? (
                      a.unidad
                    ) : (
                      <>
                        {fmtCantidad(a.stock)} {a.unidad}
                      </>
                    )}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
