import { aCentavos } from "../../../lib/dinero";
import { fmtPlata } from "../../../lib/format";
import { normalizar } from "../../../lib/texto";
import type { PersonaSueldo } from "./apiSueldos";

/**
 * Las cuentas del bloque «Sueldo» del cuadro de movimiento (Kevin, 13-dic).
 * Sin pantalla: `FormSueldo.tsx` las dibuja, y acá viven con su prueba.
 *
 * Lo que se paga es el sueldo del día MÁS las horas extra a su valor fijo. El
 * servidor recalcula el total y lo compara con el que viaja: si el dueño le
 * cambió el valor de la hora con el cuadro abierto, contesta 409
 * `SUELDO_CAMBIO` en vez de pagar una cifra que nadie vio.
 */

/** La hora extra se cuenta de media en media: «una hora y media», no «1,37». */
export const PASO_HORAS = 0.5;

/** Un día no tiene más de 24 horas (el servidor también lo exige). */
export const MAX_HORAS = 24;

/** Más de esto y la lista de personas deja de ser chips: va con buscador (regla del repo). */
export const MAX_SIN_BUSCADOR = 8;

/** El código con que el servidor dice «el valor de la hora extra cambió». */
export const CODIGO_SUELDO_CAMBIO = "SUELDO_CAMBIO";

/** Lo que el cuadro lleva anotado del sueldo. Todo en texto o número crudo: nada se rellena solo. */
export interface BorradorSueldo {
  personalId: number | null;
  /** Lo tecleado en «Sueldo del día»: arranca VACÍO, aunque la ficha tenga el sueldo. */
  sueldo: string;
  horasExtra: number;
}

export const BORRADOR_VACIO: BorradorSueldo = { personalId: null, sueldo: "", horasExtra: 0 };

/** Sube o baja las horas de media en media, sin salirse de 0..24 (o del `max` de la semana). */
export function moverHoras(actual: number, paso: number, max = MAX_HORAS): number {
  const n = Math.round((actual + paso) / PASO_HORAS) * PASO_HORAS;
  return Math.min(max, Math.max(0, n));
}

/** «1,5», «2», «0,5»: con coma, y sin «,0» de sobra. */
export function textoHoras(horas: number): string {
  return Number.isInteger(horas) ? String(horas) : String(horas).replace(".", ",");
}

/** Lo que valen las horas extra. Sin valor de hora cargado no hay cuenta: 0. */
export function montoExtra(horasExtra: number, valorHora: number | null | undefined): number {
  if (valorHora == null || horasExtra <= 0) return 0;
  return aCentavos(horasExtra * valorHora);
}

/** El total a pagar: sueldo del día + horas extra × su valor. A centavos, como lo guarda el servidor. */
export function totalSueldo(sueldoBs: number, horasExtra: number, valorHora: number | null | undefined): number {
  return aCentavos(Math.max(0, sueldoBs) + montoExtra(horasExtra, valorHora));
}

/**
 * «Hoy ya se le pagó Bs 80»: se puede pagar dos veces el mismo día (doble
 * turno), pero que no sea sin enterarse. Null si hoy no se le pagó nada: un
 * pagado de medio centavo no es un pago.
 */
export function avisoPagadoHoy(pagadoHoy: number | null | undefined): string | null {
  const v = aCentavos(pagadoHoy ?? 0);
  return v > 0 ? `Hoy ya se le pagó ${fmtPlata(v)}` : null;
}

/** El chip que propone el sueldo de su ficha; null si no lo tiene cargado (o es cero). */
export function textoChipSueldo(sueldoDiaBs: number | null | undefined): string | null {
  return sueldoDiaBs != null && sueldoDiaBs > 0 ? `${fmtPlata(sueldoDiaBs)} · su sueldo del día` : null;
}

/** «× Bs 10 = Bs 20»: lo que suman las horas extra, dicho al lado del stepper. */
export function textoCuentaExtra(horasExtra: number, valorHora: number | null | undefined): string | null {
  if (valorHora == null) return null;
  return `× ${fmtPlata(valorHora)} = ${fmtPlata(montoExtra(horasExtra, valorHora))}`;
}

/** La gente que se puede pagar: sólo activos, por nombre. */
export function personasPagables(lista: PersonaSueldo[]): PersonaSueldo[] {
  return lista.filter((p) => p.activo).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** El buscador del diálogo: sin tildes ni mayúsculas, por nombre o cargo. */
export function filtrarPersonas(lista: PersonaSueldo[], texto: string): PersonaSueldo[] {
  const t = normalizar(texto.trim());
  if (!t) return lista;
  return lista.filter((p) => normalizar(p.nombre).includes(t) || normalizar(p.cargo ?? "").includes(t));
}

/** ¿Alcanza con chips o ya hace falta el buscador? */
export function pideBuscador(cantidad: number): boolean {
  return cantidad > MAX_SIN_BUSCADOR;
}

/** Lo que `FormSueldo` entrega al cuadro: lo que se puede mandar, o por qué todavía no. */
export interface CalculoSueldo {
  listo: boolean;
  /** Los tres de abajo sólo valen con `listo`; sin él, ceros. */
  personalId: number;
  sueldoBs: number;
  horasExtra: number;
  total: number;
  /** Por qué todavía no, dicho para la pantalla. Vacío con `listo`. */
  falta: string;
}

const NADA = { personalId: 0, sueldoBs: 0, horasExtra: 0 };

/**
 * Si el borrador se puede registrar. `leer` es el `leerMonto` del campo (la
 * pantalla lo pasa: «1.500» son mil quinientos, no 1,5). Con horas extra y sin
 * valor de hora cargado no se deja: el servidor tampoco (`SIN_VALOR_HORA_EXTRA`).
 */
export function calcularSueldo(
  b: BorradorSueldo,
  persona: PersonaSueldo | null | undefined,
  leer: (texto: string) => number | null,
): CalculoSueldo {
  if (b.personalId == null || !persona) return { ...NADA, listo: false, total: 0, falta: "Elegí a quién se le paga." };
  const sueldo = b.sueldo.trim() === "" ? 0 : leer(b.sueldo);
  if (sueldo == null || sueldo < 0) return { ...NADA, listo: false, total: 0, falta: "El sueldo del día no se entiende." };
  if (b.horasExtra > 0 && persona.horaExtraBs == null) {
    return { ...NADA, listo: false, total: aCentavos(sueldo), falta: "Cargá primero cuánto vale su hora extra." };
  }
  const total = totalSueldo(sueldo, b.horasExtra, persona.horaExtraBs);
  if (total <= 0) return { ...NADA, listo: false, total, falta: "Poné un sueldo o al menos una hora extra." };
  return { listo: true, personalId: persona.id, sueldoBs: aCentavos(sueldo), horasExtra: b.horasExtra, total, falta: "" };
}
