import { fmtPlata } from "../../../lib/format";
import { round2, type Cuenta } from "../calculo";
import type { ClubTablero, MiembroDeMesa, TipoMesa } from "../tipos";
import { canje, diaDeCanje, listaDeDias, tiempoDeLista, type PrepagoClub, type ResultadoCanje } from "./calculoClub";

/**
 * El Club en la pantalla de cerrar una mesa: cuántas recompensas se pueden
 * usar, por qué el control puede estar apagado y cómo queda la cuenta con ellas.
 * Lógica pura (sin React) para poder probarla con los mismos números que el
 * servidor (`ClubService.planDeCierre`).
 *
 * La decisión de usarlas es del cajero y arranca en 0: la recompensa no se
 * aplica sola (con una promo en juego, o un cliente que prefiere guardarla,
 * no es lo que él querría).
 */

export interface PlanClub {
  /** Hay algo para mostrar: el miembro tiene recompensas. */
  hay: boolean;
  /** Cuántas puede usar en esta cuenta (0 si el control va apagado). */
  maximo: number;
  /** Por qué va apagado, o null. */
  motivoApagado: string | null;
  /** Las que se usan de verdad: lo elegido, sin pasar del máximo. */
  usar: number;
  /** Las que viajan al servidor, de la más vieja a la más nueva (como las llena él). */
  ids: number[];
  /** El canje con `usar` recompensas, o null si no se usa ninguna. */
  canje: Extract<ResultadoCanje, { ok: true }> | null;
  /** Con una promo en juego: lo que costaría con la promo (sin recompensa), para compararlo. */
  conPromo: number | null;
}

const SIN_PLAN: PlanClub = {
  hay: false,
  maximo: 0,
  motivoApagado: null,
  usar: 0,
  ids: [],
  canje: null,
  conPromo: null,
};

const MENSAJES: Record<string, string> = {
  RECOMPENSA_CON_PROMO: "El tiempo fijo ya salió con promo: la recompensa no se suma a otra promo.",
  RECOMPENSA_DE_MAS: "Se puede usar una recompensa por cada hora de mesa.",
  RECOMPENSA_NO_ENTRA: "Ya se cobró por adelantado: la recompensa dejaría plata para devolver.",
};

export function planDeClub(a: {
  club: ClubTablero | null;
  miembro: MiembroDeMesa | null | undefined;
  cuenta: Cuenta;
  prepago: PrepagoClub | null;
  tipo: TipoMesa;
  /** Las recompensas que el cajero eligió usar. */
  usar: number;
  /** La hora de la cuenta (`hasta`): el día de canje se mira a esa hora. */
  hasta: number;
  corteMin: number;
}): PlanClub {
  const { club, miembro, cuenta, prepago, tipo } = a;
  if (!club?.activo || !miembro || miembro.recompensas.length === 0) return SIN_PLAN;

  if (!diaDeCanje(a.hasta, a.corteMin, club.diasCanje)) {
    return {
      ...SIN_PLAN,
      hay: true,
      motivoApagado: `Las recompensas se canjean ${listaDeDias(club.diasCanje)}.`,
    };
  }
  const montos = miembro.recompensas.map((r) => r.monto);
  const base = tiempoDeLista(cuenta, prepago, tipo);

  // Una recompensa que no descontaría nada (el tiempo ya está cubierto por las
  // anteriores) no se ofrece: gastarla sin efecto es perderla.
  let maximo = Math.min(montos.length, Math.max(1, Math.floor(cuenta.cobradoMin / 60)));
  while (maximo > 1 && round2(montos.slice(0, maximo - 1).reduce((s, m) => s + m, 0)) >= base - 0.005) maximo--;

  const primera = canje({ c: cuenta, prepago, t: tipo, montos: montos.slice(0, 1) });
  if (primera.ok === false) {
    return { ...SIN_PLAN, hay: true, motivoApagado: MENSAJES[primera.codigo] };
  }
  if (round2(primera.total - cuenta.pagado) < -0.005) {
    return { ...SIN_PLAN, hay: true, motivoApagado: MENSAJES.RECOMPENSA_NO_ENTRA };
  }

  const usar = Math.max(0, Math.min(a.usar, maximo));
  const r = usar > 0 ? canje({ c: cuenta, prepago, t: tipo, montos: montos.slice(0, usar) }) : null;
  const aplicado = r && r.ok && round2(r.total - cuenta.pagado) >= -0.005 ? r : null;
  return {
    hay: true,
    maximo,
    motivoApagado: null,
    usar: aplicado ? usar : 0,
    ids: aplicado ? miembro.recompensas.slice(0, usar).map((x) => x.id) : [],
    canje: aplicado,
    conPromo: !prepago && cuenta.promo ? cuenta.total : null,
  };
}

/**
 * La cuenta con la recompensa aplicada: el tiempo queda neto (lista menos la
 * recompensa), sin promo, y el total y el saldo cambian. Sin canje devuelve la
 * misma cuenta, así una venta sin club no cambia en nada.
 */
export function cuentaConClub(c: Cuenta, canje: PlanClub["canje"]): Cuenta {
  if (!canje) return c;
  return {
    ...c,
    tiempoBs: round2(canje.base - canje.descuento),
    promo: null,
    total: canje.total,
    saldo: Math.max(0, round2(canje.total - c.pagado)),
  };
}

/**
 * El aviso de una recompensa que vale más que el tiempo de la mesa. El probador
 * vio que con 45 min (Bs 15) y una recompensa de Bs 20 el total quedaba en 0 sin
 * ninguna señal de que los Bs 5 de más se perdían. No bloquea: puede que el
 * cliente prefiera cobrar así; el cajero decide, pero con el dato a la vista.
 * Null si no se pierde nada.
 */
export function avisoRecompensaDeMas(canje: PlanClub["canje"]): string | null {
  if (!canje || canje.perdido <= 0.005) return null;
  const vale = round2(canje.descuento + canje.perdido);
  return `La recompensa vale ${fmtPlata(vale)} y el tiempo es ${fmtPlata(canje.base)}: se usa una sola vez, los ${fmtPlata(canje.perdido)} que sobran se pierden.`;
}
