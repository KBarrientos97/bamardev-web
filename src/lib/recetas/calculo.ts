import type { GrupoReceta } from "./tipos";

/**
 * Las cuentas de la receta del plato (CONTRATO-recetas-plato §1.2 y §2.3): las
 * MISMAS que hace el backend. El editor las usa para mostrar el costo en vivo
 * mientras se arma la receta; al guardar, el backend escribe el suyo en la
 * ficha y tiene que dar el mismo centavo que se vio. Sin React ni red.
 *
 * Las reglas:
 *  · un insumo está **configurado** con «con cuánto» > 0, «sirvo cuántas» > 0
 *    y el nombre de lo que sirve;
 *  · `costoPorcion = costo × rindeCantidad ÷ rindePorciones`, sin redondear
 *    (null sin costo o sin rinde);
 *  · el costo de un renglón es `round2(costoPorcion × porciones)` y el del plato
 *    es la suma de los renglones YA redondeados: así cuadra con lo que se ve;
 *  · un insumo sin costo no entra en la cuenta (cuenta 0 y se avisa aparte).
 *
 * Desde el 29-nov (CONTRATO-produccion-mermas §2.1) un renglón puede ir por
 * CANTIDAD en lugar de porciones: `cantidad` en la unidad base del insumo
 * (0,15 kg), sin necesitar su rinde. Su costo es `round2(costoBase × cantidad)`,
 * con `costoBase` el costo de la ficha por unidad base; el «puro» doble duplica
 * la cantidad, y alcanza para `floor(limpio(stock ÷ cantidad))` platos. Un
 * renglón por porciones da exactamente lo mismo que antes.
 */

/**
 * Redondea a centavos, medio hacia arriba, sobre el decimal que se lee: 1,005
 * da 1,01 y 1,255 da 1,26. Con `Math.round(n * 100) / 100` daban 1,00 y 1,25,
 * porque en punto flotante esos números son 1,00499999… y 1,25499999…. Por eso
 * se pasa primero por el texto con 10 decimales, que se lleva ese ruido, y se
 * corre la coma con el exponente en vez de multiplicar.
 *
 * Es la MISMA cuenta que `round2` del backend (`src/recetas-plato/receta.ts`:
 * 10 decimales, sobre el valor absoluto y con el signo al final): si una de las
 * dos cambia, el costo que se ve al armar la receta deja de ser el que queda en
 * la ficha. Lo único distinto: lo que no es un número, acá es 0 (es pantalla).
 */
export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const r = Number(`${Math.round(Number(`${Math.abs(n).toFixed(10)}e2`))}e-2`);
  return n < 0 && r !== 0 ? -r : r;
}

/**
 * A seis decimales, medio hacia arriba: un costo UNITARIO (por kilo, litro o
 * unidad) que sale de una cuenta, como lo guarda el servidor
 * (CONTRATO-costo-6-decimales §2, 3-dic). 290 ÷ 46 = 6,3043478… → 6,304348.
 * Hasta el 3-dic ese costo iba a centavos (6,30) y el quintal pagado Bs 290
 * volvía como 6,30 × 46 = 289,80; con seis decimales vuelve como 290,00. Lo que
 * se MUESTRA sigue siendo plata a centavos (`fmtMoney`): nadie ve «6,304348».
 *
 * Hermana de `round2`, con el mismo cuidado del binario: el texto con doce
 * decimales (seis más que los que quedan) y la coma corrida con el exponente.
 * Así 4,0000005 (en binario 4,00000049999…) da 4,000001 y no 4, como daba
 * `Math.round(n * 1e6) / 1e6`. Es la MISMA cuenta que `round6` del backend
 * (`src/recetas-plato/receta.ts`); lo único distinto, como en `round2`: lo que
 * no es un número, acá es 0 (es pantalla).
 */
export function round6(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const r = Number(`${Math.round(Number(`${Math.abs(n).toFixed(12)}e6`))}e-6`);
  return n < 0 && r !== 0 ? -r : r;
}

/**
 * A tres decimales (lo que se guarda de una cantidad de stock), medio hacia
 * arriba, con el mismo cuidado del binario que `round2`: 0,1665 da 0,167 (con
 * `Math.round(n * 1000) / 1000` daba 0,166). Es `round3` del backend
 * (`src/recetas-plato/receta.ts`): lo que dice «Vas a usar» antes de preparar
 * tiene que ser lo que después descuenta la producción. Lo que no es un número,
 * acá es 0 (es pantalla).
 */
export function round3(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const r = Number(`${Math.round(Number(`${Math.abs(n).toFixed(9)}e3`))}e-3`);
  return n < 0 && r !== 0 ? -r : r;
}

/**
 * Sin el ruido del binario (0,7 ÷ 0,1 = 6,999999999999999): seis decimales
 * alcanzan para porciones y cantidades, que se guardan con tres. Es `limpio` del
 * backend (`src/recetas-plato/receta.ts`).
 */
export function limpio(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(6)) : n;
}

/** El renglón va por cantidad (en la unidad base del insumo) y no por porciones. */
export function vaPorCantidad(r: { porciones?: number | null; cantidad?: number | null }): boolean {
  return r.cantidad != null && r.porciones == null;
}

/** Lo que hace falta de un insumo para sus cuentas (los nombres son los del backend). */
export interface RindeInsumo {
  /** «Con cuánto», en la unidad base del insumo. */
  rindeCantidad?: number | null;
  /** «Sirvo cuántas». */
  rindePorciones?: number | null;
  /** Cómo se llama lo que sirve («porción», «presa»…). */
  porcionNombre?: string | null;
}

/** Tiene el rinde completo: recién así entra en una receta. */
export function estaConfigurado(i: RindeInsumo): boolean {
  return (i.rindeCantidad ?? 0) > 0 && (i.rindePorciones ?? 0) > 0 && !!i.porcionNombre?.trim();
}

/** Cuánto de la unidad base gasta una porción (1 kg → 12 porciones: 1/12 kg). Null sin rinde. */
export function basePorPorcion(i: RindeInsumo): number | null {
  if (!estaConfigurado(i)) return null;
  return i.rindeCantidad! / i.rindePorciones!;
}

/**
 * Lo que cuesta una porción, sin redondear. `costo` es el de la ficha del
 * insumo, por unidad base. Null si todavía no tiene costo o no tiene rinde. El
 * orden de las operaciones es el del contrato (y el del backend): en punto
 * flotante, multiplicar y después dividir no siempre da lo mismo que al revés.
 */
export function costoPorcion(i: RindeInsumo & { costo?: number | null }): number | null {
  const costo = Number(i.costo ?? 0);
  if (!estaConfigurado(i) || !(costo > 0)) return null;
  return (costo * i.rindeCantidad!) / i.rindePorciones!;
}

/** Para cuántas porciones alcanza un stock (en la unidad base). Null sin rinde. */
export function porcionesEnStock(stock: number, i: RindeInsumo): number | null {
  if (!estaConfigurado(i)) return null;
  return (stock * i.rindePorciones!) / i.rindeCantidad!;
}

/** El costo de un renglón: `round2(costoPorcion × porciones)`. Null si el insumo no tiene costo. */
export function costoRenglon(costoPorcion: number | null | undefined, porciones: number): number | null {
  if (costoPorcion == null) return null;
  return round2(costoPorcion * porciones);
}

/**
 * El costo de un renglón por cantidad: `round2(costoBase × cantidad)`, con
 * `costoBase` lo que cuesta la unidad base del insumo (el `costo` de su ficha).
 * Null si el insumo todavía no tiene costo.
 */
export function costoCantidad(costoBase: number | null | undefined, cantidad: number): number | null {
  if (costoBase == null || !(costoBase > 0)) return null;
  return round2(costoBase * cantidad);
}

/**
 * Lo que gasta un renglón de la unidad base de su insumo: la cantidad, o
 * `porciones × basePorPorcion` (como siempre). Null por porciones sin rinde.
 */
export function baseDeRenglon(r: { porciones?: number | null; cantidad?: number | null }, i: RindeInsumo): number | null {
  if (vaPorCantidad(r)) return r.cantidad!;
  const porPorcion = basePorPorcion(i);
  return porPorcion == null || r.porciones == null ? null : r.porciones * porPorcion;
}

/** Un renglón de la receta para las cuentas de plata. */
export interface RenglonCosto {
  grupo: GrupoReceta;
  /** Por porciones: cuántas. Null en un renglón por cantidad. */
  porciones: number | null;
  /** Por cantidad: cuánto, en la unidad base del insumo. Null (o sin el campo) en uno por porciones. */
  cantidad?: number | null;
  /** Sólo cuenta en la guarnición. */
  puro?: boolean;
  costoPorcion: number | null;
  /** Lo que cuesta la unidad base del insumo: sólo cuenta en un renglón por cantidad. */
  costoBase?: number | null;
}

/** Lo que pide un renglón para saber lo que cuesta. */
type ParaCosto = Pick<RenglonCosto, "porciones" | "cantidad" | "costoPorcion" | "costoBase"> & { grupo?: GrupoReceta };

/** El renglón es de «Sólo para llevar»: no cuenta en el plato de mesa (CONTRATO-para-llevar §2). */
const esLlevar = (r: { grupo?: GrupoReceta }) => r.grupo === "LLEVAR";

/**
 * La receta tiene sólo empaques: el plato conserva el costo puesto a mano (sin
 * esto, agregarle una bandeja lo dejaba en Bs 0). Es `soloEmpaques` del backend.
 */
export function soloEmpaques(renglones: readonly { grupo?: GrupoReceta }[]): boolean {
  return renglones.length > 0 && renglones.every(esLlevar);
}

/**
 * Lo que cuesta un renglón, por porciones o por cantidad, con `factor` (el
 * «puro» doble: dos porciones o el doble de la cantidad, redondeado una vez).
 * Null si el insumo no tiene costo.
 */
export function costoDeRenglon(r: ParaCosto, factor = 1): number | null {
  if (vaPorCantidad(r)) return costoCantidad(r.costoBase, r.cantidad! * factor);
  return costoRenglon(r.costoPorcion, (r.porciones ?? 0) * factor);
}

const deRenglon = (r: ParaCosto, factor = 1) => costoDeRenglon(r, factor) ?? 0;

/**
 * El costo del plato tal como sale en cada venta EN MESA, con la guarnición
 * completa: la suma de los renglones YA redondeados, sin los de «Sólo para
 * llevar» (esos van aparte en `costoParaLlevar`). Lo que no tiene costo suma 0.
 * Una receta sin LLEVAR da lo mismo de siempre.
 */
export function costoPlato(renglones: ParaCosto[]): number {
  return round2(renglones.filter((r) => !esLlevar(r)).reduce((s, r) => s + deRenglon(r), 0));
}

/**
 * Lo que suman los empaques de «Sólo para llevar»: `round2(Σ costo de cada
 * renglón LLEVAR)`, cada uno ya redondeado. Lo que no tiene costo cuenta 0. Null
 * si el plato no tiene renglones LLEVAR. Es `costoParaLlevar` del backend.
 */
export function costoParaLlevar(renglones: ParaCosto[]): number | null {
  const llevar = renglones.filter(esLlevar);
  if (llevar.length === 0) return null;
  return round2(llevar.reduce((s, r) => s + deRenglon(r), 0));
}

/**
 * Lo que cuesta un preparado por su unidad base (CONTRATO-produccion-mermas
 * §3.2): su receta entera (la suma de los renglones ya redondeados, como un
 * plato) dividida por lo que sale con ella. 792 ÷ 30 = 26,40. Null sin lo que
 * sale (todavía no tiene receta). Es `costoDePreparado` del backend.
 *
 * Es un costo unitario: a seis decimales (`round6`, 3-dic). Una receta de Bs
 * 10,00 de la que salen 300 da 0,033333, y un plato que lleva 6 cuesta
 * 0,199998 → Bs 0,20 (a centavos daba 0,03 y el plato, Bs 0,18). Lo que se
 * muestra («Cada kilo») sigue a centavos.
 */
export function costoDePreparado(renglones: ParaCosto[], rinde: number | null | undefined): number | null {
  if (rinde == null || !(rinde > 0)) return null;
  return round6(costoPlato(renglones) / rinde);
}

/**
 * Lo más barato y lo más caro que puede salir el plato según lo que pida el
 * cliente. Siempre van lo fijo y las presas; la guarnición, la más barata y la
 * más cara entre:
 *  · completa;
 *  · quitando UNA (cualquiera);
 *  · una sola «puro» (de las que pueden ir así): las otras que pueden ir «puro»
 *    salen, las que no se quedan, y la elegida va doble si `puroDoble`.
 * Sin guarnición, mínimo y máximo son el costo del plato.
 */
export function rangoCosto(todos: RenglonCosto[], puroDoble: boolean): { minimo: number; maximo: number } {
  // Los de «Sólo para llevar» no entran: es el rango del plato en mesa.
  const renglones = todos.filter((r) => !esLlevar(r));
  const fijo = renglones.filter((r) => r.grupo !== "GUARNICION").reduce((s, r) => s + deRenglon(r), 0);
  const guarnicion = renglones.filter((r) => r.grupo === "GUARNICION");
  const variantes = [guarnicion.reduce((s, r) => s + deRenglon(r), 0)];
  guarnicion.forEach((elegida, i) => {
    variantes.push(guarnicion.reduce((s, r, j) => s + (j === i ? 0 : deRenglon(r)), 0));
    if (elegida.puro) {
      variantes.push(
        guarnicion.reduce(
          (s, r, j) => s + (j === i ? deRenglon(r, puroDoble ? 2 : 1) : r.puro ? 0 : deRenglon(r)),
          0,
        ),
      );
    }
  });
  return { minimo: round2(fijo + Math.min(...variantes)), maximo: round2(fijo + Math.max(...variantes)) };
}

/**
 * El renglón no tiene costo: por porciones, sin costo por porción; por
 * cantidad, sin el costo de la unidad base. No entra en la cuenta del plato.
 */
export function renglonSinCosto(r: Pick<ParaCosto, "costoPorcion"> & Partial<ParaCosto>): boolean {
  return vaPorCantidad(r) ? !((r.costoBase ?? 0) > 0) : r.costoPorcion == null;
}

/** Los insumos de la receta que todavía no tienen costo, sin repetir: no entran en la cuenta. */
export function sinCosto(
  renglones: ({ nombre: string; costoPorcion: number | null } & Partial<Pick<RenglonCosto, "porciones" | "cantidad" | "costoBase">>)[],
): string[] {
  return [...new Set(renglones.filter(renglonSinCosto).map((r) => r.nombre))];
}

/** Un renglón para saber para cuántos platos alcanza el stock. */
export interface RenglonAlcance {
  nombre: string;
  /** Los de «Sólo para llevar» no limitan: se puede seguir vendiendo en mesa. */
  grupo?: GrupoReceta;
  /** Por porciones: cuántas. Null en un renglón por cantidad. */
  porciones: number | null;
  /** Por cantidad: cuánto, en la unidad base (con `stock` en la misma unidad). */
  cantidad?: number | null;
  /** El stock del insumo en su unidad base: lo usa un renglón por cantidad. */
  stock?: number | null;
  seCuenta: boolean;
  /** Para cuántas porciones alcanza el stock del insumo; null sin rinde. */
  porcionesEnStock: number | null;
}

/**
 * Para cuántos platos alcanza lo que se cuenta: el mínimo de
 * `floor(porcionesEnStock ÷ porciones)` (o `floor(limpio(stock ÷ cantidad))`
 * en un renglón por cantidad) y el insumo que limita. Null si nada se cuenta.
 * Puede dar 0 o menos: la venta nunca se frena por un insumo y su stock puede
 * quedar en negativo.
 */
export function alcanzaPlato(renglones: RenglonAlcance[]): { alcanza: number | null; limite: string | null } {
  let alcanza: number | null = null;
  let limite: string | null = null;
  for (const r of renglones) {
    if (!r.seCuenta || esLlevar(r)) continue;
    let n: number;
    if (vaPorCantidad(r)) {
      if (r.stock == null || !(r.cantidad! > 0)) continue;
      n = Math.floor(limpio(r.stock / r.cantidad!));
    } else {
      if (r.porcionesEnStock == null || r.porciones == null || !(r.porciones > 0)) continue;
      n = Math.floor(r.porcionesEnStock / r.porciones);
    }
    if (alcanza == null || n < alcanza) {
      alcanza = n;
      limite = r.nombre;
    }
  }
  return { alcanza, limite };
}

/** La parte del precio que le queda al negocio (0,47 = 47 %). Null sin precio o sin costo. */
export function margenDe(precio: number | null | undefined, costo: number | null | undefined): number | null {
  if (precio == null || costo == null || !(precio > 0)) return null;
  return (precio - costo) / precio;
}

/**
 * Lo que deja un plato: la ganancia (negativa si cuesta más de lo que se
 * cobra) y, de cada 100 que se cobran, cuánto es costo y cuánto queda («De cada
 * Bs 100 que cobrás, Bs 53 son costo y Bs 47 te quedan»). Sin precio no hay
 * nada que calcular; con precio 0, sólo la ganancia.
 */
export function loQueDeja(
  precio: number | null | undefined,
  costo: number,
): { ganancia: number | null; costoDe100: number | null; quedaDe100: number | null } {
  if (precio == null) return { ganancia: null, costoDe100: null, quedaDe100: null };
  const ganancia = round2(precio - costo);
  if (!(precio > 0)) return { ganancia, costoDe100: null, quedaDe100: null };
  const costoDe100 = Math.round((costo / precio) * 100);
  return { ganancia, costoDe100, quedaDe100: 100 - costoDe100 };
}

/** Qué parte de la barra es costo (0 a 100), o null sin precio para compararlo. */
export function anchoDelCosto(precio: number | null | undefined, costo: number | null | undefined): number | null {
  if (precio == null || costo == null || !(precio > 0)) return null;
  return Math.max(0, Math.min(100, (costo / precio) * 100));
}

/**
 * Del plato que menos deja al que más, por la parte del precio que queda (el
 * orden de «Costos de platos»): un plato barato que deja poco en plata puede
 * estar sano. Los que no tienen precio o costo, al final. Estable: a igual
 * margen, el orden que traían.
 */
export function ordenarPorLoQueDeja<T extends { precio: number | null; costo: number | null }>(platos: T[]): T[] {
  return platos
    .map((p, i) => ({ p, i, m: margenDe(p.precio, p.costo) }))
    .sort((a, b) => {
      if (a.m == null || b.m == null) return a.m == null && b.m == null ? a.i - b.i : a.m == null ? 1 : -1;
      return a.m - b.m || a.i - b.i;
    })
    .map((x) => x.p);
}

/**
 * De cada 100 que se cobran, cuántos quedan en promedio después de pagar los
 * insumos: el promedio simple de lo que deja cada plato (no pesa por precio:
 * no se sabe cuánto se vende de cada uno). Null sin ningún plato con precio y
 * costo.
 */
export function promedioQueQueda(platos: { precio: number | null; costo: number | null }[]): number | null {
  const margenes = platos.map((p) => margenDe(p.precio, p.costo)).filter((m): m is number => m != null);
  if (!margenes.length) return null;
  return Math.round((margenes.reduce((s, m) => s + m, 0) / margenes.length) * 100);
}
