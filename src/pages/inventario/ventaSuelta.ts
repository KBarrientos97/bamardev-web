import { aCentavos, parsearMonto } from "../../lib/dinero";
import { round2 } from "../../lib/recetas/calculo";
import type { Producto, VentaSueltaInput } from "../../types";

/**
 * «Venta por unidad» (15-dic): la caja de cigarros (Bs 25, trae 20) que también
 * se vende suelta. Acá van las cuentas del formulario, todas puras y en
 * centavos enteros: nada de `25 / 20` en punto flotante con lo que se lee en
 * pantalla. El servidor es el que manda (crea el artículo hijo y descuenta); esto
 * es para que el dueño vea, antes de guardar, qué gana con el precio que pone.
 */

export const CONTENIDO_MINIMO = 2;
export const CONTENIDO_MAXIMO = 10_000;

/** Bs → centavos enteros. Los precios se cargan a centavos: esto sólo limpia el resto binario. */
const aCents = (n: number) => Math.round(n * 100);
const deCents = (c: number) => c / 100;

/** Un entero de cajas de 2 a 10.000, o null si lo escrito no sirve. */
export function contenidoValido(texto: string): number | null {
  const t = texto.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= CONTENIDO_MINIMO && n <= CONTENIDO_MAXIMO ? n : null;
}

/**
 * Lo que sale cada unidad si se reparte el precio de la caja: 25 ÷ 20 = 1,25.
 * Redondeado al centavo HACIA ARRIBA (nunca regala la fracción), y el valor exacto
 * sin redondear para quien lo quiera ver.
 */
export function precioParejo(precioCaja: number, contenido: number): number | null {
  if (!(precioCaja > 0) || !(contenido >= CONTENIDO_MINIMO)) return null;
  // A seis decimales antes del techo: 25 × 100 ÷ 20 es 125 justo, y un 125,00000000001 no puede subir a 126.
  const exacto = Math.round((aCents(precioCaja) / contenido) * 1e6) / 1e6;
  return deCents(Math.ceil(exacto));
}

/**
 * Los precios que se ofrecen como atajo: el parejo y los dos múltiplos de 0,50
 * que le siguen (1,25 · 1,50 · 2,00). Nada se llena solo: es el dueño el que toca.
 */
export function atajosDePrecio(precioCaja: number, contenido: number): number[] {
  const parejo = precioParejo(precioCaja, contenido);
  if (parejo == null) return [];
  const c = aCents(parejo);
  const siguiente = (Math.floor(c / 50) + 1) * 50;
  return [parejo, deCents(siguiente), deCents(siguiente + 50)];
}

export type TipoDiferencia = "mas" | "menos" | "igual";

export interface ComparacionConCaja {
  /** Lo que suman todas las sueltas vendidas a ese precio. */
  total: number;
  /** Cuánto más (o menos) que la caja entera, siempre positivo. */
  diferencia: number;
  tipo: TipoDiferencia;
}

/** «Vendiendo las 20 sueltas juntás Bs 40,00: Bs 15,00 más que la caja.» */
export function compararConCaja(precioCaja: number, contenido: number, precioSuelto: number): ComparacionConCaja | null {
  if (!(precioCaja > 0) || !(contenido >= CONTENIDO_MINIMO) || !(precioSuelto > 0)) return null;
  const total = aCents(precioSuelto) * contenido;
  const resta = total - aCents(precioCaja);
  return {
    total: deCents(total),
    diferencia: deCents(Math.abs(resta)),
    tipo: resta > 0 ? "mas" : resta < 0 ? "menos" : "igual",
  };
}

export interface GananciaDelSuelto {
  /** Lo que cuesta cada unidad (el de la caja repartido), a centavos. */
  costoUnidad: number;
  /** Lo que queda de cada una al venderla; negativo si pierde. */
  gananciaUnidad: number;
  pierde: boolean;
}

/**
 * Lo que gana por unidad. Sin costo de la caja (o sin permiso para verlo) no hay
 * ganancia que decir: null. El costo de la unidad se lee a centavos y la ganancia
 * se resta de ESE número, así lo que se muestra suma: «cuesta 0,93, ganás 1,07»
 * con un precio de 2,00, y no 1,075 contra un 0,93 que ya no cierra.
 */
export function gananciaDelSuelto(
  costoCaja: number | null | undefined,
  contenido: number,
  precioSuelto: number,
): GananciaDelSuelto | null {
  if (costoCaja == null || !(costoCaja > 0) || !(contenido >= CONTENIDO_MINIMO) || !(precioSuelto > 0)) return null;
  const costoUnidad = round2(costoCaja / contenido);
  const gananciaUnidad = deCents(aCents(precioSuelto) - aCents(costoUnidad));
  return { costoUnidad, gananciaUnidad, pierde: gananciaUnidad < 0 };
}

// ── El estado del formulario ────────────────────────────────────────────────

/** Lo que se escribe en el bloque; todo texto, como los demás campos del formulario. */
export interface EstadoVentaSuelta {
  activo: boolean;
  contenido: string;
  precio: string;
  /** Lo que escribió la persona en «Nombre del suelto»; sólo vale si `nombreTocado`. */
  nombre: string;
  /** Mientras no lo toque, el nombre sigue al de la caja. */
  nombreTocado: boolean;
}

/** El nombre con el que nace el suelto si nadie lo escribe. Es el mismo que pone el servidor. */
export const nombrePorDefecto = (nombreCaja: string) => `${nombreCaja.trim()} (suelto)`;

/**
 * Con lo que ya tiene cargado la caja. Un suelto apagado vuelve apagado pero
 * con su cantidad y su precio, para que prenderlo de nuevo no obligue a
 * escribirlos otra vez.
 */
export function estadoInicial(producto: Pick<Producto, "nombre" | "suelto"> | null): EstadoVentaSuelta {
  const s = producto?.suelto;
  if (!s) return { activo: false, contenido: "", precio: "", nombre: "", nombreTocado: false };
  return {
    activo: s.activo,
    contenido: String(s.contenido),
    precio: s.precio != null && s.precio > 0 ? String(s.precio) : "",
    nombre: s.nombre,
    nombreTocado: !!producto && s.nombre !== nombrePorDefecto(producto.nombre),
  };
}

/** `error` si falta algo; si no, `input` (undefined = no hay nada que mandar). El proyecto no es `strict`: una unión por `ok` no se afina. */
export interface ResultadoVentaSuelta {
  error?: string;
  input?: VentaSueltaInput;
}

/**
 * Lo que viaja en `ventaSuelta`: undefined si nada cambió (el servidor entiende
 * «omitido» como «no lo toques»), y un error con las palabras de siempre si
 * está prendido y le falta algo. El nombre sólo va si la persona lo tocó: si
 * no, el servidor lo sigue al de la caja.
 */
export function armarVentaSuelta(
  estado: EstadoVentaSuelta,
  original: Pick<Producto, "nombre" | "suelto"> | null,
): ResultadoVentaSuelta {
  const antes = estadoInicial(original);
  if (!estado.activo) {
    // Apagarlo sólo se avisa si estaba prendido: lo que ya estaba apagado no se toca.
    return { input: antes.activo ? { activo: false } : undefined };
  }
  const contenido = contenidoValido(estado.contenido);
  if (contenido == null)
    return { error: `Poné cuántas unidades trae la caja (un número entero, de ${CONTENIDO_MINIMO} a 10.000).` };
  if (!estado.precio.trim()) return { error: "Poné el precio de cada unidad suelta." };
  const precio = parsearMonto(estado.precio);
  if (precio == null || !(precio > 0)) return { error: "El precio de cada unidad tiene que ser un número mayor a 0." };

  const nombre = estado.nombreTocado ? estado.nombre.trim() : "";
  if (nombre.length > 200) return { error: "El nombre del suelto es muy largo: el máximo es 200 letras." };

  const igual =
    antes.activo &&
    contenido === contenidoValido(antes.contenido) &&
    aCentavos(precio) === aCentavos(parsearMonto(antes.precio) ?? 0) &&
    (!estado.nombreTocado || estado.nombre.trim() === antes.nombre);
  if (igual) return { input: undefined };

  return {
    input: { activo: true, contenido, precio: aCentavos(precio), ...(nombre ? { nombre } : {}) },
  };
}

/**
 * Lo que dice el stock de un suelto: «3 cajas + 19 sueltos» (singular y plural,
 * sin «0 cajas +»). Es el detalle del servidor (`sueltoDe.cajas` y `.sueltas`);
 * el número que se vende, `stockTotal`, es el de unidades.
 */
export function textoDeStockSuelto(s: { cajas: number; sueltas: number }): string {
  const cajas = Math.max(0, Math.floor(s.cajas + 1e-9));
  const sueltas = Math.max(0, Math.round(s.sueltas));
  const partes: string[] = [];
  if (cajas > 0) partes.push(`${cajas} ${cajas === 1 ? "caja" : "cajas"}`);
  if (sueltas > 0) partes.push(`${sueltas} ${sueltas === 1 ? "suelto" : "sueltos"}`);
  return partes.length > 0 ? partes.join(" + ") : "0 sueltos";
}
