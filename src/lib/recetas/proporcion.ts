import { normalizar } from "../texto";
import { aBase, type UnidadMedidaRenglon } from "./medida";
import { estaConfigurado, limpio, type RindeInsumo } from "./calculo";
import { pluralPorcion } from "./unidades";

/**
 * ¿Entra más de lo que sale? (2-dic) La receta de un preparado dice para
 * cuánto es («con esta receta salen 1») y lo que lleva («Pollo 8 unidades»).
 * Si el preparado y un insumo de su receta se sirven en la MISMA porción (los
 * dos en presas), se pueden comparar: de un pollo que rinde 8 presas, 8
 * pollos son 64 presas, y de 1 pollo a la brasa salen 8. Entrar más presas de
 * las que salen casi siempre es un número puesto en la unidad equivocada (le
 * pasó a un dueño: puso 8 pensando en las presas y se descontaron 80 pollos).
 *
 * Es un aviso: nunca impide guardar. Sin React ni red.
 */

/** Lo que hace falta del preparado: cuánto sale de cada unidad suya. */
export type PorcionDelPreparado = RindeInsumo;

/** Lo que hace falta del insumo del renglón para medirlo y compararlo. */
export interface InsumoDelRenglon extends RindeInsumo {
  unidad?: string | null;
}

/** La porción sin mayúsculas, tildes ni plural: «Presas», «presa» y «PRESA» son la misma. */
function comparable(nombre: string): string {
  return normalizar(nombre.trim());
}

/** ¿Se llaman igual las dos porciones? Sin mirar mayúsculas, tildes ni plural (porción / porciones). */
export function mismaPorcion(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = a?.trim();
  const y = b?.trim();
  if (!x || !y) return false;
  const cx = comparable(x);
  const cy = comparable(y);
  return cx === cy || comparable(pluralPorcion(x)) === cy || cx === comparable(pluralPorcion(y));
}

/** Entra más de lo que sale: con cuánto, y el número que seguramente quería poner. */
export interface EntraDeMas {
  /** Las porciones del insumo que gasta la receta. */
  entran: number;
  /** Las porciones del preparado que salen con la receta. */
  salen: number;
  /**
   * Lo que habría que poner en el renglón (en la unidad en que está escrito)
   * para que entre lo mismo que sale. Null si no da un número prolijo.
   */
  sugerido: number | null;
  /** Lo mismo, por cada unidad del preparado (para «1 unidad de Pollo por cada unidad…»). Null igual. */
  porUnidad: number | null;
}

/** Un número que se puede escribir tal cual: más de 0 y con 2 decimales como mucho (1, 10, 0,5, 1,25). */
function prolijo(n: number): boolean {
  return n > 0 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
}

/**
 * Si de un renglón entran más porciones de las que salen del preparado. Null si
 * no se pueden comparar (alguno sin rinde, o las porciones se llaman distinto),
 * si lo escrito o lo que sale no valen, o si no entra de más.
 *
 *  - entran = lo del renglón, pasado a la unidad base del insumo, × sus
 *    porciones por unidad (un renglón en porciones son esas porciones);
 *  - salen = lo que sale con la receta × las porciones por unidad del preparado;
 *  - sugerido = las porciones que salen, llevadas a la unidad del renglón.
 */
export function entraDeMas(p: {
  preparado: PorcionDelPreparado;
  /** Lo que sale con la receta, en la unidad base del preparado. */
  rinde: number | null;
  insumo: InsumoDelRenglon;
  /** Lo escrito en el renglón, en `unidad`. */
  numero: number | null;
  unidad: UnidadMedidaRenglon;
}): EntraDeMas | null {
  const { preparado, rinde, insumo, numero, unidad } = p;
  if (rinde == null || !(rinde > 0) || numero == null || !(numero > 0)) return null;
  if (!estaConfigurado(preparado) || !estaConfigurado(insumo)) return null;
  if (!mismaPorcion(preparado.porcionNombre, insumo.porcionNombre)) return null;

  const base = aBase(numero, unidad, insumo);
  if (base == null) return null;
  const porPorcionInsumo = insumo.rindeCantidad! / insumo.rindePorciones!;
  const entran = limpio(unidad === "PORCION" ? numero : base / porPorcionInsumo);
  const salen = limpio((rinde * preparado.rindePorciones!) / preparado.rindeCantidad!);
  if (!(entran > salen + 1e-9)) return null;

  // Lo que sale, en la unidad del renglón: en porciones, tal cual; si no, en la base (o en gramos / ml).
  const sugeridoBase = salen * porPorcionInsumo;
  const sugerido = limpio(unidad === "PORCION" ? salen : unidad === "CHICA" ? sugeridoBase * 1000 : sugeridoBase);
  const porUnidad = limpio(sugerido / rinde);
  const sirve = prolijo(sugerido) && prolijo(porUnidad);
  return { entran, salen, sugerido: sirve ? sugerido : null, porUnidad: sirve ? porUnidad : null };
}
