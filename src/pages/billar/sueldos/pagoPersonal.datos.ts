import { mesDeDia, mesEnPalabras } from "../../../lib/cierreMes";
import { fmtCantidad, fmtMoney } from "../../../lib/format";
import { leerMonto, montoParaEditar } from "../../../lib/montoTecleado";
import type { CadaCuanto, FormaSueldo, PagoDeDia, PagoHecho, PagosDePersona, PatronDeDia, PersonaSueldo } from "./apiSueldos";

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
  // Unos días por hora y otros por día (Kevin, 28-dic).
  { valor: "SEGUN_DIA", texto: "Según el día", unidad: "día" },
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
export function textoComoGana(p: Pick<PersonaSueldo, "forma" | "montoBs" | "cada" | "porDia">): string {
  if (p.forma === "SEGUN_DIA") {
    const cobra = `Cobra ${CADAS.find((c) => c.valor === p.cada)!.texto.toLowerCase()}.`;
    return p.porDia.length ? `Gana según el día: ${textoPatron(p.porDia)}. ${cobra}` : `Gana según el día, sin cargar. ${cobra}`;
  }
  const gana = `Gana ${p.montoBs == null ? "" : `${fmtMoney(p.montoBs)} `}por ${unidadDe(p.forma)}`;
  const fijo = p.forma === "SEMANA" || p.forma === "MES";
  return fijo ? `${gana}.` : `${gana} y cobra ${CADAS.find((c) => c.valor === p.cada)!.texto.toLowerCase()}.`;
}

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
export const DIAS_LARGOS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

/** «lun a mié Bs 15,00 la hora; vie a dom Bs 100,00 el día»: juntando los seguidos que ganan igual. */
export function textoPatron(patron: PatronDeDia[]): string {
  const tramos: PatronDeDia[][] = [];
  for (const d of [...patron].sort((a, b) => a.dia - b.dia)) {
    const antes = tramos.at(-1)?.at(-1);
    if (antes && antes.dia === d.dia - 1 && antes.forma === d.forma && antes.montoBs === d.montoBs) tramos.at(-1)!.push(d);
    else tramos.push([d]);
  }
  const nombre = (d: PatronDeDia) => DIAS[d.dia].toLowerCase();
  return tramos
    .map((t) => {
      const dias = t.length === 1 ? nombre(t[0]) : `${nombre(t[0])} ${t.length === 2 ? "y" : "a"} ${nombre(t.at(-1)!)}`;
      return `${dias} ${fmtMoney(t[0].montoBs)} ${t[0].forma === "HORA" ? "la hora" : "el día"}`;
    })
    .join("; ");
}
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
  /** Lo de cada día, si no son todos iguales: con esto no se miran los dos de arriba. */
  porDia: PagoDeDia[] | null;
  horasExtra: number;
  valorExtra: number;
}

const aCentavos = (n: number) => Math.round(n * 100) / 100;

export const montoDeDia = (d: PagoDeDia) => aCentavos(d.tipo === "HORA" ? (d.horas ?? 0) * d.tarifaBs : d.tarifaBs);

const sumaDe = (dias: PagoDeDia[]) => aCentavos(dias.reduce((t, d) => t + montoDeDia(d), 0));

/** Lo normal, sin las extra. La misma cuenta del backend. */
export const baseDe = (c: CuentaPago) =>
  c.porDia ? sumaDe(c.porDia) : aCentavos((c.forma === "HORA" || c.forma === "DIA" ? c.cantidad : 1) * c.tarifa);

export const extraDe = (c: CuentaPago) => aCentavos(c.horasExtra * c.valorExtra);

export const totalDe = (c: CuentaPago) => aCentavos(baseDe(c) + extraDe(c));

/** Los días distintos, juntando los que valen lo mismo: «4 días × Bs 100,00», «1 medio día × Bs 50,00», «12 h × Bs 15,00». */
function renglonesPorDia(dias: PagoDeDia[]): string[] {
  return (["DIA", "MEDIO", "HORA"] as const).flatMap((tipo) => {
    const deEse = [...dias].sort((a, b) => a.dia.localeCompare(b.dia)).filter((d) => d.tipo === tipo && montoDeDia(d) > 0);
    return [...new Set(deEse.map((d) => d.tarifaBs))].map((tarifa) => {
      const grupo = deEse.filter((d) => d.tarifaBs === tarifa);
      const n = grupo.length;
      const cantidad =
        tipo === "HORA"
          ? `${fmtCantidad(aCentavos(grupo.reduce((t, d) => t + (d.horas ?? 0), 0)))} h`
          : `${n} ${tipo === "MEDIO" ? (n === 1 ? "medio " : "medios ") : ""}${n === 1 ? "día" : "días"}`;
      return `${cantidad} × ${fmtMoney(tarifa)} = ${fmtMoney(sumaDe(grupo))}`;
    });
  });
}

/** La cuenta en renglones: «32 h × Bs 12,50 = Bs 400,00», «5 h extra × Bs 15,00 = Bs 75,00». */
export function renglonesDe(c: CuentaPago): string[] {
  const renglones: string[] = [];
  const base = baseDe(c);
  if (c.porDia) renglones.push(...renglonesPorDia(c.porDia));
  else if (base > 0) {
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

/** Lo que se escribió de un día para este pago; null = lo que se propone. */
export interface AjusteDeDia {
  tipo: PagoDeDia["tipo"];
  horas: string;
  monto: string | null;
}

export const TIPOS_DE_DIA: [PagoDeDia["tipo"], string][] = [
  ["DIA", "Día entero"],
  ["MEDIO", "Medio día"],
  ["HORA", "Por hora"],
];

/** De dónde salen los precios que se proponen: su ficha, y el sueldo por día escrito en este pago. */
export interface PreciosDeFicha {
  /** El sueldo por día de este pago, a quien gana por día. */
  tarifa: number | null;
  /** Lo de cada día de la semana, a quien gana según el día. */
  patron: PatronDeDia[];
  horaExtraBs: number | null;
}

/**
 * Lo que se propone para un día: el tipo, y a cuánto. Un día que no está en su
 * ficha (vino un jueves) va como día entero al precio de sus otros días, si
 * alguno es entero; la hora, a lo que gana por hora o, si no gana nunca así, a su hora extra.
 */
export function propuestaDeDia(dia: string, p: PreciosDeFicha, tipo?: PagoDeDia["tipo"]): { tipo: PagoDeDia["tipo"]; monto: number | null } {
  const suyo = p.patron.find((d) => d.dia === diaDeSemana(dia));
  const soloHoras = p.patron.length > 0 && p.patron.every((d) => d.forma === "HORA");
  const elegido = tipo ?? suyo?.forma ?? (soloHoras ? "HORA" : "DIA");
  const otro = (forma: PatronDeDia["forma"]) =>
    (suyo?.forma === forma ? suyo : p.patron.find((d) => d.forma === forma))?.montoBs ?? null;
  if (elegido === "HORA") return { tipo: elegido, monto: otro("HORA") ?? p.horaExtraBs };
  const entero = p.tarifa ?? otro("DIA");
  return { tipo: elegido, monto: entero == null ? null : elegido === "MEDIO" ? aCentavos(entero / 2) : entero };
}

/** Una fila de la lista de días: lo que se ve y lo que viaja. */
export interface FilaDeDia {
  dia: string;
  tipo: PagoDeDia["tipo"];
  /** Lo tecleado. */
  horas: string;
  monto: string;
  /** Lo que vale con eso; lo que no se entiende es cero. */
  pago: PagoDeDia;
}

export function filaDeDia(dia: string, ajuste: AjusteDeDia | undefined, precios: PreciosDeFicha): FilaDeDia {
  const { tipo, monto } = propuestaDeDia(dia, precios, ajuste?.tipo);
  const texto = ajuste?.monto ?? (monto == null ? "" : montoParaEditar(monto));
  const horas = ajuste?.horas ?? "";
  return {
    dia,
    tipo,
    horas,
    monto: texto,
    pago: { dia, tipo, horas: tipo === "HORA" ? (leerHoras(horas) ?? 0) : null, tarifaBs: Math.max(0, leerMonto(texto) ?? 0) },
  };
}

/** «lun 21», para decir qué falta. */
const cortoDeDia = (dia: string) => `${DIAS[diaDeSemana(dia)].toLowerCase()} ${Number(dia.slice(8, 10))}`;

/** Lo que falta en la lista de días; null si está bien. */
export function faltaEnDias(filas: FilaDeDia[]): string | null {
  for (const f of filas) {
    const cual = cortoDeDia(f.dia);
    if (f.tipo === "HORA") {
      const h = leerHoras(f.horas);
      if (h == null || h > 24) return `Las horas del ${cual} no se entienden.`;
      if (h === 0) return `Poné cuántas horas trabajó el ${cual}.`;
    }
    if (f.pago.tarifaBs <= 0) return `Poné cuánto se le paga ${f.tipo === "HORA" ? "la hora del" : "el"} ${cual}.`;
  }
  return null;
}

/** «23 dic, de la caja: Bs 80,00» · «semana 21 al 27 dic: Bs 525,00 (todavía sin pagar)». */
export const textoPagoHecho = (p: PagoHecho) => `${p.texto}: ${fmtMoney(p.monto)}${p.pendiente ? " (todavía sin pagar)" : ""}`;

/** «Cruza de mes: cuenta entera en enero, que es cuando termina.» Con `cierre`, el mes del negocio (`lib/cierreMes`). */
export function avisoDeMes(
  { cada, desde, hasta }: Pick<PagosDePersona["periodo"], "cada" | "desde" | "hasta">,
  cierre = 0,
): string | null {
  const mes = mesDeDia(hasta, cierre);
  if (cada !== "SEMANA" || mesDeDia(desde, cierre) === mes) return null;
  if (cierre > 0) return `Esta semana cruza el cierre del mes: cuenta entera en el mes que va ${mesEnPalabras(mes, cierre)}.`;
  return `Esta semana cruza de mes: cuenta entera en ${MESES[Number(hasta.slice(5, 7)) - 1]}, que es cuando termina.`;
}
