import { aCentavos } from "../dinero";
import type { DetalleVentaInput, Producto } from "../../types";
import { maximoDe, tablaDe, vaPorPedido } from "./catalogo";
import type { LineaPedidoInput, OpcionTamano } from "./tipos";

/**
 * El carrito propio de la pastelería: puro, cada operación devuelve otro
 * (calcado de `CarritoPasteleria.kt`). El carrito común junta por producto, y
 * ahí se perdería el tamaño; acá la **clave** separa las líneas: el mismo
 * producto en dos tamaños son dos (`t:41:14` y `t:41:11`) y cada extra es la
 * suya, aunque diga lo mismo y cueste igual.
 *
 * El total es la cuenta del equipo; el que vale lo calcula el servidor y los
 * pagos tienen que sumarlo: por eso `revisar` pone al día los precios cuando
 * cambia el catálogo.
 */

export type TipoLinea = "TAMANO" | "LIBRE" | "SIMPLE";

export interface LineaPasteleria {
  clave: string;
  productoId: number;
  /** El nombre del producto. En un extra el título es la `descripcion`. */
  nombre: string;
  tipo: TipoLinea;
  cantidad: number;
  /** Informativo salvo en el extra, donde es lo que se cobra. */
  precio: number;
  tamanoId?: number;
  tamanoNombre?: string;
  descripcion?: string;
  soloPorPedido?: boolean;
}

export interface Carrito {
  lineas: LineaPasteleria[];
  /** Para la clave del próximo extra: dos iguales no pueden compartirla. */
  siguienteExtra: number;
}

export const CARRITO_VACIO: Carrito = { lineas: [], siguienteExtra: 1 };

/** Los límites del extra, los mismos del servidor (§3). */
export const LARGO_DESCRIPCION = 200;
export const PRECIO_MAXIMO = 9_999_999;

export const subtotalDe = (l: LineaPasteleria) => aCentavos(l.precio * l.cantidad);
export const totalDe = (c: Carrito) => aCentavos(c.lineas.reduce((s, l) => s + subtotalDe(l), 0));
export const unidadesDelCarrito = (c: Carrito) => c.lineas.reduce((s, l) => s + l.cantidad, 0);
export const unidadesDe = (c: Carrito, productoId: number) =>
  c.lineas.filter((l) => l.productoId === productoId).reduce((s, l) => s + l.cantidad, 0);

/** Con algo «sólo por pedido» no se cobra: todo el carrito sigue como pedido. */
export const requierePedido = (c: Carrito) => c.lineas.some((l) => l.soloPorPedido);

/** Lo que encabeza el renglón: «Torta Oreo» o, en un extra, «Figura en fondant». */
export const tituloDeLinea = (l: LineaPasteleria) => (l.tipo === "LIBRE" && l.descripcion ? l.descripcion : l.nombre);

/**
 * La identidad de lo que se va a cobrar. Mientras sea la misma, un reintento
 * viaja con la misma `clienteRequestId` y el servidor no duplica la venta.
 */
export const firmaDe = (c: Carrito) =>
  c.lineas
    .map((l) => `${l.clave}:${l.productoId}:${l.tamanoId ?? ""}:${l.cantidad}:${l.precio}:${l.descripcion ?? ""}`)
    .join("|");

/** Cuántas unidades más de `p` entran; null = sin tope. */
export function disponibles(c: Carrito, p: Producto): number | null {
  const maximo = maximoDe(p);
  return maximo == null ? null : Math.max(0, maximo - unidadesDe(c, p.id));
}

/** Suma a la línea de la misma clave o la agrega, sin pasar el stock. */
function sumar(c: Carrito, p: Producto, nueva: LineaPasteleria): Carrito {
  const libres = disponibles(c, p);
  const cantidad = libres == null ? nueva.cantidad : Math.min(nueva.cantidad, libres);
  if (cantidad <= 0) return c;
  const previa = c.lineas.find((l) => l.clave === nueva.clave);
  const lineas = previa
    ? // Con el precio de ahora: la línea vieja pudo quedar de antes de un cambio de lista.
      c.lineas.map((l) => (l.clave === nueva.clave ? { ...nueva, cantidad: previa.cantidad + cantidad } : l))
    : [...c.lineas, { ...nueva, cantidad }];
  return { ...c, lineas };
}

export function agregarTamano(
  c: Carrito,
  p: Producto,
  opcion: OpcionTamano,
  cantidad: number,
  conPedidos: boolean,
): Carrito {
  return sumar(c, p, {
    clave: `t:${p.id}:${opcion.id}`,
    productoId: p.id,
    nombre: p.nombre,
    tipo: "TAMANO",
    cantidad,
    precio: opcion.precio ?? 0,
    tamanoId: opcion.id,
    tamanoNombre: opcion.etiqueta,
    soloPorPedido: vaPorPedido(p, conPedidos),
  });
}

export function agregarProducto(c: Carrito, p: Producto, cantidad = 1): Carrito {
  return sumar(c, p, {
    clave: `p:${p.id}`,
    productoId: p.id,
    nombre: p.nombre,
    tipo: "SIMPLE",
    cantidad,
    precio: p.precio ?? 0,
  });
}

/** La descripción como viaja, o null si está vacía. */
export function descripcionDeExtra(texto: string): string | null {
  return texto.trim().slice(0, LARGO_DESCRIPCION) || null;
}

/** El precio a cobrar, en centavos, o null si no sirve. */
export function precioDeExtra(monto: number | null): number | null {
  if (monto == null) return null;
  const m = aCentavos(monto);
  return m > 0 && m <= PRECIO_MAXIMO ? m : null;
}

/** Cada extra es una línea aparte; sin descripción o sin precio no entra. */
export function agregarExtra(c: Carrito, p: Producto, descripcion: string, precio: number): Carrito {
  const texto = descripcionDeExtra(descripcion);
  const monto = precioDeExtra(precio);
  if (!texto || monto == null) return c;
  return {
    lineas: [
      ...c.lineas,
      {
        clave: `x:${c.siguienteExtra}`,
        productoId: p.id,
        nombre: p.nombre,
        tipo: "LIBRE",
        cantidad: 1,
        precio: monto,
        descripcion: texto,
      },
    ],
    siguienteExtra: c.siguienteExtra + 1,
  };
}

export function quitar(c: Carrito, clave: string): Carrito {
  return { ...c, lineas: c.lineas.filter((l) => l.clave !== clave) };
}

/** El tope de una línea: el stock menos lo que ya llevan las otras del mismo producto. */
export function topeDeLinea(c: Carrito, clave: string, p: Producto | undefined): number | null {
  const linea = c.lineas.find((l) => l.clave === clave);
  const maximo = p ? maximoDe(p) : null;
  if (!linea || maximo == null) return null;
  return Math.max(0, maximo - (unidadesDe(c, linea.productoId) - linea.cantidad));
}

/** Fija la cantidad de una línea; en 0 se quita. */
export function conCantidad(c: Carrito, clave: string, cantidad: number, tope: number | null = null): Carrito {
  const final = tope == null ? cantidad : Math.min(cantidad, tope);
  if (final <= 0) return quitar(c, clave);
  return { ...c, lineas: c.lineas.map((l) => (l.clave === clave ? { ...l, cantidad: final } : l)) };
}

/** La línea con los datos de hoy, o null si ya no se puede vender así. */
function alDia(l: LineaPasteleria, p: Producto, conPedidos: boolean): LineaPasteleria | null {
  if (l.tipo === "LIBRE") return p.precioLibre ? { ...l, nombre: p.nombre } : null;
  if (l.tipo === "TAMANO") {
    const opcion = tablaDe(p)?.opciones.find((o) => o.id === l.tamanoId);
    if (!opcion) return null;
    return {
      ...l,
      nombre: p.nombre,
      tamanoNombre: opcion.etiqueta,
      precio: opcion.precio ?? l.precio,
      soloPorPedido: vaPorPedido(p, conPedidos),
    };
  }
  return p.tamanos || p.precioLibre ? null : { ...l, nombre: p.nombre, precio: p.precio ?? l.precio };
}

export interface RevisionDelCarrito {
  carrito: Carrito;
  /** Los títulos de lo que se quitó porque ya no se puede vender. */
  quitadas: string[];
  /** Los títulos de lo que cambió de precio o de cantidad. */
  cambiadas: string[];
}

/**
 * El carrito puesto al día con el catálogo: nombres y precios de hoy, sin lo
 * que ya no se puede vender y sin pasar el stock. El precio de un extra no se
 * toca: lo puso la persona. Sin cambios devuelve el MISMO carrito.
 */
export function revisar(c: Carrito, productos: Producto[], conPedidos: boolean): RevisionDelCarrito {
  const porId = new Map(productos.map((p) => [p.id, p]));
  const quitadas: string[] = [];
  const cambiadas: string[] = [];
  const usadas = new Map<number, number>();
  const lineas: LineaPasteleria[] = [];
  let distinto = false;
  for (const linea of c.lineas) {
    const p = porId.get(linea.productoId);
    const nueva = p && p.habilitado !== false && p.disponible !== false ? alDia(linea, p, conPedidos) : null;
    if (!p || !nueva) {
      quitadas.push(tituloDeLinea(linea));
      continue;
    }
    const maximo = maximoDe(p);
    const libre = maximo == null ? null : Math.max(0, maximo - (usadas.get(p.id) ?? 0));
    const cantidad = libre == null ? nueva.cantidad : Math.min(nueva.cantidad, libre);
    if (cantidad <= 0) {
      quitadas.push(tituloDeLinea(linea));
      continue;
    }
    usadas.set(p.id, (usadas.get(p.id) ?? 0) + cantidad);
    const final = { ...nueva, cantidad };
    if (cantidad !== linea.cantidad || aCentavos(final.precio - linea.precio) !== 0) cambiadas.push(tituloDeLinea(linea));
    if (
      cantidad !== linea.cantidad ||
      final.precio !== linea.precio ||
      final.nombre !== linea.nombre ||
      final.tamanoNombre !== linea.tamanoNombre ||
      !!final.soloPorPedido !== !!linea.soloPorPedido
    )
      distinto = true;
    lineas.push(final);
  }
  const carrito = distinto || quitadas.length > 0 ? { ...c, lineas } : c;
  return { carrito, quitadas, cambiadas };
}

/**
 * Las líneas como viajan en `POST /ventas`: el tamaño en la de tamaños, la
 * descripción (`nota`) y el precio en el extra. El resto lleva el precio como
 * informativo, igual que el POS de siempre.
 */
export function detallesDeVenta(c: Carrito): DetalleVentaInput[] {
  return c.lineas.map((l) => ({
    productoId: l.productoId,
    cantidad: l.cantidad,
    precio: l.precio,
    consumo: "LLEVAR" as const,
    ...(l.tamanoId != null ? { tamanoId: l.tamanoId } : {}),
    ...(l.tipo === "LIBRE" ? { nota: l.descripcion } : {}),
  }));
}

/** Las mismas líneas como viajan en un pedido (§8). */
export function detallesDePedido(c: Carrito): LineaPedidoInput[] {
  return c.lineas.map((l) => ({
    productoId: l.productoId,
    cantidad: l.cantidad,
    ...(l.tamanoId != null ? { tamanoId: l.tamanoId } : {}),
    ...(l.tipo === "LIBRE" ? { precio: l.precio, nota: l.descripcion } : {}),
  }));
}
