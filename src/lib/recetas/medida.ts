import { parsearMonto } from "../dinero";
import { fmtCantidad } from "../format";
import { basePorPorcion, estaConfigurado } from "./calculo";
import type { RindeInsumo } from "./calculo";
import type { MedidaRenglon } from "./tipos";
import { baseDeNombre, cantidadConUnidad, pluralPorcion, redondear3 } from "./unidades";
import type { BaseInsumo } from "./unidades";

/**
 * En qué se mide un renglón de receta y cómo se pasa de una unidad a otra
 * (CONTRATO-produccion-mermas §2.3, 29-nov). Un renglón va en porciones del
 * insumo, como siempre («3 platos de arroz»: el dueño dijo para cuánto le
 * alcanza cada insumo y el sistema hace la cuenta), o en una cantidad exacta,
 * para lo que no se sirve por plato (la sal, el aceite) y para la cocina que
 * pesa: «250 g», «0,15 kg», «40 ml», «2 unidades».
 *
 * Lo que viaja con el backend en un renglón por cantidad es `cantidad`, en la
 * unidad BASE del insumo (la de su stock y su costo: kilo, litro, unidad), con
 * 3 decimales como mucho: 150 g de arroz son `cantidad: 0.15`. Los gramos y los
 * mililitros son sólo una forma cómoda de escribirlo, por eso en gramos se
 * escribe sin decimales (1 g es el milésimo del kilo).
 *
 * Lo usan el editor de la receta de un plato, la planilla, el componente
 * `Medida` (número + unidad + menos/más) y, con él, la receta de un preparado y
 * la merma. Sin React ni red.
 */

/**
 * En qué está escrito un renglón:
 *  · PORCION: en porciones del insumo («platos», «presas»), sólo si tiene rinde;
 *  · CHICA: en gramos (lo que va en kilos) o en mililitros (lo que va en litros);
 *  · BASE: en la unidad del insumo (kg, litros, unidades u otra).
 */
export type UnidadMedidaRenglon = "PORCION" | "CHICA" | "BASE";

/** Hasta cuántas porciones acepta el backend en un renglón. */
export const MAX_PORCIONES = 1000;
/** Hasta cuánto acepta el backend en un renglón por cantidad, en la unidad base del insumo. */
export const MAX_CANTIDAD_RENGLON = 100000;

/** Lo que hace falta saber de un insumo (o de un preparado, o de lo que se pierde) para medirlo. */
export interface InsumoMedible extends RindeInsumo {
  /** Su unidad base: «Kilogramo», «Litro», «Unidad» u otra («Bolsa»). */
  unidad?: string | null;
  /** Lo que dice el backend de su rinde completo; sin esto, sale de las mismas cuentas. */
  configurado?: boolean;
}

/** En el orden del selector: la porción, la chica y la base. */
const ORDEN: readonly UnidadMedidaRenglon[] = ["PORCION", "CHICA", "BASE"];

const baseDe = (i: InsumoMedible): BaseInsumo | null => baseDeNombre(i.unidad);

/** Va en kilos o en litros: se puede escribir en gramos o en mililitros. */
const tieneChica = (i: InsumoMedible) => {
  const base = baseDe(i);
  return base === "KILO" || base === "LITRO";
};

/** Tiene su rinde completo: se puede escribir en porciones. */
const conPorcion = (i: InsumoMedible) => i.configurado ?? estaConfigurado(i);

/**
 * En qué unidades se puede escribir un renglón del insumo: en porciones si
 * tiene rinde; en gramos y kilos (o mililitros y litros) si va en kilos (o en
 * litros); y siempre en su unidad base.
 */
export function unidadesDe(i: InsumoMedible): UnidadMedidaRenglon[] {
  return ORDEN.filter((u) => (u === "PORCION" ? conPorcion(i) : u === "CHICA" ? tieneChica(i) : true));
}

/**
 * Lo que ofrece el selector: las del insumo (o las que se permitan) y, si no
 * está entre ellas, la que ya tiene el renglón (un insumo que perdió su rinde
 * sigue mostrando sus porciones hasta que se cambie).
 */
export function unidadesParaElegir(
  i: InsumoMedible,
  actual: UnidadMedidaRenglon,
  permitidas?: readonly UnidadMedidaRenglon[],
): UnidadMedidaRenglon[] {
  const lista = permitidas ?? unidadesDe(i);
  return ORDEN.filter((u) => u === actual || lista.includes(u));
}

/**
 * Con qué unidad entra un insumo nuevo a una receta: por porciones si tiene
 * rinde (como siempre); si no, en su unidad exacta más chica (gramos,
 * mililitros, unidades).
 */
export function unidadInicial(i: InsumoMedible): UnidadMedidaRenglon {
  return conPorcion(i) ? "PORCION" : tieneChica(i) ? "CHICA" : "BASE";
}

/**
 * Lo escrito, pasado a la unidad base del insumo, sin redondear: 250 g son
 * 0,25 kg y 3 porciones de un arroz que rinde 12 por kilo son 3 × 1/12 kg (la
 * cuenta del backend: `porciones × basePorPorcion`). Null si va en porciones y
 * el insumo no tiene rinde.
 */
export function aBase(numero: number, unidad: UnidadMedidaRenglon, i: InsumoMedible): number | null {
  if (unidad === "CHICA") return numero / 1000;
  if (unidad === "BASE") return numero;
  const porPorcion = basePorPorcion(i);
  return porPorcion == null ? null : numero * porPorcion;
}

/**
 * Una cantidad en la unidad base, dicha en otra unidad, a 3 decimales: 0,25 kg
 * son 250 g y, con 12 porciones por kilo, 3 porciones. Null en porciones sin
 * rinde.
 */
export function deBase(cantidadBase: number, unidad: UnidadMedidaRenglon, i: InsumoMedible): number | null {
  if (unidad === "CHICA") return redondear3(cantidadBase * 1000);
  if (unidad === "BASE") return redondear3(cantidadBase);
  if (!estaConfigurado(i)) return null;
  return redondear3((cantidadBase * i.rindePorciones!) / i.rindeCantidad!);
}

/**
 * Lo escrito en una unidad, en otra: la misma cantidad, a 3 decimales en la
 * base (3 platos ↔ 250 g; 1 plato de un arroz de 12 por kilo son 83 g). En la
 * misma unidad, el número tal cual. Null si una de las dos son porciones y el
 * insumo no tiene rinde.
 */
export function convertir(
  numero: number,
  de: UnidadMedidaRenglon,
  a: UnidadMedidaRenglon,
  i: InsumoMedible,
): number | null {
  if (de === a) return numero;
  const base = aBase(numero, de, i);
  return base == null ? null : deBase(redondear3(base), a, i);
}

/**
 * En qué unidad se reabre un renglón guardado por cantidad: en gramos (o
 * mililitros) si es menos de un kilo (o de un litro); si no, en la unidad base.
 */
export function unidadParaMostrar(cantidadBase: number, i: InsumoMedible): "CHICA" | "BASE" {
  return tieneChica(i) && Math.abs(cantidadBase) < 1 ? "CHICA" : "BASE";
}

/** De a cuánto suben y bajan los botones: de a 10 en gramos y mililitros; en lo demás, de a 1. */
export function pasoDe(unidad: UnidadMedidaRenglon): number {
  return unidad === "CHICA" ? 10 : 1;
}

/** No pasa lo que acepta el backend: 1000 porciones, o 100.000 en la unidad base. */
function dentroDelTope(numero: number, unidad: UnidadMedidaRenglon): boolean {
  if (unidad === "PORCION") return numero <= MAX_PORCIONES;
  return (unidad === "CHICA" ? numero / 1000 : numero) <= MAX_CANTIDAD_RENGLON;
}

/**
 * Lo que deja «menos» desde lo escrito, o null si ya no baja (el botón se
 * apaga). En porciones, el medio paso de siempre: de 1 a 0,5, y ahí se apaga;
 * desde más de 1, de a 1. En lo demás, de a un paso mientras quede algo.
 */
export function unPasoMenos(n: number | null, unidad: UnidadMedidaRenglon): number | null {
  if (n == null) return null;
  if (unidad === "PORCION") return n <= 0.5 ? null : n <= 1 ? 0.5 : redondear3(n - 1);
  const paso = pasoDe(unidad);
  return n <= paso ? null : redondear3(n - paso);
}

/**
 * Lo que deja «más» desde lo escrito, o null si pasaría el tope del backend.
 * En porciones, desde menos de 1 (o vacío) sube a 1; en lo demás, vacío sube a
 * un paso.
 */
export function unPasoMas(n: number | null, unidad: UnidadMedidaRenglon): number | null {
  const paso = pasoDe(unidad);
  const siguiente =
    unidad === "PORCION"
      ? n == null || n < 1
        ? 1
        : redondear3(n + 1)
      : n == null || n <= 0
        ? paso
        : redondear3(n + paso);
  return dentroDelTope(siguiente, unidad) ? siguiente : null;
}

/** Con 3 decimales como mucho (lo que se guarda: Decimal(12,3)). */
const conTresDecimales = (n: number) => Math.abs(Math.round(n * 1000) - n * 1000) <= 1e-6;

/**
 * Las porciones tecleadas, o null si no valen: más de 0, hasta 1000 y con 3
 * decimales como mucho, con coma o con punto (lo que acepta el backend). Es la
 * lectura del editor de un plato y la de cada celda de la planilla.
 */
export function porcionesValidas(texto: string | null | undefined): number | null {
  const n = parsearMonto(texto);
  if (n == null || !(n > 0) || n > MAX_PORCIONES) return null;
  if (!conTresDecimales(n)) return null;
  return n;
}

/**
 * Lo escrito, en la unidad base del insumo y a 3 decimales (lo que viaja en
 * `cantidad`), o null si no vale: más de 0 y hasta 100.000 en la base, y con 3
 * decimales como mucho en la base (en gramos y mililitros, enteros). En
 * porciones (la merma de «3 presas»), las porciones tienen que valer y la
 * cuenta pide el rinde. Para gramos y kilos no hace falta el insumo.
 */
export function cantidadValida(
  texto: string | null | undefined,
  unidad: UnidadMedidaRenglon,
  i: InsumoMedible = {},
): number | null {
  const n = unidad === "PORCION" ? porcionesValidas(texto) : parsearMonto(texto);
  if (n == null || !(n > 0)) return null;
  const base = aBase(n, unidad, i);
  if (base == null) return null;
  if (unidad !== "PORCION" && !conTresDecimales(base)) return null;
  const enBase = redondear3(base);
  return enBase > 0 && enBase <= MAX_CANTIDAD_RENGLON ? enBase : null;
}

/**
 * Lo escrito como se guarda en un renglón: `{ porciones }` si está en
 * porciones o `{ cantidad }` (en la base) si está en una unidad exacta. Null si
 * no vale.
 */
export function medidaDeTexto(
  texto: string | null | undefined,
  unidad: UnidadMedidaRenglon,
  i: InsumoMedible = {},
): MedidaRenglon | null {
  if (unidad === "PORCION") {
    const porciones = porcionesValidas(texto);
    return porciones == null ? null : { porciones };
  }
  const cantidad = cantidadValida(texto, unidad, i);
  return cantidad == null ? null : { cantidad };
}

// ── Cómo se dice cada unidad ────────────────────────────────────────────────

/** La unidad del insumo en minúsculas, si no es kilo, litro ni unidad («bolsa»). */
const otraUnidad = (i: InsumoMedible) => i.unidad?.trim().toLowerCase() ?? "";

/**
 * El nombre de la unidad en el selector: «platos», «presas» o «porciones» (el
 * de la porción del insumo, en plural); «gramos» y «kg»; «ml» y «litros»;
 * «unidades»; o la unidad del insumo en plural («bolsas»).
 */
export function nombreDeLaUnidad(unidad: UnidadMedidaRenglon, i: InsumoMedible): string {
  if (unidad === "PORCION") return pluralPorcion(i.porcionNombre?.trim() || "porción");
  const base = baseDe(i);
  if (unidad === "CHICA") return base === "LITRO" ? "ml" : "gramos";
  if (base === "KILO") return "kg";
  if (base === "LITRO") return "litros";
  const otra = otraUnidad(i);
  return base === "UNIDAD" || !otra ? "unidades" : pluralPorcion(otra);
}

/**
 * Un número con su unidad, para las frases: «250 g», «0,25 kg», «40 ml»,
 * «1,5 L», «2 unidades», «3 platos», «1 plato», «3 bolsas».
 */
export function cantidadEnUnidad(n: number, unidad: UnidadMedidaRenglon, i: InsumoMedible): string {
  const c = fmtCantidad(n);
  const uno = Math.abs(n) === 1;
  if (unidad === "PORCION") {
    const singular = i.porcionNombre?.trim() || "porción";
    return `${c} ${uno ? singular : pluralPorcion(singular)}`;
  }
  const base = baseDe(i);
  if (unidad === "CHICA") return `${c} ${base === "LITRO" ? "ml" : "g"}`;
  if (base) return cantidadConUnidad(n, base);
  const otra = otraUnidad(i);
  if (!otra) return cantidadConUnidad(n, "UNIDAD");
  return `${c} ${uno ? otra : pluralPorcion(otra)}`;
}

// ── Cambiar de unidad ───────────────────────────────────────────────────────

/**
 * Lo escrito en cada unidad para UNA misma cantidad: si se vuelve a una
 * unidad sin haber tocado el número, vuelve lo que se había escrito ahí.
 */
export type Recuerdo = Partial<Record<UnidadMedidaRenglon, string>>;

/** Lo escrito en otra unidad: vacío queda vacío y un texto que no es número queda como está. */
function convertirTexto(texto: string, de: UnidadMedidaRenglon, a: UnidadMedidaRenglon, i: InsumoMedible): string {
  if (!texto.trim()) return "";
  const n = parsearMonto(texto);
  if (n == null) return texto;
  const otro = convertir(n, de, a, i);
  // Una porción sin rinde no tiene equivalente: mejor vacío que un número que no es.
  return otro == null ? "" : String(otro);
}

/**
 * Pasar lo escrito de una unidad a otra: CONVIERTE, no borra ni precarga (3
 * platos ↔ 250 g). Como cada cambio redondea a 3 decimales en la base, 1 plato
 * son 83 g y 83 g son 0,996 platos: con `recuerdo`, quien escribió 1 plato y
 * miró cuánto es en gramos vuelve a ver 1 plato. El recuerdo vale mientras lo
 * escrito sea lo que dejó el último cambio; si se tocó el número, se arma de
 * nuevo. Devuelve el texto nuevo y el recuerdo para el próximo cambio.
 */
export function cambiarDeUnidad(
  texto: string,
  de: UnidadMedidaRenglon,
  a: UnidadMedidaRenglon,
  i: InsumoMedible,
  recuerdo?: Recuerdo | null,
): { texto: string; recuerdo: Recuerdo } {
  if (de === a) return { texto, recuerdo: recuerdo ?? { [de]: texto } };
  const vale: Recuerdo = recuerdo && recuerdo[de] === texto ? { ...recuerdo } : { [de]: texto };
  const nuevo = vale[a] ?? convertirTexto(texto, de, a, i);
  return { texto: nuevo, recuerdo: { ...vale, [a]: nuevo } };
}
