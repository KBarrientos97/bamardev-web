import { aCentavos, costoParaCampo, parsearMonto } from "./dinero";
import { round2 } from "./recetas/calculo";
import { fmtCantidad } from "./format";
import { baseDeNombre, formaCompra, pluralPorcion, redondear3 } from "./recetas/unidades";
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
 * Sin React ni red. Con el total pagado, el servidor hace la cuenta del costo
 * de cada una con seis decimales (`round6(totalPagado / cantidad)`: 80 ÷ 6 =
 * 13,333333, desde el 3-dic) y no mira el `costo` que llega. Acá ese costo es
 * lo que se ve («Cada unidad: Bs 13,33»), así que se queda a centavos.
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
  /**
   * Los costos completos (hasta seis decimales) que el formulario tenía a la
   * vista: la ficha en una línea nueva; la línea y la ficha al editarla. Sólo
   * para la cuenta (`costoQueQueda`); no viajan.
   */
  vistos?: number[];
}

/**
 * Espejo de `costoDeLineaDeCliente` del servidor: el costo con que va a quedar
 * una línea «por costo». Lo tecleado vale a centavos; si a centavos es igual a
 * uno de los costos que se tenían a la vista (en orden), queda ese, completo
 * (46 × 6,304348 = Bs 290 aunque se vea «6.3»). Vacío = 0; lo que no es un
 * número, o es negativo, = null.
 */
export function costoQueQueda(escrito: string, vistos: readonly number[] = []): number | null {
  if (escrito.trim() === "") return 0;
  const n = parsearMonto(escrito);
  if (n == null || n < 0) return null;
  const centavos = round2(n);
  for (const v of vistos) if (Number.isFinite(v) && round2(v) === centavos) return v;
  return centavos;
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
  UNIDAD: ["Paquete", "Caja", "Jaba"],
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
 * lo dice el papel. Sin ficha, como siempre: la unidad y su último costo, a
 * centavos (`costoParaCampo`: un 13,333333 se ve "13.33").
 */
export function compraInicial(cantidad: string, costo: number, ficha?: FichaDeCompra): CompraEnEdicion {
  const deFicha = bultoDeFicha(ficha);
  return {
    cantidad,
    forma: deFicha ? deFicha.nombre : FORMA_BASE,
    trae: deFicha ? String(deFicha.contenido) : "",
    costo: costoParaCampo(costo),
    total: "",
    precio: ficha ? "total" : "unitario",
    vistos: [costo],
  };
}

/**
 * Una línea ya guardada, para editarla. Con `ficha`, lo que se cargó por costo
 * se muestra por total: así, al pasar un «1 × 276» a «Quintal», los Bs 276
 * quedan y la cuenta se arregla sola. El campo del costo, a centavos; el total
 * sale del costo completo (46 × 6,304348 = Bs 290).
 */
export function compraGuardada(
  d: DetalleMovimiento,
  ficha?: FichaDeCompra,
  costoDelArticulo?: number | null,
): CompraEnEdicion {
  const costo = costoParaCampo(d.costo);
  // El servidor mira primero el costo de la línea y después el de la ficha.
  const vistos = [d.costo, costoDelArticulo]
    .filter((v) => v != null && Number.isFinite(Number(v)))
    .map(Number);
  const bultos = Number(d.cantidadPresentacion ?? 0);
  if (d.presentacion && bultos > 0 && d.totalPagado != null) {
    return {
      cantidad: String(bultos),
      forma: d.presentacion,
      trae: String(redondear3(d.cantidad / bultos)),
      costo,
      total: String(d.totalPagado),
      precio: "total",
      vistos,
    };
  }
  const cantidad = String(d.cantidad);
  if (d.totalPagado != null) {
    return { cantidad, forma: FORMA_BASE, trae: "", costo, total: String(d.totalPagado), precio: "total", vistos };
  }
  if (ficha) {
    const total = aCentavos(d.cantidad * d.costo);
    if (total > 0) return { cantidad, forma: FORMA_BASE, trae: "", costo, total: String(total), precio: "total", vistos };
  }
  return { cantidad, forma: FORMA_BASE, trae: "", costo, total: "", precio: "unitario", vistos };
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
  const unitario = costoQueQueda(c.costo, c.vistos);
  return { entra, total: entra != null && unitario != null ? aCentavos(entra * unitario) : null, unitario };
}

/**
 * Lo que muestran los campos «Costo» y «Total pagado» (`CamposCompra`): el que
 * se tecleó, tal cual, y el otro, el de la cuenta.
 */
export function textosDeCompra(c: CompraEnEdicion): { costo: string; total: string } {
  const cuenta = cuentaDeCompraEnEdicion(c);
  return {
    costo: c.precio === "unitario" ? c.costo : cuenta.unitario != null ? String(cuenta.unitario) : "",
    total: c.precio === "total" ? c.total : cuenta.total ? String(cuenta.total) : "",
  };
}

/**
 * ¿La compra de la línea está igual a como se abrió? Compara lo que SE VE
 * (cantidad, «viene en», cuánto trae y los textos de costo y total), no el modo
 * interno «por costo / por total»: teclear en el costo lo mismo que ya mostraba
 * la cuenta no cambia nada.
 */
export function compraSinCambios(abierta: CompraEnEdicion, actual: CompraEnEdicion): boolean {
  if (abierta.cantidad.trim() !== actual.cantidad.trim() || abierta.forma !== actual.forma) return false;
  if (actual.forma !== FORMA_BASE && abierta.trae.trim() !== actual.trae.trim()) return false;
  const a = textosDeCompra(abierta);
  const b = textosDeCompra(actual);
  return a.costo.trim() === b.costo.trim() && a.total.trim() === b.total.trim();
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
    const costo = costoQueQueda(c.costo, c.vistos);
    if (costo === null) return `El costo de "${nombre}" tiene que ser un número válido.`;
    return { cantidad, costo: round2(costo) };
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

/**
 * Cómo se lee el bulto de una línea: en minúscula, en singular con 1 y en plural
 * si no («1 quintal», «2 quintales», «3 paquetes», «2 bidones»). Como la app.
 */
export function textoDelBulto(cantidad: number | null | undefined, nombre: string): string {
  const bulto = nombre.trim().toLowerCase();
  const n = Number(cantidad ?? 0);
  return `${fmtCantidad(n)} ${Math.abs(n) === 1 ? bulto : pluralPorcion(bulto)}`;
}
