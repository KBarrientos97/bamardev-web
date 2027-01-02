// Tipos del dominio, calcados de los DTOs del backend (bamardev-backend).
// Se mantienen los nombres del API en español para que no haya traducción
// mental entre lo que viaja por la red y lo que se lee acá.

import type { Tema } from "./lib/temas";
import type { EstadoTicket } from "./types/tickets";
import type { Vocabulario } from "./lib/rubro";
import type { EntregaPedidosWeb, PedidoWebDeEntrega } from "./lib/pedidosWeb/tipos";
import type { Plataforma } from "./lib/pedidosPlataforma/tipos";
import type { AgregadoInput } from "./lib/agregados/tipos";
import type { ConfigPos } from "./lib/configPos";
import type { SobrasDeCaja } from "./lib/sobras";
import type { PedidoDelRecibo, PedidosEnCierre, TamanosDeProducto } from "./lib/pasteleria/tipos";

// ── Sesión y permisos ───────────────────────────────────────────────────────

/**
 * El código legado del rol (ADMIN, CAJERO, MESERO…). Desde PLAN-ROLES-NEGOCIO
 * cada negocio tiene sus propios roles y el backend sigue mandando este código
 * sólo para el APK viejo: es el del rol del que nació, o el del arquetipo más
 * cercano en uno creado por el negocio. **Ninguna pantalla decide con él**:
 * lo que alguien puede hacer lo dicen `permisos` y `permisosPropios`, y cómo
 * se llama su rol, `rolNombre`. Por eso no es una unión cerrada.
 */
export type Rol = string;

/** Los códigos legados que el backend conoce hoy (sólo para leer datos viejos). */
export type RolLegado =
  | "ADMIN"
  | "SUPERVISOR"
  | "CAJERO"
  | "REPARTIDOR"
  | "MESERO"
  | "PROFESIONAL"
  | "PLATAFORMA";

/**
 * Módulo del ROL (tabla Modulo): en MAYÚSCULAS. Es lo que la persona puede
 * hacer. No confundir con las features del PLAN (minúsculas), que son lo que
 * el negocio compró. El tipo admite cualquier string a propósito: el catálogo
 * crece desde el panel y un código nuevo no debe romper el build.
 */
export type ModuloConocido =
  | "INVENTARIO"
  | "POS"
  | "CAJA"
  | "REPORTES"
  | "USUARIOS"
  | "CONFIG";
export type Modulo = ModuloConocido | (string & {});

/** Feature del PLAN (tabla Feature): en minúsculas. Lo que el negocio compró. */
export type FeatureConocida =
  | "pos"
  | "caja"
  | "catalogo"
  | "usuarios"
  | "offline"
  | "inventario"
  | "multi_almacen"
  | "insumos"
  | "delivery"
  | "recoger"
  | "fiado"
  | "cocina"
  | "salon"
  | "pago_qr_mixto"
  | "combos"
  | "mesa_llevar"
  | "movimientos_caja"
  | "autorizacion_pin"
  | "recibo_pdf"
  | "aprobacion_inventario"
  | "exportacion"
  | "reportes"
  | "reportes_operacion"
  | "reportes_rentabilidad"
  /** Vencimientos y el lote que sale por FEFO. Farmacia, plan PRO. */
  | "lotes"
  /** Lo que pidieron y no había. Farmacia, BASICO y PRO. */
  | "encargos"
  /** Número de pedido, despacho y la TV que lo llama. Extra de restaurante. */
  | "tickets_pedido"
  /** El botón de Ayuda de la web (IDEAS/11). Se prende por negocio desde el panel. */
  | "ayuda"
  /** Marcado de asistencia con QR (PLAN-MARCADO-QR). Extra para cualquier rubro. */
  | "marcado_qr"
  /** Jaulas de espera de la peluquería de mascotas (26-dic-2026). Se prende en el panel. */
  | "jaulas";
export type Feature = FeatureConocida | (string & {});

export interface SesionUsuario {
  id: number;
  username: string;
  nombre?: string;
  /** Código legado del rol: sólo para la telemetría y el APK viejo (ver `Rol`). */
  rol: Rol;
  /** Id del rol del negocio (PLAN-ROLES-NEGOCIO §8). */
  rolId?: number | null;
  /** Nombre visible del rol, el que eligió el negocio ("Encargada", "Barbero"). */
  rolNombre?: string | null;
  /** El rol bloqueado del negocio: todos los permisos, no se edita ni se borra. */
  esAdministrador?: boolean;
  /**
   * Sucursal del que entró. **`null` = toda la organización.**
   *
   * Opcional porque una sesión guardada ANTES de que el backend lo mandara se
   * rehidrata desde localStorage sin el campo: ahí vale `undefined`, que no es
   * lo mismo que `null`. Por eso se compara con `== null` donde importa.
   */
  sucursalId?: number | null;
  sucursal?: string | null;
  /**
   * Permisos efectivos (PLAN-ROLES §8.1): los de su rol, ya cruzados con las
   * features del plan. **Son lo único que decide qué ve y qué puede tocar.**
   * Opcionales sólo porque una sesión guardada antes de que el backend los
   * mandara se rehidrata sin ellos: ahí se piden a `/auth/me`, y si tampoco
   * vienen la sesión queda sin acceso (no hay respaldo por nombre de rol).
   */
  permisos?: string[];
  /** El subconjunto con alcance PROPIO (sólo lo suyo). */
  permisosPropios?: string[];
  /** Huella de los permisos: si cambia, se vuelven a pedir a /auth/me. */
  permisosVersion?: string;
  /**
   * El acceso de despacho (extra `tickets_pedido`): la tablet de la cocina.
   * Entra directo a Despacho, sin menú ni ninguna otra pantalla.
   */
  esDespacho?: boolean;
}

/**
 * La paleta que el panel le eligió al negocio (tabla `Paleta`). `tokens` tiene
 * la forma de `Tema`, pero viene de la red: `aplicarTema` la valida antes de
 * pintar y, si no sirve, cae al color del rubro.
 */
export interface TemaNegocio {
  clave: string;
  tokens: Tema;
}

/**
 * El perfil del rubro (tabla `PerfilRubro`): cómo habla y qué ofrece cada tipo
 * de negocio. Contrato de PLAN-DESARROLLO-BELLEZA §7. Todo lo que se lee de acá
 * tiene respaldo local, porque un backend viejo no lo manda.
 */
export interface PerfilRubro {
  /** = `tipoNegocio`, ej. "BARBERIA". */
  rubro: string;
  nombre: string;
  vertical: string;
  estado: "EN_DESARROLLO" | "DISPONIBLE";
  icono: string;
  vocabulario?: Vocabulario;
  /** `{ CAJERO: "Recepción", PROFESIONAL: "Barbero" }`. */
  etiquetasRol?: Partial<Record<string, string>>;
  /** Sin `rolesOfrecidos` = los roles de siempre (y sin PROFESIONAL). */
  config?: { rolesOfrecidos?: string[] };
}

export interface SesionNegocio {
  id: number;
  nombre: string;
  alias?: string;
  moneda?: string;
  tipoNegocio?: string;
  /**
   * La variante del rubro («POSTRES» es un RESTAURANTE que se llama distinto) o
   * null. Un backend viejo no la manda. Hoy sólo cambia el tono del mensaje de
   * WhatsApp de un pedido.
   */
  variante?: string | null;
  /**
   * Qué día cierra el mes del negocio (0 o ausente = a fin de mes). Crudo, como
   * viene: se lee SIEMPRE con `cierreMesDe` (`lib/cierreMes`).
   */
  diaCierreMes?: number;
  /**
   * Si los cajeros anotan la comida que sobró al cerrar (Configuración › Caja):
   * con esto se ve su reporte. Ausente (sesión o backend viejo) = no.
   */
  usaSobras?: boolean;
  /** Features del PLAN, en minúsculas. */
  features?: Feature[];
  /**
   * Los tres campos de belleza (fase 0). Opcionales: el backend de hoy no los
   * manda y una sesión guardada antes tampoco los tiene; sin ellos todo se ve
   * como siempre. `perfilVersion` llega en `/licencia/estado` y se guarda acá
   * para saber cuándo repintar.
   */
  tema?: TemaNegocio | null;
  perfil?: PerfilRubro | null;
  perfilVersion?: number | null;
  /**
   * Si el local usa la pantalla de Despacho (Configuración › Tickets y
   * despacho). Sólo esconde "Despacho" del menú; sin el dato (sesión o
   * backend viejo) se ve como siempre. Lo vigente lo dice el tablero.
   */
  usaDespacho?: boolean;
  /**
   * Si el negocio vende productos con agregados (toppings, extras): el ajuste
   * de Configuración › Inventario y stock (PLAN-AGREGADOS §7.6). Apagado de
   * fábrica; sin el dato (sesión o backend viejo) se lee como apagado.
   */
  usaAgregados?: boolean;
  /**
   * Dónde se usan los toppings (PLAN-AGREGADOS §8.1), ya efectivos: `false` si
   * `usaAgregados` está apagado. `agregadosEnPos` apagado deja la caja como antes
   * de los agregados; `agregadosEnPagina` los lleva a la página del cliente. Un
   * backend anterior no los manda: el POS toma `usaAgregados`.
   */
  agregadosEnPos?: boolean;
  agregadosEnPagina?: boolean;
  /**
   * Cómo se ve y cómo cobra el punto de venta (Configuración › Punto de
   * venta, 16-nov). Crudo, como viene: se lee SIEMPRE con `configPosDe`, que
   * completa lo que falte con lo de fábrica. Sin el dato (sesión o backend
   * viejo) el POS es el de siempre.
   */
  pos?: Partial<ConfigPos> | null;
  /**
   * El conteo por categoría (Configuración › Inventario y stock, 17-nov).
   * Crudo, como viene: se lee SIEMPRE con `normalizarConfigConteo`. Sin el
   * dato (sesión o backend viejo) está apagado.
   */
  conteo?: Partial<ConfigConteo> | null;
  /**
   * Las recetas del plato (Configuración › Inventario y stock, 27-nov): el
   * interruptor y lo que el punto de venta necesita saber. Sólo viaja en el
   * restaurante. Se lee SIEMPRE con `recetasActivas` / `recetasDe` de
   * `lib/recetas/donde.ts`. Sin el dato (otro rubro, sesión o backend viejo)
   * está apagado y todo se ve como siempre.
   */
  recetas?: SesionRecetas;
  /**
   * Si el negocio recibe pedidos de su página por el sistema: tiene la feature
   * `delivery` y el dueño prendió «Recibir pedidos en el sistema»
   * (CONTRATO-PEDIDOS-WEB §9). La entrada «Pedidos web», la franja del POS, el
   * aviso global y el sondeo del contador salen sólo con `true`; un backend
   * viejo que no lo manda se lee como `false`.
   */
  pedidosWeb?: boolean;
  /**
   * Quién entrega los pedidos de la página (PLAN-DELIVERY-EXTERNO §2.6):
   * repartidores propios, un servicio externo o sólo recoger. Ausente (backend
   * viejo) = `PROPIO`.
   */
  entregaPedidosWeb?: EntregaPedidosWeb;
  /** El nombre del servicio externo; vacío o ausente = «Yango». */
  servicioDeliveryExterno?: string | null;
  /**
   * Cuántas sucursales activas tiene el negocio (sólo tipo SUCURSAL, no
   * depósitos). Lo manda el login y `/auth/me`; sirve para que un usuario
   * ASIGNADO a un local —que no puede listarlos— sepa si hay más de uno.
   * Opcional: una sesión guardada antes no lo tiene, y ahí vale `undefined`
   * (= no se sabe: se trata como "un solo local", falla cerrado). No es lo
   * mismo que 0 ni que 1.
   */
  sucursalesActivas?: number;
}

/** `negocio.recetas` de la sesión (login y `/licencia/estado`, sólo en el restaurante). */
export interface SesionRecetas {
  activas: boolean;
  /** El punto de venta pregunta la presa de un plato de 1 o 2 presas. */
  elegirPresa: boolean;
  /** «Pura papa» descuenta doble porción. */
  puroDoble: boolean;
  /**
   * «Preparaciones y producción» (CONTRATO-produccion-mermas §3.1, 29-nov),
   * apagado de fábrica. Se lee SIEMPRE con `produccionPrendida` de
   * `lib/recetas/donde.ts`: sin el dato (sesión o backend viejo) está apagado.
   * La sesión sólo lo guarda prendido: apagado no se escribe (la sesión queda
   * como antes).
   */
  produccion?: boolean;
}

/** Cómo se toma el costo de cada insumo para el costo de los platos. */
export type CostoInsumoReceta = "ULTIMA" | "PROMEDIO3";

/** `GET /recetas-plato/config` (`negocio.configurar`). */
export interface ConfigRecetas {
  activas: boolean;
  /** Avisar si el costo de un plato cambió este % o más (0 a 100). */
  avisoPct: number;
  costoInsumo: CostoInsumoReceta;
  elegirPresa: boolean;
  puroDoble: boolean;
  /**
   * «Preparaciones y producción» (29-nov), apagado de fábrica. Un backend
   * anterior no lo manda: ahí el ajuste no se ofrece.
   */
  produccion?: boolean;
  /**
   * «Una sola bolsa por pedido» (CONTRATO-bolsa-del-pedido §1.4, 8-dic): las
   * bolsas del negocio y cuántos platos le entran a cada una, ordenadas por
   * `hasta`. Vacía = apagado. Un backend anterior no lo manda: ahí el bloque
   * no se ofrece.
   */
  bolsas?: BolsaConfigRecetas[];
  /** El rubro es RESTAURANTE: en otro el backend no deja prenderlas. */
  sePuede: boolean;
}

/** Una bolsa de la lista, como la devuelve el GET (con el nombre del insumo). */
export interface BolsaConfigRecetas {
  insumoId: number;
  nombre: string;
  /** Cuántos platos le entran. */
  hasta: number;
}

/**
 * `PATCH /recetas-plato/config`: parcial, lo que se manda es lo que cambia.
 * `bolsas` REEMPLAZA la lista entera y va sin el nombre; `[]` la apaga.
 */
export type CambioConfigRecetas = Partial<Omit<ConfigRecetas, "sePuede" | "bolsas">> & {
  bolsas?: { insumoId: number; hasta: number }[];
};

export interface LoginResponse {
  accessToken: string;
  usuario: SesionUsuario;
  negocio: SesionNegocio;
  licencia?: EstadoLicencia;
  /**
   * Plan Emprendedor: el contador del día y el monedero, en la raíz del login
   * (PLAN-EMPRENDEDOR-TECNICO §4.2). Opcional: un backend anterior no lo manda
   * y sin él no se muestra ni se bloquea nada.
   */
  cupo?: CupoEstado;
}

/** GET /auth/me — el token ya resuelto por el backend. */
export interface Me {
  id: number;
  username: string;
  rol: Rol;
  rolId?: number | null;
  rolNombre?: string | null;
  esAdministrador?: boolean;
  negocioId: number | null;
  esPlataforma: boolean;
  permisos?: string[];
  permisosPropios?: string[];
  permisosVersion?: string;
  esDespacho?: boolean;
  /** Mismo dato que `SesionNegocio.sucursalesActivas`, plano (no hay `negocio` acá). */
  sucursalesActivas?: number;
}

// ── Roles del negocio (PLAN-ROLES-NEGOCIO §8) ───────────────────────────────

export type Alcance = "GENERAL" | "PROPIO";

/** Un permiso dentro de un rol, como se manda al crear o editar uno. */
export interface PermisoDeRol {
  codigo: string;
  alcance: Alcance;
}

/**
 * Un permiso de un rol tal como lo devuelven `GET /roles` y
 * `/roles/asignables`: con su nombre y su dominio, para mostrar "qué puede
 * hacer" sin pedir el catálogo (que es de quien edita roles). `dominio` null =
 * un código que el catálogo no conoce.
 */
export interface PermisoDeRolVista extends PermisoDeRol {
  nombre: string;
  dominio: string | null;
  /**
   * El negocio lo puede usar: su plan, su rubro y la feature lo incluyen
   * (QA R1 W-02). Un rol de plantilla puede traer permisos que acá no rigen
   * (la agenda en una ferretería): los guarda, pero no cuentan ni se
   * muestran como "qué puede hacer". Sin el campo (backend viejo) = sí.
   */
  disponible?: boolean;
}

/** `GET /roles` y `GET /roles/asignables`: un rol del negocio. */
export interface RolNegocio {
  id: number;
  nombre: string;
  descripcion: string | null;
  esAdministrador: boolean;
  /** La plantilla de la que nació (null = lo creó el negocio). */
  plantilla: string | null;
  /** Usuarios activos con este rol. */
  usuarios: number;
  /** Personas de Personal que lo tienen como cargo. */
  personal: number;
  /**
   * El Administrador trae todos menos los de ejecutor (`entregas.realizar`,
   * `salon.cobrar_mesero`, `agenda.crear_propias`, `agenda.bloquear_propias`):
   * los cubre con los generales, y con ellos aparecería como repartidor o
   * mesero.
   */
  permisos: PermisoDeRolVista[];
  /** Cuántos de `permisos` son `disponible` (lo que de verdad puede hacer). */
  permisosDisponibles?: number;
}

/** Un permiso del catálogo, tal como lo ve quien edita roles. */
export interface PermisoCatalogo {
  codigo: string;
  nombre: string;
  descripcion: string;
  sensible: boolean;
  admitePropio: boolean;
  /** El plan, el rubro y las features del negocio lo incluyen. */
  disponible: boolean;
  /**
   * Hasta qué alcance lo puede dar quien edita (nadie da lo que no tiene;
   * "general" cubre "sólo lo suyo"). null = no lo puede dar.
   */
  otorgable: Alcance | null;
}

/** `GET /roles/catalogo`: los permisos agrupados por dominio. */
export interface DominioPermisos {
  dominio: string;
  nombre: string;
  permisos: PermisoCatalogo[];
}

export interface RolInput {
  nombre?: string;
  descripcion?: string | null;
  /** Al editar es un reemplazo completo. */
  permisos?: { codigo: string; alcance: Alcance }[];
}

export type AccionBitacoraRol = "CREAR" | "RENOMBRAR" | "DESCRIPCION" | "PERMISOS" | "ELIMINAR" | "RESTABLECER";

/**
 * Quién originó un evento: el negocio desde su app, el soporte de BamarDev
 * desde el panel, o el sistema (la migración o el alta, sin autor).
 */
export type OrigenEventoRol = "NEGOCIO" | "SOPORTE" | "SISTEMA";

/**
 * Qué cambió en un evento de la bitácora (§8.1). Es un objeto, no un texto:
 * PERMISOS `{ agregados, quitados, cambiados? }`; RENOMBRAR `{ de, a }` (y
 * `descripcion` si cambió, en los eventos viejos); DESCRIPCION `{ de, a }`
 * (la descripción de antes y la de ahora, null = sin descripción); ELIMINAR `{ reasignadoA, usuarios, personal }`;
 * CREAR y RESTABLECER, los permisos que agregaron o quitaron.
 */
export interface DetalleEventoRol {
  agregados?: PermisoDeRol[];
  quitados?: PermisoDeRol[];
  cambiados?: { codigo: string; de: Alcance; a: Alcance }[];
  de?: string | null;
  a?: string | null;
  descripcion?: { de: string | null; a: string | null };
  reasignadoA?: { id: number; nombre: string } | null;
  usuarios?: number;
  personal?: number;
  plantillaId?: number;
}

/** Un renglón de la bitácora de roles. */
export interface EventoRol {
  id: number;
  fecha: string;
  accion: AccionBitacoraRol | (string & {});
  rolId: number;
  /** El nombre que tenía el rol en ese momento (no el de hoy). */
  rolNombre: string;
  detalle: DetalleEventoRol | null;
  autor: { id: number; nombre: string | null } | null;
  /** Lo hizo el soporte de BamarDev desde el panel. */
  porSoporte: boolean;
  /** Sin el campo (backend viejo) se deduce de `porSoporte` y del autor. */
  origen?: OrigenEventoRol;
  /** Por qué lo cambió el soporte (obligatorio en el panel). */
  motivo?: string | null;
}

// ── Catálogo ────────────────────────────────────────────────────────────────

/**
 * Tipos de producto del backend. La app Android los muestra como
 * Producto / Elaborado / Combo:
 *   ALMACENABLE → "Producto"  (controla stock)
 *   SERVICIO    → "Elaborado" (no controla stock)
 *   COMPUESTO   → "Combo"     (controla su PROPIO stock; la receta dice lo que
 *                               lleva y venderlo no descuenta los ingredientes)
 */
export type TipoProducto = "ALMACENABLE" | "SERVICIO" | "COMPUESTO";

/**
 * Conteo por categoría (17-nov): vasos, cajas o envases que se llevan por
 * tamaño y por sucursal. Los nombres de campo son los del backend.
 */
export interface CategoriaContada {
  id: number;
  nombre: string;
}
export interface ConfigConteo {
  activo: boolean;
  /** Lo que se cuenta, en plural ("Vasos"); vacío se lee "Unidades". */
  nombre: string;
  categorias: CategoriaContada[];
}
export interface ItemConteoSucursal {
  categoriaId: number;
  nombre: string;
  /** El último conteo de la sucursal; null = nunca se contó. */
  contado: number | null;
  /** Cuándo (ms epoch). */
  contadoEn: number | null;
  repuesto: number;
  vendido: number;
  /** contado + repuesto − vendido; null si nunca se contó. Puede ser negativo. */
  quedan: number | null;
}
export interface EstadoConteoSucursal {
  activo: boolean;
  nombre: string;
  sucursalId: number;
  items: ItemConteoSucursal[];
}
export interface ItemConteoCaja {
  categoriaId: number;
  nombre: string;
  alAbrir: number | null;
  repuesto: number;
  vendido: number;
  /** Cuánto movió el total lo que corrigió el dueño en el turno, con signo. Ausente si no corrigió (o con un backend viejo). */
  corregido?: number;
  quedan: number | null;
}
export interface ConteoDeCaja {
  nombre: string;
  items: ItemConteoCaja[];
}

export interface Categoria {
  id: number;
  nombre: string;
  activo: boolean;
  esInsumo?: boolean;
}

export interface UnidadMedida {
  id: number;
  nombre: string;
  abreviatura: string | null;
  activo: boolean;
}

/** Componente de la receta de un COMPUESTO. */
export interface ComponenteProducto {
  ingredienteId: number;
  nombre?: string;
  cantidad: number;
  /**
   * Sólo en un combo que descuenta lo que lleva: el stock de este artículo en
   * la sucursal pedida (sin vencidos, mínimo 0). null = el servidor no lo
   * calculó en esa respuesta: no hay tope por este componente.
   */
  stock?: number | null;
}

/**
 * Qué hace falta para venderle un medicamento a alguien. Sale del Reglamento
 * de Farmacias, no de una preferencia del negocio: es lo que dice el registro
 * del producto.
 *
 * LIBRE es el valor de todo lo demás —un pañal, una leche, un termómetro— y de
 * los de venta libre. En Bolivia los antibióticos entran ahí: **no** exigen
 * receta, a diferencia de otros países.
 */
export type CondicionVenta =
  | "LIBRE"
  | "RECETA_MEDICA"
  /** La farmacia se queda la receta (psicotrópicos). */
  | "RECETA_ARCHIVADA"
  /** Formulario oficial numerado (estupefacientes). */
  | "RECETA_VALORADA";

/**
 * Ficha farmacéutica. Viaja en todos los productos: en un artículo de
 * restaurante son cinco nulos, venta libre y dos `false`.
 */
export interface FichaFarmaceutica {
  /** La droga: "Paracetamol". Es por lo que busca el farmacéutico. */
  principioActivo: string | null;
  /** "500 mg", "20 mg/ml". */
  concentracion: string | null;
  /** Comprimido, Cápsula, Jarabe… o "Paquete" para lo que no es remedio. */
  formaFarmaceutica: string | null;
  /** Laboratorio o marca: BAGÓ, IFA… y también Huggies. */
  laboratorio: string | null;
  registroSanitario: string | null;
  condicionVenta: CondicionVenta;
  /** Se compra y se vende por lote con vencimiento. */
  manejaLote: boolean;
  /** Psicotrópico o estupefaciente (Ley 1737). */
  controlado: boolean;
}

export interface Producto extends FichaFarmaceutica {
  id: number;
  nombre: string;
  descripcion: string | null;
  codBarra: string | null;
  tipoProducto: TipoProducto;
  precio: number;
  costo: number;
  stockMinimo: number;
  habilitado: boolean;
  icono: string | null;
  categoria: Pick<Categoria, "id" | "nombre"> | null;
  unidadMedida: Pick<UnidadMedida, "id" | "nombre"> | null;
  stockTotal: number;
  componentes: ComponenteProducto[];
  /**
   * Si la sucursal lo vende. Lo manda el backend cuando se pregunta por una
   * sucursal; sin el dato se vende, que es como funcionó siempre.
   */
  disponible?: boolean;
  /**
   * Sólo lo trae `GET /productos/buscar`: el lote VIGENTE que se vende primero.
   * Lo vencido ya no se vende, así que no cuenta acá (ver `stockVencido`).
   */
  proximoVencimiento?: ProximoVencimiento | null;
  /**
   * Sólo lo trae `GET /productos/buscar`: cuánto de `stockTotal` está en lotes
   * vencidos. Sigue en el estante, pero no se vende: hay que darlo de baja o
   * devolverlo al proveedor. Ver `paraVender` en `pos/useCarrito.ts`.
   */
  stockVencido?: number;
  /**
   * Dónde está en la sucursal que se consultó ("Estante 3 · fila B"). Lo trae
   * `GET /productos/buscar` y sólo si alguien lo cargó: es opcional.
   */
  ubicacion?: string | null;
  /** Agenda fase 3: paquete de sesiones (se vende a un cliente con ficha). */
  esPaquete?: boolean;
  /**
   * El negocio vende sin stock (Configuración › Inventario y stock, 09-nov):
   * este artículo no se agota ni tiene tope en el POS, aunque su stock diga 0
   * o menos (vendiendo así, queda en negativo). Sólo lo manda el backend
   * cuando es así; el elaborado nunca lo trae porque nunca tuvo stock. Ver
   * `controlaStock` en `pos/useCarrito.ts`.
   */
  vendeSinStock?: boolean;
  /**
   * Existe para el stock y los reportes pero no se vende suelto: es un topping
   * (PLAN-AGREGADOS §7.1). `GET /productos` lo trae siempre, para poder
   * destildarlo en Artículos; el POS pide `paraVenta` y el backend lo excluye.
   */
  soloAgregado?: boolean;
  /**
   * Plato «Con receta» (CONTRATO-recetas-plato §1.2): un SERVICIO cuyo costo lo
   * calcula su receta de insumos. El backend lo manda SÓLO con las recetas
   * prendidas (apagadas, la respuesta es la de siempre); se lee junto con
   * `recetasActivas` de `lib/recetas/donde.ts`.
   */
  conReceta?: boolean;
  /**
   * «Producción» (pastelería, 10-dic): se prepara en el local y lleva stock,
   * que se suma en «Cargar producción». Por debajo es un ALMACENABLE con esta
   * marca (no es un valor de `TipoProducto`: hay apps viejas que lo leen). En
   * otro rubro se ignora.
   */
  produccionPropia?: boolean;
  /**
   * Combo de la pastelería (11-dic): un Elaborado (SERVICIO) que al venderse
   * descuenta del stock de cada artículo de `componentes`. Su `stockTotal` es
   * cuántos combos alcanzan. No es el COMPUESTO, que tiene stock propio. Ver
   * `controlaStock` en `pos/useCarrito.ts`.
   */
  descuentaComponentes?: boolean;
  /**
   * Un plato «Con receta» cuya receta sólo tiene empaques para llevar: su costo
   * no lo calcula la receta, se sigue cargando en el artículo (5-dic).
   */
  costoAMano?: boolean;
  /**
   * Lo que el punto de venta sabe de la receta de un plato «Con receta»
   * (CONTRATO-recetas-plato §4.1), sin costos. Igual que `conReceta`, el
   * backend lo manda SÓLO con las recetas prendidas. Se lee con
   * `recetaDelPlato` de `lib/recetas/armado.ts`.
   */
  receta?: RecetaPlatoPos;
  /**
   * Pastelería (PASTELERIA-CONTRATO §2): la tabla de tamaños del producto y la
   * marca de precio libre. El backend los manda SÓLO en ese rubro y sólo en
   * los productos que corresponda.
   */
  tamanos?: TamanosDeProducto;
  precioLibre?: boolean;
  /**
   * Venta suelta (15-dic): en la CAJA, su artículo hijo (el cigarro suelto), aunque
   * esté apagado, para que el formulario recuerde lo cargado. Sólo viaja en los
   * rubros que la admiten (`precio` no llega a quien no ve precios).
   */
  suelto?: SueltoDeCaja | null;
  /**
   * Venta suelta (15-dic): en el SUELTO, de qué caja sale y cuántas trae. Su
   * `stockTotal` ya dice cuántas unidades se pueden vender (las sueltas más las
   * que salen de abrir cajas); `cajas` y `sueltas` son el detalle de la sucursal.
   */
  sueltoDe?: CajaDelSuelto | null;
}

/** `Producto.suelto`: el hijo que vende la caja por unidad. */
export interface SueltoDeCaja {
  id: number;
  nombre: string;
  precio?: number | null;
  contenido: number;
  /** Habilitado y sin baja. */
  activo: boolean;
}

/** `Producto.sueltoDe`: la caja de la que sale un suelto. */
export interface CajaDelSuelto {
  id: number;
  nombre: string;
  /** Cuántas unidades trae la caja. */
  contenido: number;
  /** Cajas que hay (se cuentan las enteras). */
  cajas: number;
  /** Unidades sueltas ya abiertas. */
  sueltas: number;
}

/** `ProductoInput.ventaSuelta`: la venta por unidad, dentro del artículo de la caja. */
export interface VentaSueltaInput {
  activo: boolean;
  /** Entero, de 2 a 10000. Obligatorio con `activo: true`. */
  contenido?: number;
  /** Mayor a 0. Obligatorio con `activo: true`. */
  precio?: number;
  /** Hasta 200 letras; sin él, «<caja> (suelto)». */
  nombre?: string;
}

/** Una guarnición del plato, como la ve el punto de venta. */
export interface GuarnicionPos {
  insumoId: number;
  nombre: string;
  /** Se puede pedir «puro» (pura papa). */
  puro: boolean;
}

/** `Producto.receta`: la receta del plato para el punto de venta (§4.1). */
export interface RecetaPlatoPos {
  /** Cuántas presas lleva el plato (las porciones del renglón PRESA); 0 si no lleva. */
  presas: number;
  /** Las partes del insumo de la presa («POLLO_8»: el pollo en 8 presas); null si no hay. */
  partes: PartesInsumo | null;
  /** En el orden de la receta: sale completa; el cliente puede quitar o pedir «puro». */
  guarnicion: GuarnicionPos[];
  /** Para cuántos platos alcanza lo que se cuenta; null si nada se cuenta. Puede ser ≤ 0. */
  alcanza: number | null;
  /**
   * Cocción por presa (CONTRATO-coccion-presas §1, pedido de Kevin, 10-dic): el
   * pollo de 8 del que sale la presa del plato («Pollo Broaster» en el Broaster
   * cuarto). null si el plato no es el pollo en 8. Opcional en el tipo porque un
   * backend viejo no lo manda (`recetaDelPlato` siempre lo deja puesto).
   */
  coccion?: CoccionPos | null;
  /**
   * Las demás cocciones del negocio: los otros pollos de 8 que son la presa de
   * algún plato con receta («Pollo Brasa»). Vacío si no hay otra: el plato no
   * ofrece cambiar de cocción.
   */
  otrasCocciones?: CoccionPos[];
}

/** Una cocción: el insumo del pollo de 8 del que sale la presa. */
export interface CoccionPos {
  insumoId: number;
  nombre: string;
}

/** Las presas del pollo en 8 (dos de cada una). */
export type PiezaPollo = "ala" | "pecho" | "pierna" | "contra";

/**
 * Cómo se armó un plato con receta en una venta (CONTRATO-recetas-plato §4.1):
 * las presas que eligió el cliente, lo que quitó de la guarnición y la que pidió
 * «puro». Sin esto, el plato sale con el armado de siempre. Viaja SÓLO en la
 * venta directa (`POST /ventas` y su cola sin señal).
 */
export interface Armado {
  /** Enteros de 0 a 8; las que van, sumadas, son las presas del plato. */
  piezas?: Partial<Record<PiezaPollo, number>>;
  /** Los insumos de la guarnición que el cliente quitó. */
  sin?: number[];
  /** El insumo de la guarnición que pidió «puro». */
  puro?: number;
  /**
   * Presas que van con OTRA cocción (CONTRATO-coccion-presas §2): «la contra a
   * la brasa en un cuarto broaster». Son parte de `piezas`; lo que no se
   * nombra acá va con la cocción del plato.
   */
  cocciones?: CoccionDeArmado[];
}

/** Las presas que salen del pollo de 8 `insumoId` en vez del propio del plato. */
export interface CoccionDeArmado {
  insumoId: number;
  piezas: Partial<Record<PiezaPollo, number>>;
}

/**
 * Un producto pausado en una sucursal (PLAN-ELGANADERO-16NOV §4.1): no se pide
 * por la página ni se muestra en las TVs de ese local hasta que alguien lo
 * reactive. La caja sólo avisa al venderlo.
 */
export interface ProductoPausado {
  productoId: number;
  nombre: string;
  /** Desde cuándo está pausado (ISO). */
  desde: string;
  /** Quién lo pausó; null si ese usuario ya no existe. */
  por: string | null;
}

/** `GET /productos/pausados`: los pausados de una sucursal y cómo se llama. */
export interface PausadosDeSucursal {
  sucursal: { id: number; nombre: string };
  pausados: ProductoPausado[];
}

/** Lo que contestan `POST` y `DELETE /productos/:id/pausar`. */
export interface EstadoPausa {
  productoId: number;
  sucursalId: number;
  pausado: boolean;
  desde?: string | null;
  por?: string | null;
}

/**
 * Cuánto hay de un artículo en una sucursal (o depósito) y dónde está. Sin
 * costos: lo lee quien atiende, para decir "en la sucursal X sí hay".
 */
export interface Existencia {
  almacenId: number;
  nombre: string;
  tipo: TipoAlmacen;
  esPrincipal: boolean;
  direccion: string | null;
  telefono: string | null;
  cantidad: number;
  ubicacion: string | null;
  /**
   * El punto de reorden propio de ese local (PLAN-SUCURSAL-TOTAL §10.1). `null`
   * = no tiene excepción y vale el mínimo del artículo; ausente = backend viejo.
   * Para "bajo stock en este local": `cantidad <= (stockMinimo ?? producto.stockMinimo)`.
   */
  stockMinimo?: number | null;
}

/**
 * El vencimiento del lote que se va a vender primero (FEFO), entre los que
 * tienen saldo en la sucursal. Es el punto de color del mostrador de farmacia.
 * Null = no maneja lote, o ningún lote con saldo tiene fecha.
 */
export interface ProximoVencimiento {
  fecha: string;
  /** Negativo = ya venció. */
  dias: number;
  tramo: TramoVencimiento;
}

/** Lo que devuelve `GET /productos/buscar`: una página, no el catálogo. */
export interface PaginaProductos {
  items: Producto[];
  /** Cuántos hay en total con ese filtro, para decir "30 de 412". */
  total: number;
  limite: number;
  offset: number;
  /**
   * Sólo con `aproximado`: lo que se buscó en lugar de lo tecleado, porque lo
   * tecleado no encontró nada ("ibprofen" → "ibuprofeno"). `items` y `total`
   * son de esto. Null o ausente: se buscó lo que se escribió.
   */
  corregido?: string | null;
}

/**
 * Lo que ya se cargó en las fichas del negocio, para sugerirlo al dar de alta
 * un medicamento: las drogas (una por una, aunque un artículo lleve dos), los
 * laboratorios y las formas. Lo más usado primero.
 */
export interface SugerenciasFicha {
  principiosActivos: string[];
  laboratorios: string[];
  formas: string[];
}

export interface ProductoInput {
  /** Idempotencia: el backend deduplica un reintento con el mismo id. */
  clienteRequestId?: string;
  nombre: string;
  precio: number;
  unidadMedidaId: number;
  tipoProducto?: TipoProducto;
  costo?: number;
  stockMinimo?: number;
  /** El backend crea la "Carga inicial" con este monto. */
  stockInicial?: number;
  /**
   * El local donde se fija `stockInicial` de un combo (PLAN-SUCURSAL-TOTAL §8.5).
   * Sólo lo manda quien es de organización con 2+ locales; sin él, el backend usa
   * la sucursal de quien lo arma (o la principal). No se guarda en el producto.
   */
  almacenId?: number;
  descripcion?: string;
  codBarra?: string;
  habilitado?: boolean;
  categoriaId?: number;
  icono?: string;
  componentes?: { ingredienteId: number; cantidad: number }[];
  /** Es un topping: no sale en la grilla del POS ni en la carta (PLAN-AGREGADOS §7.1). */
  soloAgregado?: boolean;
  /** «Producción» (pastelería): va con `tipoProducto: "ALMACENABLE"`. En pastelería se manda siempre, también false. */
  produccionPropia?: boolean;
  /** Combo que descuenta lo que lleva (pastelería): va con `tipoProducto: "SERVICIO"` y `componentes`. En pastelería se manda siempre, también false. */
  descuentaComponentes?: boolean;
  /**
   * Venta suelta (15-dic): crea, actualiza o apaga el artículo hijo de esta caja.
   * Omitido = no se toca; sólo viaja si algo cambió y quien lo manda ve precios.
   */
  ventaSuelta?: VentaSueltaInput;
  // Ficha farmacéutica: la manda el formulario de farmacia y nadie más.
  principioActivo?: string;
  concentracion?: string;
  formaFarmaceutica?: string;
  laboratorio?: string;
  registroSanitario?: string;
  condicionVenta?: CondicionVenta;
  manejaLote?: boolean;
  controlado?: boolean;
}

// ── Inventario ──────────────────────────────────────────────────────────────

export interface ArticuloDeAlmacen {
  id: number;
  nombre: string;
  unidad: string;
  stock: number;
  costo: number;
}

/**
 * SUCURSAL vende (tiene caja y usuarios) · DEPOSITO sólo guarda y despacha.
 *
 * Un depósito no aparece en el POS y no cuenta para el cupo de sucursales del
 * plan: cobrarle al negocio por un lugar que no vende no se sostiene.
 */
export type TipoAlmacen = "SUCURSAL" | "DEPOSITO";

export interface Almacen {
  id: number;
  nombre: string;
  grupo: string | null;
  activo: boolean;
  tipo: TipoAlmacen;
  /**
   * La sucursal por defecto del negocio: la que se usa cuando una operación no
   * dice de cuál se trata. Hay exactamente una por negocio.
   */
  esPrincipal: boolean;
  /**
   * Los de la ficha de la sucursal. Opcionales: `GET /almacenes/mias` (el listado
   * del hook `useSucursales`) los trae desde PLAN-SUCURSAL-TOTAL §10.2, y un
   * backend anterior no los manda. `null` = el local no cargó su ficha.
   */
  direccion?: string | null;
  telefono?: string | null;
  /** Dónde está, para el mapa de la página (PLAN-PAGINA-WEB §3.1). */
  latitud?: number | null;
  longitud?: number | null;
  totalArticulos?: number;
  totalUnidades?: number;
  valorTotal?: number;
  articulos?: ArticuloDeAlmacen[];
}

export interface AlmacenInput {
  nombre: string;
  grupo?: string;
  activo?: boolean;
  tipo?: TipoAlmacen;
  direccion?: string;
  telefono?: string;
  /** Las dos juntas; null las borra. Ausentes, no se tocan. */
  latitud?: number | null;
  longitud?: number | null;
}

export interface Insumo {
  id: number;
  nombre: string;
  codigo: string | null;
  categoria: Pick<Categoria, "id" | "nombre"> | null;
  categoriaId: number | null;
  unidad: Pick<UnidadMedida, "id" | "nombre" | "abreviatura"> | null;
  unidadMedidaId: number | null;
  stock: number;
  costoCompra: number;
  puntoReorden: number;
  proveedor: string | null;
  /** ISO yyyy-MM-dd. */
  vencimiento: string | null;
  /** Sólo una pista: el primer almacén con stock. El desglose real es `stockPorAlmacen`. */
  almacen: Pick<Almacen, "id" | "nombre"> | null;
  /**
   * Dónde está el stock: una fila por almacén (depósitos incluidos). Opcional: un
   * backend anterior no lo manda y el detalle sigue con `almacen`. Quien es de un
   * local recibe sólo el suyo.
   */
  stockPorAlmacen?: { almacenId: number; nombre: string; tipo: TipoAlmacen; cantidad: number }[];
  habilitado: boolean;
  // ── Recetas del plato (27-nov) ──
  // Sólo se miran con las recetas prendidas (`recetasActivas`). Opcionales: un
  // backend anterior no los manda. Las cantidades van en la unidad del insumo
  // (`unidad`: kilo, litro, unidad), que es también la del stock y del costo.
  /** Cómo lo compra: «Quintal», «Bolsa», «Bidón»… Null = sin decir. */
  compraUnidad?: string | null;
  /** Cuánto trae ese bulto (un quintal, 46 kg). */
  compraContenido?: number | null;
  /** «Con cuánto…» */
  rindeCantidad?: number | null;
  /** «…sirvo cuántas». */
  rindePorciones?: number | null;
  /** Cómo se llama lo que sirve, en singular: «porción», «presa», «unidad», «plato», «vaso». */
  porcionNombre?: string | null;
  /** «Lo cuento» (true) o «lo estimo» (false). */
  seCuenta?: boolean;
  partes?: PartesInsumo | null;
  /** Tiene rinde completo: ya entra en una receta. */
  configurado?: boolean;
  /** Lo que cuesta una porción; null sin costo o sin rinde. */
  costoPorcion?: number | null;
  /** Para cuántas porciones alcanza el stock; null sin rinde. */
  porciones?: number | null;
  /** En cuántos platos está. */
  enRecetas?: number;
  // ── «Sólo registro la compra» (17-dic) ──
  // Opcionales: un backend anterior no los manda (= false, como siempre).
  /** No va en recetas ni se descuenta: cada compra pasa sola a Gastos y resta de la ganancia del mes. */
  gastoAlComprar?: boolean;
  /** Código de la categoría de gasto a donde va (`DESCARTABLES` por defecto). */
  gastoCategoria?: string;
  /** Cómo se llama esa categoría en este negocio: «Descartables» o la que le hayan puesto. */
  gastoCategoriaNombre?: string;
  // ── Preparados (CONTRATO-produccion-mermas §3.2, 29-nov) ──
  // Sólo vienen con «Preparaciones y producción» prendido.
  /** No se compra: se prepara con sus insumos (vive en Producción, no en Insumos). */
  sePrepara?: boolean;
  /** Cuánto sale con UNA vez su receta, en su unidad base; null sin receta. */
  preparaRinde?: number | null;
}

/** Plantilla de partes de un insumo: hoy sólo el pollo entero (2 alas, 2 pechos, 2 piernas y 2 contras). */
export type PartesInsumo = "POLLO_8";

export interface InsumoInput {
  nombre: string;
  unidadMedidaId: number;
  /**
   * Opcional desde el 27-nov: con las recetas prendidas el costo entra sólo por
   * las compras de Movimientos y la ficha no lo manda (en una edición, ausente
   * = no se toca; en un alta nace en 0). Apagadas, viaja como siempre.
   */
  costoCompra?: number;
  categoriaId?: number;
  puntoReorden?: number;
  /**
   * «Avisarme cuando queden menos de…» de un preparado (2-dic): la misma
   * columna que `puntoReorden`, con el nombre de Producción. `null` = sin aviso.
   * Ausente, no se toca (un insumo común sigue mandando `puntoReorden`).
   */
  minimo?: number | null;
  proveedor?: string;
  vencimiento?: string;
  /** El backend lo ignora (el insumo nace sin stock): la web ya no lo manda. */
  almacenId?: number;
  // ── Recetas del plato (27-nov): sólo los manda el formulario con las recetas prendidas ──
  compraUnidad?: string;
  compraContenido?: number;
  rindeCantidad?: number;
  rindePorciones?: number;
  porcionNombre?: string;
  seCuenta?: boolean;
  /** «Sólo registro la compra» (17-dic): cada compra pasa sola a Gastos. `true` exige que no vaya en recetas. */
  gastoAlComprar?: boolean;
  /** Categoría de gasto a donde van sus compras; `null` o ausente = Descartables. */
  gastoCategoria?: string | null;
  /** `null` lo saca (ya no es un pollo entero). */
  partes?: PartesInsumo | null;
  /**
   * Es un preparado (29-nov): no se compra, se prepara. Sólo con
   * «Preparaciones y producción» prendido (apagado, el backend da 400). Ausente
   * en un insumo de siempre: el cuerpo es el de antes.
   */
  sePrepara?: boolean;
}

/**
 * Lo comprado en insumos en un período (`GET /insumos/compras`): las ENTRADAS
 * aprobadas, cada línea a cantidad × su costo, con los insumos dados de baja
 * incluidos (la plata se gastó igual). Es lo INVERTIDO, no lo consumido: el
 * restaurante lo muestra en vez del stock, que ahí no baja nunca
 * (`insumosSinStock` en `lib/rubro.ts`).
 *
 * Un backend anterior no tiene el endpoint: la pantalla sigue sin lo invertido.
 */
export interface ComprasInsumos {
  /** Bs, redondeado a centavos. */
  total: number;
  /** Las entradas con al menos una línea de insumo. */
  numCompras: number;
  /** De lo que más se invirtió a lo que menos. Un insumo sin compras no viene. */
  porInsumo: CompraDeInsumo[];
}

export interface CompraDeInsumo {
  insumoId: number;
  /** Bs, redondeado a centavos. */
  total: number;
  /** En la unidad del insumo (kg, litros, unidades). */
  cantidad: number;
  /** En cuántas entradas aparece. */
  compras: number;
  /** ISO: la fecha de la entrada más reciente. */
  ultimaFecha: string;
}

export type TipoMovimiento = "ENTRADA" | "SALIDA" | "AJUSTE" | "TRANSFERENCIA";
export type EstadoDocumento = "PENDIENTE" | "APROBADO" | "ANULADO";

export interface Movimiento {
  id: number;
  tipo: TipoMovimiento;
  comprobante: string | null;
  descripcion: string | null;
  /**
   * A quién se le compró, si se eligió de la lista (farmacia). Null en lo
   * viejo o en lo que cargan Android y el restaurante: ahí el proveedor, si
   * lo hay, está como texto en `descripcion`.
   */
  proveedor?: { id: number; nombre: string } | null;
  estado: EstadoDocumento;
  fecha: string;
  fechaAprobacion: string | null;
  /** De dónde salen los artículos del movimiento. */
  origen: "PRODUCTO" | "INSUMO" | null;
  /** En una TRANSFERENCIA es el almacén de ORIGEN. */
  almacen: Pick<Almacen, "id" | "nombre"> | null;
  /** Sólo en TRANSFERENCIA: a dónde va la mercadería. */
  almacenDestino?: Pick<Almacen, "id" | "nombre"> | null;
  items: number;
  /**
   * Nombres de lo que se movió, sin repetir. Opcional: un backend anterior no
   * lo manda y la pantalla vuelve a "3 artículos".
   */
  productos?: string[];
  monto: number;
  detalles?: DetalleMovimiento[];
}

export interface DetalleMovimiento {
  id: number;
  productoId: number;
  producto: string;
  cantidad: number;
  costo: number;
  subtotal?: number;
  descripcion: string | null;
  /** Rubro farmacia: la partida que entró en esta línea. */
  loteCodigo?: string | null;
  loteVencimiento?: string | null;
  /**
   * La compra por bulto (recetas del plato, 27-nov): «2 Quintal» y lo que se
   * pagó por todo. Informativos: `cantidad` y `costo` (en la unidad del insumo)
   * siguen mandando para el stock y el costo. Null en todo lo demás.
   */
  presentacion?: string | null;
  cantidadPresentacion?: number | null;
  totalPagado?: number | null;
}

/** Artículo elegible en un movimiento (productos + insumos en una sola lista). */
export interface ArticuloMovimiento {
  /**
   * Dónde está en la sucursal pedida, si alguien lo cargó. Sólo viene cuando
   * se pide la lista de UNA sucursal.
   */
  ubicacion?: string | null;
  id: number;
  nombre: string;
  esInsumo: boolean;
  costo: number;
  precio: number;
  stock: number;
  unidad: string;
  /**
   * Si se compra y se vende por lote con vencimiento (rubro farmacia). El
   * formulario de ingreso pide lote y fecha sólo en estas líneas.
   */
  manejaLote?: boolean;
  /** La del medicamento, para mostrarla si el nombre no la trae. */
  concentracion?: string | null;
  /**
   * El negocio vende sin control de stock (Configuración › Inventario y
   * stock): el stock de este artículo no es un conteo, así que no se muestra
   * ni topea una salida. Sólo viene en ese modo, y nunca en un insumo.
   */
  vendeSinStock?: boolean;
  // ── Recetas del plato (27-nov) ──
  // Sólo en un insumo y sólo con las recetas prendidas (apagadas, la respuesta
  // es la de siempre). Ver los mismos campos en `Insumo`.
  compraUnidad?: string | null;
  compraContenido?: number | null;
  rindeCantidad?: number | null;
  rindePorciones?: number | null;
  porcionNombre?: string | null;
  partes?: PartesInsumo | null;
  /**
   * Un preparado (29-nov): sólo viene, en `true`, con «Preparaciones y
   * producción» prendido. Una ENTRADA no lo ofrece (no se compra); en una
   * salida, un ajuste o una transferencia va con la marca «preparado».
   */
  sePrepara?: boolean;
  /** «Sólo registro la compra» (17-dic): su compra pasa sola a Gastos; no va en salidas ni mermas. */
  gastoAlComprar?: boolean;
  /** El nombre de la categoría de gasto a donde va («Descartables»). */
  gastoCategoriaNombre?: string;
}

export interface MovimientoInput {
  tipo: TipoMovimiento;
  /** En una TRANSFERENCIA es el almacén de ORIGEN. */
  almacenId: number;
  /** Obligatorio en TRANSFERENCIA, rechazado en los demás tipos. */
  almacenDestinoId?: number;
  /** yyyy-MM-dd; si falta, el backend usa hoy. */
  fecha?: string;
  comprobante?: string;
  descripcion?: string;
  /** Sólo en una ENTRADA. Al editar, `null` lo quita. */
  proveedorId?: number | null;
  detalles?: DetalleMovimientoInput[];
}

/** A quién se le compra la mercadería (farmacia). */
export interface Proveedor {
  id: number;
  nombre: string;
  nit: string | null;
  telefono: string | null;
  /** El vendedor o visitador con el que se habla. */
  contacto: string | null;
  nota: string | null;
  /** Dado de baja: no se ofrece al cargar un ingreso, pero su historia queda. */
  activo: boolean;
}

/** Lo que se le compró: entradas APROBADAS, cantidad × costo. */
export interface ComprasProveedor {
  total: number;
  ingresos: number;
}

export interface ProveedorConCompras extends Proveedor {
  compras: ComprasProveedor;
  /** La última entrada aprobada, aunque sea de antes del período. */
  ultimaCompra: string | null;
}

export interface ProveedorDetalle extends Proveedor {
  compras: ComprasProveedor;
  ultimosIngresos: {
    id: number;
    fecha: string;
    comprobante: string | null;
    estado: EstadoDocumento;
    almacen: string;
    items: number;
    monto: number;
  }[];
}

export type ProveedorInput = Partial<Pick<Proveedor, "nit" | "telefono" | "contacto" | "nota">> & {
  nombre: string;
};

/**
 * Lo que un producto tiene DISTINTO en una sucursal.
 *
 * Sólo existen filas para las EXCEPCIONES: si no hay fila, manda el precio del
 * catálogo. Por eso un negocio de un solo local nunca ve nada acá.
 */
export interface PrecioSucursal {
  productoId: number;
  producto: string | null;
  /** El del catálogo, para poder mostrar "Bs 12 → 15" sin otra consulta. */
  precioLista: number | null;
  /** null = usa el del catálogo. */
  precio: number | null;
  costo: number | null;
  stockMinimo: number | null;
  disponible: boolean;
  orden: number | null;
}

export interface PrecioSucursalInput {
  productoId: number;
  precio?: number | null;
  costo?: number | null;
  stockMinimo?: number | null;
  disponible?: boolean;
  orden?: number | null;
}

/** Por qué se movió el stock. Alimenta la bitácora. */
export type MotivoStock =
  | "VENTA"
  | "ANULACION"
  | "ENTRADA"
  | "SALIDA"
  | "AJUSTE"
  | "TRANSFERENCIA_SALIDA"
  | "TRANSFERENCIA_ENTRADA"
  | "COMBO";

/**
 * Una línea de la bitácora de stock.
 *
 * `cantidad` va CON SIGNO (positivo entra, negativo sale) y `saldoDespues` es lo
 * que quedó: juntos contestan "¿por qué este producto tiene 7 y no 10?".
 */
export interface ApunteStock {
  id: number;
  cantidad: number;
  saldoDespues: number;
  motivo: MotivoStock;
  fecha: string;
  /**
   * `esInsumo` desde el 28-oct: el restaurante no muestra el saldo de un insumo
   * (ver `insumosSinStock`). Un backend anterior no lo manda: `undefined` es
   * "no se sabe", no "no es insumo".
   */
  producto: { id: number; nombre: string; esInsumo?: boolean } | null;
  almacen: { id: number; nombre: string } | null;
  /** Null = proceso automático (el armado de un combo, por ejemplo). */
  usuario: { id: number; username: string; nombre: string | null } | null;
  referenciaTipo: string | null;
  referenciaId: number | null;
  /**
   * Con `referenciaTipo = "PEDIDO_PLATAFORMA"`: de cuál plataforma era el pedido.
   * `null` si el pedido ya no existe; ausente en un backend anterior. En los dos
   * casos se lee como «Pedido de plataforma».
   */
  plataforma?: "YANGO" | "PEDIDOS_YA" | null;
}

export interface DetalleMovimientoInput {
  productoId: number;
  cantidad: number;
  costo?: number;
  descripcion?: string;
  /**
   * Lote y vencimiento (rubro farmacia). En una ENTRADA es lo que dice el
   * papel de la compra. En una SALIDA el vencimiento no viaja y el lote es
   * opcional: sin él sale el más próximo a vencer (FEFO); con él —la baja de
   * un lote elegido en Vencimientos— el servidor descuenta de ese lote.
   */
  loteCodigo?: string;
  /** yyyy-MM-dd */
  loteVencimiento?: string;
  /**
   * Compra por bulto (recetas del plato, 27-nov; desde el 30-nov de cualquier
   * artículo): «2» «Quintal» y lo que se pagó por todo. `cantidad` va igual en
   * la unidad del artículo (92 kg). Con `totalPagado` el servidor calcula el
   * `costo` de la línea (total ÷ cantidad, con hasta seis decimales desde el
   * 3-dic: 580 ÷ 92 = 6,304348) e ignora el que llegue. En la edición de un
   * renglón, `null` borra el campo.
   */
  presentacion?: string | null;
  cantidadPresentacion?: number | null;
  totalPagado?: number | null;
}

// ── Lotes y vencimientos (rubro farmacia) ───────────────────────────────────

/** En qué tramo del semáforo cae un vencimiento. */
export type TramoVencimiento =
  | "VENCIDO"
  | "HASTA_30"
  | "HASTA_60"
  | "HASTA_90"
  | "LEJOS";

export interface LoteConSaldo {
  loteId: number;
  codigo: string;
  vencimiento: string | null;
  /** Negativo = ya venció. Null si el lote no tiene fecha. */
  diasRestantes: number | null;
  tramo: TramoVencimiento | null;
  cantidad: number;
  costoUnitario: number | null;
  almacen: { id: number; nombre: string };
}

/**
 * Un lote con saldo en la sucursal de la caja, como lo ve quien cobra: sin
 * costo. Viene en el orden en que la venta lo va a descontar (FEFO).
 */
export interface LoteParaVender {
  codigo: string;
  vencimiento: string | null;
  /** Negativo = ya venció. Null si el lote no tiene fecha. */
  dias: number | null;
  tramo: TramoVencimiento | null;
  cantidad: number;
}

/**
 * Los lotes de un artículo del carrito. Vacío = no tiene lote vigente con
 * saldo. Desde el 1-oct-2026 no trae los vencidos (la venta no los toca).
 */
export interface LotesDelArticulo {
  productoId: number;
  lotes: LoteParaVender[];
  /**
   * Unidades en lotes vencidos en la sucursal de la caja: siguen en el estante
   * y no se entregan. Opcional: un backend anterior no lo manda.
   */
  vencidas?: number;
}

export interface LotePorVencer extends LoteConSaldo {
  diasRestantes: number;
  tramo: TramoVencimiento;
  /** Cantidad × costo: la plata parada en este lote. */
  valor: number;
  producto: { id: number; nombre: string; laboratorio: string | null };
}

// ── Encargos (rubro farmacia) ───────────────────────────────────────────────

/**
 * Por dónde va un encargo. El flujo es lineal: alguien pide algo que no hay →
 * se le pide al proveedor → llega → se entrega.
 */
export type EstadoEncargo =
  | "ANOTADO"
  | "PEDIDO"
  | "LLEGO"
  | "ENTREGADO"
  | "CANCELADO";

export interface Encargo {
  id: number;
  /** Lo que pidió, tal como se escribió. */
  descripcion: string;
  cantidad: number;
  estado: EstadoEncargo;
  clienteNombre: string | null;
  clienteTelefono: string | null;
  nota: string | null;
  /** El artículo del catálogo, si está. Null = algo que todavía no se vende. */
  producto: { id: number; nombre: string; laboratorio: string | null } | null;
  almacen: { id: number; nombre: string } | null;
  /** Quién lo anotó. */
  usuario: string | null;
  creadoEn: string;
  llegoEn: string | null;
  entregadoEn: string | null;
  /** Cuántas personas están esperando este mismo producto. */
  pedidoPor: number;
  /** Varios lo esperan: vale la pena traer más de uno. */
  muyPedido: boolean;
  /** Ya hay stock de lo encargado: se le puede avisar. */
  hayStock: boolean;
  diasEsperando: number;
}

export interface ListaEncargos {
  anotados: number;
  pedidos: number;
  llegaron: number;
  entregados: number;
  cancelados: number;
  /** Lo que sigue esperando: el número que dice si hay trabajo. */
  abiertos: number;
  items: Encargo[];
}

export interface EncargoInput {
  productoId?: number;
  descripcion: string;
  cantidad?: number;
  clienteNombre?: string;
  clienteTelefono?: string;
  nota?: string;
  /** Dónde lo pidieron. Sin esto, el servidor usa la caja abierta o la principal. */
  almacenId?: number;
}

export interface ContadorTramo {
  lotes: number;
  unidades: number;
  valor: number;
}

export interface Vencimientos {
  vencidos: ContadorTramo;
  hasta30: ContadorTramo;
  hasta60: ContadorTramo;
  hasta90: ContadorTramo;
  /** Lo que cuesta todo lo que está por vencer o ya venció. */
  valorEnRiesgo: number;
  detalle: LotePorVencer[];
}

// ── Caja ────────────────────────────────────────────────────────────────────

/**
 * Una caja abierta del usuario (`GET /caja/abiertas`): cada sucursal donde
 * tiene turno. `almacen` llega como objeto del backend; se acepta también el
 * nombre suelto de `Caja`.
 */
export interface CajaAbierta {
  id: number;
  almacenId: number | null;
  almacen: { id: number; nombre: string } | string | null;
  fechaApertura: string;
}

/**
 * Una caja abierta en una sucursal, vista por quien NO es su dueño: el mesero
 * que cobra una mesa y tiene que decir a cuál caja va la cuenta cuando hay
 * varias abiertas en el local (`GET /caja/del-local`). De quién es la caja se
 * dice con `usuario.nombre`; el mesero no ve montos ni ventas de ella.
 */
export interface CajaDelLocal {
  id: number;
  fechaApertura: string;
  usuario: { id: number; nombre: string };
}

export interface Caja {
  id: number;
  estado: "ABIERTA" | "CERRADA";
  fechaApertura: string;
  montoApertura: number;
  descripcion: string | null;
  usuarioAperturaId: number | null;
  /**
   * En qué sucursal se abrió. La caja fija el local de TODO el turno: de ahí
   * sale el stock que se descuenta y los precios que se cobran.
   */
  almacenId: number | null;
  /** Nombre de esa sucursal, para mostrarlo en el POS sin pedir la lista. */
  almacen: string | null;
  fechaCierre: string | null;
  montoCierre: number | null;
  montoDiferencia: number | null;
  notaCierre: string | null;
  /**
   * Sólo en la respuesta de `POST caja/:id/cerrar`: el arqueo con el que se
   * cerró (el mismo cálculo que fijó la diferencia). Lo muestra el comprobante
   * del cierre (`CierreOk`). Opcional: un backend anterior no lo manda.
   */
  resumen?: ResumenCaja;
}

export interface FormaPago {
  id: number;
  nombre: string;
}

export interface MovimientoCaja {
  id: number;
  cajaId?: number;
  tipo: "INGRESO" | "EGRESO";
  monto: number;
  descripcion: string | null;
  usuarioId?: number | null;
  fecha: string;
  /**
   * El código del movimiento: 'PROPINA' (belleza) o el motivo del billar
   * (`CodigoMotivoEfectivo`). Ausente en un movimiento común.
   */
  origen?: string;
}

/** Billar: una cena del personal registrada en una caja, con quién la dio y si se anuló. */
export interface RegistroDeCena {
  id: number;
  monto: number;
  fecha: string;
  quien: string | null;
  anulada: boolean;
}

/**
 * Billar (25-oct): el motivo de un movimiento de efectivo que el administrador
 * registra desde Supervisión. Le dice al Estado de resultado si la plata es un
 * gasto del local (CENA, GASTO) o efectivo que sólo cambió de lugar (el resto).
 * Es el `origen` del movimiento; ver `motivos-efectivo.ts` en el backend y
 * `motivosMovimiento.ts` acá.
 */
export type CodigoMotivoEfectivo = "CENA" | "GASTO" | "PROVEEDOR" | "RETIRO" | "OTRA_SALIDA" | "SENCILLO" | "OTRA_ENTRADA" | "SUELDO";

/** Billar (25-oct): un movimiento con motivo de una caja, con quién lo registró y quién lo anuló, si se anuló. */
export interface RegistroDeEfectivo {
  id: number;
  codigo: CodigoMotivoEfectivo;
  tipo: "INGRESO" | "EGRESO";
  monto: number;
  /** Lo que se escribió ("Hielo"); sin detalle, la etiqueta del motivo. */
  descripcion: string;
  fecha: string;
  quien: string | null;
  anulado: { id: number; quien: string | null; fecha: string } | null;
}

export interface ResumenCaja {
  cajaId: number;
  estado: "ABIERTA" | "CERRADA";
  montoApertura: number;
  cantidadVentas: number;
  totalVentas: number;
  anuladas: number;
  /**
   * Delivery o recoger que se cobran al entregar y siguen en camino (10-nov).
   * No están en `totalVentas` ni en el esperado: entran al turno que los
   * cobre. Opcional: un backend anterior no lo manda (y los sumaba a las ventas).
   */
  pedidosPorCobrar?: { cantidad: number; total: number };
  porFormaPago: { nombre: string; monto: number }[];
  efectivo: number;
  cambioEntregado: number;
  /**
   * Lo devuelto en efectivo al modificar ventas ya cobradas (17-nov), en
   * positivo. Ya está restado de `efectivo` (que por eso puede quedar en
   * negativo si la venta se había cobrado por QR) y sumado dentro de
   * `cambioEntregado`. Sólo viene si es más que cero: un backend anterior no
   * lo manda y el cierre queda como siempre. Ver `efectivoDelTurno`.
   */
  devueltoEfectivo?: number;
  ingresos: number;
  egresos: number;
  movimientos: MovimientoCaja[];
  creditoOtorgado: number;
  abonosCredito: number;
  abonosEfectivo: number;
  abonosPorFormaPago: { nombre: string; monto: number }[];
  /**
   * Efectivo que los meseros cobraron y todavía no entregaron. Ya está dentro
   * de las ventas en efectivo, pero en el delantal y no en el cajón: el
   * backend lo resta de `saldoEsperado`. Opcional porque un backend anterior
   * al cobro del mesero no lo manda.
   */
  enPoderDeMeseros?: number;
  /** Lo mismo, por mesero: dice a quién pedirle la plata. */
  meserosPendientes?: { meseroId: number | null; nombre: string | null; monto: number }[];
  /**
   * Lo mismo con el delivery propio (18-nov): el efectivo que los repartidores
   * cobraron y la caja todavía no recibió. Ya restado de `saldoEsperado`. Sólo
   * hay algo con «Controlar la plata de los repartidores» prendido; un backend
   * anterior no lo manda (= 0). Ver `enPoderDeRepartidores`.
   */
  enPoderDeRepartidores?: number;
  /** Lo mismo, por repartidor (de más a menos), con cuántas entregas son. */
  repartidoresPendientes?: { repartidorId: number; nombre: string | null; monto: number; entregas: number }[];
  /**
   * Belleza (QA DIA-11): de `ingresos`, las propinas dejadas en efectivo; de
   * `egresos`, las entregadas a los profesionales (o devueltas al anular). Y
   * las dejadas por QR o tarjeta, que no pasan por el cajón (informativo).
   * Opcionales: un backend anterior no los manda (se toman como 0).
   */
  propinasEfectivo?: number;
  propinasSalidas?: number;
  propinasOtras?: number;
  /**
   * Billar (24-oct): la cena del personal que el administrador registró. Está
   * dentro de `egresos` (las salidas) e `ingresos` (lo devuelto al anular).
   * Sólo vienen si la caja tiene alguna; un backend anterior no los manda.
   */
  cenasSalidas?: number;
  cenasDevueltas?: number;
  cenasRegistros?: RegistroDeCena[];
  /**
   * Billar (25-oct): todo lo que el administrador registró con motivo en la
   * caja (la cena, un gasto, un retiro, el sencillo…), con quién y si se anuló.
   * Ya está dentro de `ingresos`/`egresos`: es sólo el detalle, para el cierre.
   * Sólo viene si hay alguno; un backend anterior no lo manda.
   */
  efectivoRegistros?: RegistroDeEfectivo[];
  saldoEsperado: number;
  /**
   * Lo vendido en el turno, por categoría y producto (el mismo número del
   * reporte del cierre). El backend lo manda con el arqueo a quien opera la
   * caja, sin pasar por los reportes. Opcional: un backend anterior no lo manda.
   */
  productos?: ReporteCierreProductos;
  /**
   * El conteo por categoría del turno (17-nov): al abrir, vendido, repuesto y
   * lo que queda. Sólo viene con el conteo prendido y con categorías: sin la
   * clave (backend o negocio sin conteo) el cierre queda como siempre.
   */
  conteo?: ConteoDeCaja;
  /**
   * La comida que sobró en el turno (1-ene-2027): qué se pregunta y qué se
   * anotó. Sin la clave (apagado, o un backend anterior) el cierre es el de siempre.
   */
  sobras?: SobrasDeCaja;
  /**
   * Agenda (belleza): citas de la sucursal que terminaron y nadie cobró, y
   * citas que esta caja cobró y quedaron para revisar (cobro repetido o cita
   * ya cerrada). Opcionales: un backend anterior no los manda.
   */
  citasPorCobrar?: number;
  citasCobroRevisar?: number;
  /**
   * Cuáles son las que quedaron para revisar y por qué (QA B-28). Opcional:
   * un backend anterior sólo manda el conteo.
   */
  citasRevisar?: CitaParaRevisar[];
  /**
   * Billar: el efectivo cobrado a mesas que siguen abiertas (adelantos, tiempo
   * fijo), que ya está en el cajón y en `saldoEsperado`; negativo si la mesa
   * la cobró otra caja. Y las mesas en juego del local: con alguna, la caja no
   * cierra. Opcionales: sólo los manda un negocio con billar.
   */
  adelantosBillar?: number;
  mesasBillarAbiertas?: { numero: number; alias: string | null }[];
  /** Billar: las cuentas abiertas (sin mesa, 21-oct). También frenan el cierre. */
  cuentasBillarAbiertas?: { nombre: string }[];
  /**
   * Pastelería: los anticipos de pedidos en el arqueo (PASTELERIA-CONTRATO
   * §12). Sólo viene en ese rubro; `saldoEsperado` ya los incluye.
   */
  pedidosEncargo?: PedidosEnCierre;
}

/** Por qué un cobro de cita quedó para revisar en el cierre. */
export type MotivoRevisarCita =
  | "YA_COBRADA"
  | "CITA_CERRADA"
  | "COBRO_INCOMPLETO"
  | "ANTICIPO_CON_SOBRANTE"
  | "ANTICIPO_SIN_DESCONTAR";

export interface CitaParaRevisar {
  /**
   * Con ANTICIPO_CON_SOBRANTE: lo que el backend anota en el evento (el anticipo,
   * lo que descontó la venta y lo que sobró). Opcional: si no viaja, el cierre
   * dice el motivo sin cifras en vez de inventarlas.
   */
  detalle?: { anticipo?: number; aplicado?: number; sobrante?: number } | null;
  id: number;
  codigo: string;
  cliente: string;
  /** La hora de la cita (ISO). Opcional: un backend anterior no la manda. */
  inicio?: string | null;
  motivo: MotivoRevisarCita | (string & {});
}

// ── Ventas ──────────────────────────────────────────────────────────────────

export type TipoPedido = "LOCAL" | "DELIVERY" | "RECOGER";
export type EstadoEntrega = "PENDIENTE" | "ENTREGADO" | "CANCELADO";
/** Marca por línea para la comanda: se consume en mesa o se lleva. */
export type Consumo = "MESA" | "LLEVAR";

export interface PagoVenta {
  formaPagoId: number;
  formaPago?: string;
  monto: number;
  recibido?: number;
  entregado?: number;
}

export interface DetalleVenta {
  /**
   * Sólo en una venta con toppings (PLAN-AGREGADOS §7.3): el id de la línea,
   * para que sus hijas la señalen. Ausente en una venta sin toppings y en el
   * ticket local de la cola sin señal.
   */
  id?: number;
  /** La línea del vaso de la que cuelga este topping; null en el vaso. */
  lineaPadreId?: number | null;
  /** El topping va dentro de lo incluido (Bs 0). */
  incluido?: boolean;
  grupoAgregadosId?: number | null;
  productoId: number;
  producto: string;
  cantidad: number;
  precio: number;
  subtotal: number;
  nota: string | null;
  consumo: Consumo;
  /** Sólo en una venta con descuento (PLAN-CRM-Y-PROMOCIONES). */
  descuento?: number;
  descuentoNombre?: string | null;
  /** Belleza: quién hizo el servicio (cita o venta directa con profesional). */
  recursoId?: number;
  recurso?: string | null;
  /** Belleza (paquetes): la sesión que pagó la línea, o el paquete que vendió. */
  paquete?: PaqueteRecibo;
  /** Educación: la cuota que cobró la línea (su concepto viene en `Venta.cuotas`). */
  cuotaId?: number | null;
  /**
   * Plato con receta (§4.1): cómo se armó, ya en texto («Pierna y contra · Sin
   * fideo»). Lo arma el backend; en el ticket de la cola sin señal, la web con
   * la misma regla (`textoDelArmado`). null o ausente en las demás líneas.
   */
  armadoTexto?: string | null;
  /** Plato con receta: el armado tal cual, si el servidor lo manda (hoy viaja sólo `armadoTexto`). */
  armado?: Armado | null;
  /** Pastelería: el tamaño de la línea («30 personas»); sólo en las que lo llevan. */
  tamanoId?: number | null;
  tamanoNombre?: string | null;
  /** Pastelería: un extra de precio libre; su descripción viene en `nota`. */
  precioLibre?: boolean;
}

/**
 * Lo que el recibo dice de un paquete (decisión 6 del 07-oct). `texto` ya
 * viene armado por el backend —"Sesión 3 de 10 · quedan 7" o "10 sesiones ·
 * vale hasta el 05/01/2027"— para que la web y la app impriman lo mismo.
 */
export type PaqueteRecibo =
  | {
      tipo: "SESION";
      paqueteClienteId: number;
      nombre: string;
      desde: number;
      hasta: number;
      sesiones: number;
      restantes: number;
      ultimoDia: string;
      texto: string;
    }
  | {
      tipo: "COMPRA";
      paqueteClienteId: number;
      nombre: string;
      sesiones: number;
      items: { servicio: string; sesiones: number }[];
      ultimoDia: string;
      estado: string;
      /** A nombre de quién quedó (QA PER-14). El `texto` ya lo dice. */
      cliente?: string | null;
      texto: string;
    };

/** Un renglón de descuento del recibo: "2x1 martes  − Bs 25". */
export interface DescuentoRecibo {
  nombre: string;
  codigo: string | null;
  monto: number;
}

export interface Venta {
  id: number;
  comprobante: string | null;
  estado: EstadoDocumento;
  fecha: string;
  fechaAprobacion?: string | null;
  cajaId?: number;
  almacenId?: number;
  /**
   * El local donde se hizo la venta, con su dirección y teléfono (de su ficha).
   * El recibo y la comanda lo muestran SÓLO con 2+ sucursales. Opcional: un
   * backend anterior no lo manda, y una venta sin internet todavía no lo tiene.
   */
  almacen?: { id: number; nombre: string; direccion?: string | null; telefono?: string | null } | null;
  cajero?: string | null;
  total: number;
  cambio?: number;
  items?: number;
  detalles?: DetalleVenta[];
  pagos?: PagoVenta[];
  formasPago?: string[];
  anuladaEn?: string | null;
  anulacionAutorizadaPor?: string | null;
  /** Por qué se anuló (desde el 1-oct-2026; null en las anteriores). */
  motivoAnulacion?: string | null;
  // Bloque de entrega (delivery / recoger)
  tipoPedido: TipoPedido;
  estadoEntrega: EstadoEntrega | null;
  prepagado: boolean;
  clienteNombre: string | null;
  clienteDireccion: string | null;
  clienteTelefono: string | null;
  tarifaEnvio: number;
  minutosEstimados: number | null;
  notaPedido: string | null;
  entregadoEn: string | null;
  repartidor?: { id: number; nombre: string } | null;
  /**
   * El servicio externo (Yango…) que lleva este delivery cuando no hay
   * repartidor propio (PLAN-DELIVERY-EXTERNO §2.1). Un delivery con esto y sin
   * `repartidor` es normal: se muestra «Envío por …», no «Sin asignar».
   */
  entregaExterna?: string | null;
  /**
   * Sólo si la venta vino de un pedido de la página (13-nov): su ubicación y
   * cómo paga, para navegar y para «Ya salí del local». null en las demás.
   */
  pedidoWeb?: PedidoWebDeEntrega | null;
  /** Lo que se cobra al entregar (0 si ya se pagó en caja). */
  totalACobrar?: number;
  /** Lo que el repartidor entrega al negocio (sin su tarifa de envío). */
  montoRendicion?: number;
  /**
   * «No se pudo entregar» (20-nov): cuándo avisó el repartidor, por qué y su
   * nota. Con `entregaFallidaEn` el pedido está «en espera» y decide la caja
   * (ver `lib/entregaFallida`). null, o ausentes en un backend anterior: nada.
   */
  entregaFallidaEn?: string | null;
  entregaFallidaMotivo?: string | null;
  entregaFallidaNota?: string | null;
  /**
   * El pin de la entrega (20-nov, AUDITORIA-REPARTIDOR §2.2 D): el que marcó
   * el cliente en la página o el que cargó la caja. Viene en «Mis entregas» y
   * en los pendientes; null sin pin, ausente en un backend anterior (ver
   * `lib/ubicacionEntrega`, que entonces usa el de `pedidoWeb`).
   */
  latitud?: number | null;
  longitud?: number | null;
  /** Lo que dijo el GPS del cliente, en metros. */
  precisionM?: number | null;
  /** Quién marcó el pin: el cliente en la página o la caja. null sin pin. */
  ubicacionOrigen?: "PAGINA" | "CAJA" | null;
  /**
   * Lo cerró la caja con «Cobrar y entregar» (el repartidor volvió con la
   * plata): su `montoRendicion` es 0 y no es plata del repartidor.
   */
  cobroLaCaja?: boolean;
  credito?: Credito | null;
  /** Mesa del salón de la que salió la venta; null en la de mostrador. */
  mesa?: string | null;
  mesaNombre?: string | null;
  /** Quién atendió la mesa (no quién cobró: ése es `cajero`). */
  mesero?: string | null;
  /** La cita de la agenda que cobró. Ausente en cualquier otra venta. */
  citaId?: number;
  /** Pastelería: el pedido que entregó esta venta (recibo y `GET /ventas/:id`). */
  pedidoEncargo?: PedidoDelRecibo;
  /** Lo mismo en el listado `GET /ventas`, que no trae el resto. */
  pedidoEncargoId?: number;
  /**
   * Lleva platos con receta (`GET /ventas/:id`, 2-dic). Desde el 8-dic ya no
   * impide modificarla; queda como dato. Un backend anterior no lo manda.
   */
  conRecetas?: boolean;
  /**
   * Sólo en una venta con cupón o promoción: el bruto, el descuento y cada
   * renglón con su nombre. `total` sigue siendo lo que se cobró.
   */
  subtotal?: number;
  descuentoTotal?: number;
  descuentos?: DescuentoRecibo[];
  clienteId?: number;
  /**
   * Belleza (fase 4): los vales con que se pagó (cuánto se usó y cuánto le
   * queda) y las propinas por profesional. Ausentes en cualquier otra venta.
   */
  giftCards?: { codigo: string; usado: number; saldo: number }[];
  propinas?: { recursoId: number; recurso: string; monto: number; formaPago: string }[];
  /**
   * Educación (E10): cómo quedó cada cuota que cobró la venta (lo que se
   * cobró, lo pagado y el saldo). Sólo en la respuesta de una venta con
   * cuotas; ausente en cualquier otra, y el ticket queda como siempre.
   */
  cuotas?: {
    cuotaId: number;
    concepto: string;
    /**
     * Auditoría 26-oct (bug 13, D5, D6): el backend ya manda el número de la
     * cuota, cuántas tiene la inscripción, el curso y los módulos que cubre
     * (con su nombre) en la respuesta de cobrar y en `GET /ventas/:id`. Un
     * backend anterior no los manda.
     */
    numero?: number;
    totalCuotas?: number;
    carrera?: string;
    materias?: { id: number; orden: number; nombre: string }[];
    alumno: string;
    cobrado: number;
    pagado: number;
    saldo: number;
    estado: string;
    /** Lo que le queda a la inscripción entera después de esta venta. */
    saldoCurso: number;
    /** La próxima cuota con saldo, o null si ya no debe nada. */
    proximaCuota: { vence: string; monto: number } | null;
    /**
     * Contrato #39 (QA ronda 2, B-14): la inscripción y el enlace de su estado
     * de cuenta, aunque la cuota se haya cobrado en otra sede (null si el
     * negocio no tiene subdominio). Un backend anterior no los manda.
     */
    inscripcionId?: number;
    enlacePago?: string | null;
  }[];
  /**
   * Sólo en el equipo, recién cobrada: quién pagó las cuotas cuando no fue el
   * alumno (su tutor). El backend no lo devuelve; lo pone el POS, que sabe a
   * quién eligió, para que el recibo lo diga.
   */
  pagadorCuotas?: { nombre: string; rol: "ALUMNO" | "TUTOR" } | null;
  /**
   * Sólo en el equipo, recién cobrada: el teléfono de quien pagó las cuotas
   * (el alumno o su tutor), para mandarle el recibo por WhatsApp (04-nov).
   */
  telefonoPagador?: string | null;
  /** Sólo en el equipo, recién cobrada: la inscripción de las cuotas, para el enlace del estado de cuenta (E10). */
  inscripcionCuotas?: number | null;
  /**
   * Plan Emprendedor: qué consumió esta venta (cupo o créditos) y el contador
   * como quedó. Sólo en un negocio con cupo; un reintento idempotente tampoco
   * lo trae.
   */
  consumo?: ConsumoVista;
  /**
   * Sólo en el equipo: la venta se cobró sin internet y todavía no subió
   * (PLAN-IOS F3). El ticket dice "pendiente" y no tiene número.
   */
  pendienteSync?: boolean;
  /**
   * El backend la aceptó, pero algo no cuadra y alguien tiene que mirarla:
   * casi siempre una venta que llegó de un equipo offline con datos viejos.
   * Opcionales: un backend anterior no los manda y la venta se ve como siempre.
   */
  requiereRevision?: boolean;
  motivosRevision?: MotivoRevision[];
  /**
   * El número que se le canta al cliente en la TV (feature `tickets_pedido`).
   * Sólo en una venta de mostrador cobrada en caja con la feature prendida:
   * sin él, el recibo sale como siempre.
   */
  ticket?: { numero: number; estado: EstadoTicket } | null;
  /**
   * Cuántas veces se modificó después de cobrada (cambio de productos con el
   * PIN de un encargado, 15-nov) y cuándo fue la última. Sólo viene si se
   * modificó; es además la versión que se manda al volver a modificarla.
   */
  vecesModificada?: number;
  modificadaEn?: string | null;
  /** El rastro de cada cambio, del más nuevo al más viejo. Sólo en `GET /ventas/:id`. */
  modificaciones?: ModificacionVenta[];
}

/** Un renglón de la venta como quedó guardado en el rastro de un cambio. */
export interface RenglonModificado {
  productoId: number;
  producto: string;
  cantidad: number;
  precio: number;
  subtotal: number;
  consumo: Consumo;
  nota: string | null;
}

/** Un cambio de productos de una venta ya cobrada: qué había, qué quedó y la plata. */
export interface ModificacionVenta {
  id: number;
  fecha: string;
  /** Quién la hizo y quién la autorizó con su PIN. */
  usuario: string | null;
  autorizadoPor: string | null;
  motivo: string;
  totalAntes: number;
  totalDespues: number;
  /** Negativo = se le devolvió al cliente; positivo = pagó la diferencia. */
  diferencia: number;
  /** Por dónde se movió la diferencia (negativo = devuelto por ese medio). */
  pagos: { formaPagoId: number; formaPago: string; monto: number }[];
  antes: RenglonModificado[];
  despues: RenglonModificado[];
}

/** Por qué una venta quedó "a revisar" (ver `lib/revisionVenta.ts`). */
export type MotivoRevision =
  | "PRECIO_NO_RECONOCIDO"
  | "CUPO_EXCEDIDO"
  | "FIADO_SOBRE_LIMITE"
  | "STOCK_NEGATIVO";

export interface DetalleVentaInput {
  productoId: number;
  cantidad: number;
  /** Informativo: el backend cobra el precio del catálogo. */
  precio?: number;
  nota?: string;
  consumo?: Consumo;
  /**
   * Farmacia: la receta de un psicotrópico o estupefaciente, que va al libro.
   * Sin ella el backend rechaza la venta de uno de esos.
   */
  receta?: RecetaVenta;
  /** Agenda: el profesional que hizo este servicio (su comisión). */
  recursoId?: number;
  /** Agenda fase 3: se paga con una sesión de paquete del cliente (precio 0). */
  usarPaquete?: boolean;
  /**
   * Educación (E9): la cuota que cobra esta línea. Con ella, `productoId` es
   * el de la carrera, `cantidad` 1 y el precio lo impone el servidor
   * (= `montoCuota`, que es lo que se cobra: el saldo o un abono).
   */
  cuotaId?: number;
  montoCuota?: number;
  /**
   * Toppings de ESTA línea (PLAN-AGREGADOS §7.3), en el orden en que el cliente
   * los eligió y por unidad del producto. El backend recalcula incluidos y
   * extras; sin ellos la línea es la de siempre.
   */
  agregados?: AgregadoInput[];
  /**
   * Plato con receta (§4.1): las presas y la guarnición de cada unidad de esta
   * línea. Sólo en `POST /ventas` (y su cola); sin él, el armado de siempre.
   */
  armado?: Armado;
  /** Pastelería: el tamaño elegido, obligatorio en un producto con tabla. */
  tamanoId?: number;
}

/**
 * Los datos de la receta de un controlado, como viajan con la venta y como se
 * asientan en el libro que pide el SEDES.
 */
export interface RecetaVenta {
  pacienteNombre: string;
  /** CI u otro documento, si la receta lo trae. */
  pacienteDocumento?: string;
  medicoNombre: string;
  medicoMatricula: string;
  /** El número del formulario. Obligatorio en la receta valorada. */
  recetaNumero?: string;
  /** El día que la extendió el médico: AAAA-MM-DD. */
  recetaFecha: string;
}

/** Lo que hay en riesgo en un tramo de vencimiento, hoy. */
export interface RiesgoTramo {
  unidades: number;
  valor: number;
  lotes: number;
}

/** Una baja (o devolución) del período, renglón por renglón. */
export interface BajaMerma {
  movimientoId: number;
  fecha: string;
  motivo: string;
  nota: string;
  /** Devolución al proveedor: no es pérdida, vuelve. */
  devolucion: boolean;
  /**
   * Si suma como pérdida (vencido, dañado, robado). Lo cargado de más y lo que
   * no tiene motivo se listan pero no suman. Ausente con un backend anterior.
   */
  perdida?: boolean;
  productoId: number;
  nombre: string;
  laboratorio: string | null;
  cantidad: number;
  /** Al costo del lote del que salió. */
  valor: number;
  lotes: string[];
  almacen: string;
  usuario: string | null;
}

/** Vencimientos y mermas: lo perdido en el período y lo que está en riesgo hoy. */
export interface ReporteMermas {
  resumen: {
    perdido: number;
    unidadesPerdidas: number;
    devuelto: number;
    unidadesDevueltas: number;
    enRiesgo: number;
  };
  riesgo: Record<"VENCIDO" | "HASTA_30" | "HASTA_60" | "HASTA_90", RiesgoTramo>;
  porMotivo: {
    motivo: string;
    devolucion: boolean;
    perdida?: boolean;
    unidades: number;
    valor: number;
  }[];
  porProducto: {
    productoId: number;
    nombre: string;
    laboratorio: string | null;
    motivos: string[];
    unidades: number;
    valor: number;
  }[];
  /** AAAA-MM, en la hora del negocio. */
  porMes: { mes: string; perdido: number; devuelto: number }[];
  detalle: BajaMerma[];
}

/** Por qué conviene pedir un artículo: el orden es la urgencia. */
export type MotivoCompra = "AGOTADO" | "BAJO_MINIMO" | "SE_ACABA" | "ENCARGO";

/** Un artículo que hay que pedir, con la cuenta que lo explica. */
export interface ItemSugerencia {
  productoId: number;
  nombre: string;
  principioActivo: string | null;
  concentracion: string | null;
  laboratorio: string | null;
  categoria: string | null;
  unidad: string | null;
  /** Lo que hay, incluido lo vencido. */
  stock: number;
  /** Unidades de lotes vencidos: no cuentan para vender. */
  vencido: number;
  stockMinimo: number;
  /** Lo vendido en los días de historia. */
  vendidas: number;
  porDia: number;
  /** Días que alcanza lo que hay. Null si no se vendió en el período. */
  alcanzaDias: number | null;
  /** Encargos de clientes que todavía no se pidieron. */
  encargos: number;
  sugerido: number;
  motivo: MotivoCompra;
  /** El de la última compra (o el propio de la sucursal). */
  costo: number;
  subtotal: number;
}

export interface SugerenciaCompra {
  /** Días de ventas que se miraron. */
  dias: number;
  /** Para cuántos días tiene que alcanzar lo que se pida. */
  cobertura: number;
  items: ItemSugerencia[];
  resumen: { articulos: number; unidades: number; inversion: number; agotados: number };
}

/** Los dos libros de la venta: psicotrópicos (archivada) y estupefacientes (valorada). */
export type LibroControlados = "PSICOTROPICOS" | "ESTUPEFACIENTES";

/** Un asiento del libro de controlados. */
export interface AsientoControlado {
  id: number;
  fecha: string;
  ventaId: number;
  comprobante: string | null;
  /** Copiado al vender: si después se renombra el artículo, esto no cambia. */
  producto: {
    id: number;
    nombre: string;
    principioActivo: string | null;
    concentracion: string | null;
  };
  condicionVenta: CondicionVenta;
  controlado: boolean;
  cantidad: number;
  pacienteNombre: string;
  pacienteDocumento: string | null;
  medicoNombre: string;
  medicoMatricula: string;
  recetaNumero: string | null;
  recetaFecha: string;
  almacen: { id: number; nombre: string };
  despachadoPor: { id: number; nombre: string };
  /** La venta se anuló: el asiento queda, marcado. */
  anuladaEn: string | null;
}

export interface PagoInput {
  formaPagoId: number;
  monto: number;
  recibido?: number;
  /** Belleza: el código del vale con el que se paga esta parte (forma "Gift card"). */
  giftCardCodigo?: string;
  /**
   * Cobrado con el QR del banco: el cobro (`/cobros-qr`) que el banco ya
   * confirmó. El backend comprueba que esté pagado, cubra el monto y no se haya
   * usado en otra venta.
   */
  pagoQrId?: number;
}

/** Cómo va un cobro por QR del banco en la caja (`/cobros-qr/:id`). */
export interface CobroQrEstado {
  id: number;
  /** PENDIENTE (esperando) · PAGADO · ANULADO · VENCIDO. */
  estado: "PENDIENTE" | "PAGADO" | "ANULADO" | "VENCIDO";
  monto: number;
  venceEn: string;
  pagadoEn: string | null;
}

/** Datos del fiado cuando la venta se cobra a crédito. */
export interface CreditoInput {
  clienteId?: number;
  clienteNombre?: string;
  clienteTelefono?: string;
  /** ISO 8601 con offset (el backend lo exige así). */
  fechaCompromiso: string;
  nota?: string;
  /** Techo con el que nace la ficha de un cliente nuevo. */
  limiteCredito?: number;
  /** Firma del encargado cuando la venta pasa el techo del cliente. */
  autorizadorUsername?: string;
  autorizadorPin?: string;
  /**
   * Fiado cobrado sin internet (cola offline): el servidor lo acepta aunque
   * pase el techo, porque ya se fió con el cliente adelante.
   */
  encolado?: boolean;
}

export interface VentaInput {
  clienteRequestId?: string;
  almacenId?: number;
  detalles: DetalleVentaInput[];
  /** Vacío/ausente en un pedido contra entrega: todavía no se cobró nada. */
  pagos?: PagoInput[];
  tipoPedido?: TipoPedido;
  clienteNombre?: string;
  clienteDireccion?: string;
  clienteTelefono?: string;
  repartidorId?: number;
  tarifaEnvio?: number;
  prepagado?: boolean;
  minutosEstimados?: number;
  notaPedido?: string;
  /** El pin del delivery, opcional (20-nov): el repartidor lo ve en su mapa. */
  latitud?: number;
  longitud?: number;
  credito?: CreditoInput;
  /** Agenda: la cita que cobra esta venta. La venta la completa (§10). */
  citaId?: number;
  /** El anticipo por QR de la reserva que esta venta descuenta (17-dic-2026). */
  anticipoCita?: number;
  // Cupones y promociones: el descuento lo calcula el backend. Mandar
  // `descuentosEsperados` (lo que devolvió /ventas/cotizar) es lo que prende el
  // motor en esta venta; sin él la venta es la de siempre.
  // `clienteId` también es la ficha de quien compra un paquete o usa una
  // sesión (agenda fase 3).
  clienteId?: number;
  cupones?: string[];
  descuentosEsperados?: { promocionId: number; monto: number }[];
  /** Belleza: propina por profesional. No suma al total ni a los pagos. */
  propinas?: { recursoId: number; monto: number; formaPagoId: number }[];
}

export interface Repartidor {
  id: number;
  nombre: string;
  zona: string | null;
  vehiculo: string | null;
  /** Su sucursal (null: toda la organización). Un backend viejo no lo manda. */
  sucursalId?: number | null;
}

/** Anular pide el PIN siempre; el cajero además manda el usuario que autoriza. */
export interface AnularVentaInput {
  autorizadorUsername?: string;
  autorizadorPin?: string;
  /** Por qué se anula: queda guardado con la venta. */
  motivo?: string;
}

/**
 * Modificar una venta ya cobrada (`POST /ventas/:id/modificar`). El PIN y el
 * motivo van siempre, como al anular.
 */
export interface ModificarVentaInput {
  /** Cómo tiene que QUEDAR la venta. */
  detalles: DetalleVentaInput[];
  /** `vecesModificada` de la venta cuando se abrió (0 si nunca). */
  version: number;
  /** El total nuevo que vio la cajera: si el servidor calcula otro, rechaza. */
  totalEsperado: number;
  motivo: string;
  autorizadorUsername?: string;
  autorizadorPin: string;
  /** Si el total sube: con qué paga el cliente la diferencia. */
  pagos?: PagoInput[];
  /** Si el total baja: por qué medio se le devuelve la diferencia. */
  devolucionFormaPagoId?: number;
  /** La misma en cada reintento del mismo cambio. */
  clienteRequestId: string;
}

// ── Créditos (fiado) ────────────────────────────────────────────────────────

export type EstadoCredito = "PENDIENTE" | "ABONADO" | "PAGADO" | "ANULADO";

export interface Credito {
  id: number;
  codigo: string | null;
  ventaId: number;
  comprobante?: string | null;
  fechaVenta?: string;
  clienteId: number;
  clienteNombre: string;
  clienteTelefono: string | null;
  montoTotal: number;
  adelanto: number;
  pagado?: number;
  saldo: number;
  /** 0..1 — cuánto del total ya se abonó. */
  progreso?: number;
  fechaCompromiso: string;
  estado: EstadoCredito;
  abonos?: number;
  vencido: boolean;
  diasVencido?: number;
  /** Días que lleva pasado el compromiso. Es el nombre que usa el backend. */
  diasAtraso?: number;
  /** Días que faltan para vencer. 0 = vence hoy. */
  diasParaVencer?: number;
  nota?: string | null;
  /**
   * El local de la venta que abrió la cuenta (`venta.almacen`). Opcional: un
   * backend anterior a PLAN-SUCURSAL-TOTAL no lo manda, y una cuenta vieja
   * puede venir sin local. Se muestra sólo con 2+ locales entre las filas.
   */
  sucursal?: { id: number; nombre: string } | null;
}

/** Un renglón de lo que se llevó fiado, como lo trae el detalle del crédito. */
export interface LineaCredito {
  producto: string;
  cantidad: number;
  precio: number;
  subtotal: number;
}

/**
 * Un cobro registrado contra la cuenta. Cada parte de un abono mixto es uno
 * (el backend guarda el efectivo y el QR por separado, para el arqueo). El
 * adelanto NO viene acá: viajó en los pagos de la venta.
 */
export interface PagoCredito {
  id: number;
  monto: number;
  formaPago: string;
  fecha: string;
  /** Quién lo cobró. */
  usuario: string | null;
  nota?: string | null;
}

/** GET /creditos/:id — el crédito con lo que el listado no trae. */
export interface CreditoDetalle extends Credito {
  /** La nota de la FICHA del cliente ("paga los viernes"); `nota` es la de esta cuenta. */
  clienteNota?: string | null;
  /** Quién registró el fiado. */
  registradoPor?: string | null;
  detalles?: LineaCredito[];
  pagos?: PagoCredito[];
}

export interface ClienteCredito {
  id: number;
  nombre: string;
  telefono: string | null;
  nota: string | null;
  saldoTotal: number;
  montoVencido: number;
  creditosAbiertos: number;
  vecesFiado: number;
  /** Techo de deuda que le fijó el dueño. null = sin límite. */
  limiteCredito: number | null;
  /** Cuánto más se le puede fiar hoy. null cuando no tiene límite. */
  disponible: number | null;
}

/** Un abono simple lleva monto+forma; uno mixto reparte en varias formas. */
export interface AbonoInput {
  monto?: number;
  formaPagoId?: number;
  pagos?: { monto: number; formaPagoId: number }[];
  nota?: string;
  /**
   * Identidad del cobro, la misma en cada reintento: el backend no lo registra
   * dos veces (BUG-cobro-4). Ver `useIntentoDeCobro`.
   */
  clienteRequestId?: string;
}

export type FiltroCredito = "por_cobrar" | "vencidos" | "vencen_pronto" | "pagados";

// ── Usuarios ────────────────────────────────────────────────────────────────

export interface Usuario {
  id: number;
  nombre: string;
  /** El backend devuelve el username bajo la clave `usuario`. */
  usuario: string;
  /** Código legado (ver `Rol`): no se decide nada con él. */
  rol: Rol;
  /** El rol del negocio (PLAN-ROLES-NEGOCIO §8). */
  rolId?: number | null;
  rolNombre?: string | null;
  esAdministrador?: boolean;
  activo: boolean;
  email: string | null;
  telefono: string | null;
  notas: string | null;
  zona: string | null;
  vehiculo: string | null;
  creado: string;
  ultimoLogin: string | null;
  /**
   * A qué sucursal pertenece. **`null` = toda la organización** (el dueño, que
   * ve el consolidado), no "sin asignar" — mostrarlo como un dato faltante
   * invitaría a "arreglarlo" atando al dueño a un solo local.
   */
  sucursalId: number | null;
  /** Nombre de esa sucursal, para no tener que cruzarlo con la lista. */
  sucursal: string | null;
  sucursalDesde: string | null;
  /** El PIN nunca sale del backend; sólo se sabe si tiene uno cargado. */
  tienePin: boolean;
}

export interface CrearUsuarioInput {
  nombre: string;
  username: string;
  password: string;
  /** El rol del negocio. */
  rolId: number;
  email?: string;
  telefono?: string;
  notas?: string;
  zona?: string;
  vehiculo?: string;
  /** null u omitido = toda la organización. Sólo lo fija un admin de negocio. */
  sucursalId?: number | null;
}

/**
 * Los opcionales viajan como cadena vacía cuando se quieren borrar: mandar
 * null sería indistinguible de "no tocar este campo" y el dato quedaría
 * pegado para siempre (misma convención que la app Android).
 */
/** Cuántos usuarios activos hay y cuántos permite el plan (`maximo: null` = sin tope). */
export interface CupoUsuarios {
  maximo: number | null;
  ocupados: number;
  alLimite: boolean;
}

export interface ActualizarUsuarioInput {
  nombre?: string;
  /** Con el que entra al sistema. Sólo si cambia: el backend lo pasa a minúsculas y revisa que esté libre. */
  username?: string;
  /** Sólo si cambia: el backend no deja asignar lo que el actor no puede dar. */
  rolId?: number;
  email?: string;
  telefono?: string;
  notas?: string;
  zona?: string;
  vehiculo?: string;
  /**
   * Acá `null` SÍ es un valor: "pasalo a toda la organización". Es la
   * excepción a la regla de la cadena vacía de arriba, porque el campo es un
   * id y no un texto — el backend distingue ausente (no tocar) de null.
   */
  sucursalId?: number | null;
}

// ── Dashboard y licencia ────────────────────────────────────────────────────

export interface Dashboard {
  articulos: number;
  almacenes: number;
  /**
   * Si el negocio controla su stock (Configuración › Inventario y stock).
   * Sin el dato (un backend anterior), sí: es como funcionó siempre.
   */
  controlaStock?: boolean;
  totalInventario: number;
  bajoStock: number;
  stockCritico: {
    id: number;
    nombre: string;
    stock: number;
    stockMinimo: number;
    /** A quién se le vuelve a pedir. Sólo lo carga la ficha de farmacia. */
    laboratorio?: string | null;
    /**
     * Sólo en el consolidado ("Todas las sucursales"): los locales donde está
     * bajo el mínimo, con su stock. `stock` de arriba es el del más
     * comprometido. Ausente con un local elegido o en un backend anterior.
     */
    sucursales?: { almacenId: number; nombre: string; stock: number; stockMinimo: number }[];
  }[];
  movimientos: {
    id: number;
    comprobante: string | null;
    tipo: TipoMovimiento;
    estado: EstadoDocumento;
    fecha: string;
    almacen: string;
    items: number;
    monto: number;
  }[];
}

/** Configuración › Inventario y stock: si el stock frena la venta (09-nov). */
export interface EstadoControlStock {
  controlaStock: boolean;
  /** En una farmacia no: el lote y el vencimiento salen del stock. */
  sePuedeApagar: boolean;
}

/** Lo contado de un artículo en un local, para volver a controlar el stock. */
export interface LineaConteo {
  productoId: number;
  cantidad: number;
}

export type SituacionLicencia =
  | "activa"
  | "prueba"
  | "por_vencer"
  | "en_gracia"
  | "vencida"
  | "suspendida"
  | "plataforma";

export interface EstadoLicencia {
  vencimiento: string | null;
  diasGracia: number;
  urlPago: string;
  situacion: SituacionLicencia;
  vigente: boolean;
  diasRestantes: number | null;
  diasParaBloqueo: number | null;
  mensaje: string;
  /**
   * Código de activación del negocio (BMD-XXXX). Es con lo que la pantalla de
   * pago pide el QR: la licencia bloqueada rechaza todo request autenticado,
   * así que no se puede pedir con el token.
   */
  codigoActivacion?: string | null;
  /**
   * Las features del negocio, para repintar el menú sin volver a loguearse.
   *
   * Viaja acá y no en un endpoint propio porque este estado ya se consulta
   * solo (cada 15 min y al volver a la pestaña): sumar el campo no cuesta
   * ningún request. Opcional porque un backend anterior a sep-2026 no lo
   * manda, y en ese caso el menú se queda con lo del login, como antes.
   */
  features?: string[];
  /**
   * Huella de los permisos del usuario (PLAN-ROLES §8.1): si no coincide con
   * la de la sesión, se vuelven a pedir a `/auth/me`. Opcional: un backend
   * anterior no la manda.
   */
  permisosVersion?: string;
  /** Lo mismo que `negocio.pedidosWeb` del login, para repintar el menú sin volver a entrar. */
  pedidosWeb?: boolean;
  /** Lo mismo que `negocio.usaAgregados` del login: si se apaga en otra pantalla, ésta se entera. */
  usaAgregados?: boolean;
  /** Lo mismo que `negocio.agregadosEnPos` / `agregadosEnPagina` del login (§8.1). */
  agregadosEnPos?: boolean;
  agregadosEnPagina?: boolean;
  /** Lo mismo que `negocio.pos` del login: si el dueño lo cambia desde otro equipo, la caja abierta se entera. */
  pos?: Partial<ConfigPos> | null;
  /** Lo mismo que `negocio.conteo` del login: si el dueño lo cambia desde otro equipo, la caja abierta se entera. */
  conteo?: Partial<ConfigConteo> | null;
  /**
   * Lo mismo que `negocio.recetas` del login (27-nov), crudo: si el dueño las
   * prende o apaga desde otro equipo, la sesión abierta se entera. Sólo viaja en
   * el restaurante; ausente, queda lo que había.
   */
  recetas?: Partial<SesionRecetas> | null;
  /** Lo mismo que `negocio.entregaPedidosWeb` / `servicioDeliveryExterno` del login (§2.6). */
  entregaPedidosWeb?: EntregaPedidosWeb;
  servicioDeliveryExterno?: string | null;
  /** Lo mismo que `negocio.variante` del login: si el panel la cambia, la sesión abierta se entera. */
  variante?: string | null;
  /** Lo mismo que `negocio.diaCierreMes` del login: si el dueño lo cambia en otro equipo, éste se entera. */
  diaCierreMes?: number;
  /** Lo mismo que `negocio.usaSobras` del login. */
  usaSobras?: boolean;
  /**
   * Paleta y perfil del negocio, por lo mismo que `features`: si el panel le
   * cambia la paleta, la pestaña abierta se repinta sola. `perfilVersion`
   * cambia cuando cambia cualquiera de los dos, y es lo único que se compara.
   */
  tema?: TemaNegocio | null;
  perfil?: PerfilRubro | null;
  perfilVersion?: number | null;
  /**
   * Plan Emprendedor (§4.2): el contador del día y el saldo de créditos. Viaja
   * acá por lo mismo que `features`: este estado ya se consulta solo cada
   * 15 min. Con `ilimitado` (Básico, Profesional) o ausente, nada cambia.
   */
  cupo?: CupoEstado;
}

// -- Pago de la licencia por QR (pantalla pública /pagar) --------------------

/** El QR con el que un negocio paga su licencia. */
export interface CobroQr {
  alias: string;
  monto: number;
  moneda: string;
  /** MENSUAL | SEMESTRAL | ANUAL */
  periodo: string;
  /** Meses que cubre el cobro (1, 6 o 12). */
  meses: number;
  /** PENDIENTE | PAGADO | ANULADO | VENCIDO */
  estado: string;
  venceEn: string;
  /** Data URL de la imagen. Sólo viene al generarlo, no al consultar estado. */
  imagenQr?: string;
}

/** Períodos que el cliente puede elegir al pagar su licencia. */
export type PeriodoCobrable = "MENSUAL" | "SEMESTRAL" | "ANUAL";

/**
 * Una opción de pago, tal como la calcula el BACKEND.
 *
 * Los montos no se calculan en el front a propósito: si la pantalla armara el
 * total, cualquiera podría pagar lo que quisiera.
 */
export interface OpcionPago {
  periodo: PeriodoCobrable;
  meses: number;
  total: number;
  /** Lo que "sale por mes" con ese plazo, para comparar de un vistazo. */
  mensualEquivalente: number;
  /** Cuánto se ahorra contra pagar mes por mes. 0 en el mensual. */
  ahorro: number;
  /** Fracción: 0.075 = 7,5 %. */
  descuento: number;
  /**
   * Hasta cuándo queda cubierto el negocio si paga ESTE plazo ("yyyy-MM-dd").
   *
   * Lo calcula el backend con la misma función que aplica el pago
   * (`baseDeExtension` + `avanzarVencimiento`): si el front lo estimara por su
   * cuenta, podría prometer una fecha y aplicarse otra.
   */
  cubreHasta: string;
}

export interface OpcionesPagoLicencia {
  plan: string;
  moneda: string;
  /** Hasta cuándo está cubierto hoy ("yyyy-MM-dd"), o null si nunca tuvo. */
  vencimientoActual: string | null;
  /** Si ya venció: cambia el texto ("vencida el…" en vez de "vence el…"). */
  vencida: boolean;
  opciones: OpcionPago[];
}

/** Lo que devuelve el sondeo mientras se espera el pago. */
export interface EstadoCobroQr {
  alias: string;
  estado: string;
  monto: number;
  venceEn: string;
  pagadoEn: string | null;
}

// ── Reportes ────────────────────────────────────────────────────────────────

/** Rango que aceptan todos los reportes (ISO). Sin él, últimos 7 días. */
export interface RangoReporte {
  desde?: string;
  hasta?: string;
  /**
   * Sucursal de la que se piden los numeros. **Ausente = todas**, el
   * consolidado del negocio.
   *
   * Viaja con el rango y no aparte porque es el otro filtro que TODOS los
   * reportes comparten: como cada llamada hace `qs({ ...rango })`, agregarlo
   * aca lo mando a los 23 endpoints de una.
   */
  sucursalId?: number;
  /**
   * Sólo en un billar: a qué hora termina la jornada (minutos desde la
   * medianoche, ver `lib/jornada.ts`). Con él, `rangoParaApi` arma cada día de
   * la hora del corte a la misma hora del día siguiente, porque el billar
   * cierra a las 2 a. m. Ausente = el día del calendario, como siempre. No
   * viaja al backend: `rangoParaApi` lo saca.
   */
  corteMin?: number;
}

export interface ResumenReportes {
  totales?: {
    ventas: number;
    ingresos: number;
    ticketPromedio: number;
    anuladas: number;
    pendientes: number;
  };
  [k: string]: unknown;
}

export interface TopProducto {
  id: number;
  nombre: string;
  cantidad: number;
  total: number;
  [k: string]: unknown;
}

// ── Historial de costos de un artículo ──────────────────────────────────────

/** Una compra de este artículo: a cuánto llegó y contra qué se compara. */
export interface CompraCosto {
  movimientoId: number;
  fecha: string;
  comprobante: string | null;
  descripcion: string | null;
  almacen: string | null;
  cantidad: number;
  costoUnitario: number;
  total: number;
  /** A cuánto venía antes de esta compra; null en la más vieja de la lista. */
  costoAnterior: number | null;
  /** % contra la compra anterior: + llegó más caro, − más barato. */
  variacion: number | null;
  /** Es la compra que dejó el costo que hoy muestra la ficha. */
  esCostoActual: boolean;
}

/** `GET /productos/:id/costos` — vale también para insumos. */
export interface HistorialCostos {
  productoId: number;
  nombre: string;
  esInsumo: boolean;
  unidad: string | null;
  /** El que está cargado hoy en la ficha del artículo. */
  costoActual: number;
  /** El de la compra más reciente; null si nunca se compró con costo. */
  ultimoCosto: number | null;
  costoMinimo: number | null;
  costoMaximo: number | null;
  /** Promedio ponderado por cantidad (no simple): plata / unidades. */
  costoPromedio: number | null;
  cantidadTotal: number;
  montoTotal: number;
  compras: CompraCosto[];
}

// ── Finanzas: historial de ventas y compras ─────────────────────────────────
// Los ocho reportes de la sección Finanzas de la app. Los contratos salen de
// `reportes.service.ts`; los montos ya vienen redondeados y las fechas como
// ISO 8601 UTC.

/** Paginación común a los cinco reportes paginados. Siempre bajo `pagina`. */
export interface PaginaMeta {
  page: number;
  limite: number;
  /** Filas del rango COMPLETO, no de la página. */
  total: number;
  totalPaginas: number;
}

export interface ReporteVentasGeneral {
  totales: {
    ventas: number;
    ingresos: number;
    ticketPromedio: number;
    anuladas: number;
    pendientes: number;
  };
  vendedores: { id: number; nombre: string }[];
  items: {
    id: number;
    comprobante: string;
    fecha: string;
    cliente: string;
    vendedor: string;
    estado: EstadoDocumento;
    /** Nombre de la forma de pago, o "Mixto" / "Sin cobrar". */
    metodoPago: string;
    articulos: number;
    /**
     * De que local salio. Null en las respuestas viejas y en negocios de una
     * sola sucursal, donde la columna no se muestra.
     */
    sucursal?: string | null;
    total: number;
  }[];
  pagina: PaginaMeta;
}

export interface ReporteVentasDetalle {
  totales: {
    /** Unidades: puede ser fraccionario (venta por peso). */
    productos: number;
    recaudado: number;
    precioPromedio: number;
    lineas: number;
  };
  items: {
    ventaId: number;
    comprobante: string;
    fecha: string;
    vendedor: string;
    producto: string;
    codigo: string | null;
    cantidad: number;
    precio: number;
    subtotal: number;
    /** De que local salio (ver ReporteVentasGeneral). */
    sucursal?: string | null;
  }[];
  pagina: PaginaMeta;
}

/** FUTURO se pinta distinto de un 0 real: todavía no pasó. */
export type EstadoMesVentas = "FUTURO" | "CON_VENTAS" | "SIN_VENTAS";

export interface ReporteVentasMensual {
  anio: number;
  /** Años del selector, ascendente. */
  anios: number[];
  /** Siempre 12, enero a diciembre. */
  meses: {
    mes: number;
    nombre: string;
    /** De qué día a qué día va, sólo si el mes del negocio no es el del calendario. */
    desde?: string;
    hasta?: string;
    ventas: number;
    total: number;
    estado: EstadoMesVentas;
  }[];
  totales: {
    ventas: number;
    total: number;
    mesesConVentas: number;
    /** Sobre los meses CON ventas, no dividido por 12. */
    promedioMensual: number;
    mejorMes: { nombre: string; total: number } | null;
  };
}

/** De qué son las líneas de la compra. VACIO = el movimiento no tiene líneas. */
export type OrigenCompra = "INSUMO" | "PRODUCTO" | "MIXTO" | "VACIO";

export interface ReporteComprasGeneral {
  totales: {
    compras: number;
    invertido: number;
    promedioCompra: number;
    anuladas: number;
    pendientes: number;
  };
  items: {
    id: number;
    comprobante: string;
    fecha: string;
    almacen: string;
    descripcion: string | null;
    estado: EstadoDocumento;
    origen: OrigenCompra;
    articulos: number;
    total: number;
  }[];
  pagina: PaginaMeta;
}

export interface ReporteComprasDetalle {
  totales: {
    articulos: number;
    costoTotal: number;
    costoPromedio: number;
    lineas: number;
  };
  items: {
    compraId: number;
    comprobante: string;
    fecha: string;
    almacen: string;
    producto: string;
    codigo: string | null;
    esInsumo: boolean;
    unidad: string | null;
    cantidad: number;
    costo: number;
    subtotal: number;
  }[];
  pagina: PaginaMeta;
}

export type EstadoMesCompras = "FUTURO" | "CON_COMPRAS" | "SIN_COMPRAS";

export interface ReporteComprasMensual {
  anio: number;
  anios: number[];
  meses: {
    mes: number;
    nombre: string;
    /** De qué día a qué día va, sólo si el mes del negocio no es el del calendario. */
    desde?: string;
    hasta?: string;
    compras: number;
    total: number;
    estado: EstadoMesCompras;
  }[];
  totales: {
    compras: number;
    total: number;
    mesesConCompras: number;
    promedioMensual: number;
    mayorMes: { nombre: string; total: number } | null;
  };
}

/** El documento de una compra: para nosotros, un movimiento de ENTRADA. */
export interface ReporteCompraDocumento {
  id: number;
  comprobante: string;
  fecha: string;
  fechaAprobacion: string | null;
  almacen: string;
  descripcion: string | null;
  estado: EstadoDocumento;
  origen: OrigenCompra;
  articulos: number;
  total: number;
  items: {
    producto: string;
    codigo: string | null;
    esInsumo: boolean;
    unidad: string | null;
    cantidad: number;
    costo: number;
    subtotal: number;
    descripcion: string | null;
  }[];
}

/** COBRO_CREDITO no es un movimiento de caja: es un abono de fiado en efectivo. */
export type ClaseMovimientoCaja = "INGRESO" | "EGRESO" | "COBRO_CREDITO";

export interface ReporteMovimientosCaja {
  /**
   * Siempre de los dos sentidos y del período completo, aunque haya filtro
   * puesto: si no, el neto mentiría.
   */
  totales: {
    entradas: number;
    salidas: number;
    neto: number;
    movimientos: number;
    cobrosCredito: number;
  };
  items: {
    /** OJO: colisiona entre clases (dos tablas distintas). Ver la key de la lista. */
    id: number;
    clase: ClaseMovimientoCaja;
    fecha: string;
    concepto: string;
    detalle: string | null;
    usuario: string | null;
    /** El turno (caja) al que pertenece. */
    turnoId: number;
    /** Siempre positivo: el signo lo da `clase`. */
    monto: number;
    /** Billar (25-oct): el motivo, si se registró con uno. Un backend anterior no lo manda. */
    origen?: string | null;
    /** El local de la caja del movimiento (§9.3). Un backend anterior no lo manda. */
    sucursal?: { id: number; nombre: string } | null;
  }[];
  pagina: PaginaMeta;
  /**
   * Billar (25-oct): los movimientos anulados del período, con quién los anuló.
   * Un anulado y su anulación no son plata que entró ni que salió: no están en
   * `items` ni en los totales. Un backend anterior no lo manda.
   */
  anulados?: {
    id: number;
    clase: "INGRESO" | "EGRESO";
    fecha: string;
    concepto: string;
    usuario: string | null;
    turnoId: number;
    monto: number;
    origen: string | null;
    anuladoPor: string | null;
    anuladoEn: string;
  }[];
  /**
   * Billar (25-oct): lo que quedó de cada motivo en el período (sólo los
   * movimientos con motivo, sin lo anulado). Vacío o ausente fuera del billar.
   */
  porMotivo?: { codigo: CodigoMotivoEfectivo; monto: number; cantidad: number }[];
}

/** Una categoría de «Productos vendidos» con sus productos, igual para las ventas y para cada plataforma. */
export interface CategoriaVendida {
  nombre: string;
  unidades: number;
  total: number;
  items: {
    nombre: string;
    cantidad: number;
    precio: number;
    total: number;
    /** El artículo (backend del 25-oct): la key de la fila, que el nombre se repite. */
    productoId?: number;
    /**
     * Billar (25-oct): es el "Tiempo de mesa", no un producto que salió. La
     * pantalla lo muestra aparte y no lo cuenta como unidades.
     */
    tiempoMesa?: boolean;
    /**
     * Se vendió a más de un precio unitario (backend del 25-oct): `precio` es
     * el promedio y no se muestra como precio, aunque multiplique justo.
     */
    variosPrecios?: boolean;
    /**
     * De `cantidad`, lo que salió en ventas al fiado (backend del 11-nov).
     * El producto está contado entero: salió ese día, la plata entra después.
     * Sólo viene si es más que cero.
     */
    fiado?: number;
  }[];
}

/**
 * Lo que salió en los pedidos de una plataforma de delivery en ese turno
 * (backend del 16-nov, PLAN-PEDIDOS-PLATAFORMA §11): pedidos vivos, sin los
 * anulados. Lo paga la app de delivery, no la caja: no suma al total vendido.
 */
export interface PlataformaVendida {
  plataforma: Plataforma;
  pedidos: number;
  unidades: number;
  /** La suma de sus renglones (bruto, al precio de la app), antes de los descuentos. */
  total: number;
  /**
   * Lo que la app descontó en esos pedidos (CONTRATO-PRECIO-PLATAFORMA, 19-nov).
   * Ausente o 0 = sin descuentos (un backend viejo no lo manda). Lo que paga la
   * app es `total − descuentos` (ver `totalDePlataforma`).
   */
  descuentos?: number;
  categorias: CategoriaVendida[];
  /**
   * Cada pedido de esa app, del más viejo al más nuevo (backend del 8-dic).
   * Kevin, 8-dic: cada pedido con SU descuento y SU total, no sumados. Ausente
   * en un backend anterior: la sección queda como siempre, con «Descuentos».
   */
  detalle?: PedidoDeApp[];
}

/** Un pedido de Yango/PedidosYa dentro de «Productos vendidos». */
export interface PedidoDeApp {
  id: number;
  /** El N° de la app; null si no lo cargaron. */
  codigoExterno: string | null;
  /** ISO. */
  fecha: string;
  usuario: string | null;
  observaciones: string | null;
  /** = total + descuento. */
  subtotal: number;
  /** El de ESTE pedido; 0 si no tuvo. */
  descuento: number;
  /** Lo que paga la app por ESTE pedido (neto). */
  total: number;
  lineas: LineaDeApp[];
}

export interface LineaDeApp {
  productoId: number | null;
  nombre: string;
  cantidad: number;
  /** C/u, al precio de la app. */
  precio: number;
  subtotal: number;
  /** true = topping cobrado que cuelga de otra línea. */
  agregado: boolean;
}

/**
 * Las ventas del turno que se pagaron de una misma forma (backend del 16-nov,
 * PLAN-PEDIDOS-PLATAFORMA §11 bis). Es una partición exacta de las ventas: la
 * suma de `unidades` y `total` de todas las secciones da las de la respuesta.
 */
export interface MedioVendido {
  /** Clave estable: 'EFECTIVO' | 'QR' | 'MIXTO' | 'FIADO' | 'OTRO:<nombre>'. */
  medio: string;
  /** Lo que se ve: «Efectivo», «QR», «Mixto», «Al fiado» o el nombre de la forma de pago. */
  nombre: string;
  ventas: number;
  unidades: number;
  total: number;
  categorias: CategoriaVendida[];
}

/** Lo que salió del mostrador en un turno, agrupado por categoría. */
export interface ReporteCierreProductos {
  categorias: CategoriaVendida[];
  unidades: number;
  total: number;
  /** Productos DISTINTOS, no suma de unidades. */
  lineas: number;
  /**
   * Los pedidos de Yango y PedidosYa del turno, aparte (§11). Sólo las
   * plataformas con algún pedido; ausente o vacío si no hubo. NO está dentro
   * de `unidades`, `total` ni `lineas`.
   */
  plataformas?: PlataformaVendida[];
  /**
   * Las mismas ventas repartidas por forma de pago (§11 bis). Ausente en un
   * backend anterior: la lista queda como siempre.
   */
  porMedio?: MedioVendido[];
  /** Ventas y pedidos de plataforma juntos: cuántas unidades salieron y de qué categoría (§11 bis). */
  todo?: { unidades: number; total?: number; categorias: { nombre: string; unidades: number }[] };
  /** Lo que salió al fiado en el turno (backend del 11-nov). Sólo si hubo. */
  fiado?: FiadoDelTurno;
  /**
   * Lo cobrado de fiados en esta caja (backend del 11-nov): plata que entró
   * sin producto, porque esos productos salieron el día que se fiaron. Sólo si hubo.
   */
  cobrosDeFiado?: { total: number };
}

/**
 * Lo que salió al fiado en un turno: el producto se cuenta el día que se fía
 * (y queda marcado en la lista); esto dice cuánto fue y cuánto no entró.
 */
export interface FiadoDelTurno {
  ventas: number;
  unidades: number;
  /** Lo vendido en esas ventas; ya está dentro del total de la lista. */
  total: number;
  /** De eso, lo que el cliente dejó el mismo día: sí entró. */
  adelantos: number;
  /** Lo que quedó debiendo (`total − adelantos`): el "Al fiado" del cierre. */
  porCobrar: number;
}

/** Lo que costó y lo que dejó: en cada producto, en cada categoría y en el turno. */
interface CostoYGanancia {
  costo: number;
  ganancia: number;
}

/**
 * La comida del personal de un turno (CONTRATO-comida-personal §1.5, 10-dic):
 * las comidas NO anuladas que se registraron contra esa caja, al costo de ese
 * momento. Sólo viaja en la ruta de la ganancia (la del dueño): la lista que ve
 * la cajera no la trae.
 */
export interface ComidaPersonalDelTurno {
  veces: number;
  /** La suma de las cantidades de todas las comidas. */
  platos: number;
  costo: number;
  comidas: {
    id: number;
    /** ISO. */
    fecha: string;
    para: string | null;
    lineas: { nombre: string; cantidad: number; armadoTexto: string | null }[];
    costo: number;
  }[];
}

/**
 * Lo mismo que `ReporteCierreProductos`, en el mismo orden, con costo y
 * ganancia. Sólo con rentabilidad: es lo que el dueño no le muestra a la cajera.
 */
export interface ReporteCierreGanancia extends Omit<ReporteCierreProductos, "categorias">, CostoYGanancia {
  /**
   * La comida del personal del turno. NO está dentro de `costo` ni de `ganancia`: la pantalla la
   * muestra debajo y calcula «Queda». Ausente con un backend anterior.
   */
  comidaPersonal?: ComidaPersonalDelTurno;
  categorias: (Omit<ReporteCierreProductos["categorias"][number], "items"> &
    CostoYGanancia & {
      items: (ReporteCierreProductos["categorias"][number]["items"][number] &
        CostoYGanancia & {
          /**
           * De `costo`, lo que fue de empaques para llevar (8-dic). Sólo viene si es mayor a 0 y ya está
           * incluido en `costo`: es un «de los cuales», no se suma.
           */
          costoEmpaques?: number;
        })[];
    })[];
}


// ── Gastos operativos ───────────────────────────────────────────────────────
//
// La regla que gobierna el modulo: **un gasto NO es un movimiento de caja**.
// Son dos libros distintos. El del resultado dice que gasto el negocio este
// mes (el alquiler de septiembre es de septiembre aunque se pague en octubre);
// el del efectivo, que salio del cajon. Mezclarlos hace que ninguno cierre.
//
// Espejo de `GastoDto.kt` en Android: los dos leen el mismo backend y tienen
// que entender lo mismo.

/** Cuanto se pago del gasto. Lo decide el servidor, no la pantalla. */
export type EstadoGasto = "PENDIENTE" | "PARCIAL" | "PAGADO";

/** Las pestanas de la lista. VENCIDOS no es un estado: cruza PENDIENTE y
 *  PARCIAL con la fecha, que es como el dueno mira la pantalla. */
/**
 * `ATRASADOS` (desde el 1-oct-2026): lo que se debe de ANTES del mes que se
 * mira. El resto de los filtros son del mes.
 */
export type FiltroGasto = "TODOS" | "PENDIENTES" | "VENCIDOS" | "PAGADOS" | "ATRASADOS";

/** Si el gasto sube cuando sube la venta o no se mueve. */
export type TipoCostoGasto = "FIJO" | "VARIABLE";

/** Con que se pago. No usa FormaPago (la de las ventas): el alquiler no se
 *  paga "fiado". */
export type MetodoPagoGasto = "EFECTIVO" | "TRANSFERENCIA" | "QR" | "TARJETA";

export type FrecuenciaGasto =
  | "MENSUAL"
  | "BIMESTRAL"
  | "TRIMESTRAL"
  | "SEMESTRAL"
  | "ANUAL";

export interface CategoriaGasto {
  /** MAYUSCULAS sin acentos ("MUSICA_EN_VIVO"). El nombre se corrige, el
   *  codigo no cambia nunca: es lo que queda pegado a cada gasto. */
  codigo: string;
  nombre: string;
  /** false = es del pack base y esta fila solo la retoca. No se puede borrar:
   *  los gastos viejos la usan. */
  propia: boolean;
  tipoCosto: TipoCostoGasto;
  activa?: boolean;
}

export interface Gasto {
  id: number;
  concepto: string;
  /** El codigo; `categoriaNombre` es como se muestra. */
  categoria: string;
  categoriaNombre: string | null;
  tipoCosto: TipoCostoGasto | null;
  monto: number;
  /** Lo que ya salio. Igual a `monto` cuando esta saldado. */
  pagado: number;
  saldo: number;
  estado: EstadoGasto;
  /** Cuando ocurrio el gasto (yyyy-MM-dd). Decide a que mes entra. */
  fecha: string;
  /** Hasta cuando hay tiempo de pagarlo. null = no vence. */
  fechaVencimiento: string | null;
  /** **Vencido no es un estado, es una condicion**: un gasto puede estar
   *  PENDIENTE y vencido, o PARCIAL y vencido. Lo calcula el servidor. */
  vencido: boolean;
  diasAtraso: number;
  diasParaVencer: number;
  metodoPago: MetodoPagoGasto | null;
  beneficiario: string | null;
  nota: string | null;
  sucursalId: number | null;
  sucursal: string | null;
  recurrente: boolean;
  numeroFactura: string | null;
  nit: string | null;
  /** Si lo cargó solo una compra aprobada (17-dic): el número del movimiento. Opcional: un backend anterior no lo manda. */
  movimientoId?: number | null;
}

/** El hero de la pantalla: total, pagado y pendiente del periodo. */
export interface ResumenGastos {
  total: number;
  pagado: number;
  pendiente: number;
  vencido: number;
  cantidad: number;
  cantidadPendientes: number;
  cantidadVencidos: number;
  cantidadPagados: number;
  /** Para el "gastos sobre las ventas del periodo". */
  ventasPeriodo: number;
  /**
   * Lo que se debe de meses ANTERIORES al período: va aparte para que total,
   * pagado y pendiente sigan siendo del mes. Opcional: un backend anterior al
   * 1-oct-2026 no lo manda.
   */
  atrasado?: GastosAtrasados;
  /**
   * Los gastos del período que NO son de ningún local (el alquiler de la
   * oficina, el contador) y por eso no están en las cifras de arriba cuando se
   * mira UNA sucursal. Viaja siempre; al usuario atado a un local le llega en
   * cero. Opcional: un backend anterior a PLAN-SUCURSAL-TOTAL no lo manda.
   */
  generales?: { total: number; cantidad: number };
}

/** Gastos de meses anteriores que todavía tienen saldo. */
export interface GastosAtrasados {
  cantidad: number;
  saldo: number;
  /** Cuántos de esos ya pasaron su fecha de vencimiento. */
  vencidos: number;
}

/** Lo que el formulario manda para crear o corregir un gasto. */
export interface GastoInput {
  concepto: string;
  categoria: string;
  monto: number;
  fecha: string;
  fechaVencimiento?: string | null;
  /** true = nace pagado. Un gasto que se carga despues de pagarlo es lo mas
   *  comun. */
  pagado?: boolean;
  metodoPago?: MetodoPagoGasto | null;
  beneficiario?: string | null;
  nota?: string | null;
  sucursalId?: number | null;
  recurrente?: boolean;
  numeroFactura?: string | null;
  nit?: string | null;
}

/** Un pago contra un gasto. `monto` omitido = saldar lo que falte. */
export interface PagoGastoInput {
  monto?: number;
  fechaPago: string;
  metodoPago: MetodoPagoGasto;
}

/** La REGLA que crea un gasto sola: "el alquiler, 8.500, todos los 5". */
export interface PlantillaGasto {
  id: number;
  concepto: string;
  categoria: string;
  categoriaNombre: string | null;
  frecuencia: FrecuenciaGasto;
  /** 1-31. Un 31 en un mes que no lo tiene cae al ultimo dia. */
  diaDelMes: number;
  /** null = **monto variable**: la luz y el agua cambian todos los meses, asi
   *  que el gasto se crea sin monto y el dueno lo completa cuando llega la
   *  factura. Es distinto de 0. */
  monto: number | null;
  activa: boolean;
  motivoPausa: string | null;
  beneficiario: string | null;
  nota: string | null;
  sucursalId: number | null;
  sucursal: string | null;
  /** Cuando dispara la proxima vez. La calcula el servidor: si la calculara la
   *  pantalla, un navegador con la fecha mal puesta mostraria otro calendario
   *  del que de verdad va a correr. */
  proximaCarga: string | null;
  ultimaCarga: string | null;
}

export interface PlantillaGastoInput {
  concepto: string;
  categoria: string;
  frecuencia: FrecuenciaGasto;
  diaDelMes: number;
  monto?: number | null;
  activa?: boolean;
  motivoPausa?: string | null;
  beneficiario?: string | null;
  nota?: string | null;
  sucursalId?: number | null;
}

// ── Carga desde Excel (farmacia) ───────────────────────────────────────────

/** Un lote de un medicamento del Excel: una fila. Sin código, es stock sin lote. */
export interface LoteImportado {
  fila: number;
  codigo?: string;
  /** AAAA-MM-DD. */
  vencimiento?: string;
  cantidad: number;
  costo?: number;
}

/** Un medicamento del Excel con todos sus lotes, como viaja al backend. */
export interface MedicamentoImportado {
  /** La primera fila del Excel en la que aparece. */
  fila: number;
  codBarra?: string;
  nombre: string;
  principioActivo?: string;
  concentracion?: string;
  formaFarmaceutica?: string;
  laboratorio?: string;
  registroSanitario?: string;
  categoria?: string;
  condicionVenta?: CondicionVenta;
  controlado?: boolean;
  manejaLote: boolean;
  precio: number;
  costo?: number;
  stockMinimo?: number;
  lotes: LoteImportado[];
}

export interface ImportarMedicamentosInput {
  /** La sucursal donde entra el stock. */
  almacenId: number;
  soloRevisar?: boolean;
  medicamentos: MedicamentoImportado[];
}

/** LISTO = se va a crear (al revisar). EXISTE = ya estaba y no se tocó, ni su stock. */
export type EstadoImportado = "LISTO" | "CREADO" | "EXISTE" | "ERROR";

export interface ResultadoImportado {
  fila: number;
  estado: EstadoImportado;
  mensaje?: string;
  productoId?: number;
}

export interface RespuestaImportacion {
  resultados: ResultadoImportado[];
  /** El ingreso "Inventario inicial" de esta tanda; null si no entró stock. */
  movimientoId: number | null;
}

// -- Plan Emprendedor: cupo diario y créditos (PLAN-EMPRENDEDOR-TECNICO §4.1) --

/**
 * El contador del día y el monedero de un negocio. Con `ilimitado: true`
 * (cualquier plan que no sea EMPRENDEDOR) el cliente no muestra nada de cupo
 * ni bloquea nada: es el caso de Omar.
 */
export interface CupoEstado {
  plan: "EMPRENDEDOR" | "BASICO" | "PRO";
  ilimitado: boolean;
  /** Día del servidor en Bolivia al que se refiere `hoy` (AAAA-MM-DD). */
  fecha: string;
  hoy: {
    /** `limite` null = ilimitado. */
    ventas: { usadas: number; limite: number | null };
    citas: { usadas: number; limite: number | null };
  };
  /** `congelado` = el plan ya no es EMPRENDEDOR: el saldo se guarda pero no se usa. */
  creditos: { saldo: number; congelado: boolean };
  creditosPorVenta: number;
  creditosPorCita: number;
  /** Gastó lo suficiente en créditos para que le convenga el Básico. */
  sugerirBasico: boolean;
}

export type UnidadCupo = "VENTA" | "CITA";

/** Lo que consumió una venta o una cita recién creada. Sólo si !ilimitado. */
export interface ConsumoVista {
  unidad: UnidadCupo;
  fuente: "CUPO" | "CREDITOS";
  /** 0 si entró por el cupo. */
  creditos: number;
  /** El estado después de esta operación. */
  cupo: CupoEstado;
}

/** Cuerpo del 403 `CUPO_AGOTADO` (ventas y agenda). */
export interface ErrorCupoAgotado {
  statusCode: 403;
  error?: "Forbidden";
  codigo: "CUPO_AGOTADO";
  message: string;
  unidad: UnidadCupo;
  cupo: CupoEstado;
}

export interface PaqueteCreditosVista {
  id: number;
  nombre: string | null;
  creditos: number;
  precio: number;
  moneda: "BOB";
  precioPorCredito: number;
  /** Cuántas ventas o cuántas citas paga el paquete (lo calcula el backend). */
  alcanzaVentas: number;
  alcanzaCitas: number;
  activo: boolean;
  orden: number;
}

/** GET /monedero/paquetes */
export interface PaquetesCreditos {
  paquetes: PaqueteCreditosVista[];
  saldo: number;
  puedeComprar: boolean;
  /** Por qué no puede comprar, listo para mostrar. */
  motivo: string | null;
  /** D24: la mensualidad pendiente cuando la licencia está en gracia o por vencer. */
  recordatorioLicencia: string | null;
}

export interface CompraCreditosVista {
  id: number;
  estado: "PENDIENTE" | "PAGADA" | "VENCIDA" | "ANULADA";
  creditos: number;
  monto: number;
  moneda: "BOB";
  metodo: "QR" | "EFECTIVO" | "TRANSFERENCIA" | "OTRO";
  paquete: { id: number; nombre: string | null; creditos: number } | null;
  /** Sólo con estado PENDIENTE y metodo QR. `imagenQr` es un data URL. */
  qr: { alias: string; imagenQr: string; venceEn: string } | null;
  creadoEn: string;
  pagadaEn: string | null;
  /** Saldo del monedero AHORA. */
  saldo: number;
  recordatorioLicencia: string | null;
}

export interface MovimientoCreditoVista {
  id: number;
  tipo: "REGALO" | "COMPRA" | "CONSUMO_VENTA" | "CONSUMO_CITA" | "DEVOLUCION" | "AJUSTE_PANEL";
  cantidad: number;
  saldoDespues: number;
  fecha: string;
  ventaId: number | null;
  citaId: number | null;
  compraId: number | null;
  motivo: string | null;
}

/** GET /monedero/movimientos */
export interface MovimientosCredito {
  saldo: number;
  movimientos: MovimientoCreditoVista[];
  siguiente: number | null;
}
