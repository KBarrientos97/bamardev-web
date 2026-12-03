import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Icon, type NombreIcono } from "../../components/Icon";
import { Boton, Cargando, ErrorMsg } from "../../components/ui";
import { api } from "../../lib/api";
import { ordenarCategorias } from "../../lib/configPos";
import { quedoEnDuda } from "../../lib/cupo";
import { fmtMoney } from "../../lib/format";
import { LATIDO_MS, latidoDeCaja } from "../../lib/offline/turno";
import { apiPasteleria } from "../../lib/pasteleria/api";
import { detallesDePedido, detallesDeVenta, requierePedido, revisar, totalDe } from "../../lib/pasteleria/carrito";
import { enCurso, useEnCurso, type FotoPorSubir } from "../../lib/pasteleria/enCurso";
import { cobraExtra, creaExtra, permisosDePedidos, tomaPedidos } from "../../lib/pasteleria/permisos";
import { SIN_INTERNET, useConectado } from "../../lib/pasteleria/conexion";
import {
  anticipoMinimo,
  codigoDe,
  difiereDeLoEnviado,
  errorDelBorrador,
  esDeLaFecha,
  esOtraFecha,
  mensajeDe,
  pideRecargarCatalogo,
  recortado,
  sinRespuesta,
} from "../../lib/pasteleria/reglas";
import type { AnticipoInput, PedidoEncargo } from "../../lib/pasteleria/tipos";
import { useApi } from "../../lib/useApi";
import { useBloqueoCupo } from "../../lib/useBloqueoCupo";
import { useSedeDeCaja } from "../../lib/useSedeDeCaja";
import { useAuth } from "../../store/AuthContext";
import type { Caja, PagoInput, Venta } from "../../types";
import AperturaCaja from "../pos/AperturaCaja";
import type { PlataDelCambio } from "../pos/cambioDeVenta";
import ModificarVenta from "../pos/ModificarVenta";
import { aplicarOrden } from "../pos/ordenPos";
import PantallaCierre, { CierreOk } from "../pos/PantallaCierre";
import PantallaCobro from "../pos/PantallaCobro";
import PantallaHistorial from "../pos/PantallaHistorial";
import PantallaRecibo from "../pos/PantallaRecibo";
import { SelectorSedeCaja } from "../pos/SelectorSedeCaja";
import { abiertaDesde } from "../pos/turnoDeCaja";
import AnticipoPedido from "./AnticipoPedido";
import CamposPedido from "./CamposPedido";
import { FotosDelBorrador } from "./FotosPedido";
import { leerConfigPos, ordenGuardado } from "./orden";
import PedidoGuardado from "./PedidoGuardado";
import { Aviso, Cabecera } from "./piezas";
import VentaPasteleria from "./VentaPasteleria";

type Pantalla =
  | "venta"
  | "cobro"
  | "datos"
  | "anticipo"
  | "guardado"
  | "recibo"
  | "historial"
  | "modificar"
  | "cierre"
  | "cierreOk";

const SIN_SABER_VENTA =
  "No sabemos si la venta se registró. Reintentá sin cambiar el carrito: no se cobra dos veces. Si lo cambiás, revisá antes en Ventas.";
const SIN_SABER_PEDIDO =
  "No sabemos si el pedido se guardó. Volvé a tocar el botón: no se crea ni se cobra dos veces.";

/**
 * El punto de venta de la pastelería (PLAN-TORTAS): venta por tamaños, extras
 * y pedidos por encargo con anticipo. Pantalla propia sobre el motor de
 * siempre: la caja, el historial, el recibo y el cierre son los del POS.
 *
 * **Sólo con internet**: acá no se usa la venta sin conexión de la app
 * instalada ni sus copias (`venderOEncolar`, `conCopia`). Una venta encolada
 * perdería el tamaño y el precio de la línea, que los pone el servidor.
 */
export default function PosPasteleria() {
  const { negocio, usuario } = useAuth();
  const navigate = useNavigate();
  const conectado = useConectado();
  const sesion = { features: negocio?.features, usuario };
  const conPedidos = tomaPedidos(sesion);
  const permisos = permisosDePedidos(sesion);

  const { usa: variasSedes, sede: sedeActiva, fijar: fijarSede } = useSedeDeCaja();
  const caja = useApi(() => api.cajaActual(), [sedeActiva], { clave: sedeActiva });
  const abierta = caja.datos?.caja ?? null;
  const sedeDeLaCaja = abierta?.almacenId ?? null;
  useEffect(() => {
    if (variasSedes && sedeActiva == null && sedeDeLaCaja != null) fijarSede(sedeDeLaCaja);
  }, [variasSedes, sedeActiva, sedeDeLaCaja, fijarSede]);

  // Precios y stock, los del local de la caja. Mientras carga, se espera.
  const productos = useApi(
    () => (caja.cargando ? new Promise<never>(() => {}) : api.getProductos(false, sedeDeLaCaja, true)),
    [caja.cargando, sedeDeLaCaja],
    { clave: sedeDeLaCaja },
  );
  const formasPago = useApi(() => api.getFormasPago(), []);
  const categorias = useApi(() => api.getCategorias(false), []);
  const ajustes = useApi(
    () => (permisos.ver ? apiPasteleria.ajustes() : Promise.resolve(null)),
    [permisos.ver],
  );
  /** Cuántos pedidos esperan, para el botón de la cabecera. Falla en silencio. */
  const agenda = useApi(
    () => (permisos.ver ? apiPasteleria.agenda({ limite: 1 }).catch(() => null) : Promise.resolve(null)),
    [permisos.ver],
  );

  // Lo cargado es de esta persona y de este local.
  const duenio = abierta ? `${negocio?.id}:${usuario?.id}@${abierta.almacenId ?? 0}` : null;
  useEffect(() => {
    if (duenio) enCurso.entrar(duenio);
  }, [duenio]);
  const enVenta = useEnCurso();
  // Hasta que `entrar` corra, no se muestra el carrito de otra sesión u otro local.
  const carrito = enVenta.duenio === duenio ? enVenta.carrito : { lineas: [], siguienteExtra: 1 };

  const [pantalla, setPantalla] = useState<Pantalla>("venta");
  const [venta, setVenta] = useState<Venta | null>(null);
  const [reimpresion, setReimpresion] = useState(false);
  const [modificando, setModificando] = useState<Venta | null>(null);
  const [cambioHecho, setCambioHecho] = useState<{ ventaId: number; veces: number; plata: PlataDelCambio } | null>(null);
  const [cajaCerrada, setCajaCerrada] = useState<Caja | null>(null);
  const [guardado, setGuardado] = useState<{ pedido: PedidoEncargo; fotos: FotoPorSubir[]; aviso?: string } | null>(null);
  const [error, setError] = useState("");
  const [avisoCarrito, setAvisoCarrito] = useState("");
  const [enviando, setEnviando] = useState(false);
  /** El candado del doble toque: `enviando` recién se ve en el render siguiente. */
  const enVuelo = useRef(false);

  const {
    verificar: hayLugarEnElCupo,
    manejarError: rechazoPorCupo,
    registrar: registrarConsumo,
  } = useBloqueoCupo("VENTA", { refrescarAlMontar: true });
  // Un envío en duda se deja ir al servidor aunque el cupo diga que no queda:
  // pudo haber tomado el último lugar, y el reintento devuelve lo ya guardado.
  const envioEnDuda = useRef(false);
  const hayLugar = () => envioEnDuda.current || enVenta.pedidoSinRespuesta || hayLugarEnElCupo();

  // El carrito, al día con cada catálogo que llega (precios, tamaños, stock).
  useEffect(() => {
    if (!productos.datos || enVenta.duenio !== duenio) return;
    const r = revisar(enCurso.leer().carrito, productos.datos, conPedidos);
    enCurso.cambiarCarrito(() => r.carrito);
    const partes = [
      r.quitadas.length ? `Se quitó del carrito porque cambió el catálogo: ${r.quitadas.join(", ")}.` : "",
      r.cambiadas.length ? `Cambió el precio o la cantidad de: ${r.cambiadas.join(", ")}.` : "",
    ].filter(Boolean);
    if (partes.length) setAvisoCarrito(partes.join(" "));
  }, [productos.datos, enVenta.duenio, duenio, conPedidos]);

  // El latido del equipo (Supervisión sabe que la caja está a la vista), como
  // el POS de siempre. Acá nunca queda nada sin subir.
  const idCajaAbierta = abierta?.estado === "ABIERTA" ? abierta.id : null;
  const { recargar: recargarCaja } = caja;
  useEffect(() => {
    if (idCajaAbierta == null) return;
    let vivo = true;
    const latir = () => {
      if (!vivo || document.hidden || navigator.onLine === false) return;
      void latidoDeCaja(idCajaAbierta, 0).then((r) => {
        if (vivo && r?.cerrada) recargarCaja();
      });
    };
    latir();
    const id = window.setInterval(latir, LATIDO_MS);
    return () => {
      vivo = false;
      window.clearInterval(id);
    };
  }, [idCajaAbierta, recargarCaja]);

  // «Ir al cierre de caja» (al querer salir con la caja abierta) y «Historial»
  // desde un pedido llegan con la pantalla pedida; se consume.
  const { pathname, key: navegacion, state } = useLocation();
  const pedida = (state as { pantalla?: string } | null)?.pantalla;
  useEffect(() => {
    if (pedida !== "cierre" && pedida !== "historial") return;
    setPantalla(pedida);
    navigate(pathname, { replace: true, state: null });
  }, [pedida, navegacion, navigate, pathname]);

  const aLaVenta = useCallback(() => {
    setError("");
    setPantalla("venta");
  }, []);

  /** El servidor dijo que lo del equipo quedó viejo: se vuelve al carrito con todo fresco. */
  function catalogoCambio(mensaje: string) {
    productos.recargar();
    ajustes.recargar();
    setError("");
    setAvisoCarrito(`${mensaje} Revisá el carrito.`);
    setPantalla("venta");
  }

  async function cobrar(pagos: PagoInput[]) {
    if (enVuelo.current) return;
    setError("");
    const actual = enCurso.leer().carrito;
    if (conPedidos && requierePedido(actual)) return setError("El carrito tiene algo «sólo por pedido»: continuá como pedido.");
    if (navigator.onLine === false) return setError(SIN_INTERNET);
    if (!hayLugar()) return;
    enVuelo.current = true;
    setEnviando(true);
    try {
      const creada = await api.crearVenta({
        clienteRequestId: enCurso.claveDelCobro(),
        detalles: detallesDeVenta(actual),
        pagos,
        tipoPedido: "LOCAL",
        // Con varias cajas abiertas, la venta dice a cuál va.
        ...(variasSedes && sedeDeLaCaja != null ? { almacenId: sedeDeLaCaja } : {}),
      });
      envioEnDuda.current = false;
      // El reintento devolvió una venta que después se anuló: no se vendió nada.
      if (creada.estado === "ANULADO") {
        enCurso.olvidarClaves();
        return setError("La venta que ya se había enviado está anulada. Volvé a cobrar para registrarla.");
      }
      enCurso.registrado();
      registrarConsumo(creada);
      setAvisoCarrito("");
      setVenta(creada);
      setReimpresion(false);
      setPantalla("recibo");
      productos.recargar();
    } catch (e) {
      envioEnDuda.current = quedoEnDuda(e);
      if (rechazoPorCupo(e)) return;
      const codigo = codigoDe(e);
      const mensaje = mensajeDe(e, "No se pudo registrar la venta");
      if (pideRecargarCatalogo(codigo)) return catalogoCambio(mensaje);
      if (codigo === "SIN_CAJA_ABIERTA" || codigo === "CAJA_CERRADA") recargarCaja();
      if (mensaje.includes("Stock insuficiente")) productos.recargar();
      setError(sinRespuesta(e) ? `${mensaje} ${SIN_SABER_VENTA}` : mensaje);
    } finally {
      enVuelo.current = false;
      setEnviando(false);
    }
  }

  async function guardarPedido(pagos: AnticipoInput[], anticipo: number) {
    if (enVuelo.current) return;
    setError("");
    if (navigator.onLine === false) return setError(SIN_INTERNET);
    if (!hayLugar()) return;
    const { carrito: lineas, borrador, fotos, pedidoSinRespuesta } = enCurso.leer();
    const datos = recortado(borrador);
    const total = totalDe(lineas);
    enVuelo.current = true;
    setEnviando(true);
    try {
      const pedido = await apiPasteleria.crear({
        clienteRequestId: enCurso.claveDelPedido(),
        clienteNombre: datos.cliente,
        ...(datos.telefono ? { clienteTelefono: datos.telefono } : {}),
        fechaEntrega: datos.fecha,
        horaEntrega: datos.hora,
        otraFecha: esOtraFecha(datos.fecha, ajustes.datos?.primeraFecha ?? ""),
        tipoEntrega: datos.tipoEntrega,
        ...(datos.direccion ? { direccion: datos.direccion } : {}),
        ...(datos.dedicatoria ? { dedicatoria: datos.dedicatoria } : {}),
        ...(datos.tema ? { tema: datos.tema } : {}),
        detalles: detallesDePedido(lineas),
        pagos,
        totalEsperado: total,
        ...(variasSedes && sedeDeLaCaja != null ? { almacenId: sedeDeLaCaja } : {}),
      });
      // Un reintento que devuelve algo distinto de lo que se acaba de mandar:
      // lo cambiado después no se guardó, y hay que decirlo.
      const aviso =
        pedido.yaExistia && pedidoSinRespuesta && difiereDeLoEnviado(pedido, borrador, total, anticipo, detallesDePedido(lineas))
          ? "Este pedido ya se había guardado en un envío anterior, con otros datos: lo que cambiaste después no se guardó ni se cobró. Revisalo en «Ver pedidos»."
          : undefined;
      envioEnDuda.current = false;
      if (pedido.yaExistia && pedido.estado === "CANCELADO") {
        enCurso.olvidarClaves();
        return setError(
          `El pedido ${pedido.codigo} que ya se había enviado está cancelado. Volvé a tocar el botón para tomarlo de nuevo.`,
        );
      }
      enCurso.registrado();
      registrarConsumo(pedido);
      setAvisoCarrito("");
      setGuardado({ pedido, fotos, aviso });
      setPantalla("guardado");
      productos.recargar();
      agenda.recargar();
    } catch (e) {
      envioEnDuda.current = quedoEnDuda(e);
      if (rechazoPorCupo(e)) return;
      const codigo = codigoDe(e);
      const mensaje = mensajeDe(e, "No se pudo guardar el pedido");
      if (sinRespuesta(e)) {
        enCurso.marcarSinRespuesta(true);
        return setError(`${mensaje} ${SIN_SABER_PEDIDO}`);
      }
      if (esDeLaFecha(codigo)) {
        ajustes.recargar();
        setError(mensaje);
        return setPantalla("datos");
      }
      if (pideRecargarCatalogo(codigo)) return catalogoCambio(mensaje);
      if (codigo === "ANTICIPO_INSUFICIENTE") ajustes.recargar();
      if (codigo === "SIN_CAJA_ABIERTA" || codigo === "CAJA_CERRADA") recargarCaja();
      setError(mensaje);
    } finally {
      enVuelo.current = false;
      setEnviando(false);
    }
  }

  const { sede: sedePendiente, pedir: pedirSede, confirmar: confirmarSede, cancelar: cancelarSede } = useCambioDeSede(
    carrito.lineas.length > 0,
    sedeActiva ?? sedeDeLaCaja,
    (id) => {
      // Lo cargado era con el stock y los precios de la otra sucursal.
      enCurso.vaciar();
      setAvisoCarrito("");
      fijarSede(id);
    },
  );

  if (caja.cargando && !abierta) return <Cargando texto="Buscando tu caja…" />;
  if (caja.error)
    return (
      <div className="space-y-3 p-5">
        {variasSedes && <SelectorSedeCaja valor={sedeActiva} onElegir={(id) => fijarSede(id)} />}
        <ErrorMsg onReintentar={recargarCaja}>{caja.error}</ErrorMsg>
      </div>
    );

  if (pantalla === "cierreOk" && cajaCerrada)
    return (
      <CierreOk
        caja={cajaCerrada}
        onSalir={() => {
          setCajaCerrada(null);
          setPantalla("venta");
          recargarCaja();
        }}
      />
    );

  // El pedido ya guardado se muestra aunque la caja cambie por detrás.
  if (pantalla === "guardado" && guardado)
    return (
      <PedidoGuardado
        key={guardado.pedido.id}
        pedido={guardado.pedido}
        fotos={guardado.fotos}
        aviso={guardado.aviso}
        negocio={negocio?.nombre ?? ""}
        puedeVerPedidos={permisos.ver}
        onVerPedidos={() => navigate("/pedidos-encargo")}
        onNuevaVenta={() => {
          setGuardado(null);
          aLaVenta();
        }}
      />
    );

  if (!abierta)
    return (
      <>
        {variasSedes && (
          <div className="flex justify-center px-5 pt-5">
            <SelectorSedeCaja valor={sedeActiva} onElegir={(id) => fijarSede(id)} soloConCajas />
          </div>
        )}
        <AperturaCaja
          sucursalInicial={variasSedes ? sedeActiva : null}
          onAbierta={(c) => {
            if (variasSedes && c.almacenId != null) fijarSede(c.almacenId);
            setPantalla("venta");
            recargarCaja();
          }}
        />
      </>
    );

  if (pantalla === "cierre")
    return (
      <PantallaCierre
        caja={abierta}
        onAtras={aLaVenta}
        onCerrada={(cerrada) => {
          setCajaCerrada(cerrada);
          setPantalla("cierreOk");
        }}
      />
    );

  if (pantalla === "historial")
    return (
      <PantallaHistorial
        caja={abierta}
        onAtras={aLaVenta}
        onCierre={() => setPantalla("cierre")}
        onVerComprobante={(v) => {
          setVenta(v);
          setReimpresion(true);
          setPantalla("recibo");
        }}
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
          <Boton variante="ghost" onClick={volver}>
            Volver a las ventas del turno
          </Boton>
        </div>
      );
    // Al modificar no se pueden agregar tamaños ni extras (el servidor los rechaza).
    const sinPreciosPropios = (productos.datos ?? []).filter((p) => !p.tamanos && !p.precioLibre);
    // En el mismo orden en que se acomodó la venta.
    const enSuOrden = aplicarOrden(sinPreciosPropios, ordenGuardado(negocio?.alias, usuario?.username), (p) => p.id);
    return (
      <ModificarVenta
        key={`${modificando.id}-${modificando.vecesModificada ?? 0}`}
        venta={modificando}
        productos={enSuOrden}
        categorias={ordenarCategorias(categorias.datos ?? [], leerConfigPos(negocio).ordenCategorias)}
        formasPago={formasPago.datos ?? []}
        sucursalId={abierta.almacenId}
        onCancelar={volver}
        onModificada={(actualizada, plata) => {
          setModificando(null);
          setCambioHecho({ ventaId: actualizada.id, veces: actualizada.vecesModificada ?? 0, plata });
          setVenta(actualizada);
          setReimpresion(false);
          setPantalla("recibo");
          productos.recargar();
        }}
      />
    );
  }

  if (pantalla === "recibo" && venta) {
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
          aLaVenta();
        }}
        onHistorial={() => {
          setVenta(null);
          setPantalla("historial");
        }}
      />
    );
  }

  if (pantalla === "cobro" && carrito.lineas.length > 0)
    return (
      <PantallaCobro
        total={totalDe(carrito)}
        formasPago={formasPago.datos ?? []}
        qrBanco
        enviando={enviando}
        error={error || (conectado ? "" : SIN_INTERNET)}
        bloqueado={!conectado}
        onAtras={aLaVenta}
        onConfirmar={(pagos) => void cobrar(pagos)}
      />
    );

  if ((pantalla === "datos" || pantalla === "anticipo") && carrito.lineas.length > 0) {
    if (ajustes.cargando && !ajustes.datos) return <Cargando texto="Cargando los ajustes…" />;
    if (!ajustes.datos)
      return (
        <div className="space-y-3 p-5">
          <ErrorMsg onReintentar={ajustes.recargar}>{ajustes.error || "No se pudieron leer los ajustes."}</ErrorMsg>
          <Boton variante="ghost" onClick={aLaVenta}>
            Volver al carrito
          </Boton>
        </div>
      );
    if (pantalla === "anticipo")
      return (
        <AnticipoPedido
          total={totalDe(carrito)}
          minimoPct={ajustes.datos.anticipoMinimoPct}
          formasPago={formasPago.datos ?? []}
          enviando={enviando}
          error={error || (conectado ? "" : SIN_INTERNET)}
          bloqueado={!conectado}
          onAtras={() => {
            setError("");
            setPantalla("datos");
          }}
          onConfirmar={(pagos, monto) => void guardarPedido(pagos, monto)}
        />
      );
    const { hoy, primeraFecha } = ajustes.datos;
    // Cuánto es lo menos que se cobra en el paso siguiente (el total no es el anticipo).
    const minimo = anticipoMinimo(totalDe(carrito), ajustes.datos.anticipoMinimoPct);
    return (
      <div className="flex h-full min-h-0 flex-col">
        <Cabecera titulo="Datos del pedido" subtitulo={`Total ${fmtMoney(totalDe(carrito))}`} onAtras={aLaVenta} />
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            const falta = errorDelBorrador(enCurso.leer().borrador, hoy);
            if (falta) return setError(falta);
            setError("");
            setPantalla("anticipo");
          }}
        >
          <div className="relative min-h-0 flex-1 overflow-y-auto p-4">
            <div className="mx-auto max-w-2xl lg:max-w-5xl">
              <CamposPedido datos={enVenta.borrador} onCambiar={(c) => {
                setError("");
                enCurso.cambiarBorrador(c);
              }} hoy={hoy} primeraFecha={primeraFecha}>
                <FotosDelBorrador fotos={enVenta.fotos} onAgregar={enCurso.agregarFoto} onQuitar={enCurso.quitarFoto} />
              </CamposPedido>
            </div>
          </div>
          <div className="border-t border-borde bg-white p-4 lg:py-3">
            <div className="mx-auto flex max-w-2xl flex-col gap-2 lg:max-w-5xl lg:items-end">
              <ErrorMsg>{error}</ErrorMsg>
              <Boton type="submit" className="w-full py-3 text-base lg:w-96">
                {minimo > 0 ? `Continuar · anticipo sugerido ${fmtMoney(minimo)}` : "Continuar"}
              </Boton>
            </div>
          </div>
        </form>
      </div>
    );
  }

  if (productos.cargando && !productos.datos) return <Cargando texto="Cargando el catálogo…" />;
  if (productos.error)
    return (
      <div className="p-5">
        <ErrorMsg onReintentar={productos.recargar}>{productos.error}</ErrorMsg>
      </div>
    );

  const pendientes = agenda.datos?.resumen.proximos ?? 0;
  return (
    <VentaPasteleria
      productos={productos.datos ?? []}
      categorias={categorias.datos ?? []}
      sucursalId={sedeDeLaCaja}
      carrito={carrito}
      conPedidos={conPedidos}
      puedeTomarPedidos={permisos.tomar}
      puedeCobrarExtra={cobraExtra(sesion)}
      puedeCrearExtra={creaExtra(sesion)}
      // Sin saber todavía (o si no se pudieron leer) no se ofrece crearlo:
      // crearlo volvería a prender un extra que la dueña apagó.
      extraApagado={permisos.ver && ajustes.datos?.extraPersonalizado !== true}
      diasAnticipacion={ajustes.datos?.diasAnticipacion ?? null}
      onRecargar={productos.recargar}
      onContinuar={() => {
        setError("");
        setAvisoCarrito("");
        // Todo el carrito va como pedido si lleva algo «sólo por pedido».
        if (conPedidos && requierePedido(enCurso.leer().carrito)) {
          if (!permisos.tomar) return;
          ajustes.recargar();
          if (hayLugar()) setPantalla("datos");
          return;
        }
        if (hayLugar()) setPantalla("cobro");
      }}
      avisos={
        <>
          {!conectado && <ErrorMsg>{SIN_INTERNET}</ErrorMsg>}
          {avisoCarrito && <Aviso>{avisoCarrito}</Aviso>}
          <ErrorMsg>{error}</ErrorMsg>
        </>
      }
      cabecera={
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-borde bg-white px-4 py-3">
            <div className="min-w-0">
              <h1 className="flex items-center gap-2 text-[15px] font-bold text-texto">
                Punto de venta
                {variasSedes ? (
                  <SelectorSedeCaja valor={abierta.almacenId} onElegir={pedirSede} />
                ) : (
                  abierta.almacen && (
                    <span className="truncate rounded-lg bg-primary-50 px-2 py-0.5 text-[12px] font-semibold text-primary-700">
                      {abierta.almacen}
                    </span>
                  )
                )}
              </h1>
              <p className="flex items-center gap-1.5 truncate text-xs text-texto-3">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                Caja abierta {abiertaDesde(abierta.fechaApertura)} · {fmtMoney(abierta.montoApertura)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {permisos.ver && (
                <BotonCabecera
                  icono="calendar"
                  etiqueta={pendientes > 0 ? `Pedidos (${pendientes})` : "Pedidos"}
                  onClick={() => navigate("/pedidos-encargo")}
                />
              )}
              <BotonCabecera icono="fileText" etiqueta="Ventas" onClick={() => setPantalla("historial")} />
              <BotonCabecera icono="lock" etiqueta="Cerrar caja" onClick={() => setPantalla("cierre")} />
            </div>
          </div>
          {sedePendiente && (
            <div className="flex flex-wrap items-center gap-2 border-b border-borde bg-warning-bg px-4 py-2.5 text-[13px] text-warning-text">
              <span className="flex-1">
                Al pasar a otra sucursal se vacía el carrito: cada una tiene su caja, su stock y sus precios.
              </span>
              <Boton variante="ghost" onClick={cancelarSede}>
                Cancelar
              </Boton>
              <Boton variante="danger" onClick={confirmarSede}>
                Vaciar y cambiar
              </Boton>
            </div>
          )}
        </>
      }
    />
  );
}

/** Cambiar de sede con caja: con algo en el carrito, primero se confirma. */
function useCambioDeSede(hayCarrito: boolean, actual: number | null, ir: (id: number) => void) {
  const [sede, setSede] = useState<number | null>(null);
  return {
    sede,
    pedir: (id: number) => {
      if (id === actual) return;
      if (hayCarrito) setSede(id);
      else ir(id);
    },
    confirmar: () => {
      if (sede != null) ir(sede);
      setSede(null);
    },
    cancelar: () => setSede(null),
  };
}

function BotonCabecera({ icono, etiqueta, onClick }: { icono: NombreIcono; etiqueta: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg border border-borde px-2.5 py-1.5 text-xs font-semibold text-texto-2 transition-colors hover:border-primary hover:bg-primary-50 hover:text-primary-700"
    >
      <Icon name={icono} size={16} />
      <span className="whitespace-nowrap">{etiqueta}</span>
    </button>
  );
}
