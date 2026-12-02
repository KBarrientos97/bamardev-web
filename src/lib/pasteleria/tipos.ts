/**
 * Pastelería (PLAN-TORTAS, PASTELERIA-CONTRATO.md): lo que viaja entre la web
 * y el servidor. Los montos son números en Bs y las fechas de entrega, días de
 * Bolivia ("2026-12-02") que manda el servidor: el reloj del equipo no decide.
 */

// ── Catálogo: tamaños y precio libre (§2) ───────────────────────────────────

export interface OpcionTamano {
  id: number;
  etiqueta: string;
  personas: number | null;
  /** null = la persona no tiene `ventas.ver_precios`. */
  precio: number | null;
  orden: number;
}

/** `Producto.tamanos`: la tabla que le toca al producto, con sus opciones en orden. */
export interface TamanosDeProducto {
  tablaId: number;
  nombre: string;
  /** No se vende directo: va por pedido, con anticipo. */
  soloPorPedido: boolean;
  precioDesde: number | null;
  opciones: OpcionTamano[];
}

/** «Usados antes» del extra personalizado. */
export interface SugerenciaExtra {
  descripcion: string;
  precio: number;
  ultimaVez: string;
}

// ── Tablas de tamaños (§5) ──────────────────────────────────────────────────

export interface AsignacionTabla {
  id: number;
  categoriaId: number | null;
  categoria: string | null;
  productoId: number | null;
  producto: string | null;
}

export interface TablaTamanos {
  id: number;
  nombre: string;
  soloPorPedido: boolean;
  opciones: { id: number; etiqueta: string; personas: number | null; precio: number; orden: number }[];
  asignaciones: AsignacionTabla[];
}

export interface TablaTamanosInput {
  nombre?: string;
  soloPorPedido?: boolean;
  /** La lista completa: con `id` edita ese tamaño, sin él lo crea. */
  opciones?: { id?: number; etiqueta: string; personas?: number | null; precio: number }[];
  asignaciones?: ({ categoriaId: number } | { productoId: number })[];
}

// ── Pedidos por encargo (§7 a §11) ──────────────────────────────────────────

export type EstadoPedido = "PENDIENTE" | "LISTO" | "ENTREGADO" | "CANCELADO";
export type TipoEntrega = "RECOGE" | "ENVIO";
export type VistaAgenda = "proximos" | "entregados" | "cancelados";

export interface AjustesPedidos {
  diasAnticipacion: number;
  anticipoMinimoPct: number;
  devolverAnticipo: boolean;
  /** Hay un producto de precio libre habilitado: sin él no se ofrece «Extra». */
  extraPersonalizado: boolean;
  hoy: string;
  primeraFecha: string;
}

export type CambioDeAjustes = Partial<
  Pick<AjustesPedidos, "diasAnticipacion" | "anticipoMinimoPct" | "devolverAnticipo" | "extraPersonalizado">
>;

export interface LineaPedido {
  id: number;
  productoId: number;
  producto: string;
  cantidad: number;
  precio: number;
  subtotal: number;
  tamanoId: number | null;
  tamanoNombre: string | null;
  precioLibre: boolean;
  nota: string | null;
}

export interface PagoPedido {
  id: number;
  fecha: string;
  formaPagoId: number;
  formaPago: string;
  monto: number;
  recibido: number;
  entregado: number;
  cajaId: number;
  usuario: string | null;
}

export interface FotoPedido {
  id: number;
  mime: string;
  bytes: number;
  ancho: number;
  alto: number;
  creadoEn: string;
  /** Relativa a la raíz de la API; pide la sesión. */
  url: string;
}

export interface PedidoEncargo {
  id: number;
  numero: number;
  codigo: string;
  estado: EstadoPedido;
  version: number;
  clienteNombre: string;
  clienteTelefono: string | null;
  fechaEntrega: string;
  horaEntrega: string;
  otraFecha: boolean;
  tipoEntrega: TipoEntrega;
  direccion: string | null;
  dedicatoria: string | null;
  tema: string | null;
  sucursal: { id: number; nombre: string };
  descripcion: string;
  total: number;
  anticipado: number;
  saldo: number;
  detalles: LineaPedido[];
  pagos: PagoPedido[];
  fotos: FotoPedido[];
  tomadoPor: string | null;
  creadoEn: string;
  listoEn: string | null;
  entregadoEn: string | null;
  ventaId: number | null;
  comprobante: string | null;
  canceladoEn: string | null;
  motivoCancelacion: string | null;
  anticipoDevuelto: boolean;
  /** Sólo en el detalle (no en la agenda). */
  whatsapp?: { telefono: string | null; mensaje: string };
  /** Sólo en un pedido abierto: lo que pasaría al cancelarlo. */
  cancelacion?: { devuelveAnticipo: boolean; monto: number };
  /** Al crear en el Plan Emprendedor. */
  consumo?: import("../../types").ConsumoVista;
  /** La respuesta de un reintento: no se volvió a cobrar. */
  yaExistia?: boolean;
}

export interface ResumenAgenda {
  proximos: number;
  paraHoy: number;
  atrasados: number;
  porCobrar: number;
  anticiposSinEntregar: number;
}

export interface AgendaPedidos {
  vista: VistaAgenda;
  hoy: string;
  /** Siempre de TODOS los próximos, se mire lo que se mire. */
  resumen: ResumenAgenda;
  pedidos: PedidoEncargo[];
}

/** Una línea como viaja al tomar o editar un pedido. */
export interface LineaPedidoInput {
  /** Sólo al editar: conserva su precio. */
  lineaId?: number;
  productoId: number;
  cantidad: number;
  tamanoId?: number;
  /** Precio libre: el que se cobra. */
  precio?: number;
  nota?: string;
}

export interface AnticipoInput {
  formaPagoId: number;
  monto: number;
  recibido?: number;
}

export interface CrearPedidoInput {
  clienteRequestId: string;
  clienteNombre: string;
  clienteTelefono?: string;
  fechaEntrega: string;
  horaEntrega: string;
  otraFecha: boolean;
  tipoEntrega: TipoEntrega;
  direccion?: string;
  dedicatoria?: string;
  tema?: string;
  detalles: LineaPedidoInput[];
  pagos: AnticipoInput[];
  totalEsperado: number;
  almacenId?: number;
}

/** Lo que no llega se deja; en los textos opcionales, `""` borra. */
export interface EditarPedidoInput {
  version: number;
  clienteNombre?: string;
  clienteTelefono?: string;
  fechaEntrega?: string;
  horaEntrega?: string;
  otraFecha?: boolean;
  tipoEntrega?: TipoEntrega;
  direccion?: string;
  dedicatoria?: string;
  tema?: string;
  detalles?: LineaPedidoInput[];
  totalEsperado?: number;
}

// ── Reporte de los pedidos (§13) ────────────────────────────────────────────

/** Un pedido cancelado en el período, con lo que se había cobrado. */
export interface CanceladoDelReporte {
  pedidoId: number;
  codigo: string;
  clienteNombre: string;
  canceladoEn: string;
  motivo: string | null;
  monto: number;
}

/** `GET /pedidos-encargo/reportes`. */
export interface ReportePedidos {
  desde: string;
  hasta: string;
  /** Anticipos cobrados en el período. */
  recibidos: {
    cantidad: number;
    total: number;
    porFormaPago: { formaPagoId: number; formaPago: string; monto: number; cantidad: number }[];
  };
  /** Lo que HOY sigue sin entregar: no depende del período. */
  pendientes: { pedidos: number; total: number; porCobrar: number };
  retenidos: { pedidos: number; total: number; detalle: CanceladoDelReporte[] };
  devueltos: { pedidos: number; total: number; detalle: CanceladoDelReporte[] };
  entregados: { pedidos: number; total: number };
}

// ── En la venta y en el cierre (§11 y §12) ──────────────────────────────────

/** `Venta.pedidoEncargo`: el pedido que entregó esa venta. */
export interface PedidoDelRecibo {
  id: number;
  numero: number;
  codigo: string;
  /** Lo que ya estaba cobrado antes de entregar. */
  anticipado: number;
}

/** `ResumenCaja.pedidosEncargo`: sólo lo manda una pastelería. */
export interface PedidosEnCierre {
  ajusteEfectivo: number;
  /** El efectivo de las ventas que no entregaron un pedido. */
  otrasVentasEfectivo: number;
  /** El efectivo cobrado al entregar: el saldo, sin los anticipos. */
  saldoCobradoEfectivo: number;
  anticiposRecibidos: { cantidad: number; total: number; efectivo: number };
  anticiposEnVentas: { total: number; efectivo: number };
  entregados: { cantidad: number; total: number; anticipado: number };
  sinEntregar: { cantidad: number; total: number };
  /** Ya están dentro de `egresos`. */
  devoluciones: { cantidad: number; total: number };
}
