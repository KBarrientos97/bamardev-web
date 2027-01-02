import type { ArticuloMovimiento, TipoMovimiento } from "../../types";
import { mesDeDia, primerDiaDelMes } from "../cierreMes";
import { baseDeRenglon, round2, round3 } from "./calculo";
import type { LineaPreparado, ListaPreparados, Preparado } from "./tiposProduccion";

/**
 * Las cuentas de una producción (CONTRATO-produccion-mermas §3.4, 29-nov): lo
 * que va a gastar de cada insumo y lo que cuesta, para el «Vas a usar» del
 * modal «¿Qué preparás hoy?». Son las MISMAS del backend
 * (`src/produccion/produccion.ts`): lo que se ve antes de guardar es lo que
 * después se descuenta. Sin React ni red.
 *
 * Por cada preparado y cada renglón de su receta, lo que usa es
 * `round3(base del renglón × cantidad ÷ rinde)`: con la receta «para 30
 * silpanchos, 3 kg de carne», preparar 30 gasta 3 kg y preparar 10, 1 kg. Lo de
 * cada insumo es la suma de esas filas ya redondeadas. Nunca se frena por
 * falta de stock: el insumo puede quedar en negativo.
 */

/** Lo que se va a preparar de un preparado. */
export interface APreparar {
  preparado: Pick<Preparado, "id" | "rinde" | "lineas">;
  /** En la unidad base del preparado. */
  cantidad: number;
}

/** Una fila de lo que se descuenta: un renglón de una receta, para una línea. */
export interface Consumo {
  insumoId: number;
  /** En la unidad base del insumo, a 3 decimales. */
  cantidad: number;
  /** Lo que cuesta la unidad base del insumo; null sin `costos.ver` o sin compras. */
  costoBase: number | null;
}

/**
 * Lo que gasta cada línea de cada insumo de su receta. Un preparado sin lo que
 * sale (sin receta), un renglón por porciones cuyo insumo perdió el rinde y uno
 * que redondea a 0 no dejan fila, como en el backend.
 */
export function consumosDePreparacion(lineas: readonly APreparar[]): Consumo[] {
  const consumos: Consumo[] = [];
  for (const { preparado, cantidad } of lineas) {
    const rinde = preparado.rinde;
    if (rinde == null || !(rinde > 0) || !(cantidad > 0)) continue;
    for (const r of preparado.lineas) {
      const base = baseDeRenglon(r, r);
      if (base == null) continue;
      // Multiplicar antes de dividir, como el backend.
      const usa = round3((base * cantidad) / rinde);
      if (!(usa > 0)) continue;
      consumos.push({ insumoId: r.insumoId, cantidad: usa, costoBase: r.costoBase });
    }
  }
  return consumos;
}

/** Lo usado de cada insumo en toda la producción, en el orden en que aparece. */
export function usadosPorInsumo(consumos: readonly Consumo[]): { insumoId: number; cantidad: number }[] {
  const usados = new Map<number, number>();
  for (const c of consumos) usados.set(c.insumoId, round3((usados.get(c.insumoId) ?? 0) + c.cantidad));
  return [...usados].map(([insumoId, cantidad]) => ({ insumoId, cantidad }));
}

/**
 * Lo que cuesta preparar: `round2(Σ cantidad × costo del insumo)`, y los
 * insumos que todavía no tienen costo (no entran en la cuenta).
 */
export function costoDePreparacion(consumos: readonly Consumo[]): { costo: number; sinCosto: number[] } {
  const sinCosto = [...new Set(consumos.filter((c) => !((c.costoBase ?? 0) > 0)).map((c) => c.insumoId))];
  const costo = round2(consumos.reduce((s, c) => s + ((c.costoBase ?? 0) > 0 ? c.cantidad * c.costoBase! : 0), 0));
  return { costo, sinCosto };
}

/** Una fila de «Vas a usar»: el insumo, cuánto usa, cuánto hay y cuánto queda. */
export interface FilaVasAUsar {
  insumoId: number;
  nombre: string;
  /** La unidad base del insumo. */
  unidad: string | null;
  usa: number;
  /** Lo que hay en el stock; null si no se sabe. */
  hay: number | null;
  /** Lo que queda después de preparar (negativo si falta); null si no se sabe lo que hay. */
  quedan: number | null;
  /**
   * «Lo cuento» (true) o «lo estimo» (false). Sólo lo estimado (condimentos,
   * harina, aceite) deja guardar sin preguntar. Sin dato, se cuenta.
   */
  seCuenta: boolean;
}

/**
 * «Vas a usar»: una fila por insumo, en el orden de las recetas, con lo que
 * hay (de `insumos` de la lista, o del stock de un preparado que va dentro de
 * otro) y lo que queda.
 */
export function vasAUsar(lineas: readonly APreparar[], lista: Pick<ListaPreparados, "preparados" | "insumos">): FilaVasAUsar[] {
  const consumos = consumosDePreparacion(lineas);
  const datos = new Map<number, Pick<LineaPreparado, "nombre" | "unidad">>();
  for (const { preparado } of lineas) for (const r of preparado.lineas) if (!datos.has(r.insumoId)) datos.set(r.insumoId, r);
  const stock = new Map<number, number>();
  for (const p of lista.preparados) stock.set(p.id, p.stock);
  for (const i of lista.insumos) stock.set(i.id, i.stock);
  // Un preparado que va dentro de otro trae su propio «lo cuento / lo estimo»; sin dato, se cuenta.
  const cuenta = new Map<number, boolean>();
  for (const p of lista.preparados) cuenta.set(p.id, p.seCuenta !== false);
  for (const i of lista.insumos) cuenta.set(i.id, i.seCuenta !== false);
  return usadosPorInsumo(consumos).map(({ insumoId, cantidad }) => {
    const hay = stock.get(insumoId) ?? null;
    return {
      insumoId,
      nombre: datos.get(insumoId)?.nombre ?? `Insumo ${insumoId}`,
      unidad: datos.get(insumoId)?.unidad ?? null,
      usa: cantidad,
      hay,
      quedan: hay == null ? null : round3(hay - cantidad),
      seCuenta: cuenta.get(insumoId) ?? true,
    };
  });
}

/** Un preparado que se puede preparar: tiene su receta (lo que sale y al menos un renglón). */
export function tieneReceta(p: Pick<Preparado, "rinde" | "lineas">): boolean {
  return p.rinde != null && p.rinde > 0 && p.lineas.length > 0;
}

// ── Lo que se preparó: el período ───────────────────────────────────────────

/** Los chips de «Lo que se preparó» (y los de «Mermas»). */
export type PeriodoProduccion = "HOY" | "SEMANA" | "MES";

/** Lo que dice cada chip, en su orden. Por defecto se mira «7 días». */
export const PERIODOS: readonly (readonly [PeriodoProduccion, string])[] = [
  ["HOY", "Hoy"],
  ["SEMANA", "7 días"],
  ["MES", "Este mes"],
];

/** Un día `AAAA-MM-DD` más (o menos) `n` días, sin pasar por la zona del equipo. */
function sumarDias(dia: string, n: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * Los días que pide cada chip (los dos incluidos, como los lee el backend):
 * hoy; hoy y los 6 días anteriores; desde que empezó el mes del negocio
 * (`cierre`, ver `lib/cierreMes`) hasta hoy.
 */
export function rangoDelPeriodo(periodo: PeriodoProduccion, hoy: string, cierre = 0): { desde: string; hasta: string } {
  if (periodo === "HOY") return { desde: hoy, hasta: hoy };
  if (periodo === "SEMANA") return { desde: sumarDias(hoy, -6), hasta: hoy };
  return { desde: primerDiaDelMes(mesDeDia(hoy, cierre), cierre), hasta: hoy };
}

// ── Movimientos ─────────────────────────────────────────────────────────────

/**
 * Lo que ofrece el buscador de artículos de un movimiento: en una ENTRADA, sin
 * los preparados (no se compran: se preparan en Producción); en una salida, un
 * ajuste o una transferencia, todo; en una SALIDA, sin los «Sólo registro la compra». `sePrepara` sólo viene con «Preparaciones
 * y producción» prendido: apagado, la lista es la de siempre (la MISMA, no una
 * copia: el buscador la memoriza).
 */
export function articulosDelMovimiento<T extends Pick<ArticuloMovimiento, "sePrepara" | "gastoAlComprar">>(
  articulos: T[],
  tipo: TipoMovimiento | string | undefined,
): T[] {
  // Lo que es «Sólo registro la compra» (17-dic) se compra pero no se saca: ya se contó como gasto.
  if (tipo === "SALIDA" && articulos.some((a) => a.gastoAlComprar === true)) {
    return articulos.filter((a) => a.gastoAlComprar !== true);
  }
  if (tipo !== "ENTRADA" || !articulos.some((a) => a.sePrepara === true)) return articulos;
  return articulos.filter((a) => a.sePrepara !== true);
}
