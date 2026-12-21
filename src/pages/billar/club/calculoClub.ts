import { fechaDeJornada } from "../../../lib/jornada";
import { promoPara, redondearCobro, round2, type Cuenta } from "../calculo";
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
 * - Libre: lo cobrado más lo que la promo le sacó. Los dos van de a 50
 *   centavos (`redondearConDescuento`), así que la lista también.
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
      /** El total sin el redondeo de 50 centavos (21-dic), como el backend. */
      totalExacto: number;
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
    return {
      ok: true,
      base: c.tiempoBs,
      descuento: 0,
      perdido: 0,
      promoDescartada: null,
      total: c.total,
      totalExacto: round2(c.exacto.tiempoBs + c.consumosBs),
    };
  }
  if (montos.length > Math.max(1, Math.floor(c.cobradoMin / 60))) {
    return { ok: false, codigo: "RECOMPENSA_DE_MAS" };
  }
  if (prepago && promoPara(t, prepago.min / 60, true)) {
    return { ok: false, codigo: "RECOMPENSA_CON_PROMO" };
  }
  // La lista ya viene de a 50 centavos (`redondearConDescuento`). Lo que queda
  // después de la recompensa también: si no llega a cubrir un tramo de 50
  // centavos, ese pedazo de la recompensa no se usa (va a `perdido`), como lo
  // que sobra de una recompensa más grande que el tiempo. Igual que el backend.
  const base = tiempoDeLista(c, prepago, t);
  const suma = round2(montos.reduce((s, m) => s + m, 0));
  const neto = redondearCobro(base - Math.min(suma, base));
  const descuento = round2(base - neto);
  // Lo mismo sin redondear, como lo cuenta una app de antes del redondeo.
  const baseExacta = prepago ? c.exacto.tiempoBs : round2(c.exacto.tiempoBs + c.exacto.descuento);
  return {
    ok: true,
    base,
    descuento,
    perdido: round2(suma - descuento),
    promoDescartada: prepago ? null : c.promo,
    total: round2(neto + c.consumosBs),
    totalExacto: round2(baseExacta - Math.min(suma, baseExacta) + c.consumosBs),
  };
}

/**
 * Minutos que acumula la visita: los JUGADOS (minutos enteros, sin pausas), no
 * los cobrados. Kevin (13-dic): 8 min se cobran 30 y 38 se cobran 45, y el club
 * sumaba eso; el cliente llegaba a las 10 h sin jugarlas. Nunca pasa de lo
 * cobrado (la gracia de la tarifa no suma) y va en proporción a lo pagado del
 * tiempo: una hora pagada con recompensa no acumula, y una con promo del 25 %
 * acumula el 75 %. Igual que `calculo-club.ts` del backend.
 */
export function minutosAcumulables(c: Cuenta, lista: number, tiempoCobrado: number): number {
  if (lista <= 0.005) return 0;
  const jugados = Math.min(Math.floor(c.secs / 60), c.cobradoMin);
  const pagado = Math.min(1, Math.max(0, tiempoCobrado / lista));
  // El 1e-9 es para el punto flotante: 120 × (30/40) da 89,99999… y no 90.
  return Math.max(0, Math.floor(jugados * pagado + 1e-9));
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

/**
 * "9 h 59 min" / "10 h" / "38 min": el tiempo del club como se lee. Desde que
 * el club suma los minutos jugados (13-dic) las horas ya no son medias o
 * cuartos: «9,98 h» no le dice a nadie que le falta un minuto. El servidor manda
 * las horas con 2 decimales; redondeadas a minutos vuelven exactas (el error
 * de 2 decimales es de 0,3 min).
 */
export function fmtTiempoClub(horas: number): string {
  const total = Math.max(0, Math.round(horas * 60));
  const h = Math.floor(total / 60);
  const min = total % 60;
  if (h === 0) return `${min} min`;
  return min === 0 ? `${h} h` : `${h} h ${min} min`;
}

/** Lo mismo con signo, para los movimientos: "+38 min" / "−10 h". */
export function fmtTiempoClubConSigno(minutos: number): string {
  const signo = minutos > 0 ? "+" : minutos < 0 ? "−" : "";
  return `${signo}${fmtTiempoClub(Math.abs(minutos) / 60)}`;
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
