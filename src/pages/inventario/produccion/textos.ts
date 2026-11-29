import { fmtCantidad, fmtMoney } from "../../../lib/format";
import { costoPorcion, estaConfigurado } from "../../../lib/recetas/calculo";
import { cantidadEnUnidad, deBase, unidadParaMostrar } from "../../../lib/recetas/medida";
import type { FilaVasAUsar } from "../../../lib/recetas/produccion";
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
 * sin compras de lo que lleva).
 */
export function textoCostoPreparado(
  p: Pick<Preparado, "costo" | "unidad" | "rindeCantidad" | "rindePorciones" | "porcionNombre">,
): string | null {
  if (p.costo == null || !(p.costo > 0)) return null;
  const cada = `Cada ${unaDeSuUnidad(p.unidad)} ${fmtMoney(p.costo)}`;
  if (!estaConfigurado(p)) return cada;
  return `${cada} · cada ${p.porcionNombre!.trim()} ${fmtMoney(costoPorcion({ ...p, costo: p.costo }))}`;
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

/** «Preparar esto te cuesta Bs 1.320,00.» */
export function textoCuestaPreparar(costo: number): string {
  return `Preparar esto te cuesta ${fmtMoney(costo)}.`;
}

/** Lo que falta para la cuenta: «Costo incompleto: Sal todavía no tiene ninguna compra.» */
export function textoCostoIncompleto(nombres: string[]): string {
  return `Costo incompleto: ${unir(nombres)} todavía ${nombres.length === 1 ? "no tiene" : "no tienen"} ninguna compra.`;
}
