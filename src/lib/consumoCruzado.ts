import type { Producto } from "../types";

/**
 * El stock que se comparte (15-dic): la caja y su suelto salen de las mismas
 * unidades, y un combo gasta lo que lleva. Contar cada artículo por su cuenta
 * deja armar una venta que el servidor rechaza al cobrar: con 1 caja de 20 y 0
 * sueltas, «1 caja + 1 suelto» no entra.
 *
 * Todo puro y sin saber de pantallas: lo usan el carrito del POS y la copia sin
 * internet. SÓLO actúa si el catálogo trae algún suelto o combo que descuenta
 * (`hayConsumoCruzado`); sin ellos el carrito es el de siempre y nadie llama
 * acá.
 *
 * El modelo es el del servidor (CONTRATO-sueltos-y-combos §3):
 *  · una caja gasta cajas; un suelto gasta del «pozo» del suelto, que es
 *    `sueltas + cajas × contenido` (su `stockTotal`);
 *  · vender una caja baja ese pozo en `contenido`: son dos topes, el de las
 *    cajas y el del pozo (`suelto + caja × contenido ≤ pozo`);
 *  · un combo no tiene stock propio: gasta `cantidad` de cada componente.
 */

export interface LineaDeConsumo {
  producto: Producto;
  cantidad: number;
}

export type IndiceDeCatalogo = ReadonlyMap<number, Producto>;

/** Medio de tolerancia contra el resto binario de dividir (`2,9999999` no es 2). */
const EPS = 1e-9;

/** Un combo que descuenta lo que lleva (SERVICIO con `descuentaComponentes`). */
export const llevaComponentes = (p: Pick<Producto, "descuentaComponentes" | "componentes">): boolean =>
  p.descuentaComponentes === true && (p.componentes?.length ?? 0) > 0;

/** ¿Este catálogo tiene algo que comparta stock? Sin esto, el carrito es el de siempre. */
export function hayConsumoCruzado(catalogo: readonly Producto[]): boolean {
  return catalogo.some((p) => p.sueltoDe != null || p.suelto != null || llevaComponentes(p));
}

export function indexar(catalogo: readonly Producto[]): IndiceDeCatalogo {
  return new Map(catalogo.map((p) => [p.id, p]));
}

/** Lo que se puede vender del artículo: el stock menos lo vencido (sólo farmacia), nunca negativo. */
const hayDe = (p: Producto): number => Math.max(0, p.stockTotal - (p.stockVencido ?? 0));

/** Si se agota: lo mismo que `controlaStock` del carrito (se repite para no depender de él). */
const seAgota = (p: Pick<Producto, "tipoProducto" | "vendeSinStock" | "descuentaComponentes">): boolean =>
  (p.tipoProducto !== "SERVICIO" || p.descuentaComponentes === true) && !p.vendeSinStock;

/** Cuánto gasta UNA unidad de `p`, artículo por artículo. */
function pesosDe(p: Producto): [number, number][] {
  if (!llevaComponentes(p)) return [[p.id, 1]];
  const m = new Map<number, number>();
  for (const c of p.componentes) m.set(c.ingredienteId, (m.get(c.ingredienteId) ?? 0) + c.cantidad);
  return [...m];
}

const pesoDe = (p: Producto, id: number): number => pesosDe(p).find(([x]) => x === id)?.[1] ?? 0;

interface Enlace {
  sueltoId: number;
  cajaId: number;
  contenido: number;
}

/** El par caja/suelto al que pertenece `p`, si lo hay y el suelto está en el catálogo. */
function enlaceDe(idx: IndiceDeCatalogo, p: Producto): Enlace | null {
  if (p.sueltoDe) return { sueltoId: p.id, cajaId: p.sueltoDe.id, contenido: p.sueltoDe.contenido };
  if (p.suelto?.activo && idx.has(p.suelto.id))
    return { sueltoId: p.suelto.id, cajaId: p.id, contenido: p.suelto.contenido };
  return null;
}

/**
 * Cuántas unidades MÁS de `p` entran en el carrito sin pasar lo que hay,
 * contando lo que ya gastan las demás líneas (cajas contra sueltos, combos
 * contra lo que llevan). `Infinity` = sin tope (no se agota, o el negocio
 * vende sin stock). `excepto` deja una línea afuera: es para fijar SU cantidad.
 */
export function entranMas(
  idx: IndiceDeCatalogo,
  lineas: readonly LineaDeConsumo[],
  p: Producto,
  excepto?: LineaDeConsumo,
): number {
  if (!seAgota(p)) return Number.POSITIVE_INFINITY;
  const demanda = (id: number) =>
    lineas.reduce((s, l) => (l === excepto ? s : s + l.cantidad * pesoDe(l.producto, id)), 0);

  let tope = Number.POSITIVE_INFINITY;
  // Los pares caja/suelto que toca esta unidad: el pozo se mira UNA vez por par, con
  // todo lo que la unidad le saca (un combo con la caja y un suelto le saca de las dos).
  const pares = new Map<number, Enlace>();
  for (const [id, w] of pesosDe(p)) {
    if (!(w > 0)) continue;
    const prod = idx.get(id) ?? (id === p.id ? p : undefined);
    // El stock del componente: el del catálogo; si no está, el que mandó el combo (null = sin tope).
    const stock = prod
      ? seAgota(prod)
        ? hayDe(prod)
        : null
      : (p.componentes.find((c) => c.ingredienteId === id)?.stock ?? null);
    if (stock != null) {
      const libre = stock - demanda(id);
      // Con 1 por unidad es la regla de siempre («mientras haya algo, entra»: con 2,5
      // de stock se puede cargar un tercero); con más, unidades enteras.
      tope = Math.min(tope, w === 1 ? Math.ceil(libre - EPS) : Math.floor(libre / w + EPS));
    }
    const enlace = prod ? enlaceDe(idx, prod) : null;
    if (enlace) pares.set(enlace.sueltoId, enlace);
  }
  const mio = new Map(pesosDe(p));
  for (const enlace of pares.values()) {
    const suelto = idx.get(enlace.sueltoId);
    if (!suelto || !seAgota(suelto)) continue;
    const usado = demanda(enlace.sueltoId) + enlace.contenido * demanda(enlace.cajaId);
    const aporte = (mio.get(enlace.sueltoId) ?? 0) + enlace.contenido * (mio.get(enlace.cajaId) ?? 0);
    if (aporte > 0) tope = Math.min(tope, Math.floor((hayDe(suelto) - usado) / aporte + EPS));
  }
  return Math.max(0, tope);
}

/** Cuántas unidades alcanzan de un combo con lo que queda en `idx`; null = no se puede decir. */
function alcanzan(idx: ReadonlyMap<number, Producto>, combo: Producto): number | null {
  let min: number | null = null;
  for (const [id, w] of pesosDe(combo)) {
    const c = idx.get(id);
    if (!c || !(w > 0)) continue;
    const n = Math.max(0, Math.floor(hayDe(c) / w + EPS));
    min = min == null ? n : Math.min(min, n);
  }
  return min;
}

/** Las unidades que se pueden vender de un suelto: las sueltas más las que salen de abrir cajas. */
export const unidadesDelSuelto = (s: { cajas: number; sueltas: number; contenido: number }): number =>
  Math.max(0, s.sueltas) + Math.max(0, Math.floor(s.cajas + EPS)) * s.contenido;

/** Los combos dicen cuántos alcanzan con lo que quedó, y cada componente su stock. */
function repasarCombos(m: Map<number, Producto>) {
  for (const p of m.values()) {
    if (!llevaComponentes(p)) continue;
    const n = alcanzan(m, p);
    if (n != null) p.stockTotal = n;
    p.componentes = p.componentes.map((c) => {
      const comp = m.get(c.ingredienteId);
      return comp ? { ...c, stock: hayDe(comp) } : c;
    });
  }
}

/**
 * El catálogo después de vender `vendido` (id → unidades), sin pedir nada: es la
 * cuenta del servidor para la copia sin internet. Un suelto baja sus sueltas y,
 * si no alcanzan, abre las cajas que haga falta; vender una caja baja también
 * las unidades que se pueden vender sueltas; un combo baja lo que lleva y los
 * combos de todos los demás vuelven a decir cuántos alcanzan.
 *
 * Lo demás baja como `descontarDeLaCopia` de siempre: el elaborado no lleva
 * stock y nada queda por debajo de cero.
 */
export function descontarVendido(catalogo: readonly Producto[], vendido: ReadonlyMap<number, number>): Producto[] {
  const m = new Map<number, Producto>(catalogo.map((p) => [p.id, { ...p }]));

  const quitar = (id: number, q: number) => {
    const p = m.get(id);
    if (!p || !(q > 0)) return;
    if (p.sueltoDe) {
      const { cajas, sueltas, contenido } = p.sueltoDe;
      let sueltasQuedan = sueltas - q;
      let cajasQuedan = cajas;
      let abre = 0;
      if (sueltasQuedan < 0) {
        const enteras = Math.max(0, Math.floor(cajas + EPS));
        abre = Math.min(Math.ceil(-sueltasQuedan / contenido - EPS), enteras);
        cajasQuedan = cajas - abre;
        sueltasQuedan += abre * contenido;
      }
      p.sueltoDe = { ...p.sueltoDe, cajas: cajasQuedan, sueltas: Math.max(0, sueltasQuedan) };
      p.stockTotal = unidadesDelSuelto(p.sueltoDe);
      const caja = m.get(p.sueltoDe.id);
      if (caja && abre > 0) caja.stockTotal = Math.max(0, caja.stockTotal - abre);
      return;
    }
    // El elaborado no lleva stock.
    if (p.tipoProducto === "SERVICIO") return;
    p.stockTotal = Math.max(0, p.stockTotal - q);
    // Una caja con suelto: lo que se vende cerrado ya no se puede vender suelto.
    const suelto = p.suelto?.activo ? m.get(p.suelto.id) : undefined;
    if (suelto?.sueltoDe) {
      suelto.sueltoDe = { ...suelto.sueltoDe, cajas: Math.max(0, suelto.sueltoDe.cajas - q) };
      suelto.stockTotal = unidadesDelSuelto(suelto.sueltoDe);
    }
  };

  for (const [id, q] of vendido) {
    const p = m.get(id);
    if (!p) continue;
    if (llevaComponentes(p)) for (const c of p.componentes) quitar(c.ingredienteId, q * c.cantidad);
    else quitar(id, q);
  }

  repasarCombos(m);
  return [...m.values()];
}

/**
 * Lo contrario: el catálogo con `vendido` de vuelta en el estante. Es para
 * modificar una venta ya cobrada, cuyas unidades ya están descontadas: dejarlas
 * no tiene que gastar stock otra vez (ver `catalogoParaModificar`). Un combo
 * devuelve lo que llevaba, un suelto devuelve sueltas y una caja devuelve
 * también las unidades que daba para vender sueltas.
 */
export function devolverAlCatalogo(catalogo: readonly Producto[], vendido: ReadonlyMap<number, number>): Producto[] {
  const m = new Map<number, Producto>(catalogo.map((p) => [p.id, { ...p }]));

  const poner = (id: number, q: number) => {
    const p = m.get(id);
    if (!p || !(q > 0)) return;
    if (p.sueltoDe) {
      p.sueltoDe = { ...p.sueltoDe, sueltas: p.sueltoDe.sueltas + q };
      p.stockTotal = unidadesDelSuelto(p.sueltoDe);
      return;
    }
    p.stockTotal += q;
    const suelto = p.suelto?.activo ? m.get(p.suelto.id) : undefined;
    if (suelto?.sueltoDe) {
      suelto.sueltoDe = { ...suelto.sueltoDe, cajas: suelto.sueltoDe.cajas + q };
      suelto.stockTotal = unidadesDelSuelto(suelto.sueltoDe);
    }
  };

  for (const [id, q] of vendido) {
    const p = m.get(id);
    if (!p) continue;
    if (llevaComponentes(p)) for (const c of p.componentes) poner(c.ingredienteId, q * c.cantidad);
    else poner(id, q);
  }
  repasarCombos(m);
  return [...m.values()];
}
