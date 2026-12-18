import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { aCentavos, parsearMonto } from "../../lib/dinero";
import { contiene } from "../../lib/texto";
import { Icon } from "../../components/Icon";
import { Buscador, Chips, EncabezadoPagina, FilaFiltros } from "../../components/filtros";
import {
  Badge,
  Boton,
  Campo,
  Cargando,
  Confirmar,
  ErrorMsg,
  Input,
  Modal,
  Select,
  Vacio,
} from "../../components/ui";
import { api } from "../../lib/api";
import { esDia } from "../../lib/diaADia/diaADia";
import { fmtCantidad, fmtCosto, fmtFecha, fmtFechaHora, fmtMoney, isoDia, sinCortarPlata } from "../../lib/format";
import { round2 } from "../../lib/recetas/calculo";
import { rangoParaApi } from "../../lib/rangoApi";
import { usePalabras } from "../../lib/academia/usePalabras";
import { useApi } from "../../lib/useApi";
import { useAtrasConCambios } from "../../lib/useAtrasConCambios";
import { useAvisoAlCerrar } from "../../lib/useAvisoAlCerrar";
import { useSucursales } from "../../lib/useSucursales";
import { ofreceAprobarMovimiento } from "../../lib/permisos";
import { recetasActivas } from "../../lib/recetas/donde";
import { articulosDelMovimiento } from "../../lib/recetas/produccion";
import {
  FORMA_BASE,
  compraGuardada,
  compraInicial,
  compraSinCambios,
  costoQueQueda,
  cuentaDeCompraEnEdicion,
  renglonDeCompra,
  textoDelBulto,
  type CompraEnEdicion,
  type FichaDeCompra,
  type RenglonDeCompra,
} from "../../lib/compra";
import { insumosSinStock } from "../../lib/rubro";
import { useAuth } from "../../store/AuthContext";
import CamposCompra, { type RindeDeLinea } from "./CamposCompra";
import ElegirArticulo from "./ElegirArticulo";
import { almacenesElegibles, almacenInicial } from "./almacenInicial";
import type {
  Almacen,
  ArticuloMovimiento,
  // El componente local se llama igual que el tipo: alias para no chocar.
  DetalleMovimiento as LineaMovimiento,
  DetalleMovimientoInput,
  EstadoDocumento,
  Movimiento,
  MovimientoInput,
  TipoMovimiento,
} from "../../types";

type FiltroTipo = "todos" | TipoMovimiento;
type FiltroEstado = "todos" | EstadoDocumento;
type FiltroOrigen = "todos" | "PRODUCTO" | "INSUMO";

const OPC_TIPO = [
  ["todos", "Todos los tipos"],
  ["ENTRADA", "Entradas"],
  ["SALIDA", "Salidas"],
  ["AJUSTE", "Ajustes"],
  ["TRANSFERENCIA", "Transferencias"],
] as const satisfies readonly (readonly [FiltroTipo, string])[];

const OPC_ESTADO = [
  ["todos", "Todos los estados"],
  ["PENDIENTE", "Pendientes"],
  ["APROBADO", "Aprobados"],
  ["ANULADO", "Anulados"],
] as const satisfies readonly (readonly [FiltroEstado, string])[];

const OPC_ORIGEN = [
  ["todos", "Todo el origen"],
  ["PRODUCTO", "Productos"],
  ["INSUMO", "Insumos"],
] as const satisfies readonly (readonly [FiltroOrigen, string])[];

const TONO_ESTADO: Record<EstadoDocumento, "verde" | "amarillo" | "rojo"> = {
  APROBADO: "verde",
  PENDIENTE: "amarillo",
  ANULADO: "rojo",
};

const ETIQUETA_TIPO: Record<TipoMovimiento, string> = {
  ENTRADA: "Entrada",
  SALIDA: "Salida",
  AJUSTE: "Ajuste",
  TRANSFERENCIA: "Transferencia",
};

/**
 * Lo que se puede cargar desde "Nuevo": entrada y salida, igual que la app.
 *
 * El AJUSTE no se ofrece: fija el stock en lo que se escribe (no suma ni
 * resta), confundía con la salida y, una vez aprobado, no se puede anular. La
 * TRANSFERENCIA tampoco: este formulario no tiene dónde elegir el destino, así
 * que el servidor la rechazaba siempre. Un error se corrige anulando el
 * movimiento y cargándolo bien. Los ajustes que ya existen se siguen viendo.
 */
const TIPOS_DEL_FORMULARIO: TipoMovimiento[] = ["ENTRADA", "SALIDA"];

/** Lo más que manda `GET /movimientos` sin rango: los últimos 200 (`movimiento.service.ts`). */
const TOPE_SIN_FECHA = 200;

/**
 * `?nuevo=entrada` abre el formulario de una ENTRADA al llegar. Es a donde
 * lleva "Registrar compra" de Insumos en el restaurante (28-oct): la compra se
 * sigue cargando acá, como siempre, sin tener que buscar el botón. Se saca de
 * la URL al abrirse: si no, una recarga o un "atrás" después de guardar
 * volvían a abrir el formulario vacío. Sin el parámetro, la pantalla arranca
 * como siempre.
 */
export const PARAM_NUEVO = "nuevo";
export const RUTA_REGISTRAR_COMPRA = `/inventario/movimientos?${PARAM_NUEVO}=entrada`;

/**
 * Con `&fecha=AAAA-MM-DD` (2-dic, desde «Día a día»): la entrada arranca en ese
 * día, el que se estaba mirando, y la lista de atrás también, para ver la
 * compra recién cargada. Se va de la URL junto con `nuevo`.
 */
export const PARAM_FECHA = "fecha";

/**
 * Sólo la entrada suma: salida y ajuste se leen como movimiento negativo.
 *
 * Una TRANSFERENCIA no suma ni resta al negocio —la mercadería cambia de
 * almacén, no de dueño— así que se trata como no-entrada: lo que se muestra es
 * el movimiento, no una variación del inventario total.
 */
function esEntrada(tipo: TipoMovimiento): boolean {
  return tipo === "ENTRADA";
}

export default function Movimientos() {
  const { incluye } = useAuth();
  // «Sede» en el instituto, «sucursal» en los demás rubros (Lista 2 #9).
  const pal = usePalabras();
  // Inventario SÍ incluye depósitos: la mercadería entra ahí antes de
  // repartirse a los locales, así que sus entradas son las que más importan.
  const suc = useSucursales({ incluirDepositos: true });
  /**
   * Arranca en HOY, como la app: en un local con movimientos diarios, abrir la
   * pantalla y ver el histórico entero no sirve — lo que se busca es lo de esta
   * jornada. Vacío = ver todo.
   */
  const [fecha, setFecha] = useState(isoDia(new Date()));
  /**
   * Un día se PIDE con su rango (de la medianoche del negocio a la siguiente,
   * con el offset: `rangoParaApi`), no se recorta en el navegador. Sin rango
   * el backend manda los últimos 200, y un día anterior a esos 200 decía "no
   * hay movimientos" aunque los hubiera: una compra vieja no se podía abrir
   * ni anular desde ningún lado (BUG-insumos-movimientos-2). "Ver todo" sigue
   * pidiendo los últimos 200, como siempre.
   */
  const movimientos = useApi(
    () => api.getMovimientos(suc.sucursalId, fecha ? rangoParaApi({ desde: fecha, hasta: fecha }) : undefined),
    [suc.sucursalId, fecha],
  );
  // El listado BÁSICO (`/almacenes/mias`): el formulario sólo necesita id, nombre y
  // si está activo, y `GET /almacenes` pide `almacenes.administrar` (el
  // encargado que sólo mueve mercadería recibía un 403 y no podía elegir dónde).
  const almacenes = useApi(() => api.getSucursales(), []);

  const [q, setQ] = useState("");
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipo>("todos");
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>("todos");
  const [filtroOrigen, setFiltroOrigen] = useState<FiltroOrigen>("todos");
  const [detalleId, setDetalleId] = useState<number | null>(null);
  /**
   * Con qué aviso se abre el detalle que abre el formulario al guardar: "se
   * creó pero no se pudo aprobar, y por qué" (ver `FormMovimientoCuerpo`).
   */
  const [avisoDetalle, setAvisoDetalle] = useState("");
  const [creando, setCreando] = useState(false);
  const [errorAccion, setErrorAccion] = useState("");

  const [params, setParams] = useSearchParams();
  const pideEntrada = params.get(PARAM_NUEVO) === "entrada";
  /** El día con el que llegó «Registrar una compra» (ver `PARAM_FECHA`); null, hoy. */
  const [fechaDelAlta, setFechaDelAlta] = useState<string | null>(null);
  // Recién con los almacenes cargados: el formulario elige el primero al
  // montarse, y abierto antes quedaba en "Elegí uno" con el buscador trabado
  // hasta que alguien eligiera el almacén a mano.
  useEffect(() => {
    if (!pideEntrada || almacenes.cargando) return;
    const pedida = params.get(PARAM_FECHA);
    if (esDia(pedida)) {
      setFechaDelAlta(pedida);
      setFecha(pedida);
    }
    setCreando(true);
    const resto = new URLSearchParams(params);
    resto.delete(PARAM_NUEVO);
    resto.delete(PARAM_FECHA);
    setParams(resto, { replace: true });
  }, [pideEntrada, almacenes.cargando, params, setParams]);

  const lista = movimientos.datos ?? [];

  const filtrados = useMemo(() => {
    const texto = q.trim().toLowerCase();
    return lista.filter((m) => {
      if (
        texto &&
        !contiene(m.comprobante, texto) &&
        !contiene(m.descripcion, texto)
      )
        return false;
      // El día ya viene pedido con su rango; esto queda para un backend que
      // todavía no lo entiende y manda los últimos 200: ahí se recorta acá,
      // como siempre.
      if (fecha && isoDia(new Date(m.fecha)) !== fecha) return false;
      if (filtroTipo !== "todos" && m.tipo !== filtroTipo) return false;
      if (filtroEstado !== "todos" && m.estado !== filtroEstado) return false;
      if (filtroOrigen !== "todos" && m.origen !== filtroOrigen) return false;
      return true;
    });
  }, [lista, q, fecha, filtroTipo, filtroEstado, filtroOrigen]);

  const pendientes = lista.filter((m) => m.estado === "PENDIENTE").length;
  // La cabecera cuenta lo que se ve en la lista (con la fecha y los filtros
  // puestos). Si contara todo, decir "1 registrado" con "Hoy no hay
  // movimientos" debajo se contradice en la misma pantalla.
  const pendientesVisibles = filtrados.filter((m) => m.estado === "PENDIENTE").length;

  // Lo único que esconde todo es que ese día no se movió nada: decir "probá
  // con otro texto" cuando nadie escribió nada no explica por qué la lista
  // está vacía con movimientos en la cabecera.
  const soloFaltaElDia =
    !!fecha &&
    !q.trim() &&
    filtroTipo === "todos" &&
    filtroEstado === "todos" &&
    filtroOrigen === "todos";
  // "Hoy" sólo si es hoy: con una fecha elegida decía "Hoy no hay
  // movimientos" de un día de septiembre.
  const tituloDiaVacio =
    fecha === isoDia(new Date()) ? "Hoy no hay movimientos" : `No hay movimientos el ${fmtFecha(fecha)}`;
  // "Ver todo" trae como mucho los últimos 200 (el tope del backend sin
  // rango): con 200 a la vista no es "en total", y lo más viejo se busca por
  // su fecha, que sí trae el día entero.
  const recortadaSinFecha = !fecha && lista.length >= TOPE_SIN_FECHA;
  const cuantos = `${filtrados.length} ${filtrados.length === 1 ? "movimiento" : "movimientos"}`;
  const textoCuantos = fecha
    ? cuantos
    : recortadaSinFecha
      ? filtrados.length === lista.length
        ? `Los últimos ${lista.length} movimientos · para uno más viejo, elegí su fecha`
        : `${cuantos} entre los últimos ${lista.length} · para uno más viejo, elegí su fecha`
      : `${cuantos} en total`;

  // Sin el circuito de aprobación los movimientos se aprueban al crearse, así
  // que filtrar por "pendientes" no devolvería nada. Se deja el chip si en lo
  // que se trajo hay pendientes viejos (en «Ver todo», los últimos 200; en un
  // día, sólo los de ese día) o si está elegido: al pasar de «Ver todo» a un
  // día el filtro quedaba puesto sin chip a la vista, con «Sin resultados» y
  // nada para soltarlo.
  const opcionesEstado = useMemo(
    () =>
      incluye("aprobacion_inventario") || pendientes > 0 || filtroEstado === "PENDIENTE"
        ? OPC_ESTADO
        : OPC_ESTADO.filter(([k]) => k !== "PENDIENTE"),
    [incluye, pendientes, filtroEstado],
  );

  // Ajustes y transferencias ya no se cargan: su chip aparece sólo si hay
  // alguno viejo para encontrar (o si está elegido, para poder soltarlo).
  const opcionesTipo = useMemo(
    () =>
      OPC_TIPO.filter(
        ([k]) =>
          k === "todos" ||
          TIPOS_DEL_FORMULARIO.includes(k) ||
          k === filtroTipo ||
          (movimientos.datos ?? []).some((m) => m.tipo === k),
      ),
    [movimientos.datos, filtroTipo],
  );

  // Singular también con pendientes: «1 registrado · 1 sin aprobar», no «1 registrados».
  const textoRegistrados = `${filtrados.length} ${filtrados.length === 1 ? "registrado" : "registrados"}`;

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-5">
      <EncabezadoPagina
        titulo="Movimientos"
        subtitulo={
          // Antes de la primera respuesta no hay "0 registrados": no se sabe.
          !movimientos.datos && movimientos.cargando
            ? "Cargando…"
            : pendientesVisibles
              ? `${textoRegistrados} · ${pendientesVisibles} sin aprobar`
              : textoRegistrados
        }
        accion={
          <Boton icono="plus" onClick={() => setCreando(true)}>
            Nuevo
          </Boton>
        }
      />

      <div className="space-y-3">
        <div className="flex gap-2">
          <Buscador
            valor={q}
            onChange={setQ}
            placeholder="Buscar por comprobante o descripción"
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            className="rounded-xl border border-borde bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary-100"
          />
          <button
            onClick={() => setFecha(fecha ? "" : isoDia(new Date()))}
            className="shrink-0 whitespace-nowrap rounded-xl border border-borde bg-white px-3 py-2 text-[13px] font-semibold text-texto-2 hover:bg-muted"
          >
            {fecha ? "Ver todo" : "Sólo hoy"}
          </button>
          <span className="text-xs text-texto-3">{textoCuantos}</span>
        </div>
        <FilaFiltros>
          {suc.elegir && (
            <Chips titulo={pal.Sede} valor={suc.valorChip} opciones={suc.opciones} onChange={suc.alElegir} />
          )}
          <Chips titulo="Tipo" valor={filtroTipo} opciones={opcionesTipo} onChange={setFiltroTipo} />
          <Chips titulo="Estado" valor={filtroEstado} opciones={opcionesEstado} onChange={setFiltroEstado} />
          <Chips titulo="Origen" valor={filtroOrigen} opciones={OPC_ORIGEN} onChange={setFiltroOrigen} />
        </FilaFiltros>
      </div>

      <ErrorMsg>{errorAccion || movimientos.error}</ErrorMsg>

      {movimientos.cargando ? (
        <Cargando />
      ) : filtrados.length === 0 ? (
        <div className="card">
          {/* Con el día pedido por su rango, una lista vacía con fecha es ese
              día vacío y no "todavía no hay movimientos": eso se sabe recién
              en "Ver todo". */}
          <Vacio
            icono="swap"
            titulo={
              !lista.length && !fecha
                ? "Todavía no hay movimientos"
                : soloFaltaElDia
                  ? tituloDiaVacio
                  : "Sin resultados"
            }
            texto={
              !lista.length && !fecha
                ? "Registrá la primera entrada o salida de stock."
                : soloFaltaElDia
                  ? "Los de otros días están en «Ver todo»."
                  : "Probá con otro texto o quitá los filtros."
            }
            accion={
              !lista.length && !fecha ? (
                <Boton icono="plus" onClick={() => setCreando(true)}>
                  Nuevo movimiento
                </Boton>
              ) : (
                soloFaltaElDia && (
                  <Boton variante="soft" onClick={() => setFecha("")}>
                    Ver todo
                  </Boton>
                )
              )
            }
          />
        </div>
      ) : (
        <ul className="space-y-2.5">
          {filtrados.map((m) => (
            <TarjetaMovimiento key={m.id} mov={m} onClick={() => setDetalleId(m.id)} />
          ))}
        </ul>
      )}

      {detalleId !== null && (
        <DetalleMovimiento
          // Uno por movimiento: el aviso arranca su estado. Si el detalle
          // cambia de movimiento sin cerrarse (el formulario guardó con otro
          // abierto debajo: el modal no atrapa el foco y «Nuevo» se alcanza
          // con el teclado), sin la clave quedaba el estado del anterior y no
          // el aviso del nuevo.
          key={detalleId}
          id={detalleId}
          aviso={avisoDetalle}
          onClose={() => {
            setDetalleId(null);
            setAvisoDetalle("");
          }}
          // Un renglón agregado, corregido o quitado refresca la lista de atrás
          // SIN cerrar el detalle: se seguía cargando y había que volver a
          // abrirlo para agregar el siguiente.
          onCambio={() => movimientos.recargar()}
          onCerrarYRecargar={() => {
            setDetalleId(null);
            setAvisoDetalle("");
            movimientos.recargar();
          }}
          onError={setErrorAccion}
        />
      )}

      <FormMovimiento
        abierto={creando}
        almacenes={almacenes.datos ?? []}
        fechaInicial={fechaDelAlta}
        onClose={(quizasCreado) => {
          setCreando(false);
          // La próxima con «Nuevo» arranca en hoy, como siempre.
          setFechaDelAlta(null);
          // Un alta quedó sin respuesta y el formulario mandó a fijarse acá si
          // ya está: con la lista de antes no aparecía aunque se hubiera
          // creado, y lo natural era cargarlo de nuevo.
          if (quizasCreado) movimientos.recargar();
        }}
        onGuardado={(r) => {
          setCreando(false);
          setFechaDelAlta(null);
          movimientos.recargar();
          // Quedó pendiente (con el doble control, o porque aprobar falló): se
          // abre ESE movimiento para aprobarlo o corregirlo. El formulario ya
          // no vuelve a crear nada.
          if (r) {
            setAvisoDetalle(r.aviso ?? "");
            setDetalleId(r.id);
          }
        }}
      />
    </div>
  );
}

function TarjetaMovimiento({ mov: m, onClick }: { mov: Movimiento; onClick: () => void }) {
  const entrada = esEntrada(m.tipo);

  return (
    <li>
      <button
        onClick={onClick}
        className="card flex w-full items-center gap-3 p-4 text-left transition-shadow hover:shadow-md"
      >
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            entrada ? "bg-primary-50 text-primary-700" : "bg-danger-bg text-danger-text"
          }`}
        >
          <Icon name={entrada ? "trendingUp" : "trendingDown"} size={19} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-bold text-texto">
              {m.comprobante || `#${m.id}`}
            </span>
            <Badge tono={TONO_ESTADO[m.estado]}>{m.estado}</Badge>
            {m.origen && <Badge tono="marca">{m.origen}</Badge>}
          </div>
          {m.descripcion && (
            <p className="mt-0.5 line-clamp-1 text-[13px] text-texto-3">{m.descripcion}</p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-texto-3">
            <span className="flex items-center gap-1">
              <Icon name="calendar" size={12} /> {fmtFecha(m.fecha)}
            </span>
            <span className="flex items-center gap-1">
              <Icon name="warehouse" size={12} />{" "}
              {/* Una transferencia va de un local a otro: se lee de dónde a dónde. */}
              {m.tipo === "TRANSFERENCIA" && m.almacenDestino
                ? `${m.almacen?.nombre ?? "—"} → ${m.almacenDestino.nombre}`
                : (m.almacen?.nombre ?? "—")}
            </span>
            <span>
              {m.items} {m.items === 1 ? "artículo" : "artículos"}
            </span>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <p className="text-sm font-bold text-texto">{fmtMoney(m.monto)}</p>
          <p
            className={`text-xs font-semibold ${
              entrada ? "text-primary-700" : "text-danger-text"
            }`}
          >
            {ETIQUETA_TIPO[m.tipo]}
          </p>
        </div>
      </button>
    </li>
  );
}

function DetalleMovimiento({
  id,
  aviso,
  onClose,
  onCambio,
  onCerrarYRecargar,
  onError,
}: {
  id: number;
  /** Lo primero que dice al abrirse: por qué el recién guardado quedó pendiente. */
  aviso?: string;
  onClose: () => void;
  /** Cambió un renglón: refresca la lista de atrás sin cerrar el detalle. */
  onCambio: () => void;
  /** Se aprobó, anuló o eliminó: el detalle ya no tiene más que hacer. */
  onCerrarYRecargar: () => void;
  onError: (mensaje: string) => void;
}) {
  const { usuario, negocio } = useAuth();
  const mov = useApi(() => api.getMovimiento(id), [id]);
  const [confirmando, setConfirmando] = useState<"aprobar" | "anular" | "eliminar" | null>(
    null,
  );
  const [procesando, setProcesando] = useState(false);
  /**
   * Aprobar, anular o eliminar en curso. `procesando` apaga el botón recién
   * en el render siguiente: un doble clic aprobaba dos veces y, mientras el
   * servidor no lo frene, el stock se movía dos veces.
   */
  const enVuelo = useRef(false);
  const [error, setError] = useState(aviso ?? "");
  /** Línea que se está editando, o "nueva" para agregar una. */
  const [editandoLinea, setEditandoLinea] = useState<LineaMovimiento | "nueva" | null>(
    null,
  );
  const [aBorrarLinea, setABorrarLinea] = useState<LineaMovimiento | null>(null);

  const m = mov.datos;
  const detalles = m?.detalles ?? [];
  /**
   * Sólo se editan las líneas de un movimiento PENDIENTE: uno aprobado ya movió
   * el stock, y cambiarle una cantidad dejaría el inventario diciendo una cosa
   * y el documento otra.
   */
  const editable = m?.estado === "PENDIENTE";
  // El extra CONFIRMADO en el plan, sin la falla abierta de `incluye`: con la
  // lista vacía el backend tampoco lo ve, así que «Aprobar» se ofrece y decide
  // él (ver `ofreceAprobarMovimiento`).
  const dobleControl = (negocio?.features ?? []).includes("aprobacion_inventario");
  // Aprobar, y anular lo aprobado, con la misma regla que el servidor: con el
  // doble control, a quien sólo mueve inventario el botón le terminaba en un
  // 403; una transferencia, a quien no tiene su permiso propio.
  const ofreceAprobar = ofreceAprobarMovimiento(usuario, m?.tipo, dobleControl);

  /** Artículos del almacén con su stock, para el tope de las salidas. */
  const articulosAlmacen = useApi(
    () => (m ? api.getArticulosMovimiento(m.almacen?.id) : Promise.resolve([])),
    [m?.almacen?.id],
  );

  async function borrarLinea() {
    if (!aBorrarLinea) return;
    setError("");
    try {
      await api.eliminarDetalleMovimiento(aBorrarLinea.id);
      setABorrarLinea(null);
      mov.recargar();
      onCambio();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar la línea");
      setABorrarLinea(null);
    }
  }
  const total = detalles.reduce(
    (acc, d) => acc + plataDeLinea(d),
    0,
  );

  async function ejecutar() {
    if (!m || !confirmando || enVuelo.current) return;
    enVuelo.current = true;
    setError("");
    setProcesando(true);
    try {
      if (confirmando === "aprobar") await api.aprobarMovimiento(m.id);
      else if (confirmando === "anular") await api.anularMovimiento(m.id);
      else await api.eliminarMovimiento(m.id);
      setConfirmando(null);
      onError("");
      onCerrarYRecargar();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo completar la acción");
      setConfirmando(null);
    } finally {
      enVuelo.current = false;
      setProcesando(false);
    }
  }

  return (
    <>
      <Modal
        abierto
        titulo="Detalle del movimiento"
        subtitulo={m ? (m.comprobante || `#${m.id}`) : "Cargando…"}
        onClose={onClose}
        ancho="max-w-2xl"
        acciones={
          m?.estado === "PENDIENTE" ? (
            <>
              <Boton
                variante="danger"
                icono="trash"
                disabled={procesando}
                onClick={() => setConfirmando("eliminar")}
              >
                Eliminar
              </Boton>
              {ofreceAprobar && (
                <Boton icono="check" disabled={procesando} onClick={() => setConfirmando("aprobar")}>
                  Aprobar
                </Boton>
              )}
            </>
          ) : m?.estado === "APROBADO" && ofreceAprobar ? (
            // Anular lo aprobado revierte el stock: el servidor le pide lo
            // mismo que aprobar, y a quien no puede le daba un 403.
            <Boton
              variante="danger"
              icono="x"
              disabled={procesando}
              onClick={() => setConfirmando("anular")}
            >
              Anular
            </Boton>
          ) : undefined
        }
      >
        {mov.cargando ? (
          <Cargando />
        ) : !m ? (
          // El aviso también acá: el movimiento existe aunque no se haya
          // podido abrir, y sin él "No se pudo cargar" invitaba a cargarlo de
          // nuevo, que es el duplicado que el aviso viene a evitar. Y con
          // «Reintentar»: sin él, cuando volvía la señal sólo quedaba cerrar
          // y buscarlo en una lista que también había fallado.
          <div className="space-y-3">
            <ErrorMsg>{error}</ErrorMsg>
            <ErrorMsg onReintentar={mov.recargar}>
              {mov.error || "No se pudo cargar el movimiento"}
            </ErrorMsg>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl bg-primary-50 p-4">
              <span
                className={`flex h-14 w-14 items-center justify-center rounded-2xl ${
                  esEntrada(m.tipo)
                    ? "bg-primary-100 text-primary-700"
                    : "bg-danger-bg text-danger-text"
                }`}
              >
                <Icon name={esEntrada(m.tipo) ? "trendingUp" : "trendingDown"} size={26} />
              </span>
              <div className="min-w-0">
                <h3 className="truncate text-base font-bold text-texto">
                  {ETIQUETA_TIPO[m.tipo]} · {m.comprobante || `#${m.id}`}
                </h3>
                <p className="text-[13px] text-texto-3">
                  {m.descripcion || "Sin descripción"}
                </p>
                <Badge tono={TONO_ESTADO[m.estado]} className="mt-1.5">
                  {m.estado}
                </Badge>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-3">
              {m.tipo === "TRANSFERENCIA" && m.almacenDestino ? (
                <>
                  <Dato label="Sale de" valor={m.almacen?.nombre ?? "—"} />
                  <Dato label="Llega a" valor={m.almacenDestino.nombre} />
                </>
              ) : (
                <Dato label="Almacén" valor={m.almacen?.nombre ?? "—"} />
              )}
              <Dato label="Origen" valor={m.origen ?? "—"} />
              <Dato label="Fecha" valor={fmtFecha(m.fecha)} sinCortar />
              <Dato
                label="Aprobado"
                valor={m.fechaAprobacion ? fmtFechaHora(m.fechaAprobacion) : "—"}
                sinCortar
              />
            </dl>

            <div>
              <h4 className="mb-2 text-[13px] font-bold text-texto">
                Artículos del movimiento
              </h4>
              {detalles.length === 0 ? (
                <p className="text-[13px] text-texto-3">Este movimiento no tiene líneas.</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-borde">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-borde-soft bg-muted text-left">
                        <th className="px-3.5 py-2 font-semibold text-texto-3">Artículo</th>
                        <th className="px-3.5 py-2 text-right font-semibold text-texto-3">
                          Cantidad
                        </th>
                        <th className="px-3.5 py-2 text-right font-semibold text-texto-3">
                          Costo
                        </th>
                        <th className="px-3.5 py-2 text-right font-semibold text-texto-3">
                          Subtotal
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-borde-soft">
                      {detalles.map((d) => (
                        <tr key={d.id}>
                          <td className="px-3.5 py-2.5 text-texto">
                            {d.producto}
                            {d.descripcion && (
                              <span className="block text-xs text-texto-4">
                                {d.descripcion}
                              </span>
                            )}
                            {/* La compra por bulto (recetas del plato): como dice el papel. */}
                            {d.presentacion && (
                              <span className="block text-xs text-texto-3">
                                {sinCortarPlata(
                                  textoDelBulto(d.cantidadPresentacion, d.presentacion) +
                                    (d.totalPagado != null ? ` · ${fmtMoney(d.totalPagado)}` : ""),
                                )}
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right text-texto">
                            {/* Sin ",00" (Kevin, 25-oct) y con los 3 decimales
                                del insumo: 0,125 kg salía "0,13". */}
                            {fmtCantidad(d.cantidad)}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-right text-texto">
                            {fmtCosto(d.costo)}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-bold text-texto">
                            {fmtMoney(plataDeLinea(d))}
                          </td>
                          {/* Editar y borrar sólo mientras está pendiente:
                              después el stock ya se movió. */}
                          {editable && (
                            <td className="px-2 py-2.5">
                              <div className="flex justify-end gap-1">
                                {/* También la cargada con bulto o total pagado: la
                                    ventana tiene los mismos campos que el alta
                                    (30-nov). */}
                                <button
                                  onClick={() => setEditandoLinea(d)}
                                  aria-label={`Editar ${d.producto}`}
                                  className="rounded-lg p-1.5 text-texto-3 hover:bg-muted hover:text-texto"
                                >
                                  <Icon name="edit" size={15} />
                                </button>
                                <button
                                  onClick={() => setABorrarLinea(d)}
                                  aria-label={`Quitar ${d.producto}`}
                                  className="rounded-lg p-1.5 text-texto-3 hover:bg-danger-bg hover:text-danger-text"
                                >
                                  <Icon name="trash" size={15} />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-borde bg-muted">
                        <td colSpan={3} className="px-3.5 py-2.5 font-semibold text-texto-2">
                          Total
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 text-right text-sm font-bold text-texto">
                          {fmtMoney(total)}
                        </td>
                        {editable && <td />}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {editable && (
                <button
                  onClick={() => setEditandoLinea("nueva")}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-borde py-2.5 text-[13px] font-semibold text-texto-2 hover:bg-muted"
                >
                  <Icon name="plus" size={16} />
                  Agregar artículo
                </button>
              )}
            </div>

            {m.estado === "PENDIENTE" && (
              <div className="flex items-start gap-2 rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] text-warning-text">
                <Icon name="alert" size={17} />
                <span>
                  Todavía no tocó el inventario: recién al aprobarlo se mueve el stock de
                  verdad.
                  {!ofreceAprobar &&
                    (m.tipo === "TRANSFERENCIA"
                      ? " La aprueba quien tiene el permiso «Aprobar transferencias» (de fábrica, el Administrador y el Encargado)."
                      : " Lo aprueba quien tiene el permiso «Aprobar movimientos» (de fábrica, el Administrador y el Encargado).")}
                </span>
              </div>
            )}
            {m.estado === "ANULADO" && (
              <div className="flex items-start gap-2 rounded-xl bg-danger-bg px-3.5 py-2.5 text-[13px] text-danger-text">
                <Icon name="info" size={17} />
                <span>Movimiento anulado: su efecto sobre el stock ya se revirtió.</span>
              </div>
            )}

            <ErrorMsg>{error}</ErrorMsg>
          </div>
        )}
      </Modal>

      <Confirmar
        abierto={confirmando === "aprobar"}
        titulo="Aprobar movimiento"
        texto="Aprobar es lo que realmente mueve el stock del almacén. Después sólo se puede revertir anulándolo."
        etiquetaOk="Aprobar"
        procesando={procesando}
        onCancel={() => setConfirmando(null)}
        onOk={ejecutar}
      />

      <Confirmar
        abierto={confirmando === "anular"}
        titulo="Anular movimiento"
        texto="Anular revierte el stock que este movimiento había aplicado. La operación queda registrada como anulada."
        etiquetaOk="Anular"
        peligroso
        procesando={procesando}
        onCancel={() => setConfirmando(null)}
        onOk={ejecutar}
      />

      <Confirmar
        abierto={confirmando === "eliminar"}
        titulo="Eliminar movimiento"
        texto="Se borra el movimiento pendiente con todas sus líneas. Como nunca se aprobó, el stock no cambia."
        etiquetaOk="Eliminar"
        peligroso
        procesando={procesando}
        onCancel={() => setConfirmando(null)}
        onOk={ejecutar}
      />

      {editandoLinea && m && (
        <FormLineaMovimiento
          movimiento={m}
          linea={editandoLinea === "nueva" ? null : editandoLinea}
          articulos={articulosAlmacen.datos ?? []}
          otrasLineas={detalles.filter(
            (d) => editandoLinea === "nueva" || d.id !== editandoLinea.id,
          )}
          onClose={() => setEditandoLinea(null)}
          onGuardado={() => {
            setEditandoLinea(null);
            mov.recargar();
            onCambio();
          }}
        />
      )}

      <Confirmar
        abierto={!!aBorrarLinea}
        titulo="Quitar artículo"
        texto={`¿Sacar "${aBorrarLinea?.producto}" de este movimiento?`}
        etiquetaOk="Quitar"
        peligroso
        onCancel={() => setABorrarLinea(null)}
        onOk={borrarLinea}
      />
    </>
  );
}

/**
 * Cómo dice la ficha que se compra: sólo un insumo, con las recetas del plato
 * prendidas (son las que traen `compraUnidad`).
 */
function fichaDeCompra(a: ArticuloMovimiento | undefined, recetas: boolean): FichaDeCompra | undefined {
  return recetas && a?.esInsumo && a.compraUnidad && Number(a.compraContenido) > 0
    ? { nombre: a.compraUnidad, contenido: Number(a.compraContenido) }
    : undefined;
}

function rindeDe(a: ArticuloMovimiento): RindeDeLinea {
  return {
    cantidad: a.rindeCantidad ?? null,
    porciones: a.rindePorciones ?? null,
    nombre: a.porcionNombre ?? null,
    // Un pollo entero: lo que entra se dice justo («8 presas», sin «unas»).
    partes: a.partes ?? null,
  };
}

/**
 * Alta y edición de una línea de un movimiento ya guardado.
 *
 * En una ENTRADA los campos son los mismos de «Nuevo movimiento»
 * (`CamposCompra`): en qué viene, cuánto trae y cuánto se pagó. Con «Cantidad»
 * y «Costo unitario» a secas, un quintal de arroz se cargaba como 1 kilo a Bs
 * 276 (30-nov).
 *
 * En una SALIDA el tope es el stock del artículo en ese almacén menos lo que ya
 * comprometen las otras líneas del mismo movimiento. Se valida acá y con el
 * disponible a la vista: sin esto el error llegaba recién al aprobar, cuando el
 * dueño ya había cargado diez líneas y no sabía cuál era la que sobraba.
 * Es lo que hacen `AgregarArticuloMovimientoFragment` y su par de edición.
 */
function FormLineaMovimiento({
  movimiento: m,
  linea,
  articulos,
  otrasLineas,
  onClose,
  onGuardado,
}: {
  movimiento: Movimiento;
  /** null = alta. */
  linea: LineaMovimiento | null;
  articulos: ArticuloMovimiento[];
  /** Las demás líneas del movimiento: lo que ya tienen comprometido. */
  otrasLineas: LineaMovimiento[];
  onClose: () => void;
  onGuardado: () => void;
}) {
  const { rubro, negocio } = useAuth();
  const esEdicion = !!linea;
  const [productoId, setProductoId] = useState(String(linea?.productoId ?? ""));
  const [descripcion, setDescripcion] = useState(linea?.descripcion ?? "");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  const elegido = articulos.find((a) => String(a.id) === productoId);
  const esSalida = m.tipo === "SALIDA";
  const esCompra = m.tipo === "ENTRADA";
  const recetas = recetasActivas(negocio);
  const ficha = fichaDeCompra(elegido, recetas);
  /**
   * Lo tecleado. Null = todavía como estaba: se deriva de la línea, para que
   * salga bien aunque la lista de artículos llegue con la ventana ya abierta.
   */
  const [tecleado, setTecleado] = useState<CompraEnEdicion | null>(null);
  // Los costos completos que el formulario tiene a la vista (la línea y la ficha
  // del artículo): el servidor compara con ellos, y la cuenta también.
  const derivada: CompraEnEdicion = linea
    ? compraGuardada(linea, esCompra ? ficha : undefined, elegido?.costo)
    : // Antes de elegir el artículo los dos campos van vacíos.
      { ...compraInicial("", 0), costo: "" };
  const compra = tecleado ? (linea ? { ...tecleado, vistos: derivada.vistos } : tecleado) : derivada;
  const { cantidad, costo } = compra;
  /** La compra de la línea como se abrió: se guarda al primer cambio. */
  const abierta = useRef<CompraEnEdicion | null>(null);
  const editar = (cambio: Partial<CompraEnEdicion>) => {
    if (linea && !abierta.current) abierta.current = compra;
    setTecleado({ ...compra, ...cambio });
  };
  // Restaurante: el stock de un insumo es la suma de todas sus compras (vender
  // un plato no lo descuenta), así que no se muestra ni como "en stock" ni
  // como "Disponible" (ver `insumosSinStock`). El tope de la salida se sigue
  // validando: es el mismo que aplica el backend al aprobar.
  // Vendiendo sin control de stock (Configuración › Inventario y stock), el
  // número es lo vendido sin contar ("-30"): no se muestra y no topea la
  // salida. Sin esto la merma de una botella rota no se podía cargar. El
  // backend tampoco la frena en ese modo.
  // Con las recetas del plato prendidas (27-nov) la venta sí descuenta los
  // insumos: el stock vuelve a ser un dato y se muestra, como en los demás rubros.
  const sinControl = !!elegido?.vendeSinStock;
  const ocultaStock = (!!elegido?.esInsumo && insumosSinStock(rubro) && !recetasActivas(negocio)) || sinControl;

  /**
   * Cuánto se puede sacar de este artículo. Descuenta lo que ya comprometen
   * las otras líneas: cargar dos veces el mismo producto sumaba más de lo que
   * hay y el rechazo aparecía recién al aprobar.
   */
  const comprometido = otrasLineas
    .filter((d) => String(d.productoId) === productoId)
    .reduce((acc, d) => acc + d.cantidad, 0);
  // A los 3 decimales con que se guarda el stock (Decimal(12,3)): 2,3 − 0,3
  // daba 1,9999999999999998, la ayuda decía "Disponible: 2" y sacar 2 se
  // rechazaba por pasarse.
  const disponible = elegido ? Math.max(0, Math.round((elegido.stock - comprometido) * 1000) / 1000) : null;

  async function guardar() {
    if (guardando) return;
    setError("");

    if (!productoId) return setError("Elegí un artículo.");
    const cant = parsearMonto(cantidad);
    if (cant === null || cant <= 0) return setError("La cantidad tiene que ser mayor a 0.");
    // Por total, el costo lo da la cuenta: lo que haya quedado en el campo no se mira.
    const porCosto = !esCompra || (compra.precio === "unitario" && compra.forma === FORMA_BASE);
    const cst = costoQueQueda(costo, compra.vistos);
    if (porCosto && cst === null) return setError("El costo tiene que ser un número válido, no negativo.");

    // El artículo puede haber quedado fuera de la lista (deshabilitado o dado
    // de baja): ahí no se bloquea, decide el backend.
    if (esSalida && !sinControl && disponible !== null && cant > disponible) {
      return setError(
        comprometido > 0
          ? `Sólo quedan ${fmtCantidad(disponible)} disponibles (ya hay ${fmtCantidad(comprometido)} en otra línea de este movimiento).`
          : `No hay stock suficiente: quedan ${fmtCantidad(disponible)}.`,
      );
    }

    let valores: RenglonDeCompra = { cantidad: cant, costo: round2(cst ?? 0) };
    if (esCompra) {
      const renglon = renglonDeCompra(compra, elegido?.nombre ?? linea?.producto ?? "el artículo");
      if (typeof renglon === "string") return setError(renglon);
      valores = renglon;
    }

    // Editar sin tocar la compra (lo que se VE igual a cuando se abrió) y sin
    // cambiar de artículo no la manda: ni cantidad, ni costo, ni lo pagado, ni
    // el bulto (ni los `null`).
    const sinCambios =
      !!linea &&
      Number(productoId) === linea.productoId &&
      (tecleado == null || (abierta.current != null && compraSinCambios(abierta.current, compra)));

    setGuardando(true);
    try {
      const input = {
        productoId: Number(productoId),
        ...valores,
        descripcion: descripcion.trim(),
      };
      if (linea && sinCambios) {
        await api.actualizarDetalleMovimiento(linea.id, {
          productoId: Number(productoId),
          descripcion: descripcion.trim(),
        });
      } else if (linea) {
        await api.actualizarDetalleMovimiento(linea.id, {
          ...input,
          // Lo que la línea tenía de la compra y ya no corresponde se borra:
          // sin el `null`, el bulto y el total viejos quedaban pegados.
          ...(linea.presentacion != null && valores.presentacion == null
            ? { presentacion: null, cantidadPresentacion: null }
            : {}),
          ...(linea.totalPagado != null && valores.totalPagado == null ? { totalPagado: null } : {}),
        });
      } else await api.agregarDetalleMovimiento(m.id, input);
      onGuardado();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la línea");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo={esEdicion ? "Editar artículo" : "Agregar artículo"}
      onClose={onClose}
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose}>
            Cancelar
          </Boton>
          <Boton onClick={guardar} disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        {/* Un div y no `Campo`: Campo es un <label>, y adentro va la lista del
            buscador con sus botones. */}
        <div>
          <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">Artículo</span>
          {esEdicion || elegido ? (
            <div className="flex min-h-[42px] items-center gap-2 rounded-xl border border-borde bg-muted px-3.5 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-semibold text-texto">
                {elegido?.nombre ?? linea?.producto}
              </span>
              {elegido && !ocultaStock && (
                <span className="shrink-0 text-xs text-texto-3">
                  {fmtCantidad(elegido.stock)} {elegido.unidad} en stock
                </span>
              )}
              {/* Cambiar de artículo en una línea ya guardada obligaría a
                  revalidar el stock de dos productos a la vez; se edita la
                  cantidad o se quita la línea y se agrega otra. */}
              {!esEdicion && (
                <button
                  type="button"
                  onClick={() => setProductoId("")}
                  aria-label={`Cambiar ${elegido?.nombre ?? "el artículo"}`}
                  className="shrink-0 rounded-lg p-1 text-texto-3 hover:bg-white hover:text-texto"
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </div>
          ) : (
            <ElegirArticulo
              // En una entrada no se ofrecen los preparados: no se compran, se preparan (29-nov).
              articulos={articulosDelMovimiento(articulos, m.tipo)}
              autoFocus
              onElegir={(a) => {
                setProductoId(String(a.id));
                // El costo del artículo se autocompleta SIEMPRE, también en 0:
                // saltearlo dejaba pegado el costo del artículo anterior. Lo
                // tecleado en «Cantidad» se queda.
                setTecleado(
                  compraInicial(cantidad, a.costo ?? 0, esCompra ? fichaDeCompra(a, recetas) : undefined),
                );
              }}
            />
          )}
        </div>

        {esCompra && (esEdicion || elegido) ? (
          <div>
            <CamposCompra
              compra={compra}
              onCambio={editar}
              unidad={elegido?.unidad ?? ""}
              ficha={ficha}
              rinde={ficha && elegido ? rindeDe(elegido) : undefined}
              etiquetaCosto="Costo unitario"
              angosto
              // En el alta el foco va al buscador: primero se elige qué.
              autoFocus={esEdicion}
            />
            {elegido?.gastoAlComprar && <AvisoGastoAlComprar categoria={elegido.gastoCategoriaNombre ?? "Descartables"} />}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Campo
              label="Cantidad"
              hint={
                esSalida && disponible !== null && !ocultaStock
                  ? `Disponible: ${fmtCantidad(disponible)}`
                  : undefined
              }
            >
              <Input
                type="number"
                inputMode="decimal"
                step="0.001"
                min="0"
                value={cantidad}
                onChange={(e) => editar({ cantidad: e.target.value })}
                autoFocus={esEdicion}
              />
            </Campo>
            <Campo label="Costo unitario">
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={costo}
                onChange={(e) => editar({ costo: e.target.value })}
              />
            </Campo>
          </div>
        )}

        <Campo label="Detalle" hint="Opcional">
          <Input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        </Campo>

        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}

function Dato({ label, valor, sinCortar }: { label: string; valor: string; sinCortar?: boolean }) {
  return (
    <div className="rounded-xl bg-muted p-3">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-texto-4">
        {label}
      </dt>
      {/* Una hora («12:49 p. m.») no se parte en «p.» y «m.»: el espacio de no
          corte sólo ahí, para que la fecha larga sí pueda bajar de renglón. */}
      <dd className="mt-0.5 text-sm font-bold text-texto">
        {sinCortar ? valor.replace(/\b([ap]\.) (m\.)/gi, "$1\u00A0$2") : valor}
      </dd>
    </div>
  );
}

/**
 * Aviso cuando un lote entra con poca vida útil.
 *
 * Los 90 días son el corte del rubro: por debajo de eso ya no hay tiempo de
 * venderlo con tranquilidad ni de devolverlo al proveedor. No bloquea el
 * ingreso —a veces se compra barato justamente por eso— pero tiene que decirse
 * ANTES de aprobar, no cuando aparezca en rojo en el semáforo.
 */
function avisoVidaUtil(l: LineaDetalle): string | null {
  if (!l.loteVencimiento) return null;
  const dia = 24 * 60 * 60 * 1000;
  const dias = Math.round(
    (new Date(`${l.loteVencimiento}T12:00:00`).getTime() - Date.now()) / dia,
  );
  if (dias < 0) return `Ojo: ese lote ya está vencido.`;
  if (dias <= 90) return `Ojo: entra con ${dias} días de vida útil (menos de 90).`;
  return null;
}

/** «Al aprobar, va a Gastos › Descartables.»: lo que se dice bajo una compra de un «Sólo registro la compra» (17-dic). */
function AvisoGastoAlComprar({ categoria }: { categoria: string }) {
  return (
    <p role="note" className="mt-1.5 break-words text-[12px] font-semibold text-primary-700">
      Al aprobar, va a Gastos › {categoria}.
    </p>
  );
}

/**
 * Línea en edición: los números viajan como texto para no pelear con el input.
 * En una ENTRADA se carga como el papel (`CamposCompra`); en una salida sólo
 * cuentan `cantidad` y `costo`.
 */
interface LineaDetalle extends CompraEnEdicion {
  articuloId: number;
  nombre: string;
  unidad: string;
  /** Rubro farmacia: sólo en las líneas de un artículo que maneja lote. */
  manejaLote?: boolean;
  loteCodigo?: string;
  /** yyyy-MM-dd */
  loteVencimiento?: string;
  /** Recetas del plato (27-nov): cómo dice la ficha del insumo que se compra. */
  ficha?: FichaDeCompra;
  /** El rinde del insumo, para decir cuántas porciones entran. */
  rinde?: RindeDeLinea;
  /** «Sólo registro la compra»: la categoría de Gastos a donde va su plata al aprobar. */
  gastoDestino?: string;
}

function FormMovimiento({
  abierto,
  almacenes,
  fechaInicial,
  onClose,
  onGuardado,
}: {
  abierto: boolean;
  almacenes: Almacen[];
  /** El día con el que arranca (`AAAA-MM-DD`); sin él, hoy. */
  fechaInicial?: string | null;
  onClose: (quizasCreado: boolean) => void;
  onGuardado: (r?: { id: number; aviso?: string }) => void;
}) {
  // La clave remonta el formulario en cada apertura: un movimiento a medias
  // no debe reaparecer la próxima vez que se abra el modal.
  if (!abierto) return null;
  return (
    <FormMovimientoCuerpo almacenes={almacenes} fechaInicial={fechaInicial} onClose={onClose} onGuardado={onGuardado} />
  );
}

/**
 * Cantidad × costo de un renglón, o 0 mientras lo tecleado no es un número:
 * con una letra en el campo, el subtotal y el total decían "Bs NaN" (QA
 * 29-oct). Guardar lo sigue frenando con su mensaje.
 */
function subtotalDe(l: { cantidad: string; costo: string; vistos?: number[] }): number {
  const cantidad = parsearMonto(String(l.cantidad));
  const costo = costoQueQueda(String(l.costo), l.vistos);
  return cantidad != null && costo != null ? aCentavos(cantidad * costo) : 0;
}

/**
 * La plata de una línea ya guardada: lo que se pagó, si se cargó con el total
 * (recetas del plato: 92 kg × Bs 6,30 da 579,60 y se pagaron 580), y si no lo
 * de siempre. Todo lo de antes viene sin `totalPagado`: no cambia.
 */
function plataDeLinea(d: LineaMovimiento): number {
  return d.totalPagado ?? d.subtotal ?? d.cantidad * d.costo;
}

function FormMovimientoCuerpo({
  almacenes,
  fechaInicial,
  onClose,
  onGuardado,
}: {
  almacenes: Almacen[];
  fechaInicial?: string | null;
  /**
   * `quizasCreado`: un alta quedó sin respuesta y el movimiento pudo haberse
   * creado igual (ver `guardar`); la pantalla vuelve a pedir la lista.
   */
  onClose: (quizasCreado: boolean) => void;
  /**
   * Sin nada: se aprobó y no queda qué hacer. Con un id: quedó PENDIENTE (con
   * el doble control, o porque aprobar falló y entonces con su `aviso`), y la
   * pantalla abre ese movimiento.
   */
  onGuardado: (r?: { id: number; aviso?: string }) => void;
}) {
  const { incluye, usuario, negocio } = useAuth();
  const conAprobacion = incluye("aprobacion_inventario");
  // Recetas del plato (27-nov): la entrada de un insumo que se compra por bulto
  // se carga como el papel de la compra, «2 quintales, Bs 580».
  const recetas = recetasActivas(negocio);
  // Sin `lotes` el plan no tiene Vencimientos: el lote no se pide (16-oct).
  const conLotes = incluye("lotes");
  const [tipo, setTipo] = useState<TipoMovimiento>("ENTRADA");
  // Quien es de un local mueve mercadería sólo del suyo (se le fija, sin
  // selector); el de organización arranca en la principal y puede cambiar. Los
  // dados de baja no se ofrecen (PLAN-SUCURSAL-TOTAL, etapa 3).
  const deUnLocal = usuario?.sucursalId != null;
  const elegibles = almacenesElegibles(almacenes, usuario?.sucursalId);
  const [almacenId, setAlmacenId] = useState(() => String(almacenInicial(almacenes, usuario?.sucursalId)?.id ?? ""));
  // Si la lista llegó después de abrir el formulario, se completa cuando llega.
  useEffect(() => {
    if (almacenId) return;
    const sugerido = almacenInicial(almacenes, usuario?.sucursalId);
    if (sugerido) setAlmacenId(String(sugerido.id));
  }, [almacenes, almacenId, usuario?.sucursalId]);
  // Hoy, o el día con el que se abrió (la compra de un día pasado, desde «Día a día»).
  const [fecha, setFecha] = useState(() => fechaInicial || isoDia(new Date()));
  const [comprobante, setComprobante] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [lineas, setLineas] = useState<LineaDetalle[]>([]);
  const [error, setError] = useState("");
  /** La línea de la que habla `error` (el artículo): al corregirla, el error se va (2-dic). */
  const [lineaConError, setLineaConError] = useState<number | null>(null);
  /** Cerrar con algo cargado: pregunta «Salir sin guardar» (2-dic). */
  const [saliendo, setSaliendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  /**
   * Guardar en curso. `guardando` apaga el botón recién en el render
   * siguiente: dos clics en el mismo tick entraban los dos y creaban el
   * movimiento dos veces (como el «Aprobar» del detalle y `FormMercaderia`).
   * Una vez creado no se suelta: este formulario ya no vuelve a crear.
   */
  const enVuelo = useRef(false);
  /** Un alta quedó sin respuesta: pudo haberse creado igual (ver `guardar`). */
  const quizasCreado = useRef(false);
  /**
   * Lo cargado que se perdería al salir. Si el alta quedó en duda (pudo
   * haberse guardado), no cuenta: lo que corresponde es ir a mirar la lista.
   */
  const conCambios =
    (lineas.length > 0 || comprobante.trim() !== "" || descripcion.trim() !== "") && !quizasCreado.current;
  // El atrás del navegador (el gesto del teléfono) pregunta lo mismo que la X
  // (3-dic: navegaba y se perdía la compra); cerrar o recargar la pestaña, el
  // aviso del navegador.
  useAtrasConCambios(conCambios && !guardando, cerrar);
  useAvisoAlCerrar(conCambios);

  // El stock que muestra cada artículo es el del almacén elegido, así que la
  // lista se vuelve a pedir cuando cambia.
  const articulos = useApi(
    () => api.getArticulosMovimiento(almacenId ? Number(almacenId) : undefined),
    [almacenId],
  );

  // Cambiar de almacén invalida los costos y stocks ya prellenados.
  useEffect(() => {
    setLineas([]);
  }, [almacenId]);

  // En una entrada no se ofrecen los preparados (29-nov): no se compran, se
  // preparan en Producción. `sePrepara` sólo viene con «Preparaciones y
  // producción» prendido: apagado, la lista es la de siempre.
  const disponibles = articulosDelMovimiento(articulos.datos ?? [], tipo).filter(
    (a) => !lineas.some((l) => l.articuloId === a.id),
  );

  const total = lineas.reduce(
    (acc, l) => acc + (tipo === "ENTRADA" ? (cuentaDeCompraEnEdicion(l).total ?? 0) : subtotalDe(l)),
    0,
  );

  function agregarLinea(art: ArticuloMovimiento) {
    // Recetas del plato: el insumo que dice cómo se compra (un quintal de 46 kg)
    // se carga en bultos y con lo que se pagó. El total arranca vacío: lo que
    // se pagó esta vez lo dice el papel, no la compra anterior. Lo demás se
    // prellena con el costo del artículo: en la mayoría de las entradas se
    // compra al mismo precio de la última vez.
    const ficha = fichaDeCompra(art, recetas);
    setLineas((ls) => [
      ...ls,
      {
        articuloId: art.id,
        nombre: art.nombre,
        unidad: art.unidad,
        ...compraInicial("1", art.costo, ficha),
        manejaLote: art.manejaLote,
        loteCodigo: "",
        loteVencimiento: "",
        ...(ficha ? { ficha, rinde: rindeDe(art) } : {}),
        ...(art.gastoAlComprar ? { gastoDestino: art.gastoCategoriaNombre ?? "Descartables" } : {}),
      },
    ]);
  }

  /** El error era de esta línea: se va apenas se la toca para corregirla. */
  function olvidarErrorDe(articuloId: number) {
    if (lineaConError !== articuloId) return;
    setError("");
    setLineaConError(null);
  }

  function editarLinea(i: number, cambio: Partial<LineaDetalle>) {
    const id = lineas[i]?.articuloId;
    setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, ...cambio } : l)));
    if (id != null) olvidarErrorDe(id);
  }

  async function guardar() {
    if (enVuelo.current) return;
    setError("");
    setLineaConError(null);
    /** El error de una línea: queda atado a ella para irse cuando se corrija. */
    const errorDe = (l: LineaDetalle, texto: string) => {
      setLineaConError(l.articuloId);
      setError(texto);
    };

    if (!almacenId) return setError("Elegí un almacén.");
    if (lineas.length === 0) return setError("Agregá al menos un artículo.");

    const detalles: DetalleMovimientoInput[] = [];
    for (const l of lineas) {
      // Una entrada se manda como la dice el papel: por costo, lo de siempre;
      // por total o en bulto, además lo pagado (`lib/compra`).
      if (tipo === "ENTRADA") {
        const renglon = renglonDeCompra(l, l.nombre);
        if (typeof renglon === "string") return errorDe(l, renglon);
        detalles.push({
          productoId: l.articuloId,
          ...renglon,
          // Sólo en una ENTRADA: es lo que dice el papel de la compra. Una
          // salida no elige lote — sale el más próximo a vencer, que es la regla
          // del depósito y no una decisión de quien carga el formulario.
          ...(conLotes && l.manejaLote && l.loteCodigo?.trim()
            ? {
                loteCodigo: l.loteCodigo.trim(),
                ...(l.loteVencimiento ? { loteVencimiento: l.loteVencimiento } : {}),
              }
            : {}),
        });
        continue;
      }
      const cantidad = parsearMonto(String(l.cantidad));
      if (cantidad === null || cantidad <= 0)
        return errorDe(l, `La cantidad de "${l.nombre}" tiene que ser mayor a cero.`);
      const costo = costoQueQueda(String(l.costo), l.vistos);
      if (costo === null)
        return errorDe(l, `El costo de "${l.nombre}" tiene que ser un número válido.`);

      // En una SALIDA no se puede sacar más de lo que hay. Se avisa acá y no
      // al aprobar: con diez líneas cargadas, un rechazo del backend no dice
      // cuál de todas es la que sobra.
      if (tipo === "SALIDA") {
        const art = (articulos.datos ?? []).find((a) => a.id === l.articuloId);
        // Si el artículo ya no está en la lista (deshabilitado o dado de baja)
        // no se bloquea: decide el backend.
        // Sin control de stock no hay tope: ver `FormLineaMovimiento`.
        if (art && !art.vendeSinStock && cantidad > art.stock) {
          return errorDe(l, `No hay stock suficiente de "${l.nombre}": quedan ${fmtCantidad(art.stock)}.`);
        }
      }

      detalles.push({ productoId: l.articuloId, cantidad, costo: round2(costo) });
    }

    const input: MovimientoInput = {
      tipo,
      almacenId: Number(almacenId),
      fecha,
      comprobante: comprobante.trim(),
      descripcion: descripcion.trim(),
      detalles,
    };

    // El candado va después de validar: un formulario incompleto no tiene
    // nada que soltar.
    enVuelo.current = true;
    setGuardando(true);
    let id: number;
    try {
      id = (await api.crearMovimiento(input)).id;
    } catch (err) {
      // Sólo una respuesta del servidor asegura que no se creó (cabecera y
      // renglones van en un solo `create`, todo o nada). Sin respuesta
      // (status 0: el corte de 20 s de `request`, o la red que se cae con el
      // pedido ya enviado) pudo haberse guardado igual, y el alta no lleva
      // clave de idempotencia: «Probá de nuevo» invitaba justo al duplicado.
      // Como la app: antes de volver a guardar, se manda a mirar la lista.
      // Un 5xx no entra (`quedoEnDuda` sí, pero ahí el reintento va con la
      // misma clave): es una respuesta, y lo común es el servidor
      // reiniciándose sin haber recibido nada.
      const sinRespuesta = (err as { status?: number } | null)?.status === 0;
      if (sinRespuesta) quizasCreado.current = true;
      setError(
        sinRespuesta
          ? "La respuesta no llegó y puede que se haya guardado igual. Antes de volver a guardar, fijate en Movimientos si ya está."
          : err instanceof Error
            ? err.message
            : "No se pudo guardar",
      );
      enVuelo.current = false;
      setGuardando(false);
      return;
    }

    // Con el doble control queda PENDIENTE a propósito (uno carga y otro
    // aprueba): se abre para que lo apruebe ahí mismo quien puede.
    if (conAprobacion) {
      onGuardado({ id });
      return;
    }

    // El backend SIEMPRE crea el movimiento pendiente y sólo aprobarlo
    // mueve el stock. Sin la capacidad de aprobación no habría botón para
    // hacerlo y la mercadería nunca entraría, así que se aprueba de una:
    // el negocio que no compró el circuito de dos pasos igual carga stock.
    try {
      await api.aprobarMovimiento(id);
    } catch (err) {
      // Ya existe, PENDIENTE. Antes el error quedaba en este formulario con
      // los renglones cargados, y tocar «Guardar» otra vez creaba OTRO
      // movimiento (mientras se cargaba la salida la caja vendió de lo mismo
      // y ya no alcanzaba, o se cortó internet). Se sigue sobre ESE, como el
      // `quedoPendiente` de farmacia. El motivo va sin su punto final: los de
      // red ya lo traen y quedaba «…en un momento.. Corregilo».
      const motivo = (err instanceof Error ? err.message : "error desconocido").replace(/\.\s*$/, "");
      // Sin respuesta (status 0: el corte de 20 s o la red caída con el pedido
      // ya enviado) el servidor pudo haberlo aprobado igual: decir «quedó
      // pendiente, aprobalo» sobre un detalle que muestra APROBADO empujaba a
      // anularlo o a cargarlo de nuevo. Como el crear de arriba.
      const sinRespuesta = (err as { status?: number } | null)?.status === 0;
      onGuardado({
        id,
        aviso: sinRespuesta
          ? "Se guardó, pero no llegó la respuesta al aprobarlo: mirá su estado acá antes de hacer nada. Si dice Pendiente, aprobalo; no lo cargues de nuevo."
          : `Se guardó como pendiente, pero no se pudo aprobar: ${motivo}. Corregilo acá y aprobalo; no lo cargues de nuevo.`,
      });
      return;
    }
    onGuardado();
  }

  /**
   * Cancelar, la X y Escape. Con el guardado en vuelo no se sale: cerrar no
   * frena el pedido, y con la red lenta se volvía a abrir «Nuevo» y se
   * guardaba otro mientras el primero seguía en camino (dos movimientos), o
   * el error del primero se perdía con el formulario cerrado.
   */
  function cerrar() {
    if (enVuelo.current || saliendo) return;
    // Con algo cargado, primero «Salir sin guardar» (2-dic: se perdía una compra
    // entera de un toque). Ver `conCambios`.
    if (conCambios) {
      setSaliendo(true);
      return;
    }
    onClose(quizasCreado.current);
  }

  return (
    <>
    <Modal
      abierto
      titulo="Nuevo movimiento"
      cerrarAlClicAfuera={false}
      // Sin el doble control se aprueba al guardar (ver `guardar`): decirle
      // "nace pendiente" al dueño que carga 50 cervezas le hacía creer que
      // todavía faltaba un paso para que entraran al stock.
      subtitulo={
        conAprobacion
          ? "Nace pendiente: recién al aprobarlo se mueve el stock"
          : "Al guardar se actualiza el stock: una entrada suma y una salida resta"
      }
      onClose={cerrar}
      ancho="max-w-2xl"
      acciones={
        <>
          <Boton variante="ghost" onClick={cerrar} disabled={guardando}>
            Cancelar
          </Boton>
          <Boton icono="save" onClick={guardar} disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Tipo">
            <Select value={tipo} onChange={(e) => setTipo(e.target.value as TipoMovimiento)}>
              {TIPOS_DEL_FORMULARIO.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETA_TIPO[t]}
                </option>
              ))}
            </Select>
          </Campo>
          <Campo label="Almacén">
            {/* Quien es de un local lo ve fijo, con su sede: no mueve
                mercadería de otro. */}
            <Select value={almacenId} disabled={deUnLocal} onChange={(e) => setAlmacenId(e.target.value)}>
              {!deUnLocal && <option value="">Elegí uno</option>}
              {elegibles.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </Select>
          </Campo>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Fecha">
            <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </Campo>
          <Campo label="Comprobante" hint="Nº de factura o nota, si hay">
            <Input value={comprobante} onChange={(e) => setComprobante(e.target.value)} />
          </Campo>
        </div>

        <Campo label="Descripción">
          <Input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        </Campo>

        <div className="rounded-xl border border-borde p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <h4 className="text-[13px] font-bold text-texto">Artículos</h4>
            <span className="text-xs text-texto-3">
              {lineas.length} {lineas.length === 1 ? "línea" : "líneas"}
            </span>
          </div>

          {lineas.length === 0 ? (
            <p className="py-2 text-[13px] text-texto-3">
              Agregá los productos o insumos que entran o salen.
            </p>
          ) : (
            <ul className="mb-3 space-y-2.5">
              {lineas.map((l, i) => (
                <li key={l.articuloId} className="rounded-xl bg-muted p-2.5">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-texto">
                      {l.nombre}
                      {l.unidad && (
                        <span className="ml-1 font-normal text-texto-4">({l.unidad})</span>
                      )}
                    </span>
                    <button
                      onClick={() => {
                        setLineas((ls) => ls.filter((_, j) => j !== i));
                        olvidarErrorDe(l.articuloId);
                      }}
                      aria-label={`Quitar ${l.nombre}`}
                      className="rounded-lg p-1.5 text-danger-text hover:bg-danger-bg"
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                  {tipo === "ENTRADA" ? (
                    <>
                      <CamposCompra
                        compra={l}
                        onCambio={(cambio) => editarLinea(i, cambio)}
                        unidad={l.unidad}
                        ficha={l.ficha}
                        rinde={l.rinde}
                      />
                      {l.gastoDestino && <AvisoGastoAlComprar categoria={l.gastoDestino} />}
                    </>
                  ) : (
                    <div className="mt-2 grid grid-cols-3 items-end gap-2">
                      <Campo label="Cantidad">
                        <Input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0.01"
                          value={l.cantidad}
                          onChange={(e) => editarLinea(i, { cantidad: e.target.value })}
                        />
                      </Campo>
                      <Campo label="Costo">
                        <Input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0"
                          value={l.costo}
                          onChange={(e) => editarLinea(i, { costo: e.target.value })}
                        />
                      </Campo>
                      <div className="pb-2.5 text-right">
                        <p className="text-[11px] font-semibold uppercase text-texto-4">
                          Subtotal
                        </p>
                        <p className="text-sm font-bold text-texto">
                          {fmtMoney(subtotalDe(l))}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Lote y vencimiento: sólo al RECIBIR mercadería y sólo en
                      los artículos que los llevan. Una salida no elige lote
                      —sale el más próximo a vencer— y a un termómetro no se le
                      pide una fecha que no tiene. */}
                  {tipo === "ENTRADA" && conLotes && l.manejaLote && (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <Campo label="Lote">
                        <Input
                          value={l.loteCodigo ?? ""}
                          onChange={(e) => editarLinea(i, { loteCodigo: e.target.value })}
                          placeholder="AMX-2601"
                        />
                      </Campo>
                      <Campo label="Vence">
                        <Input
                          type="date"
                          value={l.loteVencimiento ?? ""}
                          onChange={(e) =>
                            editarLinea(i, { loteVencimiento: e.target.value })
                          }
                        />
                      </Campo>
                      {avisoVidaUtil(l) && (
                        <p className="col-span-2 rounded-lg bg-warning-bg px-2.5 py-2 text-[12px] text-warning-text">
                          {avisoVidaUtil(l)}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <ElegirArticulo
            articulos={disponibles}
            onElegir={agregarLinea}
            bloqueado={
              !almacenId
                ? "Elegí primero un almacén…"
                : articulos.cargando
                  ? "Cargando artículos…"
                  : undefined
            }
          />

          {lineas.length > 0 && (
            <div className="mt-3 flex items-center justify-between border-t border-borde-soft pt-3">
              <span className="text-[13px] font-semibold text-texto-2">Total</span>
              <span className="text-base font-bold text-texto">{fmtMoney(total)}</span>
            </div>
          )}
        </div>

        <ErrorMsg>{error || articulos.error}</ErrorMsg>
      </div>
    </Modal>
    <Confirmar
      abierto={saliendo}
      titulo="Salir sin guardar"
      texto="Tenés un movimiento cargado que todavía no guardaste. Si salís ahora, se pierde."
      etiquetaOk="Salir sin guardar"
      onCancel={() => setSaliendo(false)}
      onOk={() => {
        setSaliendo(false);
        onClose(quizasCreado.current);
      }}
    />
    </>
  );
}
