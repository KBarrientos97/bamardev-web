import { aCentavos, parsearMonto } from "../../lib/dinero";
import { fmtMoney } from "../../lib/format";
import { partesIguales, partesPorConsumo, redondearPartes, type ConsumoDivisible } from "./dividir";

/**
 * La lógica de «Dividir la cuenta» sin pantalla: qué parte le toca a cada uno
 * y quién ya pagó. Se prueba acá (`DividirCuenta.datos.test.ts`); el diálogo
 * sólo la dibuja.
 */

export type ModoDivision = "iguales" | "consumo" | "libres";

/** Entre cuántas personas se puede dividir (el stepper va de 2 a 12). */
export const MIN_PERSONAS = 2;
export const MAX_PERSONAS = 12;
export const LARGO_NOMBRE = 40;

/**
 * Lo que se dividió: la cuenta como estaba cuando se empezó. Se congela
 * porque cada cobro baja el saldo: si las partes se recalcularan sobre el saldo
 * vivo, al cobrarle al primero las de los demás cambiarían bajo sus pies.
 */
export interface BaseDivision {
  /** Lo que se debía al empezar a dividir: es lo que suman las partes. */
  saldo: number;
  /** El total de la cuenta (tiempo + consumos) a ese momento, para repartir lo ya adelantado. */
  total: number;
  /** El tiempo de mesa a ese momento, ya con la promo (0 en una cuenta sin mesa). */
  tiempoBs: number;
  /** Cuándo se calculó (ms), para decir «calculado a las 19:42». */
  hora: number;
}

export interface EstadoDivision {
  n: number;
  nombres: string[];
  modo: ModoDivision;
  /** Consumo → índice de persona o «todos». */
  asignacion: Record<string, number | "todos">;
  /** Quiénes pagan el tiempo (índices). Por defecto, todos. */
  pagaTiempo: number[];
  /** Montos tecleados de «Montos libres», uno por persona. */
  libres: string[];
  base: BaseDivision | null;
}

export const nombrePorDefecto = (i: number) => `Persona ${i + 1}`;

export function estadoInicial(): EstadoDivision {
  return {
    n: MIN_PERSONAS,
    nombres: [nombrePorDefecto(0), nombrePorDefecto(1)],
    modo: "iguales",
    asignacion: {},
    pagaTiempo: [0, 1],
    libres: ["", ""],
    base: null,
  };
}

/** Cambia la cantidad de personas sin perder lo ya escrito de las que quedan. */
export function conPersonas(e: EstadoDivision, n: number): EstadoDivision {
  const cant = Math.min(MAX_PERSONAS, Math.max(MIN_PERSONAS, Math.trunc(n)));
  const nombres = Array.from({ length: cant }, (_, i) => e.nombres[i] ?? nombrePorDefecto(i));
  const libres = Array.from({ length: cant }, (_, i) => e.libres[i] ?? "");
  // Lo asignado a alguien que ya no está se reparte entre todos: no queda un consumo sin dueño.
  const asignacion: EstadoDivision["asignacion"] = {};
  for (const [id, a] of Object.entries(e.asignacion)) asignacion[id] = typeof a === "number" && a >= cant ? "todos" : a;
  // Quien se suma paga el tiempo si todos los anteriores lo pagaban.
  const todosPagaban = e.pagaTiempo.length === e.n;
  const pagaTiempo = todosPagaban
    ? Array.from({ length: cant }, (_, i) => i)
    : e.pagaTiempo.filter((i) => i < cant);
  return { ...e, n: cant, nombres, libres, asignacion, pagaTiempo };
}

/** Lo guardado en `sessionStorage`, o null si no sirve (otro formato, JSON roto). */
export function leerEstado(json: string | null): EstadoDivision | null {
  if (!json) return null;
  try {
    const e = JSON.parse(json) as Partial<EstadoDivision>;
    const n = Number(e.n);
    if (!Number.isInteger(n) || n < MIN_PERSONAS || n > MAX_PERSONAS) return null;
    if (!Array.isArray(e.nombres) || e.nombres.length !== n) return null;
    if (e.modo !== "iguales" && e.modo !== "consumo" && e.modo !== "libres") return null;
    if (!Array.isArray(e.libres) || e.libres.length !== n) return null;
    if (!Array.isArray(e.pagaTiempo)) return null;
    return {
      n,
      nombres: e.nombres.map((x) => String(x).slice(0, LARGO_NOMBRE)),
      modo: e.modo,
      asignacion: e.asignacion && typeof e.asignacion === "object" ? e.asignacion : {},
      pagaTiempo: e.pagaTiempo.map(Number).filter((i) => i >= 0 && i < n),
      libres: e.libres.map(String),
      base: e.base ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Lo que le toca pagar a cada uno, en Bs. «Montos libres» no se redondea ni se
 * completa: es lo que tecleó el cajero (lo que falte se avisa aparte).
 */
export function partesDe(e: EstadoDivision, consumos: ConsumoDivisible[]): number[] {
  const base = e.base;
  if (!base) return Array.from({ length: e.n }, () => 0);
  if (e.modo === "libres") return e.libres.map((t) => aCentavos(Math.max(0, parsearMonto(t) ?? 0)));
  if (e.modo === "iguales") return partesIguales(base.saldo, e.n);
  // Sin consumos «cada uno lo suyo» es sólo el tiempo: si lo pagan todos, da lo mismo que partes iguales.
  const pagaTodos = e.pagaTiempo.length === 0 || e.pagaTiempo.length === e.n;
  if (consumos.length === 0 && pagaTodos) return partesIguales(base.saldo, e.n);
  const exactas = partesPorConsumo({
    tiempoBs: base.tiempoBs,
    consumos,
    asignacion: e.asignacion,
    n: e.n,
    pagaTiempo: e.pagaTiempo,
  });
  // Lo ya adelantado (tiempo fijo, un adelanto sin nombre) baja de la cuenta: se
  // descuenta parejo en vez de cargárselo a uno solo.
  const escala = base.total > 0 ? base.saldo / base.total : 1;
  return redondearPartes(
    exactas.map((x) => x * escala),
    base.saldo,
  );
}

/** Lo que falta (positivo) o sobra (negativo) para llegar al saldo, en «Montos libres». */
export function faltaRepartir(partes: number[], saldo: number): number {
  return aCentavos(saldo - partes.reduce((s, x) => s + x, 0));
}

/** Un pago ya registrado en la cuenta, con el nombre de quien lo puso. */
export interface PagoNombrado {
  pagador?: string;
  monto: number;
}

export interface FilaParte {
  indice: number;
  nombre: string;
  /** Su parte, en Bs. */
  monto: number;
  /** Ya hay un pago a su nombre. */
  pagado: boolean;
  /** Cuánto puso en total (puede ser distinto de su parte: se editó el monto). */
  pagadoBs: number;
  /** La única que queda sin pagar: ésa cobra y cierra la mesa. */
  esUltima: boolean;
  /** Dos con el mismo nombre no se pueden distinguir en los pagos: se avisa. */
  repetido: boolean;
}

export function filasDe(e: EstadoDivision, partes: number[], pagos: PagoNombrado[]): FilaParte[] {
  const norm = (s: string) => s.trim().toLowerCase();
  const filas = e.nombres.map((nombre, indice) => {
    const suyos = pagos.filter((p) => p.pagador !== undefined && norm(p.pagador) === norm(nombre));
    return {
      indice,
      nombre,
      monto: partes[indice] ?? 0,
      pagado: suyos.length > 0,
      pagadoBs: aCentavos(suyos.reduce((s, p) => s + p.monto, 0)),
      esUltima: false,
      repetido: e.nombres.filter((x) => norm(x) === norm(nombre)).length > 1,
    };
  });
  const sinPagar = filas.filter((f) => !f.pagado);
  if (sinPagar.length === 1) sinPagar[0].esUltima = true;
  return filas;
}

/** Los errores que impiden cobrar: nombre vacío o repetido. null si está bien. */
export function errorDeNombres(e: EstadoDivision): string | null {
  const nombres = e.nombres.map((x) => x.trim().toLowerCase());
  if (nombres.some((x) => !x)) return "Todos necesitan un nombre.";
  if (new Set(nombres).size !== nombres.length) return "Dos personas tienen el mismo nombre: cambialo para saber quién pagó.";
  return null;
}

/**
 * Lo que dice el botón de una parte: el monto que va a cobrar, o qué falta. Un
 * «Cobrar» gris y sin monto (el probador, 12-dic) no decía por qué no se podía.
 */
export function textoCobrar(monto: number, hayErrorDeNombres: boolean, falta: number): string {
  if (hayErrorDeNombres) return "Revisá los nombres";
  if (!(aCentavos(monto) > 0)) return "Falta el monto";
  if (falta < -0.005) return "Te pasaste del saldo";
  return `Cobrar ${fmtMoney(monto)}`;
}
