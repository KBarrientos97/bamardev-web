import { aCentavos, cubre, esCero, excede, esPositivo } from "../dinero";
import type { PermisosDePedidos } from "./permisos";
import type { EditarPedidoInput, LineaPedidoInput, PedidoEncargo, TipoEntrega } from "./tipos";

/** Las reglas de los pedidos por encargo: puras, calcadas de las de Android. */

export const MAXIMO_DE_FOTOS = 3;

// ── El anticipo ─────────────────────────────────────────────────────────────

/** El porcentaje del total, redondeado **hacia arriba** al centavo (95,01 al 50 % = 47,51). */
export function anticipoMinimo(total: number, pct: number): number {
  const centavos = Math.round(total * 100);
  return Math.max(0, Math.ceil((centavos * pct) / 100 - 1e-9)) / 100;
}

/**
 * Lo menos que se acepta (3-dic): el porcentaje es sólo el sugerido y se puede
 * cobrar cualquier anticipo desde Bs 1. Con 0 % se guarda sin anticipo y con
 * 100 % se paga entero. La misma regla que el servidor.
 */
export function anticipoExigido(total: number, pct: number): number {
  if (pct <= 0) return 0;
  if (pct >= 100) return aCentavos(total);
  return Math.min(1, aCentavos(total));
}

export type OpcionAnticipo = "NINGUNO" | "MINIMO" | "TODO" | "OTRO";

/** Sin mínimo se ofrece «Sin anticipo»; si el mínimo es el total, no hay qué elegir. */
export function opcionesDeAnticipo(total: number, pct: number): OpcionAnticipo[] {
  const minimo = anticipoMinimo(total, pct);
  if (!esPositivo(minimo)) return ["NINGUNO", "TODO", "OTRO"];
  if (cubre(minimo, total)) return ["TODO"];
  return ["MINIMO", "TODO", "OTRO"];
}

/** El monto de la opción; null si es «Otro monto» y todavía no se escribió. */
export function montoDeAnticipo(opcion: OpcionAnticipo, total: number, pct: number, otro: number | null): number | null {
  if (opcion === "NINGUNO") return 0;
  if (opcion === "MINIMO") return anticipoMinimo(total, pct);
  if (opcion === "TODO") return aCentavos(total);
  return otro == null ? null : aCentavos(otro);
}

export type ProblemaDelAnticipo = "SIN_MONTO" | "MENOR_AL_MINIMO" | "MAYOR_AL_TOTAL";

export function problemaDelAnticipo(monto: number | null, total: number, pct: number): ProblemaDelAnticipo | null {
  if (monto == null) return "SIN_MONTO";
  if (excede(monto, total)) return "MAYOR_AL_TOTAL";
  if (!cubre(monto, anticipoExigido(total, pct))) return "MENOR_AL_MINIMO";
  return null;
}

// ── Qué se puede hacer con un pedido ────────────────────────────────────────

export const estaAbierto = (p: Pick<PedidoEncargo, "estado">) => p.estado === "PENDIENTE" || p.estado === "LISTO";

export interface AccionesDelPedido {
  entregar: boolean;
  marcarListo: boolean;
  volverAPendiente: boolean;
  registrarPago: boolean;
  editar: boolean;
  cancelar: boolean;
  fotos: boolean;
}

/** Los botones del detalle: lo que no se puede, no se muestra. */
export function acciones(p: Pick<PedidoEncargo, "estado" | "saldo">, permisos: PermisosDePedidos): AccionesDelPedido {
  const abierto = estaAbierto(p);
  const tomar = abierto && permisos.tomar;
  return {
    entregar: abierto && permisos.entregar,
    marcarListo: tomar && p.estado === "PENDIENTE",
    volverAPendiente: tomar && p.estado === "LISTO",
    registrarPago: tomar && esPositivo(p.saldo),
    editar: tomar,
    cancelar: abierto && permisos.cancelar,
    fotos: tomar,
  };
}

/**
 * Lo que hay que devolver si se anula la venta de una entrega: sólo lo cobrado
 * al entregar. El anticipo se queda con el pedido, que vuelve a Listo.
 */
export function devuelveAlAnular(totalVenta: number, anticipado: number): number {
  return Math.max(0, aCentavos(totalVenta - anticipado));
}

// ── Los datos del pedido ────────────────────────────────────────────────────

export interface BorradorPedido {
  cliente: string;
  telefono: string;
  fecha: string;
  hora: string;
  tipoEntrega: TipoEntrega;
  direccion: string;
  dedicatoria: string;
  tema: string;
}

export const BORRADOR_VACIO: BorradorPedido = {
  cliente: "",
  telefono: "",
  fecha: "",
  hora: "",
  tipoEntrega: "RECOGE",
  direccion: "",
  dedicatoria: "",
  tema: "",
};

/** Como viaja: sin espacios de más y sin dirección si lo retiran. */
export function recortado(b: BorradorPedido): BorradorPedido {
  return {
    ...b,
    cliente: b.cliente.trim(),
    telefono: b.telefono.trim(),
    direccion: b.tipoEntrega === "ENVIO" ? b.direccion.trim() : "",
    dedicatoria: b.dedicatoria.trim(),
    tema: b.tema.trim(),
  };
}

/** Se entrega antes de los días de anticipación: viaja como «Otra fecha». */
export const esOtraFecha = (fecha: string, primeraFecha: string) => !!fecha && fecha < primeraFecha;

/** Lo que falta para seguir, o null. `hoy` es el día de Bolivia que mandó el servidor. */
export function errorDelBorrador(b: BorradorPedido, hoy: string): string | null {
  if (!b.cliente.trim()) return "Escribí el nombre del cliente.";
  if (!b.fecha) return "Elegí la fecha de entrega.";
  if (hoy && b.fecha < hoy) return "La fecha de entrega ya pasó.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.hora)) return "Elegí la hora de entrega.";
  return null;
}

/**
 * ¿Lo que el servidor ya tenía guardado difiere de lo que se acaba de intentar?
 * Pasa cuando un envío anterior llegó sin que volviera la respuesta y después
 * se cambió algo: hay que decirlo, porque los cambios no se guardaron.
 */
export function difiereDeLoEnviado(
  guardado: PedidoEncargo,
  borrador: BorradorPedido,
  total: number,
  anticipo: number,
  lineas: LineaPedidoInput[],
): boolean {
  const b = recortado(borrador);
  // Otro sabor u otra nota pueden costar lo mismo: se comparan también las líneas.
  const huella = (ls: { productoId: number; cantidad: number; tamanoId?: number | null; nota?: string | null }[]) =>
    ls
      .map((l) => JSON.stringify([l.productoId, l.cantidad, l.tamanoId ?? null, l.nota?.trim() || null]))
      .sort()
      .join();
  return (
    guardado.clienteNombre !== b.cliente ||
    guardado.fechaEntrega !== b.fecha ||
    guardado.horaEntrega !== b.hora ||
    guardado.tipoEntrega !== b.tipoEntrega ||
    (guardado.clienteTelefono ?? "") !== b.telefono ||
    (guardado.dedicatoria ?? "") !== b.dedicatoria ||
    (guardado.tema ?? "") !== b.tema ||
    (guardado.direccion ?? "") !== b.direccion ||
    huella(guardado.detalles) !== huella(lineas) ||
    !esCero(guardado.total - total) ||
    !esCero(guardado.anticipado - anticipo)
  );
}

// ── Editar un pedido ────────────────────────────────────────────────────────

/**
 * Una línea mientras se edita. Con `lineaId` ya estaba y **conserva su precio**
 * aunque la lista haya cambiado; sin él es nueva y se cobra al precio de hoy.
 */
export interface LineaEditable {
  clave: string;
  lineaId: number | null;
  productoId: number;
  titulo: string;
  cantidad: number;
  precio: number;
  tamanoId: number | null;
  precioLibre: boolean;
  nota: string | null;
}

export function lineasEditables(p: PedidoEncargo): LineaEditable[] {
  return p.detalles.map((d) => ({
    clave: `l:${d.id}`,
    lineaId: d.id,
    productoId: d.productoId,
    titulo: d.precioLibre && d.nota ? d.nota : [d.producto, d.tamanoNombre].filter(Boolean).join(" · "),
    cantidad: d.cantidad,
    precio: d.precio,
    tamanoId: d.tamanoId,
    precioLibre: d.precioLibre,
    nota: d.nota,
  }));
}

export function borradorDe(p: PedidoEncargo): BorradorPedido {
  return {
    cliente: p.clienteNombre,
    telefono: p.clienteTelefono ?? "",
    fecha: p.fechaEntrega,
    hora: p.horaEntrega,
    tipoEntrega: p.tipoEntrega,
    direccion: p.direccion ?? "",
    dedicatoria: p.dedicatoria ?? "",
    tema: p.tema ?? "",
  };
}

export const totalEditado = (lineas: LineaEditable[]) =>
  aCentavos(lineas.reduce((s, l) => s + aCentavos(l.precio * l.cantidad), 0));

function paraViajar(l: LineaEditable): LineaPedidoInput {
  return {
    ...(l.lineaId != null ? { lineaId: l.lineaId } : {}),
    productoId: l.productoId,
    cantidad: l.cantidad,
    ...(l.tamanoId != null ? { tamanoId: l.tamanoId } : {}),
    ...(l.precioLibre ? { precio: l.precio, ...(l.nota ? { nota: l.nota } : {}) } : {}),
  };
}

/**
 * Lo que viaja en el `PATCH`: sólo lo que cambió (así editar la hora no vuelve
 * a validar la fecha ni toca las líneas). null = no se cambió nada.
 */
export function cambiosDelPedido(
  original: PedidoEncargo,
  datos: BorradorPedido,
  lineas: LineaEditable[],
  primeraFecha: string,
): EditarPedidoInput | null {
  const b = recortado(datos);
  const antes = recortado(borradorDe(original));
  const c: EditarPedidoInput = { version: original.version };
  if (b.cliente !== antes.cliente) c.clienteNombre = b.cliente;
  if (b.telefono !== antes.telefono) c.clienteTelefono = b.telefono;
  if (b.fecha !== antes.fecha) {
    c.fechaEntrega = b.fecha;
    c.otraFecha = esOtraFecha(b.fecha, primeraFecha);
  }
  if (b.hora !== antes.hora) c.horaEntrega = b.hora;
  if (b.tipoEntrega !== antes.tipoEntrega) c.tipoEntrega = b.tipoEntrega;
  if (b.direccion !== antes.direccion) c.direccion = b.direccion;
  if (b.dedicatoria !== antes.dedicatoria) c.dedicatoria = b.dedicatoria;
  if (b.tema !== antes.tema) c.tema = b.tema;
  if (JSON.stringify(lineas) !== JSON.stringify(lineasEditables(original))) {
    c.detalles = lineas.map(paraViajar);
    c.totalEsperado = totalEditado(lineas);
  }
  return Object.keys(c).length > 1 ? c : null;
}

/** Para devolver plata se cancela el pedido: el total no baja de lo cobrado. */
export function errorDeLasLineas(lineas: LineaEditable[], anticipado: number): string | null {
  if (lineas.length === 0) return "El pedido necesita al menos un producto.";
  if (!cubre(totalEditado(lineas), anticipado))
    return "El total no puede ser menor a lo ya cobrado. Para devolver plata, cancelá el pedido.";
  return null;
}

// ── WhatsApp ────────────────────────────────────────────────────────────────

/**
 * El chat de quien hizo el pedido, SIN texto escrito: lo que se manda es la
 * imagen del comprobante (3-dic). Sin celular, WhatsApp y se elige el contacto.
 */
export function enlaceDeChat(w: NonNullable<PedidoEncargo["whatsapp"]>): string {
  return w.telefono ? `https://wa.me/${w.telefono}` : "https://web.whatsapp.com/";
}

// ── Qué hacer con un rechazo ────────────────────────────────────────────────

const CATALOGO_VIEJO = new Set([
  "SOLO_POR_PEDIDO",
  "TAMANO_REQUERIDO",
  "TAMANO_INVALIDO",
  "TAMANO_NO_APLICA",
  "TAMANOS_NO_ACTIVOS",
  "PRECIO_LIBRE_NO_ACTIVO",
]);

/** El catálogo del equipo quedó viejo: hay que volver a pedirlo y revisar el carrito. */
export const pideRecargarCatalogo = (codigo: string | undefined) =>
  !!codigo && (CATALOGO_VIEJO.has(codigo) || codigo === "TOTAL_CAMBIO" || codigo === "PRODUCTO_NO_DISPONIBLE");

/** Los rechazos de la fecha: se vuelve a «Datos del pedido». */
export const esDeLaFecha = (codigo: string | undefined) =>
  codigo === "FECHA_ANTES_DEL_MINIMO" || codigo === "FECHA_PASADA";

const RECARGAR = new Set([
  "PEDIDO_CAMBIO",
  "PEDIDO_ENTREGADO",
  "PEDIDO_CANCELADO",
  "SALDO_CAMBIO",
  "SALDO_NO_COINCIDE",
  "MONTO_MAYOR_AL_SALDO",
  "AJUSTE_CAMBIO",
  "FOTOS_LLENAS",
  "FOTO_NO_EXISTE",
  "TOTAL_MENOR_QUE_ANTICIPO",
]);

/** El pedido ya no está como se veía: hay que volver a leerlo. */
export const pideRecargarElPedido = (codigo: string | undefined) => !!codigo && RECARGAR.has(codigo);

/** El `codigo` del error del servidor (un `ApiError`). */
export function codigoDe(e: unknown): string | undefined {
  const c = (e as { codigo?: unknown } | null)?.codigo;
  return typeof c === "string" ? c : undefined;
}

/**
 * La respuesta se perdió (corte, 502/503/504, un 500 sin `codigo`): no se sabe
 * si se registró. Se dice eso, sin inventar un rechazo, y el reintento viaja
 * con la misma clave.
 */
export function sinRespuesta(e: unknown): boolean {
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status === "number" && (status === 0 || (status >= 500 && !codigoDe(e)));
}

export const mensajeDe = (e: unknown, porDefecto: string) =>
  e instanceof Error && e.message ? e.message : porDefecto;
