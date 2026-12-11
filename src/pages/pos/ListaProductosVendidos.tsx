import { useState } from "react";
import { Icon, type NombreIcono } from "../../components/Icon";
import MarcaPlataforma from "../../components/MarcaPlataforma";
import { aCentavos } from "../../lib/dinero";
import { fmtCantidad, fmtMoney } from "../../lib/format";
import type { MedioVendido, PedidoDeApp, PlataformaVendida, ReporteCierreProductos } from "../../types";
import {
  descuentosDePlataforma,
  ETIQUETA_DESCUENTO_PEDIDO,
  ETIQUETA_DESCUENTOS_PLATAFORMA,
  ETIQUETA_TOTAL_PEDIDO,
  LEYENDA_FIADO,
  mediosDelTurno,
  pedidosDeLaApp,
  plataformasDelTurno,
  redondearCantidad,
  renglonesVisibles,
  renglonVendido,
  separarTiempoDeMesa,
  textoAlFiado,
  textoCantidadPorPrecio,
  textoCobrosDeFiado,
  textoEncabezadoMedio,
  textoEncabezadoPlataforma,
  textoFiadoDelTurno,
  textoMesasCobradas,
  textoObservacionesDePedido,
  textoPedidos,
  textoProductos,
  textoTotalDeUnidades,
  textoTotalQuePaga,
  tituloDePedidoApp,
  textoUnidades,
  textoUnidadesPorCategoria,
  textoVentas,
  totalDePlataforma,
  type RenglonVendido,
  type VistaProductos,
} from "./productosVendidos";

/**
 * Lo que se vendió en un turno, por categoría y producto: las unidades, lo
 * recaudado y cada producto con su cantidad, su precio y su total. Ya viene
 * agrupado y ordenado del backend.
 *
 * Lo usan el cierre de caja (el modal "Productos vendidos", en todos los
 * rubros), Reportes › Cierres y Supervisión del billar ("Lo que salió en el
 * turno"): es el mismo número en todos lados.
 *
 * Cantidades sin ",00" y plata siempre con sus centavos: "3 u × Bs 10,00"
 * (Kevin, 25-oct). El ajuste de ese mismo día había sacado los ceros también
 * de la plata ("Bs 50" debajo de un KPI de "Bs 50,00") y los demás rubros
 * seguían con "4,00 unidades".
 *
 * El billar cobra el tiempo jugado como un producto más ("Tiempo de mesa"):
 * acá va aparte, arriba, y no cuenta como unidades (ver `separarTiempoDeMesa`).
 *
 * Los pedidos de Yango y PedidosYa del turno (`plataformas`, §11 de
 * PLAN-PEDIDOS-PLATAFORMA) van DESPUÉS, una sección por plataforma con su
 * marca: no se cobran en caja y no suman al total vendido de arriba. Contra un
 * backend anterior, o sin pedidos, la lista es la de siempre.
 *
 * Por forma de pago (§11 bis): si el backend manda `porMedio`, la lista se ve
 * por defecto en una sección por medio (Efectivo, QR, Mixto, otras, Al fiado),
 * después las plataformas y al final «Total vendido en caja» y «Total de
 * unidades» con su desglose por categoría; un selector deja ver «Todo junto»,
 * la lista de siempre. Sólo en la lista a ancho completo (el modal del cierre
 * y Reportes › Cierres): la tarjeta compacta de Supervisión (con `limite`) y
 * el billar (el tiempo de mesa se cobra como un producto más y no tiene
 * dónde ir por medio) siguen como estaban. `vista`/`onVista` dejan que quien
 * exporta el PDF sepa cuál se está mirando.
 *
 * `limite`: cuántos productos se ven de entrada; el resto con "Ver los N". En
 * Supervisión la tarjeta crecía sin tope en el celular y empujaba las mesas,
 * que es lo que se vigila, más de una pantalla y media abajo. Sin `limite`
 * (el modal del cierre, que tiene su propio scroll) se ven todos.
 */
export default function ListaProductosVendidos({
  d,
  limite,
  vista: vistaElegida,
  onVista,
}: {
  d: ReporteCierreProductos;
  limite?: number;
  vista?: VistaProductos;
  onVista?: (v: VistaProductos) => void;
}) {
  const [vistaPropia, setVistaPropia] = useState<VistaProductos>("medio");
  const vista = vistaElegida ?? vistaPropia;
  const elegir = (v: VistaProductos) => {
    setVistaPropia(v);
    onVista?.(v);
  };
  const medios = limite == null ? mediosDelTurno(d) : [];
  const porMedio = medios.length > 0 && vista === "medio";
  const { tiempo, productos } = separarTiempoDeMesa(d);
  const hayProductos = productos.lineas > 0;
  // Lo que salió al fiado y lo que entró de cobros de fiado (11-nov), para
  // que el total no se lea como plata en el cajón: el fiado salió y no entró;
  // el cobro entró y no salió nada. En ámbar lo que se debe, como en toda la app.
  const fiado = productos.fiado && productos.fiado.unidades > 0 ? productos.fiado : null;
  const cobros = productos.cobrosDeFiado && productos.cobrosDeFiado.total > 0 ? productos.cobrosDeFiado.total : 0;
  const plataformas = plataformasDelTurno(productos);
  return (
    <div className="@container space-y-3">
      {medios.length > 0 && <SelectorDeVista vista={vista} onElegir={elegir} />}
      {(tiempo || hayProductos) && (
        <div className="divide-y divide-borde rounded-xl bg-muted text-[13px]">
          {tiempo && <Resumen icono="clock" texto={`Tiempo de mesa · ${textoMesasCobradas(tiempo.mesas)}`} total={tiempo.total} />}
          {/* Por forma de pago el total va al final, en «Total vendido en caja». */}
          {hayProductos && !porMedio && (
            <Resumen texto={`${textoUnidades(productos.unidades)} · ${textoProductos(productos.lineas)}`} total={productos.total} />
          )}
          {fiado && <Resumen tono="fiado" texto={`Al fiado · ${textoUnidades(fiado.unidades)}`} total={fiado.porCobrar} />}
        </div>
      )}
      {(fiado || cobros > 0) && (
        <p className="text-[12px] leading-relaxed text-texto-3">
          {fiado && <span>{textoFiadoDelTurno(fiado)} </span>}
          {cobros > 0 && <span>{textoCobrosDeFiado(cobros)}</span>}
        </p>
      )}
      {porMedio ? (
        medios.map((m) => <SeccionMedio key={m.medio} m={m} limite={limite} />)
      ) : hayProductos ? (
        <TablaDeProductos
          limite={limite}
          grupos={productos.categorias.map((c) => ({
            clave: c.nombre,
            nombre: c.nombre,
            unidades: c.unidades,
            total: c.total,
            renglones: c.items.map(renglonVendido),
          }))}
        />
      ) : (
        tiempo && <p className="text-[13px] text-texto-3">Ningún producto: sólo tiempo de mesa.</p>
      )}
      {plataformas.map((p) => (
        <SeccionPlataforma key={p.plataforma} p={p} limite={limite} />
      ))}
      {porMedio && <ResumenFinal d={productos} />}
    </div>
  );
}

/**
 * «Por forma de pago | Todo junto»: dos botones, el elegido con `aria-pressed`.
 * Lo usa también el arqueo de Reportes con costos (`ProductosDelArqueo`).
 */
export function SelectorDeVista({ vista, onElegir }: { vista: VistaProductos; onElegir: (v: VistaProductos) => void }) {
  const opciones: { clave: VistaProductos; texto: string }[] = [
    { clave: "medio", texto: "Por forma de pago" },
    { clave: "todo", texto: "Todo junto" },
  ];
  return (
    <div role="group" aria-label="Cómo ver lo vendido" className="flex gap-1 rounded-xl bg-muted p-1 text-[13px] font-semibold">
      {opciones.map((o) => (
        <button
          key={o.clave}
          type="button"
          aria-pressed={vista === o.clave}
          onClick={() => onElegir(o.clave)}
          className={`min-h-9 flex-1 rounded-lg px-2 ${
            vista === o.clave ? "bg-white text-texto shadow-sm" : "text-texto-3 hover:text-texto-2"
          }`}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

/**
 * Las ventas de una forma de pago: «Efectivo · 4 ventas · 7 unidades · Bs
 * 140,00» y debajo sus categorías y productos con el formato de siempre. Lo
 * fiado, en ámbar (la regla de color de toda la app) y diciendo que no entró.
 */
function SeccionMedio({ m, limite }: { m: MedioVendido; limite?: number }) {
  const fiado = m.medio === "FIADO";
  return (
    <section aria-label={textoEncabezadoMedio(m)} data-medio={m.medio} className="space-y-3">
      <div className="rounded-xl bg-muted px-3.5 py-2.5 text-[13px]">
        <div className="flex items-baseline justify-between gap-3">
          <span className={`min-w-0 font-semibold ${fiado ? "text-amber-700" : "text-texto"}`}>{m.nombre}</span>
          <span className={`shrink-0 font-bold tabular-nums ${fiado ? "text-amber-700" : "text-texto"}`}>{fmtMoney(m.total)}</span>
        </div>
        <p className="text-texto-2">
          {textoVentas(m.ventas)} · {textoUnidades(m.unidades)}
        </p>
        {fiado && <p className="text-[12px] text-texto-3">{LEYENDA_FIADO}</p>}
      </div>
      {m.categorias.length > 0 && (
        <TablaDeProductos
          limite={limite}
          grupos={m.categorias.map((c) => ({
            clave: c.nombre,
            nombre: c.nombre,
            unidades: c.unidades,
            total: c.total,
            // Todo lo de esta sección es fiado: no hace falta decirlo en cada renglón.
            renglones: c.items.map((i, n) => (fiado ? { ...renglonVendido(i, n), fiado: undefined } : renglonVendido(i, n))),
          }))}
        />
      )}
    </section>
  );
}

/**
 * El cierre de la lista por forma de pago: lo que entró a la caja y cuántas
 * unidades salieron en total (ventas y pedidos de plataforma juntos), con el
 * desglose por categoría para saber cuántas son de cada tipo.
 */
function ResumenFinal({ d }: { d: ReporteCierreProductos }) {
  const desglose = textoUnidadesPorCategoria(d);
  return (
    <div className="divide-y divide-borde rounded-xl bg-muted text-[13px]">
      <Resumen texto="Total vendido en caja" total={d.total} />
      {d.todo && (
        <div className="px-3.5 py-2.5">
          <p className="font-bold text-texto">{textoTotalDeUnidades(d.todo.unidades)}</p>
          {desglose && <p className="text-texto-2">{desglose}</p>}
        </div>
      )}
    </div>
  );
}

/**
 * Los pedidos de una plataforma en el turno: su marca, cuántos pedidos y
 * unidades, lo que suman (lo paga la app de delivery) y debajo sus categorías
 * y productos con el mismo formato que las ventas. Va dentro de un
 * `@container` (las columnas de la tabla se miden contra él); la usa también
 * el arqueo de Reportes con costos.
 */
export function SeccionPlataforma({ p, limite }: { p: PlataformaVendida; limite?: number }) {
  // Con descuentos de la app (19-nov) el encabezado dice lo que paga la app y
  // la tabla termina con un renglón «Descuentos»: renglones − descuentos =
  // encabezado. Sin descuentos, todo como siempre.
  const descuentos = descuentosDePlataforma(p);
  // Kevin, 8-dic: cada pedido con SU descuento y SU total, no sumados en un
  // renglón «Descuentos −55» que se leía como un error. Con `detalle` la tabla
  // es pedido por pedido; sin él (backend anterior) queda la de siempre.
  const pedidos = pedidosDeLaApp(p);
  const tabla = !pedidos && p.categorias.length > 0 && (
    <TablaDeProductos
      limite={limite}
      grupos={p.categorias.map((c) => ({
        clave: c.nombre,
        nombre: c.nombre,
        unidades: c.unidades,
        total: c.total,
        renglones: c.items.map(renglonVendido),
      }))}
    />
  );
  return (
    <section aria-label={textoEncabezadoPlataforma(p)} data-plataforma-seccion={p.plataforma} className="space-y-3 pt-1">
      <div className="rounded-xl bg-muted px-3.5 py-2.5 text-[13px]">
        <div className="flex items-center justify-between gap-x-3 gap-y-1">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-texto-2">
            <MarcaPlataforma plataforma={p.plataforma} />
            <span>
              {textoPedidos(p.pedidos)} · {textoUnidades(p.unidades)}
            </span>
          </span>
          <span className="shrink-0 font-bold tabular-nums text-texto">{fmtMoney(totalDePlataforma(p))}</span>
        </div>
      </div>
      {pedidos ? (
        <TablaDePedidos p={p} pedidos={pedidos} />
      ) : descuentos > 0 ? (
        <div>
          {tabla}
          {/* Con ancho, la cifra cae en la columna «Total», como la de cada producto. */}
          <div
            data-descuentos-plataforma
            className={`grid ${COLUMNAS} mt-1.5 items-baseline border-t border-borde-soft pt-1.5 text-[13px]`}
          >
            <span className="min-w-0 font-semibold text-texto-2">{ETIQUETA_DESCUENTOS_PLATAFORMA}</span>
            <span aria-hidden className="hidden @md:block" />
            <span aria-hidden className="hidden @md:block" />
            <span className="text-right font-bold tabular-nums text-texto">−{fmtMoney(descuentos)}</span>
          </div>
        </div>
      ) : (
        tabla
      )}
    </section>
  );
}

/**
 * Los pedidos de una app uno debajo de otro (Kevin, 8-dic): título con el N° de
 * la app y la hora, sus productos, «Descuento» sólo si tuvo y «Total del
 * pedido» siempre; con 2 o más, cierra con lo que paga la app. Misma grilla
 * (`COLUMNAS`) que la tabla de productos: en el celular quedan el nombre y el
 * importe, con «2 u × Bs 32,00» abajo; con ancho, Producto · Cant. · Precio ·
 * Subtotal. La última columna se llama «Subtotal» porque acá el total es el del
 * pedido, que ya trae el descuento.
 */
function TablaDePedidos({ p, pedidos }: { p: PlataformaVendida; pedidos: PedidoDeApp[] }) {
  return (
    <div data-pedidos-plataforma={p.plataforma}>
      <div
        aria-hidden
        className={`hidden ${COLUMNAS} mb-1.5 border-b border-borde-soft pb-1.5 text-[11px] font-bold uppercase tracking-wider text-texto-3 @md:grid`}
      >
        <span>Producto</span>
        <span className="text-right">Cant.</span>
        <span className="text-right">Precio</span>
        <span className="text-right">Subtotal</span>
      </div>
      <div className="space-y-3">
        {pedidos.map((pd) => (
          <PedidoDeLaApp key={pd.id} pd={pd} />
        ))}
      </div>
      {pedidos.length > 1 && (
        <div data-total-plataforma className={`grid ${COLUMNAS} mt-2 items-baseline border-t border-borde pt-2 text-[13px]`}>
          <span className="min-w-0 font-bold text-texto">{textoTotalQuePaga(p)}</span>
          <span aria-hidden className="hidden @md:block" />
          <span aria-hidden className="hidden @md:block" />
          <span className="text-right font-bold tabular-nums text-texto">{fmtMoney(totalDePlataforma(p))}</span>
        </div>
      )}
    </div>
  );
}

function PedidoDeLaApp({ pd }: { pd: PedidoDeApp }) {
  const obs = textoObservacionesDePedido(pd);
  return (
    <div data-pedido-app={pd.id}>
      <h4 className="border-b border-borde-soft pb-1 text-[13px] font-bold text-texto">{tituloDePedidoApp(pd)}</h4>
      <ul className="divide-y divide-borde-soft">
        {pd.lineas.map((l, n) => (
          <li key={n} className={`grid ${COLUMNAS} items-baseline py-1.5 text-[13px]`}>
            <div className={`min-w-0 ${l.agregado ? "pl-3" : ""}`}>
              <p className="line-clamp-2 break-words text-texto-2" title={l.nombre}>
                {l.agregado ? `+ ${l.nombre}` : l.nombre}
              </p>
              <p className="text-[12px] tabular-nums text-texto-3 @md:sr-only">{textoCantidadPorPrecio(l.cantidad, l.precio)}</p>
            </div>
            <span aria-hidden className="hidden text-right tabular-nums text-texto-2 @md:block">
              {fmtCantidad(l.cantidad)}
            </span>
            <span aria-hidden className="hidden text-right tabular-nums text-texto-3 @md:block">
              {fmtMoney(l.precio)}
            </span>
            <span className="text-right font-bold tabular-nums text-texto">{fmtMoney(l.subtotal)}</span>
          </li>
        ))}
      </ul>
      {pd.descuento > 0 && (
        <div data-descuento-pedido className={`grid ${COLUMNAS} items-baseline py-1 text-[13px]`}>
          <span className="min-w-0 text-texto-2">{ETIQUETA_DESCUENTO_PEDIDO}</span>
          <span aria-hidden className="hidden @md:block" />
          <span aria-hidden className="hidden @md:block" />
          <span className="text-right font-semibold tabular-nums text-texto-2">−{fmtMoney(pd.descuento)}</span>
        </div>
      )}
      <div data-total-pedido className={`grid ${COLUMNAS} items-baseline border-t border-borde-soft py-1 text-[13px]`}>
        <span className="min-w-0 font-bold text-texto">{ETIQUETA_TOTAL_PEDIDO}</span>
        <span aria-hidden className="hidden @md:block" />
        <span aria-hidden className="hidden @md:block" />
        <span className="text-right font-bold tabular-nums text-texto">{fmtMoney(pd.total)}</span>
      </div>
      {obs && <p className="break-words text-[12px] text-texto-3">{obs}</p>}
    </div>
  );
}

/**
 * La misma lista sin categorías: lo que van pidiendo las mesas y cuentas
 * abiertas en la Supervisión del billar. El mismo renglón que lo ya cobrado,
 * para que las dos columnas se lean igual (antes una decía "3 × Bs 10" y la
 * otra "3 u", sin precio).
 */
export function ListaDeProductos({ renglones, limite }: { renglones: RenglonVendido[]; limite?: number }) {
  const unidades = redondearCantidad(renglones.reduce((t, r) => t + r.cantidad, 0));
  const total = aCentavos(renglones.reduce((t, r) => t + r.total, 0));
  return (
    <div className="@container space-y-3">
      <div className="rounded-xl bg-muted text-[13px]">
        <Resumen texto={`${textoUnidades(unidades)} · ${textoProductos(renglones.length)}`} total={total} />
      </div>
      <TablaDeProductos limite={limite} grupos={[{ clave: "todos", unidades, total, renglones }]} />
    </div>
  );
}

function Resumen({
  icono,
  texto,
  total,
  tono,
}: {
  icono?: NombreIcono;
  texto: string;
  total: number;
  /** `fiado`: en ámbar, plata que se debe (la regla de color de toda la app). */
  tono?: "fiado";
}) {
  const fiado = tono === "fiado";
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
      <span className={`flex min-w-0 items-center gap-1.5 ${fiado ? "font-semibold text-amber-700" : "text-texto-2"}`}>
        {icono && (
          <span className="shrink-0 text-texto-3">
            <Icon name={icono} size={14} />
          </span>
        )}
        <span>{texto}</span>
      </span>
      <span className={`shrink-0 font-bold tabular-nums ${fiado ? "text-amber-700" : "text-texto"}`}>{fmtMoney(total)}</span>
    </div>
  );
}

/**
 * Las columnas. Angosto (el celular, el modal en el celular, una de las dos
 * columnas de Supervisión): el nombre y el total, con "3 u × Bs 10,00" abajo
 * del nombre. Desde 448 px de lista (@md: el modal del cierre en la compu, la
 * tarjeta de Supervisión a 1280 con el menú abierto): Producto · Cant. ·
 * Precio · Total. Es por el ancho de la LISTA y no de la pantalla: con
 * `lg:` a 1280 cada columna de Supervisión quedaba en ~245 px y los nombres se
 * cortaban en "PACEÑA BOT…". Anchos fijos para que las cifras queden
 * alineadas entre renglones y categorías, que son grillas distintas.
 */
const COLUMNAS = "grid-cols-[minmax(0,1fr)_auto] gap-x-3 @md:grid-cols-[minmax(0,1fr)_3rem_6rem_6.5rem]";

interface Grupo {
  clave: string;
  /** Sin nombre no lleva encabezado (lo pedido en las mesas no tiene categorías). */
  nombre?: string;
  unidades: number;
  total: number;
  renglones: RenglonVendido[];
}

function TablaDeProductos({ grupos, limite }: { grupos: Grupo[]; limite?: number }) {
  const [todos, setTodos] = useState(false);
  const porGrupo = grupos.map((g) => g.renglones.length);
  const recorte = renglonesVisibles(porGrupo, limite);
  const visibles = todos ? porGrupo : recorte.visibles;
  const cuantos = porGrupo.reduce((t, n) => t + n, 0);
  return (
    <div>
      {/* Los títulos son de las columnas que se ven con ancho; para el lector de
          pantalla cada renglón ya dice "3 u × Bs 10,00" (ver Renglon). */}
      <div
        aria-hidden
        className={`hidden ${COLUMNAS} mb-1.5 border-b border-borde-soft pb-1.5 text-[11px] font-bold uppercase tracking-wider text-texto-3 @md:grid`}
      >
        <span>Producto</span>
        <span className="text-right">Cant.</span>
        <span className="text-right">Precio</span>
        <span className="text-right">Total</span>
      </div>

      <div className="space-y-3">
        {grupos.map((g, i) =>
          visibles[i] > 0 ? (
            <div key={g.clave}>
              {g.nombre && <EncabezadoGrupo g={g} />}
              <ul className="divide-y divide-borde-soft">
                {g.renglones.slice(0, visibles[i]).map((r) => (
                  <Renglon key={r.clave} r={r} />
                ))}
              </ul>
            </div>
          ) : null,
        )}
      </div>

      {recorte.ocultos > 0 && (
        <button
          type="button"
          aria-expanded={todos}
          onClick={() => setTodos((v) => !v)}
          className="mt-1 inline-flex min-h-10 items-center gap-1.5 text-[13px] font-semibold text-primary-700 hover:underline"
        >
          <Icon name={todos ? "arrowUp" : "chevronDown"} size={15} />
          {todos ? "Ver menos" : `Ver los ${cuantos} productos`}
        </button>
      )}
    </div>
  );
}

/** La categoría: con ancho, sus unidades caen en la columna "Cant." y su total en "Total". */
function EncabezadoGrupo({ g }: { g: Grupo }) {
  return (
    <div className={`grid ${COLUMNAS} items-baseline border-b border-borde-soft pb-1`}>
      <h4 className="min-w-0 break-words text-[13px] font-bold text-texto">
        {g.nombre}
        <span className="font-normal text-texto-3 @md:sr-only"> · {fmtCantidad(g.unidades)} u</span>
      </h4>
      <span aria-hidden className="hidden text-right text-xs tabular-nums text-texto-3 @md:block">
        {fmtCantidad(g.unidades)}
      </span>
      <span aria-hidden className="hidden @md:block" />
      <span className="text-right text-xs font-semibold tabular-nums text-texto-2">{fmtMoney(g.total)}</span>
    </div>
  );
}

/**
 * Un producto. El nombre largo baja a un segundo renglón en vez de cortarse
 * ("PACEÑA BOT…" sin forma de leerlo entero); si pasa de dos, el nombre
 * completo queda en el `title`. "3 u × Bs 10,00" va abajo del nombre en
 * angosto y en las columnas con ancho; para el lector de pantalla queda
 * siempre el texto de abajo (las columnas se le esconden).
 */
function Renglon({ r }: { r: RenglonVendido }) {
  return (
    <li className={`grid ${COLUMNAS} items-baseline py-1.5 text-[13px]`}>
      <div className="min-w-0">
        <p className="line-clamp-2 break-words text-texto-2" title={r.nombre}>
          {r.nombre}
        </p>
        <p className="text-[12px] tabular-nums text-texto-3 @md:sr-only">{textoCantidadPorPrecio(r.cantidad, r.precio)}</p>
        {/* Cuántas de éstas salieron fiadas: a la vista también en las
            columnas, que no tienen dónde decirlo. */}
        {r.fiado ? <p className="text-[12px] font-semibold tabular-nums text-amber-700">{textoAlFiado(r.fiado)}</p> : null}
      </div>
      <span aria-hidden className="hidden text-right tabular-nums text-texto-2 @md:block">
        {fmtCantidad(r.cantidad)}
      </span>
      {r.precio == null ? (
        <span
          aria-hidden
          className="hidden text-right text-[12px] italic text-texto-3 @md:block"
          title="Se vendió a distintos precios en el turno: el total es la suma de cada venta."
        >
          varios precios
        </span>
      ) : (
        <span aria-hidden className="hidden text-right tabular-nums text-texto-3 @md:block">
          {fmtMoney(r.precio)}
        </span>
      )}
      <span className="text-right font-bold tabular-nums text-texto">{fmtMoney(r.total)}</span>
    </li>
  );
}
