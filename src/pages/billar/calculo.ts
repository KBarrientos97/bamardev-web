import { fmtFecha, fmtHora, fmtMoney } from "../../lib/format";
import type {
  Devolucion,
  EstadoVisual,
  Mesa,
  Pago,
  Promo,
  PromoPrevia,
  Sesion,
  TiempoPrevio,
  TipoMesa,
} from "./tipos";

/**
 * Las reglas de cobro del billar (BILLAR_MODULO_SPEC §5), copiadas EXACTO del
 * prototipo. Son funciones puras a propósito: el backend tiene que cobrar con
 * las mismas al cerrar la mesa (la pantalla sólo las usa para mostrar), así
 * que cada una tiene su test con los ejemplos de la spec.
 */

/** Redondeo a centavos sin el error de punto flotante (35.2 * 100). */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** De a cuánto se cobra el tiempo: la moneda más chica que se usa en Bolivia. */
export const PASO_COBRO_BS = 0.5;

/**
 * Lo que se cobra del tiempo va de 50 en 50 centavos, siempre hacia arriba
 * (Kevin, 21-dic): Bs 20 la hora cobrada por minuto o de a 10 min daba
 * Bs 30,67 o Bs 33,33, y no hay monedas para dar ese cambio. 30,10 → 30,50;
 * 30,67 → 31,00; 30,50 queda igual. Sólo el TIEMPO: los consumos van al
 * precio que les puso el dueño. La misma función que el backend.
 */
export function redondearCobro(bs: number): number {
  // `+ 0`: con 0 el ceil de −1e-9 da −0, y −0 no es 0 para los tests.
  return Math.ceil(round2(bs) / PASO_COBRO_BS - 1e-9) * PASO_COBRO_BS + 0;
}

/**
 * El precio de lista y el neto, los dos de a 50 centavos, y el descuento es
 * la diferencia: así el ticket dice "Bs 33,50 − Bs 3,50 = Bs 30,00" y no
 * deja centavos sueltos en ningún renglón. El neto se redondea sobre el exacto
 * (bruto − descuento), no restando dos números ya redondeados.
 */
export function redondearConDescuento(bruto: number, descuento: number) {
  const lista = redondearCobro(bruto);
  const neto = redondearCobro(bruto - descuento);
  return { lista, neto, descuento: round2(lista - neto) };
}

/**
 * Hasta cuántos bloques se mira adelante para el "sube a…": por minuto, a
 * Bs 1 la hora, recién a los 30 minutos sube lo que se cobra.
 */
const MAX_BLOQUES_ANUNCIO = 240;

/** La tarifa que rige en la mesa: la propia si tiene, si no la del tipo. */
export function tarifaDe(mesa: Pick<Mesa, "tarifaPropia">, tipo: TipoMesa): TipoMesa {
  return mesa.tarifaPropia ? { ...tipo, tarifa: mesa.tarifaPropia } : tipo;
}

// ── §5.1 Tiempo transcurrido ────────────────────────────────────────────────

/** Segundos jugados en ESTA mesa (sin lo arrastrado de otra). */
export function segundosEnMesa(s: Pick<Sesion, "start" | "pausedAt" | "pausedTotal">, ahora: number): number {
  const hasta = s.pausedAt ?? ahora;
  return Math.max(0, Math.floor((hasta - s.start) / 1000) - s.pausedTotal);
}

/** Segundos jugados en total: lo de esta mesa más lo traído de otra. */
export function segundosJugados(s: Sesion, ahora: number): number {
  return segundosEnMesa(s, ahora) + (s.prev?.secs ?? 0);
}

/**
 * Hasta cuántos segundos jugados se puede anular una mesa. Anular es "se abrió
 * por error": no se cobra nada y se devuelve lo cobrado. Pasados 5 minutos ya
 * es una mesa jugada, y anularla borraba ese tiempo sin dejar venta (QA del
 * 12-oct: el botón seguía a los 50 min). El backend rechaza lo mismo con
 * ANULAR_VENCIDO (`ANULAR_HASTA_SEG` en billar.service.ts): si una cambia,
 * cambian las dos.
 */
export const ANULAR_HASTA_SEG = 5 * 60;

/**
 * Si la mesa todavía se puede anular. Cuenta lo traído de otra mesa, como el
 * reloj. Sin nada que cobrar se puede siempre: con mínimo 0 y una tolerancia
 * de más de 5 min, la mesa no se podía finalizar ni anular.
 *
 * Los 5 minutos corren también desde que se abrió (`desdeQueSeAbrio`), como en
 * el backend: pausada a los 2 minutos, o con el inicio corrido hacia adelante,
 * una mesa jugada horas seguía ofreciendo "Anular" (revisión del 16-oct).
 */
export function sePuedeAnular(c: Pick<Cuenta, "secs" | "total"> | null, desdeQueSeAbrio = 0): boolean {
  return c != null && (c.total <= 0.005 || (c.secs < ANULAR_HASTA_SEG && desdeQueSeAbrio < ANULAR_HASTA_SEG));
}

/** Segundos desde que se abrió la mesa (sin `abierta`, un backend viejo: desde el inicio). */
export function segundosDesdeQueSeAbrio(s: Pick<Sesion, "abierta" | "start">, ahora: number): number {
  return Math.max(0, Math.floor((ahora - (s.abierta ?? s.start)) / 1000));
}

// La pausa a la vista vive acá y no en vista.ts: la TV pública la usa, y
// vista.ts arrastra el store y la API con sesión (separacion.test.ts; pasó
// el 17-oct con `1384ac3`).

/**
 * Desde cuántos segundos una pausa se marca en ámbar en la tarjeta y en la TV.
 * Una pausa olvidada es tiempo que no se cobra; una pausa larga "para un
 * conocido", también. A la vista protege a la cajera honesta que se olvidó de
 * reanudar y deja ver la otra (revisión del 17-oct).
 */
export const PAUSA_LARGA_SEG = 10 * 60;

/** Los segundos que lleva en pausa una mesa, o null si no está pausada. */
export function segundosEnPausa(mesa: Mesa, ahora: number): number | null {
  const s = mesa.estado === "abierta" ? mesa.sesion : undefined;
  if (!s?.pausedAt) return null;
  return Math.max(0, Math.floor((ahora - (s.pausaDesde ?? s.pausedAt)) / 1000));
}

// ── §5.2 Cobro por fracción (tiempo libre) ──────────────────────────────────

export interface Cobro {
  /** Minutos que se cobran. */
  min: number;
  bs: number;
  /** En qué segundo jugado sube al bloque siguiente. */
  nextSecs: number;
  /** Cuánto pasa a valer el tiempo al subir. */
  nextBs: number;
  /** Los minutos que se cobran al subir (para la promo del tramo siguiente). */
  nextMin: number;
}

export function cobroTiempo(secs: number, t: TipoMesa, useMin = true): Cobro {
  const f = t.fraccion * 60;
  const tol = t.tolerancia * 60;
  let b = Math.floor(secs / f);
  // Pasada la tolerancia, se cobra el bloque.
  if (secs - b * f > tol) b++;
  if (useMin && b * t.fraccion < t.minimo) b = Math.ceil(t.minimo / t.fraccion);
  const min = b * t.fraccion;
  return {
    min,
    bs: round2((t.tarifa * min) / 60),
    nextSecs: b * f + tol,
    // En el mismo orden que `bs` (tarifa por minutos), como el backend: con una
    // tarifa como 12,33 el anuncio "sube a Bs 34,94" cobraba después Bs 34,93.
    nextBs: round2((t.tarifa * ((b + 1) * t.fraccion)) / 60),
    nextMin: (b + 1) * t.fraccion,
  };
}

/**
 * Cuánto de lo pausado (`pausas`, tramos terminados en ms) queda antes de
 * `nuevo` y después de `inicio`, en segundos: lo que deja de descontarse si
 * el inicio se corre hasta `nuevo`. Igual que el backend, que lo saca de
 * `pausadoSeg` al corregir el inicio hacia adelante (prueba profunda,
 * 18-oct): abierta 20:00, pausada 20:10 a 20:40 y corrida a las 21:00, a las
 * 22:00 cobraba 30 min de 60.
 */
export function pausadoAntesDe(pausas: { desde: number; hasta: number }[], inicio: number, nuevo: number): number {
  let ms = 0;
  for (const p of pausas) {
    const a = Math.max(p.desde, inicio);
    const b = Math.min(p.hasta, nuevo);
    if (b > a) ms += b - a;
  }
  return Math.round(ms / 1000);
}

/**
 * El tramo de ESTA mesa cuando la cuenta vino de una de otra tarifa. El tiempo
 * se redondea una sola vez, sobre el total jugado y con la regla de esta mesa,
 * y esta mesa cobra los minutos que ese total le suma a lo ya cobrado allá
 * (`prev.min`). Lo de allá no se toca: queda a su tarifa, como dice el diálogo
 * de Cambiar mesa. Sin mínimo: ya lo pagó allá. Igual que el backend.
 *
 * Redondear cada tramo por su cuenta aplicaba la fracción y la tolerancia dos
 * veces (prueba profunda, 18-oct): 40 min de Pool (45) y 4 de Carambola (un
 * bloque de 15) cobraban 1:00 por 44 min, más que todo en la mesa más cara; y
 * 33 de Pool (30, dentro de la tolerancia) más 2:50 cobraban 0:30 por casi 36:
 * cambiando de mesa a cada rato, el bloque que se empezaba no se cobraba nunca.
 *
 * `nextSecs` se cuenta desde que empezó esta mesa, como en `cobroTiempo`.
 */
export function cobroTramo(
  secsMesa: number,
  prev: Pick<TiempoPrevio, "secs" | "min" | "hastaSecs">,
  t: TipoMesa,
): Cobro {
  const f = t.fraccion * 60;
  const tol = t.tolerancia * 60;
  // Si la regla de esta mesa es más estricta y a lo jugado allá ya le cobraría
  // más que la otra (`deMas`), esa diferencia se cobra al terminar una gracia,
  // como cualquier bloque: ni sube en el instante del cambio ni se regala. La
  // gracia dura la tolerancia de acá o hasta que la mesa anterior habría
  // cobrado el bloque siguiente (`prev.hastaSecs`), lo que llegue primero
  // (revisión del arreglo, 18-oct). Igual que el backend.
  const deMas = Math.max(0, cobroTiempo(prev.secs, t, false).min - prev.min);
  const finGracia = deMas > 0 ? Math.min(tol, prev.hastaSecs != null ? prev.hastaSecs - prev.secs : tol) : -1;
  const minEn = (x: number) =>
    Math.max(0, cobroTiempo(prev.secs + x, t, false).min - prev.min - (x <= finGracia ? deMas : 0));
  const min = minEn(secsMesa);
  // Cuándo sube: en el fin de la gracia o cuando el total pasa un bloque, el
  // primero de esos momentos que sume minutos.
  const momentos: number[] = secsMesa <= finGracia ? [finGracia] : [];
  const desde = Math.max(0, Math.floor((prev.secs + secsMesa - tol) / f));
  for (let k = desde; k <= desde + 2 + Math.ceil(prev.min / t.fraccion); k++) {
    const m = k * f + tol - prev.secs;
    if (m >= secsMesa) momentos.push(m);
  }
  momentos.sort((a, b) => a - b);
  let nextSecs = momentos[momentos.length - 1];
  let nextMin = minEn(nextSecs + 1);
  for (const m of momentos) {
    const despues = minEn(m + 1);
    if (despues > min) {
      nextSecs = m;
      nextMin = despues;
      break;
    }
  }
  return {
    min,
    bs: round2((t.tarifa * min) / 60),
    nextSecs,
    nextBs: round2((t.tarifa * nextMin) / 60),
    nextMin,
  };
}

// ── §5.3 Tiempo fijo: el precio de N minutos ────────────────────────────────

/**
 * El paso del tiempo fijo y de sus paquetes: media hora (27-oct). Antes eran
 * horas enteras y Miguel, el administrador del billar, necesitaba vender 30 min.
 */
export const PASO_FIJO_MIN = 30;
/** Lo más largo que se vende de una vez: 24 h. */
export const MAX_FIJO_MIN = 24 * 60;

/** Un tiempo fijo que se puede vender: de media en media hora, de 30 min a 24 h. */
export function esTiempoFijoValido(min: number): boolean {
  return Number.isInteger(min / PASO_FIJO_MIN) && min >= PASO_FIJO_MIN && min <= MAX_FIJO_MIN;
}

/** "30 min", "1 h", "1 h 30 min": un tiempo fijo o un paquete. */
export function fmtTiempoFijo(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const resto = m % 60;
  return resto ? `${h} h ${resto} min` : `${h} h`;
}

export interface PrecioTiempo {
  precio: number;
  /** Las partes de la combinación, de mayor a menor: ["3 h", "30 min"]. */
  partes: string[];
}

/**
 * Los minutos sueltos (los que no cubre un paquete) como se dicen: "1 h
 * suelta", "2 h sueltas", "30 min sueltos", "1 h 30 min sueltos".
 */
function textoSuelto(min: number): string {
  if (min % 60 === 0) return min === 60 ? "1 h suelta" : `${min / 60} h sueltas`;
  return `${fmtTiempoFijo(min)} sueltos`;
}

/**
 * La combinación más barata de paquetes (se pueden repetir) completada con
 * tiempo suelto a la tarifa por hora. En empate gana el paquete.
 * Programación dinámica de media en media hora: para 24 h con doce paquetes
 * son 576 comparaciones. Con paquetes de horas enteras da lo mismo que cuando
 * se armaba de hora en hora.
 */
export function precioDelTiempo(t: TipoMesa, min: number): PrecioTiempo {
  const n = Math.max(0, Math.floor(min / PASO_FIJO_MIN));
  const mediaHora = (t.tarifa * PASO_FIJO_MIN) / 60;
  const best: number[] = [0];
  // 0 = media hora suelta; otro número = los minutos de un paquete.
  const como: number[][] = [[]];
  for (let i = 1; i <= n; i++) {
    best[i] = best[i - 1] + mediaHora;
    como[i] = [...como[i - 1], 0];
    for (const p of t.paquetes) {
      const pasos = p.min / PASO_FIJO_MIN;
      // Un paquete fuera de paso no se puede combinar (no debería haber).
      if (!Number.isInteger(pasos) || pasos < 1 || pasos > i) continue;
      // Con tolerancia: media hora de una tarifa con centavos (Bs 20,10/h)
      // suma con resto de punto flotante, y el empate tiene que ir al paquete.
      if (best[i - pasos] + p.precio <= best[i] + 1e-9) {
        best[i] = best[i - pasos] + p.precio;
        como[i] = [...como[i - pasos], p.min];
      }
    }
  }
  const resto = min - n * PASO_FIJO_MIN;
  const precio = round2(best[n] + (resto / 60) * t.tarifa);
  const paquetes = como[n].filter((x) => x > 0).sort((a, b) => b - a);
  const sueltos = como[n].filter((x) => x === 0).length * PASO_FIJO_MIN;
  const partes = paquetes.map(fmtTiempoFijo);
  if (sueltos) partes.push(textoSuelto(sueltos));
  return { precio, partes };
}

// ── §5.5 Promociones por tiempo ─────────────────────────────────────────────

/** De las activas que alcanzan las horas, la de MAYOR descuento. */
export function promoPara(t: TipoMesa, horas: number, fijo = false): Promo | null {
  let mejor: Promo | null = null;
  for (const p of t.promos) {
    if (!p.activa || horas < p.desde || (fijo && !p.fijo)) continue;
    if (!mejor || p.pct > mejor.pct) mejor = p;
  }
  return mejor;
}

const MESA_ANTERIOR = "mesa anterior";

/**
 * La promo del tiempo libre, con lo traído de una mesa de otra tarifa. Copia
 * EXACTA de `promoDeLaCuenta` del backend (calculo.ts): si una cambia,
 * cambian las dos.
 *
 * Lo jugado allá conserva la promo que ya había ganado (`previa`, congelada
 * al cambiar), salvo que la de esta mesa le dé más; lo jugado acá lleva la de
 * acá, por el total de horas. Antes se miraba sólo la promo de la mesa nueva
 * sobre todo: 3 h de Pool con 10 % pasadas a una Carambola sin promociones
 * perdían el descuento que ya tenían ganado (revisión del 16-oct). Sin
 * `previa`, o si la de acá cubre lo de allá, da lo mismo que antes.
 */
export function promoDeLaCuenta(
  p: Promo | null,
  previoBs: number,
  bsMesa: number,
  bruto: number,
  previa: PromoPrevia | null | undefined,
): Cuenta["promo"] {
  const ganada = previa && previa.descuento > 0.005 ? previa : null;
  if (!ganada || (p && round2((previoBs * p.pct) / 100) >= ganada.descuento)) {
    return p ? { nombre: p.nombre, pct: p.pct, descuento: round2((bruto * p.pct) / 100) } : null;
  }
  const deAca = p ? round2((bsMesa * p.pct) / 100) : 0;
  return {
    // "+ mesa anterior": el % es el de acá y el descuento suma lo de allá.
    // El nombre no se encadena si la cuenta pasa por una tercera mesa.
    nombre: p
      ? `${p.nombre} + ${MESA_ANTERIOR}`
      : ganada.nombre.includes(MESA_ANTERIOR)
        ? ganada.nombre
        : `${ganada.nombre} (${MESA_ANTERIOR})`,
    pct: p ? p.pct : ganada.pct,
    descuento: round2(ganada.descuento + deAca),
  };
}

/** El precio de N minutos de tiempo fijo, con la promo si la tiene "también en tiempo fijo". */
export function precioTiempoFijo(t: TipoMesa, min: number) {
  const base = precioDelTiempo(t, min);
  // Las promos se cuentan en horas ("desde 3 h"): 2 h 30 min no llegan a 3.
  const promo = promoPara(t, min / 60, true);
  const descuento = promo ? round2((base.precio * promo.pct) / 100) : 0;
  // De a 50 centavos, como el tiempo libre (`redondearCobro`).
  const r = redondearConDescuento(base.precio, descuento);
  return {
    ...base,
    bruto: r.lista,
    precio: r.neto,
    promo,
    descuento: r.descuento,
    /** El precio sin redondear (el backend lo acepta de una app de antes). */
    exacto: round2(base.precio - descuento),
  };
}

// ── §5.4 + §5.6 La cuenta de la mesa ────────────────────────────────────────

export interface Cuenta {
  /** Jugados, contando lo traído de otra mesa. */
  secs: number;
  /** Tiempo fijo: segundos que quedan (negativo = excedente). null en libre. */
  restante: number | null;
  /** Minutos cobrados hasta ahora (en fijo: contratados + excedente). */
  cobradoMin: number;
  /** El tiempo, ya con la promo y de a 50 centavos (`redondearCobro`). */
  tiempoBs: number;
  /**
   * Tiempo libre: la promo que aplica ahora. Su `descuento` es la diferencia
   * entre la lista y el neto ya redondeados (`redondearConDescuento`).
   */
  promo: { nombre: string; pct: number; descuento: number } | null;
  /**
   * El tiempo y el descuento de la promo SIN el redondeo de 50 centavos
   * (21-dic), y cuándo cobra el bloque siguiente aunque no cambie lo
   * redondeado. Lo usa el backend al cambiar de mesa (lo jugado va exacto y
   * se redondea una sola vez, al cobrar); acá está para que las dos cuentas
   * sigan siendo la misma.
   */
  exacto: { tiempoBs: number; descuento: number; nextSecs: number };
  /** Segundos jugados en que sube el precio (null si no sube: fijo en curso). */
  nextSecs: number | null;
  /** El tiempo después de subir, con la promo del bloque siguiente. */
  nextBs: number | null;
  excedenteMin: number;
  excedenteBs: number;
  consumosBs: number;
  total: number;
  pagado: number;
  saldo: number;
}

export function consumosDe(s: Pick<Sesion, "consumos">): number {
  return round2(s.consumos.filter((c) => !c.anulado).reduce((t, c) => t + c.precio * c.cant, 0));
}

/**
 * Si la mesa tiene algo cargado sin anular, aunque valga Bs 0: es la misma
 * regla con que el backend rechaza anularla (ANULAR_CON_CONSUMOS). Si ya
 * consumieron, no se abrió por error: se cobra (el dueño, 18-oct).
 */
export function tieneConsumos(s: Pick<Sesion, "consumos">): boolean {
  return s.consumos.some((c) => !c.anulado);
}

export function pagadoDe(pagos: Pago[]): number {
  return round2(pagos.reduce((t, p) => t + p.monto, 0));
}

// ── Lo pagado de más ────────────────────────────────────────────────────────

/** El mismo criterio que `esEfectivo` del backend: el nombre lo dice. */
const esDeEfectivo = (metodo: string) => metodo.toLowerCase().includes("efectivo");

/**
 * Qué parte de cada pago previo cubre la cuenta y cuánto sobra: lo que no es
 * efectivo cubre primero, así lo que sobra es efectivo y sale del cajón. Es la
 * misma regla con que el backend arma los pagos de la venta (`imputarPagos` de
 * su calculo.ts): si una cambia, cambian las dos.
 *
 * En el orden en que se cobraron, el sobrante caía en el último pago fuera
 * cual fuera: con Bs 40 en efectivo y Bs 30 por QR y la cuenta en Bs 10, la
 * pantalla pedía devolver Bs 60 sin decir en qué, el cajero los sacaba del
 * cajón y al cerrar faltaban Bs 30 (prueba del 16-oct).
 */
export function imputarPagos<P extends Pick<Pago, "metodo" | "monto">>(
  pagos: P[],
  total: number,
): { pago: P; cubre: number; sobra: number }[] {
  const orden = [...pagos.filter((p) => !esDeEfectivo(p.metodo)), ...pagos.filter((p) => esDeEfectivo(p.metodo))];
  let resta = round2(Math.max(0, total));
  return orden.map((pago) => {
    const cubre = round2(Math.min(pago.monto, resta));
    resta = round2(resta - cubre);
    return { pago, cubre, sobra: round2(pago.monto - cubre) };
  });
}

/** Cuánto devolver y en qué. Con `total` 0 (mesa anulada) se devuelve todo. */
export function devolucionDe(pagos: Pick<Pago, "metodo" | "monto">[], total: number): Devolucion {
  let efectivo = 0;
  const otros = new Map<string, number>();
  for (const { pago, sobra } of imputarPagos(pagos, total)) {
    if (sobra <= 0.005) continue;
    if (esDeEfectivo(pago.metodo)) efectivo = round2(efectivo + sobra);
    else otros.set(pago.metodo, round2((otros.get(pago.metodo) ?? 0) + sobra));
  }
  return { efectivo, otros: [...otros].map(([metodo, monto]) => ({ metodo, monto })) };
}

/** "Bs 40,00 en efectivo y Bs 20,00 por QR". Vacío si no hay nada que devolver. */
export function textoDevolucion(d: Devolucion): string {
  const partes = [
    ...(d.efectivo > 0.005 ? [`${fmtMoney(d.efectivo)} en efectivo`] : []),
    ...d.otros.filter((o) => o.monto > 0.005).map((o) => `${fmtMoney(o.monto)} por ${o.metodo}`),
  ];
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}` : (partes[0] ?? "");
}

export function cuentaDe(s: Sesion, t: TipoMesa, ahora: number): Cuenta {
  const secsMesa = segundosEnMesa(s, ahora);
  const secs = secsMesa + (s.prev?.secs ?? 0);
  const previoBs = s.prev?.bs ?? 0;
  const previoMin = s.prev?.min ?? 0;
  const consumosBs = consumosDe(s);
  const pagado = pagadoDe(s.pagos);

  let tiempoBs: number;
  let cobradoMin: number;
  let restante: number | null = null;
  let promo: Cuenta["promo"] = null;
  let nextSecs: number | null;
  let nextBs: number | null;
  let excedenteMin = 0;
  let excedenteBs = 0;
  let exacto: Cuenta["exacto"];

  if (s.prepago) {
    const lim = s.prepago.min * 60;
    const precio = s.prepago.precio;
    restante = lim - secs;
    // Lo contratado queda como se vendió; lo que se pasan se suma y el total
    // va de a 50 centavos (`redondearCobro`).
    const conExcedente = (bs: number) => (bs > 0.005 ? redondearCobro(precio + bs) : precio);
    const exc = cobroTiempo(Math.max(0, secs - lim), t, false);
    excedenteMin = exc.min;
    tiempoBs = conExcedente(exc.bs);
    excedenteBs = round2(tiempoBs - precio);
    exacto = { tiempoBs: round2(precio + exc.bs), descuento: 0, nextSecs: lim + exc.nextSecs };
    cobradoMin = s.prepago.min + exc.min;
    // Mientras corre lo contratado el precio no sube; cumplido, sube por
    // fracción como el tiempo libre. El anuncio es el primer bloque que cambia
    // lo que se cobra: por minuto, un minuto más puede quedar en el mismo
    // redondeo.
    let e = exc;
    let sig = conExcedente(e.nextBs);
    for (let i = 0; t.tarifa > 0 && Math.abs(sig - tiempoBs) < 0.005 && i < MAX_BLOQUES_ANUNCIO; i++) {
      e = cobroTiempo(e.nextSecs + 1, t, false);
      sig = conExcedente(e.nextBs);
    }
    nextSecs = lim + e.nextSecs;
    nextBs = sig;
  } else {
    const previa = s.prev;
    // Lo traído de otra mesa ya pagó el mínimo allá, y el tiempo se redondea
    // sobre el total (`cobroTramo`), no tramo por tramo.
    const aLos = (sm: number) => {
      const c = previa ? cobroTramo(sm, previa, t) : cobroTiempo(sm, t, true);
      const min = previoMin + c.min;
      const bruto = round2(previoBs + c.bs);
      const pr = promoDeLaCuenta(promoPara(t, min / 60), previoBs, c.bs, bruto, previa?.promo);
      const brutoSig = round2(previoBs + c.nextBs);
      // Con los minutos del bloque siguiente de verdad (con lo traído de una mesa
      // de otra fracción no siempre son `cobradoMin + fraccion`), como el backend.
      const pSig = promoPara(t, (previoMin + c.nextMin) / 60);
      const promoSig = promoDeLaCuenta(pSig, previoBs, c.nextBs, brutoSig, previa?.promo);
      return { c, min, bruto, promo: pr, sig: redondearCobro(brutoSig - (promoSig?.descuento ?? 0)) };
    };
    const a = aLos(secsMesa);
    cobradoMin = a.min;
    const descuento = a.promo?.descuento ?? 0;
    const r = redondearConDescuento(a.bruto, descuento);
    tiempoBs = r.neto;
    promo = a.promo ? { ...a.promo, descuento: r.descuento } : null;
    exacto = {
      tiempoBs: round2(a.bruto - descuento),
      descuento,
      nextSecs: (previa?.secs ?? 0) + a.c.nextSecs,
    };
    // El "sube a…": el primer bloque que cambia lo que se cobra ya
    // redondeado. Por minuto a Bs 20 la hora, 1:32 y 1:33 se cobran igual
    // (Bs 31,00): anunciar el minuto siguiente diría "sube a Bs 31,00".
    let p = a;
    for (let i = 0; t.tarifa > 0 && Math.abs(p.sig - tiempoBs) < 0.005 && i < MAX_BLOQUES_ANUNCIO; i++) {
      p = aLos(p.c.nextSecs + 1);
    }
    nextSecs = (previa?.secs ?? 0) + p.c.nextSecs;
    nextBs = p.sig;
  }

  const total = round2(tiempoBs + consumosBs);
  return {
    secs,
    restante,
    cobradoMin,
    tiempoBs,
    promo,
    exacto,
    nextSecs,
    nextBs,
    excedenteMin,
    excedenteBs,
    consumosBs,
    total,
    pagado,
    saldo: Math.max(0, round2(total - pagado)),
  };
}

// ── §5.7 Estado visual ──────────────────────────────────────────────────────

export function estadoVisual(mesa: Mesa, ahora: number, avisos: number[]): EstadoVisual {
  if (mesa.estado !== "abierta") return mesa.estado;
  const s = mesa.sesion;
  if (!s) return "libre";
  if (s.pausedAt) return "pausada";
  if (s.prepago) {
    const r = s.prepago.min * 60 - segundosJugados(s, ahora);
    if (r <= 0) return "cumplido";
    if (r <= Math.max(0, ...avisos) * 60) return "vence";
  }
  return "juego";
}

// ── §5.8 Etiqueta de pago del tiempo fijo ───────────────────────────────────

export function etiquetaPagoFijo(s: Sesion): string {
  if (!s.prepago) return "";
  const pagado = pagadoDe(s.pagos);
  if (pagado >= s.prepago.precio) return "pagado";
  if (pagado > 0) return "parte por cobrar";
  return "cobrar al final";
}

// ── §5.9 Formatos ───────────────────────────────────────────────────────────

const dos = (n: number) => String(n).padStart(2, "0");

/** El cronómetro: `1:35:12`. Negativo no: el excedente se muestra aparte. */
export function fmtCrono(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  return `${Math.floor(s / 3600)}:${dos(Math.floor((s % 3600) / 60))}:${dos(s % 60)}`;
}

/** Lo cobrado: `1:30`. */
export function fmtCobrado(min: number): string {
  const m = Math.max(0, Math.round(min));
  return `${Math.floor(m / 60)}:${dos(m % 60)}`;
}

/** La cuenta regresiva corta de un aviso: `05:00`. */
export function fmtMinSeg(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  return `${dos(Math.floor(s / 60))}:${dos(s % 60)}`;
}

/** "27 min", "1 h 2 min": cuánto hace que la mesa está libre. */
export function fmtHace(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto ? `${h} h ${resto} min` : `${h} h`;
}

/** La hora del billar (milisegundos) como la dice la app: "09:40 p. m.". */
export function horaDe(ms: number): string {
  return fmtHora(new Date(ms));
}

export function fechaDe(ms: number): string {
  return fmtFecha(new Date(ms));
}

/** "Bs 20/h" sin decimales cuando no hacen falta, como en las tarjetas. */
export function fmtTarifaCorta(bs: number): string {
  return `Bs ${Number.isInteger(bs) ? bs : bs.toLocaleString("es-BO", { minimumFractionDigits: 2 })}/h`;
}

// ── Simulador (Mesas de billar → Tarifas y paquetes) ────────────────────────

/**
 * Lo que se cobra por `secs` jugados en tiempo libre, con la promo si toca.
 * Arma una sesión vacía y la pasa por `cuentaDe`: así el simulador del
 * administrador no puede dar un número distinto al de la mesa.
 */
export function simularLibre(t: TipoMesa, secs: number) {
  const vacia: Sesion = {
    id: "",
    start: 0,
    pausedAt: null,
    pausedTotal: 0,
    prepago: null,
    prev: null,
    consumos: [],
    pagos: [],
  };
  const c = cuentaDe(vacia, t, Math.max(0, secs) * 1000);
  return {
    min: c.cobradoMin,
    /** Antes de la promo. */
    bruto: round2(c.tiempoBs + (c.promo?.descuento ?? 0)),
    promo: c.promo,
    total: c.tiempoBs,
    /** Lo mismo sin el redondeo de 50 centavos: para que la ayuda lo explique. */
    exacto: c.exacto.tiempoBs,
  };
}

/** "1:32" (horas:minutos) o "92" (minutos) → segundos. null si no se entiende. */
export function parsearDuracion(texto: string): number | null {
  const t = texto.trim();
  const hm = /^(\d{1,2}):([0-5]?\d)$/.exec(t);
  if (hm) return (Number(hm[1]) * 60 + Number(hm[2])) * 60;
  const min = /^\d{1,4}$/.exec(t);
  return min ? Number(t) * 60 : null;
}
