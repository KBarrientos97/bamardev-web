import { fechaDeJornada } from "../../../lib/jornada";
import { promoPara, round2, type Cuenta } from "../calculo";
import type { TipoMesa } from "../tipos";

/**
 * Las cuentas del Club de Jugadores Frecuentes. Son las MISMAS funciones que
 * `bamardev-backend/src/billar/club/calculo-club.ts`, con los mismos casos en
 * los tests: la pantalla de cierre las usa para armar la cuenta con la
 * recompensa y el servidor para cobrar. Si dieran distinto, el cajero vería un
 * total y la venta saldría con otro (MESA_CAMBIO en cada canje).
 *
 * Todo en minutos enteros y montos con `round2`, sin React.
 */

/** El tiempo fijo contratado tal como lo guarda la sesión. */
export interface PrepagoClub {
  min: number;
  /** Bs del tiempo fijo, ya con la promo si la tuvo. */
  precio: number;
}

/**
 * Suma minutos y saca las recompensas. No se pierden fracciones (9,5 h + 1 h
 * da una recompensa y quedan 30 min) y cada meta cumplida es una recompensa
 * independiente (19 h de una vez, desde 3 h, son dos).
 */
export function acumular(saldo: number, suma: number, meta: number): { saldo: number; recompensas: number } {
  const total = saldo + suma;
  if (meta <= 0 || total < meta) return { saldo: total, recompensas: 0 };
  const recompensas = Math.floor(total / meta);
  return { saldo: total - recompensas * meta, recompensas };
}

/**
 * Lo que el tiempo valdría sin promo ni recompensa: el precio de lista, que es
 * sobre lo que se descuenta la recompensa.
 *
 * - Libre: lo cobrado más lo que la promo le sacó.
 * - Fijo con promo "también en tiempo fijo": `prepago.precio` ya viene neto, el
 *   bruto es precio / (1 − pct) = precio + precio·pct/(100 − pct).
 */
export function tiempoDeLista(c: Cuenta, prepago: PrepagoClub | null, t: TipoMesa): number {
  if (!prepago) return round2(c.tiempoBs + (c.promo?.descuento ?? 0));
  const promo = promoPara(t, prepago.min / 60, true);
  if (!promo || promo.pct >= 100) return c.tiempoBs;
  return round2(c.tiempoBs + (prepago.precio * promo.pct) / (100 - promo.pct));
}

export type CodigoNoCanje = "RECOMPENSA_CON_PROMO" | "RECOMPENSA_DE_MAS";

export type ResultadoCanje =
  | {
      ok: true;
      /** El tiempo a precio de lista: va al renglón de la venta. */
      base: number;
      /** Lo que de verdad se descuenta (nunca más que el tiempo). */
      descuento: number;
      /** Lo que la recompensa valía de más y no se usa (45 min a Bs 15 con una de Bs 20: 5). */
      perdido: number;
      /** La promo que se deja de aplicar: la recompensa no se suma a otra promo. */
      promoDescartada: Cuenta["promo"];
      total: number;
    }
  | { ok: false; codigo: CodigoNoCanje };

/**
 * Canjear recompensas en una cuenta.
 *
 * - Como mucho una por cada hora de mesa, y siempre una: `n ≤ max(1, floor(cobradoMin / 60))`.
 * - No se combina con una promo. En tiempo libre se descarta la promo y se
 *   descuenta sobre el precio de lista. En tiempo fijo con promo no se puede.
 * - El descuento no pasa del tiempo: nunca toca consumos.
 */
export function canje(args: { c: Cuenta; prepago: PrepagoClub | null; t: TipoMesa; montos: number[] }): ResultadoCanje {
  const { c, prepago, t, montos } = args;
  if (montos.length === 0) {
    return { ok: true, base: c.tiempoBs, descuento: 0, perdido: 0, promoDescartada: null, total: c.total };
  }
  if (montos.length > Math.max(1, Math.floor(c.cobradoMin / 60))) {
    return { ok: false, codigo: "RECOMPENSA_DE_MAS" };
  }
  if (prepago && promoPara(t, prepago.min / 60, true)) {
    return { ok: false, codigo: "RECOMPENSA_CON_PROMO" };
  }
  const base = tiempoDeLista(c, prepago, t);
  const suma = round2(montos.reduce((s, m) => s + m, 0));
  const descuento = round2(Math.min(suma, base));
  return {
    ok: true,
    base,
    descuento,
    perdido: round2(suma - descuento),
    promoDescartada: prepago ? null : c.promo,
    total: round2(base - descuento + c.consumosBs),
  };
}

/**
 * Minutos que acumula la visita: los cobrados, en proporción a lo que se pagó
 * del tiempo contra su precio de lista. Una hora pagada con recompensa no
 * acumula, y una con promo del 25 % acumula el 75 %.
 */
export function minutosAcumulables(c: Cuenta, lista: number, tiempoCobrado: number): number {
  if (lista <= 0.005) return 0;
  const minutos = Math.round((c.cobradoMin * tiempoCobrado) / lista);
  return Math.min(c.cobradoMin, Math.max(0, minutos));
}

/**
 * ¿Se puede canjear en ese instante? Mira el día de la JORNADA del billar (con
 * su hora de corte), no el del calendario: a la 1:30 de un miércoles, con corte
 * a las 6:00, todavía es la jornada del martes. `dias` va de 1 (lunes) a 7
 * (domingo).
 */
export function diaDeCanje(instante: Date | number, corteMin: number, dias: number[]): boolean {
  const [a, m, d] = fechaDeJornada(new Date(instante), corteMin).split("-").map(Number);
  // getUTCDay: domingo = 0 … sábado = 6 → lunes = 1 … domingo = 7.
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return dias.includes(dow === 0 ? 7 : dow);
}

const NOMBRES_DIA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/** "lunes, martes y miércoles". */
export function listaDeDias(dias: number[]): string {
  const nombres = [...dias].sort((x, y) => x - y).map((x) => NOMBRES_DIA[x - 1]);
  if (nombres.length <= 1) return nombres.join("");
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

/**
 * Dónde y cuándo se usa una recompensa, para la ficha del cliente y el panel de
 * la mesa. Kevin (13-dic) vio la recompensa «Disponible» en la ficha y no
 * encontró cómo canjearla: el canje vive en «Finalizar mesa» y nada lo decía.
 * Con todos los días habilitados no se nombran (sería una lista de siete).
 */
export function dondeSeUsaRecompensa(dias: number[]): string {
  const cuando = dias.length > 0 && dias.length < 7 ? ` (${listaDeDias(dias)})` : "";
  return `Se usa al finalizar su mesa, en «Usar recompensa»${cuando}.`;
}

/** "7,5" / "10": las horas del club como se leen (sin ceros de más). */
export function fmtHorasClub(horas: number): string {
  return String(round2(horas)).replace(".", ",");
}

/** "1 recompensa" / "2 recompensas". */
export function textoRecompensas(n: number): string {
  return `${n} ${n === 1 ? "recompensa" : "recompensas"}`;
}

const DIAS_CORTOS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

/**
 * Lo que se lee al elegir un miembro al abrir: sus recompensas y si hoy se
 * pueden canjear («· se canjea hoy» / «· se canjea lun, mar y mié»). El probador
 * vio sólo «1 recompensa(s)» y no sabía si le servía hoy. Sin recompensas, vacío.
 */
export function textoRecompensasDeMiembro(n: number, dias: number[], ahora: Date | number, corteMin: number): string {
  if (n <= 0) return "";
  const base = ` · ${textoRecompensas(n)}`;
  if (dias.length === 0) return base;
  if (diaDeCanje(ahora, corteMin, dias)) return `${base} · se canjea hoy`;
  const nombres = [...dias].sort((x, y) => x - y).map((x) => DIAS_CORTOS[x - 1]);
  const lista = nombres.length <= 1 ? nombres.join("") : `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
  return `${base} · se canjea ${lista}`;
}
