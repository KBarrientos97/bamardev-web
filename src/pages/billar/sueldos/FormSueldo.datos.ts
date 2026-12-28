import { aCentavos } from "../../../lib/dinero";
import { fmtMoney, fmtPlata } from "../../../lib/format";
import { normalizar } from "../../../lib/texto";
import type { FormaSueldo, PersonaSueldo } from "./apiSueldos";
import { leerHoras } from "./pagoPersonal.datos";

/**
 * Las cuentas del bloque «Sueldo» del cuadro de movimiento (Kevin, 13-dic).
 * Sin pantalla: `FormSueldo.tsx` las dibuja, y acá viven con su prueba.
 *
 * Lo que se paga es el sueldo del día —o las horas trabajadas, a quien gana por
 * hora— MÁS las horas extra. Los precios son los de su ficha y se pueden cambiar
 * sólo para este pago (Kevin, 27-dic). El servidor recalcula el total y lo
 * compara con el que viaja: si el dueño le cambió el valor de la hora con el
 * cuadro abierto, contesta 409 `SUELDO_CAMBIO` en vez de pagar una cifra que
 * nadie vio.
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
  /** Quien gana por hora: cuántas, tal como se teclean. */
  horas: string;
  horasExtra: number;
  /** El precio de la hora y el de la extra escritos para este pago; null = los de su ficha. */
  tarifa: string | null;
  valorExtra: string | null;
}

export const BORRADOR_VACIO: BorradorSueldo = {
  personalId: null,
  sueldo: "",
  horas: "",
  horasExtra: 0,
  tarifa: null,
  valorExtra: null,
};

/** Cómo gana HOY: quien gana según el día, lo que toca hoy; si hoy no le toca, el sueldo se escribe. */
export const comoGanaHoy = (p: PersonaSueldo): { forma: FormaSueldo; montoBs: number | null } =>
  p.forma === "SEGUN_DIA" ? (p.deHoy ?? { forma: "DIA", montoBs: null }) : p;

/** Sube o baja las horas de media en media, sin salirse de 0..24. */
export function moverHoras(actual: number, paso: number): number {
  const n = Math.round((actual + paso) / PASO_HORAS) * PASO_HORAS;
  return Math.min(MAX_HORAS, Math.max(0, n));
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

/** «Lo de hoy ya está pagado…»: con «Pagar al personal», no con la caja. */
export function avisoPagadoAparte(pagadoAparte: string | null | undefined): string | null {
  return pagadoAparte ? `Lo de hoy ya está pagado con la plata guardada (${pagadoAparte})` : null;
}

/** «= Bs 20,00»: lo que suman las horas extra, dicho al lado de su precio. */
export function textoCuentaExtra(horasExtra: number, valorHora: number | null | undefined): string | null {
  if (valorHora == null || horasExtra <= 0) return null;
  return `= ${fmtMoney(montoExtra(horasExtra, valorHora))}`;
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
  /** Lo que viaja con el movimiento; null sin `listo`. */
  pago: PagoDeSueldo | null;
  total: number;
  /** Por qué todavía no, dicho para la pantalla. Vacío con `listo`. */
  falta: string;
}

export interface PagoDeSueldo {
  personalId: number;
  sueldoBs: number;
  horasExtra: number;
  /** Sólo si se cambió el de su ficha: sin esto el servidor usa (y compara) el suyo. */
  valorHoraExtraBs?: number;
  /** Quien gana por hora: cuántas y a cuánto (`sueldoBs` es esa cuenta). */
  horas?: number;
  tarifaBs?: number;
}

/** El precio que vale para este pago: el escrito, o el de su ficha si nadie lo tocó. */
const precio = (escrito: string | null, deSuFicha: number | null, leer: (t: string) => number | null) =>
  escrito === null ? deSuFicha : leer(escrito);

/**
 * Si el borrador se puede registrar. `leer` es el `leerMonto` del campo (la
 * pantalla lo pasa: «1.500» son mil quinientos, no 1,5). Con horas extra y sin
 * precio de la hora no se deja: el servidor tampoco (`SIN_VALOR_HORA_EXTRA`).
 */
export function calcularSueldo(
  b: BorradorSueldo,
  persona: PersonaSueldo | null | undefined,
  leer: (texto: string) => number | null,
): CalculoSueldo {
  const todavia = (falta: string, total = 0): CalculoSueldo => ({ listo: false, pago: null, total, falta });
  if (b.personalId == null || !persona) return todavia("Elegí a quién se le paga.");
  const hoy = comoGanaHoy(persona);
  const porHora = hoy.forma === "HORA";
  const horas = porHora ? leerHoras(b.horas) : 0;
  if (horas == null || horas > MAX_HORAS) return todavia("Las horas trabajadas no se entienden.");
  const tarifa = precio(b.tarifa, hoy.montoBs, leer) ?? 0;
  if (horas > 0 && tarifa <= 0) return todavia("Poné a cuánto es la hora.");
  const sueldo = porHora ? aCentavos(horas * tarifa) : b.sueldo.trim() === "" ? 0 : leer(b.sueldo);
  if (sueldo == null || sueldo < 0) return todavia("El sueldo del día no se entiende.");
  const valorExtra = precio(b.valorExtra, persona.horaExtraBs, leer);
  if (b.horasExtra > 0 && !valorExtra) return todavia("Poné a cuánto es la hora extra.", aCentavos(sueldo));
  const total = totalSueldo(sueldo, b.horasExtra, valorExtra);
  if (total <= 0) return todavia(porHora ? "Poné las horas que trabajó." : "Poné un sueldo o al menos una hora extra.", total);
  const cambiado = b.horasExtra > 0 && valorExtra != null && valorExtra !== persona.horaExtraBs;
  return {
    listo: true,
    pago: {
      personalId: persona.id,
      sueldoBs: aCentavos(sueldo),
      horasExtra: b.horasExtra,
      ...(cambiado ? { valorHoraExtraBs: valorExtra } : {}),
      ...(porHora ? { horas, tarifaBs: tarifa } : {}),
    },
    total,
    falta: "",
  };
}
