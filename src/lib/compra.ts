import { aCentavos, parsearMonto } from "./dinero";
import { round2 } from "./recetas/calculo";
import { baseDeNombre, formaCompra, redondear3 } from "./recetas/unidades";
import { normalizar } from "./texto";
import type { DetalleMovimiento, DetalleMovimientoInput } from "../types";

/**
 * Una línea de ENTRADA como la dice la factura (30-nov).
 *
 * Quien carga una compra no sabe el costo por unidad: sabe que trajo «1 paquete
 * de 6 sodas y pagó Bs 80», o «1 quintal de arroz, Bs 276». Pedirle el costo
 * unitario lo mandaba a la calculadora (80 ÷ 6) y, en «Agregar artículo», a
 * escribir «1» y «276» en un insumo que se lleva en kilos: un kilo de arroz a
 * Bs 276. Acá dice en qué viene, cuánto trae y cuánto pagó; la cantidad en la
 * unidad del artículo y el costo de cada una salen solos.
 *
 * Quien sí sabe el costo por unidad lo sigue escribiendo como siempre: el costo
 * y el total son dos caras de la misma cuenta, y manda el último que se tecleó.
 *
 * Sin React ni red. El servidor hace la misma cuenta con el total pagado
 * (`round2(totalPagado / cantidad)`).
 */

/** La unidad del artículo, tal cual: sin bulto. */
export const FORMA_BASE = "base";

export interface CompraEnEdicion {
  /** En lo que diga `forma`: 2 (quintales), 6 (unidades). */
  cantidad: string;
  /** `FORMA_BASE` o el nombre del bulto («Quintal», «Paquete»). */
  forma: string;
  /** Cuánto trae cada bulto, en la unidad del artículo. No se usa en la base. */
  trae: string;
  /** Costo por unidad. Manda cuando `precio` es "unitario". */
  costo: string;
  /** Lo que se pagó por toda la línea. Manda cuando `precio` es "total". */
  total: string;
  precio: "unitario" | "total";
}

/** Cómo dice la ficha de un insumo que se compra («Quintal», 46). */
export interface FichaDeCompra {
  nombre: string;
  contenido: number;
}

/** Una opción de «Viene en». */
export interface FormaDeLinea {
  valor: string;
  etiqueta: string;
  /** Cuánto trae sin que haya que escribirlo; null = lo escribe quien carga. */
  contenido: number | null;
}

/** Los bultos que se ofrecen según en qué se lleve el artículo. */
const BULTOS: Record<"KILO" | "LITRO" | "UNIDAD", readonly string[]> = {
  KILO: ["Quintal", "Arroba", "Bolsa"],
  LITRO: ["Bidón"],
  UNIDAD: ["Paquete", "Caja"],
};

const mismo = (a: string, b: string) => normalizar(a.trim()) === normalizar(b.trim());

/**
 * La ficha como bulto de verdad: «Kilo», «Litro» o «Unidad» traen 1 y son la
 * unidad misma, así que no suman una opción.
 */
function bultoDeFicha(ficha: FichaDeCompra | undefined): FichaDeCompra | undefined {
  return ficha && ficha.contenido !== 1 ? ficha : undefined;
}

/**
 * Las opciones de «Viene en»: primero la de la ficha (con lo que trae según la
 * ficha), después la unidad del artículo y después los bultos de siempre para
 * esa unidad. `guardada` es el bulto de una línea que ya existe, para que se
 * pueda volver a elegir aunque no sea de los de la lista.
 */
export function formasDeLinea(unidad: string, ficha?: FichaDeCompra, guardada?: string | null): FormaDeLinea[] {
  const base = baseDeNombre(unidad) ?? "UNIDAD";
  const deFicha = bultoDeFicha(ficha);
  const formas: FormaDeLinea[] = [];
  if (deFicha) formas.push({ valor: deFicha.nombre, etiqueta: deFicha.nombre, contenido: deFicha.contenido });
  formas.push({ valor: FORMA_BASE, etiqueta: unidad || "Unidad", contenido: 1 });
  const otros = [...BULTOS[base], ...(guardada ? [guardada] : [])];
  for (const nombre of otros) {
    if (formas.some((f) => mismo(f.valor, nombre) || mismo(f.etiqueta, nombre))) continue;
    formas.push({ valor: nombre, etiqueta: nombre, contenido: formaCompra(nombre)?.contenido ?? null });
  }
  return formas;
}

/** ¿El bulto elegido es el de la ficha? Entonces cuánto trae ya está dicho. */
export function esDeFicha(forma: string, ficha: FichaDeCompra | undefined): boolean {
  const deFicha = bultoDeFicha(ficha);
  return !!deFicha && mismo(forma, deFicha.nombre);
}

/**
 * Cómo arranca una línea al elegir el artículo. Con ficha (un insumo que dice
 * cómo se compra) va en su bulto y con el total vacío: lo que se pagó esta vez
 * lo dice el papel. Sin ficha, como siempre: la unidad y su último costo.
 */
export function compraInicial(cantidad: string, costo: number, ficha?: FichaDeCompra): CompraEnEdicion {
  const deFicha = bultoDeFicha(ficha);
  return {
    cantidad,
    forma: deFicha ? deFicha.nombre : FORMA_BASE,
    trae: deFicha ? String(deFicha.contenido) : "",
    costo: String(costo),
    total: "",
    precio: ficha ? "total" : "unitario",
  };
}

/**
 * Una línea ya guardada, para editarla. Con `ficha`, lo que se cargó por costo
 * se muestra por total: así, al pasar un «1 × 276» a «Quintal», los Bs 276
 * quedan y la cuenta se arregla sola.
 */
export function compraGuardada(d: DetalleMovimiento, ficha?: FichaDeCompra): CompraEnEdicion {
  const costo = String(d.costo);
  const bultos = Number(d.cantidadPresentacion ?? 0);
  if (d.presentacion && bultos > 0 && d.totalPagado != null) {
    return {
      cantidad: String(bultos),
      forma: d.presentacion,
      trae: String(redondear3(d.cantidad / bultos)),
      costo,
      total: String(d.totalPagado),
      precio: "total",
    };
  }
  const cantidad = String(d.cantidad);
  if (d.totalPagado != null) {
    return { cantidad, forma: FORMA_BASE, trae: "", costo, total: String(d.totalPagado), precio: "total" };
  }
  if (ficha) {
    const total = aCentavos(d.cantidad * d.costo);
    if (total > 0) return { cantidad, forma: FORMA_BASE, trae: "", costo, total: String(total), precio: "total" };
  }
  return { cantidad, forma: FORMA_BASE, trae: "", costo, total: "", precio: "unitario" };
}

/**
 * Cambiar «Viene en». Un total ya escrito se queda (es lo que se pagó, venga
 * como venga). Un costo por unidad no se convierte en total de un bulto: el
 * total arranca vacío. De vuelta a la unidad sin haber escrito un total, vuelve
 * a mandar el costo que había.
 */
export function elegirForma(
  c: CompraEnEdicion,
  forma: FormaDeLinea,
  ficha?: FichaDeCompra,
): Partial<CompraEnEdicion> {
  if (forma.valor === c.forma) return {};
  const enBase = forma.valor === FORMA_BASE;
  const total = c.precio === "total" ? c.total : "";
  return {
    forma: forma.valor,
    trae: enBase || forma.contenido == null ? "" : String(forma.contenido),
    precio: !enBase || ficha || total ? "total" : "unitario",
    total,
  };
}

export interface CuentaDeLinea {
  /** Lo que entra, en la unidad del artículo. Null sin cantidad (o sin cuánto trae). */
  entra: number | null;
  /** Lo que se paga por la línea. Null mientras no se sabe. */
  total: number | null;
  /** Lo que sale cada unidad. Null mientras no se sabe. */
  unitario: number | null;
}

export function cuentaDeCompraEnEdicion(c: CompraEnEdicion): CuentaDeLinea {
  const cantidad = parsearMonto(c.cantidad);
  const contenido = c.forma === FORMA_BASE ? 1 : parsearMonto(c.trae);
  const entra =
    cantidad != null && cantidad > 0 && contenido != null && contenido > 0 ? redondear3(cantidad * contenido) : null;
  if (c.precio === "total") {
    const escrito = parsearMonto(c.total);
    const total = escrito != null && escrito > 0 ? aCentavos(escrito) : null;
    return { entra, total, unitario: total != null && entra != null && entra > 0 ? round2(total / entra) : null };
  }
  const unitario = c.costo === "" ? 0 : parsearMonto(c.costo);
  return {
    entra,
    total: entra != null && unitario != null && unitario >= 0 ? aCentavos(entra * unitario) : null,
    unitario: unitario != null && unitario >= 0 ? unitario : null,
  };
}

export type RenglonDeCompra = Pick<
  DetalleMovimientoInput,
  "cantidad" | "costo" | "totalPagado" | "presentacion" | "cantidadPresentacion"
>;

/**
 * Lo que viaja al servidor, o el mensaje que frena el guardado. Por costo viaja
 * exactamente lo de siempre (cantidad y costo); por total, además lo pagado y,
 * si vino en bulto, cuántos bultos.
 */
export function renglonDeCompra(c: CompraEnEdicion, nombre: string): RenglonDeCompra | string {
  const cantidad = parsearMonto(c.cantidad);
  if (cantidad === null || cantidad <= 0) return `La cantidad de "${nombre}" tiene que ser mayor a cero.`;
  const enBase = c.forma === FORMA_BASE;
  if (!enBase) {
    const trae = parsearMonto(c.trae);
    if (trae === null || trae <= 0) return `Escribí cuánto trae cada ${c.forma.toLowerCase()} de "${nombre}".`;
  }
  if (c.precio === "unitario" && enBase) {
    const costo = c.costo === "" ? 0 : parsearMonto(c.costo);
    if (costo === null || costo < 0) return `El costo de "${nombre}" tiene que ser un número válido.`;
    return { cantidad, costo };
  }
  const { entra, total, unitario } = cuentaDeCompraEnEdicion({ ...c, precio: "total" });
  if (total === null) return `Escribí cuánto pagaste por "${nombre}".`;
  if (entra === null || !(entra > 0)) return `La cantidad de "${nombre}" tiene que ser mayor a cero.`;
  return {
    cantidad: entra,
    costo: unitario ?? 0,
    totalPagado: total,
    ...(enBase ? {} : { presentacion: c.forma, cantidadPresentacion: redondear3(cantidad) }),
  };
}
