import { aCentavos } from "../../../lib/dinero";
import { leerMonto, montoParaEditar } from "../../../lib/montoTecleado";
import type { PersonaSueldo } from "./apiSueldos";

/**
 * Las cuentas de Mesas de billar → Personal (Kevin, 13-dic): lo que se le paga
 * a cada uno. Sin pantalla: `TabPersonal.tsx` las dibuja.
 */

/** El monto guardado, como texto para el campo: vacío si no se cargó (vacío = sin cargar, no cero). */
export function textoDeMonto(monto: number | null | undefined): string {
  return monto == null ? "" : montoParaEditar(monto);
}

/**
 * Lo que dice el campo: `null` si está vacío (sin cargar), el monto, o
 * `undefined` si lo tecleado no se entiende (no se guarda).
 */
export function montoDeTexto(texto: string): number | null | undefined {
  if (texto.trim() === "") return null;
  const n = leerMonto(texto);
  return n == null || n < 0 ? undefined : aCentavos(n);
}

/** ¿Cambió algo respecto de lo guardado? Compara montos, no textos: «80» y «80,00» son lo mismo. */
export function hayCambioMontos(p: Pick<PersonaSueldo, "sueldoDiaBs" | "horaExtraBs">, sueldo: string, hora: string): boolean {
  const s = montoDeTexto(sueldo);
  const h = montoDeTexto(hora);
  const igual = (a: number | null | undefined, guardado: number | null) =>
    a === undefined ? false : (a === null && guardado === null) || (a !== null && guardado !== null && aCentavos(a) === aCentavos(guardado));
  return !(igual(s, p.sueldoDiaBs) && igual(h, p.horaExtraBs));
}

/**
 * Lo que se puede mandar al guardar una fila, o el motivo por el que no. Un
 * campo que no se entiende frena el guardado en vez de borrar el monto.
 */
export function cambioDeFila(
  sueldo: string,
  hora: string,
): { ok: boolean; error: string; sueldoDiaBs: number | null; horaExtraBs: number | null } {
  const s = montoDeTexto(sueldo);
  const h = montoDeTexto(hora);
  if (s === undefined) return { ok: false, error: "El sueldo por día no se entiende.", sueldoDiaBs: null, horaExtraBs: null };
  if (h === undefined) return { ok: false, error: "El valor de la hora extra no se entiende.", sueldoDiaBs: null, horaExtraBs: null };
  return { ok: true, error: "", sueldoDiaBs: s, horaExtraBs: h };
}

/** El nombre como lo espera el servidor (2 a 80, espacios colapsados). */
export function nombreLimpio(nombre: string): string {
  return nombre.trim().replace(/\s+/g, " ");
}

/** Lo que falta para dar de alta a alguien sin usuario; null si está bien. */
export function errorDeAlta(nombre: string, sueldo: string, hora: string): string | null {
  const n = nombreLimpio(nombre);
  if (n.length < 2) return "Escribí el nombre (al menos 2 letras).";
  if (n.length > 80) return "El nombre es muy largo (hasta 80 letras).";
  if (montoDeTexto(sueldo) === undefined) return "El sueldo por día no se entiende.";
  if (montoDeTexto(hora) === undefined) return "El valor de la hora extra no se entiende.";
  return null;
}

/** Activos primero y por nombre, como los trae el servidor; por si llega desordenado. */
export function ordenarPersonal(lista: PersonaSueldo[]): PersonaSueldo[] {
  return [...lista].sort((a, b) => Number(b.activo) - Number(a.activo) || a.nombre.localeCompare(b.nombre, "es"));
}
