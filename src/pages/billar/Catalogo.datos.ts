import { ordenarCategorias } from "../../lib/configPos";
import type { Categoria } from "../../types";
import { reordenarVisibles } from "../pos/ordenPos";
import type { ProductoBillar } from "./tipos";

/**
 * El orden de las categorías en el catálogo del billar (17-dic): el mismo que
 * el del Punto de venta (`negocio.pos.ordenCategorias`), para que una mesa y la
 * caja se vean igual. Se acomoda arrastrando en cualquiera de las dos.
 */

/** Como llama el backend a lo que no tiene categoría (`GET /billar/productos`). */
export const SIN_CATEGORIA = "Sin categoría";

/** Un chip del catálogo. Sin `id` no se mueve: «Sin categoría» no es una categoría. */
export interface ChipCategoria {
  id: number | null;
  nombre: string;
}

/**
 * Mientras nadie acomodó nada: las del kit en el orden de la maqueta (las
 * cervezas primero, que es lo que más sale); las que creó el negocio, después y
 * por nombre.
 */
function deFabrica(kit: readonly string[]) {
  const lugar = (c: string) => (kit.includes(c) ? kit.indexOf(c) : kit.length);
  return (a: string, b: string) => lugar(a) - lugar(b) || a.localeCompare(b, "es");
}

/** Todas las del negocio en el orden que vale: el elegido o, sin elegir, el de fábrica. */
export function todasEnOrden(delNegocio: Categoria[], orden: readonly number[], kit: readonly string[]): Categoria[] {
  // Con un orden elegido, lo nuevo va detrás como llega: igual que en el Punto de venta.
  if (orden.length > 0) return ordenarCategorias(delNegocio, orden);
  const comparar = deFabrica(kit);
  return [...delNegocio].sort((a, b) => comparar(a.nombre, b.nombre));
}

/**
 * Los chips: sólo las categorías que tienen algo para vender acá. Si las del
 * negocio todavía no llegaron (o fallaron) salen igual, por nombre y sin id.
 */
export function chipsDelCatalogo(
  productos: Pick<ProductoBillar, "categoria">[],
  delNegocio: Categoria[],
  orden: readonly number[],
  kit: readonly string[],
): ChipCategoria[] {
  const conProductos = new Set(productos.map((p) => p.categoria));
  const haySinCategoria = conProductos.delete(SIN_CATEGORIA);
  const chips: ChipCategoria[] = todasEnOrden(delNegocio, orden, kit)
    .filter((c) => conProductos.delete(c.nombre))
    .map((c) => ({ id: c.id, nombre: c.nombre }));
  const sinId = [...conProductos].sort(deFabrica(kit)).map((nombre) => ({ id: null, nombre }));
  return [...chips, ...sinId, ...(haySinCategoria ? [{ id: null, nombre: SIN_CATEGORIA }] : [])];
}

/**
 * El orden para guardar al soltar un chip: TODAS las del negocio, también las
 * que hoy no tienen nada a la vista, que conservan su lugar. Null si no hay
 * nada confiable que guardar (la lista cambió mientras se arrastraba).
 */
export function ordenParaGuardar(
  delNegocio: Categoria[],
  orden: readonly number[],
  kit: readonly string[],
  idsVisibles: number[],
): number[] | null {
  return reordenarVisibles(todasEnOrden(delNegocio, orden, kit), idsVisibles, (c) => c.id)?.map((c) => c.id) ?? null;
}
