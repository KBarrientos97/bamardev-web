import { fmtFecha, fmtFechaHora, fmtMoney } from "../../../lib/format";
import type { Bolsillo, HechoPlata, TipoMovimiento, TurnoAbierto } from "./apiPlata";

/**
 * Lo que la pantalla de «Mi plata» decide sin la base: las opciones de lo que
 * se anota a mano, cómo se dice una diferencia y cómo se escribe una cifra
 * con signo. Las cuentas son del backend.
 */

export const NOMBRE_BOLSILLO: Record<Bolsillo, string> = { QR: "QR", EFECTIVO: "Efectivo" };

export interface OpcionMovimiento {
  clave: string;
  tipo: TipoMovimiento;
  /** Fijo en los pases (de dónde sale); null = se elige. */
  bolsillo: Bolsillo | null;
  etiqueta: string;
  ayuda: string;
}

/** Lo que se puede anotar, en el orden en que más se usa. */
export const OPCIONES_MOVIMIENTO: OpcionMovimiento[] = [
  {
    clave: "pase-al-qr",
    tipo: "PASE",
    bolsillo: "EFECTIVO",
    etiqueta: "Pasé efectivo al QR",
    ayuda: "Sale del efectivo y entra al QR: el total no cambia.",
  },
  {
    clave: "pase-del-qr",
    tipo: "PASE",
    bolsillo: "QR",
    etiqueta: "Saqué del QR en efectivo",
    ayuda: "Sale del QR y entra al efectivo (por ejemplo, para completar el fondo).",
  },
  {
    clave: "aporte",
    tipo: "APORTE",
    bolsillo: null,
    etiqueta: "Puse de mi bolsillo",
    ayuda: "Plata tuya que entra al negocio. No es una venta.",
  },
  {
    clave: "retiro",
    tipo: "RETIRO",
    bolsillo: null,
    etiqueta: "Saqué para mí",
    ayuda: "Plata que sale del negocio para vos (por ejemplo, devolverte lo que pusiste). Si es la ganancia de un socio, registralo en Reparto entre socios.",
  },
  {
    clave: "proveedor",
    tipo: "PROVEEDOR",
    bolsillo: null,
    etiqueta: "Compré mercadería (reponer)",
    ayuda: "Lo que pagaste por la mercadería, por ejemplo para reponer cerveza. Acá va sólo la plata: lo que entra al stock se sigue cargando en Inventario › Movimientos.",
  },
  {
    clave: "otra-entrada",
    tipo: "OTRA_ENTRADA",
    bolsillo: null,
    etiqueta: "Otra entrada",
    ayuda: "Plata que entró y no es una venta. Escribí en la nota qué fue.",
  },
  {
    clave: "otra-salida",
    tipo: "OTRA_SALIDA",
    bolsillo: null,
    etiqueta: "Otra salida",
    ayuda: "Plata que salió y no es un gasto operativo. Los gastos van en Gastos operativos: de ahí se restan solos.",
  },
];

/** «Cuadra», «Sobran Bs 5,00», «Faltan Bs 8,00». `dif` es real − sistema. */
export function textoDiferencia(dif: number): string {
  const d = Math.round(dif * 100) / 100;
  if (d === 0) return "Cuadra";
  return d > 0 ? `Sobran ${fmtMoney(d)}` : `Faltan ${fmtMoney(-d)}`;
}

/** «+Bs 69,00» / «−Bs 55,00» (con el signo menos de verdad, no un guion). */
export function conSigno(n: number): string {
  return n < 0 ? `−${fmtMoney(-n)}` : `+${fmtMoney(n)}`;
}

/** «En el turno abierto: QR Bs 230,00 · efectivo Bs 75,00». */
export function textoTurno(t: TurnoAbierto): string {
  // Negativo: salió del cajón más de lo que se vendió en efectivo (un sueldo, un gasto).
  const ef = t.efectivo < 0 ? `−${fmtMoney(-t.efectivo)}` : fmtMoney(t.efectivo);
  return `En el turno abierto: QR ${fmtMoney(t.qr)} · efectivo ${ef}`;
}

/** Cuándo pasó: con hora, o sólo el día si es lo único que se sabe. */
export function cuandoDe(h: Pick<HechoPlata, "en" | "dia">): string {
  return h.dia ? fmtFecha(`${h.dia}T12:00:00`) : fmtFechaHora(h.en);
}

/** Lo que mueve un hecho, bolsillo por bolsillo, para la fila. */
export function partesDe(h: Pick<HechoPlata, "qr" | "efectivo">): { bolsillo: Bolsillo; monto: number }[] {
  const partes: { bolsillo: Bolsillo; monto: number }[] = [];
  if (h.qr !== 0) partes.push({ bolsillo: "QR", monto: h.qr });
  if (h.efectivo !== 0) partes.push({ bolsillo: "EFECTIVO", monto: h.efectivo });
  return partes;
}
