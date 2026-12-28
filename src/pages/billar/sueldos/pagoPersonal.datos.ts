import { fmtCantidad, fmtMoney } from "../../../lib/format";
import type { CadaCuanto, FormaSueldo, PagoHecho, PagosDePersona } from "./apiSueldos";

/**
 * El sueldo del personal del billar (Kevin, 27-dic): cómo gana cada uno (por
 * hora, por día, por semana o por mes) y cada cuánto se le paga. Lo que la
 * pantalla decide sin la base; el período, lo ya pagado y el concepto son del
 * backend.
 */

export const FORMAS: { valor: FormaSueldo; texto: string; unidad: string }[] = [
  { valor: "HORA", texto: "Por hora", unidad: "hora" },
  { valor: "DIA", texto: "Por día", unidad: "día" },
  { valor: "SEMANA", texto: "Por semana", unidad: "semana" },
  { valor: "MES", texto: "Por mes", unidad: "mes" },
];

export const unidadDe = (forma: FormaSueldo) => FORMAS.find((f) => f.valor === forma)!.unidad;

export const CADAS: { valor: CadaCuanto; texto: string }[] = [
  { valor: "DIA", texto: "Cada día" },
  { valor: "SEMANA", texto: "Cada semana" },
  { valor: "MES", texto: "Cada mes" },
];

/** El monto fijo por semana o por mes se paga con ese ritmo; por hora o por día, se elige. */
export const cadaSegunForma = (forma: FormaSueldo, cada: CadaCuanto): CadaCuanto =>
  forma === "SEMANA" || forma === "MES" ? forma : cada;

/** «Gana Bs 12,50 por hora y cobra cada semana.» */
export function textoComoGana(p: { forma: FormaSueldo; montoBs: number | null; cada: CadaCuanto }): string {
  const gana = `Gana ${p.montoBs == null ? "" : `${fmtMoney(p.montoBs)} `}por ${unidadDe(p.forma)}`;
  const fijo = p.forma === "SEMANA" || p.forma === "MES";
  return fijo ? `${gana}.` : `${gana} y cobra ${CADAS.find((c) => c.valor === p.cada)!.texto.toLowerCase()}.`;
}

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

/** Lunes = 0 … domingo = 6. */
export const diaDeSemana = (dia: string) => (new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7;

/** «Lun» y «21», para el botón de cada día. */
export const rotuloDeDia = (dia: string) => ({ nombre: DIAS[diaDeSemana(dia)], numero: Number(dia.slice(8, 10)) });

/** Las horas tecleadas: «2,5» y «2.5» son dos y media; vacío es cero. null = no se entiende. */
export function leerHoras(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  if (t === "") return 0;
  return /^\d+(\.\d{0,2})?$/.test(t) ? Number(t) : null;
}

/** Las extra van de media en media: 2 o 2,5. */
export const horasExtraBien = (h: number) => Number.isInteger(h * 2);

/** De qué se compone un pago: lo normal y las horas extra, por separado. */
export interface CuentaPago {
  forma: FormaSueldo;
  /** Bs por hora, por día, por semana o por mes. */
  tarifa: number;
  /** Cuántos días u horas; en el monto fijo no se mira. */
  cantidad: number;
  horasExtra: number;
  valorExtra: number;
}

const aCentavos = (n: number) => Math.round(n * 100) / 100;

/** Lo normal, sin las extra. La misma cuenta del backend. */
export const baseDe = (c: CuentaPago) =>
  aCentavos((c.forma === "HORA" || c.forma === "DIA" ? c.cantidad : 1) * c.tarifa);

export const extraDe = (c: CuentaPago) => aCentavos(c.horasExtra * c.valorExtra);

export const totalDe = (c: CuentaPago) => aCentavos(baseDe(c) + extraDe(c));

/** La cuenta en renglones: «32 h × Bs 12,50 = Bs 400,00», «5 h extra × Bs 15,00 = Bs 75,00». */
export function renglonesDe(c: CuentaPago): string[] {
  const renglones: string[] = [];
  const base = baseDe(c);
  if (base > 0) {
    if (c.forma === "HORA") renglones.push(`${fmtCantidad(c.cantidad)} h × ${fmtMoney(c.tarifa)} = ${fmtMoney(base)}`);
    else if (c.forma === "DIA")
      renglones.push(`${c.cantidad} ${c.cantidad === 1 ? "día" : "días"} × ${fmtMoney(c.tarifa)} = ${fmtMoney(base)}`);
    else renglones.push(`${c.forma === "MES" ? "El mes" : "La semana"}: ${fmtMoney(base)}`);
  }
  if (c.horasExtra > 0) {
    renglones.push(`${fmtCantidad(c.horasExtra)} h extra × ${fmtMoney(c.valorExtra)} = ${fmtMoney(extraDe(c))}`);
  }
  return renglones;
}

/** «23 dic, de la caja: Bs 80,00» · «semana 21 al 27 dic: Bs 525,00 (todavía sin pagar)». */
export const textoPagoHecho = (p: PagoHecho) => `${p.texto}: ${fmtMoney(p.monto)}${p.pendiente ? " (todavía sin pagar)" : ""}`;

/** «Cruza de mes: cuenta entera en enero, que es cuando termina.» */
export function avisoDeMes({ cada, desde, hasta }: Pick<PagosDePersona["periodo"], "cada" | "desde" | "hasta">): string | null {
  if (cada !== "SEMANA" || desde.slice(0, 7) === hasta.slice(0, 7)) return null;
  return `Esta semana cruza de mes: cuenta entera en ${MESES[Number(hasta.slice(5, 7)) - 1]}, que es cuando termina.`;
}
