import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../components/Icon";
import IconoProducto from "../../components/IconoProducto";
import { Boton, Confirmar, ErrorMsg, Modal, Vacio } from "../../components/ui";
import { mismoOrden } from "../../lib/configPos";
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
import { grilla, maximoDe, tablaDe, tarjetaExtra, vaPorPedido } from "../../lib/pasteleria/catalogo";
import { enCurso } from "../../lib/pasteleria/enCurso";
import { tienePermiso } from "../../lib/permisos";
import { useCoincideMedia } from "../../lib/useCoincideMedia";
import { useAuth } from "../../store/AuthContext";
import type { Categoria, Producto } from "../../types";
import HojaPausa, { textoVenderPausado } from "../pos/HojaPausa";
import { reordenarVisibles } from "../pos/ordenPos";
import { useArrastreGrilla, type PropsArrastre } from "../pos/useArrastreGrilla";
import { useOrdenCategorias } from "../pos/useOrdenCategorias";
import { usePausados } from "../pos/usePausados";
import DialogoExtra from "./DialogoExtra";
import { categoriasEnOrden, leerConfigPos, productosEnOrden, useOrdenDeProductos } from "./orden";
import { Aviso, Contador, Opcion, PastillaPausado } from "./piezas";
import SelectorTamano from "./SelectorTamano";

/** El filtro «Pausados (N)»: la grilla con lo pausado, para reactivarlo de un toque. */
const PAUSADOS = "pausados";
function idDe<T extends { id: number }>(x: T) {
  return x.id;
}

/**
 * El punto de venta de la pastelería: las categorías, los productos (las tortas
 * por tamaño, el extra de precio libre y la vitrina) y su carrito. En la compu,
 * el carrito y el selector de tamaño van en una columna al lado; en el celular,
 * en hojas.
 *
 * Como en el POS de siempre, los productos y las categorías se acomodan
 * arrastrándolos, y un producto se pausa en la sucursal de la caja. La tarjeta
 * «Extra personalizado» no entra en el orden: queda primera.
 */
export default function VentaPasteleria({
  productos,
  categorias,
  sucursalId,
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
  /** Las del negocio: al reordenar se guardan también las que no tienen chip. */
  categorias: Categoria[];
  /** La sucursal de la caja: de ahí son las pausas. */
  sucursalId: number | null;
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
  const { negocio, usuario } = useAuth();
  const ancha = useCoincideMedia("(min-width: 1024px)");
  const [categoria, setCategoria] = useState<number | typeof PAUSADOS | null>(null);
  const [eligiendo, setEligiendo] = useState<number | null>(null);
  const [extra, setExtra] = useState(false);
  const [verCarrito, setVerCarrito] = useState(false);

  const enGrilla = useMemo(() => grilla(productos, puedeCobrarExtra), [productos, puedeCobrarExtra]);

  // Lo pausado en el local de la caja: sale en gris y pregunta antes de agregarse.
  const pausados = usePausados(sucursalId);
  const puedePausar = tienePermiso(usuario, "productos.pausar");
  const [hojaPausa, setHojaPausa] = useState<Producto | null>(null);
  const [venderPausado, setVenderPausado] = useState<Producto | null>(null);
  const cantidadPausados = enGrilla.filter((p) => pausados.ids.has(p.id)).length;
  // Sin pausados no hay qué filtrar: se vuelve a «Todos» (se reactivó el último).
  useEffect(() => {
    if (categoria === PAUSADOS && cantidadPausados === 0) setCategoria(null);
  }, [categoria, cantidadPausados]);

  // El orden de los productos, que acomoda cada cajero.
  const { orden, guardar: guardarOrdenProductos } = useOrdenDeProductos();
  const ordenados = useMemo(() => productosEnOrden(productos, enGrilla, orden), [productos, enGrilla, orden]);

  // El de las categorías: el dueño cambia el del negocio, el cajero el suyo.
  const ordenCategorias = leerConfigPos(negocio).ordenCategorias;
  const todasLasCategorias = categoriasEnOrden(enGrilla, categorias, ordenCategorias);
  const conChip = new Set(enGrilla.map((p) => p.categoria?.id));
  const chips = todasLasCategorias.filter((c) => conChip.has(c.id));
  const filtro = categoria === PAUSADOS || chips.some((c) => c.id === categoria) ? categoria : null;

  const mostrados = new Set(enGrilla.map(idDe));
  const filtrados = ordenados.filter((p) => {
    if (!mostrados.has(p.id)) return false;
    if (filtro === PAUSADOS) return pausados.ids.has(p.id);
    return filtro == null || p.categoria?.id === filtro;
  });

  /** Lo que scrollea la grilla: se desplaza sola al llevar una tarjeta a su borde. */
  const grillaRef = useRef<HTMLDivElement>(null);
  const arrastre = useArrastreGrilla({
    ids: filtrados.map(idDe),
    // Con la grilla filtrada sólo se reasignan los lugares de lo que se ve.
    onReordenar: (ids) => {
      const nuevo = reordenarVisibles(ordenados, ids, idDe);
      if (nuevo) guardarOrdenProductos(nuevo.map(idDe));
    },
    activo: !verCarrito,
    contenedor: grillaRef,
  });

  const { guardar: guardarOrdenCategorias, aviso: avisoOrdenCategorias } = useOrdenCategorias(leerConfigPos);
  const chipsRef = useRef<HTMLDivElement>(null);
  const arrastreChips = useArrastreGrilla({
    ids: chips.map(idDe),
    onReordenar: (ids) => {
      const nuevo = reordenarVisibles(todasLasCategorias, ids, idDe)?.map(idDe);
      // Soltada donde estaba no se guarda: el cajero seguiría sin orden propio.
      if (nuevo && !mismoOrden(nuevo, todasLasCategorias.map(idDe))) guardarOrdenCategorias(nuevo);
    },
    activo: !verCarrito,
    contenedor: chipsRef,
    atributo: "data-arrastre-chip",
    eje: "horizontal",
    antiRebote: true,
  });

  // Lo que se pinta: durante un arrastre manda el orden en vuelo.
  const visibles = arrastre.orden
    .map((id) => filtrados.find((p) => p.id === id))
    .filter((p): p is Producto => !!p);
  const chipsALaVista =
    (arrastreChips.arrastrando !== null && reordenarVisibles(chips, arrastreChips.orden, idDe)) || chips;
  /** El click que llega al soltar un chip no elige otra categoría. */
  const filtrar = (nueva: typeof categoria) => {
    if (!arrastreChips.ignorarClic()) setCategoria(nueva);
  };

  const tarjeta = tarjetaExtra(productos, { puedeCobrar: puedeCobrarExtra, puedeCrear: puedeCrearExtra, apagado: extraApagado });
  const elegido = productos.find((p) => p.id === eligiendo && tablaDe(p)) ?? null;
  const unidades = unidadesDelCarrito(carrito);
  const total = totalDe(carrito);
  // Al vaciar el carrito se cierra su hoja: el próximo producto no la reabre solo.
  if (verCarrito && carrito.lineas.length === 0) setVerCarrito(false);

  function pedirAgregar(p: Producto) {
    if (p.precioLibre) return setExtra(true);
    if (tablaDe(p)) return setEligiendo(p.id);
    enCurso.cambiarCarrito((c) => agregarProducto(c, p));
  }

  /**
   * Un pausado pregunta antes de agregarse; ya en el carrito, suma sin volver a
   * preguntar. Dentro de «Pausados», quien puede pausar lo toca para reactivarlo.
   */
  function tocar(p: Producto) {
    if (!pausados.ids.has(p.id)) return pedirAgregar(p);
    if (filtro === PAUSADOS && puedePausar) return setHojaPausa(p);
    if (unidadesDe(carrito, p.id) === 0) return setVenderPausado(p);
    pedirAgregar(p);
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
        <div ref={grillaRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {avisos}
          {(chips.length > 1 || cantidadPausados > 0) && (
            <div
              ref={chipsRef}
              className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap"
              role="group"
              aria-label="Categorías"
            >
              <Opcion activa={filtro == null} onClick={() => filtrar(null)} className="shrink-0 rounded-full">
                Todos
              </Opcion>
              {chipsALaVista.map((c) => (
                <Arrastrable key={c.id} arrastre={arrastreChips.props(c.id)}>
                  <Opcion
                    activa={filtro === c.id}
                    onClick={() => filtrar(c.id)}
                    className={`shrink-0 rounded-full${
                      arrastreChips.arrastrando === c.id ? " outline-2 -outline-offset-2 outline-primary" : ""
                    }`}
                  >
                    {c.nombre}
                  </Opcion>
                </Arrastrable>
              ))}
              {cantidadPausados > 0 && (
                <Opcion activa={filtro === PAUSADOS} onClick={() => filtrar(PAUSADOS)} className="shrink-0 rounded-full">
                  Pausados ({cantidadPausados})
                </Opcion>
              )}
            </div>
          )}
          {avisoOrdenCategorias && (
            <div role="alert">
              <ErrorMsg>{avisoOrdenCategorias}</ErrorMsg>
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
                    onClick={() => {
                      if (!arrastre.ignorarClic()) setExtra(true);
                    }}
                    className="flex h-full min-h-32 w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-primary bg-white p-3 text-center text-primary-700 transition-colors hover:bg-primary-50"
                  >
                    <Icon name="plus" size={20} />
                    <span className="text-[15px] font-bold">Extra personalizado</span>
                    <span className="text-xs text-texto-3">Escribí qué es y cuánto cuesta</span>
                  </button>
                </li>
              )}
              {visibles.map((p) => (
                <Tarjeta
                  key={p.id}
                  producto={p}
                  enCarrito={unidadesDe(carrito, p.id)}
                  restan={disponibles(carrito, p)}
                  porPedido={vaPorPedido(p, conPedidos)}
                  activa={ancha && p.id === elegido?.id}
                  pausado={pausados.ids.has(p.id)}
                  paraReactivar={filtro === PAUSADOS && puedePausar && pausados.ids.has(p.id)}
                  onClick={() => tocar(p)}
                  onMenu={puedePausar ? () => setHojaPausa(p) : undefined}
                  arrastre={arrastre.props(p.id)}
                  ignorarClic={arrastre.ignorarClic}
                />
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

      {hojaPausa && (
        <HojaPausa
          producto={hojaPausa}
          pausado={pausados.ids.has(hojaPausa.id)}
          sucursal={pausados.sucursal}
          sucursalId={sucursalId}
          onClose={() => setHojaPausa(null)}
          onCambio={(estaPausado) => {
            pausados.marcar(hojaPausa.id, estaPausado);
            pausados.recargar();
          }}
        />
      )}
      <Confirmar
        abierto={venderPausado != null}
        titulo="Producto pausado"
        texto={venderPausado ? textoVenderPausado(venderPausado.nombre, pausados.sucursal) : ""}
        etiquetaOk="Sí, venderlo"
        onCancel={() => setVenderPausado(null)}
        onOk={() => {
          if (venderPausado) pedirAgregar(venderPausado);
          setVenderPausado(null);
        }}
      />
    </div>
  );
}

/**
 * El chip de una categoría, que se acomoda arrastrándolo. Lo del arrastre va en
 * un envoltorio y sin el agrandado: la fila scrollea de costado.
 */
function Arrastrable({ arrastre, children }: { arrastre: PropsArrastre; children: ReactNode }) {
  return (
    <span
      onPointerDown={arrastre.onPointerDown}
      onContextMenu={arrastre.onContextMenu}
      onDragStart={arrastre.onDragStart}
      style={{ ...arrastre.style, transform: undefined }}
      data-arrastre-chip={arrastre["data-arrastre-chip"]}
      className="flex shrink-0"
    >
      {children}
    </span>
  );
}

function Tarjeta({
  producto: p,
  enCarrito,
  restan,
  porPedido,
  activa,
  pausado,
  paraReactivar,
  onClick,
  onMenu,
  arrastre,
  ignorarClic,
}: {
  producto: Producto;
  enCarrito: number;
  /** Cuántas más entran contando lo que gastan los combos del carrito; null = sin tope. */
  restan: number | null;
  porPedido: boolean;
  activa: boolean;
  /** Pausado en este local: en gris, pero se puede vender (pregunta antes). */
  pausado: boolean;
  /** Tocarla abre «Reactivar»: no la apaga haber llegado al tope del carrito. */
  paraReactivar: boolean;
  onClick: () => void;
  /** El «⋯» de pausar o reactivar; sólo con `productos.pausar`. */
  onMenu?: () => void;
  arrastre: PropsArrastre;
  /** El click que llega al soltar un arrastre no agrega nada. */
  ignorarClic: () => boolean;
}) {
  const tabla = tablaDe(p);
  const maximo = maximoDe(p);
  const agotado = maximo === 0;
  // «Quedan N» sale del servidor; lo que ya tapa el carrito (también por los combos) apaga la tarjeta.
  const lleno = restan === 0;
  // El `precio` del catálogo es null sin `ventas.ver_precios`.
  const precio = tabla ? tabla.precioDesde : (p.precio as number | null);
  return (
    <li
      onPointerDown={arrastre.onPointerDown}
      onContextMenu={arrastre.onContextMenu}
      onDragStart={arrastre.onDragStart}
      style={arrastre.style}
      data-arrastre-id={arrastre["data-arrastre-id"]}
      className={`rounded-2xl${arrastre["data-arrastrando"] ? " shadow-xl" : ""}`}
    >
      {/* Agotado y pausado a la vez: gana «Agotado», que sí frena la venta. */}
      <div className={`relative h-full${pausado && !agotado ? " opacity-60 grayscale" : ""}`}>
        <button
          type="button"
          onClick={() => {
            if (!ignorarClic()) onClick();
          }}
          disabled={agotado || (lleno && !paraReactivar)}
          className={`flex h-full min-h-32 w-full flex-col items-start justify-between gap-2 rounded-2xl border p-3.5 text-left transition-shadow enabled:hover:shadow-md disabled:cursor-not-allowed disabled:opacity-55 ${
            pausado && !agotado ? "bg-slate-100" : "bg-white"
          } ${activa ? "border-primary ring-2 ring-primary-100" : "border-borde"}`}
        >
          <span className={`flex w-full items-start justify-between gap-2${onMenu ? " pr-7" : ""}`}>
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
          {/* Debajo del nombre: arriba no entra junto a «Por pedido» y el «⋯». */}
          {pausado && !agotado && <PastillaPausado />}
          <span className="flex w-full items-end justify-between gap-2">
            <span className="text-xs text-texto-3">
              {p.precioLibre ? (
                "Precio libre"
              ) : (
                <>
                  {tabla && "desde "}
                  <span className="text-[17px] font-black text-primary-700">
                    {precio == null ? "—" : fmtPlata(precio)}
                  </span>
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
        {onMenu && (
          <button
            type="button"
            onClick={() => {
              if (!ignorarClic()) onMenu();
            }}
            // Sin esto, tocar el «⋯» empezaría el arrastre de la tarjeta.
            onPointerDown={(e) => e.stopPropagation()}
            aria-label={pausado ? `Reactivar ${p.nombre}` : `Pausar ${p.nombre}`}
            title={pausado ? "Reactivar" : "Pausar en esta sucursal"}
            className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full text-texto-3 hover:bg-muted hover:text-texto"
          >
            <Icon name="more" size={18} />
          </button>
        )}
      </div>
    </li>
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
