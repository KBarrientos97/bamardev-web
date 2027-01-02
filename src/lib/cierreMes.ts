import type { SesionNegocio } from "../types";

/**
 * El CIERRE DEL MES del negocio: qué día termina su mes (Kevin, 1-ene-2027).
 *
 * Un billar que paga el alquiler, el internet y el sistema cada 10 cierra sus
 * cuentas ese día: su mes va del 11 al 10. Con el mes del calendario, el 1 de
 * enero Reportes y Gastos arrancaban en cero, con su mes todavía por la mitad.
 *
 * `cierre` es el último día del mes (1 a 28). **Con 0 todo es exactamente el
 * mes del calendario**: es lo que ve quien nunca lo tocó y todo rubro que no
 * sea el billar o el restaurante. Se elige en Configuración › Cierre del mes.
 *
 * El mes se nombra por donde CIERRA: con 10, `2027-01` va del 11 de diciembre
 * de 2026 al 10 de enero de 2027. Espejo de `common/cierre-mes.ts` y de
 * `socios/meses.ts` del backend.
 */

/** Hasta el 28: así el día existe en todos los meses, también en febrero. */
export const DIA_CIERRE_MAX = 28;

/** El día dentro de lo permitido; cualquier otra cosa es 0 (fin de mes). */
export function normalizarCierre(valor: unknown): number {
  return typeof valor === "number" && Number.isInteger(valor) && valor >= 1 && valor <= DIA_CIERRE_MAX ? valor : 0;
}

/** Los rubros que eligen su cierre: espejo de `RUBROS_CON_CIERRE` del backend. */
const RUBROS_CON_CIERRE: readonly string[] = ["BILLAR", "RESTAURANTE"];

/** El cierre que rige en esta sesión. Sin el dato (sesión o backend viejo) o en otro rubro, 0. */
export function cierreMesDe(negocio: Pick<SesionNegocio, "tipoNegocio" | "diaCierreMes"> | null | undefined): number {
  return negocio?.tipoNegocio && RUBROS_CON_CIERRE.includes(negocio.tipoNegocio) ? normalizarCierre(negocio.diaCierreMes) : 0;
}

const dos = (n: number) => String(n).padStart(2, "0");

function correrMes(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}`;
}

/** `2027-01` → `2026-12`. */
export const mesAnterior = (mes: string) => correrMes(mes, -1);
/** `2026-12` → `2027-01`. */
export const mesSiguiente = (mes: string) => correrMes(mes, 1);

/** El mes al que pertenece un día: `2026-12-20` → `2026-12`; si cierra el 10, `2027-01`. */
export function mesDeDia(dia: string, cierre = 0): string {
  const mes = dia.slice(0, 7);
  return cierre > 0 && Number(dia.slice(8, 10)) > cierre ? mesSiguiente(mes) : mes;
}

function isoDe(a: number, m: number, d: number): string {
  const f = new Date(a, m - 1, d);
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;
}

/** El primer día del mes: el 1, o el que sigue al cierre del mes anterior. */
export function primerDiaDelMes(mes: string, cierre = 0): string {
  const [a, m] = mes.split("-").map(Number);
  // Después del 28 de febrero viene el 1 de marzo (o el 29): la fecha rueda sola.
  return cierre > 0 ? isoDe(a, m - 1, cierre + 1) : isoDe(a, m, 1);
}

/** El último día del mes, que cuenta: el día del cierre, o el 28/30/31. */
export function ultimoDiaDelMes(mes: string, cierre = 0): string {
  const [a, m] = mes.split("-").map(Number);
  return cierre > 0 ? isoDe(a, m, cierre) : isoDe(a, m + 1, 0);
}

const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** «11 dic». */
export function diaCorto(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MESES_LARGOS[m - 1].slice(0, 3)}`;
}

/** «11 dic – 10 ene»; un solo día, «11 dic». */
export const tramoCorto = (desde: string, hasta: string) =>
  desde === hasta ? diaCorto(desde) : `${diaCorto(desde)} – ${diaCorto(hasta)}`;

/** «del 11 de diciembre al 10 de enero»: el mes entero, para leerlo en una frase. */
export function mesEnPalabras(mes: string, cierre = 0): string {
  const dia = (iso: string) => `${Number(iso.slice(8, 10))} de ${MESES_LARGOS[Number(iso.slice(5, 7)) - 1]}`;
  return `del ${dia(primerDiaDelMes(mes, cierre))} al ${dia(ultimoDiaDelMes(mes, cierre))}`;
}
