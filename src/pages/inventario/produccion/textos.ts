import { fmtCantidad, fmtCosto, fmtMoney } from "../../../lib/format";
import { costoPorcion, estaConfigurado } from "../../../lib/recetas/calculo";
import { aBase, cantidadEnUnidad, deBase, unidadParaMostrar } from "../../../lib/recetas/medida";
import type { InsumoMedible, UnidadMedidaRenglon } from "../../../lib/recetas/medida";
import type { FilaVasAUsar } from "../../../lib/recetas/produccion";
import type { EntraDeMas } from "../../../lib/recetas/proporcion";
import type { LineaPreparado, Preparado, Produccion } from "../../../lib/recetas/tiposProduccion";
import { PALABRAS_BASE, baseDeNombre, cantidadConUnidad, textoPorciones } from "../../../lib/recetas/unidades";
import { normalizar } from "../../../lib/texto";
import { cantidadDe, nombreDeUnidad, unir } from "../recetas/textos";

/**
 * Las frases de «Producción» (CONTRATO-produccion-mermas §3.5, 29-nov): lo que
 * hay de cada preparado, su receta en una línea, lo que se preparó y lo que va
 * a usar. Viven aparte para que la pantalla y el modal digan lo mismo con las
 * mismas palabras. Sin React ni red.
 */

/** La unidad base dicha con todas sus letras: «30 unidades», «2,5 kilos», «1 litro», «3 bolsas». */
export function enSuUnidad(n: number, unidad: string | null | undefined): string {
  const base = baseDeNombre(unidad);
  if (!base) return cantidadDe(n, nombreDeUnidad(unidad));
  return `${fmtCantidad(n)} ${Math.abs(n) === 1 ? PALABRAS_BASE[base].singular : PALABRAS_BASE[base].plural}`;
}

/** La unidad base en singular, para «Cada unidad», «Cada kilo», «Cada bolsa». */
function unaDeSuUnidad(unidad: string | null | undefined): string {
  const base = baseDeNombre(unidad);
  return base ? PALABRAS_BASE[base].singular : nombreDeUnidad(unidad);
}

/**
 * Lo que hay de un preparado: «Hay 30 unidades · 240 presas»; si se estima,
 * «Debería haber…». Las porciones, si tiene rinde y no repiten la unidad.
 */
export function textoHay(p: Pick<Preparado, "stock" | "unidad" | "porciones" | "porcionNombre" | "seCuenta">): string {
  const hay = `${p.seCuenta ? "Hay" : "Debería haber"} ${enSuUnidad(p.stock, p.unidad)}`;
  const nombre = p.porcionNombre?.trim();
  if (p.porciones == null || !nombre) return hay;
  // «12 unidades · 12 unidades» no dice nada nuevo.
  if (normalizar(nombre) === normalizar(unaDeSuUnidad(p.unidad)) && Math.abs(p.porciones - p.stock) < 1e-9) return hay;
  return `${hay} · ${textoPorciones(p.porciones, nombre)}`;
}

/**
 * Una cantidad de algo en una frase: lo que se cuenta, con el nombre pegado
 * («30 Pollo broaster», «1 Pollo»); lo que va a granel, con su unidad («20 g de
 * Sal», «1,5 kg de Arroz», «500 ml de Salsa»); otra unidad, con su nombre («3
 * bolsas de Harina»).
 */
export function textoCantidadDe(cantidad: number, nombre: string, unidad: string | null | undefined): string {
  const base = baseDeNombre(unidad);
  if (base === "UNIDAD") return `${fmtCantidad(cantidad)} ${nombre}`;
  const insumo = { unidad };
  if (base === "KILO" || base === "LITRO") {
    const u = unidadParaMostrar(cantidad, insumo);
    return `${cantidadEnUnidad(deBase(cantidad, u, insumo) ?? cantidad, u, insumo)} de ${nombre}`;
  }
  return `${cantidadEnUnidad(cantidad, "BASE", insumo)} de ${nombre}`;
}

/** Un renglón de la receta de un preparado en una frase: por cantidad como arriba; por porciones, «2 porciones de Llajua». */
export function textoRenglon(l: Pick<LineaPreparado, "nombre" | "unidad" | "porciones" | "cantidad" | "porcionNombre">): string {
  if (l.cantidad == null && l.porciones != null) {
    return `${cantidadDe(l.porciones, l.porcionNombre?.trim() || "porción")} de ${l.nombre}`;
  }
  return textoCantidadDe(l.cantidad ?? 0, l.nombre, l.unidad);
}

/**
 * La receta en una línea: «Para 1 unidad: 1 Pollo y 20 g de Sal»; «Para 30
 * unidades: 30 Pollo y 600 g de Sal». Null si todavía no tiene receta.
 */
export function resumenRecetaPreparado(p: Pick<Preparado, "rinde" | "unidad" | "lineas">): string | null {
  if (p.rinde == null || !(p.rinde > 0) || p.lineas.length === 0) return null;
  return `Para ${enSuUnidad(p.rinde, p.unidad)}: ${unir(p.lineas.map(textoRenglon))}`;
}

/**
 * Lo que cuesta un preparado: «Cada unidad Bs 26,40» y, si tiene rinde, «·
 * cada presa Bs 3,30». Null sin costo (sin `costos.ver`, o todavía sin receta o
 * sin compras de lo que lleva). El costo viene con hasta seis decimales
 * (3-dic) y se lee a centavos (`fmtCosto`).
 */
export function textoCostoPreparado(
  p: Pick<Preparado, "costo" | "unidad" | "rindeCantidad" | "rindePorciones" | "porcionNombre">,
): string | null {
  if (p.costo == null || !(p.costo > 0)) return null;
  const cada = `Cada ${unaDeSuUnidad(p.unidad)} ${fmtCosto(p.costo)}`;
  if (!estaConfigurado(p)) return cada;
  return `${cada} · cada ${p.porcionNombre!.trim()} ${fmtCosto(costoPorcion({ ...p, costo: p.costo }))}`;
}

/** «Lo usan 4 platos», «Lo usa 1 plato», «Todavía no está en ningún plato». */
export function textoEnPlatos(n: number): string {
  if (n <= 0) return "Todavía no está en ningún plato";
  return n === 1 ? "Lo usa 1 plato" : `Lo usan ${n} platos`;
}

/** Lo preparado, separado por puntos: «30 Pollo broaster · 20 Pollo brasa». */
export function textoLoPreparado(lineas: Produccion["lineas"]): string {
  return lineas.map((l) => textoCantidadDe(l.cantidad, l.nombre, l.unidad)).join(" · ");
}

/** Una cantidad con su unidad, para lo que se usó: «50 unidades», «1 kg», «600 g», «3 bolsas». */
function cantidadUsada(cantidad: number, unidad: string | null | undefined): string {
  const base = baseDeNombre(unidad);
  if (base === "KILO" || base === "LITRO") {
    const insumo = { unidad };
    const u = unidadParaMostrar(cantidad, insumo);
    return cantidadEnUnidad(deBase(cantidad, u, insumo) ?? cantidad, u, insumo);
  }
  if (base === "UNIDAD") return cantidadConUnidad(cantidad, "UNIDAD");
  return cantidadEnUnidad(cantidad, "BASE", { unidad });
}

/** «Usó 50 unidades de Pollo y 1 kg de Sal». Vacío si no usó nada. */
export function textoUsados(usados: Produccion["usados"]): string {
  if (!usados.length) return "";
  return `Usó ${unir(usados.map((u) => `${cantidadUsada(u.cantidad, u.unidad)} de ${u.nombre}`))}`;
}

/** El aviso al guardar: «Listo: 30 Pollo broaster y 20 Pollo brasa.» */
export function textoListo(lineas: Produccion["lineas"]): string {
  return `Listo: ${unir(lineas.map((l) => textoCantidadDe(l.cantidad, l.nombre, l.unidad)))}.`;
}

/** Cuánto usa un insumo en «Vas a usar»: «50 unidades», «600 g», «1,2 kg». */
export function textoUsa(f: Pick<FilaVasAUsar, "usa" | "unidad">): string {
  return cantidadUsada(f.usa, f.unidad);
}

/** Un número de lo que hay, en la unidad base: pelado si se cuenta («50»), con la unidad si va a granel («19,5 kg»). */
function numeroDeStock(n: number, unidad: string | null | undefined): string {
  const base = baseDeNombre(unidad);
  if (base === "KILO" || base === "LITRO") return cantidadConUnidad(n, base);
  return fmtCantidad(n);
}

/** Lo que hay de un preparado, en gris al lado de su nombre: «hay 12», «hay 2,5 kg». */
export function textoHayCorto(stock: number, unidad: string | null | undefined): string {
  return `hay ${numeroDeStock(stock, unidad)}`;
}

/** «hay 50 · quedan 0» o, si no alcanza, «hay 40 · faltan 10». Vacío si no se sabe lo que hay. */
export function textoHayYQueda(f: Pick<FilaVasAUsar, "hay" | "quedan" | "unidad">): string {
  if (f.hay == null || f.quedan == null) return "";
  const hay = `hay ${numeroDeStock(f.hay, f.unidad)}`;
  return f.quedan < 0
    ? `${hay} · faltan ${numeroDeStock(-f.quedan, f.unidad)}`
    : `${hay} · quedan ${numeroDeStock(f.quedan, f.unidad)}`;
}

/**
 * Al pie de «Vas a usar», si algo no alcanza. El nombre va con «el stock de»:
 * un artículo («el Pollo», «la Sal») no se puede adivinar del nombre.
 */
export function textoNoAlcanza(nombres: string[]): string {
  return `Según el sistema no te alcanza el stock de ${unir(nombres)}. Podés guardar igual: su stock queda en negativo hasta que registres la compra o un conteo.`;
}

/**
 * Lo que se estima (condimentos, harina, aceite) y no tiene stock: nunca frena
 * ni pregunta, sólo avisa que falta cargar su compra (17-dic).
 */
export function textoFaltaRegistrarCompra(nombres: string[]): string {
  return `Falta registrar la compra de ${unir(nombres)}. Se descuenta${nombres.length === 1 ? "" : "n"} igual (quedan en negativo) y su costo entra en el plato cuando cargues la compra en Movimientos.`;
}

/** «Preparar esto te cuesta Bs 1.320,00.» */
export function textoCuestaPreparar(costo: number): string {
  return `Preparar esto te cuesta ${fmtMoney(costo)}.`;
}

/** Lo que falta para la cuenta: «Costo incompleto: Sal todavía no tiene ninguna compra.» */
export function textoCostoIncompleto(nombres: string[]): string {
  return `Costo incompleto: ${unir(nombres)} todavía ${nombres.length === 1 ? "no tiene" : "no tienen"} ninguna compra.`;
}

// ── La receta dicha en palabras y lo que no cuadra (2-dic) ─────────────────

/** Un renglón de la receta como se lee: lo escrito, en qué unidad y lo que hace falta de su insumo. */
export interface RenglonEnPalabras {
  nombre: string;
  /** Lo escrito, en `unidad`; null si no vale (no entra en la frase). */
  numero: number | null;
  unidad: UnidadMedidaRenglon;
  insumo: InsumoMedible;
}

/**
 * La receta en lenguaje llano, mientras se escribe: «Para hacer 1 unidad de
 * Pollo a la brasa usás 8 unidades de Pollo (64 presas) y 200 ml de Aceite.»
 * Las porciones van entre paréntesis sólo si el insumo tiene rinde y el
 * renglón no está ya en porciones. Null si lo que sale no vale o si ningún
 * renglón vale todavía.
 */
export function textoParaHacer(
  preparado: Pick<Preparado, "nombre" | "unidad">,
  rinde: number | null,
  renglones: readonly RenglonEnPalabras[],
): string | null {
  if (rinde == null || !(rinde > 0)) return null;
  const partes = renglones.flatMap((r) => {
    if (r.numero == null) return [];
    const cuanto = cantidadEnUnidad(r.numero, r.unidad, r.insumo);
    const base = r.unidad === "PORCION" ? null : aBase(r.numero, r.unidad, r.insumo);
    const porciones = base != null && estaConfigurado(r.insumo) ? deBase(base, "PORCION", r.insumo) : null;
    const entre = porciones != null ? ` (${cantidadEnUnidad(porciones, "PORCION", r.insumo)})` : "";
    return [`${cuanto} de ${r.nombre}${entre}`];
  });
  if (!partes.length) return null;
  return `Para hacer ${enSuUnidad(rinde, preparado.unidad)} de ${preparado.nombre} usás ${unir(partes)}.`;
}

/**
 * El aviso cuando de un insumo entran más porciones de las que salen del
 * preparado (ver `entraDeMas`): «Ojo: de Pollo entran 64 presas y de Pollo a la
 * brasa salen 8. Si es 1 unidad de Pollo por cada unidad de Pollo a la brasa,
 * poné 1.» Sin un número prolijo que sugerir: «… Revisá la cantidad de Pollo.»
 */
export function textoEntraDeMas(p: {
  /** El nombre del insumo del renglón. */
  insumo: string;
  preparado: Pick<Preparado, "nombre" | "unidad">;
  aviso: EntraDeMas;
  /** En qué está escrito el renglón (el número sugerido va en la misma unidad). */
  unidad: UnidadMedidaRenglon;
  medible: InsumoMedible;
}): string {
  const cabeza = `Ojo: de ${p.insumo} entran ${cantidadEnUnidad(p.aviso.entran, "PORCION", p.medible)} y de ${p.preparado.nombre} salen ${fmtCantidad(p.aviso.salen)}.`;
  if (p.aviso.sugerido == null || p.aviso.porUnidad == null) return `${cabeza} Revisá la cantidad de ${p.insumo}.`;
  const porCada = `${cantidadEnUnidad(p.aviso.porUnidad, p.unidad, p.medible)} de ${p.insumo} por cada ${unaDeSuUnidad(p.preparado.unidad)} de ${p.preparado.nombre}`;
  return `${cabeza} Si es ${porCada}, poné ${fmtCantidad(p.aviso.sugerido)}.`;
}

/** Lo que falta de un insumo, en el recuadro de «Vas a usar»: «No alcanza: Pollo — vas a usar 80 unidades y hay 19 (faltan 61).» */
export function textoNoAlcanzaInsumo(f: Pick<FilaVasAUsar, "nombre" | "usa" | "hay" | "quedan" | "unidad">): string {
  return `No alcanza: ${f.nombre} — vas a usar ${textoUsa(f)} y hay ${numeroDeStock(f.hay ?? 0, f.unidad)} (faltan ${numeroDeStock(-(f.quedan ?? 0), f.unidad)}).`;
}

/** En la confirmación de guardar igual: «Pollo: vas a usar 80 unidades y hay 19. Si guardás, queda en −61.» */
export function textoQuedaEnNegativo(f: Pick<FilaVasAUsar, "nombre" | "usa" | "hay" | "quedan" | "unidad">): string {
  return `${f.nombre}: vas a usar ${textoUsa(f)} y hay ${numeroDeStock(f.hay ?? 0, f.unidad)}. Si guardás, queda en −${numeroDeStock(-(f.quedan ?? 0), f.unidad)}.`;
}

/** Lo que pide una receta de un insumo por UNA unidad del preparado. */
export interface LoQuePide {
  preparado: Pick<Preparado, "nombre" | "unidad">;
  insumo: string;
  /** La unidad base del insumo. */
  unidad: string | null;
  /** En la unidad base del insumo, por cada unidad del preparado. */
  porUnidad: number;
}

/**
 * Debajo de la confirmación, por si el número sale de una receta mal puesta:
 * «Si el número te parece raro, revisá la receta: para 1 unidad de Pollo a la
 * brasa pide 8 unidades de Pollo.» Null si no hay qué decir.
 */
export function textoRevisaLaReceta(pide: readonly LoQuePide[]): string | null {
  if (!pide.length) return null;
  const partes = pide.map(
    (x) => `para ${enSuUnidad(1, x.preparado.unidad)} de ${x.preparado.nombre} pide ${cantidadUsada(x.porUnidad, x.unidad)} de ${x.insumo}`,
  );
  return `Si el número te parece raro, revisá la receta: ${unir(partes)}.`;
}

/** Una sola cosa que se lee «1 …» («1 unidad de Pollo», «1 kg de Sal», «1 Pollo a la brasa»): el verbo va en singular. */
function esUnaSola(partes: readonly string[]): boolean {
  return partes.length === 1 && /^1\s/.test(partes[0]);
}

/**
 * La pregunta antes de anular lo que se preparó, con lo que vuelve y lo que se
 * saca: «¿Anular esta producción? Vuelven a tu stock 80 unidades de Pollo y se
 * sacan 10 Pollo a la brasa.» El verbo concuerda con lo que se lee (3-dic): una
 * sola cosa de 1, «Vuelve a tu stock 1 unidad de Pollo y se saca 1 Pollo a la
 * brasa»; varias, o más de 1, en plural.
 */
export function preguntaAnularProduccion(h: Pick<Produccion, "usados" | "lineas">): string {
  const vuelven = h.usados.map((u) => `${cantidadUsada(u.cantidad, u.unidad)} de ${u.nombre}`);
  const salen = h.lineas.map((l) => textoCantidadDe(l.cantidad, l.nombre, l.unidad));
  const vuelve = esUnaSola(vuelven) ? "Vuelve" : "Vuelven";
  const seSaca = esUnaSola(salen) ? "se saca" : "se sacan";
  if (!vuelven.length) {
    return salen.length ? `¿Anular esta producción? ${seSaca.charAt(0).toUpperCase()}${seSaca.slice(1)} ${unir(salen)}.` : "¿Anular esta producción?";
  }
  if (!salen.length) return `¿Anular esta producción? ${vuelve} a tu stock ${unir(vuelven)}.`;
  // Con dos o más cosas que vuelven, la coma separa las dos listas («… y 1 kg de Sal, y se sacan …»).
  return `¿Anular esta producción? ${vuelve} a tu stock ${unir(vuelven)}${vuelven.length > 1 ? "," : ""} y ${seSaca} ${unir(salen)}.`;
}
