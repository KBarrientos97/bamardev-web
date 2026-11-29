import { fmtMoney } from "../../../lib/format";
import { quedaDespues } from "../../../lib/mermas/mermas";
import type { ArticuloMerma, Merma } from "../../../lib/mermas/tipos";
import { cantidadEnUnidad, deBase, unidadParaMostrar } from "../../../lib/recetas/medida";
import type { InsumoMedible, UnidadMedidaRenglon } from "../../../lib/recetas/medida";
import { cantidadDe } from "../recetas/textos";

/**
 * Las frases de «Mermas» (CONTRATO-produccion-mermas §4.2, 29-nov): lo que hay
 * de lo que se perdió, lo que se descuenta y lo que queda, lo que se pierde y
 * cómo se dice cada merma en la lista. Viven aparte para que la pantalla y el
 * modal digan lo mismo con las mismas palabras. Sin React ni red.
 */

/** Lo que hay (o queda) en la unidad de su stock: «19,5 kg», «12 unidades», «3 bolsas», «−0,5 kg». */
function enSuStock(n: number, i: InsumoMedible): string {
  return n < 0 ? `−${cantidadEnUnidad(-n, "BASE", i)}` : cantidadEnUnidad(n, "BASE", i);
}

/** Cuántas porciones son, sin el signo («93» de 11,625 pollos de 8 presas). */
const porcionesDe = (cantidadBase: number, i: InsumoMedible) =>
  deBase(Math.abs(cantidadBase), "PORCION", i) ?? Math.abs(cantidadBase);

/** En porciones («93 presas», «−3 presas»), para quien escribió en porciones. */
function enPorciones(cantidadBase: number, i: InsumoMedible): string {
  const texto = cantidadEnUnidad(porcionesDe(cantidadBase, i), "PORCION", i);
  return cantidadBase < 0 ? `−${texto}` : texto;
}

/** Al elegir lo que se perdió: «Papa · hay 19,5 kg». */
export function textoHayDe(a: Pick<ArticuloMerma, "nombre" | "stock" | "unidad">): string {
  return `${a.nombre} · hay ${enSuStock(a.stock, a)}`;
}

/**
 * El resumen vivo del modal: «Se descuentan 2 kg de Papa. Quedan 17,5 kg.»; si
 * queda en negativo, «Se descuentan 20 kg de Papa. Queda en −0,5 kg: revisá el
 * stock con un conteo.» (en ámbar: se puede guardar igual). Lo que se descuenta,
 * como se escribió (gramos, kilos, presas); lo que queda, en la unidad del
 * stock o, si se escribió en porciones, en porciones («Quedan 93 presas»).
 */
export function textoSeDescuenta(p: {
  producto: Pick<ArticuloMerma, "nombre" | "stock" | "unidad" | "porcionNombre" | "rindeCantidad" | "rindePorciones">;
  /** El número como se escribió, en `unidad`. */
  escrito: number;
  unidad: UnidadMedidaRenglon;
  /** Lo mismo en la unidad base: lo que se descuenta. */
  cantidad: number;
}): { texto: string; negativo: boolean } {
  const a = p.producto;
  const descuento = `${p.escrito === 1 ? "Se descuenta" : "Se descuentan"} ${cantidadEnUnidad(p.escrito, p.unidad, a)} de ${a.nombre}.`;
  const queda = quedaDespues(a.stock, p.cantidad);
  const enPorcionesTambien = p.unidad === "PORCION";
  const decir = (n: number) => (enPorcionesTambien ? enPorciones(n, a) : enSuStock(n, a));
  if (queda < 0) {
    return { texto: `${descuento} Queda en ${decir(queda)}: revisá el stock con un conteo.`, negativo: true };
  }
  // «Queda 1 kg», «Queda 1 presa»; «Quedan» con todo lo demás (también 0).
  const mostrado = enPorcionesTambien ? porcionesDe(queda, a) : queda;
  return { texto: `${descuento} ${mostrado === 1 ? "Queda" : "Quedan"} ${decir(queda)}.`, negativo: false };
}

/** Con `costos.ver`: «Perdés Bs 11,26.» */
export function textoPerdes(costo: number): string {
  return `Perdés ${fmtMoney(costo)}.`;
}

/**
 * Cuánto se perdió, en la lista: «3 presas» si se cargó en porciones; si no, en
 * la unidad base dicha cómoda («2 kg», «300 g», «1,5 L», «3 unidades»). Con el
 * número, para decir «se descontó» o «se descontaron».
 */
function cuantoSePerdio(m: Pick<Merma, "cantidad" | "porciones" | "porcionNombre" | "producto">): { n: number; texto: string } {
  if (m.porciones != null) return { n: m.porciones, texto: cantidadDe(m.porciones, m.porcionNombre?.trim() || "porción") };
  const i = { unidad: m.producto.unidad };
  const u = unidadParaMostrar(m.cantidad, i);
  const n = deBase(m.cantidad, u, i) ?? m.cantidad;
  return { n, texto: cantidadEnUnidad(n, u, i) };
}

/** «2 kg», «300 g» o «3 presas»: la cantidad de una merma en su renglón. */
export function textoCantidadMerma(m: Pick<Merma, "cantidad" | "porciones" | "porcionNombre" | "producto">): string {
  return cuantoSePerdio(m).texto;
}

/** El aviso al guardar: «Listo: se descontaron 2 kg de Papa.» */
export function textoListoMerma(m: Pick<Merma, "cantidad" | "porciones" | "porcionNombre" | "producto">): string {
  const { n, texto } = cuantoSePerdio(m);
  return `Listo: se ${n === 1 ? "descontó" : "descontaron"} ${texto} de ${m.producto.nombre}.`;
}

/** Lo que pregunta «Anular». */
export const PREGUNTA_ANULAR_MERMA = "¿Anular esta merma? Lo perdido vuelve al stock.";
