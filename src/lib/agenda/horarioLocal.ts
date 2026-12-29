import type { Tramo as TramoLocal } from "../pagina/horario";
import type { Tramo } from "./tiposConfigAgenda";

/**
 * El horario del local contra el del equipo (27-dic-2026).
 *
 * Son dos: el del local es lo que se ve en la página («Abierto ahora») y el de
 * cada uno, de donde salen las horas para reservar. Con el local abierto el
 * domingo y el equipo de lunes a sábado, la reserva no mostraba ni una hora y
 * nada decía por qué. El backend hace la cuenta (`agenda/horario-local.ts`);
 * acá sólo se escribe en palabras.
 */

/** Por qué un día no tiene horas. Sin el dato (backend anterior), «no hay lugar». */
export type MotivoSinHoras = "SIN_HORARIO" | "DIA_LIBRE" | "SIN_LUGAR";

/** Lo que el local abre un día y nadie atiende. */
export interface FaltaHorario {
  /** 1 = lunes … 7 = domingo. */
  dia: number;
  /** Ese día no atiende nadie. */
  nadie: boolean;
  tramos: Tramo[];
}

export interface HorarioLocal {
  sucursalId: number;
  sucursal: string;
  horario: TramoLocal[] | null;
  faltan: FaltaHorario[];
  equipo: { id: number; nombre: string }[];
}

export interface HorarioCompletado {
  actualizados: { id: number; nombre: string }[];
  /** A esa hora ya atienden en otra sucursal. */
  omitidos: { id: number; nombre: string; motivo: string }[];
  sucursal: HorarioLocal;
}

const NOMBRES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

export const nombreDia = (dia: number) => NOMBRES[dia - 1] ?? "";

/** "los domingos", "los lunes". */
export const losDias = (dia: number) => {
  const n = nombreDia(dia);
  return `los ${n.endsWith("s") ? n : `${n}s`}`;
};

/** "domingo", "sábado y domingo", "lunes a sábado", "lunes, miércoles y viernes". */
export function listaDias(dias: number[]): string {
  const orden = [...new Set(dias)].sort((a, b) => a - b);
  const seguidos = orden.length > 2 && orden[orden.length - 1] - orden[0] === orden.length - 1;
  if (seguidos) return `${nombreDia(orden[0])} a ${nombreDia(orden[orden.length - 1])}`;
  const nombres = orden.map(nombreDia);
  if (nombres.length < 2) return nombres.join("");
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

/** "de 9:00 a 13:00 y de 15:00 a 19:00". */
export function enHoras(tramos: Tramo[]): string {
  const h = (x: string) => x.replace(/^0(\d)/, "$1");
  return tramos.map((t) => `de ${h(t.desde)} a ${h(t.hasta)}`).join(" y ");
}

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Lo que falta, en renglones: primero los días sin nadie (no se puede
 * reservar) y después las puntas, juntando los días que tienen la misma.
 */
export function renglonesFalta(faltan: FaltaHorario[]): string[] {
  const nadie = faltan.filter((f) => f.nadie).map((f) => f.dia);
  const puntas = new Map<string, number[]>();
  for (const f of faltan) {
    if (f.nadie) continue;
    const horas = enHoras(f.tramos);
    puntas.set(horas, [...(puntas.get(horas) ?? []), f.dia]);
  }
  return [
    ...(nadie.length
      ? [`${mayuscula(listaDias(nadie))}: el local abre, pero no atiende nadie. No se puede reservar.`]
      : []),
    ...[...puntas].map(([horas, dias]) => `${mayuscula(listaDias(dias))}: ${horas} no atiende nadie.`),
  ];
}

/** Lo que se dice al terminar. */
export function textoCompletado(r: HorarioCompletado): string {
  const nombres = r.actualizados.map((a) => a.nombre);
  if (!nombres.length) return "";
  return `Listo: ya se puede reservar en esas horas con ${nombres.join(", ")}.`;
}
