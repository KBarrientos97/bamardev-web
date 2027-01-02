import type {
  Existencia,
  EstadoPausa,
  PausadosDeSucursal,
  ApunteStock,
  PrecioSucursal,
  PrecioSucursalInput,
  AbonoInput,
  Almacen,
  AlmacenInput,
  AnularVentaInput,
  ModificarVentaInput,
  ArticuloMovimiento,
  ImportarMedicamentosInput,
  RespuestaImportacion,
  ActualizarUsuarioInput,
  CupoUsuarios,
  Caja,
  CajaAbierta,
  CajaDelLocal,
  Categoria,
  ClienteCredito,
  ComprasInsumos,
  CobroQr,
  OpcionesPagoLicencia,
  PeriodoCobrable,
  Credito,
  CrearUsuarioInput,
  Dashboard,
  EstadoControlStock,
  LineaConteo,
  HistorialCostos,
  DetalleMovimiento,
  DetalleMovimientoInput,
  Encargo,
  EncargoInput,
  EstadoCobroQr,
  EstadoLicencia,
  FiltroCredito,
  FormaPago,
  Insumo,
  InsumoInput,
  LoginResponse,
  Me,
  Movimiento,
  MovimientoCaja,
  CodigoMotivoEfectivo,
  MovimientoInput,
  ListaEncargos,
  LoteConSaldo,
  LotesDelArticulo,
  AsientoControlado,
  LibroControlados,
  SugerenciaCompra,
  ReporteMermas,
  Proveedor,
  ProveedorConCompras,
  ProveedorDetalle,
  ProveedorInput,
  PaginaProductos,
  SugerenciasFicha,
  Producto,
  ProductoInput,
  RangoReporte,
  ConfigConteo,
  ConfigRecetas,
  CambioConfigRecetas,
  EstadoConteoSucursal,
  ReporteCierreGanancia,
  ReporteCierreProductos,
  ReporteCompraDocumento,
  ReporteComprasDetalle,
  ReporteComprasGeneral,
  ReporteComprasMensual,
  ReporteMovimientosCaja,
  ReporteVentasDetalle,
  ReporteVentasGeneral,
  ReporteVentasMensual,
  Repartidor,
  ResumenCaja,
  UnidadMedida,
  Usuario,
  Vencimientos,
  Venta,
  VentaInput,
  CategoriaGasto,
  FiltroGasto,
  Gasto,
  GastoInput,
  PagoGastoInput,
  PlantillaGasto,
  PlantillaGastoInput,
  ResumenGastos,
  TipoCostoGasto,
  CobroQrEstado,
} from "../types";

import type {
  EntregasMesero,
  Mesa,
  Salon,
  TurnoMesero,
  ZonaSalon,
} from "../types/salon";
import type { CambioConfigAgregados, CatalogoAgregados, ConfigAgregados, GrupoAgregados, GuardarGrupoInput } from "./agregados/tipos";
import type { CambiosMiConfigPos, ConfigPos } from "./configPos";
import type { ConfigSobras, RenglonSobra, SobrasDeCaja } from "./sobras";
import { reportarError } from "./telemetria";
import { olvidarTokenDeSoporte, RUTA_SOPORTE, tokenDeSoporte } from "./armado";
import { periodoParaApi, rangoParaApi, tzOffsetMin } from "./rangoApi";
import { cabeceraDeSedeDeCaja } from "./sedeDeCaja";
import type {
  AnularPedidoPlataformaInput,
  PedidoPlataforma,
  PedidoPlataformaInput,
  Plataforma,
  ReportePedidosPlataforma,
} from "./pedidosPlataforma/tipos";
import type { RecibidoDeRendicion } from "./repartoRendicion";
import type { MotivoEntregaFallida } from "./entregaFallida";

// URL del backend. En los builds la fija VITE_API_URL (QA o PROD); en `npm run
// dev` queda vacía a propósito y pegamos a /api, que el proxy de Vite reenvía
// a QA: el navegador ve un mismo origen y no hay preflight que CORS_ORIGINS
// del VPS tenga que permitir.
const BASE = import.meta.env.VITE_API_URL || "/api";

const TOKEN_KEY = "bamardev_web_token";
export const USER_KEY = "bamardev_web_usuario";
export const NEGOCIO_KEY = "bamardev_web_negocio";
/** Último estado de licencia conocido: sobrevive al F5 (ver AuthContext). */
export const LICENCIA_KEY = "bamardev_web_licencia";
/**
 * Último cupo del Plan Emprendedor (contador del día y saldo). Sobrevive al F5
 * como la licencia: sin él, recargar la página dejaba vender sin el chequeo
 * previo hasta que llegara el primer `/licencia/estado`.
 */
export const CUPO_KEY = "bamardev_web_cupo";
/**
 * Motivo del bloqueo por licencia, escrito justo antes de recargar hacia el
 * login. Es lo único que sobrevive a `window.location.assign`, y sin esto el
 * cajero volvería a una pantalla de login limpia sin saber por qué lo echó.
 */
export const BLOQUEO_KEY = "bamardev_web_bloqueo";
/**
 * La sesión se cortó con un 401 (el token dura 7 días y vence en pleno
 * turno). Como el bloqueo, es lo único que sobrevive a la recarga: sin esto
 * el login aparecía limpio, sin decir por qué (prueba profunda, 18-oct).
 */
export const SESION_VENCIDA_KEY = "bamardev_web_sesion_vencida";

export const tokenStore = {
  // Bajo `/soporte`, el token de esa pestaña (lib/armado.ts); si no, la sesión de siempre.
  get: () => tokenDeSoporte() ?? localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

/**
 * Rutas donde un 401 significa "credenciales mal", no "sesión vencida". Cambiar
 * la propia clave también: si el backend contesta 401 a una contraseña actual
 * equivocada, cerrar la sesión por eso sería castigar un error de tipeo.
 */
const RUTAS_LOGIN = ["/auth/login", "/auth/panel/login", "/usuarios/me/password"];

/** Error del API con el status y, si el backend lo mandó, el código de negocio. */
export class ApiError extends Error {
  status: number;
  /** LICENCIA_VENCIDA | LICENCIA_SUSPENDIDA cuando el 403 es por licencia. */
  codigo?: string;
  urlPago?: string;
  /**
   * El cuerpo entero del error. La agenda lo necesita: un 409 HUECO_OCUPADO
   * trae los huecos recalculados y un SIN_RECURSO_LIBRE la espera estimada.
   */
  detalle: Record<string, unknown>;

  constructor(mensaje: string, status: number, extra?: Record<string, unknown>) {
    super(mensaje);
    this.name = "ApiError";
    this.status = status;
    this.codigo = extra?.codigo as string | undefined;
    this.urlPago = extra?.urlPago as string | undefined;
    this.detalle = extra ?? {};
  }
}

function limpiarSesion() {
  tokenStore.clear();
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(NEGOCIO_KEY);
  localStorage.removeItem(LICENCIA_KEY);
  localStorage.removeItem(CUPO_KEY);
}

/**
 * Sesión vencida o token inválido: se borra todo rastro local y se vuelve al
 * login. El token de la app dura 7 días y no hay refresh, así que esto pasa
 * de verdad; sin este manejo cada acción mostraría "ocurrió un error" hasta
 * que el usuario adivinara que tiene que salir y entrar.
 */
function cerrarSesionVencida(huboToken: boolean) {
  // El acceso de soporte venció: se olvida el de la pestaña y nada más. La
  // sesión del dueño en este navegador (si la hay) no se toca.
  if (tokenDeSoporte()) {
    olvidarTokenDeSoporte();
    window.location.assign(`${RUTA_SOPORTE}?vencido=1`);
    return;
  }
  limpiarSesion();
  // Sólo si había sesión: un 401 sin token (cerró sesión en otra pestaña) no
  // es una sesión que venció, como en la app.
  if (huboToken) {
    try {
      localStorage.setItem(SESION_VENCIDA_KEY, "1");
    } catch {
      /* sin almacenamiento: el login sale como antes */
    }
  }
  window.location.assign("/");
}

/**
 * La cabecera de la sede de caja (ver `sedeDeCaja.ts`): sólo para el usuario de
 * una organización con 2+ sucursales que ya eligió una; a los demás, nada. Se
 * lee de la sesión guardada y no del contexto de React, como `ambitoSesion`:
 * el POS pide la caja en su primer render. En soporte (otra sesión, de otro
 * negocio) nunca se manda.
 */
function cabeceraSede(sedeExplicita?: number | null): Record<string, string> {
  if (tokenDeSoporte()) return {};
  try {
    const usuario = JSON.parse(localStorage.getItem(USER_KEY) ?? "null");
    const negocio = JSON.parse(localStorage.getItem(NEGOCIO_KEY) ?? "null");
    return cabeceraDeSedeDeCaja({ usuario, negocio }, sedeExplicita);
  } catch {
    return {};
  }
}

/**
 * Cuánto se espera una respuesta antes de darla por perdida. El backend
 * responde en decenas de ms; 20 s ya es una red que no está.
 */
const TIMEOUT_MS = 20_000;

/**
 * Qué decirle al cajero según por qué falló. "No se pudo conectar" para todo
 * lo manda a revisar donde no es: no es lo mismo estar sin internet que tener
 * el servidor caído durante un despliegue. Port de `ErroresRed.kt`.
 */
function mensajeDeRed(e: unknown): string {
  if (e instanceof DOMException && e.name === "AbortError") {
    return "El servidor está tardando demasiado. Probá de nuevo en un momento.";
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "Sin internet. Revisá la conexión del local.";
  }
  // El wifi del local puede estar conectado y el internet no: el navegador
  // dice "en línea" igual. Lo más común en un local es eso, no el servidor.
  return "No se pudo conectar con el servidor. Revisá el internet del local o probá en un momento.";
}

/** Códigos con los que el backend marca un 403 de licencia (ver vigencia.ts). */
const CODIGOS_LICENCIA = ["LICENCIA_VENCIDA", "LICENCIA_SUSPENDIDA"];

/**
 * Licencia vencida (pasada la gracia) o suspendida. El backend lo responde en
 * CADA request (`jwt.strategy`), no sólo al login, así que un token de 7 días
 * no sirve de escape — y por eso hay que cortar acá, en el interceptor, y no
 * en cada pantalla.
 *
 * Se guarda el motivo antes de recargar porque `assign` borra todo el estado
 * de React: es lo que la pantalla de login lee para explicar el bloqueo en vez
 * de dejar al cajero frente a un formulario que no sabe por qué lo expulsó.
 */
function bloquearPorLicencia(cuerpo: Record<string, unknown>) {
  // En soporte la licencia del cliente no cierra la sesión de nadie: el
  // error se muestra en la pantalla como cualquier otro.
  if (tokenDeSoporte()) return;
  const motivo = {
    codigo: String(cuerpo.codigo ?? ""),
    mensaje: String(cuerpo.message ?? "La licencia del negocio no está vigente"),
    urlPago: (cuerpo.urlPago as string | undefined) ?? null,
  };
  limpiarSesion();
  try {
    localStorage.setItem(BLOQUEO_KEY, JSON.stringify(motivo));
  } catch {
    /* modo privado sin storage: se pierde el detalle, el bloqueo igual corta */
  }
  window.location.assign("/");
}

/** Serializa un query string omitiendo lo que no se mandó. */
/**
 * El parámetro va como objeto plano y no como `Record<string, unknown>`: una
 * interfaz declarada (RangoReporte y sus variantes) no es asignable a Record
 * porque no lleva index signature, y tiparlo así obligaba a castear en cada
 * llamada.
 */
function qs(params: object = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

/**
 * Lo que contesta `GET /qr-cobro`. `mismoEnTodas`, `sucursalId` y `origen` son
 * del QR por sucursal (13-nov-2026) y un backend anterior no los manda.
 */
export interface QrCobroInfo {
  imagen: string | null;
  actualizadoEn: string | null;
  /** El nombre de quien lo puso (backend del 18-oct en adelante). */
  actualizadoPor?: string | null;
  /** true = el mismo QR en todas las sucursales (lo de siempre). */
  mismoEnTodas?: boolean;
  /** La sede por la que se preguntó; null cuando rige el mismo para todas. */
  sucursalId?: number | null;
  /** "sucursal" = el propio de la sede; "general" = el del negocio (o el de respaldo). */
  origen?: "general" | "sucursal";
}

/**
 * Llama al backend agregando el token y traduciendo errores a ApiError.
 *
 * Es el único punto por el que pasa todo el tráfico, así que acá viven las tres
 * reglas transversales: cerrar sesión si el token murió, cortar si la licencia
 * dejó de estar vigente, y reportar a PostHog lo que falló. Ponerlas en cada
 * pantalla sería garantizar que alguna quede afuera.
 *
 * Se exporta para los clientes de la agenda (`lib/agenda/`), que viven en sus
 * propios archivos y tienen que pasar por las mismas tres reglas.
 */
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = tokenStore.get();
  const metodo = options.method ?? "GET";
  // La ruta sin ids: "/productos/42" y "/productos/7" son el mismo endpoint, y
  // agrupados en PostHog cuentan como un problema y no como veinte.
  const donde = `${metodo} ${path.split("?")[0].replace(/\/\d+/g, "/:id")}`;

  // Sin timeout, un fetch colgado deja el botón en "Registrando…" para
  // siempre: el cajero no sabe si la venta entró y toca de nuevo.
  const corte = new AbortController();
  const alarma = setTimeout(() => corte.abort(), TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...options,
      signal: corte.signal,
      headers: {
        // Un multipart (las fotos de la inscripción) necesita que el
        // navegador ponga su propio Content-Type, con el separador: fijar el
        // JSON acá lo rompe. Así pasa igual por las tres reglas de abajo.
        ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...cabeceraSede(),
        ...options.headers,
      },
    });
  } catch (e) {
    // Se cayó la red o el backend no responde. Es el error que más sufre el
    // local (wifi del negocio) y el que nunca deja rastro si no se reporta.
    reportarError(donde, e, { tipo: "red" });
    throw new ApiError(mensajeDeRed(e), 0);
  } finally {
    clearTimeout(alarma);
  }

  if (res.status === 401 && !RUTAS_LOGIN.includes(path)) {
    cerrarSesionVencida(token != null);
    throw new ApiError("La sesión venció, volvé a iniciar sesión", 401);
  }

  if (!res.ok) {
    let mensaje = "Ocurrió un error";
    let cuerpo: Record<string, unknown> = {};
    try {
      cuerpo = await res.json();
      const m = cuerpo.message;
      mensaje = Array.isArray(m) ? m.join(", ") : ((m as string) ?? mensaje);
    } catch {
      /* respuesta sin cuerpo JSON */
    }

    // Un PIN mal escrito queda anotado para el dueño (18-oct): quien lo pidió
    // lo lee en el mismo mensaje, en cualquier pantalla que pida PIN, y es
    // SIEMPRE el mismo texto (no se aprende a partir de cuántos le avisan).
    // El backend no cambia su `message`: la app lo muestra tal cual.
    const sinPunto = (m: string) => m.replace(/\.\s*$/, "");
    if (res.status === 403 && cuerpo.registrado === true) {
      mensaje = `${sinPunto(mensaje)}. Quedó registrado y lo ve el administrador.`;
    }
    if (res.status === 429 && cuerpo.codigo === "PIN_BLOQUEADO" && cuerpo.frenado !== true) {
      mensaje = `${sinPunto(mensaje)}. El administrador ya lo puede ver.`;
    }

    // Licencia vencida o suspendida: no es un error a mostrar en un cartelito,
    // es el fin de la sesión. Se corta acá para que ninguna pantalla siga
    // trabajando contra un backend que ya no la deja operar.
    if (res.status === 403 && CODIGOS_LICENCIA.includes(String(cuerpo.codigo))) {
      bloquearPorLicencia(cuerpo);
      throw new ApiError(mensaje, 403, cuerpo);
    }

    // 502/503/504 es el servidor no disponible, típico durante un despliegue:
    // el cuerpo viene en HTML y el mensaje genérico no ayudaba a esperar.
    // Salvo que el 503 sea nuestro y venga con `codigo` (REPORTES_OCUPADO: hay
    // otro reporte grande en curso): ese mensaje dice qué pasa y se respeta.
    const conCodigo = typeof cuerpo.codigo === "string";
    if (!conCodigo && (res.status === 502 || res.status === 503 || res.status === 504)) {
      mensaje = "El servidor no está disponible en este momento. Probá en unos segundos.";
    }

    // Un 5xx es un bug nuestro; un 4xx suele ser una validación esperable
    // ("stock insuficiente") y llenaría PostHog de ruido. Sólo van los 5xx.
    if (res.status >= 500) {
      reportarError(donde, new Error(mensaje), {
        tipo: "http",
        status: res.status,
        codigo: cuerpo.codigo ?? null,
      });
    }

    throw new ApiError(mensaje, res.status, cuerpo);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/**
 * Llamada a un endpoint público, sin token y sin las reglas de sesión.
 *
 * Existe sólo para el pago de la licencia: esa pantalla se usa JUSTO cuando la
 * licencia venció, o sea con la sesión ya cerrada. Si pasara por `request`, un
 * 401 o un 403 dispararía "cerrar sesión" y recargaría la página encima del QR
 * que el dueño está por escanear.
 */
async function publico<T>(path: string, options: RequestInit = {}): Promise<T> {
  const corte = new AbortController();
  const alarma = setTimeout(() => corte.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...options,
      signal: corte.signal,
      headers: { "Content-Type": "application/json", ...options.headers },
    });
  } catch (e) {
    throw new ApiError(mensajeDeRed(e), 0);
  } finally {
    clearTimeout(alarma);
  }

  if (!res.ok) {
    let mensaje = "Ocurrió un error";
    let cuerpo: Record<string, unknown> = {};
    try {
      cuerpo = await res.json();
      const m = cuerpo.message;
      mensaje = Array.isArray(m) ? m.join(", ") : ((m as string) ?? mensaje);
    } catch {
      /* respuesta sin cuerpo JSON */
    }
    throw new ApiError(mensaje, res.status, cuerpo);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // ── Sesión ────────────────────────────────────────────────────────────────
  /** Cambia el token vigente por uno nuevo de 7 días (ver `lib/sesion.ts`). */
  renovarSesion: () => request<{ accessToken: string }>("/auth/renovar", { method: "POST" }),
  /** El alias del negocio es obligatorio en la práctica: sin él responde 401. */
  login: (username: string, password: string, negocio: string) =>
    request<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password, negocio }),
    }),
  me: () => request<Me>("/auth/me"),
  licencia: () => request<EstadoLicencia>("/licencia/estado"),

  // ── Pago de la licencia por QR ────────────────────────────────────────────
  // Sin token y por fuera de `request`: son los únicos endpoints que se usan
  // con la sesión ya cerrada. Pasando por el interceptor, su manejo de 401/403
  // volvería a "cerrar sesión" y recargaría la página encima del QR.
  /** Las opciones de 1, 6 y 12 meses con su total (las calcula el backend). */
  opcionesPagoLicencia: (alias: string) =>
    publico<OpcionesPagoLicencia>(
      `/activacion/${encodeURIComponent(alias)}/opciones`,
    ),

  generarQrLicencia: (alias: string, periodo?: PeriodoCobrable) =>
    publico<CobroQr>(`/activacion/${encodeURIComponent(alias)}/qr`, {
      method: "POST",
      // Sólo el período: el monto lo pone el backend con el precio pactado de
      // ese negocio.
      body: JSON.stringify(periodo ? { periodo } : {}),
    }),
  estadoQrLicencia: (alias: string) =>
    publico<EstadoCobroQr>(`/activacion/qr/${encodeURIComponent(alias)}`),

  // ── Finanzas ──────────────────────────────────────────────────────────────
  // Los reportes paginados aceptan `page` y `limite`; los mensuales no llevan
  // rango, sólo el año.
  // Todos los rangos pasan por `rangoParaApi`: con el día pelado el backend
  // dejaba afuera el último día y cortaba en UTC (ver lib/rangoApi.ts).
  reporteVentas: (p: RangoReporte & { usuarioId?: number; page?: number; limite?: number }) =>
    request<ReporteVentasGeneral>(`/reportes/ventas${qs(rangoParaApi(p))}`),
  reporteVentasDetalle: (
    p: RangoReporte & { usuarioId?: number; page?: number; limite?: number },
  ) => request<ReporteVentasDetalle>(`/reportes/ventas-detalle${qs(rangoParaApi(p))}`),
  // El mes se corta en el reloj del negocio: sin el offset el backend usaba
  // la zona del servidor y una venta de la noche del 31 caía en el mes
  // siguiente.
  reporteVentasMensual: (anio?: number) =>
    request<ReporteVentasMensual>(
      `/reportes/ventas-mensual${qs({ anio, tzOffsetMin: tzOffsetMin() })}`,
    ),
  reporteCompras: (
    p: RangoReporte & { tipo?: string; page?: number; limite?: number },
  ) => request<ReporteComprasGeneral>(`/reportes/compras${qs(rangoParaApi(p))}`),
  reporteComprasDetalle: (
    p: RangoReporte & { tipo?: string; page?: number; limite?: number },
  ) => request<ReporteComprasDetalle>(`/reportes/compras-detalle${qs(rangoParaApi(p))}`),
  reporteComprasMensual: (anio?: number) =>
    request<ReporteComprasMensual>(
      `/reportes/compras-mensual${qs({ anio, tzOffsetMin: tzOffsetMin() })}`,
    ),
  reporteCompra: (id: number) =>
    request<ReporteCompraDocumento>(`/reportes/compras/${id}`),
  reporteCaja: (p: RangoReporte & { tipo?: string; page?: number; limite?: number }) =>
    request<ReporteMovimientosCaja>(`/reportes/caja${qs(rangoParaApi(p))}`),
  /** Lo que salió del mostrador en un turno. Baja del arqueo, no del período. */
  reporteCierreProductos: (cierreId: number) =>
    request<ReporteCierreProductos>(`/reportes/cierres/${cierreId}/productos`),
  /**
   * El mismo turno con costo y ganancia (7-nov). Es otra ruta, con el permiso
   * de rentabilidad, para que el costo no viaje en la que usa la cajera.
   */
  reporteCierreGanancia: (cierreId: number) =>
    request<ReporteCierreGanancia>(`/reportes/cierres/${cierreId}/ganancia`),

  // ── Catálogo ──────────────────────────────────────────────────────────────
  /**
    * El catálogo. `sucursalId` decide de qué local salen el PRECIO y el STOCK:
    * sin él, el POS mostraba el precio de lista y la venta cobraba el de la
    * sucursal, así que el cobro fallaba con "los pagos no suman el total".
    */
  getProductos: (eliminados?: boolean, sucursalId?: number | null, paraVenta?: boolean) =>
    request<Producto[]>(
      `/productos${qs({
        // El backend compara el texto `=== 'true'`: con `1` daba el activo.
        eliminados: eliminados ? "true" : undefined,
        sucursalId: sucursalId ?? undefined,
        // La grilla del POS: sin los toppings (`soloAgregado`) cuando el negocio
        // usa agregados. Sin el ajuste el backend lo ignora (PLAN-AGREGADOS §7.6).
        paraVenta: paraVenta ? "true" : undefined,
      })}`,
    ),
  getProducto: (id: number, sucursalId?: number | null) =>
    request<Producto>(`/productos/${id}${qs({ sucursalId: sucursalId ?? undefined })}`),
  /**
   * Los productos PAUSADOS en una sucursal (PLAN-ELGANADERO-16NOV §4.1). Lo
   * lee todo el que ve el catálogo: sin el permiso de pausar la tarjeta sale
   * igual en gris y avisa al venderla. Sin `sucursalId`, la del usuario o la principal.
   */
  productosPausados: (sucursalId?: number | null) =>
    request<PausadosDeSucursal>(`/productos/pausados${qs({ sucursalId: sucursalId ?? undefined })}`),
  /** Pausa el producto en la sucursal (`productos.pausar`). Idempotente. */
  pausarProducto: (id: number, sucursalId?: number | null) =>
    request<EstadoPausa>(`/productos/${id}/pausar${qs({ sucursalId: sucursalId ?? undefined })}`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  /** Lo reactiva: borra la pausa (y el «agotado hoy» si lo había). Idempotente. */
  reactivarProducto: (id: number, sucursalId?: number | null) =>
    request<EstadoPausa>(`/productos/${id}/pausar${qs({ sucursalId: sucursalId ?? undefined })}`, {
      method: "DELETE",
    }),
  /**
   * La búsqueda del mostrador: filtra y pagina en el servidor.
   *
   * `getProductos` sigue existiendo y trae el catálogo entero — está bien para
   * 40 artículos. Con un catálogo de farmacia (2.000) hay que usar esto, que
   * busca por nombre, principio activo, laboratorio, descripción y código de
   * barras exacto, y devuelve una página con el total.
   */
  buscarProductos: (params: {
    q?: string;
    limite?: number;
    offset?: number;
    soloHabilitados?: boolean;
    /** Los chips de categoría del punto de venta de farmacia. */
    categoriaId?: number | null;
    /**
     * De qué sucursal salen el stock, el precio y la ubicación. El POS manda la
     * de su caja; quien pertenece a una sucursal ve siempre la suya.
     */
    sucursalId?: number | null;
    /**
     * Si lo tecleado no encuentra nada, que el servidor pruebe con lo más
     * parecido del catálogo ("ibprofen" → "ibuprofeno") y lo diga en
     * `corregido`. Sólo lo piden las pantallas de la farmacia.
     */
    aproximado?: boolean;
  }) =>
    request<PaginaProductos>(
      `/productos/buscar${qs({
        q: params.q,
        limite: params.limite,
        offset: params.offset,
        soloHabilitados: params.soloHabilitados ? "true" : undefined,
        categoriaId: params.categoriaId ?? undefined,
        sucursalId: params.sucursalId ?? undefined,
        aproximado: params.aproximado ? "true" : undefined,
      })}`,
    ),
  /**
   * Las drogas, laboratorios y formas que ya están en las fichas del negocio,
   * para sugerirlas al cargar un medicamento (farmacia). El catálogo de una
   * farmacia viene paginado, así que la lista en memoria no alcanza.
   */
  sugerenciasFicha: () => request<SugerenciasFicha>("/productos/sugerencias-ficha"),
  /**
   * De qué lotes sale cada artículo del carrito en esa sucursal, en el orden
   * en que la venta los descuenta. Sin costos: lo lee quien cobra. Sólo
   * vuelven los que manejan lote.
   */
  lotesParaVender: (ids: number[], sucursalId: number) =>
    request<LotesDelArticulo[]>(
      `/productos/lotes-venta${qs({ ids: ids.join(","), sucursalId })}`,
    ),
  /** Cuánto hay en cada sucursal y dónde está. Sin costos: lo lee el mostrador. */
  existenciasProducto: (id: number) =>
    request<Existencia[]>(`/productos/${id}/existencias`),
  /** Dónde está en una sucursal. Vacío o null la borra: es opcional. */
  fijarUbicacionProducto: (id: number, almacenId: number, ubicacion: string | null) =>
    request<{ ubicacion: string | null }>(`/productos/${id}/ubicacion`, {
      method: "PUT",
      body: JSON.stringify({ almacenId, ubicacion }),
    }),
  /** Las ubicaciones que ya se usaron, para sugerirlas al escribir. */
  ubicacionesUsadas: (almacenId?: number) =>
    request<string[]>(`/productos/ubicaciones${qs({ almacenId })}`),
  crearProducto: (input: ProductoInput) =>
    request<Producto>("/productos", { method: "POST", body: JSON.stringify(input) }),
  actualizarProducto: (id: number, input: Partial<ProductoInput>) =>
    request<Producto>(`/productos/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  /** Baja lógica si el producto ya tiene historia (lo dice `archivado`). */
  eliminarProducto: (id: number) =>
    request<{ mensaje: string; archivado: boolean }>(`/productos/${id}`, { method: "DELETE" }),
  restaurarProducto: (id: number) =>
    request<{ mensaje: string }>(`/productos/${id}/restaurar`, { method: "POST" }),

  getCategorias: (esInsumo?: boolean) =>
    request<Categoria[]>(`/categorias${qs({ esInsumo })}`),
  crearCategoria: (input: { nombre: string; esInsumo?: boolean }) =>
    request<Categoria>("/categorias", { method: "POST", body: JSON.stringify(input) }),
  actualizarCategoria: (id: number, input: { nombre?: string; activo?: boolean }) =>
    request<Categoria>(`/categorias/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  eliminarCategoria: (id: number) =>
    request<{ mensaje: string }>(`/categorias/${id}`, { method: "DELETE" }),

  getUnidades: () => request<UnidadMedida[]>("/unidades-medida"),

  // ── Inventario ────────────────────────────────────────────────────────────
  /**
   * Los locales SIN números: id, nombre, tipo y si es el principal.
   *
   * Para los selectores de sucursal, que sólo necesitan nombres. `getAlmacenes`
   * devuelve además la valorización del inventario y el detalle de artículos —y
   * exige ser ADMIN/SUPERVISOR—, así que traía de más y, desde que el listado
   * completo pide rol, le respondía 403 a un cajero.
   */
  getSucursales: () => request<Almacen[]>("/almacenes/mias"),
  getAlmacenes: () => request<Almacen[]>("/almacenes"),
  /**
   * Hace de este almacén la sucursal principal: la que el backend usa cuando una
   * operación no dice de cuál se trata.
   */
  marcarAlmacenPrincipal: (id: number) =>
    request<{ mensaje: string }>(`/almacenes/${id}/principal`, {
      method: "PATCH",
    }),
  // ── Encargos (rubro farmacia) ───────────────────────────────────────────
  /** Sin filtro trae sólo lo que sigue abierto. */
  getEncargos: (
    params: { estado?: string; incluirCerrados?: boolean; sucursalId?: number | null } = {},
  ) =>
    request<ListaEncargos>(
      `/encargos${qs({
        estado: params.estado,
        incluirCerrados: params.incluirCerrados ? "true" : undefined,
        // Sin esto, el consolidado; quien es de un local ve siempre el suyo.
        sucursalId: params.sucursalId ?? undefined,
      })}`,
    ),
  crearEncargo: (input: EncargoInput) =>
    request<Encargo>("/encargos", { method: "POST", body: JSON.stringify(input) }),
  /** Mueve el encargo al paso siguiente, o lo cancela. */
  cambiarEstadoEncargo: (id: number, estado: string) =>
    request<Encargo>(`/encargos/${id}/estado`, {
      method: "POST",
      body: JSON.stringify({ estado }),
    }),
  /** Sólo se puede con lo que nunca avanzó; lo demás se cancela. */
  eliminarEncargo: (id: number) =>
    request<{ mensaje: string }>(`/encargos/${id}`, { method: "DELETE" }),

  // ── Lotes y vencimientos (rubro farmacia) ───────────────────────────────
  /**
   * El semáforo: qué vence y cuánta plata hay parada ahí.
   *
   * No hay alta de lotes a propósito — nacen al aprobar una entrada de
   * mercadería. Un lote que existe sin que haya entrado nada al depósito es un
   * número que después nadie puede explicar.
   */
  vencimientos: (params: { almacenId?: number; dias?: number } = {}) =>
    request<Vencimientos>(
      `/lotes/vencimientos${qs({ almacenId: params.almacenId, dias: params.dias })}`,
    ),
  /**
   * El libro de controlados de un período, en orden cronológico. `desde` y
   * `hasta` son días (AAAA-MM-DD) en la hora del negocio; `hasta` incluido.
   */
  libroControlados: (params: {
    desde?: string;
    hasta?: string;
    libro?: LibroControlados | null;
    almacenId?: number | null;
  }) =>
    request<AsientoControlado[]>(
      `/controlados${qs(
        rangoParaApi({
          desde: params.desde,
          hasta: params.hasta,
          libro: params.libro ?? undefined,
          almacenId: params.almacenId ?? undefined,
        }),
      )}`,
    ),
  /**
   * Qué pedir para cubrir los próximos `cobertura` días según lo vendido en
   * los últimos `dias`, con el stock mínimo como seguridad. Sin sucursal, el
   * negocio entero.
   */
  sugerenciaCompra: (params: {
    dias: number;
    cobertura: number;
    sucursalId?: number | null;
  }) =>
    request<SugerenciaCompra>(
      `/reportes/sugerencia-compra${qs({
        dias: params.dias,
        cobertura: params.cobertura,
        sucursalId: params.sucursalId ?? undefined,
      })}`,
    ),
  /**
   * Vencimientos y mermas: lo dado de baja y lo devuelto en el período
   * (días AAAA-MM-DD en la hora del negocio, `hasta` incluido), valuado al
   * costo del lote; y lo que está en riesgo hoy.
   */
  mermas: (params: { desde: string; hasta: string; sucursalId?: number | null }) =>
    request<ReporteMermas>(
      `/reportes/mermas${qs(
        rangoParaApi({
          desde: params.desde,
          hasta: params.hasta,
          sucursalId: params.sucursalId ?? undefined,
        }),
      )}`,
    ),
  /** Los lotes con saldo de un producto, en el orden en que se van a vender. */
  lotesDeProducto: (productoId: number, almacenId?: number) =>
    request<LoteConSaldo[]>(`/lotes/producto/${productoId}${qs({ almacenId })}`),

  /** Lo que los productos tienen distinto en esta sucursal (sólo excepciones). */
  getPreciosSucursal: (almacenId: number) =>
    request<PrecioSucursal[]>(`/almacenes/${almacenId}/precios`),
  fijarPrecioSucursal: (almacenId: number, input: PrecioSucursalInput) =>
    request<{ mensaje: string }>(`/almacenes/${almacenId}/precios`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  /** Saca la excepción: el producto vuelve al precio del catálogo. */
  quitarPrecioSucursal: (almacenId: number, productoId: number) =>
    request<{ mensaje: string }>(
      `/almacenes/${almacenId}/precios/${productoId}`,
      { method: "DELETE" },
    ),
  /** Bitácora de stock: el historial de todo lo que se movió. */
  getBitacoraStock: (params: {
    productoId?: number;
    almacenId?: number;
    desde?: string;
    hasta?: string;
    limite?: number;
  } = {}) => request<ApunteStock[]>(`/almacenes/bitacora${qs(params)}`),
  getAlmacen: (id: number) => request<Almacen>(`/almacenes/${id}`),
  crearAlmacen: (input: AlmacenInput) =>
    request<Almacen>("/almacenes", { method: "POST", body: JSON.stringify(input) }),
  actualizarAlmacen: (id: number, input: Partial<AlmacenInput>) =>
    request<Almacen>(`/almacenes/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  eliminarAlmacen: (id: number) =>
    request<{ mensaje: string }>(`/almacenes/${id}`, { method: "DELETE" }),

  /** El catálogo de insumos; con `eliminados`, la papelera. */
  /** Con `sucursalId`, el `stock` es el de ESE almacén y no la suma del negocio. */
  getInsumos: (eliminados?: boolean, sucursalId?: number | null) =>
    request<Insumo[]>(
      `/insumos${qs({
        // El backend compara el texto `=== 'true'`: con `1` daba el activo.
        eliminados: eliminados ? "true" : undefined,
        sucursalId: sucursalId ?? undefined,
      })}`,
    ),
  /**
   * A cuánto llegó este artículo en cada compra. Vale también para insumos: son
   * Producto con esInsumo=true y comparten endpoint.
   */
  historialCostos: (id: number) => request<HistorialCostos>(`/productos/${id}/costos`),
  restaurarInsumo: (id: number) =>
    request<{ mensaje: string }>(`/insumos/${id}/restaurar`, { method: "POST" }),
  crearInsumo: (input: InsumoInput) =>
    request<Insumo>("/insumos", { method: "POST", body: JSON.stringify(input) }),
  actualizarInsumo: (id: number, input: Partial<InsumoInput>) =>
    request<Insumo>(`/insumos/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  eliminarInsumo: (id: number) =>
    request<{ mensaje: string }>(`/insumos/${id}`, { method: "DELETE" }),
  /**
   * Lo invertido en insumos en el período: el total, cuántas compras y cuánto
   * de cada uno. Días `yyyy-MM-dd` con `hasta` EXCLUSIVO, como el mes de
   * Gastos (del 1 al 1 del siguiente): viajan como la medianoche LOCAL
   * (`periodoParaApi`). Con el día pelado el backend toma la medianoche de UTC
   * (el error que tuvo Gastos), y una compra registrada sin fecha a las 21:00
   * del último día del mes —la 01:00 del 1 en UTC— caería en el siguiente.
   *
   * Un backend anterior no lo tiene (la ruta cae en `GET /insumos/:id` y
   * responde 400): quien lo pide sigue sin lo invertido.
   */
  getComprasInsumos: (params: { desde: string; hasta: string; sucursalId?: number | null }) =>
    request<ComprasInsumos>(
      `/insumos/compras${qs(
        periodoParaApi({
          desde: params.desde,
          hasta: params.hasta,
          sucursalId: params.sucursalId ?? undefined,
        }),
      )}`,
    ),

  /**
   * Con `sucursalId`, sólo los de ese local (por origen O destino). Sin
   * `rango`, los últimos 200 (el tope del backend); con `rango` (ISO con su
   * offset, `hasta` exclusivo), TODOS los de ese período: un día anterior a
   * esos 200 decía "no hay movimientos" aunque los hubiera
   * (BUG-insumos-movimientos-2). Un backend que todavía no lo entiende lo
   * ignora y devuelve lo de siempre.
   */
  getMovimientos: (sucursalId?: number | null, rango?: { desde?: string; hasta?: string }) =>
    request<Movimiento[]>(
      `/movimientos${qs({ sucursalId: sucursalId ?? undefined, desde: rango?.desde, hasta: rango?.hasta })}`,
    ),
  getMovimiento: (id: number) => request<Movimiento>(`/movimientos/${id}`),

  // ── Proveedores (farmacia) ──
  /** Los proveedores con lo que se les compró en el período (días AAAA-MM-DD). */
  proveedores: (
    params: { desde?: string; hasta?: string; inactivos?: boolean; sucursalId?: number | null } = {},
  ) =>
    request<ProveedorConCompras[]>(
      `/proveedores${qs({
        ...rangoParaApi({
          desde: params.desde,
          hasta: params.hasta,
          inactivos: params.inactivos ? "true" : undefined,
        }),
        // El proveedor es del negocio; la sucursal sólo acota las COMPRAS que se suman.
        sucursalId: params.sucursalId ?? undefined,
      })}`,
    ),
  proveedor: (
    id: number,
    params: { desde?: string; hasta?: string; sucursalId?: number | null } = {},
  ) =>
    request<ProveedorDetalle>(
      `/proveedores/${id}${qs({
        ...rangoParaApi({ desde: params.desde, hasta: params.hasta }),
        sucursalId: params.sucursalId ?? undefined,
      })}`,
    ),
  /** Si el nombre ya existe (sin importar mayúsculas ni tildes), el servidor lo rechaza. */
  crearProveedor: (input: ProveedorInput) =>
    request<Proveedor>("/proveedores", { method: "POST", body: JSON.stringify(input) }),
  actualizarProveedor: (id: number, input: Partial<ProveedorInput> & { activo?: boolean }) =>
    request<Proveedor>(`/proveedores/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  /** Baja lógica: sus ingresos viejos siguen diciendo a quién se le compró. */
  darDeBajaProveedor: (id: number) =>
    request<Proveedor>(`/proveedores/${id}`, { method: "DELETE" }),
  /** Productos e insumos juntos, con su stock en el almacén indicado. */
  getArticulosMovimiento: (almacenId?: number) =>
    request<ArticuloMovimiento[]>(`/movimientos/articulos${qs({ almacenId })}`),
  crearMovimiento: (input: MovimientoInput) =>
    request<Movimiento>("/movimientos", { method: "POST", body: JSON.stringify(input) }),
  /**
   * Carga desde Excel (farmacia): una tanda de medicamentos con sus lotes. Con
   * `soloRevisar` dice qué pasaría con cada uno sin escribir nada.
   */
  importarMedicamentos: (input: ImportarMedicamentosInput) =>
    request<RespuestaImportacion>("/importacion/medicamentos", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  actualizarMovimiento: (id: number, input: Partial<MovimientoInput>) =>
    request<Movimiento>(`/movimientos/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  agregarDetalleMovimiento: (id: number, input: DetalleMovimientoInput) =>
    request<DetalleMovimiento>(`/movimientos/${id}/detalles`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  actualizarDetalleMovimiento: (detId: number, input: Partial<DetalleMovimientoInput>) =>
    request<DetalleMovimiento>(`/movimientos/detalles/${detId}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  eliminarDetalleMovimiento: (detId: number) =>
    request<{ mensaje: string }>(`/movimientos/detalles/${detId}`, { method: "DELETE" }),
  /** Aprobar es lo que realmente mueve el stock. */
  aprobarMovimiento: (id: number) =>
    request<Movimiento>(`/movimientos/${id}/aprobar`, { method: "POST" }),
  anularMovimiento: (id: number) =>
    request<Movimiento>(`/movimientos/${id}/anular`, { method: "POST" }),
  eliminarMovimiento: (id: number) =>
    request<{ mensaje: string }>(`/movimientos/${id}`, { method: "DELETE" }),

  getDashboard: (sucursalId?: number | null) =>
    request<Dashboard>(`/dashboard${qs({ sucursalId: sucursalId ?? undefined })}`),

  // ── Configuración › Inventario y stock (vender sin stock, 09-nov) ─────────
  controlStock: () => request<EstadoControlStock>("/control-stock"),
  /** Apagar el control: se vende sin mirar el stock. */
  venderSinStock: () =>
    request<EstadoControlStock>("/control-stock", {
      method: "PATCH",
      body: JSON.stringify({ controlaStock: false }),
    }),
  /**
   * Prenderlo con lo contado en un local: el backend lo fija con un ajuste
   * aprobado y pone en 0 lo que quedó en negativo sin contar.
   */
  controlarStock: (almacenId: number, conteo: LineaConteo[]) =>
    request<EstadoControlStock & { contados: number; puestosEnCero: number }>("/control-stock", {
      method: "PATCH",
      body: JSON.stringify({ controlaStock: true, almacenId, conteo }),
    }),

  // ── Configuración › Punto de venta (16-nov) ───────────────────────────────
  /**
   * Cómo se ve y cómo cobra el POS. Crudo: se lee con `normalizarConfigPos`,
   * que completa con lo de fábrica lo que no venga.
   */
  configPos: () => request<Partial<ConfigPos>>("/pos/config"),
  /** Cambia sólo lo que se manda (`negocio.configurar`) y devuelve la configuración entera. */
  guardarConfigPos: (cambios: Partial<ConfigPos>) =>
    request<Partial<ConfigPos>>("/pos/config", {
      method: "PATCH",
      body: JSON.stringify(cambios),
    }),
  /**
   * Lo propio de cada cajero (18-nov): lo que ve él, encima de lo del negocio.
   * Crudo: se lee con `normalizarMiConfigPos`. Quien tiene `negocio.configurar`
   * recibe la del negocio con `esDelNegocio` y no puede cambiarla por acá.
   */
  miConfigPos: () => request<unknown>("/pos/config/mia"),
  /** Parcial: un valor queda suyo y `null` vuelve ese campo a lo del negocio. Devuelve `MiConfigPos`. */
  guardarMiConfigPos: (cambios: CambiosMiConfigPos) =>
    request<unknown>("/pos/config/mia", {
      method: "PATCH",
      body: JSON.stringify(cambios),
    }),
  /** Borra todo lo propio: el cajero vuelve a ver lo que eligió el negocio. Devuelve `MiConfigPos`. */
  borrarMiConfigPos: () => request<unknown>("/pos/config/mia", { method: "DELETE" }),

  // ── Conteo por categoría (17-nov) ──────────────────────────────────────────
  /** El ajuste de Configuración (`negocio.configurar`); trae las categorías elegidas aunque esté apagado. */
  configConteo: () => request<ConfigConteo>("/conteo/config"),
  /** Parcial: lo que se manda es lo que cambia. Prender sin categorías da 400. */
  cambiarConfigConteo: (cambio: { activo?: boolean; nombre?: string | null; categoriaIds?: number[] }) =>
    request<ConfigConteo>("/conteo/config", { method: "PATCH", body: JSON.stringify(cambio) }),
  /** Cuántos quedan de cada categoría en una sucursal (`caja.operar`): lo que ve el cajero al abrir. */
  estadoConteo: (sucursalId?: number | null) =>
    request<EstadoConteoSucursal>(`/conteo${qs({ sucursalId: sucursalId ?? undefined })}`),
  /** Suma al conteo de una sucursal (`caja.ver_todas`) y devuelve el estado ya con lo repuesto. */
  reponerConteo: (input: { sucursalId?: number | null; lineas: { categoriaId: number; cantidad: number }[] }) =>
    request<EstadoConteoSucursal>("/conteo/reponer", {
      method: "POST",
      body: JSON.stringify({
        ...(input.sucursalId != null ? { sucursalId: input.sucursalId } : {}),
        lineas: input.lineas,
      }),
    }),
  /** Fija cuántos HAY en una sucursal (`caja.ver_todas`): sólo las categorías que cambian. */
  corregirConteo: (input: { sucursalId?: number | null; lineas: { categoriaId: number; cantidad: number }[] }) =>
    request<EstadoConteoSucursal>("/conteo/corregir", {
      method: "POST",
      body: JSON.stringify({
        ...(input.sucursalId != null ? { sucursalId: input.sucursalId } : {}),
        lineas: input.lineas,
      }),
    }),
  // ── Comida que sobró (1-ene-2027) ──────────────────────────────────────────
  /** El ajuste de Configuración › Caja (`negocio.configurar`). */
  configSobras: () => request<ConfigSobras>("/sobras/config"),
  /** Parcial. Prenderlo sin lista da 400. */
  cambiarConfigSobras: (cambio: Partial<ConfigSobras>) =>
    request<ConfigSobras>("/sobras/config", { method: "PATCH", body: JSON.stringify(cambio) }),
  /**
   * TODO lo que sobró en el turno de una caja: reemplaza lo anotado. El cajero,
   * la suya y abierta; con `caja.ver_todas`, cualquiera de su local, también cerrada.
   */
  anotarSobras: (cajaId: number, items: RenglonSobra[]) =>
    request<SobrasDeCaja>(`/caja/${cajaId}/sobras`, { method: "PUT", body: JSON.stringify({ items }) }),
  /** «Productos vendidos» del turno que mira la Supervisión: lo mismo que el del cierre. */
  productosDelTurnoSupervision: (cajaId: number, soloCaja = false) =>
    // Sin `soloCaja`, como siempre (el local en la ventana del turno). Con él, sólo
    // lo cobrado en esa caja: con dos cajas superpuestas, la de una no es la de la otra.
    request<ReporteCierreProductos>(`/supervision/turno/${cajaId}/productos${soloCaja ? "?soloCaja=true" : ""}`),

  // ── Recetas y costo por plato (27-nov) ─────────────────────────────────────
  /** El ajuste de Configuración › Inventario y stock (`negocio.configurar`). */
  configRecetas: () => request<ConfigRecetas>("/recetas-plato/config"),
  /** Parcial: lo que se manda es lo que cambia. Prenderlas fuera del restaurante da 400. Devuelve la configuración entera. */
  cambiarConfigRecetas: (cambio: CambioConfigRecetas) =>
    request<ConfigRecetas>("/recetas-plato/config", { method: "PATCH", body: JSON.stringify(cambio) }),

  // ── Productos con agregados (toppings, PLAN-AGREGADOS §7) ──────────────────
  /** El ajuste de Configuración; pide `negocio.configurar`, como el del stock. */
  configAgregados: () => request<ConfigAgregados>("/agregados/config"),
  /** Parcial (§8.1): el interruptor general y/o dónde se usan, con el mismo permiso. */
  cambiarConfigAgregados: (cambio: CambioConfigAgregados) =>
    request<ConfigAgregados>("/agregados/config", {
      method: "PATCH",
      body: JSON.stringify(cambio),
    }),
  cambiarUsaAgregados: (usaAgregados: boolean) =>
    request<ConfigAgregados>("/agregados/config", {
      method: "PATCH",
      body: JSON.stringify({ usaAgregados }),
    }),
  /** Lo que el POS necesita para dibujar la hoja; con el ajuste apagado viene vacío. */
  catalogoAgregados: (sucursalId?: number | null) =>
    request<CatalogoAgregados>(`/agregados/catalogo${qs({ sucursalId: sucursalId ?? undefined })}`),
  /** Inventario → «Agregados» (`catalogo.editar`); con el ajuste apagado el backend da 403. */
  getGruposAgregados: () => request<GrupoAgregados[]>("/agregados/grupos"),
  crearGrupoAgregados: (input: GuardarGrupoInput) =>
    request<GrupoAgregados>("/agregados/grupos", { method: "POST", body: JSON.stringify(input) }),
  actualizarGrupoAgregados: (id: number, input: GuardarGrupoInput) =>
    request<GrupoAgregados>(`/agregados/grupos/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  eliminarGrupoAgregados: (id: number) =>
    request<{ mensaje?: string }>(`/agregados/grupos/${id}`, { method: "DELETE" }),

  // ── Caja ──────────────────────────────────────────────────────────────────
  getFormasPago: () => request<FormaPago[]>("/formas-pago"),
  // ── QR del banco en la caja (PLAN-QR-AUTOMATICO) ──
  /** ¿El negocio cobra la caja con el QR del banco? Lo decide su cuenta del banco. */
  cobroQrDisponible: () => request<{ automatico: boolean }>("/cobros-qr/disponible"),
  /** Abre un QR por el monto exacto. Vence a los 10 minutos. */
  crearCobroQr: (monto: number) =>
    request<{ id: number; monto: number; venceEn: string; imagenQr: string }>("/cobros-qr", {
      method: "POST",
      body: JSON.stringify({ monto }),
    }),
  estadoCobroQr: (id: number) => request<CobroQrEstado>(`/cobros-qr/${id}`),
  /** Le pregunta al banco ahora, sin esperar su aviso. */
  verificarCobroQr: (id: number) => request<CobroQrEstado>(`/cobros-qr/${id}/verificar`, { method: "POST" }),
  anularCobroQr: (id: number) => request<CobroQrEstado>(`/cobros-qr/${id}/anular`, { method: "POST" }),
  /** Devuelve `{ caja: null }` cuando el usuario no tiene turno abierto. */
  cajaActual: () => request<{ caja: Caja | null }>("/caja/actual"),
  /**
   * Todas las cajas abiertas del usuario, una por sucursal (13-nov): el admin
   * de una organización puede tener una en cada local. Sirve para el selector
   * de sede del POS y para avisar al cerrar sesión.
   */
  cajasAbiertas: () => request<{ cajas: CajaAbierta[] }>("/caja/abiertas"),
  /**
   * Las cajas abiertas de UNA sucursal, de cualquier usuario: con ellas el
   * mesero elige a cuál va la cuenta de la mesa que cobra cuando hay varias.
   */
  cajasDelLocal: (sucursalId: number) =>
    request<{ cajas: CajaDelLocal[] }>(`/caja/del-local${qs({ sucursalId })}`),
  /** `almacenId` sólo lo manda un usuario de organización: al resto el backend
   *  se lo rechaza porque trabaja en su sucursal asignada. */
  abrirCaja: (input: {
    montoApertura: number;
    descripcion?: string;
    almacenId?: number;
    /** Conteo por categoría: sólo las filas que el cajero cambió (ver `lineasCambiadas`). */
    conteoCategorias?: { categoriaId: number; cantidad: number }[];
  }) =>
    request<Caja>("/caja/abrir", { method: "POST", body: JSON.stringify(input) }),
  resumenCaja: (id: number) => request<ResumenCaja>(`/caja/${id}/resumen`),
  /**
   * `esperadoVisto` (billar, 25-oct): el esperado que mostró la pantalla. Si el
   * administrador movió la caja mientras se contaba, el backend contesta 409
   * ESPERADO_CAMBIO con el número nuevo en vez de guardar otra diferencia.
   */
  cerrarCaja: (
    id: number,
    input: {
      montoCierre: number;
      notaCierre?: string;
      esperadoVisto?: number;
      /**
       * Lo que este equipo declara del turno (12-nov, como Android): cuántas
       * ventas le quedan sin subir y la clave de cada venta que registró en la
       * caja. Con alguna sin llegar, el servidor frena el cierre (409
       * VENTAS_SIN_SUBIR / VENTAS_SIN_CONFIRMAR). Un backend anterior los
       * ignora y cierra como siempre. Ver `lib/offline/turno.ts`.
       */
      pendientesEnEquipo?: number;
      ventasDelEquipo?: string[];
    },
  ) => request<Caja>(`/caja/${id}/cerrar`, { method: "POST", body: JSON.stringify(input) }),
  /**
   * El latido del equipo que trabaja la caja (12-nov): cuántas ventas tiene
   * sin subir y cuándo cobró la última, para que Supervisión diga «En línea» o
   * «Sin señal» de la caja de la web igual que de la del APK. `cerrada: true`
   * = la caja ya la cerraron desde otro lado. Ver `lib/offline/turno.ts`.
   */
  latidoCaja: (id: number, input: { pendientes: number; ultimaVentaEnEquipoEn?: string }) =>
    request<{ ok: boolean; cerrada?: boolean; ahora?: number }>(`/caja/${id}/latido`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  getMovimientosCaja: (id: number) => request<MovimientoCaja[]>(`/caja/${id}/movimientos`),
  /** Sólo ADMIN y SUPERVISOR: el backend lo exige con RolesGuard. */
  crearMovimientoCaja: (
    id: number,
    input: {
      tipo: "INGRESO" | "EGRESO";
      monto: number;
      descripcion: string;
      /** Billar: el motivo (la cena, un gasto, un retiro…), que le dice al Estado de resultado qué es la plata. */
      origen?: CodigoMotivoEfectivo;
      /** Reparto entre socios: qué socio retira. Sólo con el motivo Retiro; el servidor crea su retiro en la misma operación. */
      socioId?: number;
      /**
       * Billar (Kevin, 13-dic): a quién se le paga y cuánto. Sólo con el motivo
       * Sueldo. `monto` tiene que ser sueldo + horas extra × valor de la hora:
       * el servidor lo recalcula y, si el valor cambió, contesta 409
       * `SUELDO_CAMBIO`.
       */
      sueldo?: {
        personalId: number;
        sueldoBs: number;
        horasExtra: number;
        /** El precio de la hora extra, sólo si se cambió el de su ficha para este pago. */
        valorHoraExtraBs?: number;
        /** Quien gana por hora: cuántas y a cuánto. `sueldoBs` es esa cuenta. */
        horas?: number;
        tarifaBs?: number;
      };
    },
  ) =>
    request<MovimientoCaja>(`/caja/${id}/movimientos`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  /**
   * Billar: anula un movimiento con motivo con la caja abierta (deja el
   * contrario, no borra). Hasta el 25-oct sólo la cena.
   */
  anularMovimientoCaja: (cajaId: number, movimientoId: number) =>
    request<MovimientoCaja>(`/caja/${cajaId}/movimientos/${movimientoId}/anular`, {
      method: "POST",
    }),

  // ── Ventas ────────────────────────────────────────────────────────────────
  /**
   * Con `almacenId` en el cuerpo (el POS lo pone cuando el admin elige entre
   * varias cajas), la cabecera de la sede es ESA y no la activa de ahora: la
   * cola sin conexión sube la venta tiempo después y la sede elegida puede
   * ser otra.
   */
  crearVenta: (input: VentaInput) =>
    request<Venta>("/ventas", {
      method: "POST",
      body: JSON.stringify(input),
      ...(input.almacenId != null ? { headers: cabeceraSede(input.almacenId) } : {}),
    }),
  getVentas: (cajaId?: number) => request<Venta[]>(`/ventas${qs({ cajaId })}`),
  getVenta: (id: number) => request<Venta>(`/ventas/${id}`),
  anularVenta: (id: number, input: AnularVentaInput = {}) =>
    request<Venta>(`/ventas/${id}/anular`, { method: "POST", body: JSON.stringify(input) }),
  /**
   * Cambia los productos de una venta ya cobrada (misma venta, mismo
   * comprobante) y cobra o devuelve la diferencia. Con PIN y motivo, siempre.
   */
  modificarVenta: (id: number, input: ModificarVentaInput) =>
    request<Venta>(`/ventas/${id}/modificar`, { method: "POST", body: JSON.stringify(input) }),
  // ── Pedidos de Yango y PedidosYa (PLAN-PEDIDOS-PLATAFORMA §4.1) ──────────
  // No son ventas: no tocan la caja. Con `almacenId` la sucursal viaja
  // también en la cabecera, como `crearVenta`: la cola sin señal lo sube
  // tiempo después y la sede activa de ese momento puede ser otra.
  crearPedidoPlataforma: (input: PedidoPlataformaInput) =>
    request<PedidoPlataforma>("/pedidos-plataforma", {
      method: "POST",
      body: JSON.stringify(input),
      ...(input.almacenId != null ? { headers: cabeceraSede(input.almacenId) } : {}),
    }),
  /** `periodo` 0 = el período de liquidación en curso; -1 = el anterior… hasta -60. */
  reportePedidosPlataforma: (p: { plataforma: Plataforma; periodo: number; almacenId?: number | null }) =>
    request<ReportePedidosPlataforma>(`/pedidos-plataforma/reporte${qs(p)}`),
  anularPedidoPlataforma: (id: number, input: AnularPedidoPlataformaInput) =>
    request<PedidoPlataforma>(`/pedidos-plataforma/${id}/anular`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  /** Los de hoy (hora de Bolivia) que cargó este usuario, del más nuevo al más viejo. */
  pedidosPlataformaDelTurno: () =>
    request<{ pedidos: PedidoPlataforma[] }>("/pedidos-plataforma/del-turno"),
  /**
   * Los pedidos de una caja, anulados incluidos, del más nuevo al más viejo
   * (§10.2): se mezclan con las ventas en «Ventas del turno». Pide
   * `plataformas.registrar` y una feature de plataforma prendida (si no, 403).
   */
  pedidosPlataformaDeLaCaja: (cajaId: number) =>
    request<{ pedidos: PedidoPlataforma[] }>(`/pedidos-plataforma/de-la-caja/${cajaId}`),
  getRepartidores: () => request<Repartidor[]>("/ventas/repartidores"),
  /** Un REPARTIDOR ve sólo los suyos; cajera y encargado ven todos. */
  getPedidosPendientes: () => request<Venta[]>("/ventas/pendientes"),
  getMisEntregas: () => request<Venta[]>("/ventas/mis-entregas"),
  /** Sin pagos si el pedido ya venía prepagado en caja. */
  entregarPedido: (id: number, pagos?: PagoEntrega[]) =>
    request<Venta>(`/ventas/${id}/entregar`, {
      method: "POST",
      body: JSON.stringify(pagos?.length ? { pagos } : {}),
    }),
  cancelarPedido: (id: number) =>
    request<Venta>(`/ventas/${id}/cancelar`, { method: "POST" }),
  /**
   * «No se pudo entregar» (20-nov): el repartidor ya no cancela; avisa con un
   * motivo y el pedido queda en espera de la caja. Devuelve el recibo.
   */
  noEntregado: (id: number, body: { motivo: MotivoEntregaFallida; nota?: string }) =>
    request<Venta>(`/ventas/${id}/no-entregado`, { method: "POST", body: JSON.stringify(body) }),
  /** La caja decide que el mismo repartidor lo vuelva a intentar (`delivery.asignar`). */
  reintentarEntrega: (id: number) =>
    request<Venta>(`/ventas/${id}/reintentar-entrega`, { method: "POST" }),
  /**
   * Agregar o cambiar el pin de un delivery pendiente (20-nov): la cajera lo
   * marca después, cuando el cliente manda su ubicación por WhatsApp.
   */
  ubicacionDeVenta: (id: number, u: { latitud: number; longitud: number; precisionM?: number }) =>
    request<Venta>(`/ventas/${id}/ubicacion`, { method: "PATCH", body: JSON.stringify(u) }),
  /**
   * Lo que llevó el repartidor por día (20-nov): «Mi día › Semana». Sin
   * `repartidorId`, el backend le da a cada repartidor lo suyo.
   */
  historialReparto: (params: { desde: string; hasta: string; repartidorId?: number }) =>
    request<unknown>(`/reparto/historial${qs(params)}`),
  /** La caja se lo pasa a otro repartidor; también saca el pedido de la espera. */
  reasignarPedido: (id: number, repartidorId: number) =>
    request<Venta>(`/ventas/${id}/reasignar`, { method: "POST", body: JSON.stringify({ repartidorId }) }),

  // ── Créditos (fiado) ──────────────────────────────────────────────────────
  /** `sucursalId` acota a lo fiado por ese local. */
  getCreditos: (
    params: {
      filtro?: FiltroCredito;
      q?: string;
      clienteId?: number;
      sucursalId?: number | null;
    } = {},
  ) =>
    request<Credito[]>(`/creditos${qs(params)}`),
  getCredito: (id: number) => request<Credito>(`/creditos/${id}`),
  /** Con `sucursalId`, el saldo del cliente es lo que le debe A ESE local. */
  getClientesCredito: (sucursalId?: number | null) =>
    request<ClienteCredito[]>(`/creditos/clientes${qs({ sucursalId: sucursalId ?? undefined })}`),
  /**
   * Techo de deuda del cliente. `null` explícito = sacarle el límite, y por eso
   * el body lo manda siempre (omitirlo y mandar null son cosas distintas).
   */
  actualizarLimiteCredito: (clienteId: number, limiteCredito: number | null) =>
    request<ClienteCredito>(`/creditos/clientes/${clienteId}/limite`, {
      method: "PATCH",
      body: JSON.stringify({ limiteCredito }),
    }),
  getResumenCreditos: () => request<Record<string, unknown>>("/creditos/resumen"),
  /** La caja donde entra el abono la resuelve el backend (la del cobrador). */
  registrarAbono: (id: number, input: AbonoInput) =>
    request<Credito>(`/creditos/${id}/abonos`, { method: "POST", body: JSON.stringify(input) }),

  // ── Gastos operativos ─────────────────────────────────────────────────────
  //
  // `sucursalId` acota al local; omitido, el consolidado del negocio. A quien
  // esta atado a una sucursal el backend le fuerza la suya, mande lo que mande.

  /** El hero: total, pagado y pendiente del periodo. Viaja aparte de la lista
   *  porque es del periodo entero y no cambia con la pestana. */
  //  El mes se corta en la medianoche LOCAL (`periodoParaApi`): con el día
  //  pelado el backend tomaba la de UTC, y "Sobre las ventas" sumaba la noche
  //  del último día del mes anterior y dejaba afuera la del último de éste.
  //  `sinSucursal: true` = sólo los gastos GENERALES del negocio (los que no son
  //  de ningún local; PLAN-SUCURSAL-TOTAL §9.1). Gana sobre `sucursalId` y sólo
  //  vale para la organización. `false`/omitido no viaja: la ruta queda como era.
  getResumenGastos: (params: {
    desde: string;
    hasta: string;
    sucursalId?: number | null;
    sinSucursal?: boolean;
  }) =>
    request<ResumenGastos>(
      `/gastos/resumen${qs(periodoParaApi({ ...params, sinSucursal: params.sinSucursal || undefined }))}`,
    ),

  getGastos: (
    params: {
      desde: string;
      hasta: string;
      filtro?: FiltroGasto;
      q?: string;
      categoria?: string;
      sucursalId?: number | null;
      sinSucursal?: boolean;
    },
  ) => request<Gasto[]>(`/gastos${qs(periodoParaApi({ ...params, sinSucursal: params.sinSucursal || undefined }))}`),

  crearGasto: (input: GastoInput) =>
    request<Gasto>("/gastos", { method: "POST", body: JSON.stringify(input) }),

  /** El PATCH corrige lo que el gasto DICE (concepto, categoria, monto). Lo
   *  que SALIO se corrige con un pago o deshaciendolo: `pagado` es la suma de
   *  los pagos registrados y pisarlo lo separaria de su historial. */
  actualizarGasto: (id: number, input: GastoInput) =>
    request<Gasto>(`/gastos/${id}`, { method: "PATCH", body: JSON.stringify(input) }),

  /** `monto` omitido = saldar lo que falte. Se manda asi y no el numero del
   *  saldo: entre que se abrio la pantalla y se confirma pudo entrar otro pago,
   *  y el saldo viejo lo sobrepagaria. */
  pagarGasto: (id: number, input: PagoGastoInput) =>
    request<Gasto>(`/gastos/${id}/pagos`, {
      method: "POST",
      body: JSON.stringify(input),
    }),

  /** Deshace el ULTIMO pago. Es lo que arregla haberlo cargado por error. */
  deshacerUltimoPagoGasto: (id: number) =>
    request<Gasto>(`/gastos/${id}/pagos/ultimo`, { method: "DELETE" }),

  eliminarGasto: (id: number) =>
    request<{ mensaje: string }>(`/gastos/${id}`, { method: "DELETE" }),

  // Categorias: el pack base (24) vive en el backend y NO se siembra por
  // negocio; esta lista mezcla el pack con lo que el negocio cambio o invento.
  getCategoriasGasto: () => request<CategoriaGasto[]>("/gastos/categorias"),
  crearCategoriaGasto: (input: {
    nombre: string;
    tipoCosto?: TipoCostoGasto;
  }) =>
    request<CategoriaGasto>("/gastos/categorias", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  /** Renombrar una, o corregirle el fijo/variable. Vale tambien para las del
   *  pack: casi todo lo que carga un negocio nuevo es del pack, y el punto de
   *  equilibrio divide justo por esa linea. */
  actualizarCategoriaGasto: (
    codigo: string,
    input: { nombre?: string; tipoCosto?: TipoCostoGasto; activa?: boolean },
  ) =>
    request<CategoriaGasto>(`/gastos/categorias/${encodeURIComponent(codigo)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  eliminarCategoriaGasto: (codigo: string) =>
    request<{ mensaje: string }>(
      `/gastos/categorias/${encodeURIComponent(codigo)}`,
      { method: "DELETE" },
    ),

  // Gastos automaticos (las plantillas): la regla que crea el gasto sola.
  //  `sinSucursal`: sólo las reglas generales del negocio (ver `getGastos`).
  getPlantillasGasto: (sucursalId?: number | null, sinSucursal?: boolean) =>
    request<PlantillaGasto[]>(
      `/gastos/plantillas${qs({
        sucursalId: sucursalId ?? undefined,
        sinSucursal: sinSucursal || undefined,
      })}`,
    ),
  crearPlantillaGasto: (input: PlantillaGastoInput) =>
    request<PlantillaGasto>("/gastos/plantillas", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  actualizarPlantillaGasto: (id: number, input: PlantillaGastoInput) =>
    request<PlantillaGasto>(`/gastos/plantillas/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  /** Pausar no borra: la regla se conserva con su historial. `motivoPausa`
   *  es lo que despues explica por que esa regla esta apagada. */
  cambiarEstadoPlantillaGasto: (
    id: number,
    input: { activa: boolean; motivoPausa?: string | null },
  ) =>
    request<PlantillaGasto>(`/gastos/plantillas/${id}/estado`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  eliminarPlantillaGasto: (id: number) =>
    request<{ mensaje: string }>(`/gastos/plantillas/${id}`, {
      method: "DELETE",
    }),

  // ── Usuarios ──────────────────────────────────────────────────────────────
  getUsuarios: () => request<Usuario[]>("/usuarios"),
  /** Uno solo (`usuarios.administrar`): «Primeros pasos» mira si el administrador ya tiene PIN. */
  getUsuario: (id: number) => request<Usuario>(`/usuarios/${id}`),
  crearUsuario: (input: CrearUsuarioInput) =>
    request<Usuario>("/usuarios", { method: "POST", body: JSON.stringify(input) }),
  actualizarUsuario: (id: number, input: ActualizarUsuarioInput) =>
    request<Usuario>(`/usuarios/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  cambiarPassword: (id: number, password: string) =>
    request<{ mensaje: string }>(`/usuarios/${id}/password`, {
      method: "PATCH",
      body: JSON.stringify({ password }),
    }),
  /**
   * Cualquiera cambia SU clave, con la actual (API-12). La de otro la cambia
   * quien administra usuarios, sin la actual (`cambiarPassword`).
   */
  cambiarMiPassword: (actual: string, nueva: string) =>
    request<unknown>("/usuarios/me/password", {
      method: "PATCH",
      body: JSON.stringify({ actual, nueva }),
    }),
  /** Le saca la autorización: sin PIN no anula ni fía de más. Sólo el ADMIN. */
  quitarPin: (id: number) =>
    request<{ mensaje: string }>(`/usuarios/${id}/pin`, { method: "DELETE" }),
  cambiarPin: (id: number, pin: string) =>
    request<{ mensaje: string }>(`/usuarios/${id}/pin`, {
      method: "PATCH",
      body: JSON.stringify({ pin }),
    }),
  /** El límite de usuarios del plan, para avisar antes de abrir el alta. */
  getCupoUsuarios: () => request<CupoUsuarios>("/usuarios/cupo"),
  /** Sólo una cuenta sin historial; con historial es 409 USUARIO_CON_HISTORIAL (se desactiva). */
  eliminarUsuario: (id: number) => request<{ mensaje: string }>(`/usuarios/${id}`, { method: "DELETE" }),
  cambiarEstadoUsuario: (id: number, activo: boolean) =>
    request<Usuario>(`/usuarios/${id}/estado`, {
      method: "PATCH",
      body: JSON.stringify({ activo }),
    }),

  // ── Reportes ──────────────────────────────────────────────────────────────
  // Todos aceptan ?desde&hasta en ISO; sin ellos el backend usa 7 días.
  reporte: <T = unknown>(nombre: string, rango: RangoReporte = {}, extra = {}) =>
    request<T>(`/reportes/${nombre}${qs({ ...rangoParaApi(rango), ...extra })}`),

  // ── Salón ─────────────────────────────────────────────────────────────────
  // El panel del mesero. `clienteRequestId` viaja en abrir y en comanda porque
  // el backend las dedupe: si el POST llegó pero la respuesta se perdió, el
  // reintento devuelve lo que ya existe en vez de duplicarlo — una comanda
  // repetida es un pedido que la cocina hace dos veces.
  // `sucursalId`: el local del salón que se mira (sólo lo respeta el usuario de
  // organización; al de un local el backend le fuerza el suyo). Sin él, igual
  // que siempre: el consolidado, o el propio.
  salon: (sucursalId?: number | null) => request<Salon>(`/salon${qs({ sucursalId })}`),
  mesa: (id: number) => request<Mesa>(`/salon/mesas/${id}`),
  /** La carta del mesero: el catálogo con el stock ya comprometido por las mesas. */
  cartaSalon: (sucursalId?: number | null) =>
    request<Producto[]>(`/salon/carta${qs({ sucursalId })}`),
  turnoMesero: () => request<TurnoMesero>("/salon/turno"),
  /**
   * Una mesa ya cobrada del turno, para volver a darle el recibo al cliente.
   * `mesa(id)` no sirve: la mesa ya se levantó y devuelve la gente de AHORA.
   */
  mesaCerrada: (sesionId: number) => request<Mesa>(`/salon/turno/mesas/${sesionId}`),
  cerrarTurnoMesero: () =>
    request<TurnoMesero>("/salon/turno/cerrar", { method: "POST" }),

  abrirMesa: (
    id: number,
    input: {
      comensales: number;
      referencia?: string;
      clienteRequestId?: string;
    },
  ) =>
    request<Mesa>(`/salon/mesas/${id}/abrir`, {
      method: "POST",
      body: JSON.stringify(input),
    }),

  /** Manda la mesa a caja. No cobra: el mesero no cobra. */
  pedirCuentaMesa: (id: number) =>
    request<Mesa>(`/salon/mesas/${id}/cuenta`, { method: "POST" }),
  liberarMesa: (id: number) =>
    request<Mesa>(`/salon/mesas/${id}/liberar`, { method: "POST" }),

  crearComanda: (
    id: number,
    input: {
      items: { productoId: number; cantidad: number; nota?: string; paraLlevar?: boolean }[];
      clienteRequestId?: string;
    },
  ) =>
    request<Mesa>(`/salon/mesas/${id}/comandas`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  marcarComandaServida: (mesaId: number, comandaId: number) =>
    request<Mesa>(`/salon/mesas/${mesaId}/comandas/${comandaId}/servida`, {
      method: "POST",
    }),
  anularItemComanda: (
    mesaId: number,
    comandaId: number,
    itemId: number,
    input: { motivo?: string; autorizadorUsername?: string; autorizadorPin?: string },
  ) =>
    request<Mesa>(
      `/salon/mesas/${mesaId}/comandas/${comandaId}/items/${itemId}/anular`,
      { method: "POST", body: JSON.stringify(input) },
    ),

  /**
   * Mueve el grupo entero a otra mesa.
   *
   * Pasar, juntar y unir mandan la otra mesa como `{ mesaId }`, que es lo único
   * que declara `MoverMesaDto`. Mandaban `destinoId`, `otraId` y `mesaIds`: el
   * ValidationPipe (whitelist) descartaba la clave, `mesaId` llegaba vacío y el
   * backend respondía 400, así que las tres acciones fallaban SIEMPRE desde la
   * web (Android manda `mesaId` y andaba).
   */
  transferirMesa: (id: number, destinoId: number) =>
    request<Mesa>(`/salon/mesas/${id}/transferir`, {
      method: "POST",
      body: JSON.stringify({ mesaId: destinoId }),
    }),
  /** Junta el consumo de dos cuentas que YA comieron. Body: ver `transferirMesa`. */
  juntarMesa: (id: number, otraId: number) =>
    request<Mesa>(`/salon/mesas/${id}/juntar`, {
      method: "POST",
      body: JSON.stringify({ mesaId: otraId }),
    }),
  /**
   * Arrima UNA mesa libre ANTES de sentar a nadie, para un grupo grande.
   * De a una porque así une el backend: para tres mesas son dos llamadas.
   */
  unirMesa: (id: number, otraId: number) =>
    request<Mesa>(`/salon/mesas/${id}/unir`, {
      method: "POST",
      body: JSON.stringify({ mesaId: otraId }),
    }),
  separarMesa: (id: number) =>
    request<Mesa>(`/salon/mesas/${id}/separar`, { method: "POST" }),

  /** `personas` es obligatorio: `ReservarMesaDto` lo exige (entero, al menos 1). */
  reservarMesa: (
    id: number,
    input: { hora: string; nombre: string; telefono?: string; personas: number; nota?: string },
  ) =>
    request<Mesa>(`/salon/mesas/${id}/reserva`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  quitarReservaMesa: (id: number) =>
    request<Mesa>(`/salon/mesas/${id}/reserva`, { method: "DELETE" }),

  /** Las cuentas que esperan en caja. Sólo la ven los que cobran. */
  mesasPorCobrar: (sucursalId?: number | null) =>
    request<Mesa[]>(`/salon/por-cobrar${qs({ sucursalId })}`),
  /**
   * Convierte la cuenta de la mesa en venta.
   *
   * Normalmente lo hace la caja. El MESERO entra acá sólo si el negocio tiene
   * la capacidad `mesero_cobra` prendida y sólo sobre SUS mesas: las dos cosas
   * las revisa el backend, porque el rol por sí solo no alcanza para decidirlo.
   *
   * La propina va al turno del mesero y NO entra al total de la venta ni a la
   * matemática de la caja.
   *
   * `totalEsperado` es el total que se cobró en pantalla. No fija ningún precio
   * (la venta se arma con lo consumido), pero si el mesero le sumó algo a la
   * mesa en el medio, el backend lo frena con "cambió mientras cobrabas" en vez
   * del "los pagos no suman el total" que no explicaba nada.
   */
  cobrarMesa: (
    id: number,
    input: {
      pagos: { formaPagoId: number; monto: number; recibido?: number }[];
      propina?: number;
      totalEsperado?: number;
      clienteRequestId?: string;
      /**
       * Sólo el mesero y sólo cuando hay varias cajas abiertas en el local:
       * la caja a la que va la cuenta. Sin esto, la abierta del local (la más
       * reciente si hay varias), como siempre.
       */
      cajaId?: number;
    },
  ) => request<Venta>(`/salon/mesas/${id}/cobrar`, {
    method: "POST",
    body: JSON.stringify(input),
  }),

  // ── Entregas de efectivo del mesero ───────────────────────────────────────

  /**
   * El efectivo que los meseros cobraron en el turno.
   *
   * La misma lista sirve para los dos lados: el cajero ve lo que le tienen que
   * entregar y el mesero lo que le falta entregar. El backend filtra según
   * quién pregunta, así que acá no hay dos métodos.
   */
  entregasMesero: () => request<EntregasMesero>("/salon/entregas"),

  // ── QR de cobro del negocio ───────────────────────────────────────────────
  // Compartido por todos los equipos: lo sube quien abre la caja y lo bajan
  // la caja, los meseros y el reparto. Ver lib/qrPago.ts.

  /**
   * El QR vigente; `imagen` null si todavía nadie lo subió. `actualizadoPor`
   * es el nombre de quien lo puso (backend del 18-oct en adelante).
   */
  qrCobro: (sucursalId?: number) =>
    request<QrCobroInfo>(`/qr-cobro${qs({ sucursalId })}`),
  /**
   * Lo sube quien abre la caja. El backend rechaza al mesero y al repartidor.
   * `sucursalId` sólo con "Un QR para cada sucursal": sin él, el general.
   */
  subirQrCobro: (imagen: string, sucursalId?: number) =>
    request<{ imagen: string | null }>("/qr-cobro", {
      method: "PUT",
      body: JSON.stringify(sucursalId == null ? { imagen } : { imagen, sucursalId }),
    }),
  borrarQrCobro: (sucursalId?: number) =>
    request<{ imagen: null }>(`/qr-cobro${qs({ sucursalId })}`, { method: "DELETE" }),
  /**
   * "El mismo QR en todas las sucursales" (`porSucursal: false`) o "uno en cada
   * una" (`true`). Sólo la administración; rige con 2 o más sucursales.
   */
  cambiarModoQrCobro: (porSucursal: boolean) =>
    request<{ mismoEnTodas: boolean }>("/qr-cobro/modo", {
      method: "PUT",
      body: JSON.stringify({ porSucursal }),
    }),

  /**
   * El cajero confirma que recibió la plata.
   *
   * Es el acto que mueve ese efectivo del delantal del mesero al cajón: hasta
   * acá el arqueo lo restaba del esperado. Devuelve la lista al día.
   */
  aprobarEntregas: (ids: number[]) =>
    request<EntregasMesero>("/salon/entregas/aprobar", {
      method: "POST",
      body: JSON.stringify({ ids }),
    }),

  // ── Mesas (administración) ────────────────────────────────────────────────
  // El mesero no crea mesas: sólo abre las que el dueño registre. El backend
  // lo exige con RolesGuard (ADMIN, SUPERVISOR).
  /** Con `sucursalId`, sólo las mesas de ese local (por la zona donde están). */
  getMesas: (sucursalId?: number | null) =>
    request<Mesa[]>(`/mesas${qs({ sucursalId: sucursalId ?? undefined })}`),
  getZonas: (sucursalId?: number | null) =>
    request<ZonaSalon[]>(`/mesas/zonas${qs({ sucursalId: sucursalId ?? undefined })}`),
  /**
   * La nota se manda como `nota`, que es lo que declaran `CrearMesaDto` y
   * `ActualizarMesaDto` (`notaMesa` es como VUELVE, en la mesa). Viajaba como
   * `notaMesa`, el whitelist la descartaba y la nota nunca se guardaba.
   */
  crearMesa: (input: {
    codigo: string;
    nombre?: string;
    zonaId: number;
    capacidad: number;
    nota?: string;
    activa?: boolean;
  }) => request<Mesa>("/mesas", { method: "POST", body: JSON.stringify(input) }),
  /** `nota: ""` la borra; sin `nota`, queda la que estaba. */
  actualizarMesa: (
    id: number,
    input: Partial<{
      codigo: string;
      nombre: string;
      zonaId: number;
      capacidad: number;
      nota: string;
      activa: boolean;
    }>,
  ) => request<Mesa>(`/mesas/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  eliminarMesa: (id: number) => request<void>(`/mesas/${id}`, { method: "DELETE" }),

  // ── Cuadre con los repartidores (delivery propio, 18-nov) ─────────────────

  /**
   * Qué llevó cada repartidor en la jornada, cuánto cobró y cuánta plata le
   * falta entregar (`activa` = «Controlar la plata de los repartidores»). Al
   * repartidor el backend le manda sólo lo suyo; `almacenId` filtra para quien
   * ve varias sucursales. Viene crudo: se lee con `normalizarRendicion`.
   */
  rendicionReparto: (filtro: { repartidorId?: number; almacenId?: number } = {}) =>
    request<unknown>(`/reparto/rendicion${qs(filtro)}`),
  /**
   * La caja recibió esa plata: las filas pasan de PENDIENTE a RECIBIDA y dejan
   * de restarse del esperado. Devuelve sólo lo que de verdad cambió (repetirlo
   * da `recibidas: 0`).
   */
  recibirRendicionReparto: (ids: number[]) =>
    request<RecibidoDeRendicion>("/reparto/rendicion/recibir", {
      method: "POST",
      body: JSON.stringify({ ids }),
    }),
};

/** Pago con el que el repartidor cobra un pedido contra entrega. */
export interface PagoEntrega {
  formaPagoId: number;
  monto: number;
  recibido?: number;
}

export { limpiarSesion };

// La agenda tiene su cliente aparte (`lib/agenda/apiAgenda.ts`) y pasa por el
// mismo interceptor: sesión vencida, licencia y PostHog valen igual para ella.
// (`request` ya se exporta donde se declara.)
export { qs };
