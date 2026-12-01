import { useMemo, useState, type ReactNode } from "react";
import { Icon } from "../../components/Icon";
import IconoProducto from "../../components/IconoProducto";
import { Boton, Confirmar, ErrorMsg, Modal, Vacio } from "../../components/ui";
import { fmtMoney, fmtPlata } from "../../lib/format";
import {
  agregarExtra,
  agregarProducto,
  agregarTamano,
  conCantidad,
  disponibles,
  quitar,
  requierePedido,
  subtotalDe,
  tituloDeLinea,
  topeDeLinea,
  totalDe,
  unidadesDe,
  unidadesDelCarrito,
  type Carrito,
} from "../../lib/pasteleria/carrito";
import { categorias, grilla, maximoDe, tablaDe, tarjetaExtra, vaPorPedido } from "../../lib/pasteleria/catalogo";
import { enCurso } from "../../lib/pasteleria/enCurso";
import { useCoincideMedia } from "../../lib/useCoincideMedia";
import type { Producto } from "../../types";
import DialogoExtra from "./DialogoExtra";
import { Aviso, Contador, Opcion } from "./piezas";
import SelectorTamano from "./SelectorTamano";

/**
 * El punto de venta de la pastelería: las categorías, los productos (las tortas
 * por tamaño, el extra de precio libre y la vitrina) y su carrito. En la compu,
 * el carrito y el selector de tamaño van en una columna al lado; en el celular,
 * en hojas.
 */
export default function VentaPasteleria({
  productos,
  carrito,
  conPedidos,
  puedeTomarPedidos,
  puedeCobrarExtra,
  puedeCrearExtra,
  extraApagado,
  diasAnticipacion,
  avisos,
  onContinuar,
  onRecargar,
  cabecera,
}: {
  productos: Producto[];
  carrito: Carrito;
  /** El negocio toma pedidos: lo «sólo por pedido» no se cobra directo. */
  conPedidos: boolean;
  puedeTomarPedidos: boolean;
  puedeCobrarExtra: boolean;
  puedeCrearExtra: boolean;
  /** El interruptor «Extra personalizado» de los ajustes, en no. */
  extraApagado: boolean;
  diasAnticipacion: number | null;
  /** Lo que cambió en el carrito, un rechazo del último intento… */
  avisos?: ReactNode;
  /** «Cobrar» o «Continuar pedido», según el carrito. */
  onContinuar: () => void;
  onRecargar: () => void;
  cabecera: ReactNode;
}) {
  const ancha = useCoincideMedia("(min-width: 1024px)");
  const [categoria, setCategoria] = useState<number | null>(null);
  const [eligiendo, setEligiendo] = useState<number | null>(null);
  const [extra, setExtra] = useState(false);
  const [verCarrito, setVerCarrito] = useState(false);

  const enGrilla = useMemo(() => grilla(productos, puedeCobrarExtra), [productos, puedeCobrarExtra]);
  const chips = useMemo(() => categorias(enGrilla), [enGrilla]);
  const filtro = chips.some((c) => c.id === categoria) ? categoria : null;
  const visibles = filtro == null ? enGrilla : enGrilla.filter((p) => p.categoria?.id === filtro);
  const tarjeta = tarjetaExtra(productos, { puedeCobrar: puedeCobrarExtra, puedeCrear: puedeCrearExtra, apagado: extraApagado });
  const elegido = productos.find((p) => p.id === eligiendo && tablaDe(p)) ?? null;
  const unidades = unidadesDelCarrito(carrito);
  const total = totalDe(carrito);
  // Al vaciar el carrito se cierra su hoja: el próximo producto no la reabre solo.
  if (verCarrito && carrito.lineas.length === 0) setVerCarrito(false);

  function tocar(p: Producto) {
    if (p.precioLibre) return setExtra(true);
    if (tablaDe(p)) return setEligiendo(p.id);
    enCurso.cambiarCarrito((c) => agregarProducto(c, p));
  }

  const selector = elegido && (
    <SelectorTamano
      key={elegido.id}
      producto={elegido}
      disponibles={disponibles(carrito, elegido)}
      onAgregar={(opcion, cantidad) => {
        enCurso.cambiarCarrito((c) => agregarTamano(c, elegido, opcion, cantidad, conPedidos));
        setEligiendo(null);
      }}
    />
  );

  const cuerpoCarrito = (enHoja: boolean) => (
    <CarritoPasteleria
      enHoja={enHoja}
      carrito={carrito}
      productos={productos}
      conPedidos={conPedidos}
      puedeTomarPedidos={puedeTomarPedidos}
      diasAnticipacion={diasAnticipacion}
      onContinuar={() => {
        setVerCarrito(false);
        onContinuar();
      }}
    />
  );

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        {cabecera}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {avisos}
          {chips.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap" role="group" aria-label="Categorías">
              <Opcion activa={filtro == null} onClick={() => setCategoria(null)} className="shrink-0 rounded-full">
                Todos
              </Opcion>
              {chips.map((c) => (
                <Opcion
                  key={c.id}
                  activa={filtro === c.id}
                  onClick={() => setCategoria(c.id)}
                  className="shrink-0 rounded-full"
                >
                  {c.nombre}
                </Opcion>
              ))}
            </div>
          )}

          {visibles.length === 0 && tarjeta.tipo === "OCULTA" ? (
            <Vacio icono="box" titulo="Todavía no hay productos para vender" texto="Cargalos en Inventario." />
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(170px,1fr))]">
              {tarjeta.tipo !== "OCULTA" && filtro == null && (
                <li>
                  <button
                    type="button"
                    onClick={() => setExtra(true)}
                    className="flex h-full min-h-32 w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-primary bg-white p-3 text-center text-primary-700 transition-colors hover:bg-primary-50"
                  >
                    <Icon name="plus" size={20} />
                    <span className="text-[15px] font-bold">Extra personalizado</span>
                    <span className="text-xs text-texto-3">Escribí qué es y cuánto cuesta</span>
                  </button>
                </li>
              )}
              {visibles.map((p) => (
                <li key={p.id}>
                  <Tarjeta
                    producto={p}
                    enCarrito={unidadesDe(carrito, p.id)}
                    porPedido={vaPorPedido(p, conPedidos)}
                    activa={ancha && p.id === elegido?.id}
                    onClick={() => tocar(p)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>

        {!ancha && carrito.lineas.length > 0 && (
          <div className="border-t border-borde bg-white p-3">
            <Boton className="w-full justify-between py-3.5 text-base" onClick={() => setVerCarrito(true)}>
              <span>Ver carrito ({unidades})</span>
              <span className="font-extrabold">{fmtMoney(total)}</span>
            </Boton>
          </div>
        )}
      </div>

      {ancha ? (
        <aside
          aria-label="Carrito"
          className="flex w-[340px] shrink-0 flex-col overflow-y-auto border-l border-borde bg-white xl:w-[360px]"
        >
          {elegido && (
            <section aria-label={`Elegir tamaño de ${elegido.nombre}`} className="border-b border-borde p-4">
              <div className="mb-2 flex items-start justify-between gap-3">
                <h2 className="text-lg font-bold text-texto">{elegido.nombre}</h2>
                <button
                  type="button"
                  onClick={() => setEligiendo(null)}
                  aria-label="Cerrar"
                  className="rounded-lg p-1.5 text-texto-3 hover:bg-muted"
                >
                  <Icon name="close" size={17} />
                </button>
              </div>
              {selector}
            </section>
          )}
          {cuerpoCarrito(false)}
        </aside>
      ) : (
        <>
          <Modal
            abierto={!!elegido}
            titulo={elegido?.nombre ?? ""}
            onClose={() => setEligiendo(null)}
            ancho="max-w-md"
          >
            {selector}
          </Modal>
          <Modal abierto={verCarrito} titulo="Carrito" onClose={() => setVerCarrito(false)} ancho="max-w-md">
            <div className="-mx-5 -my-4">{cuerpoCarrito(true)}</div>
          </Modal>
        </>
      )}

      {extra && (
        <DialogoExtra
          producto={tarjeta.tipo === "USAR" ? tarjeta.producto : null}
          onCreado={onRecargar}
          onAgregar={(p, descripcion, precio) => {
            enCurso.cambiarCarrito((c) => agregarExtra(c, p, descripcion, precio));
            setExtra(false);
          }}
          onClose={() => setExtra(false)}
        />
      )}
    </div>
  );
}

function Tarjeta({
  producto: p,
  enCarrito,
  porPedido,
  activa,
  onClick,
}: {
  producto: Producto;
  enCarrito: number;
  porPedido: boolean;
  activa: boolean;
  onClick: () => void;
}) {
  const tabla = tablaDe(p);
  const maximo = maximoDe(p);
  const agotado = maximo === 0;
  const lleno = maximo != null && enCarrito >= maximo;
  // El `precio` del catálogo es null sin `ventas.ver_precios`.
  const precio = tabla ? tabla.precioDesde : (p.precio as number | null);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={agotado || lleno}
      className={`flex h-full min-h-32 w-full flex-col items-start justify-between gap-2 rounded-2xl border bg-white p-3.5 text-left transition-shadow enabled:hover:shadow-md disabled:cursor-not-allowed disabled:opacity-55 ${
        activa ? "border-primary ring-2 ring-primary-100" : "border-borde"
      }`}
    >
      <span className="flex w-full items-start justify-between gap-2">
        {porPedido ? (
          <span className="rounded-full bg-warning-bg px-2 py-0.5 text-[11px] font-bold text-warning-text">
            Por pedido
          </span>
        ) : (
          <IconoProducto nombre={p.nombre} icono={p.icono} categoria={p.categoria?.nombre} size={36} />
        )}
        {enCarrito > 0 && (
          <span
            aria-label={`${enCarrito} en el carrito`}
            className="ml-auto flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-white"
          >
            {enCarrito}
          </span>
        )}
      </span>
      <span className="w-full wrap-anywhere text-[15px] font-bold leading-snug text-texto">{p.nombre}</span>
      <span className="flex w-full items-end justify-between gap-2">
        <span className="text-xs text-texto-3">
          {p.precioLibre ? (
            "Precio libre"
          ) : (
            <>
              {tabla && "desde "}
              <span className="text-[17px] font-black text-primary-700">{precio == null ? "—" : fmtPlata(precio)}</span>
            </>
          )}
        </span>
        {maximo != null && (
          <span className={`text-xs font-semibold ${agotado ? "text-danger-text" : "text-texto-4"}`}>
            {agotado ? "Agotado" : maximo === 1 ? "Queda 1" : `Quedan ${maximo}`}
          </span>
        )}
      </span>
    </button>
  );
}

/** El carrito propio: una línea por producto y tamaño; cada extra, aparte. */
function CarritoPasteleria({
  enHoja,
  carrito,
  productos,
  conPedidos,
  puedeTomarPedidos,
  diasAnticipacion,
  onContinuar,
}: {
  /** En la hoja del celular el título ya está en la cabecera de la hoja. */
  enHoja: boolean;
  carrito: Carrito;
  productos: Producto[];
  conPedidos: boolean;
  puedeTomarPedidos: boolean;
  diasAnticipacion: number | null;
  onContinuar: () => void;
}) {
  const [vaciando, setVaciando] = useState(false);
  const porPedido = conPedidos && requierePedido(carrito);
  const vacio = carrito.lineas.length === 0;
  const total = totalDe(carrito);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
      <div className={`flex items-center ${enHoja ? "justify-end empty:hidden" : "justify-between"}`}>
        {!enHoja && <h2 className="text-[13px] font-bold uppercase tracking-wide text-texto-3">Carrito</h2>}
        {!vacio && (
          <button
            type="button"
            onClick={() => setVaciando(true)}
            className="rounded-lg px-2 py-1 text-xs font-semibold text-texto-3 hover:bg-muted hover:text-danger-text"
          >
            Vaciar
          </button>
        )}
      </div>

      {vacio ? (
        <p className="py-6 text-center text-sm text-texto-4">El carrito está vacío.</p>
      ) : (
        <ul className="divide-y divide-borde-soft">
          {carrito.lineas.map((l) => (
            <li key={l.clave} className="space-y-1.5 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 wrap-anywhere">
                  <p className="text-sm font-semibold text-texto">{tituloDeLinea(l)}</p>
                  <p className="text-xs text-texto-3">
                    {l.tipo === "LIBRE" ? l.nombre : (l.tamanoNombre ?? `${fmtMoney(l.precio)} c/u`)}
                    {l.soloPorPedido && conPedidos && <span className="font-semibold text-warning-text"> · Por pedido</span>}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-bold tabular-nums text-texto">{fmtMoney(subtotalDe(l))}</span>
              </div>
              <div className="flex items-center justify-between">
                <Contador
                  valor={l.cantidad}
                  minimo={1}
                  maximo={topeDeLinea(carrito, l.clave, productos.find((p) => p.id === l.productoId))}
                  onCambiar={(n) =>
                    enCurso.cambiarCarrito((c) =>
                      conCantidad(c, l.clave, n, topeDeLinea(c, l.clave, productos.find((p) => p.id === l.productoId))),
                    )
                  }
                  etiqueta={tituloDeLinea(l)}
                />
                <button
                  type="button"
                  onClick={() => enCurso.cambiarCarrito((c) => quitar(c, l.clave))}
                  aria-label={`Quitar ${tituloDeLinea(l)}`}
                  className="rounded-lg p-2 text-texto-4 hover:bg-muted hover:text-danger-text"
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex-1" />
      {porPedido && (
        <Aviso>
          Las tortas se venden <b>sólo por pedido</b>
          {diasAnticipacion
            ? `, con ${diasAnticipacion} ${diasAnticipacion === 1 ? "día" : "días"} de anticipación`
            : ""}
          .
        </Aviso>
      )}
      <div className="flex items-baseline justify-between border-t border-borde pt-3">
        <span className="text-texto-2">Total</span>
        <span className="text-[28px] font-black tabular-nums text-texto">{fmtMoney(total)}</span>
      </div>
      {porPedido && !puedeTomarPedidos && <ErrorMsg>Tu rol no permite tomar pedidos.</ErrorMsg>}
      <Boton
        className="w-full py-3.5 text-base"
        disabled={vacio || total <= 0 || (porPedido && !puedeTomarPedidos)}
        onClick={onContinuar}
      >
        {porPedido ? "Continuar pedido" : "Cobrar"}
      </Boton>

      <Confirmar
        abierto={vaciando}
        titulo="¿Vaciar el carrito?"
        texto="Se quita todo lo cargado, también los datos del pedido que se estaba tomando."
        etiquetaOk="Vaciar"
        peligroso
        onCancel={() => setVaciando(false)}
        onOk={() => {
          enCurso.vaciar();
          setVaciando(false);
        }}
      />
    </div>
  );
}
