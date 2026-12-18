import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { AvisoOk, Cargando, Confirmar, ErrorMsg, useAviso } from "../../components/ui";
import { ApiError, api } from "../../lib/api";
import { apiAgenda, mensajeDe } from "../../lib/agenda/apiAgenda";
import {
  citaDeLaUrl,
  carritoDeLaCita,
  catalogoConCita,
  citaQueCobra,
  coberturaConPaquetes,
  detallesConProfesional,
  guardarCitaCobrando,
  leerCitaCobrando,
  productosDeLaCita,
  textoCoberturaIncompleta,
} from "../../lib/agenda/cobroCita";
import type { CarritoCita, Cita } from "../../lib/agenda/tiposAgenda";
import type { PropinaInput } from "../../lib/belleza/apiExtras";
import { cobraPropinas } from "../../lib/belleza/capacidades";
import { useConsultaPeriodica } from "../../lib/agenda/useConsultaPeriodica";
import CitasPorCobrar from "./CitasPorCobrar";
import { fmtMoney } from "../../lib/format";
import { abiertaDesde } from "./turnoDeCaja";
import { aCentavos } from "../../lib/dinero";
import { creaClientes, tieneFeature, tienePermiso } from "../../lib/permisos";
import { enEspera, textoMotivo } from "../../lib/entregaFallida";
import { RUTA_CAJA, RUTA_COBRAR } from "../../lib/academia/vista";
import { esFarmacia } from "../../lib/rubro";
import { useApi } from "../../lib/useApi";
import { usePedidosNuevos } from "../../lib/pedidosWeb/contador";
import { quedoEnDuda } from "../../lib/cupo";
import { useBloqueoCupo } from "../../lib/useBloqueoCupo";
import { claveCaja, claveCatalogo as copiaCatalogo, conCopia, descontarDeLaCopia, leerCopia } from "../../lib/offline/copias";
import { venderOEncolar } from "../../lib/offline/ventas";
import { plataformasQueRegistra } from "../../lib/pedidosPlataforma/acceso";
import { registrarPedidoOEncolar } from "../../lib/pedidosPlataforma/registro";
import { NOMBRE_PLATAFORMA, type Plataforma } from "../../lib/pedidosPlataforma/tipos";
import { useSedeDeCaja } from "../../lib/useSedeDeCaja";
import { porSubir, useColaOffline } from "../../lib/offline/cola";
import { LATIDO_MS, latidoDeCaja } from "../../lib/offline/turno";
import AvisoSinSubir from "../../components/offline/AvisoSinSubir";
import { useAuth } from "../../store/AuthContext";
import type {
  Caja,
  CreditoInput,
  DetalleVentaInput,
  FormaPago,
  PagoInput,
  TipoPedido,
  Venta,
} from "../../types";
import AperturaCaja from "./AperturaCaja";
import { SelectorSedeCaja } from "./SelectorSedeCaja";
import PantallaCierre, { CierreOk } from "./PantallaCierre";
import PantallaCobro from "./PantallaCobro";
import { CobroEnLaCompu, type LineaDelCobro } from "./CobroEnLaCompu";
import DialogoPedidoPlataforma, { PedidoPlataformaRegistrado, type PedidoConfirmado } from "./DialogoPedidoPlataforma";
import { pedidoParaImprimir, type PedidoParaImprimir } from "./ticketPlataforma";
import PantallaCredito from "./PantallaCredito";
import PantallaEntrega, { type DatosEntrega } from "./PantallaEntrega";
import MesasPorCobrar from "./MesasPorCobrar";
import Entregas from "../salon/Entregas";
import { consumoDeMesa, etiquetaMesa, itemsVivos } from "../salon/logicaSalon";
import { avisoCuentaCambiada, cuerpoCobroDeMesa, esCuentaCambiada } from "../salon/cobroDeMesa";
import type { Mesa as MesaSalon } from "../../types/salon";
import PantallaHistorial from "./PantallaHistorial";
import ModificarVenta from "./ModificarVenta";
import type { PlataDelCambio } from "./cambioDeVenta";
import PantallaRecibo from "./PantallaRecibo";
import PantallaVenta from "./PantallaVenta";
import { useVentaFarmacia } from "../farmacia/ventaFarmacia";
import { pideConfirmacion } from "../farmacia/medicamento";
import { claveDeLinea, useCarrito } from "./useCarrito";
import { agregadosParaEnviar, textoDeAgregados } from "../../lib/agregados/calculo";
import { agregadosEnPos } from "../../lib/agregados/donde";
import { useCatalogoAgregados } from "../../lib/agregados/useCatalogoAgregados";
import { useDescuentos } from "./useDescuentos";
import BloqueDescuentos from "./BloqueDescuentos";
// Agenda fase 3: sesiones de paquete en el cobro de la cita y venta de paquetes.
import { ClientePaquete, SesionesDePaquete, SesionesEnVentaDirecta } from "./PaquetesPos";
import { detallesDePaquete, featuresSpa, sinLineasConPaquete, sinUsarPaquetes } from "../../lib/agenda/spa";
import { apiSpa } from "../../lib/agenda/apiSpa";
import { huellaDeCobro, useIntentoDeCobro } from "./useIntentoDeCobro";
// Venta directa con profesional (N2-13): quién hizo cada servicio sin cita.
import { apiConfigAgenda } from "../../lib/agenda/apiConfigAgenda";
import {
  carritoConProfesional,
  carritoConSesiones,
  conProfesionalEnLinea,
  guardarAsignacion,
  leerAsignacion,
  profesionalDeLaLinea,
  profesionalesDeLaVenta,
  profesionalesParaPos,
  sesionesParaLaVenta,
  SIN_ASIGNAR,
  type AsignacionProfesional,
} from "../../lib/agenda/ventaDirecta";
import { SelectorProfesional } from "./belleza/SelectorProfesional";
import type { ConteoEnLaVenta, ProfesionalesDelCarrito } from "./PantallaVenta";
import PublicarEnSitio from "./PublicarEnSitio";
import { configPosDe } from "../../lib/configPos";
import { useCoincideMedia } from "../../lib/useCoincideMedia";
import { conteoEnUso, normalizarConfigConteo, type CategoriaDe, type LineaParaConteo } from "../../lib/conteo";
import { useConteoPos } from "./useConteoPos";

type Pantalla =
  | "venta"
  | "entrega"
  | "cobro"
  | "credito"
  | "recibo"
  | "pedidoOk"
  | "historial"
  /** Cambiar los productos de una venta ya cobrada, con PIN (15-nov). */
  | "modificar"
  | "cierre"
  | "cierreOk"
  /** Las cuentas que el salón mandó a caja. */
  | "mesasPorCobrar"
  /** El efectivo que los meseros cobraron y todavía no está en el cajón. */
  | "entregas"
  /** Belleza: las citas terminadas que nadie cobró. */
  | "citasPorCobrar";

/**
 * El POS es sólo para productos desde el 22-oct (A1, reunión con Derick): las
 * cuotas del instituto se cobran en "Cobrar a estudiante". Un enlace viejo
 * (`/pos?inscripcion=…` o `/pos?alumno=…`, un marcador o una pestaña abierta)
 * se manda allá con lo mismo que traía.
 */
export default function Pos() {
  const [params] = useSearchParams();
  if (params.has("inscripcion") || params.has("alumno")) {
    return <Navigate to={`${RUTA_COBRAR}?${params.toString()}`} replace />;
  }
  return <PuntoDeVenta />;
}

function PuntoDeVenta() {
  const { negocio, rubro, puede, usuario } = useAuth();
  // QA DIA-09: los buscadores de cliente del POS ofrecen el alta a quien
  // puede crear fichas, en un negocio que las tiene.
  const puedeCrearClientes = puede("clientes") && creaClientes(usuario);
  // Pedidos de la página que esperan respuesta (13-nov): el aviso se refresca solo, cada 10 s.
  const pedidosWeb = usePedidosNuevos(puede("pedidos_web"));
  // La caja manda: sin turno abierto el POS no deja vender, porque toda venta
  // tiene que caer dentro de un arqueo.
  //
  // En la app instalada, del iPhone o de la compu (PLAN-IOS F3), caja,
  // catálogo y formas de pago guardan su copia: sin señal el POS abre con lo
  // último que vio, como
  // Android (`CacheLectura`). En el navegador común `conCopia` es el pedido
  // de siempre.
  //
  // El admin de una organización con 2+ sucursales puede tener una caja abierta
  // en cada una (13-nov): `sede` es en la que está parado y `api` la manda sola
  // en la cabecera. La clave descarta la caja de la sede anterior mientras llega
  // la nueva (si no, por un momento se vería la caja de A bajo el nombre de B),
  // y la copia sin señal es por sede. Para el resto (`usa` = false) la sede es
  // siempre null: el mismo pedido y la misma copia de siempre.
  const { usa: variasSedes, sede: sedeActiva, fijar: fijarSede } = useSedeDeCaja();
  const caja = useApi(() => conCopia(claveCaja(sedeActiva), () => api.cajaActual()), [sedeActiva], {
    clave: sedeActiva,
  });
  // Sin sede elegida el backend devuelve la caja abierta más reciente: esa pasa
  // a ser la sede activa, para que el resto de las pantallas (Créditos, Billar,
  // el cierre) sigan la misma.
  const sedeDeLaCaja = caja.datos?.caja?.almacenId ?? null;
  useEffect(() => {
    if (variasSedes && sedeActiva == null && sedeDeLaCaja != null) fijarSede(sedeDeLaCaja);
  }, [variasSedes, sedeActiva, sedeDeLaCaja, fijarSede]);
  /**
   * El catálogo de la grilla.
   *
   * En farmacia NO se pide: esa pantalla busca contra el servidor y traerse
   * 2.000 artículos para no usarlos sería pagar la espera de abrir el POS por
   * nada. La lista vacía es correcta ahí — la grilla no se dibuja.
   */
  //
  // Con la sucursal de la caja: de ahí salen el PRECIO y el STOCK. Sin ella,
  // al dueño (usuario de toda la organización) el backend le daba el precio
  // de lista y el stock sumado de todos los almacenes, y la venta cobraba el
  // de la sucursal: "los pagos (12) deben sumar el total (15)". Mientras la
  // caja carga se espera (la promesa queda pendiente y `useApi` la descarta
  // al volver a pedir): pedir antes sería traer el catálogo dos veces.
  const almacenCaja = caja.datos?.caja?.almacenId ?? null;
  const idCaja = caja.datos?.caja?.id ?? null;
  const productos = useApi(
    () =>
      esFarmacia(rubro)
        ? Promise.resolve([])
        : caja.cargando
          ? new Promise<never>(() => {})
          : conCopia(copiaCatalogo(almacenCaja), () => api.getProductos(false, almacenCaja, true)),
    [rubro, caja.cargando, almacenCaja],
  );
  const categorias = useApi(() => conCopia("categorias", () => api.getCategorias(false)), []);
  const formasPago = useApi(() => conCopia("formas_pago", () => api.getFormasPago()), []);
  /**
   * Los toppings del local (PLAN-AGREGADOS §7.4), sólo con el ajuste de
   * Configuración prendido: de ahí salen la hoja, el «Incluye 2 toppings» de la
   * tarjeta y los extras del total. Con la sucursal de la caja, como el catálogo.
   */
  const catalogoAgregados = useCatalogoAgregados(almacenCaja, agregadosEnPos(negocio));
  /**
   * El conteo por categoría (vasos por tamaño, 18-nov): cuántos quedan en el
   * local de la caja. Cada producto de un tamaño contado lo dice y el carrito
   * no deja cargar más (el servidor igual rechaza la venta que se pase). Vive
   * acá y no en la pantalla de venta, que se desmonta cada vez que se recarga
   * el catálogo. Sin el conteo prendido, en la farmacia o sin caja abierta no
   * pide nada y el POS es el de siempre.
   */
  const conConteo = conteoEnUso(normalizarConfigConteo(negocio?.conteo)) && !esFarmacia(rubro);
  const conteoPos = useConteoPos(almacenCaja, conConteo && caja.datos?.caja != null);
  const { recargar: recargarConteo, descontar: descontarConteo, enCola: conteoEnCola } = conteoPos;
  const conteoEnVenta = useMemo<ConteoEnLaVenta | undefined>(
    () => (conteoPos.saldos.size > 0 ? { nombre: conteoPos.nombre, saldos: conteoPos.saldos } : undefined),
    [conteoPos.nombre, conteoPos.saldos],
  );
  /** De qué categoría es cada artículo: los toppings extra de una categoría contada también gastan. */
  const categoriaDe = useMemo<CategoriaDe>(() => {
    const porId = new Map((productos.datos ?? []).map((p) => [p.id, p.categoria?.id ?? null]));
    return (id) => porId.get(id);
  }, [productos.datos]);
  /**
   * Los vasos después de vender o registrar un pedido (§3.5 y §3.8 del
   * contrato). Lo que quedó en la cola sin señal el servidor todavía no lo
   * conoce: se baja acá. Y mientras la cola tenga algo sin subir, el número
   * del servidor tampoco sirve (viene sin esas ventas): también se baja acá.
   * Si no, se vuelve a pedir, como el catálogo.
   */
  const conteoTrasVender = useCallback(
    (lineas: readonly LineaParaConteo[], encolada: boolean) => {
      if (encolada || conteoEnCola > 0) descontarConteo(lineas, categoriaDe);
      else recargarConteo();
    },
    [conteoEnCola, descontarConteo, recargarConteo, categoriaDe],
  );
  /**
   * `crearVenta`, o la cola si no hay señal (sólo en la app instalada). El
   * ticket de una venta encolada lo arma el equipo con este catálogo.
   */
  const vender = useCallback(
    async (cuerpo: Parameters<typeof api.crearVenta>[0] & { clienteRequestId: string }) => {
      // Con varias cajas abiertas la venta dice a cuál va: la cola sin conexión
      // la sube tiempo después y la sede activa de ese momento puede ser otra.
      // Sin varias sedes el cuerpo es el de siempre.
      if (variasSedes && almacenCaja != null && cuerpo.almacenId == null) cuerpo = { ...cuerpo, almacenId: almacenCaja };
      const r = await venderOEncolar(cuerpo, api.crearVenta, {
        productos: productos.datos ?? [],
        formasPago: formasPago.datos ?? [],
        agregados: catalogoAgregados,
        cajero: usuario?.nombre ?? usuario?.username ?? null,
        // A qué caja va la venta en el manifiesto del turno (12-nov): la que
        // el POS tiene abierta (o su copia, sin señal). Ver turno.ts.
        cajaId: idCaja,
      });
      // El stock de la copia baja lo vendido: al recargar sin señal no vuelve
      // el de antes (Android: `descontarVendidos`).
      if (r.encolada) await descontarDeLaCopia(copiaCatalogo(almacenCaja), cuerpo.detalles);
      return r;
    },
    [productos.datos, formasPago.datos, catalogoAgregados, usuario, almacenCaja, idCaja, variasSedes],
  );
  /**
   * Lo del salón y del reparto se pide sólo si el plan lo trae (QA M-11): un
   * salón de belleza comía un 403 por cada uno en cada carga. Omar tiene las
   * dos features y no ve ningún cambio; `tieneFeature` falla abierto con la
   * lista vacía, como en el resto de la app.
   */
  const conSalon = tieneFeature(negocio?.features, "salon");
  /**
   * Y además, sólo a quien tiene el permiso de cada lista (QA R2-02): con la
   * feature sola, el Dependiente de una farmacia con `salon` prendida (o un
   * rol propio de restaurante sin mesas) comía dos 403 en cada carga. Son los
   * mismos permisos que pide el backend en cada ruta.
   */
  const veMesasPorCobrar = conSalon && tienePermiso(usuario, "salon.cobrar");
  const veEntregas = conSalon && tienePermiso(usuario, "salon.atender");
  const conReparto = tieneFeature(negocio?.features, "delivery");
  const repartidores = useApi(
    () => (conReparto ? api.getRepartidores() : Promise.resolve([])),
    [conReparto],
  );

  // Identidad del cobro en curso: sobrevive a los reintentos para que un 504 o
  // un corte de red no terminen en dos ventas. Ver useIntentoDeCobro.
  const intento = useIntentoDeCobro();
  const [pantalla, setPantalla] = useState<Pantalla>("venta");
  /**
   * Los vasos se vuelven a pedir cada vez que el POS VUELVE a la venta desde
   * otra pantalla (las ventas del turno, el recibo, el cierre, la entrega,
   * modificar…), venga por donde venga: anular o cancelar desde «Ventas»
   * devuelve el vaso en el servidor, y la grilla seguía con el número viejo
   * hasta el sondeo siguiente, o en «Agotado» si estaba en 0 (18-nov, tras la
   * prueba en QA). Como Android, cuyo sondeo arranca de nuevo cada vez que se
   * vuelve a ver el punto de venta. Al abrir el POS no: eso ya lo pide el hook.
   * Con ventas en la cola sin subir, `recargar` no le pregunta al servidor (§3.8).
   */
  const pantallaAnterior = useRef(pantalla);
  useEffect(() => {
    const antes = pantallaAnterior.current;
    pantallaAnterior.current = pantalla;
    if (pantalla === "venta" && antes !== "venta") recargarConteo();
  }, [pantalla, recargarConteo]);
  /**
   * El teléfono (menos de 640 px, justo lo contrario del `sm:` de Tailwind):
   * el encabezado va compacto (2-dic). Ocupaba casi media pantalla: el título
   * repetido (la barra de arriba ya dice «Punto de venta») y los botones en dos
   * o tres renglones. Con `not all and` y no con una consulta de rango, que el
   * Safari de antes de la 16.4 no entiende. Sin `matchMedia` responde que no:
   * el de siempre.
   */
  const encabezadoCompacto = useCoincideMedia("not all and (min-width: 640px)");
  // «Publicar en tu sitio» (PLAN-PAGINA-PRO M4): lo diario se publica desde la
  // caja. Con la feature explícita (no falla abierto: un plan sin sitio no
  // tiene que ver el botón) y el permiso que pide el backend.
  const [publicandoSitio, setPublicandoSitio] = useState(false);
  const conSitio = !!negocio?.features?.includes("sitio_web") && tienePermiso(usuario, "negocio.configurar");
  /**
   * Plan Emprendedor (§5.2): el cupo de ventas del día. En un negocio sin
   * cupo (Omar, cualquier Básico o Profesional) deja pasar todo y no pide
   * nada, así que el POS se comporta exactamente como antes.
   */
  const {
    verificar: hayLugarParaVender,
    manejarError: rechazoPorCupo,
    registrar: registrarConsumo,
  } = useBloqueoCupo("VENTA", { refrescarAlMontar: true });
  /**
   * El último cobro quedó en duda: el POST salió pero no volvió respuesta
   * (corte de red, 5xx). Pudo haber grabado la venta con el último lugar del
   * día, y si en el medio el chequeo de licencia trajo 50/50 sin créditos, el
   * chequeo previo bloqueaba el reintento y mandaba a comprar créditos por
   * una venta que ya existía. Con el mismo `clienteRequestId` el reintento
   * devuelve esa venta sin consumir nada, o rebota con el 403 del servidor,
   * que ya se maneja: en duda, se deja ir al servidor.
   */
  const cobroEnDuda = useRef(false);
  const hayLugar = useCallback(() => cobroEnDuda.current || hayLugarParaVender(), [hayLugarParaVender]);

  /**
   * Las mesas que el salón mandó a caja.
   *
   * Falla en silencio a propósito: un negocio sin salón responde 403 y eso no
   * es un error que mostrarle a la cajera — simplemente no hay mesas.
   */
  const porCobrar = useApi(
    () =>
      veMesasPorCobrar
        ? // Las del local de la caja: el de organización que abre una caja en
          // una sucursal no tiene que ver las cuentas de las demás.
          api.mesasPorCobrar(almacenCaja).catch(() => [])
        : Promise.resolve([]),
    [veMesasPorCobrar, almacenCaja],
  );

  /**
   * El efectivo que los meseros cobraron y todavía no está en el cajón.
   *
   * Antes la web no lo mostraba en el POS: la pantalla de entregas existía,
   * pero sólo se llegaba desde "Mesas por cobrar", y ese botón aparece si hay
   * una mesa esperando. Con el mesero cobrando él mismo no hay ninguna, así
   * que el mesero decía "llevala a caja" y la cajera no tenía dónde recibirla.
   * Falla en silencio por lo mismo que `porCobrar`: sin salón, 403.
   */
  const entregas = useApi(
    () => (veEntregas ? api.entregasMesero().catch(() => null) : Promise.resolve(null)),
    [veEntregas],
  );
  /**
   * Los delivery «en espera de la caja» (20-nov): el repartidor avisó «No se
   * pudo entregar» y vuelve con el pedido. En la app llega una notificación;
   * en la web, sin esto, la cajera recién se enteraba si abría el historial.
   * Sólo para quien decide (`delivery.asignar`). Falla en silencio: es un aviso.
   */
  const veEnEspera = conReparto && tienePermiso(usuario, "delivery.asignar");
  const pendientesReparto = useApi(
    // Con `then`: una falla antes de la promesa también queda en silencio.
    () => (veEnEspera ? Promise.resolve().then(() => api.getPedidosPendientes()).catch(() => null) : Promise.resolve(null)),
    [veEnEspera],
  );
  const enEsperaDeCaja = (pendientesReparto.datos ?? []).filter((v) => v.tipoPedido === "DELIVERY" && enEspera(v));
  const mesasEsperando: MesaSalon[] = porCobrar.datos ?? [];
  const pendientesEntrega = (entregas.datos?.items ?? []).filter(
    (e) => e.estado === "PENDIENTE",
  );
  /** De dónde se abrió Entregas: el aviso, las mesas o el cierre. */
  const [volverDeEntregas, setVolverDeEntregas] = useState<Pantalla>("venta");
  const irAEntregas = (desde: Pantalla) => {
    setVolverDeEntregas(desde);
    setPantalla("entregas");
  };

  /**
   * Los dos avisos se refrescan solos mientras la cajera está vendiendo, cada
   * 10 s como en la app. Cargados una sola vez, la mesa que el mesero manda a
   * caja o la plata que trae no aparecían hasta recargar la página.
   */
  const { recargar: recargarPorCobrar } = porCobrar;
  const { recargar: recargarEntregas } = entregas;
  const { recargar: recargarReparto } = pendientesReparto;
  // Al volver del historial, donde se decidió, el aviso no espera al sondeo.
  const pantallaAntes = useRef(pantalla);
  useEffect(() => {
    if (pantalla === "venta" && pantallaAntes.current !== "venta" && veEnEspera) recargarReparto();
    pantallaAntes.current = pantalla;
  }, [pantalla, veEnEspera, recargarReparto]);
  useEffect(() => {
    if (pantalla !== "venta" || (!veMesasPorCobrar && !veEntregas && !veEnEspera)) return;
    const id = window.setInterval(() => {
      // Pestaña en segundo plano: nadie mira, no vale el pedido.
      if (document.hidden) return;
      if (veMesasPorCobrar) recargarPorCobrar();
      if (veEntregas) recargarEntregas();
      if (veEnEspera) recargarReparto();
    }, SONDEO_SALON_MS);
    return () => window.clearInterval(id);
  }, [pantalla, veMesasPorCobrar, veEntregas, veEnEspera, recargarPorCobrar, recargarEntregas, recargarReparto]);

  /**
   * El latido del equipo (12-nov, como `LatidoCaja` de Android): mientras el
   * POS está a la vista y hay caja abierta, cada minuto le cuenta al servidor
   * cuántas ventas tiene sin subir y cuándo cobró la última, y otra vez apenas
   * cambia la cola (una sincronización que subió algo). Sin esto Supervisión
   * no decía nada de la caja de la web ("no se sabe") mientras la del APK
   * decía «En línea · hace 20 s». Silencioso: un latido que falla no es un
   * error del cajero. Si el servidor contesta que la caja ya está cerrada (la
   * cerraron desde otro equipo), se relee la caja en vez de seguir vendiendo
   * contra un turno que no existe.
   */
  const pendientesEnEquipo = porSubir(useColaOffline()).length;
  const idCajaAbierta = caja.datos?.caja?.estado === "ABIERTA" ? caja.datos.caja.id : null;
  const { recargar: recargarCaja } = caja;
  useEffect(() => {
    if (idCajaAbierta == null) return;
    let vivo = true;
    const latir = () => {
      // Pestaña en segundo plano o sin red según el navegador: el servidor ya
      // va a decir "sin señal" por falta de latidos, que es justo lo que pasa.
      if (!vivo || document.hidden || navigator.onLine === false) return;
      void latidoDeCaja(idCajaAbierta, pendientesEnEquipo).then((r) => {
        if (vivo && r?.cerrada) recargarCaja();
      });
    };
    latir();
    const id = window.setInterval(latir, LATIDO_MS);
    return () => {
      vivo = false;
      window.clearInterval(id);
    };
  }, [idCajaAbierta, pendientesEnEquipo, recargarCaja]);

  /**
   * La mesa que se está cobrando. Mientras hay una, la pantalla de cobro
   * trabaja con SU total y no con el del carrito: el consumo ya lo cargó el
   * mesero y la cajera no retipea nada.
   */
  // ── Agenda (belleza): la cita que se está cobrando ────────────────────────
  //
  // Sólo existe donde existe la agenda (feature `agenda` y rubro de belleza,
  // ver permisos.ts): Omar y la farmacia no hacen ni un pedido de más.
  const conAgenda = puede("hoy");
  /**
   * La cita que se está cobrando: sus servicios ya están en el carrito y la
   * venta la completa. Sobrevive a un F5 igual que el carrito.
   */
  const [citaCobrando, setCitaCobrandoEstado] = useState<CarritoCita | null>(() =>
    conAgenda ? leerCitaCobrando() : null,
  );

  const [mesaCobrando, setMesaCobrando] = useState<MesaSalon | null>(null);
  const [venta, setVenta] = useState<Venta | null>(null);
  /** La venta ya cobrada a la que se le están cambiando productos (15-nov). */
  const [modificando, setModificando] = useState<Venta | null>(null);
  /**
   * El cambio que se acaba de guardar: el recibo de ESA venta dice "Venta
   * modificada" y le recuerda a la cajera la plata que tiene que devolver.
   * Lleva la venta y su versión para no pegarse a otro recibo.
   */
  const [cambioHecho, setCambioHecho] = useState<{ ventaId: number; veces: number; plata: PlataDelCambio } | null>(
    null,
  );
  // El recibo abierto desde el historial no se imprime solo (ver PantallaRecibo).
  const [reimpresion, setReimpresion] = useState(false);
  const [cajaCerrada, setCajaCerrada] = useState<Caja | null>(null);
  const [tipoPedido, setTipoPedido] = useState<TipoPedido>("LOCAL");
  // El carrito necesita el tipo de pedido: en el local lo nuevo arranca en
  // MESA, en un delivery o un "recoger" siempre es LLEVAR.
  // El catalogo va al hook para poder rehidratar el carrito despues de un F5:
  // se guardan ids, no productos, asi que las lineas se rearman contra el
  // catalogo fresco (y con el precio de hoy, no el de cuando se cargaron).
  //
  // Con una cita, el catálogo suma los servicios suyos que ya no están en él
  // (desactivados después de agendar, QA A-03): sin eso el carrito no los
  // podría rehidratar tras un F5. Sin cita es el mismo arreglo de siempre.
  const catalogoPos = useMemo(
    () => catalogoConCita(productos.datos ?? [], citaCobrando),
    [productos.datos, citaCobrando],
  );
  // Con los saldos del conteo: el tope por tamaño (sin conteo, el mapa vacío y el carrito de siempre).
  const carritoPropio = useCarrito(
    tipoPedido,
    catalogoPos,
    catalogoPos.length > 0,
    undefined,
    catalogoAgregados,
    conteoPos.saldos,
  );
  // En una farmacia la venta vive por encima del POS (ver VentaFarmaciaProvider.tsx):
  // ir a Buscar medicamento y volver no la borra. En los demás rubros no hay
  // tal venta y el POS usa la suya, como siempre.
  const ventaFarmacia = useVentaFarmacia();
  const carrito = ventaFarmacia?.carrito ?? carritoPropio;
  // ── Agenda (belleza): venta directa con profesional (N2-13) ──────────────
  //
  // Un servicio que se cobra sin cita también lleva quién lo hizo: su precio,
  // su comisión y su propina. Los profesionales se piden sólo con agenda; sin
  // ella (Omar, la farmacia) no hay pedido, ni selector, y `carritoVenta` es
  // el MISMO carrito de siempre.
  const recursosAgenda = useApi(
    () => (conAgenda ? apiConfigAgenda.recursos().catch(() => []) : Promise.resolve([])),
    [conAgenda],
  );
  const profesionalesPos = useMemo(
    () => profesionalesParaPos(recursosAgenda.datos ?? [], caja.datos?.caja?.almacenId ?? null),
    [recursosAgenda.datos, caja.datos?.caja?.almacenId],
  );
  const [asignacion, setAsignacionEstado] = useState<AsignacionProfesional>(() =>
    conAgenda ? leerAsignacion() : SIN_ASIGNAR,
  );
  const setAsignacion = useCallback((a: AsignacionProfesional) => {
    setAsignacionEstado(a);
    guardarAsignacion(a);
  }, []);
  /**
   * El carrito como se cobra: en una venta directa, con el profesional
   * elegido; cobrando una cita, al precio de la cita (el propio de cada
   * profesional, que es el que cobra el backend; sus profesionales los pone
   * `detallesConProfesional`). Sin agenda ni cita, el MISMO carrito.
   */
  const ventaDirecta = conAgenda && !citaCobrando;
  /**
   * QA DIA-08: en la venta directa, los servicios que se pagan con una
   * sesión del paquete del cliente (sin cita). Vacío = se cobra todo.
   */
  const [sesionesElegidas, setSesionesElegidas] = useState<number[]>([]);
  const carritoVenta = useMemo(
    () =>
      ventaDirecta
        ? carritoConSesiones(carritoConProfesional(carrito, asignacion, profesionalesPos), sesionesElegidas)
        : carritoDeLaCita(carrito, citaCobrando),
    [ventaDirecta, carrito, asignacion, profesionalesPos, citaCobrando, sesionesElegidas],
  );

  /**
   * QA PER-07b: el carrito dice en cada línea quién la atendió y deja
   * cambiarlo ahí. Sólo en la venta directa con profesionales (belleza con
   * agenda); sin ellos (Omar) o cobrando una cita, el carrito de siempre.
   */
  const profesionalesCarrito = useMemo<ProfesionalesDelCarrito | undefined>(
    () =>
      ventaDirecta && profesionalesPos.length > 0
        ? {
            de: (l) => profesionalDeLaLinea(l.producto, asignacion, profesionalesPos),
            onCambiar: (productoId, recursoId) =>
              setAsignacion(conProfesionalEnLinea(asignacion, productoId, recursoId)),
          }
        : undefined,
    [ventaDirecta, profesionalesPos, asignacion, setAsignacion],
  );

  const [datosEntrega, setDatosEntrega] = useState<DatosEntrega | null>(null);
  /** Las propinas anotadas en el cobro antes de pasar a "fiado". */
  const [propinasCredito, setPropinasCredito] = useState<PropinaInput[]>([]);
  /**
   * A dónde vuelve el «atrás» del fiado: a la pantalla de cobro, de donde se
   * llega siempre, o a la venta cuando se fió desde el cobro incrustado en el
   * carrito (Configuración › Punto de venta, 16-nov).
   */
  const [volverDeCredito, setVolverDeCredito] = useState<"cobro" | "venta">("cobro");
  /** Veces que el backend frenó el fiado por el límite del cliente (ver `venderACredito`). */
  const [rechazosPorLimite, setRechazosPorLimite] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  const permiteDelivery = tieneFeature(negocio?.features, "delivery");
  const permiteRecoger = tieneFeature(negocio?.features, "recoger");

  // ── Agenda (belleza): cobrar una cita ─────────────────────────────────────
  //
  // (El estado de la cita que se cobra está más arriba, antes del carrito.)
  const setCitaCobrando = useCallback((c: CarritoCita | null) => {
    setCitaCobrandoEstado(c);
    guardarCitaCobrando(c);
  }, []);
  const [errorCita, setErrorCita] = useState("");
  const [cargandoCitaId, setCargandoCitaId] = useState<number | null>(null);
  /** Paquetes (fase 3): a quién se le vende el paquete que está en el carrito. */
  const [clientePaquete, setClientePaquete] = useState<{ id: number; nombre: string } | null>(null);
  const vendePaquete = carrito.lineas.some((l) => l.producto.esPaquete);

  // Cupones y promociones (PLAN-CRM-Y-PROMOCIONES): sólo con la feature,
  // estricta (sin fallar abierto). Sin ella el hook no pide nada y la venta
  // sale como siempre. Una mesa no aplica promociones en esta versión.
  const conPromos = !!negocio?.features?.includes("promociones");
  const descuentos = useDescuentos({
    activo: conPromos && !mesaCobrando,
    conCupones: !!negocio?.features?.includes("cupones"),
    // Con el profesional de cada servicio de la cita: su precio propio
    // (agenda, fase 2) es el que cobra la venta y el que tiene que ver la
    // cotización. Las sesiones de paquete no están en el carrito ni entran.
    detalles: detallesConProfesional(carritoVenta.aDetalles(), citaCobrando),
    almacenId: caja.datos?.caja?.almacenId ?? null,
    // Con la cita, el profesional de una línea no se valida en firme (QA
    // PER-12: la agenda de un spa por cabina trae la cabina como recurso).
    citaId: citaCobrando?.citaId ?? null,
  });
  /** Lo que se cobra: el neto si hay promociones, el de siempre si no. */
  // Los toppings no pasan por el motor de promociones: el total con descuentos
  // es el neto del vaso más los toppings (PLAN-AGREGADOS, backend).
  const totalCarrito = descuentos.total(carritoVenta.total, carritoVenta.totalAgregados ?? 0);

  /**
   * Farmacia: F2 cobra (#19). Doscientas ventas por día de un paracetamol,
   * con el lector en una mano: la cajera no tiene por qué soltar el teclado
   * para ir al botón. Hace EXACTAMENTE lo que hace tocar "Cobrar" en el
   * carrito: un controlado sin receta abre sus datos en vez de avanzar, y el
   * cupo del plan se mira igual. Sólo en farmacia: en los demás rubros no
   * hay listener y el POS queda como siempre.
   */
  const sinLugarParaCobrar = (vendePaquete && !clientePaquete) || descuentos.cargando;
  useEffect(() => {
    if (!esFarmacia(rubro) || !ventaFarmacia) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "F2" || e.repeat) return;
      // Con un diálogo abierto (la receta, "¿Vaciar la venta?") la tecla es
      // de ese diálogo, no del POS: cobrar por debajo sería cobrar a ciegas.
      if (document.querySelector('[role="dialog"]')) return;
      if (pantalla !== "venta" || enviando || carrito.lineas.length === 0) return;
      e.preventDefault();
      const sinReceta = carrito.lineas.find(
        (l) => pideConfirmacion(l.producto) && !ventaFarmacia.recetas.has(l.producto.id),
      );
      if (sinReceta) {
        ventaFarmacia.pedirReceta(sinReceta.producto);
        return;
      }
      if (sinLugarParaCobrar || !hayLugar()) return;
      setPantalla("cobro");
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [rubro, ventaFarmacia, pantalla, enviando, carrito.lineas, sinLugarParaCobrar, hayLugar]);

  // QA DIA-08: la clienta con bono que llega sin cita. Con el cliente de la
  // venta (o el del paquete que se le vende) se piden sus paquetes y se
  // ofrece usar la sesión en los servicios que cubren. Sin la feature, sin
  // cliente o cobrando una cita, ni un pedido.
  const clienteVenta =
    ventaDirecta && featuresSpa(negocio?.features).paquetes
      ? (descuentos.clienteId ?? clientePaquete?.id ?? null)
      : null;
  const paquetesCliente = useApi(
    () => (clienteVenta != null ? apiSpa.paquetesDelCliente(clienteVenta).catch(() => []) : Promise.resolve([])),
    [clienteVenta],
  );
  const sesionesOfrecidas = useMemo(
    () => (clienteVenta != null ? sesionesParaLaVenta(carrito.lineas, paquetesCliente.datos ?? []) : []),
    [clienteVenta, carrito.lineas, paquetesCliente.datos],
  );
  // Lo elegido que ya no se ofrece (otro cliente, se quitó la línea, subió
  // la cantidad más allá del saldo) se suelta: si no, la venta rebota.
  useEffect(() => {
    if (paquetesCliente.cargando) return;
    const quedan = sesionesElegidas.filter((id) => sesionesOfrecidas.some((o) => o.productoId === id));
    if (quedan.length !== sesionesElegidas.length) setSesionesElegidas(quedan);
  }, [sesionesOfrecidas, sesionesElegidas, paquetesCliente.cargando]);
  /** El cliente que la venta tiene que llevar para usar las sesiones. */
  const clienteDeSesiones = useMemo(
    () => (sesionesElegidas.length && clienteVenta != null ? { clienteId: clienteVenta } : {}),
    [sesionesElegidas.length, clienteVenta],
  );

  const sucursalCaja = caja.datos?.caja?.almacenId ?? null;
  const citasPorCobrar = useConsultaPeriodica<Cita[]>(
    () =>
      conAgenda && caja.datos?.caja
        ? apiAgenda
            .hoy(sucursalCaja)
            .then((d) => d.citas.filter((c) => c.estado === "POR_COBRAR"))
            // Como las mesas: si falla no es un error que mostrarle a la
            // cajera en medio de una venta, simplemente no hay aviso.
            .catch(() => [])
        : Promise.resolve([]),
    [conAgenda, sucursalCaja, !!caja.datos?.caja],
    { cadaMs: 30_000, pausado: pantalla !== "venta" && pantalla !== "citasPorCobrar" },
  );
  const citasEsperando = (citasPorCobrar.datos ?? []).filter((c) => c.id !== citaCobrando?.citaId);
  // En el teléfono, mientras se cobra una cita no se avisa de las otras: se
  // llevaba el lugar de los productos y el botón «Citas» sigue ahí.
  const avisoCitas = citasEsperando.length > 0 && !(encabezadoCompacto && citaCobrando);
  const { refrescar: refrescarCitas } = citasPorCobrar;

  /**
   * Carga la cita al carrito: vacía lo que hubiera (era de otro cliente) y
   * suma un renglón por servicio. El precio lo pone el backend al cobrar,
   * como en cualquier venta.
   */
  const cargarCita = useCallback(
    (c: CarritoCita) => {
      // Lo que cubre una sesión de paquete no entra al carrito: va aparte, a 0.
      // Los servicios desactivados después de agendar se cargan igual, con el
      // precio del carrito de la cita: el backend los acepta en esta venta.
      const { productos: suyos } = productosDeLaCita(sinLineasConPaquete(c), productos.datos ?? []);
      carrito.vaciar();
      setTipoPedido("LOCAL");
      setDatosEntrega(null);
      for (const p of suyos) carrito.agregar(p);
      setCitaCobrando(c);
      if (c.cliente.id != null) setClientePaquete({ id: c.cliente.id, nombre: c.cliente.nombre });
      setErrorCita("");
      setPantalla("venta");
    },
    [carrito, productos.datos, setCitaCobrando],
  );

  const cobrarCita = useCallback(
    async (citaId: number) => {
      setErrorCita("");
      setCargandoCitaId(citaId);
      try {
        cargarCita(await apiAgenda.carrito(citaId));
      } catch (e) {
        setErrorCita(mensajeDe(e, "No se pudo cargar la cita"));
        setPantalla("venta");
      } finally {
        setCargandoCitaId(null);
      }
    },
    [cargarCita],
  );

  // "Cobrar" en la agenda llega acá con `?cita=`: se carga una vez, con el
  // catálogo a mano, y se saca de la URL para que un F5 no la vuelva a cargar
  // encima de lo que la cajera haya sumado.
  const [params, setParams] = useSearchParams();
  const citaPedida = conAgenda ? citaDeLaUrl(params) : null;
  const catalogoListo = !productos.cargando && productos.datos !== null;
  // Una sola vez por pedido: sacar el `?cita=` de la URL no es instantáneo, y
  // un render en el medio la volvería a cargar.
  const citaYaPedida = useRef<number | null>(null);
  useEffect(() => {
    if (citaPedida == null || !catalogoListo) return;
    if (citaYaPedida.current === citaPedida) return;
    citaYaPedida.current = citaPedida;
    setParams({}, { replace: true });
    void cobrarCita(citaPedida);
  }, [citaPedida, catalogoListo, cobrarCita, setParams]);

  // "Caja" en el menú del instituto es RUTA_CAJA: la pantalla del turno (lo
  // vendido y el cierre). Sin caja abierta, primero la apertura. Hasta el
  // 26-oct era `/pos?vista=caja` y el parámetro se borraba al llegar: la URL
  // quedaba en /pos, el menú marcaba "Punto de venta" y tocarlo no volvía a la
  // venta. Las dos rutas montan este mismo componente, así que ir y venir no
  // pierde el carrito. `key` cambia en cada navegación: tocar "Caja" estando
  // ya ahí (en un recibo, después de cerrar) vuelve a la lista del turno.
  const { pathname, key: navegacion, state: estadoNavegacion } = useLocation();
  const navigate = useNavigate();
  const enCaja = pathname === RUTA_CAJA;
  useEffect(() => {
    setPantalla((p) => (enCaja ? "historial" : p === "historial" ? "venta" : p));
  }, [enCaja, navegacion]);
  // "Ir al cierre de caja" del aviso de no cerrar sesión con la caja abierta
  // (CAJA-3, `useCerrarSesion`) llega a /pos con este pedido. Va después del
  // efecto de arriba, que si no lo pisaría, y se consume: si quedara en el
  // historial, un F5 (o abrir la caja siguiente) volvería a abrir el cierre.
  const pideCierre = (estadoNavegacion as { pantalla?: string } | null)?.pantalla === "cierre";
  useEffect(() => {
    if (!pideCierre) return;
    setPantalla("cierre");
    navigate(pathname, { replace: true, state: null });
  }, [pideCierre, navegacion, navigate, pathname]);

  /** Arma el cuerpo de la venta juntando carrito y datos de entrega. */
  const cuerpoVenta = useCallback(
    (pagos?: PagoInput[]) => ({
      ...conCita(carritoVenta.aDetalles(), citaCobrando),
      ...anticipoDeLaCita(citaCobrando, pagos),
      ...descuentos.extraVenta(),
      tipoPedido,
      ...(pagos ? { pagos } : {}),
      ...(clientePaquete && vendePaquete ? { clienteId: clientePaquete.id } : {}),
      ...clienteDeSesiones,
      ...(datosEntrega
        ? {
            clienteNombre: datosEntrega.clienteNombre,
            clienteDireccion: datosEntrega.clienteDireccion,
            clienteTelefono: datosEntrega.clienteTelefono,
            repartidorId: datosEntrega.repartidorId,
            tarifaEnvio: datosEntrega.tarifaEnvio,
            minutosEstimados: datosEntrega.minutosEstimados,
            notaPedido: datosEntrega.notaPedido,
            prepagado: datosEntrega.prepagado,
            ...(datosEntrega.latitud != null && datosEntrega.longitud != null
              ? { latitud: datosEntrega.latitud, longitud: datosEntrega.longitud }
              : {}),
          }
        : {}),
    }),
    [carritoVenta, tipoPedido, datosEntrega, citaCobrando, descuentos, clientePaquete, vendePaquete, clienteDeSesiones],
  );

  const limpiar = useCallback(() => {
    carrito.vaciar();
    descuentos.reiniciar();
    setTipoPedido("LOCAL");
    setDatosEntrega(null);
    setError("");
    setCitaCobrando(null);
    setErrorCita("");
    setClientePaquete(null);
    setAsignacion(SIN_ASIGNAR);
    setSesionesElegidas([]);
    setPropinasCredito([]);
  }, [carrito, setCitaCobrando, descuentos, setAsignacion]);

  // ── Cambiar de sede con caja (organización con 2+ sucursales) ──────────────
  /** La sede a la que quiere ir, esperando que confirme (hay una venta a medias). */
  const [sedePendiente, setSedePendiente] = useState<{ id: number; nombre: string } | null>(null);
  /** Por qué no se pudo cambiar (sin conexión y sin copia de esa sede). */
  const [avisoSede, setAvisoSede] = useState("");
  const ventaEnCurso = carrito.lineas.length > 0 || !!citaCobrando || !!mesaCobrando;

  const irASede = useCallback(
    async (id: number) => {
      setSedePendiente(null);
      setAvisoSede("");
      // Sin señal sólo se salta a una sede de la que hay copia: sin ella la
      // pantalla quedaría sin caja ni catálogo y sin forma de volver.
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        const copia = await leerCopia(claveCaja(id));
        if (copia === undefined) {
          setAvisoSede("Sin conexión: todavía no hay datos guardados de esa sucursal. Conectate para cambiar.");
          return;
        }
      }
      // Lo que se armó era con el stock y los precios de la sede anterior.
      limpiar();
      fijarSede(id);
    },
    [limpiar, fijarSede],
  );
  /** Elegir otra sede: si hay una venta a medias, primero se confirma. */
  const elegirSede = (id: number, nombre: string) => {
    if (id === (sedeActiva ?? sedeDeLaCaja)) return;
    if (ventaEnCurso) setSedePendiente({ id, nombre });
    else void irASede(id);
  };

  // ── Pedidos de Yango y PedidosYa (PLAN-PEDIDOS-PLATAFORMA §5) ──────────────
  //
  // Con el carrito armado, junto a «Cobrar»: no se cobra nada (la app de
  // delivery le cobra al cliente y le paga al local), pero sí descuenta stock.
  // Sólo en un pedido de mostrador: no cobrando una mesa, una cita o un
  // paquete, ni armando un delivery o un recoger (esos pasan por otra pantalla
  // con `tipoPedido` distinto de LOCAL). La feature es explícita (no falla
  // abierta) y además hace falta `plataformas.registrar`.
  const [pedidoPlataforma, setPedidoPlataforma] = useState<Plataforma | null>(null);
  /**
   * Elegido desde la hoja del carrito del celular: «Volver» la vuelve a abrir,
   * como la app (17-nov). Registrado el pedido, no: el carrito quedó vacío.
   */
  const alVolverDelPedido = useRef<(() => void) | undefined>(undefined);
  const [avisoPedido, setAvisoPedido] = useAviso();
  /** El ticket del pedido recién registrado, con el ajuste de imprimirlo prendido (18-nov). */
  const [pedidoImpreso, setPedidoImpreso] = useState<PedidoParaImprimir | null>(null);
  // Su propia identidad, aparte de la del cobro: un reintento tras un 504
  // devuelve el mismo pedido en vez de crear otro y descontar dos veces.
  const intentoPedido = useIntentoDeCobro();
  const plataformasDelPos = useMemo(
    () =>
      mesaCobrando || citaCobrando || vendePaquete || tipoPedido !== "LOCAL"
        ? []
        : plataformasQueRegistra(negocio?.features, usuario),
    [mesaCobrando, citaCobrando, vendePaquete, tipoPedido, negocio?.features, usuario],
  );
  const lineasDelPedido = useMemo(
    () =>
      carritoVenta.lineas.map((l) => ({
        clave: claveDeLinea(l),
        productoId: l.producto.id,
        nombre: l.producto.nombre,
        cantidad: l.cantidad,
        // El del local: vale en la app mientras el cajero no escriba otro.
        precioLocal: l.producto.precio,
        // Los toppings se cotizan como en el local: el diálogo los suma al
        // precio de la app para que el total sea el que cobra el backend.
        extraPorUnidad: l.vista?.extraPorUnidad ?? 0,
        agregados: textoDeAgregados(l.vista),
      })),
    [carritoVenta.lineas],
  );

  const registrarPedido = useCallback(
    async (plataforma: Plataforma, confirmado: PedidoConfirmado) => {
      const { codigoExterno } = confirmado;
      // Las mismas líneas de la venta, con sus toppings: el backend los
      // descuenta del stock y los recalcula igual que en un cobro.
      const detalles = carritoVenta.lineas.map((l) => {
        const agregados = l.vista ? agregadosParaEnviar(l.agregados, l.vista) : undefined;
        return { productoId: l.producto.id, cantidad: l.cantidad, ...(agregados ? { agregados } : {}) };
      });
      const precios = new Map(carritoVenta.lineas.map((l) => [l.producto.id, l.producto.precio]));
      // El precio de la app de los renglones donde el cajero escribió uno
      // (20-nov). Los demás no lo llevan: el servidor pone el suyo y la cola,
      // el del local, como antes del precio de la app.
      const precioEscrito = new Map<number | string, number>();
      for (const p of confirmado.precios) if (p.precioApp != null) precioEscrito.set(p.clave, p.precioApp);
      const precioApp = (l: (typeof carritoVenta.lineas)[number]) => precioEscrito.get(claveDeLinea(l));
      let r: Awaited<ReturnType<typeof registrarPedidoOEncolar>>;
      try {
        r = await registrarPedidoOEncolar(
          {
            // La huella es la de siempre, SIN el precio de la app ni el
            // descuento: un reintento tras un 504 con el precio retocado es el
            // mismo pedido (el servidor devuelve el que ya entró).
            clienteRequestId: intentoPedido.actual(huellaDeCobro(detalles, plataforma)),
            plataforma,
            ...(codigoExterno ? { codigoExterno } : {}),
            ...(confirmado.descuento > 0 ? { descuento: confirmado.descuento } : {}),
            ...(confirmado.observaciones ? { observaciones: confirmado.observaciones } : {}),
            // Con varias cajas abiertas el pedido dice a cuál sucursal va, como
            // la venta: la cola lo sube tiempo después y la sede activa puede ser otra.
            ...(variasSedes && almacenCaja != null ? { almacenId: almacenCaja } : {}),
            // La caja abierta del POS, como en la venta (§10.1): de ahí sale
            // «Ventas del turno». La cola la sube con la que estaba abierta al
            // tomarlo; el backend la descarta sin rechazar si ya no sirve.
            ...(idCaja != null ? { cajaId: idCaja } : {}),
            detalles: carritoVenta.lineas.map((l, i) => {
              const escrito = precioApp(l);
              return escrito != null ? { ...detalles[i], precioApp: escrito } : detalles[i];
            }),
          },
          api.crearPedidoPlataforma,
          precios,
          // Sin señal, la lista de lo que falta subir dice lo que vio el cajero:
          // precios de la app, toppings y descuento.
          confirmado.total,
        );
      } catch (e) {
        // El diálogo muestra el error (lo atrapa él). Los vasos se releen igual:
        // lo más probable es que otra caja se haya llevado los últimos.
        recargarConteo();
        throw e;
      }
      intentoPedido.registrado();
      // Sin señal el stock de la copia baja igual que con una venta encolada.
      if (r.encolado) await descontarDeLaCopia(copiaCatalogo(almacenCaja), detalles);
      // «Imprimir el pedido al registrarlo» (delivery full, 18-nov): el ticket
      // se arma ANTES de vaciar el carrito, que es lo único que hay si quedó en
      // la cola. Apagado (lo de fábrica), el aviso de siempre y nada más.
      const paraImprimir = configPosDe(negocio).imprimirPlataformas
        ? pedidoParaImprimir({
            plataforma,
            codigoExterno,
            pedido: r.pedido,
            // De la cola sale el papel con lo del diálogo: el precio escrito
            // para la app o, si no se escribió, el del local.
            carrito: carritoVenta.lineas.map((l) => ({
              nombre: l.producto.nombre,
              cantidad: l.cantidad,
              precio: precioApp(l) ?? l.producto.precio,
              hijas: l.vista?.hijas,
            })),
            descuento: confirmado.descuento,
            observaciones: confirmado.observaciones,
            sede: caja.datos?.caja?.almacen ?? null,
            atendio: usuario?.nombre?.trim() || usuario?.username || null,
          })
        : null;
      alVolverDelPedido.current = undefined;
      setPedidoPlataforma(null);
      limpiar();
      const nombre = NOMBRE_PLATAFORMA[plataforma];
      if (paraImprimir) setPedidoImpreso(paraImprimir);
      else
        setAvisoPedido(
          r.encolado
            ? `Pedido de ${nombre} guardado sin internet: se sube solo cuando vuelva la conexión.`
            : `Pedido de ${nombre} registrado`,
        );
      // El stock cambió: el catálogo tiene que reflejarlo.
      productos.recargar();
      // Y los vasos del conteo: el pedido de plataforma también gasta (§3.5).
      conteoTrasVender(carritoVenta.lineas, r.encolado);
    },
    [
      carritoVenta,
      intentoPedido,
      variasSedes,
      almacenCaja,
      idCaja,
      limpiar,
      setAvisoPedido,
      productos,
      negocio,
      usuario,
      caja.datos,
      recargarConteo,
      conteoTrasVender,
    ],
  );

  const cobrar = useCallback(
    async (pagos: PagoInput[], extra?: { propinas?: PropinaInput[]; propinaMesa?: number }) => {
      setError("");
      const cuerpo = mesaCobrando ? null : cuerpoVenta(pagos);
      // Sin cupo ni créditos no se manda nada: se abre la hoja de compra y el
      // cobro queda como estaba para reintentar. La mesa no se bloquea (el
      // servidor la acepta igual: lo que se comió no se rechaza) y la venta
      // que cobra una cita tampoco, porque no consume (§2.3).
      if (cuerpo && !esVentaDeCita(cuerpo) && !hayLugar()) return;
      setEnviando(true);
      try {
        // Cobrar una mesa es otro endpoint: la cuenta ya existe en el salón,
        // acá sólo se dice con qué se pagó. La venta la arma el backend con lo
        // que el mesero cargó. Con la propina de la mesa y el total que la
        // cajera tiene en pantalla (ver `cuerpoCobroDeMesa`).
        const creada = mesaCobrando
          ? await api.cobrarMesa(
              mesaCobrando.id,
              cuerpoCobroDeMesa(
                consumoDeMesa(mesaCobrando),
                pagos,
                extra?.propinaMesa,
                intento.actual(`mesa:${mesaCobrando.id}`),
              ),
            )
          : await (async () => {
              const venta = cuerpo ?? cuerpoVenta(pagos);
              const r = await vender({
                ...venta,
                // Belleza: la propina viaja aparte (no suma a la venta).
                ...(extra?.propinas?.length ? { propinas: extra.propinas } : {}),
                clienteRequestId: intento.actual(huellaDeCobro(venta.detalles, venta.tipoPedido)),
              });
              return r.venta;
            })();
        intento.registrado();
        cobroEnDuda.current = false;
        // Una venta encolada no trae contador: lo descuenta la cola (§5.1).
        if (!creada.pendienteSync) registrarConsumo(creada);
        setVenta(creada);
        if (mesaCobrando) {
          setMesaCobrando(null);
          porCobrar.recargar();
        } else {
          limpiar();
        }
        // La cita cobrada sale de "por cobrar" en el acto, sin esperar el sondeo.
        if (conAgenda) refrescarCitas();
        setReimpresion(false);
        setPantalla("recibo");
        // El stock cambió al vender: el catálogo tiene que reflejarlo.
        productos.recargar();
        // Y los vasos del conteo (18-nov). Lo que se comió en una mesa lo sabe
        // el servidor (no hay carrito que bajar): se relee.
        if (mesaCobrando) recargarConteo();
        else conteoTrasVender(carritoVenta.lineas, !!creada.pendienteSync);
      } catch (err) {
        // Cualquier rechazo puede ser el conteo: otra caja vendió los últimos
        // vasos de ese tamaño. Se releen, así la grilla dice lo que de verdad
        // queda; el mensaje del servidor se muestra igual, abajo.
        recargarConteo();
        // Otro equipo usó el último lugar del día (403 CUPO_AGOTADO): se abre
        // la hoja de compra y el carrito sigue armado para reintentar.
        cobroEnDuda.current = quedoEnDuda(err);
        if (rechazoPorCupo(err)) return;
        // Una promo cambió entre la cotización y el cobro: se recalcula para
        // que al volver el carrito muestre el total nuevo.
        if (err instanceof ApiError && err.codigo === "DESCUENTO_CAMBIO") descuentos.recotizar();
        // El mesero le sumó algo a la mesa mientras la cajera cobraba: se
        // recarga la cuenta para que el total nuevo quede a la vista. Antes
        // llegaba "Los pagos (197) deben sumar el total de la venta (217)", que
        // no decía qué pasó. Si no se puede releer, queda el mensaje del backend.
        if (mesaCobrando && esCuentaCambiada(err)) {
          const recargada = await api.mesa(mesaCobrando.id).catch(() => null);
          if (recargada) {
            setMesaCobrando(recargada);
            setError(avisoCuentaCambiada(recargada, "caja"));
            return;
          }
        }
        // "Stock insuficiente": el catálogo de esta caja quedó viejo. Pasa,
        // por ejemplo, si el dueño prendió el control de stock con la caja
        // abierta: la grilla seguía sin decir "Agotado" y cada cobro rebotaba
        // igual. Releerlo pone a la vista lo que de verdad queda.
        if (err instanceof Error && err.message.includes("Stock insuficiente")) productos.recargar();
        setError(err instanceof Error && err.message ? err.message : "No se pudo registrar la venta");
      } finally {
        setEnviando(false);
      }
    },
    [
      cuerpoVenta,
      vender,
      limpiar,
      productos,
      intento,
      conAgenda,
      refrescarCitas,
      descuentos,
      hayLugar,
      rechazoPorCupo,
      registrarConsumo,
      // La mesa que se cobra: sin ella en la lista el cobro podía quedarse con
      // la de antes (o con ninguna) apenas lo demás dejara de cambiar en cada
      // render, y cobrar el carrito en vez de la mesa.
      mesaCobrando,
      porCobrar,
      carritoVenta,
      recargarConteo,
      conteoTrasVender,
    ],
  );

  /**
   * Pedido que se cobra al entregar: la venta se crea SIN pagos y queda
   * pendiente. La plata la cobra el repartidor y entra a su rendición, no a
   * la caja de quien lo tomó.
   */
  const crearPedidoPendiente = useCallback(
    async (datos: DatosEntrega) => {
      setError("");
      if (!hayLugar()) return;
      setEnviando(true);
      try {
        const detalles = carritoVenta.aDetalles();
        const { venta: creada } = await vender({
          detalles,
          ...descuentos.extraVenta(),
          tipoPedido,
          clienteNombre: datos.clienteNombre,
          clienteDireccion: datos.clienteDireccion,
          clienteTelefono: datos.clienteTelefono,
          repartidorId: datos.repartidorId,
          tarifaEnvio: datos.tarifaEnvio,
          minutosEstimados: datos.minutosEstimados,
          notaPedido: datos.notaPedido,
          prepagado: false,
          // El pin, sólo si lo marcaron: un backend anterior ignora los campos.
          ...(datos.latitud != null && datos.longitud != null ? { latitud: datos.latitud, longitud: datos.longitud } : {}),
          clienteRequestId: intento.actual(huellaDeCobro(detalles, tipoPedido)),
        });
        intento.registrado();
        cobroEnDuda.current = false;
        if (!creada.pendienteSync) registrarConsumo(creada);
        setVenta(creada);
        limpiar();
        setPantalla("pedidoOk");
        productos.recargar();
        // El pedido por cobrar gasta el vaso apenas se toma, no al entregarlo (§1.5).
        conteoTrasVender(carritoVenta.lineas, !!creada.pendienteSync);
      } catch (err) {
        // Como en el cobro: el rechazo puede ser que otra caja vendió los últimos vasos.
        recargarConteo();
        cobroEnDuda.current = quedoEnDuda(err);
        if (rechazoPorCupo(err)) return;
        setError(err instanceof Error ? err.message : "No se pudo crear el pedido");
      } finally {
        setEnviando(false);
      }
    },
    [
      carritoVenta,
      tipoPedido,
      limpiar,
      productos,
      intento,
      descuentos,
      hayLugar,
      rechazoPorCupo,
      registrarConsumo,
      vender,
      recargarConteo,
      conteoTrasVender,
    ],
  );

  /**
   * Venta fiada: se manda con el bloque `credito` y el adelanto como pago.
   * El backend crea la venta y el crédito juntos, y el saldo aparece después
   * en Cuentas por cobrar.
   */
  const venderACredito = useCallback(
    async (credito: CreditoInput, pagos: PagoInput[], propinas: PropinaInput[] = []) => {
      setError("");
      const conLaCita = conCita(carritoVenta.aDetalles(), citaCobrando);
      if (!esVentaDeCita(conLaCita) && !hayLugar()) return;
      setEnviando(true);
      try {
        const { venta: creada } = await vender({
          // Una cita también se puede fiar (§10): la venta la completa igual.
          ...conLaCita,
          ...anticipoDeLaCita(citaCobrando, pagos),
          ...descuentos.extraVenta(),
          ...clienteDeSesiones,
          tipoPedido: "LOCAL",
          credito,
          ...(pagos.length ? { pagos } : {}),
          // La propina se deja en el momento aunque la venta se fíe.
          ...(propinas.length ? { propinas } : {}),
          clienteRequestId: intento.actual(huellaDeCobro(conLaCita.detalles, "LOCAL")),
        });
        intento.registrado();
        cobroEnDuda.current = false;
        if (!creada.pendienteSync) registrarConsumo(creada);
        setVenta(creada);
        limpiar();
        setReimpresion(false);
        setPantalla("recibo");
        productos.recargar();
        conteoTrasVender(carritoVenta.lineas, !!creada.pendienteSync);
      } catch (err) {
        // Como en el cobro: el rechazo puede ser que otra caja vendió los últimos vasos.
        recargarConteo();
        cobroEnDuda.current = quedoEnDuda(err);
        if (rechazoPorCupo(err)) return;
        // CRE-4: el backend frenó el fiado por el límite del cliente (la deuda
        // cambió desde que se cargó la lista, u otro cajero le fió en el
        // medio). PantallaCredito abre la firma del encargado y reintenta con
        // el carrito intacto; antes sólo se pintaba el texto y volver a tocar
        // "Registrar fiado" rebotaba igual.
        if (err instanceof ApiError && err.codigo === "LIMITE_CREDITO") setRechazosPorLimite((n) => n + 1);
        setError(err instanceof Error ? err.message : "No se pudo registrar el fiado");
      } finally {
        setEnviando(false);
      }
    },
    [
      carritoVenta,
      limpiar,
      productos,
      intento,
      citaCobrando,
      descuentos,
      clienteDeSesiones,
      hayLugar,
      rechazoPorCupo,
      registrarConsumo,
      vender,
      recargarConteo,
      conteoTrasVender,
    ],
  );

  /**
   * Cobrar una cita con una venta que no la cubre (le sacaron un servicio, o
   * se cobra menos que su total) se puede, pero no en silencio (QA A-02): se
   * pide confirmación, y el backend la marca para revisar en el cierre. Si la
   * cubre —o no hay cita— sigue de largo, como siempre.
   */
  const [cobroIncompleto, setCobroIncompleto] = useState<{
    texto: string;
    seguir: () => void;
  } | null>(null);
  const confirmandoCita = (seguir: () => void) => {
    // Sin las sesiones de paquete, a precio de la cita y en bruto (antes de
    // cupones): ver `coberturaConPaquetes`.
    const cobertura = coberturaConPaquetes(carrito.aDetalles(), citaCobrando);
    if (!cobertura || cobertura.cubre) return seguir();
    setCobroIncompleto({ texto: textoCoberturaIncompleta(cobertura, fmtMoney), seguir });
  };
  // Fiar sólo tiene sentido en una venta de mostrador: un pedido de
  // delivery ya define quién y cuándo paga, y una mesa se fía desde el
  // salón — el flujo de crédito arma la venta desde el carrito, que
  // cobrando una mesa está vacío. Una venta en 0 (todo con paquete) no
  // tiene nada que fiar. Y con el permiso de fiar, no sólo la feature:
  // el dueño se lo puede sacar al cajero, y el backend responde 403
  // desde el 18-oct (antes lo dejaba pasar igual). Y sólo donde se ve
  // «Cuentas por cobrar»: en el instituto está oculta a propósito (lo
  // que se debe son cuotas), y un fiado hecho ahí no se podría cobrar.
  // Vale igual para el cobro de siempre y para el que va en el carrito.
  const sePuedeFiar =
    tieneFeature(negocio?.features, "fiado") &&
    tienePermiso(usuario, "credito.otorgar") &&
    puede("creditos") &&
    !datosEntrega &&
    !mesaCobrando &&
    totalCarrito > 0;

  /**
   * El cobro en la misma pantalla (Configuración › Punto de venta, 16-nov):
   * el medio de pago, el efectivo y «Confirmar» quedan en el carrito, al lado
   * de los productos: en la columna desde 1024 px y, más angosto, adentro de la
   * hoja del carrito (2-dic; dónde, lo decide `PantallaVenta`). Hasta ese día
   * era sólo con la columna, y el dueño que lo elegía seguía cobrando aparte en
   * el celular. Sólo en la venta de mostrador de siempre: la farmacia, cobrar
   * una cita o una mesa, y armar un delivery o un recoger siguen con su
   * pantalla de cobro, igual que si el ajuste no existiera. Si la ventana cambia
   * de ancho en medio de una venta, el cobro pasa de la columna a la hoja o al
   * revés (lo tecleado en el cobro se pierde; el carrito no).
   */
  const cobroEnLaVenta =
    configPosDe(negocio).cobro === "EN_VENTA" &&
    !esFarmacia(rubro) &&
    !ventaFarmacia &&
    !citaCobrando &&
    !mesaCobrando &&
    !datosEntrega &&
    tipoPedido === "LOCAL";

  /**
   * El error de un cobro incrustado es de ESE pedido: si el backend lo rechazó
   * («Stock insuficiente de…») y la cajera lo corrige, el mensaje viejo no
   * puede quedar pegado a «Confirmar» como si el pedido nuevo también fallara.
   * Se borra cuando cambian las líneas o el total. (La pantalla aparte ya lo
   * borra al volver al carrito, que es la única forma de cambiar el pedido.)
   */
  const firmaDelPedido =
    carritoVenta.lineas.map((l) => `${claveDeLinea(l)}x${l.cantidad}`).join(",") + `=${aCentavos(totalCarrito)}`;
  const firmaVista = useRef(firmaDelPedido);
  useEffect(() => {
    if (firmaVista.current === firmaDelPedido) return;
    firmaVista.current = firmaDelPedido;
    if (cobroEnLaVenta) setError("");
  }, [firmaDelPedido, cobroEnLaVenta]);

  const dialogoCobroIncompleto = (
    <Confirmar
      abierto={!!cobroIncompleto}
      titulo="La venta no cubre la cita"
      texto={cobroIncompleto?.texto ?? ""}
      etiquetaOk="Cobrar igual"
      onCancel={() => setCobroIncompleto(null)}
      onOk={() => {
        const seguir = cobroIncompleto?.seguir;
        setCobroIncompleto(null);
        seguir?.();
      }}
    />
  );

  if (caja.cargando) return <Cargando texto="Buscando tu caja…" />;
  if (caja.error)
    return (
      <div className="space-y-3 p-5">
        {/* Si la sede elegida no responde (o no tiene copia sin señal), se puede
            volver a otra sin quedar trabado en el error. */}
        {variasSedes && <SelectorSedeCaja valor={sedeActiva} onElegir={(id) => void irASede(id)} />}
        <ErrorMsg onReintentar={caja.recargar}>{caja.error}</ErrorMsg>
      </div>
    );

  const abierta = caja.datos?.caja ?? null;

  if (pantalla === "cierreOk" && cajaCerrada)
    return (
      <CierreOk
        caja={cajaCerrada}
        onSalir={() => {
          setCajaCerrada(null);
          setPantalla("venta");
          caja.recargar();
        }}
      />
    );

  if (!abierta)
    return (
      <>
        {/* Con caja abierta en otra sede, se puede saltar a ella en vez de abrir
            ésta; sin ninguna la pantalla es la de siempre. */}
        {variasSedes && (
          <div className="flex justify-center px-5 pt-5">
            <SelectorSedeCaja valor={sedeActiva} onElegir={(id) => void irASede(id)} soloConCajas />
          </div>
        )}
        <AperturaCaja
          sucursalInicial={variasSedes ? sedeActiva : null}
          onAbierta={(c) => {
            // Abrir en una sede la deja como la activa: de ahí en adelante todo
            // (ventas, Créditos, el cierre) es de esa caja.
            if (variasSedes && c.almacenId != null) fijarSede(c.almacenId);
            caja.recargar();
          }}
        />
      </>
    );

  if (pantalla === "cierre")
    return (
      <PantallaCierre
        caja={abierta}
        onAtras={() => setPantalla("venta")}
        onIrAEntregas={() => irAEntregas("cierre")}
        onCerrada={(cerrada) => {
          // La caja llega del propio cierre, con la diferencia y el monto que
          // calculó el backend. Antes se releía con /caja/actual, que responde
          // null justo despues de cerrar: caía al fallback y el resumen mostraba
          // "Efectivo contado Bs 0,00" y la hora de cierre vacía.
          setCajaCerrada(cerrada);
          setPantalla("cierreOk");
        }}
      />
    );

  if (pantalla === "entregas")
    return (
      <Entregas
        onVolver={() => {
          // Al volver el aviso tiene que decir lo que quedó, no lo de antes
          // de aprobar: si no, la cajera ve la plata "pendiente" que recién
          // recibió.
          recargarEntregas();
          setPantalla(volverDeEntregas);
        }}
      />
    );

  if (pantalla === "mesasPorCobrar")
    return (
      <MesasPorCobrar
        sucursalId={almacenCaja}
        onAtras={() => setPantalla("venta")}
        onIrAEntregas={() => irAEntregas("mesasPorCobrar")}
        // El cobro de una mesa reusa la pantalla de cobro del POS: es la misma
        // plata y la misma caja. Todavía falta cablearlo.
        onCobrar={(mesa) => {
          setMesaCobrando(mesa);
          setPantalla("cobro");
        }}
      />
    );

  if (pantalla === "citasPorCobrar")
    return (
      <CitasPorCobrar
        citas={citasEsperando}
        cargando={citasPorCobrar.cargando}
        error={citasPorCobrar.error}
        onReintentar={citasPorCobrar.recargar}
        onAtras={() => setPantalla("venta")}
        onCobrar={(c) => void cobrarCita(c.id)}
        cobrandoId={cargandoCitaId}
      />
    );

  if (pantalla === "historial")
    return (
      <PantallaHistorial
        caja={abierta}
        onAtras={() => (enCaja ? navigate("/pos") : setPantalla("venta"))}
        onCierre={() => setPantalla("cierre")}
        // Reimprimir el comprobante de un pedido: es la misma pantalla del
        // recibo de una venta recién cobrada, y su "volver" ya lleva al historial.
        onVerComprobante={(v) => {
          setVenta(v);
          setReimpresion(true);
          setPantalla("recibo");
        }}
        // Modificar una venta del turno: se abre con el catálogo recién
        // pedido, para que el stock y los precios sean los de ahora.
        onModificar={(v) => {
          setError("");
          productos.recargar();
          setModificando(v);
          setPantalla("modificar");
        }}
      />
    );

  if (pantalla === "modificar" && modificando) {
    const volver = () => {
      setModificando(null);
      setPantalla("historial");
    };
    if (productos.cargando) return <Cargando texto="Cargando el catálogo…" />;
    if (productos.error)
      return (
        <div className="space-y-3 p-5">
          <ErrorMsg onReintentar={productos.recargar}>{productos.error}</ErrorMsg>
          <button onClick={volver} className="text-sm font-semibold text-primary-700 underline">
            Volver a las ventas del turno
          </button>
        </div>
      );
    return (
      <ModificarVenta
        // Otra venta, otro carrito: nada de la anterior queda pegado.
        key={`${modificando.id}-${modificando.vecesModificada ?? 0}`}
        venta={modificando}
        productos={productos.datos ?? []}
        categorias={categorias.datos ?? []}
        formasPago={formasPago.datos ?? []}
        sucursalId={abierta.almacenId}
        onCancelar={volver}
        onModificada={(actualizada, plata) => {
          setModificando(null);
          setCambioHecho({ ventaId: actualizada.id, veces: actualizada.vecesModificada ?? 0, plata });
          // Como una venta recién cobrada: el recibo y la comanda salen de
          // nuevo, que es lo que el cliente y la cocina necesitan ahora.
          setVenta(actualizada);
          setReimpresion(false);
          setPantalla("recibo");
          // El stock cambió: lo que salió del pedido volvió y lo nuevo bajó.
          productos.recargar();
          // Los vasos también (modificar no lleva tope, pero sí cambia el saldo).
          recargarConteo();
        }}
      />
    );
  }

  if (pantalla === "entrega")
    return (
      <PantallaEntrega
        tipo={tipoPedido === "DELIVERY" ? "DELIVERY" : "RECOGER"}
        total={totalCarrito}
        unidades={carrito.unidades}
        repartidores={repartidores.datos ?? []}
        enviando={enviando}
        // Al volver del cobro, lo que ya se había cargado (BUG-pedidos-9).
        inicial={datosEntrega}
        // Si el servidor rechaza el pedido contra entrega, se ve acá: el
        // `error` sólo se pintaba en el cobro y el fiado (BUG-pedidos-1).
        errorServidor={error}
        onAtras={() => {
          setError("");
          setTipoPedido("LOCAL");
          // Sin esto los datos del pedido quedaban colgados en la venta de
          // mostrador que seguía: su cobro decía "El envío (Bs 8) lo cobra el
          // repartidor aparte", no ofrecía fiar y su "atrás" abría el
          // formulario de recoger (BUG-pedidos-9).
          setDatosEntrega(null);
          setPantalla("venta");
        }}
        onContinuar={(datos) => {
          // Un rechazo anterior del pedido contra entrega no tiene que
          // aparecer en el cobro: es otro intento.
          setError("");
          setDatosEntrega(datos);
          if (datos.prepagado) setPantalla("cobro");
          else void crearPedidoPendiente(datos);
        }}
      />
    );

  if (pantalla === "cobro") {
    // Sólo los productos: el backend arma el total de la venta desde las
    // líneas y exige que los pagos sumen exactamente eso. La tarifa de
    // envío viaja aparte y se la cobra el repartidor, así que sumarla acá
    // hacía que el backend rechazara la venta entera con un 400.
    //
    // Cobrando una mesa el total es el consumo que cargó el mesero, no el
    // carrito: la cajera no retipea nada de lo que el cliente comió.
    const totalCobro = mesaCobrando ? consumoDeMesa(mesaCobrando) : totalCarrito;
    // Lo que se cobra, para el detalle de la computadora: de la mesa, lo que
    // cargó el mesero; si no, el carrito como se cobra (con el precio de la
    // cita o del profesional, el mismo que suma `totalCarrito`).
    const lineasCobro: LineaDelCobro[] = mesaCobrando
      ? (mesaCobrando.comandas ?? []).flatMap((c) =>
          itemsVivos(c).map((i) => ({ clave: `${c.id}-${i.id}`, nombre: i.nombre, cantidad: i.cantidad, precio: i.precio })),
        )
      : carritoVenta.lineas.map((l) => ({
          clave: claveDeLinea(l),
          nombre: l.producto.nombre,
          cantidad: l.cantidad,
          precio: l.producto.precio + (l.vista?.extraPorUnidad ?? 0),
          agregados: textoDeAgregados(l.vista),
        }));
    return (
      <>
      {dialogoCobroIncompleto}
      <CobroEnLaCompu lineas={lineasCobro} total={totalCobro}>
      <PantallaCobro
        // La cuenta recargada ("cambió mientras cobrabas") es otro cobro: con
        // otro total, la pantalla se vuelve a montar de cero, como si la
        // cajera hubiera vuelto a entrar a la mesa, que es lo que pide el
        // backend. Si no, el QR confirmado por Bs 197 seguía confirmado
        // con la cuenta en Bs 217, y "Confirmar cobro" registraba 217 por QR
        // sin que nadie viera en el banco los Bs 20 de diferencia. El aviso no
        // se pierde: viaja en `error`, que vive en el POS. Sin mesa no hay
        // clave: el mostrador sigue como siempre.
        key={mesaCobrando ? `mesa-${mesaCobrando.id}-${aCentavos(totalCobro)}` : undefined}
        // El QR del banco sólo en la venta de mostrador: el cobro de una mesa
        // va por otro endpoint, que no valida el `pagoQrId`.
        qrBanco={!mesaCobrando}
        total={totalCobro}
        anticipo={!mesaCobrando ? (citaCobrando?.anticipo?.monto ?? 0) : 0}
        subtitulo={
          mesaCobrando
            ? etiquetaMesa(mesaCobrando)
            : citaCobrando
              ? `Cita de ${citaCobrando.cliente.nombre}`
              : undefined
        }
        avisoEnvio={
          datosEntrega?.tarifaEnvio
            ? `El envío (${fmtMoney(datosEntrega.tarifaEnvio)}) lo cobra el repartidor aparte.`
            : undefined
        }
        formasPago={formasPago.datos ?? []}
        // Belleza (propinas): los profesionales de la cita que se cobra o,
        // en una venta directa, los que se eligieron en el POS.
        profesionales={
          mesaCobrando
            ? undefined
            : citaCobrando
              ? profesionalesDeCita(citaCobrando)
              : profesionalesDeLaVenta(carrito, asignacion, profesionalesPos)
        }
        onAtras={() => {
          // Sin esto, el error del cobro fallido seguía visible al volver y
          // reaparecía sobre el intento nuevo, que todavía no falló.
          setError("");
          if (mesaCobrando) {
            setMesaCobrando(null);
            setPantalla("mesasPorCobrar");
            return;
          }
          setPantalla(datosEntrega ? "entrega" : "venta");
        }}
        // Cobrando una mesa: la propina de la mesa (para el mesero, no entra al
        // cajón). Sin esto, el cobro de siempre.
        cobroDeMesa={mesaCobrando ? "caja" : undefined}
        // Farmacia (#19): "Efectivo recibido" vacío es el monto justo. En el
        // mostrador casi todo se paga exacto y teclearlo en cada venta de un
        // paracetamol era el paso de más; con F2 + Enter se cobra sin soltar
        // el lector. En los demás rubros se sigue pidiendo, como siempre.
        recibidoVacioEsExacto={esFarmacia(rubro)}
        onConfirmar={(pagos, extra) =>
          // Una mesa no es una cita: su cobro sigue directo. No lleva propinas
          // por profesional (el cobro de la mesa no las ofrece) pero sí la de
          // la mesa, en `extra.propinaMesa`.
          // QA PER-01: el `extra` (las propinas) se descartaba acá y ninguna
          // propina cobrada desde la web llegaba al backend.
          mesaCobrando ? void cobrar(pagos, extra) : confirmandoCita(() => void cobrar(pagos, extra))
        }
        // Cuándo se puede fiar: ver `sePuedeFiar`.
        onCredito={
          sePuedeFiar
            ? (extra) => {
                // Las propinas que se anotaron en el cobro viajan con el fiado.
                setPropinasCredito(extra?.propinas ?? []);
                setVolverDeCredito("cobro");
                setPantalla("credito");
              }
            : undefined
        }
        enviando={enviando}
        error={error}
      />
      </CobroEnLaCompu>
      </>
    );
  }

  if (pantalla === "credito")
    return (
      <>
      {dialogoCobroIncompleto}
      <PantallaCredito
        total={totalCarrito}
        formasPago={formasPago.datos ?? []}
        avisoPropinas={textoPropinasCredito(propinasCredito, formasPago.datos ?? [])}
        onAtras={() => {
          setError("");
          setPantalla(volverDeCredito);
        }}
        onConfirmar={(credito, pagos) =>
          confirmandoCita(() => void venderACredito(credito, pagos, propinasCredito))
        }
        enviando={enviando}
        error={error}
        rechazosPorLimite={rechazosPorLimite}
      />
      </>
    );

  if (pantalla === "recibo" && venta) {
    // Recién modificada (y no reabierta desde el historial): se dice.
    const recienModificada =
      !reimpresion &&
      cambioHecho != null &&
      cambioHecho.ventaId === venta.id &&
      cambioHecho.veces === (venta.vecesModificada ?? 0)
        ? cambioHecho.plata
        : null;
    return (
      <PantallaRecibo
        venta={venta}
        reimpresion={reimpresion}
        modificada={recienModificada}
        onNuevaVenta={() => {
          setVenta(null);
          setPantalla("venta");
        }}
        onHistorial={() => {
          setVenta(null);
          setPantalla("historial");
        }}
      />
    );
  }

  if (pantalla === "pedidoOk" && venta)
    return (
      <PedidoOk
        venta={venta}
        onNuevo={() => {
          setVenta(null);
          setPantalla("venta");
        }}
        onHistorial={() => {
          setVenta(null);
          setPantalla("historial");
        }}
      />
    );

  if (productos.cargando) return <Cargando texto="Cargando el catálogo…" />;

  /** La sucursal del turno en el encabezado: el selector con varias sedes, o su nombre si el backend lo manda. */
  const sucursalDeLaCaja = variasSedes ? (
    <SelectorSedeCaja valor={abierta.almacenId} onElegir={elegirSede} />
  ) : (
    abierta.almacen && (
      <span className="truncate rounded-lg bg-primary-50 px-2 py-0.5 text-[12px] font-semibold text-primary-700">
        {abierta.almacen}
      </span>
    )
  );

  return (
    <>
    {/* «La venta no cubre la cita» es de cobrar una cita, que nunca va en el
        carrito; se dibuja igual por si el cobro incrustado llega a pedirlo. */}
    {cobroEnLaVenta && dialogoCobroIncompleto}
    <PantallaVenta
      catalogoAgregados={catalogoAgregados}
      conteo={conteoEnVenta}
      cobro={
        cobroEnLaVenta
          ? {
              total: totalCarrito,
              formasPago: formasPago.datos ?? [],
              // Belleza (propinas): los de la venta directa; en el restaurante, nadie.
              profesionales: profesionalesDeLaVenta(carrito, asignacion, profesionalesPos),
              // El MISMO cobro que la pantalla aparte: el cupo del plan, la
              // idempotencia y el recibo después.
              onConfirmar: (pagos, extra) => confirmandoCita(() => void cobrar(pagos, extra)),
              onCredito: sePuedeFiar
                ? (extra) => {
                    setError("");
                    setPropinasCredito(extra?.propinas ?? []);
                    // Su «atrás» vuelve a la venta: no hay pantalla de cobro de la que se vino.
                    setVolverDeCredito("venta");
                    setPantalla("credito");
                  }
                : undefined,
              enviando,
              error,
            }
          : undefined
      }
      productos={productos.datos ?? []}
      categorias={categorias.datos ?? []}
      // Con profesional, el precio propio ya en cada línea; si no, el mismo.
      carrito={carritoVenta}
      profesionales={profesionalesCarrito}
      // Plan Emprendedor: sin lugar en el cupo ni créditos se abre la hoja de
      // compra antes de pasar al cobro, para no hacerle cargar los pagos a la
      // cajera y rebotar al final. Cobrando una cita no se mira (no consume).
      onCobrar={() => {
        if (!citaCobrando && !hayLugar()) return;
        setPantalla("cobro");
      }}
      sucursalId={abierta.almacenId}
      plataformas={
        plataformasDelPos.length > 0
          ? {
              disponibles: plataformasDelPos,
              onElegir: (p, alVolver) => {
                alVolverDelPedido.current = alVolver;
                setPedidoPlataforma(p);
              },
            }
          : undefined
      }
      // QA S2-07: un paquete se vende a un cliente; sin elegirlo, el cobro
      // rebotaba recién al confirmar, en una pantalla donde no se lo elige.
      bloqueoCobro={
        vendePaquete && !clientePaquete ? "Elegí a nombre de quién queda el paquete (arriba) para cobrar." : null
      }
      descuentos={
        conPromos
          ? {
              total: totalCarrito,
              nodo: (
                <BloqueDescuentos
                  descuentos={descuentos}
                  conClientes={puede("clientes")}
                  puedeCrearClientes={puedeCrearClientes}
                />
              ),
              bloqueado: descuentos.cargando,
            }
          : undefined
      }
      cabecera={
        <>
        {/* flex-wrap: con el texto en los botones, en una pantalla angosta
            (o con el carrito abierto al lado) los botones bajan a una segunda
            línea en vez de aplastar el título. En el teléfono, compacto (ver
            `encabezadoCompacto`): desde 640 px, el de siempre. */}
        <div
          className={
            encabezadoCompacto
              ? "border-b border-borde bg-white px-4 py-2"
              : "flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-borde bg-white px-4 py-3"
          }
        >
          {encabezadoCompacto ? (
            // Sin el título repetido (lo dice la barra de arriba; queda para el
            // lector de pantalla): la sucursal y el estado de la caja en un
            // renglón, que baja entero al siguiente si no entra, sin cortarse.
            <div className="min-w-0">
              <h1 className="sr-only">Punto de venta</h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {sucursalDeLaCaja}
                <p className="flex items-center gap-1.5 text-xs text-texto-3">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                  Caja abierta {abiertaDesde(abierta.fechaApertura)} · {fmtMoney(abierta.montoApertura)}
                </p>
              </div>
              {avisoSede && (
                <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                  {avisoSede}
                </p>
              )}
            </div>
          ) : (
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-[15px] font-bold text-texto">
              Punto de venta
              {/* La sucursal del turno, al lado del título y no escondida en un
                  menú: acá se descuenta el stock y de acá salen los precios, así
                  que quien cobra tiene que poder verlo sin buscarlo. Sólo
                  aparece si el backend la manda — un negocio de un local no ve
                  nada, que es lo correcto. */}
              {sucursalDeLaCaja}
            </h1>
            <p className="flex items-center gap-1.5 truncate text-xs text-texto-3">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              Caja abierta {abiertaDesde(abierta.fechaApertura)} ·{" "}
              {fmtMoney(abierta.montoApertura)}
            </p>
            {avisoSede && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {avisoSede}
              </p>
            )}
          </div>
          )}
          {/* En el teléfono, una fila de casilleros iguales (ver `BotonTipo`).
              Si no entran todos (siete a 360 px), la fila se desliza de costado
              sin barra a la vista (`sin-barra`); la página no. */}
          <div
            className={encabezadoCompacto ? "sin-barra mt-2 flex gap-1 overflow-x-auto" : "flex flex-wrap items-center gap-1.5"}
          >
            {conSitio && (
              <BotonTipo
                icono="compartir"
                etiqueta="Publicar en tu sitio"
                corta="Publicar"
                titulo="El almuerzo, la oferta o los turnos libres de hoy, en tu sitio"
                onClick={() => setPublicandoSitio(true)}
                compacto={encabezadoCompacto}
              />
            )}
            {conSitio && (
              <PublicarEnSitio
                abierto={publicandoSitio}
                onCerrar={() => setPublicandoSitio(false)}
                sucursalId={abierta.almacenId ?? null}
              />
            )}
            {permiteDelivery && (
              <BotonTipo
                icono="truck"
                etiqueta="Delivery"
                titulo={
                  carrito.lineas.length === 0
                    ? "Agregá productos para armar el pedido a domicilio"
                    : "Pedido a domicilio"
                }
                deshabilitado={carrito.lineas.length === 0}
                onClick={() => {
                  setTipoPedido("DELIVERY");
                  setPantalla("entrega");
                }}
                compacto={encabezadoCompacto}
              />
            )}
            {permiteRecoger && (
              <BotonTipo
                icono="clock"
                etiqueta="Para recoger"
                titulo={
                  carrito.lineas.length === 0
                    ? "Agregá productos para armar el pedido para recoger"
                    : "Pedido para recoger"
                }
                deshabilitado={carrito.lineas.length === 0}
                onClick={() => {
                  setTipoPedido("RECOGER");
                  setPantalla("entrega");
                }}
                compacto={encabezadoCompacto}
              />
            )}
            {/* Igual que las mesas: sólo con citas terminadas sin cobrar, y
                sólo en un negocio con agenda. */}
            {citasEsperando.length > 0 && (
              <BotonTipo
                icono="calendar"
                etiqueta={`Citas (${citasEsperando.length})`}
                titulo={`Citas por cobrar (${citasEsperando.length})`}
                onClick={() => setPantalla("citasPorCobrar")}
                compacto={encabezadoCompacto}
              />
            )}
            {/* Sólo aparece cuando hay cuentas esperando: si el negocio no
                usa el salón, no existe. */}
            {mesasEsperando.length > 0 && (
              <BotonTipo
                icono="grid"
                etiqueta={`Mesas (${mesasEsperando.length})`}
                titulo={`Mesas por cobrar (${mesasEsperando.length})`}
                onClick={() => setPantalla("mesasPorCobrar")}
                compacto={encabezadoCompacto}
              />
            )}
            <BotonTipo
              icono="fileText"
              etiqueta="Ventas"
              titulo="Ventas del turno"
              onClick={() => setPantalla("historial")}
              compacto={encabezadoCompacto}
            />
            <BotonTipo
              icono="lock"
              etiqueta="Cerrar caja"
              titulo="Cerrar caja"
              onClick={() => setPantalla("cierre")}
              compacto={encabezadoCompacto}
            />
            {/* Los ajustes del punto de venta (18-nov), a un toque: el dueño va a
                los de todo el negocio y el cajero a los suyos. Sólo en el
                restaurante, donde existen esas dos pantallas. Sólo el ícono, de
                la misma altura que los de al lado, para sumarle a la fila lo
                menos posible de ancho. En el teléfono, un casillero como los
                demás, con su palabra. */}
            {(puede("config_pos") || puede("mi_pos")) && encabezadoCompacto && (
              <BotonTipo
                icono="settings"
                etiqueta="Ajustes del punto de venta"
                corta="Ajustes"
                titulo="Ajustes del punto de venta"
                onClick={() => navigate(puede("config_pos") ? "/configuracion/punto-de-venta" : "/mi-punto-de-venta")}
                compacto
              />
            )}
            {(puede("config_pos") || puede("mi_pos")) && !encabezadoCompacto && (
              <button
                type="button"
                onClick={() => navigate(puede("config_pos") ? "/configuracion/punto-de-venta" : "/mi-punto-de-venta")}
                aria-label="Ajustes del punto de venta"
                title="Ajustes del punto de venta"
                className="inline-flex items-center justify-center rounded-lg border border-borde p-1.5 text-texto-2 transition-colors hover:border-primary hover:bg-primary-50 hover:text-primary-700"
              >
                <Icon name="settings" size={16} />
              </button>
            )}
          </div>
        </div>

        {/* Ventas cobradas sin internet que esperan subir (sólo la app
            instalada, del iPhone o de la compu; en el navegador común no
            dibuja nada). */}
        <div className="px-4 pt-3 empty:hidden">
          <AvisoSinSubir />
        </div>

        {/* «Pedido de Yango registrado»: se borra solo, como los demás avisos. */}
        {avisoPedido && (
          <div role="status" className="px-4 pt-3">
            <AvisoOk>{avisoPedido}</AvisoOk>
          </div>
        )}
        {pedidoPlataforma && (
          <DialogoPedidoPlataforma
            plataforma={pedidoPlataforma}
            lineas={lineasDelPedido}
            onClose={() => {
              setPedidoPlataforma(null);
              const volver = alVolverDelPedido.current;
              alVolverDelPedido.current = undefined;
              volver?.();
            }}
            onRegistrar={(confirmado) => registrarPedido(pedidoPlataforma, confirmado)}
          />
        )}
        {pedidoImpreso && <PedidoPlataformaRegistrado pedido={pedidoImpreso} onListo={() => setPedidoImpreso(null)} />}

        {/* Cambiar de sede con una venta a medias: el carrito era con el stock y
            los precios de la otra, así que se vacía; antes se avisa. */}
        <Confirmar
          abierto={!!sedePendiente}
          titulo={`Pasar a ${sedePendiente?.nombre ?? "otra sucursal"}`}
          texto={`${
            carrito.lineas.length === 0
              ? "Tenés una cuenta por cobrar a medias"
              : carrito.lineas.length === 1
                ? "Tenés 1 producto en el carrito"
                : `Tenés ${carrito.lineas.length} productos en el carrito`
          }. Se vacía al cambiar de sucursal: cada una tiene su propia caja, su stock y sus precios.`}
          etiquetaOk="Vaciar y cambiar"
          peligroso
          onCancel={() => setSedePendiente(null)}
          onOk={() => {
            if (sedePendiente) void irASede(sedePendiente.id);
          }}
        />

        {/* Los mismos dos avisos que el POS de la app. Van arriba del catálogo
            y no sólo como ícono: el mesero llega con la cuenta o con la plata
            en medio del servicio, y un ícono chico en la esquina no se ve.
            Un negocio sin salón no ve ninguno de los dos. */}
        {(citaCobrando || errorCita) && (
          <div className="space-y-2 border-b border-borde bg-white px-4 py-3 max-sm:py-1.5">
            {citaCobrando && (
              <BannerCita
                cita={citaCobrando}
                onSoltar={() => {
                  // Soltar la cita no vacía el carrito: lo que se cargó queda
                  // como una venta común, por si sólo se quería cobrar eso.
                  setCitaCobrando(null);
                  setErrorCita("");
                }}
              />
            )}
            {citaCobrando && (
              <SesionesDePaquete
                cita={citaCobrando}
                carritoVacio={carrito.lineas.length === 0}
                procesando={enviando}
                onCobrarSinPaquete={() => cargarCita(sinUsarPaquetes(citaCobrando))}
                // Todo con sesiones: la venta va en 0 y sin pagos. Con
                // propinas pasa por el cobro (en 0) para poder dejarle una
                // a quien atendió, que en un spa es lo usual (QA PER-10).
                onCompletar={() =>
                  cobraPropinas({ features: negocio?.features, rubro }) &&
                  profesionalesDeCita(citaCobrando).length > 0
                    ? setPantalla("cobro")
                    : void cobrar([])
                }
              />
            )}
            <ErrorMsg>{errorCita}</ErrorMsg>
            {carrito.lineas.length === 0 && <ErrorMsg>{error}</ErrorMsg>}
          </div>
        )}
        {vendePaquete && (
          <div className="border-b border-borde bg-white px-4 py-3">
            <ClientePaquete
              cliente={clientePaquete}
              onElegir={setClientePaquete}
              puedeCrear={puedeCrearClientes}
            />
          </div>
        )}
        {sesionesOfrecidas.length > 0 && (
          <div className="border-b border-borde bg-white px-4 py-3">
            <SesionesEnVentaDirecta
              ofrecidas={sesionesOfrecidas}
              elegidas={sesionesElegidas}
              onCambiar={setSesionesElegidas}
            />
          </div>
        )}
        {ventaDirecta && profesionalesPos.length > 0 && carrito.lineas.length > 0 && (
          <div className="border-b border-borde bg-white px-4 py-3 empty:hidden">
            <SelectorProfesional
              lineas={carrito.lineas}
              profesionales={profesionalesPos}
              asignacion={asignacion}
              onCambiar={setAsignacion}
            />
          </div>
        )}
        {(mesasEsperando.length > 0 || pendientesEntrega.length > 0 || avisoCitas || pedidosWeb.nuevos > 0 || enEsperaDeCaja.length > 0) && (
          <div className="space-y-2 border-b border-borde bg-white px-4 py-3 max-sm:space-y-1.5 max-sm:py-1.5">
            {/* El repartidor no pudo entregar y espera qué hacer con el pedido. */}
            {enEsperaDeCaja.length > 0 && (
              <AvisoSalon
                tono="rojo"
                icono="truck"
                titulo={
                  enEsperaDeCaja.length === 1
                    ? "1 delivery no se pudo entregar"
                    : `${enEsperaDeCaja.length} delivery no se pudieron entregar`
                }
                detalle={
                  enEsperaDeCaja.length === 1
                    ? `${enEsperaDeCaja[0].clienteNombre ?? "Un pedido"} · ${textoMotivo(enEsperaDeCaja[0].entregaFallidaMotivo)} · tocá para decidir`
                    : "Reintentar, pasárselo a otro o cancelar · tocá para decidir"
                }
                onClick={() => setPantalla("historial")}
              />
            )}
            {/* Lo primero: un cliente está esperando y a los 10 minutos el pedido vence. */}
            {pedidosWeb.nuevos > 0 && (
              <AvisoSalon
                tono="ambar"
                icono="bolsa"
                titulo={
                  pedidosWeb.nuevos === 1
                    ? "1 pedido web nuevo"
                    : `${pedidosWeb.nuevos} pedidos web nuevos`
                }
                detalle={pedidosWeb.nuevos === 1 ? "Un cliente espera respuesta · tocá para verlo" : "Hay clientes esperando respuesta · tocá para verlos"}
                onClick={() => navigate("/pedidos-web")}
              />
            )}
            {avisoCitas && (
              <AvisoSalon
                tono="ambar"
                icono="calendar"
                titulo={
                  citasEsperando.length === 1
                    ? "1 cita terminada sin cobrar"
                    : `${citasEsperando.length} citas terminadas sin cobrar`
                }
                detalle={`${citasEsperando.map((c) => c.cliente.nombre).join(", ")} · tocá para cobrarlas`}
                onClick={() => setPantalla("citasPorCobrar")}
              />
            )}
            {mesasEsperando.length > 0 && (
              <AvisoSalon
                tono="verde"
                icono="grid"
                titulo={
                  mesasEsperando.length === 1
                    ? "1 mesa esperando cobro"
                    : `${mesasEsperando.length} mesas esperando cobro`
                }
                detalle={`${fmtMoney(
                  mesasEsperando.reduce((a, m) => a + consumoDeMesa(m), 0),
                )} · tocá para cobrarlas`}
                onClick={() => setPantalla("mesasPorCobrar")}
              />
            )}
            {/* Ámbar: es plata del negocio que todavía tiene otro. */}
            {pendientesEntrega.length > 0 && (
              <AvisoSalon
                tono="ambar"
                icono="users"
                titulo={
                  pendientesEntrega.length === 1
                    ? "1 entrega de mesero"
                    : `${pendientesEntrega.length} entregas de meseros`
                }
                detalle={`${fmtMoney(entregas.datos?.pendiente ?? 0)} por recibir · tocá para confirmarlas`}
                onClick={() => irAEntregas("venta")}
              />
            )}
          </div>
        )}
        </>
      }
    />
    </>
  );
}

/** Cada cuánto se refrescan los avisos del salón. El mismo que la app. */
const SONDEO_SALON_MS = 10_000;

/** Los profesionales de la cita (sin repetir), para anotarles la propina. */
function profesionalesDeCita(cita: CarritoCita | null): { id: number; nombre: string }[] {
  const vistos = new Map<number, string>();
  for (const l of cita?.lineas ?? []) {
    if (l.recursoId != null && !vistos.has(l.recursoId)) vistos.set(l.recursoId, l.recurso ?? "Profesional");
  }
  return [...vistos.entries()].map(([id, nombre]) => ({ id, nombre }));
}

/**
 * El aviso del fiado cuando en el cobro se anotaron propinas: van con la venta
 * aunque se fíe, y la que es en efectivo se recibe aparte del adelanto.
 */
function textoPropinasCredito(propinas: PropinaInput[], formas: FormaPago[]): string | undefined {
  if (!propinas.length) return undefined;
  const efectivo = formas.find((f) => f.nombre.toLowerCase() === "efectivo")?.id;
  const total = Math.round(propinas.reduce((s, p) => s + p.monto, 0) * 100) / 100;
  const enMano =
    Math.round(propinas.filter((p) => p.formaPagoId === efectivo).reduce((s, p) => s + p.monto, 0) * 100) / 100;
  return enMano > 0
    ? `Más la propina de ${fmtMoney(total)} (${fmtMoney(enMano)} en efectivo, que se recibe aparte del adelanto).`
    : `Más la propina de ${fmtMoney(total)}.`;
}

/**
 * ¿La venta cobra una cita? Esa no consume cupo (§2.3): la cita ya lo usó al
 * agendarse. Se mira el cuerpo que se manda y no `citaCobrando`, porque es el
 * `citaId` del cuerpo lo que el backend usa para decidir.
 */
function esVentaDeCita(cuerpo: { citaId?: number }): boolean {
  return cuerpo.citaId != null;
}

/** Los detalles con el profesional de cada servicio y, si sigue cobrándola, la cita. */
/**
 * El anticipo por QR de la reserva que esta venta descuenta (17-dic-2026): el
 * backend lo da por aplicado sólo si coincide con el de la cita. Va cuando
 * la cita lo trae y la venta lleva pagos (la caja lo puso entre ellos).
 */
function anticipoDeLaCita(cita: CarritoCita | null, pagos?: PagoInput[]) {
  const monto = cita?.anticipo?.monto;
  return monto && pagos?.length ? { anticipoCita: monto } : {};
}

function conCita(detalles: DetalleVentaInput[], cita: CarritoCita | null) {
  // Las sesiones de paquete (fase 3) no están en el carrito: se suman acá, a
  // precio 0 y con `usarPaquete`, y también sostienen el `citaId`.
  const conProfesional = [...detallesConProfesional(detalles, cita), ...detallesDePaquete(cita)];
  const citaId = citaQueCobra(conProfesional, cita);
  return { detalles: conProfesional, ...(citaId != null ? { citaId } : {}) };
}

/**
 * La cita que se está cobrando, arriba del catálogo: de quién es, qué se le
 * hizo y con quién. Si ya estaba cobrada lo dice antes de cobrar: la segunda
 * venta se acepta, pero queda para revisar en el cierre.
 */
function BannerCita({ cita, onSoltar }: { cita: CarritoCita; onSoltar: () => void }) {
  const servicios = cita.lineas
    .map((l) => (l.recurso ? `${l.descripcion} · ${l.recurso}` : l.descripcion))
    .join(", ");
  const yaCobrada = cita.ventaId != null || cita.estado === "COMPLETADA";
  const cerrada = cita.estado === "CANCELADA" || cita.estado === "NO_ASISTIO";
  return (
    <div className="flex items-start gap-3 rounded-xl border border-primary/30 bg-primary-50 px-3.5 py-2.5 text-primary-700 max-sm:gap-2 max-sm:px-3 max-sm:py-1.5">
      <Icon name="calendar" size={20} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold max-sm:truncate">
          Cobrando la cita de {cita.cliente.nombre}
          <span className="max-sm:hidden"> · {cita.codigo}</span>
        </p>
        <p className="truncate text-xs opacity-90">{servicios}</p>
        {(yaCobrada || cerrada) && (
          <p className="mt-1 text-xs font-semibold text-warning-text">
            {yaCobrada
              ? "Esta cita ya se cobró. Si la cobrás de nuevo, queda para revisar en el cierre de caja."
              : "Esta cita está cerrada (cancelada o no vino). El cobro se registra y queda para revisar."}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onSoltar}
        className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold hover:bg-primary-100"
      >
        Soltar cita
      </button>
    </div>
  );
}

/** En el teléfono, de un renglón; el rojo conserva el detalle porque dice qué pasó. */
function AvisoSalon({
  tono,
  icono,
  titulo,
  detalle,
  onClick,
}: {
  tono: "verde" | "ambar" | "rojo";
  icono: "grid" | "users" | "calendar" | "bolsa" | "truck";
  titulo: string;
  detalle: string;
  onClick: () => void;
}) {
  const colores =
    tono === "verde"
      ? "border-primary/30 bg-primary-50 text-primary-700 hover:bg-primary-100"
      : tono === "rojo"
        ? "border-danger-borde bg-danger-suave text-danger-text hover:brightness-95"
        : "border-warning-text/20 bg-warning-bg text-warning-text hover:brightness-95";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors max-sm:py-2 ${colores}`}
    >
      <Icon name={icono} size={20} />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold">{titulo}</span>
        <span className={`block truncate text-xs opacity-90${tono === "rojo" ? "" : " max-sm:hidden"}`}>{detalle}</span>
      </span>
      <Icon name="chevronRight" size={18} />
    </button>
  );
}

/**
 * Botón del encabezado del POS: ícono + texto.
 *
 * Eran sólo íconos con el nombre en el `title`, y un camión, un reloj y un
 * papel no dicen "delivery", "para recoger" y "ventas del turno": la cajera
 * tenía que pasar el mouse por cada uno (y en una tablet no hay mouse). El
 * `titulo` sigue como ayuda larga, y cuando el botón está apagado dice por qué.
 *
 * En el teléfono (`compacto`, 2-dic) es un casillero de la fila: el ícono
 * arriba y la palabra abajo, en letra chica, todos del mismo ancho y del mismo
 * alto (los estira la fila). La palabra puede bajar a un segundo renglón pero
 * no se corta; la más larga va abreviada (`corta`) y el nombre entero queda
 * para el lector de pantalla (`aria-label`) y al pasar el mouse.
 *
 * Nunca más angosto que 47 px: «Publicar» y «Delivery» en 10 px miden unos
 * 37 px en Roboto y 39 en la letra del iPhone, más 2 + 2 de relleno y 1 + 1 de
 * borde. A 360 px (328 útiles) entran seis sin desplazarse (6 × 47 + 5 × 4 =
 * 302); con siete (353) la fila se desliza de costado, y a 390 entran.
 */
function BotonTipo({
  icono,
  etiqueta,
  titulo,
  onClick,
  deshabilitado,
  compacto = false,
  corta,
}: {
  icono: "truck" | "clock" | "fileText" | "lock" | "grid" | "calendar" | "compartir" | "settings";
  etiqueta: string;
  titulo: string;
  onClick: () => void;
  deshabilitado?: boolean;
  /** El casillero del teléfono. Sin esto, el botón de siempre. */
  compacto?: boolean;
  /** Lo que dice el casillero si el nombre entero no entra («Publicar»). */
  corta?: string;
}) {
  if (compacto)
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={deshabilitado}
        title={titulo}
        aria-label={etiqueta}
        className="flex min-w-[47px] flex-1 basis-0 flex-col items-center gap-0.5 rounded-lg border border-borde px-0.5 py-1.5 text-center text-[10px] font-semibold leading-tight text-texto-2 transition-colors enabled:hover:border-primary enabled:hover:bg-primary-50 enabled:hover:text-primary-700 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Icon name={icono} size={18} />
        <span className="max-w-full break-words">{corta ?? etiqueta}</span>
      </button>
    );
  return (
    <button
      onClick={onClick}
      disabled={deshabilitado}
      title={titulo}
      className="inline-flex items-center gap-1.5 rounded-lg border border-borde px-2.5 py-1.5 text-xs font-semibold text-texto-2 transition-colors enabled:hover:border-primary enabled:hover:bg-primary-50 enabled:hover:text-primary-700 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Icon name={icono} size={16} />
      <span className="whitespace-nowrap">{etiqueta}</span>
    </button>
  );
}

function PedidoOk({
  venta,
  onNuevo,
  onHistorial,
}: {
  venta: Venta;
  onNuevo: () => void;
  onHistorial: () => void;
}) {
  const esDelivery = venta.tipoPedido === "DELIVERY";
  return (
    <div className="flex min-h-full items-center justify-center p-5">
      <div className="w-full max-w-sm text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-50 text-primary-700">
          <Icon name={esDelivery ? "truck" : "clock"} size={30} />
        </span>
        <h1 className="mt-4 text-xl font-bold text-texto">Pedido registrado</h1>
        <p className="mt-1 text-[13px] text-texto-3">
          {venta.comprobante ?? `#${venta.id}`}
        </p>

        <dl className="card mt-5 space-y-2 p-4 text-left text-sm">
          <div className="flex justify-between">
            <dt className="text-texto-2">Cliente</dt>
            <dd className="font-semibold text-texto">{venta.clienteNombre}</dd>
          </div>
          {esDelivery && (
            <>
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-texto-2">Dirección</dt>
                <dd className="text-right text-texto">{venta.clienteDireccion}</dd>
              </div>
              {venta.repartidor && (
                <div className="flex justify-between">
                  <dt className="text-texto-2">Repartidor</dt>
                  <dd className="font-semibold text-texto">{venta.repartidor.nombre}</dd>
                </div>
              )}
              {venta.tarifaEnvio > 0 && (
                <div className="flex justify-between">
                  <dt className="text-texto-2">Envío</dt>
                  <dd className="text-texto">{fmtMoney(venta.tarifaEnvio)}</dd>
                </div>
              )}
            </>
          )}
          {venta.minutosEstimados && (
            <div className="flex justify-between">
              <dt className="text-texto-2">Listo en</dt>
              <dd className="font-semibold text-texto">{venta.minutosEstimados} min</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-borde pt-2 text-base font-extrabold text-texto">
            {/* Un "para recoger" se paga al retirar: decía "al entregar", como
                si fuera un delivery (QA 29-oct). */}
            <dt>{venta.tipoPedido === "RECOGER" ? "A cobrar al retirar" : "A cobrar al entregar"}</dt>
            {/* Sin `totalACobrar`, con el envío: `total` es sólo lo de los
                productos y decía Bs 50 debajo de "Envío Bs 8" (BUG-cobro-5).
                El mismo respaldo que el detalle del historial. */}
            <dd>{fmtMoney(venta.totalACobrar ?? aCentavos(venta.total + (venta.tarifaEnvio ?? 0)))}</dd>
          </div>
        </dl>

        <div className="mt-5 flex gap-2">
          <button
            onClick={onHistorial}
            className="flex-1 rounded-xl border border-borde bg-white px-4 py-2.5 text-sm font-semibold text-texto-2 hover:bg-muted"
          >
            Ver pedidos
          </button>
          <button
            onClick={onNuevo}
            className="flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-600"
          >
            Nueva venta
          </button>
        </div>
      </div>
    </div>
  );
}
