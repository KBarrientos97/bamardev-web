import { fmtCantidad, fmtMoney } from "../../../lib/format";
import type { PersonaSemana, SemanaSueldos } from "./apiSueldos";

/**
 * «Pagar la semana» (Kevin, 27-dic): lo que la pantalla decide sin la base.
 * La semana, qué días ya se pagaron y el concepto son del backend.
 */

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** «Lun» y «21», para el botón de cada día. */
export const rotuloDeDia = (dia: string, i: number) => ({ nombre: DIAS[i], numero: Number(dia.slice(8, 10)) });

/** Lo más que se paga de horas extra en una semana. */
export const MAX_HORAS_SEMANA = 7 * 24;

/** Días × sueldo + horas × su valor, a centavos: la misma cuenta del backend. */
export function totalSemana(dias: number, sueldoDia: number, horas: number, valorHora: number | null): number {
  return Math.round((dias * sueldoDia + horas * (valorHora ?? 0)) * 100) / 100;
}

/** «6 días × Bs 100,00 + 2 h extra × Bs 12,50». */
export function textoCuenta(dias: number, sueldoDia: number, horas: number, valorHora: number | null): string {
  const partes: string[] = [];
  if (dias > 0) partes.push(`${dias} ${dias === 1 ? "día" : "días"} × ${fmtMoney(sueldoDia)}`);
  if (horas > 0) partes.push(`${fmtCantidad(horas)} h extra × ${fmtMoney(valorHora ?? 0)}`);
  return partes.join(" + ");
}

/** Lo que ya tiene pagado de esa semana, y de dónde salió. */
export function textoPagados(p: PersonaSemana): string | null {
  if (p.pagados.length === 0) return null;
  const de = (por: "CAJA" | "SEMANA") => {
    const suyos = p.pagados.filter((x) => x.por === por);
    const dias = new Set(suyos.map((x) => x.dia)).size;
    if (dias === 0) return null;
    const cuantos = dias === 1 ? "1 día" : `${dias} días`;
    return por === "CAJA"
      ? `${cuantos} de la caja (${fmtMoney(suyos.reduce((t, x) => t + x.monto, 0))})`
      : `${cuantos} con «Pagar la semana»`;
  };
  return `De esta semana ya le pagaste ${[de("CAJA"), de("SEMANA")].filter(Boolean).join(" y ")}.`;
}

/** «Cruza de mes: cuenta entera en enero, que es cuando termina.» */
export function avisoDeMes(s: Pick<SemanaSueldos, "lunes" | "domingo">): string | null {
  if (s.lunes.slice(0, 7) === s.domingo.slice(0, 7)) return null;
  return `Esta semana cruza de mes: cuenta entera en ${MESES[Number(s.domingo.slice(5, 7)) - 1]}, que es cuando termina.`;
}
