import { aCentavos } from "../../../lib/dinero";
import { leerMonto, montoParaEditar } from "../../../lib/montoTecleado";
import type { CadaCuanto, FormaSueldo, PatronDeDia, PersonaSueldo } from "./apiSueldos";
import { cadaSegunForma, DIAS_LARGOS, unidadDe } from "./pagoPersonal.datos";

/**
 * Las cuentas de Mesas de billar → Personal (Kevin, 13-dic): lo que se le paga
 * a cada uno, y desde el 27-dic cómo gana (por hora, día, semana o mes) y cada
 * cuánto se le paga. Sin pantalla: `TabPersonal.tsx` las dibuja.
 */

/** Un día de la semana en la ficha: sin forma, ese día no trabaja. */
export interface BorradorDia {
  forma: "" | PatronDeDia["forma"];
  monto: string;
}

/** Lo que se está escribiendo en la fila de una persona. */
export interface BorradorPago {
  forma: FormaSueldo;
  monto: string;
  /** De lunes a domingo, si gana según el día. */
  porDia: BorradorDia[];
  cada: CadaCuanto;
  hora: string;
}

/** Alguien nuevo: por día y cada semana, como venía el billar. */
export const PAGO_VACIO: BorradorPago = { forma: "DIA", monto: "", porDia: diasDeBorrador([]), cada: "SEMANA", hora: "" };

type Guardado = Pick<PersonaSueldo, "forma" | "montoBs" | "porDia" | "cada" | "horaExtraBs">;

function diasDeBorrador(patron: PatronDeDia[]): BorradorDia[] {
  return DIAS_LARGOS.map((_, i) => {
    const d = patron.find((x) => x.dia === i);
    return d ? { forma: d.forma, monto: textoDeMonto(d.montoBs) } : { forma: "", monto: "" };
  });
}

export const borradorDe = (p: Guardado): BorradorPago => ({
  forma: p.forma,
  monto: textoDeMonto(p.montoBs),
  porDia: diasDeBorrador(p.porDia),
  cada: p.cada,
  hora: textoDeMonto(p.horaExtraBs),
});

/**
 * Cambiar cómo gana vacía el monto: Bs 80 por día no son Bs 80 por hora. Al
 * volver a la forma guardada, vuelve su monto.
 */
export function conForma(b: BorradorPago, forma: FormaSueldo, guardado: BorradorPago): BorradorPago {
  return { ...b, forma, monto: forma === guardado.forma ? guardado.monto : "", cada: cadaSegunForma(forma, b.cada) };
}

/**
 * Elegir cómo se gana un día: el monto se copia del último día de arriba que se
 * gane igual, así lunes a miércoles se escribe una sola vez.
 */
export function conFormaDeDia(dias: BorradorDia[], cual: number, forma: BorradorDia["forma"]): BorradorDia[] {
  const igual = (d: BorradorDia, i: number) => i !== cual && d.forma === forma && d.monto.trim() !== "";
  const de = dias.slice(0, cual).filter(igual).at(-1) ?? dias.find(igual);
  return dias.map((d, i) => (i === cual ? { forma, monto: forma === "" ? "" : (de?.monto ?? "") } : d));
}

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
export function hayCambio(p: Guardado, b: BorradorPago): boolean {
  if (b.forma !== p.forma || b.cada !== p.cada) return true;
  const s = p.forma === "SEGUN_DIA" ? p.montoBs : montoDeTexto(b.monto);
  const h = montoDeTexto(b.hora);
  const igual = (a: number | null | undefined, guardado: number | null) =>
    a === undefined ? false : (a === null && guardado === null) || (a !== null && guardado !== null && aCentavos(a) === aCentavos(guardado));
  const dias = diasDeBorrador(p.porDia);
  const otroDia =
    p.forma === "SEGUN_DIA" && b.porDia.some((d, i) => d.forma !== dias[i].forma || montoDeTexto(d.monto) !== montoDeTexto(dias[i].monto));
  return otroDia || !(igual(s, p.montoBs) && igual(h, p.horaExtraBs));
}

/**
 * Lo que se puede mandar al guardar una fila, o el motivo por el que no. Un
 * campo que no se entiende frena el guardado en vez de borrar el monto.
 */
export function cambioDeFila(b: BorradorPago): { error: string | null; cambio: Omit<Guardado, "porDia"> & { porDia?: PatronDeDia[] } } {
  const segunDia = b.forma === "SEGUN_DIA";
  const montoBs = segunDia ? null : montoDeTexto(b.monto);
  const horaExtraBs = montoDeTexto(b.hora);
  const sinMonto = segunDia ? b.porDia.findIndex((d) => d.forma !== "" && !montoDeTexto(d.monto)) : -1;
  const error =
    segunDia && b.porDia.every((d) => d.forma === "")
      ? "Elegí qué días trabaja y cómo gana cada uno."
      : sinMonto >= 0
      ? `Poné cuánto gana el ${DIAS_LARGOS[sinMonto].toLowerCase()}.`
      : montoBs === undefined
      ? `El sueldo por ${unidadDe(b.forma)} no se entiende.`
      : horaExtraBs === undefined
        ? "El valor de la hora extra no se entiende."
        : null;
  return {
    error,
    cambio: {
      forma: b.forma,
      montoBs: montoBs ?? null,
      ...(segunDia
        ? {
            porDia: b.porDia.flatMap((d, dia) => (d.forma === "" ? [] : [{ dia, forma: d.forma, montoBs: montoDeTexto(d.monto) ?? 0 }])),
          }
        : {}),
      cada: cadaSegunForma(b.forma, b.cada),
      horaExtraBs: horaExtraBs ?? null,
    },
  };
}

/** El nombre como lo espera el servidor (2 a 80, espacios colapsados). */
export function nombreLimpio(nombre: string): string {
  return nombre.trim().replace(/\s+/g, " ");
}

/** Lo que falta para dar de alta a alguien sin usuario; null si está bien. */
export function errorDeAlta(nombre: string, pago: BorradorPago): string | null {
  const n = nombreLimpio(nombre);
  if (n.length < 2) return "Escribí el nombre (al menos 2 letras).";
  if (n.length > 80) return "El nombre es muy largo (hasta 80 letras).";
  return cambioDeFila(pago).error;
}

/** Activos primero y por nombre, como los trae el servidor; por si llega desordenado. */
export function ordenarPersonal(lista: PersonaSueldo[]): PersonaSueldo[] {
  return [...lista].sort((a, b) => Number(b.activo) - Number(a.activo) || a.nombre.localeCompare(b.nombre, "es"));
}
