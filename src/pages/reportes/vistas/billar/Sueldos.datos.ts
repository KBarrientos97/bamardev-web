import { aCentavos, esPositivo } from "../../../../lib/dinero";
import { fmtPlata } from "../../../../lib/format";
import { textoHoras } from "../../../billar/sueldos/FormSueldo.datos";
import type { SueldosReporteApi } from "../../api";
import { plural } from "../../formato";
import { etiquetaDia } from "./Cenas.datos";

/**
 * Las cuentas del reporte «Sueldos del personal» (Kevin, 13-dic). Sin pantalla:
 * `Sueldos.tsx` sólo las dibuja, y acá viven con su prueba.
 */

type PorPersona = SueldosReporteApi["porPersona"][number];
type Pago = SueldosReporteApi["pagos"][number];

/** Los pagos de un mismo día de jornada, con lo que sumaron. */
export interface DiaDeSueldos {
  /** AAAA-MM-DD */
  dia: string;
  etiqueta: string;
  total: number;
  pagos: Pago[];
}

/**
 * Los pagos agrupados por día, del más nuevo al más viejo: lo último que se
 * pagó es lo primero que se busca. Dentro del día quedan como llegaron (el
 * servidor los manda del más viejo al más nuevo).
 */
export function agruparPorDia(pagos: Pago[]): DiaDeSueldos[] {
  const porDia = new Map<string, Pago[]>();
  for (const p of pagos) {
    const dia = p.fecha.slice(0, 10);
    porDia.set(dia, [...(porDia.get(dia) ?? []), p]);
  }
  return [...porDia.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dia, delDia]) => ({
      dia,
      etiqueta: etiquetaDia(dia),
      total: aCentavos(delDia.reduce((t, p) => t + p.monto, 0)),
      pagos: delDia,
    }));
}

/** «3 pagos · Bs 240 de sueldo · 2,5 h extra (Bs 25)»: la línea de una persona. */
export function lineaDePersona(p: Pick<PorPersona, "pagos" | "sueldoBs" | "horasExtra" | "horasExtraBs">): string {
  const partes = [plural(p.pagos, "pago", "pagos"), `${fmtPlata(p.sueldoBs)} de sueldo`];
  if (esPositivo(p.horasExtra)) partes.push(`${textoHoras(p.horasExtra)} h extra (${fmtPlata(p.horasExtraBs)})`);
  return partes.join(" · ");
}

/** «2 h extra · Bs 20»: lo que sumaron las extras de un pago; vacío si no hubo. */
export function textoExtra(p: Pick<Pago, "horasExtra" | "horasExtraBs">): string | null {
  return esPositivo(p.horasExtra) ? `${textoHoras(p.horasExtra)} h extra · ${fmtPlata(p.horasExtraBs)}` : null;
}

/** El KPI de horas extra: «0» si no hubo, «2,5 h» si sí. */
export function textoHorasTotal(horas: number): string {
  return esPositivo(horas) ? `${textoHoras(horas)} h` : "0 h";
}

/** ¿El reporte vino sin ningún pago? Con el total en cero y sin pagos en pie, no hay nada que mostrar. */
export function sinSueldos(r: Pick<SueldosReporteApi, "total" | "pagos">): boolean {
  return !esPositivo(r.total) && r.pagos.length === 0;
}
