import { fmtCantidad, fmtNum } from "../format";
import { PALABRAS_BASE, baseDeNombre, enBultos, pluralPorcion } from "../recetas/unidades";
import type { ParaReponer, PlatoQueNoAlcanza, RenglonReponer } from "./tipos";

/**
 * «Para reponer» en el tablero del restaurante (CONTRATO-dia-a-dia-tablero-movil-2dic
 * §5.3): las tres listas del backend en una sola, de lo más urgente a lo menos,
 * y cada renglón dicho con palabras. Sin React ni red.
 */

/** Cuántos renglones se ven de entrada; el resto, con «Ver todos (N)». */
export const TOPE_EN_EL_TABLERO = 6;

/** Un renglón de la lista del tablero: un insumo, un preparado o un plato que no alcanza. */
export type AvisoReponer =
  | { tipo: "INSUMO" | "PREPARADO"; clave: string; renglon: RenglonReponer }
  | { tipo: "PLATO"; clave: string; plato: PlatoQueNoAlcanza };

/**
 * El orden de urgencia: lo que ya no hay; después los platos que por eso no
 * alcanzan (lo que no se puede vender); después lo que no llega a mañana; al
 * final lo que está bajo su mínimo. Dentro de cada grupo, por nombre. Un
 * motivo que esta pantalla no conoce (un backend más nuevo) va al final.
 */
const URGENCIA: Record<string, number> = { SIN_STOCK: 0, PLATO: 1, SE_ACABA: 2, BAJO_MINIMO: 3 };

const nivel = (a: AvisoReponer) => (a.tipo === "PLATO" ? URGENCIA.PLATO : (URGENCIA[a.renglon.motivo] ?? 4));
const nombreDe = (a: AvisoReponer) => (a.tipo === "PLATO" ? a.plato.nombre : a.renglon.nombre);

/** Las tres listas en una, por urgencia. */
export function avisosPorUrgencia(r: Pick<ParaReponer, "insumos" | "preparados" | "platos">): AvisoReponer[] {
  const avisos: AvisoReponer[] = [
    ...r.insumos.map((x) => ({ tipo: "INSUMO" as const, clave: `insumo-${x.id}`, renglon: x })),
    ...r.preparados.map((x) => ({ tipo: "PREPARADO" as const, clave: `preparado-${x.id}`, renglon: x })),
    ...r.platos.map((p) => ({ tipo: "PLATO" as const, clave: `plato-${p.id}`, plato: p })),
  ];
  return avisos.sort((a, b) => nivel(a) - nivel(b) || nombreDe(a).localeCompare(nombreDe(b), "es"));
}

/** «unidades», «kilos», «litros» (en singular con 1); otra unidad, con su nombre («bolsas»). */
function nombreUnidad(unidad: string | null, singular: boolean): string {
  const base = baseDeNombre(unidad);
  if (base) return singular ? PALABRAS_BASE[base].singular : PALABRAS_BASE[base].plural;
  const nombre = unidad?.trim().toLowerCase() ?? "";
  return !nombre || singular ? nombre : pluralPorcion(nombre);
}

/** Una cantidad del tablero con un decimal («0,6», «12»); si así no se ve nada («0,04»), con los que hagan falta. */
export function cantidadCorta(n: number): string {
  const corta = fmtCantidad(n, 1);
  return corta === "0" && n > 0 ? fmtCantidad(n) : corta;
}

/**
 * El número de lo que queda, sin contradecir el motivo (3-dic): bajo el mínimo,
 * lo que se LEE también es menor que el mínimo. Con un decimal, 0,95 litros se
 * leía «1 litro» al lado de «Mínimo 1 litro» (parecía justo en el mínimo): se
 * suman decimales (2, y si hace falta 3) hasta que se lea menor. Lo demás,
 * como `cantidadCorta`.
 */
export function cantidadQueQueda(r: Pick<RenglonReponer, "stock" | "motivo" | "minimo">): string {
  const corta = cantidadCorta(r.stock);
  if (r.motivo !== "BAJO_MINIMO" || !(r.stock < r.minimo)) return corta;
  for (const decimales of [1, 2, 3]) {
    const factor = 10 ** decimales;
    if (Math.round(r.stock * factor) / factor < r.minimo) return decimales === 1 ? corta : fmtCantidad(r.stock, decimales);
  }
  return fmtCantidad(r.stock, 3);
}

/** Lo que queda: «Sin stock», «Quedan 0,6 unidades (5 presas)», «Queda 1 kilo», «Quedan 0,95 litros». */
export function textoQueda(
  r: Pick<RenglonReponer, "stock" | "unidad" | "porciones" | "porcionNombre" | "motivo" | "minimo"> &
    Partial<Pick<RenglonReponer, "compraUnidad" | "compraContenido">>,
): string {
  if (r.stock <= 0) return "Sin stock";
  const cantidad = cantidadQueQueda(r);
  const uno = cantidad === "1";
  const porcion = r.porcionNombre?.trim();
  const porcionesTexto =
    r.porciones != null && porcion ? `${fmtNum(r.porciones)} ${r.porciones === 1 ? porcion : pluralPorcion(porcion)}` : "";
  // En el bulto con que se compra (7-dic): «Queda 1 paquete (100 unidades)».
  // Lo de siempre va entre paréntesis, con las porciones si las había. Sin
  // forma de compra (o con un bulto de 1), la frase es la de antes.
  const bultos = enBultos(r.stock, r.compraUnidad, r.compraContenido);
  if (bultos) {
    const base = [cantidad, nombreUnidad(r.unidad, uno)].filter(Boolean).join(" ");
    return `${bultos.singular ? "Queda" : "Quedan"} ${bultos.texto} (${[base, porcionesTexto].filter(Boolean).join(", ")})`;
  }
  const porciones = porcionesTexto ? `(${porcionesTexto})` : "";
  return [uno ? "Queda" : "Quedan", cantidad, nombreUnidad(r.unidad, uno), porciones].filter(Boolean).join(" ");
}

/** Por qué: «No llega a mañana», «Mínimo 5 unidades». Sin stock no hace falta decir más (null). */
export function textoPorque(
  r: Pick<RenglonReponer, "motivo" | "minimo" | "unidad"> & Partial<Pick<RenglonReponer, "compraUnidad" | "compraContenido">>,
): string | null {
  if (r.motivo === "SE_ACABA") return "No llega a mañana";
  if (r.motivo === "BAJO_MINIMO") {
    const minimo = fmtCantidad(r.minimo);
    // «Mínimo 1 paquete (100 unidades)»: sólo si el mínimo llega a un bulto
    // entero; un mínimo de media caja se deja en unidades, como siempre.
    const bultos = r.minimo >= (r.compraContenido ?? Infinity) ? enBultos(r.minimo, r.compraUnidad, r.compraContenido) : null;
    if (bultos) return `Mínimo ${bultos.texto} (${[minimo, nombreUnidad(r.unidad, minimo === "1")].filter(Boolean).join(" ")})`;
    return ["Mínimo", minimo, nombreUnidad(r.unidad, minimo === "1")].filter(Boolean).join(" ");
  }
  return null;
}

/** «No alcanza para: Brasa entero (falta Pollo a la brasa)». */
export function textoPlato(p: Pick<PlatoQueNoAlcanza, "nombre" | "limite">): string {
  return p.limite ? `No alcanza para: ${p.nombre} (falta ${p.limite})` : `No alcanza para: ${p.nombre}`;
}
