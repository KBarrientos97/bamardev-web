import { agruparHijas, tieneHijas } from "../../lib/agregados/hijas";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Chips } from "../../components/filtros";
import { Icon } from "../../components/Icon";
import InputMonto from "../../components/InputMonto";
import { QrParaCobrar } from "../../components/QrCobro";
import CuentasPorCobrar from "./CuentasPorCobrar";
import { DialogoAnular } from "./DialogoAnular";
import {
  Badge,
  Boton,
  Campo,
  Cargando,
  ErrorMsg,
  Modal,
  Vacio,
} from "../../components/ui";
import { api, type PagoEntrega } from "../../lib/api";
import { atajosDeEfectivo } from "../../lib/billetes";
import { aCentavos, cubre, esPositivo, excede, restoEnEfectivo, vuelto } from "../../lib/dinero";
import { leerMonto, montoParaEditar } from "../../lib/montoTecleado";
import { recibidoSugerido } from "../../lib/pedidosWeb/cobro";
import { nombreServicio } from "../../lib/pedidosWeb/entrega";
import { fmtFechaHora, fmtHora, fmtMoney, fmtNum } from "../../lib/format";
import { abiertaDesde } from "./turnoDeCaja";
import { Telefono } from "../../lib/telefono";
import { tienePermiso, tieneFeature } from "../../lib/permisos";
import { esPasteleria, marcaConsumo } from "../../lib/rubro";
import { modulosDeCuotaVenta, nombreDeLinea } from "../../lib/academia/cobroCuotas";
import { juntarPorForma } from "../../lib/pasteleria/linea";
import { useApi } from "../../lib/useApi";
import { enlaceWhatsApp, mensajePedido, pedidoDeVenta } from "../../lib/mensajePedido";
import { useHayVariasSucursales, useRotuloSucursal } from "../../lib/useHayVariasSucursales";
import { conCopia } from "../../lib/offline/copias";
import { formaPagoFaltante } from "../../lib/formaPagoFaltante";
import { porSubir, useColaOffline, usePedidosEncolados } from "../../lib/offline/cola";
import { plataformasQueRegistra, puedeAnularPedidos } from "../../lib/pedidosPlataforma/acceso";
import type { PedidoPlataforma } from "../../lib/pedidosPlataforma/tipos";
import DialogoAnularPedido from "../reportes/vistas/DialogoAnularPedido";
import { DetallePedidoDelTurno, FilaPedidoDelTurno, PedidosSinSubir } from "./PedidosDelTurno";
import { mezclarPorHora, pendientesDelTurno, resumenDePedidos, textoResumenPedidos } from "./mezclaDelTurno";
import { filtroVigente, opcionesDeFiltro, pasaElFiltro, type FiltroDelTurno } from "./filtrosDelTurno";
import { motivosRevision, requiereRevision } from "../../lib/revisionVenta";
import AvisoSinSubir from "../../components/offline/AvisoSinSubir";
import VentasSinSubir from "../../components/offline/VentasSinSubir";
import { useAuth } from "../../store/AuthContext";
import type { Caja, ModificacionVenta, Venta } from "../../types";
import { cambioDeProductos, motivoNoModificable, plataDelCambio, rubroModificaVentas, tienePlatosConReceta } from "./cambioDeVenta";
import { direccionParaMostrar } from "../repartidor/direccionEntrega";
import { enEspera, textoMotivo } from "../../lib/entregaFallida";
import EnEsperaDeLaCaja from "../reparto/EnEsperaDeLaCaja";
import CambiarUbicacion from "../reparto/CambiarUbicacion";
import { pinDeEntrega } from "../../lib/ubicacionEntrega";

export default function PantallaHistorial({
  caja,
  onAtras,
  onCierre,
  onVerComprobante,
  onModificar,
}: {
  caja: Caja;
  onAtras: () => void;
  onCierre: () => void;
  /** Abre el recibo de una venta ya hecha (el POS es quien tiene esa pantalla). */
  onVerComprobante: (venta: Venta) => void;
  /**
   * Abre el cambio de productos de una venta ya cobrada (15-nov; el POS es
   * quien tiene el catálogo). Sin esto no se ofrece.
   */
  onModificar?: (venta: Venta) => void;
}) {
  const { puede, negocio, usuario, rubro } = useAuth();
  const hayVariasSucursales = useHayVariasSucursales();
  // Con copia en la app del iPhone (Android: `historial_ventas_{caja}`): sin
  // señal se ve lo que ya había subido, más lo cobrado sin internet.
  const ventas = useApi(() => conCopia(`historial:${caja.id}`, () => api.getVentas(caja.id)), [caja.id]);
  // Los pedidos por entregar: los de delivery son del reparto y los de
  // recoger, de la caja (el backend le da a quien vende sólo los RECOGER).
  // Sin ninguna de las dos features no se piden (QA M-11, un salón de
  // belleza: era un 403). Con sólo `delivery` acá, un restaurante Básico no
  // veía sus pedidos para recoger de otro turno y quedaban sin cobrar (14-oct).
  const conPedidos = tieneFeature(negocio?.features, "delivery") || tieneFeature(negocio?.features, "recoger");
  const pendientes = useApi(
    () => (conPedidos ? api.getPedidosPendientes() : Promise.resolve([] as Venta[])),
    [conPedidos],
  );
  const [detalle, setDetalle] = useState<Venta | null>(null);
  const [entregando, setEntregando] = useState<Venta | null>(null);
  // Quien maneja el reparto también cobra un delivery acá (18-nov): el
  // repartidor volvió con la plata. Ver `seEntregaEnCaja`.
  const cobraDelivery = tienePermiso(usuario, "delivery.asignar");

  // Los pedidos de Yango y PedidosYa de esta caja (PLAN-PEDIDOS-PLATAFORMA
  // §10.2): se mezclan con las ventas pero NO son ventas y no suman a nada.
  // La ruta pide `plataformas.registrar` y una de las dos features (si no, 403):
  // sin eso el historial es el de siempre y ni se llama. Falla en silencio, como
  // los créditos: un backend viejo (404) o un corte no tienen por qué esconder
  // las ventas. Con copia, como las ventas, para verlos sin señal.
  const conPlataformas = plataformasQueRegistra(negocio?.features, usuario).length > 0;
  const pedidosPl = useApi(
    () =>
      conPlataformas
        ? conCopia(`historial-plataformas:${caja.id}`, () => api.pedidosPlataformaDeLaCaja(caja.id)).catch(() => ({
            pedidos: [] as PedidoPlataforma[],
          }))
        : Promise.resolve({ pedidos: [] as PedidoPlataforma[] }),
    [conPlataformas, caja.id],
  );
  const pedidosDelTurno = conPlataformas ? (pedidosPl.datos?.pedidos ?? []) : [];
  const colaPedidos = usePedidosEncolados();
  const pendientesPl = conPlataformas ? pendientesDelTurno(colaPedidos, caja.id, pedidosDelTurno) : [];
  // El resumen aparte (sin los anulados): lo de la cola cuenta como lo del servidor.
  const resumenPl = textoResumenPedidos(
    resumenDePedidos([
      ...pedidosDelTurno,
      ...pendientesPl.map((p) => ({ plataforma: p.resumen.plataforma, total: p.resumen.total, anuladoEn: null })),
    ]),
    fmtMoney,
  );
  const [pedidoAbierto, setPedidoAbierto] = useState<PedidoPlataforma | null>(null);
  const [anulandoPedido, setAnulandoPedido] = useState<PedidoPlataforma | null>(null);

  const todas = ventas.datos ?? [];
  /**
   * Los filtros rápidos (22-nov; antes había sólo «a revisar», C1): Todo,
   * Ventas, Delivery, Recojo, cada plataforma, Modificadas, Anuladas y A
   * revisar, de una sola elección. Es local, sobre la misma lista del turno:
   * así funciona también con la copia offline. La lista se arma con TODO y
   * después se filtra; los totales de arriba no miran el filtro. Una pastilla
   * sólo sale si filtra algo, y si la elegida deja de estar (se recargó y ya no
   * hay anuladas) se vuelve a «Todo» y ahí queda: si no, el filtro quedaría
   * prendido y oculto, con la lista vacía.
   */
  const delTurno = mezclarPorHora(todas, pedidosDelTurno);
  const opcionesFiltro = opcionesDeFiltro(delTurno);
  const [elegido, setElegido] = useState<FiltroDelTurno>("todo");
  const filtro = filtroVigente(elegido, opcionesFiltro);
  if (filtro !== elegido) setElegido(filtro);
  const filas = filtro === "todo" ? delTurno : delTurno.filter((f) => pasaElFiltro(f, filtro));
  // Las cobradas sin internet también son del turno: cuentan en el resumen,
  // como en Android (las rechazadas no, porque no van a llegar).
  const sinSubir = porSubir(useColaOffline()).map((v) => v.recibo);
  // No cuenta los pedidos contra entrega que todavía no se cobraron (DEL-4,
  // 28-oct). Nacen APROBADO en la caja de quien los tomó, sin pagos: se
  // sumaban en "N ventas · Bs X" y en "Vendido" como si la plata estuviera, y
  // la cajera veía más de lo que tenía. La app y Reportes los dejan afuera
  // hasta que se cobran; siguen en la lista, marcados "Por entregar". No mira
  // el rubro, como la app (`construirHistorial`): una farmacia o un minimarket
  // con delivery tenía el mismo número inflado (hay test de farmacia).
  //
  // Ojo, no es "lo que entró a la caja": una venta fiada suma entera, como en
  // el "Total vendido" del cierre, y lo fiado (total − adelanto) va aparte en
  // "Incluye Bs X fiado, no entró a caja". Sin la nota, la cajera veía más de lo
  // que tenía en el cajón; Android restaba el saldo y "Ventas de hoy" no daba
  // el número del cierre. Desde el 29-oct las dos hacen lo mismo que el cierre.
  const aprobadas = [...sinSubir, ...todas.filter((v) => v.estado === "APROBADO")].filter(
    (v) => !porCobrarAlEntregar(v),
  );
  const totalVendido = aCentavos(aprobadas.reduce((s, v) => s + v.total, 0));
  const fiado = aCentavos(
    aprobadas.reduce((s, v) => (v.credito ? s + v.total - (v.credito.adelanto ?? 0) : s), 0),
  );
  const porEntregar = pendientes.datos ?? [];

  const navigate = useNavigate();
  /**
   * Lo fiado que sigue abierto. Falla en silencio: si el plan no incluye
   * "fiado" el backend responde 403 y el bloque simplemente no aparece.
   */
  const creditos = useApi(() => api.getCreditos().catch(() => []), []);
  /**
   * Lo que fió este cajero en su turno (BUG-finanzas-10). `CuentasPorCobrar`
   * tenía el renglón "· Bs X fiado en tu turno" pero nadie le pasaba el
   * número: viene de `/creditos/resumen`, medido contra la caja abierta de
   * quien pregunta (como la app). Falla en silencio como la lista: sin el
   * dato, el renglón no sale.
   */
  const conCreditos = puede("creditos");
  const resumenCreditos = useApi(
    () => (conCreditos ? api.getResumenCreditos().catch(() => null) : Promise.resolve(null)),
    [conCreditos],
  );
  const fiadoEnTurno = resumenCreditos.datos?.fiadoEnTurno;
  const fiadoDelTurno = typeof fiadoEnTurno === "number" ? fiadoEnTurno : undefined;

  // En la PC (26-oct): la barra de lado a lado y dos columnas, las ventas a
  // la izquierda y el turno a la derecha. Antes era la columna del celular en
  // el medio, con la barra blanca cortada. En el celular queda igual.
  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-borde bg-white py-3 px-[max(1rem,calc(50%-24rem+1rem))] lg:px-[max(1.5rem,calc(50%-36rem+1.5rem))]">
        <div className="flex items-center gap-2">
          <button
            onClick={onAtras}
            aria-label="Volver"
            className="rounded-lg p-1.5 text-texto-2 hover:bg-muted"
          >
            <Icon name="arrowLeft" size={20} />
          </button>
          <div>
            <h1 className="text-[15px] font-bold text-texto">Ventas del turno</h1>
            <p className="text-xs text-texto-3">
              {aprobadas.length} {aprobadas.length === 1 ? "venta" : "ventas"} ·{" "}
              {fmtMoney(totalVendido)}
              {esPositivo(fiado) && <span className="text-warning-text"> · {fmtMoney(fiado)} fiado</span>}
            </p>
            {/* Aparte y sin sumar: no son ventas ni entraron a la caja. */}
            {resumenPl && <p className="text-xs text-texto-3">{resumenPl}</p>}
          </div>
        </div>
        <Boton variante="ghost" icono="lock" onClick={onCierre}>
          Cerrar caja
        </Boton>
      </div>

      {/* El lugar de la barra de scroll, siempre reservado: con un filtro la
          lista se achica, la barra se iba y las dos columnas saltaban de costado. */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto [scrollbar-gutter:stable] py-4 px-[max(1rem,calc(50%-24rem+1rem))] lg:px-[max(1.5rem,calc(50%-36rem+1.5rem))] lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:content-start lg:items-start lg:gap-6 lg:space-y-0 lg:py-6">
        {/* En el celular va arriba de las ventas; en la PC, a la derecha. */}
        <aside className="space-y-5 lg:sticky lg:top-0 lg:col-start-2 lg:row-start-1">
          <ResumenTurno caja={caja} ventas={aprobadas.length} total={totalVendido} fiado={fiado} />
          {/* Antes que las ventas: es la plata que NO está en el cajón, y es lo
              que la cajera necesita ver antes de cerrar. */}
          {conCreditos && (
            <CuentasPorCobrar
              creditos={creditos.datos ?? []}
              fiadoDelTurno={fiadoDelTurno}
              onVerTodos={() => navigate("/creditos")}
            />
          )}

          {/* La pastelería no vende sin internet: no puede decir «podés seguir cobrando». */}
          {!esPasteleria(rubro) && <AvisoSinSubir />}
          {/* Lo cobrado sin internet va primero, como en la app: es lo que
              todavía no está en el servidor (ni en el arqueo). */}
          <VentasSinSubir onVerTicket={(v) => onVerComprobante(v)} />
          <PedidosSinSubir pedidos={pendientesPl} />

          {porEntregar.length > 0 && (
            <section>
              <h2 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-texto-4">
                Pedidos pendientes ({porEntregar.length})
              </h2>
              <ul className="space-y-2">
                {porEntregar.map((p) => (
                  // Toda la fila abre el detalle, igual que en la app desde
                  // `eab8574`: antes acá no pasaba nada al tocarla, y el cajero no
                  // tenía forma de ver el teléfono o la nota del pedido sin ir a
                  // buscar la venta.
                  <li
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setDetalle(p)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setDetalle(p);
                      }
                    }}
                    className="card cursor-pointer p-3.5 transition-shadow hover:shadow-md"
                  >
                    {/* Nada cortado con «…» (QA 18-nov: «Calle Jordán 120 · Pedr…»):
                        el texto baja de renglón y el botón va abajo, a lo ancho. */}
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warning-bg text-warning-text">
                        <Icon name={p.tipoPedido === "DELIVERY" ? "truck" : "clock"} size={19} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-[13px] font-bold text-texto">
                          {p.clienteNombre ?? "Sin nombre"}
                        </p>
                        {/* Con varios locales, de cuál es: quien administra ve los pendientes de
                            todos, y «Cobrar y entregar» no decía de qué sede (QA R2, M6). El cobro
                            entra a la caja de ese local, no a la de acá. */}
                        {hayVariasSucursales && p.almacen?.nombre && (
                          <p className="break-words text-[11px] font-semibold text-texto-2">{p.almacen.nombre}</p>
                        )}
                        <p className="break-words text-xs text-texto-3">
                          {/* Sin dirección (un pedido de la página que sólo marcó el pin)
                              no queda un renglón vacío ni uno que arranca con « · ». */}
                          {[
                            p.tipoPedido === "DELIVERY" ? direccionParaMostrar(p) : "Pasa a recoger",
                            p.repartidor ? p.repartidor.nombre : p.entregaExterna ? `Envío por ${nombreServicio(p.entregaExterna)}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[13px] font-bold text-texto">{fmtMoney(p.total)}</p>
                        <Badge tono={p.prepagado ? "verde" : "amarillo"} className="whitespace-nowrap">
                          {p.prepagado ? "Pagado" : "Cobra al entregar"}
                        </Badge>
                      </div>
                    </div>
                    {/* «No se pudo entregar» (20-nov): el repartidor vuelve con
                        el pedido y la caja decide. Se marca en la fila para
                        que no se pierda entre los demás pendientes. */}
                    {enEspera(p) && (
                      <p className="mt-2 rounded-lg bg-danger-suave px-2.5 py-1.5 text-xs font-semibold text-danger-text">
                        En espera de la caja · {textoMotivo(p.entregaFallidaMotivo)}
                      </p>
                    )}
                    {/* Un RECOGER lo cierra quien está en la caja: el cliente
                        pasa por el mostrador y no hay nadie más que lo haga —
                        sin esto el pedido quedaba pendiente para siempre. Un
                        DELIVERY propio, además del repartidor, quien maneja el
                        reparto (18-nov): el repartidor volvió con la plata. */}
                    {seEntregaEnCaja(p, cobraDelivery) && (
                      <button
                        onClick={(e) => {
                          // Que el botón no abra además el detalle de la fila.
                          e.stopPropagation();
                          setEntregando(p);
                        }}
                        className="mt-2.5 block w-full rounded-lg bg-primary px-3 py-2 text-[13px] font-bold text-white"
                      >
                        {textoEntregarEnCaja(p)}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>

        <section className="lg:col-start-1 lg:row-start-1">
          <h2 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-texto-4">
            Ventas
          </h2>
          {/* En el celular la fila se desliza; en la compu baja de renglón. */}
          {opcionesFiltro.length > 0 && (
            <div className="mb-2" role="group" aria-label="Filtrar las ventas del turno">
              <Chips valor={filtro} opciones={opcionesFiltro} onChange={setElegido} />
            </div>
          )}
          <ErrorMsg>{ventas.error}</ErrorMsg>
          {ventas.cargando ? (
            <Cargando />
          ) : filas.length === 0 ? (
            <div className="card">
              <Vacio
                icono="cart"
                titulo="Sin ventas todavía"
                texto="Las ventas de este turno aparecerán acá."
              />
            </div>
          ) : (
            // En la PC, una sola tarjeta con renglones: diez tarjetas sueltas a
            // lo ancho se leen como el celular estirado.
            <ul className="space-y-2 lg:card lg:space-y-0 lg:divide-y lg:divide-borde-soft lg:overflow-hidden">
              {filas.map((fila) => {
                if (fila.tipo === "pedido") {
                  return (
                    <FilaPedidoDelTurno
                      key={`pl-${fila.pedido.id}`}
                      p={fila.pedido}
                      onAbrir={() => setPedidoAbierto(fila.pedido)}
                    />
                  );
                }
                const v = fila.venta;
                // Sin cobrar todavía: no cuenta en lo vendido (ver arriba), y la
                // fila tiene que decir por qué en vez del tilde verde de cobrada.
                const sinCobrar = v.estado === "APROBADO" && porCobrarAlEntregar(v);
                return (
                <li key={v.id}>
                  <button
                    onClick={() => setDetalle(v)}
                    className="card flex w-full items-center gap-3 p-3.5 text-left transition-shadow hover:shadow-md lg:rounded-none lg:border-0 lg:px-5 lg:shadow-none lg:hover:bg-muted lg:hover:shadow-none"
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        v.estado === "ANULADO"
                          ? "bg-danger-bg text-danger-text"
                          : sinCobrar
                            ? "bg-warning-bg text-warning-text"
                            : "bg-primary-50 text-primary-700"
                      }`}
                    >
                      <Icon name={v.estado === "ANULADO" ? "x" : sinCobrar ? "clock" : "check"} size={19} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-[13px] font-bold text-texto">
                          {v.comprobante ?? `#${v.id}`}
                        </span>
                        {v.estado === "ANULADO" && <Badge tono="rojo">Anulada</Badge>}
                        {v.tipoPedido !== "LOCAL" && (
                          <Badge tono="marca">
                            {v.tipoPedido === "DELIVERY" ? "Delivery" : "Recojo"}
                          </Badge>
                        )}
                        {/* Si ya se entregó o sigue por entregar: antes lo decía
                            sólo el detalle, y un delivery entregado se veía
                            igual que uno que el repartidor todavía tiene encima
                            (DEL-4). Lo de la app (`PedidoDomicilioAdapter`). */}
                        {esPedido(v) && v.estado === "APROBADO" && (
                          <Badge tono={v.estadoEntrega === "ENTREGADO" ? "verde" : "amarillo"}>
                            {v.estadoEntrega === "ENTREGADO" ? "Entregado" : "Por entregar"}
                          </Badge>
                        )}
                        {requiereRevision(v) && <Badge tono="amarillo">A revisar</Badge>}
                        {/* Pastelería: la venta que entregó un pedido por encargo. */}
                        {v.pedidoEncargoId != null && <Badge tono="marca">Pedido</Badge>}
                        {/* Se le cambiaron productos después de cobrada (con
                            PIN): que se vea en la lista, sin abrir cada una. */}
                        {v.estado === "APROBADO" && (v.vecesModificada ?? 0) > 0 && (
                          <Badge tono="azul">Modificada</Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-texto-3">
                        {fmtHora(v.fecha)} · {v.items ?? 0}{" "}
                        {(v.items ?? 0) === 1 ? "artículo" : "artículos"}
                        {sinCobrar ? " · Cobra al entregar" : comoSePago(v) ? ` · ${comoSePago(v)}` : ""}
                      </p>
                      {/* El porqué en la misma fila: la marca sola obliga a
                          abrir cada venta para saber si es grave. */}
                      {requiereRevision(v) && motivosRevision(v).length > 0 && (
                        <p className="mt-0.5 text-xs font-semibold text-warning-text">
                          {motivosRevision(v).join(" · ")}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 text-sm font-bold ${
                        v.estado === "ANULADO"
                          ? "text-texto-4 line-through"
                          : sinCobrar
                            ? "text-texto-3"
                            : "text-texto"
                      }`}
                    >
                      {fmtMoney(v.total)}
                    </span>
                  </button>
                </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {pedidoAbierto && !anulandoPedido && (
        <DetallePedidoDelTurno
          p={pedidoAbierto}
          sucursal={hayVariasSucursales}
          onClose={() => setPedidoAbierto(null)}
          onAnular={puedeAnularPedidos(usuario) ? () => setAnulandoPedido(pedidoAbierto) : undefined}
        />
      )}
      {anulandoPedido && (
        <DialogoAnularPedido
          pedido={anulandoPedido}
          pideUsuario={!tienePermiso(usuario, "autorizar.pin")}
          onClose={() => setAnulandoPedido(null)}
          onAnulado={() => {
            setAnulandoPedido(null);
            setPedidoAbierto(null);
            // Tachado ya, sin esperar: el pedido sigue en la lista pero anulado.
            pedidosPl.recargar();
          }}
        />
      )}

      {entregando && (
        <EntregarRecoger
          pedido={entregando}
          delivery={entregando.tipoPedido === "DELIVERY" ? { envio: entregando.tarifaEnvio ?? 0 } : undefined}
          onClose={() => setEntregando(null)}
          onEntregado={() => {
            setEntregando(null);
            pendientes.recargar();
            ventas.recargar();
          }}
        />
      )}

      {detalle && (
        <DetalleVenta
          venta={detalle}
          onClose={() => setDetalle(null)}
          onCambioPedido={() => {
            setDetalle(null);
            // Reintentado, reasignado o cancelado: la lista de pendientes cambió.
            pendientes.recargar();
            ventas.recargar();
          }}
          onAnulada={() => {
            setDetalle(null);
            ventas.recargar();
            // Un pedido anulado deja de estar pendiente.
            pendientes.recargar();
          }}
          onEntregar={(v) => {
            setDetalle(null);
            setEntregando(v);
          }}
          onVerComprobante={(v) => {
            setDetalle(null);
            onVerComprobante(v);
          }}
          cajaId={caja.id}
          onModificar={
            onModificar
              ? (v) => {
                  setDetalle(null);
                  onModificar(v);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

/**
 * El turno de un vistazo, sólo en la PC: en el celular ya lo dice la barra de
 * arriba y no hay lugar para repetirlo.
 */
function ResumenTurno({
  caja,
  ventas,
  total,
  fiado,
}: {
  caja: Caja;
  ventas: number;
  total: number;
  fiado: number;
}) {
  return (
    <section aria-label="Resumen del turno" className="card hidden p-5 lg:block">
      <p className="text-[12px] font-bold uppercase tracking-wide text-texto-4">Turno</p>
      <p className="mt-1 text-sm text-texto-3">
        Abierta desde {abiertaDesde(caja.fechaApertura)}
        {caja.almacen ? ` · ${caja.almacen}` : ""}
      </p>
      <p className="mt-4 text-[12px] font-semibold text-texto-3">Vendido</p>
      <p className="text-3xl font-extrabold tabular-nums text-texto">{fmtMoney(total)}</p>
      {/* La misma nota que el "Total vendido" del cierre y que Android. */}
      {esPositivo(fiado) && (
        <p className="mt-0.5 text-[13px] font-semibold text-warning-text">
          Incluye {fmtMoney(fiado)} fiado, no entró a caja
        </p>
      )}
      <dl className="mt-4 space-y-1.5 border-t border-borde-soft pt-3 text-sm">
        <div className="flex justify-between">
          <dt className="text-texto-3">Ventas</dt>
          <dd className="font-semibold tabular-nums text-texto">{ventas}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-texto-3">Fondo de apertura</dt>
          <dd className="font-semibold tabular-nums text-texto">{fmtMoney(caja.montoApertura)}</dd>
        </div>
      </dl>
    </section>
  );
}

function DetalleVenta({
  venta,
  onClose,
  onAnulada,
  onEntregar,
  onVerComprobante,
  cajaId,
  onModificar,
  onCambioPedido,
}: {
  venta: Venta;
  onClose: () => void;
  onAnulada: () => void;
  /** Se decidió un delivery en espera (reintentar, reasignar, cancelar). */
  onCambioPedido?: () => void;
  /** Entregar (o cobrar y entregar) un pedido de recoger que sigue pendiente. */
  onEntregar?: (venta: Venta) => void;
  /** Reimprimir el comprobante de un pedido ya cobrado. */
  onVerComprobante?: (venta: Venta) => void;
  /** La caja abierta del POS: sólo se modifican las ventas de ese turno. */
  cajaId?: number;
  /** Cambiar los productos de la venta (con PIN). Recibe la venta ENTERA. */
  onModificar?: (venta: Venta) => void;
}) {
  const { usuario, rubro, negocio } = useAuth();
  // Con varios locales, el mensaje al cliente dice de cuál sale su pedido.
  const hayVariasSucursales = useHayVariasSucursales();
  const rotuloSede = useRotuloSucursal();
  const completa = useApi(() => api.getVenta(venta.id), [venta.id]);
  const [anulando, setAnulando] = useState(false);

  const v = completa.datos ?? venta;

  // En una farmacia no hay mesas: la venta se guarda como de local y cada
  // renglón salía marcado "Mesa". Misma regla que el ticket (PantallaRecibo):
  // se pregunta por el RUBRO, no por `incluye("mesa_llevar")`, que depende del
  // plan y le borraría la marca a un restaurante que siempre la tuvo.
  const mostrarConsumo = marcaConsumo(rubro);

  /**
   * Se anula también lo cobrado por QR o mixto (desde el 1-oct-2026).
   *
   * Antes sólo se anulaba lo cobrado 100% en efectivo: con QR la plata ya
   * estaba en la cuenta y anular "la borraba del sistema". Pero anular no es
   * devolver la plata, es el asiento: el stock vuelve, la venta sale del total
   * y, en una farmacia, el libro de controlados la marca anulada. Bloquearlo no
   * evitaba la devolución (el cliente igual se iba con su plata), dejaba el
   * stock y el libro mintiendo. La plata vuelve por el mismo medio por el que
   * entró, y el diálogo lo dice antes de confirmar (`DialogoAnular`).
   *
   * La app todavía tiene la regla vieja (`DetalleVentaFragment.puedeAnular`).
   */
  // Se ofrece con el permiso de anular, como la app (`Permisos.anulaVentas`),
  // y el PIN de un encargado se pide siempre en el diálogo. Hasta el 28-oct se
  // escondía sin la feature `autorizacion_pin`, pero el backend desató el PIN
  // de esa feature el 19-oct (`autorizar.pin` es del núcleo): un negocio al
  // que el panel se la apagara se quedaba sin "Anular" aunque el servidor lo
  // dejaba (BUG-admin-7).
  const puedeAnular = v.estado === "APROBADO" && tienePermiso(usuario, "ventas.anular");

  /**
   * Modificar la venta (15-nov): cambiarle productos después de cobrada, en
   * vez de anularla y hacer otra. Con el mismo permiso que anular —y el PIN de
   * un encargado, que se pide siempre al confirmar— porque abre la misma
   * puerta: achicar una venta cobrada. Sólo la de mostrador del turno abierto,
   * sin nada atado (fiado, mesa, descuento…), y recién con la venta ENTERA
   * leída: de ahí salen los renglones, los pagos y la versión que se cambia.
   */
  const puedeModificar =
    !!onModificar &&
    !!completa.datos &&
    tienePermiso(usuario, "ventas.anular") &&
    rubroModificaVentas(rubro) &&
    motivoNoModificable(completa.datos, cajaId) === null;
  const cambios = v.modificaciones ?? [];

  /**
   * El bloque de pedido (recoger / domicilio), con las mismas reglas que la
   * app (`HostEntregaDetalle.accionPara`):
   *
   * - un RECOGER pendiente lo entrega quien está en la caja: el cliente pasa
   *   por el mostrador y no hay nadie más que lo haga;
   * - un DELIVERY lo cobra y entrega el repartidor; desde el 18-nov, uno
   *   propio también quien maneja el reparto (`delivery.asignar`): el
   *   repartidor volvió con la plata. El de un servicio externo avanza desde
   *   Pedidos web (ver `seEntregaEnCaja`);
   * - el comprobante se ofrece sólo cuando ya no queda nada por cobrar
   *   (prepagado o entregado): un comprobante de algo impago se lee como
   *   recibo de pago.
   */
  const esPedido = v.tipoPedido !== "LOCAL";
  const entregado = v.estadoEntrega === "ENTREGADO";
  const pendiente = esPedido && v.estado === "APROBADO" && v.estadoEntrega === "PENDIENTE";
  // Si lo lleva un servicio externo se sabe por la fila de la lista, por si el
  // detalle completo no lo trae: ése no se entrega desde acá.
  const pedidoDeEntrega: Venta = { ...v, entregaExterna: v.entregaExterna ?? venta.entregaExterna ?? null };
  // Una venta de mostrador ya está cobrada: su recibo se puede volver a dar
  // (QA PER-08: una vez que se salía del recibo no había forma de reimprimirlo).
  const conComprobante = v.estado === "APROBADO" && (!esPedido || v.prepagado || entregado);
  // La espera la trae la fila de pendientes aunque el detalle completo no la mande.
  const enEsperaDe: Venta = {
    ...v,
    entregaFallidaEn: v.entregaFallidaEn ?? venta.entregaFallidaEn ?? null,
    entregaFallidaMotivo: v.entregaFallidaMotivo ?? venta.entregaFallidaMotivo ?? null,
    entregaFallidaNota: v.entregaFallidaNota ?? venta.entregaFallidaNota ?? null,
    repartidor: v.repartidor ?? venta.repartidor ?? null,
  };

  return (
    <>
      <Modal
        abierto
        titulo={v.comprobante ?? `Venta #${v.id}`}
        subtitulo={fmtHora(v.fecha)}
        onClose={onClose}
        acciones={
          <>
            {conComprobante && onVerComprobante && (
              <Boton variante="ghost" icono="fileText" onClick={() => onVerComprobante(v)}>
                Ver comprobante
              </Boton>
            )}
            {pendiente && onEntregar && seEntregaEnCaja(pedidoDeEntrega, tienePermiso(usuario, "delivery.asignar")) && (
              <Boton icono="check" onClick={() => onEntregar(pedidoDeEntrega)}>
                {textoEntregarEnCaja(v)}
              </Boton>
            )}
            {puedeModificar && (
              // "Modificar" a secas en el botón: con "Modificar venta" los tres
              // no entraban en un renglón (ni en la compu ni en el celular) y
              // «Anular venta» bajaba solo. El nombre entero queda para el
              // lector de pantalla.
              <Boton
                variante="ghost"
                icono="edit"
                aria-label="Modificar venta"
                title="Cambiar los productos de esta venta"
                onClick={() => onModificar!(completa.datos!)}
              >
                Modificar
              </Boton>
            )}
            {puedeAnular && (
              <Boton variante="danger" icono="x" onClick={() => setAnulando(true)}>
                Anular venta
              </Boton>
            )}
          </>
        }
      >
        {completa.cargando ? (
          <Cargando />
        ) : (
          <div className="space-y-4">
            {v.estado === "ANULADO" && (
              <div className="rounded-xl bg-danger-bg px-3.5 py-2.5 text-[13px] text-danger-text">
                <p className="font-bold">Venta anulada</p>
                {v.motivoAnulacion && <p className="mt-0.5">Motivo: {v.motivoAnulacion}</p>}
                {v.anulacionAutorizadaPor && (
                  <p className="mt-0.5">Autorizó: {v.anulacionAutorizadaPor}</p>
                )}
              </div>
            )}

            {/* Se le cambiaron productos después de cobrada: qué salió, qué
                entró, la plata, quién lo hizo y quién puso el PIN. Lo ve
                cualquiera que abra la venta; el dueño, además, en Reportes. */}
            {cambios.length > 0 && (
              <div className="rounded-xl bg-info-bg px-3.5 py-2.5 text-[13px] text-info-text">
                <p className="font-bold">
                  {cambios.length === 1 ? "Venta modificada" : `Venta modificada ${cambios.length} veces`}
                </p>
                <ul className="mt-1 space-y-2">
                  {cambios.map((c) => (
                    <CambioDeLaVenta key={c.id} cambio={c} />
                  ))}
                </ul>
              </div>
            )}

            {/* La venta vale (ya se cobró); la marca dice qué mirar. Casi
                siempre viene de un equipo que vendió sin señal con datos
                viejos: precio, cupo, límite de fiado o stock. */}
            {/* El repartidor avisó «No se pudo entregar»: lo que dijo y, para
                quien maneja el reparto, qué hacer (20-nov). */}
            {pendiente && v.tipoPedido === "DELIVERY" && enEspera(enEsperaDe) && (
              <EnEsperaDeLaCaja
                venta={enEsperaDe}
                puedeDecidir={tienePermiso(usuario, "delivery.asignar")}
                onCambio={() => onCambioPedido?.()}
              />
            )}

            {/* El pin de un delivery propio pendiente (20-nov): la cajera lo
                agrega cuando el cliente manda su ubicación por WhatsApp. */}
            {pendiente && v.tipoPedido === "DELIVERY" && !pedidoDeEntrega.entregaExterna && tienePermiso(usuario, "delivery.asignar") && (
              <CambiarUbicacion
                ventaId={v.id}
                actual={pinDeEntrega({ latitud: v.latitud ?? venta.latitud, longitud: v.longitud ?? venta.longitud, pedidoWeb: v.pedidoWeb ?? venta.pedidoWeb })}
                onGuardado={() => onCambioPedido?.()}
              />
            )}

            {/* Pastelería: de qué pedido es y cuánto ya estaba cobrado. */}
            {v.pedidoEncargo && (
              <div className="rounded-xl bg-primary-50 px-3.5 py-2.5 text-[13px] text-primary-700">
                <p className="font-bold">Entrega del pedido {v.pedidoEncargo.codigo}</p>
                <p className="mt-0.5">
                  {v.clienteNombre ? `${v.clienteNombre} · ` : ""}el anticipo de{" "}
                  {fmtMoney(v.pedidoEncargo.anticipado)} ya estaba cobrado; al entregar entraron{" "}
                  {fmtMoney(aCentavos(v.total - v.pedidoEncargo.anticipado))}.
                </p>
              </div>
            )}

            {requiereRevision(v) && (
              <div className="rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] text-warning-text">
                <p className="font-bold">A revisar</p>
                {motivosRevision(v).length > 0 ? (
                  <ul className="mt-0.5 list-disc pl-4">
                    {motivosRevision(v).map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-0.5">El sistema la marcó para que alguien la mire.</p>
                )}
              </div>
            )}

            {esPedido && (
              <div className="rounded-xl bg-muted p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-bold text-texto">
                      {v.clienteNombre ?? "Sin nombre"}
                    </p>
                    <p className="mt-0.5 text-xs text-texto-3">
                      {v.tipoPedido === "DELIVERY"
                        ? direccionParaMostrar({ ...v, pedidoWeb: v.pedidoWeb ?? venta.pedidoWeb })
                        : "Recoge en tienda"}
                    </p>
                    <p className={`mt-0.5 text-xs ${v.clienteTelefono ? "text-texto-2" : "text-texto-4"}`}>
                      {v.clienteTelefono ? Telefono.paraMostrar(v.clienteTelefono) : "Sin teléfono"}
                    </p>
                  </div>
                  <Badge tono={entregado || v.prepagado ? "verde" : "amarillo"}>
                    {entregado ? "Entregado" : v.prepagado ? "Pagado en caja" : "Cobra a la entrega"}
                  </Badge>
                </div>

                {v.clienteTelefono && (
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    <a
                      href={`tel:${Telefono.paraLlamada(v.clienteTelefono)}`}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-borde bg-white px-3 py-2 text-xs font-semibold text-texto-2 hover:border-primary hover:text-primary-700"
                    >
                      <Icon name="phone" size={14} />
                      Llamar al cliente
                    </a>
                    <a
                      href={
                        // Sin entregar: el chat abre con el mensaje del pedido ya
                        // escrito, el mismo de la app (Kevin, 15-oct). Para recoger
                        // no dice que el delivery llegó (ver mensajePedido).
                        entregado
                          ? `https://wa.me/${Telefono.paraWhatsApp(v.clienteTelefono)}`
                          : enlaceWhatsApp(
                              Telefono.paraWhatsApp(v.clienteTelefono),
                              mensajePedido(
                                pedidoDeVenta(
                                  // `GET /ventas/:id` no trae `pedidoWeb`: se conserva el de la lista (QA R2, M1).
                                  { ...v, pedidoWeb: v.pedidoWeb ?? venta.pedidoWeb },
                                  hayVariasSucursales ? v.almacen?.nombre : null,
                                  rotuloSede,
                                ),
                                negocio?.nombre,
                                negocio,
                                "CAJA",
                              ),
                            )
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-borde bg-white px-3 py-2 text-xs font-semibold text-texto-2 hover:border-primary hover:text-primary-700"
                    >
                      <Icon name="phone" size={14} />
                      WhatsApp al cliente
                    </a>
                  </div>
                )}

                {v.notaPedido && (
                  <p className="mt-2.5 rounded-lg bg-white px-3 py-2 text-[13px] italic text-texto-2">
                    <span className="font-semibold not-italic text-texto-3">Nota del pedido: </span>
                    {v.notaPedido}
                  </p>
                )}

                {/* Uno por renglón, con las mismas etiquetas que la app. "Atendido
                    por" es el que tomó el pedido en caja, no el repartidor. */}
                <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5">
                  <DatoPedido etiqueta="Pedido realizado" valor={fmtFechaHora(v.fecha)} />
                  {v.tipoPedido === "RECOGER" && v.minutosEstimados != null && (
                    <DatoPedido etiqueta="Recoge estimado" valor={`~${v.minutosEstimados} min`} />
                  )}
                  {v.tipoPedido === "DELIVERY" && (
                    <DatoPedido
                      etiqueta={!v.repartidor && v.entregaExterna ? "Envío" : "Repartidor"}
                      valor={v.repartidor?.nombre ?? (v.entregaExterna ? `Envío por ${nombreServicio(v.entregaExterna)}` : "Sin asignar")}
                    />
                  )}
                  <DatoPedido etiqueta="Atendido por" valor={v.cajero ?? "—"} />
                </dl>
              </div>
            )}

            <ul className="divide-y divide-borde-soft">
              {agruparHijas(v.detalles ?? []).map(({ linea: d, hijas }, i) => (
                <li key={i} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] text-texto">
                      <span className="font-bold">{fmtNum(d.cantidad)}×</span> {nombreDeLinea(d, v)}
                    </p>
                    {/* Plato con receta: cómo se armó («Pierna y contra · Sin
                        fideo»), debajo del nombre como en el comprobante. */}
                    {d.armadoTexto && <p className="text-xs italic text-texto-3">{d.armadoTexto}</p>}
                    {/* Los toppings (PLAN-AGREGADOS §7.3), debajo de su vaso. */}
                    {hijas.map((h, j) => (
                      <p key={j} className="flex justify-between gap-3 pl-3 text-xs text-texto-3">
                        <span className="min-w-0">
                          + {h.cantidad !== 1 ? `${fmtNum(h.cantidad)} × ` : ""}
                          {h.producto}
                        </span>
                        <span className="shrink-0 font-semibold">{h.incluido || h.subtotal === 0 ? "incluido" : fmtMoney(h.subtotal)}</span>
                      </p>
                    ))}
                    {/* D6: qué módulos cubre la cuota, con su nombre. */}
                    {textoModulosDeLinea(d, v) && <p className="text-xs text-texto-3">{textoModulosDeLinea(d, v)}</p>}
                    {(mostrarConsumo || d.nota) && (
                      <div className="mt-0.5 flex items-center gap-1.5">
                        {mostrarConsumo && (
                          <Badge tono={d.consumo === "MESA" ? "marca" : "gris"}>
                            {d.consumo === "MESA" ? "Mesa" : "Llevar"}
                          </Badge>
                        )}
                        {/* Una palabra larga sin espacios se parte en cualquier lado (3-dic: se salía de la línea). */}
                        {d.nota && <span className="min-w-0 wrap-anywhere text-xs italic text-texto-3">{d.nota}</span>}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 text-[13px] font-bold">{fmtMoney(d.subtotal)}</span>
                </li>
              ))}
            </ul>

            {tieneHijas(v.detalles) && v.estado === "APROBADO" && (
              <p className="mb-3 rounded-lg bg-muted px-3 py-2 text-xs text-texto-2">
                Esta venta tiene toppings: para cambiarla, anulala y cargala de nuevo.
              </p>
            )}
            {/* Lo mismo con platos con receta (2-dic): «Modificar» no se ofrece y se dice por qué. */}
            {!tieneHijas(v.detalles) && tienePlatosConReceta(v) && v.estado === "APROBADO" && (
              <p className="mb-3 rounded-lg bg-muted px-3 py-2 text-xs text-texto-2">
                Esta venta tiene platos con receta: para cambiarla, anulala y cargala de nuevo.
              </p>
            )}

            <dl className="space-y-1 border-t border-borde pt-3 text-sm">
              <div className="flex justify-between text-base font-extrabold text-texto">
                <dt>{esPedido ? "Total del pedido" : "Total"}</dt>
                <dd>{fmtMoney(v.total)}</dd>
              </div>
              {esPedido && v.tarifaEnvio > 0 && (
                <div className="flex justify-between text-texto-2">
                  <dt>Tarifa de envío</dt>
                  <dd>{fmtMoney(v.tarifaEnvio)}</dd>
                </div>
              )}
              {/* Sólo mientras falte cobrar: ya cobrado, "a cobrar" sería 0 y confunde. */}
              {esPedido && !v.prepagado && !entregado && (
                <div className="flex justify-between font-bold text-texto">
                  <dt>Total a cobrar</dt>
                  <dd>{fmtMoney(v.totalACobrar ?? v.total + v.tarifaEnvio)}</dd>
                </div>
              )}
              {(v.pedidoEncargo ? juntarPorForma(v.pagos ?? []) : (v.pagos ?? [])).map((p, i) =>
                // Un pago en negativo es plata que SALIÓ por ese medio: la
                // diferencia de un cambio devuelta en efectivo en una venta
                // que se había cobrado por QR. Se dice con palabras.
                p.monto < 0 ? (
                  <div key={i} className="flex justify-between gap-2 text-texto-2">
                    <dt>Devuelto en {(p.formaPago ?? "efectivo").toLowerCase()}</dt>
                    <dd className="shrink-0">− {fmtMoney(-p.monto)}</dd>
                  </div>
                ) : (
                  <div key={i} className="flex justify-between text-texto-2">
                    <dt>{p.formaPago ?? "Pago"}</dt>
                    <dd>{fmtMoney(p.monto)}</dd>
                  </div>
                ),
              )}
            </dl>
          </div>
        )}
      </Modal>

      {anulando && (
        <DialogoAnular
          venta={v}
          // Con el detalle leído (trae las cuotas) ya no hace falta adivinar por el rubro.
          detalleCompleto={!!completa.datos}
          // El backend pide el PIN SIEMPRE, también al dueño. Quien autoriza
          // con PIN se autoriza a sí mismo; el resto necesita que alguien que
          // autoriza teclee su usuario y PIN en el momento, sin cerrar sesión.
          pideUsuario={!tienePermiso(usuario, "autorizar.pin")}
          onClose={() => setAnulando(false)}
          onAnulada={() => {
            setAnulando(false);
            onAnulada();
          }}
        />
      )}
    </>
  );
}

/**
 * Cierra un pedido "recoger" desde la caja: el cliente pasó por el mostrador.
 *
 * Existe porque un DELIVERY lo cierra el repartidor desde su pantalla, pero un
 * RECOGER no involucra a nadie más: sin esto el pedido quedaba pendiente para
 * siempre y su plata nunca entraba al turno. Es lo que hace `HistorialFragment`
 * en la app.
 *
 * Si venía prepagado sólo se confirma la entrega; si se cobraba al retirar, la
 * plata entra recién ahora: en efectivo, por QR o mixto (CAJA-5 / DEL-1,
 * 28-oct), con las reglas del cobro del POS (`PantallaCobro`): QR y mixto sólo
 * si el plan los incluye y el negocio tiene la forma "QR". Lo decide el plan y
 * no el rubro, como en ese cobro y en la app: una farmacia o un minimarket que
 * toma pedidos cobra el recojo igual (hay test de farmacia). Antes había sólo
 * Efectivo y QR, y al cliente que pagaba una parte por QR y otra en efectivo
 * se le cargaba todo a un solo medio: el arqueo del efectivo y el del QR
 * quedaban descuadrados en esa parte. La app lo cobra con su pantalla de cobro
 * entera (`CobrarFragment` en modo entrega); el backend acepta varios pagos
 * mientras sumen el total del pedido.
 */
/** Lo que el diálogo necesita del pedido: una `Venta` lo trae, y la bandeja de pedidos web lo arma con su fila. */
export type PedidoParaEntregar = Pick<Venta, "id" | "clienteNombre" | "total" | "prepagado"> & {
  pedidoWeb?: Pick<NonNullable<Venta["pedidoWeb"]>, "formaPago" | "pagaCon"> | null;
};

/**
 * Exportado para la bandeja de pedidos web (PLAN-DELIVERY-EXTERNO §2.4): el mismo
 * cobro, pero llamando a `entregar-recoger` del pedido en vez de a la venta.
 */
export function EntregarRecoger({
  pedido,
  entregar = (pagos) => api.entregarPedido(pedido.id, pagos),
  delivery,
  onClose,
  onEntregado,
}: {
  pedido: PedidoParaEntregar;
  /** Cómo se entrega: por defecto `POST ventas/:id/entregar` (el historial). */
  entregar?: (pagos?: PagoEntrega[]) => Promise<unknown>;
  /**
   * Un DELIVERY propio que cobra la caja (18-nov): el repartidor volvió con la
   * plata. Se cobra lo del pedido (`total`, sin el envío, que es suyo) y se
   * dice. Sin esto, el recojo de siempre.
   */
  delivery?: { envio: number };
  onClose: () => void;
  onEntregado: () => void;
}) {
  const { incluye } = useAuth();
  const formasPago = useApi(() => api.getFormasPago(), []);
  const [metodo, setMetodo] = useState<"EFECTIVO" | "QR" | "MIXTO">("EFECTIVO");
  // Un pedido de la página en efectivo que dijo con cuánto paga: «Efectivo recibido» arranca ahí (QA R1, N17).
  // En un delivery no: el cliente le pagó al repartidor (con el envío) y él
  // ya le dio el vuelto; a la caja le trae otra cosa.
  const [recibido, setRecibido] = useState(() => {
    const dicho =
      !delivery && pedido.pedidoWeb?.formaPago === "EFECTIVO" ? recibidoSugerido(pedido.pedidoWeb.pagaCon, pedido.total) : null;
    return dicho != null ? montoParaEditar(dicho) : "";
  });
  const titulo = delivery && pedido.prepagado ? "Marcar entregado" : pedido.prepagado ? "Entregar pedido" : "Cobrar y entregar";
  const etiquetaOk = delivery && pedido.prepagado ? "Marcar entregado" : pedido.prepagado ? "Entregar" : "Cobrar y entregar";
  const [montoQr, setMontoQr] = useState("");
  const [qrConfirmado, setQrConfirmado] = useState(false);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const formas = formasPago.datos ?? [];
  const efectivo = formas.find((f) => f.nombre.toLowerCase() === "efectivo");
  const qr = formas.find((f) => f.nombre.toLowerCase() === "qr");
  const permiteQr = incluye("pago_qr_mixto") && !!qr;

  const total = pedido.total;
  // Con parseo de coma: en Bolivia se teclea "20,50" y `Number()` da NaN, que
  // el `|| 0` convertía en CERO sin avisar. El cajero veía su número en
  // pantalla y el sistema le respondía "lo recibido no alcanza para cubrir el
  // total" — sin forma de entender por qué. Era el único punto del cobro que
  // no usaba el helper (ver `dinero.ts`, que documenta este mismo bug). Y como
  // en el cierre: "1.500" son mil quinientos, no Bs 1,50 (26-oct).
  // En centavos, como los guarda el backend: con tres decimales el QR más el
  // efectivo dejaban de sumar el total y el pedido rebotaba.
  const recibidoNum = aCentavos(leerMonto(recibido) ?? 0);
  const qrNum = aCentavos(leerMonto(montoQr) ?? 0);
  // En mixto, el efectivo es lo que falta después del QR.
  const enEfectivo = metodo === "MIXTO" ? restoEnEfectivo(total, qrNum) : total;
  const cambio = metodo === "QR" ? 0 : vuelto(recibidoNum, enEfectivo);
  // El justo y los billetes que lo cubren solos, como el cobro del POS.
  const sugerencias = esPositivo(enEfectivo) ? [aCentavos(enEfectivo), ...atajosDeEfectivo(enEfectivo)] : [];

  /** Cambiar de método obliga a confirmar el QR de nuevo. */
  function elegirMetodo(m: "EFECTIVO" | "QR" | "MIXTO") {
    setMetodo(m);
    setQrConfirmado(false);
    setError("");
  }

  async function confirmar() {
    if (enviando) return;
    setError("");

    let pagos: PagoEntrega[] | undefined;
    // Un pedido ya cobrado en caja se entrega sin pagos: la plata entró cuando
    // se tomó, y volver a registrarla la contaría dos veces en el arqueo.
    if (!pedido.prepagado) {
      if (metodo === "EFECTIVO") {
        if (!efectivo) return setError(formaPagoFaltante(formas, "Efectivo"));
        if (!cubre(recibidoNum, total)) return setError("Lo recibido no alcanza para cubrir el total.");
        pagos = [{ formaPagoId: efectivo.id, monto: total, recibido: recibidoNum }];
      } else if (metodo === "QR") {
        if (!qr) return setError(formaPagoFaltante(formas, "QR"));
        if (!qrConfirmado) return setError("Confirmá que el pago por QR llegó antes de entregar.");
        pagos = [{ formaPagoId: qr.id, monto: total }];
      } else {
        // Mixto: el QR cubre una parte y el efectivo el resto. Los dos tienen
        // que ser más de cero y sumar el total: el backend rechaza lo demás.
        if (!efectivo || !qr) return setError("Faltan formas de pago cargadas para cobrar mixto.");
        if (!esPositivo(qrNum)) return setError("Poné cuánto se paga por QR.");
        if (!excede(total, qrNum)) return setError("Si el QR cubre todo, cobrá con el método QR.");
        if (!qrConfirmado) return setError("Confirmá que el pago por QR llegó antes de entregar.");
        if (!cubre(recibidoNum, enEfectivo)) return setError("El efectivo recibido no cubre lo que falta.");
        pagos = [
          { formaPagoId: qr.id, monto: qrNum },
          { formaPagoId: efectivo.id, monto: enEfectivo, recibido: recibidoNum },
        ];
      }
    }

    setEnviando(true);
    try {
      await entregar(pagos);
      onEntregado();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo entregar el pedido");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo={titulo}
      subtitulo={pedido.clienteNombre ?? `Pedido #${pedido.id}`}
      onClose={onClose}
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose}>
            Cancelar
          </Boton>
          <Boton onClick={confirmar} disabled={enviando}>
            {enviando ? "Confirmando…" : etiquetaOk}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        <div className="rounded-xl bg-muted px-3.5 py-2.5">
          <div className="flex justify-between text-[13px] font-bold text-texto">
            <span>Total del pedido</span>
            <span>{fmtMoney(total)}</span>
          </div>
          {/* Lo que se cobra es lo del negocio: el envío lo cobró y se lo queda el repartidor. */}
          {delivery && !pedido.prepagado && esPositivo(delivery.envio) && (
            <p className="mt-1 text-[12px] text-texto-3">
              El envío ({fmtMoney(delivery.envio)}) es del repartidor: no entra a la caja.
            </p>
          )}
        </div>

        {pedido.prepagado ? (
          <p className="text-[13px] text-texto-3">
            {delivery
              ? "Este pedido ya se cobró al tomarlo. Confirmá que llegó al cliente."
              : "Este pedido ya se cobró al tomarlo. Confirmá que el cliente lo retiró."}
          </p>
        ) : (
          <>
            {/* Sin QR en el plan (o sin la forma de pago) no se dibujan
                botones apagados: se cobra en efectivo y punto. */}
            {permiteQr && (
              <div className="grid grid-cols-3 gap-2">
                {(["EFECTIVO", "QR", "MIXTO"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={metodo === m}
                    onClick={() => elegirMetodo(m)}
                    className={`rounded-xl border px-3 py-2.5 text-[13px] font-semibold transition-colors ${
                      metodo === m
                        ? "border-primary bg-primary-50 text-primary-700"
                        : "border-borde bg-white text-texto-2"
                    }`}
                  >
                    {m === "EFECTIVO" ? "Efectivo" : m === "QR" ? "QR" : "Mixto"}
                  </button>
                ))}
              </div>
            )}

            {metodo === "MIXTO" && (
              <>
                <Campo label="Monto pagado por QR" hint="El resto se cobra en efectivo">
                  <InputMonto
                    value={montoQr}
                    onChange={(texto) => {
                      // Otro monto invalida lo confirmado: lo que entró al banco
                      // ya no es lo que dice la pantalla. Que "50" pase a
                      // "50,00" al salir del campo no lo cambia.
                      if (leerMonto(texto) !== leerMonto(montoQr)) setQrConfirmado(false);
                      setMontoQr(texto);
                    }}
                    autoFocus
                    placeholder="0,00"
                    className="text-lg font-bold"
                  />
                </Campo>
                {esPositivo(qrNum) && (
                  <div className="rounded-xl border border-borde bg-white p-4">
                    <QrParaCobrar
                      confirmado={qrConfirmado}
                      onConfirmar={() => setQrConfirmado(true)}
                      monto={fmtMoney(qrNum)}
                    />
                  </div>
                )}
              </>
            )}

            {metodo === "QR" ? (
              <div className="rounded-xl border border-borde bg-white p-4">
                <QrParaCobrar
                  confirmado={qrConfirmado}
                  onConfirmar={() => setQrConfirmado(true)}
                  monto={fmtMoney(total)}
                />
              </div>
            ) : (
              <>
                <Campo
                  label="Efectivo recibido"
                  hint={metodo === "MIXTO" ? `Falta cubrir ${fmtMoney(enEfectivo)}` : undefined}
                >
                  <InputMonto
                    value={recibido}
                    onChange={setRecibido}
                    autoFocus={metodo === "EFECTIVO"}
                    placeholder="0,00"
                    className="text-lg font-bold"
                  />
                </Campo>
                {sugerencias.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {sugerencias.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setRecibido(montoParaEditar(s))}
                        className="rounded-xl border border-borde bg-white px-3.5 py-2 text-[13px] font-semibold text-texto-2 transition-colors hover:border-primary hover:bg-primary-50 hover:text-primary-700"
                      >
                        {fmtMoney(s)}
                      </button>
                    ))}
                  </div>
                )}
                {esPositivo(cambio) && (
                  <div className="rounded-xl bg-primary-50 px-3.5 py-2.5 text-[13px] font-bold text-primary-700">
                    Cambio: {fmtMoney(cambio)}
                  </div>
                )}
              </>
            )}
          </>
        )}

        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}

/**
 * Un cambio de productos de la venta: de cuánto a cuánto y la plata, qué salió
 * y qué entró, el motivo, quién lo hizo y quién puso el PIN.
 */
function CambioDeLaVenta({ cambio: c }: { cambio: ModificacionVenta }) {
  const { sale, entra } = cambioDeProductos(c.antes, c.despues);
  const lista = (ls: { producto: string; cantidad: number }[]) =>
    ls.map((l) => `${fmtNum(l.cantidad)}× ${l.producto}`).join(", ");
  return (
    <li>
      <p className="font-semibold">
        {fmtHora(c.fecha)} · de {fmtMoney(c.totalAntes)} a {fmtMoney(c.totalDespues)}: {plataDelCambio(c)}
      </p>
      {sale.length > 0 && <p>Salió: {lista(sale)}</p>}
      {entra.length > 0 && <p>Entró: {lista(entra)}</p>}
      <p>Motivo: {c.motivo}</p>
      <p>
        Lo hizo {c.usuario ?? "—"}
        {c.autorizadoPor && c.autorizadoPor !== c.usuario ? ` · autorizó ${c.autorizadoPor} con su PIN` : " con su PIN"}
      </p>
    </li>
  );
}

/** Un dato del pedido: etiqueta chica arriba, valor abajo. */
function DatoPedido({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-texto-4">{etiqueta}</dt>
      <dd className="truncate text-[13px] font-semibold text-texto">{valor}</dd>
    </div>
  );
}

/** Un delivery o un pedido para recoger (no una venta de mostrador). */
function esPedido(v: Pick<Venta, "tipoPedido">): boolean {
  return v.tipoPedido === "DELIVERY" || v.tipoPedido === "RECOGER";
}

/**
 * Un pedido que se cobra al entregar y todavía no se entregó: está en la caja
 * de quien lo tomó, pero sin plata encima. Los pagos se registran recién al
 * entregarlo (`POST ventas/:id/entregar`), y ahí sí es una venta cobrada.
 * Misma regla que la app (`cobradaEnCaja` en `VentaRepositoryImpl`).
 */
function porCobrarAlEntregar(v: Pick<Venta, "tipoPedido" | "prepagado" | "estadoEntrega">): boolean {
  return esPedido(v) && !v.prepagado && v.estadoEntrega !== "ENTREGADO";
}

/**
 * ¿Este pedido pendiente se entrega (y se cobra) desde la caja?
 *
 * - un RECOGER, siempre: el cliente pasa por el mostrador;
 * - un DELIVERY propio, sólo quien maneja el reparto (`delivery.asignar`, la
 *   misma regla del backend para `POST ventas/:id/entregar`): el repartidor
 *   volvió con la plata y la cajera lo cierra (18-nov). Se cobra el total del
 *   pedido sin el envío, que es del repartidor;
 * - el de un servicio externo, no: avanza desde Pedidos web.
 */
function seEntregaEnCaja(v: Pick<Venta, "tipoPedido" | "entregaExterna">, cobraDelivery: boolean): boolean {
  if (v.tipoPedido === "RECOGER") return true;
  return v.tipoPedido === "DELIVERY" && !v.entregaExterna && cobraDelivery;
}

/** «Cobrar y entregar»; ya pagado, «Entregar» si es un recojo y «Marcar entregado» si es un delivery. */
function textoEntregarEnCaja(v: Pick<Venta, "tipoPedido" | "prepagado">): string {
  if (!v.prepagado) return "Cobrar y entregar";
  return v.tipoPedido === "DELIVERY" ? "Marcar entregado" : "Entregar";
}

/**
 * Cómo se pagó, para la lista del turno. Un fiado decía sólo "Efectivo" (el
 * adelanto), igual que una venta pagada (QA DIA-15): ahora dice que es fiado
 * y, si dejó algo, cuánto de cada cosa.
 */
function comoSePago(v: Pick<Venta, "formasPago" | "credito" | "pedidoEncargoId">): string {
  // La entrega de un pedido trae un pago por anticipo más el saldo: cada medio, una vez.
  const lista = v.pedidoEncargoId != null ? [...new Set(v.formasPago ?? [])] : v.formasPago;
  const formas = lista?.join(" + ") ?? "";
  const c = v.credito;
  if (!c) return formas;
  const fiado = Math.round((c.montoTotal - c.adelanto) * 100) / 100;
  if (!(c.adelanto > 0) || !formas) return "Fiado/Crédito";
  return `${formas} ${fmtMoney(c.adelanto)} · Fiado ${fmtMoney(fiado)}`;
}

/** D6: los módulos de la cuota que cobró un renglón («M2 Degradados»); vacío si no es de una cuota. */
function textoModulosDeLinea(d: NonNullable<Venta["detalles"]>[number], venta: Venta): string | undefined {
  const q = d.cuotaId != null ? venta.cuotas?.find((x) => x.cuotaId === d.cuotaId) : undefined;
  return q ? modulosDeCuotaVenta(q) : undefined;
}
