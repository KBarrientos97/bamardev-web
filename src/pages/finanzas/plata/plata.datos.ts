import { fmtFecha, fmtFechaHora, fmtMoney } from "../../../lib/format";
import type { Bolsillo, CompraPorAnotar, Deuda, HechoPlata, TipoMovimiento, TurnoAbierto, VentaPorQr } from "./apiPlata";

/**
 * Lo que la pantalla de «Mi plata» decide sin la base: las opciones de lo que
 * se anota a mano, cómo se dice una diferencia y cómo se escribe una cifra
 * con signo. Las cuentas son del backend.
 */

export const NOMBRE_BOLSILLO: Record<Bolsillo, string> = { QR: "QR", EFECTIVO: "Efectivo" };

export interface OpcionMovimiento {
  clave: string;
  /** GASTO crea un gasto operativo y NO_PAGADA elige una venta: tienen su formulario. */
  tipo: TipoMovimiento | "GASTO" | "NO_PAGADA";
  /** Fijo en los pases (de dónde sale); null = se elige. */
  bolsillo: Bolsillo | null;
  etiqueta: string;
  ayuda: string;
}

/** Lo que se puede anotar, en el orden en que más se usa. */
export const OPCIONES_MOVIMIENTO: OpcionMovimiento[] = [
  {
    clave: "gasto",
    tipo: "GASTO",
    bolsillo: null,
    etiqueta: "Pagué un gasto",
    ayuda: "Hielo, vasos, la luz… Queda en Gastos operativos, ya pagado: no lo cargues otra vez allá. Los sueldos van en «Pagar al personal».",
  },
  {
    clave: "proveedor",
    tipo: "PROVEEDOR",
    bolsillo: null,
    etiqueta: "Compré mercadería (reponer)",
    ayuda: "Si la cargás en Inventario › Movimientos, no hace falta: te preguntamos acá cómo la pagaste. Esto es para la que todavía no cargaste.",
  },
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
    clave: "no-pagada",
    tipo: "NO_PAGADA",
    bolsillo: null,
    etiqueta: "No me pagaron una venta",
    ayuda: "Una venta por QR que no llegó al banco. La venta y la ganancia no cambian: queda en «Te deben» hasta que te paguen.",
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
    ayuda: "Plata que salió y no es un gasto. Si pagaste algo del negocio, usá «Pagué un gasto». Los sueldos van en «Pagar al personal».",
  },
];

/** Busca la venta por monto («183»), mesa o producto, sin importar tildes. */
export function buscarVentas(ventas: VentaPorQr[], q: string): VentaPorQr[] {
  const llano = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const palabras = llano(q).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return ventas;
  return ventas.filter((v) => {
    const texto = llano(`${v.titulo} ${fmtMoney(v.monto)} ${String(v.monto).replace(".", ",")}`);
    return palabras.every((p) => texto.includes(p));
  });
}

// ───────────────────────── Por qué no da un cuadre ─────────────────────────

/** Lo que puede explicar la diferencia, de lo más probable a lo menos. */
export type PistaCuadre =
  | { clave: "compras"; texto: string; compras: CompraPorAnotar[] }
  | { clave: "venta"; texto: string; venta: VentaPorQr }
  | { clave: "deuda"; texto: string; deuda: Deuda }
  | { clave: "anotar"; texto: string };

const mismo = (a: number, b: number) => Math.abs(a - b) < 0.005;

/**
 * Cuando un cuadre no da, qué mirar antes de guardar la diferencia (Kevin,
 * 27-dic). `dif` es real − sistema: si falta plata, algo salió sin anotar (una
 * compra, una venta que no llegó, un gasto); si sobra, algo entró.
 */
export function pistasDelCuadre({
  dif,
  bolsillo,
  compras,
  deudas,
  ventas,
}: {
  dif: number;
  bolsillo: Bolsillo;
  compras: CompraPorAnotar[];
  deudas: Deuda[];
  ventas: VentaPorQr[];
}): PistaCuadre[] {
  if (mismo(dif, 0)) return [];
  const pistas: PistaCuadre[] = [];
  if (dif < 0) {
    const falta = -dif;
    // Las de antes de contar este bolsillo no lo mueven: no explican nada.
    const pendientes = compras.filter((c) => !(bolsillo === "QR" ? c.contada.qr : c.contada.efectivo));
    if (pendientes.length > 0) {
      const total = pendientes.reduce((t, c) => t + c.falta, 0);
      const justa = pendientes.find((c) => mismo(c.falta, falta));
      pistas.push({
        clave: "compras",
        compras: justa ? [justa] : pendientes,
        texto: justa
          ? "Es justo lo de esta compra sin anotar:"
          : mismo(total, falta)
            ? "Es justo lo de estas compras sin anotar:"
            : `Hay compras sin anotar por ${fmtMoney(total)}:`,
      });
    }
    if (bolsillo === "QR") {
      const venta = ventas.find((v) => mismo(v.monto, falta));
      if (venta) pistas.push({ clave: "venta", venta, texto: "Hay una venta por QR de justo ese monto. ¿Te la pagaron?" });
    }
    pistas.push({ clave: "anotar", texto: "¿Pagaste un gasto, sacaste plata o hiciste un pase, y no lo anotaste?" });
  } else {
    const deuda = deudas.find((d) => mismo(d.monto, dif));
    if (deuda) pistas.push({ clave: "deuda", deuda, texto: "Te debían justo eso. ¿Ya te pagaron?" });
    pistas.push({ clave: "anotar", texto: "¿Entró plata que no anotaste? Por ejemplo, un pase o algo que pusiste de tu bolsillo." });
  }
  return pistas;
}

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
