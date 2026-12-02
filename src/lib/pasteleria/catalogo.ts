import { topeStock } from "../../pages/pos/useCarrito";
import type { Producto } from "../../types";
import { fmtMoney } from "../format";
import type { TamanosDeProducto } from "./tipos";

/**
 * El catálogo del punto de venta de la pastelería: cada producto puede venderse
 * **por tamaño** (la torta de 30 personas) o con **precio libre** (el extra que
 * se escribe al cobrar). Todo puro; calcado de `CatalogoPasteleria.kt`.
 */

/** El nombre con el que lo crea `POST /precio-libre/extra`. */
export const NOMBRE_DEL_EXTRA = "Extra personalizado";

/** Cuántas unidades enteras se pueden vender; null = sin tope. La regla de stock es la del POS. */
export function maximoDe(p: Producto): number | null {
  const tope = topeStock(p);
  return Number.isFinite(tope) ? Math.max(0, Math.floor(tope)) : null;
}

/** La sucursal no lo vende (pausado o apagado ahí). */
const seVende = (p: Producto) => p.habilitado !== false && p.disponible !== false;

/** La tabla que manda en la venta: un producto de precio libre no lleva tamaños. */
export function tablaDe(p: Producto): TamanosDeProducto | null {
  return p.precioLibre ? null : (p.tamanos ?? null);
}

/**
 * Lo que se lee en vez del precio de un producto que se vende por tamaños (el
 * suyo suele ser 0): «Desde Bs 80,00», o «Por tamaño» si no se sabe desde
 * cuánto (sin `ventas.ver_precios`). null = no va por tamaños.
 */
export function textoPorTamano(p: Producto): string | null {
  const tabla = tablaDe(p);
  if (!tabla) return null;
  return tabla.precioDesde == null ? "Por tamaño" : `Desde ${fmtMoney(tabla.precioDesde)}`;
}

/** Por pedido sólo donde el negocio toma pedidos: sin esa función se vende directo. */
export function vaPorPedido(p: Producto, conPedidos: boolean): boolean {
  return conPedidos && tablaDe(p)?.soloPorPedido === true;
}

/** Qué hace la tarjeta «Extra personalizado». */
export type TarjetaExtra = { tipo: "OCULTA" } | { tipo: "CREAR" } | { tipo: "USAR"; producto: Producto };

/**
 * Con un producto de precio libre habilitado se usa ése (primero el que se
 * llama como lo crea el servidor). Si hay alguno pero **todos apagados**, la
 * dueña lo apagó en los ajustes: no se dibuja y no se llama a
 * `POST /precio-libre/extra`, que lo volvería a prender. `apagado` es lo mismo
 * dicho por los ajustes (`extraPersonalizado: false`): el catálogo de venta no
 * trae los deshabilitados. Sin ninguno, se ofrece crearlo a quien puede.
 */
export function tarjetaExtra(
  productos: Producto[],
  { puedeCobrar, puedeCrear, apagado = false }: { puedeCobrar: boolean; puedeCrear: boolean; apagado?: boolean },
): TarjetaExtra {
  if (!puedeCobrar) return { tipo: "OCULTA" };
  const libres = productos.filter((p) => p.precioLibre);
  const noEsElDeFabrica = (p: Producto) => (p.nombre.toLowerCase() === NOMBRE_DEL_EXTRA.toLowerCase() ? 0 : 1);
  const activo = libres.filter(seVende).sort((a, b) => noEsElDeFabrica(a) - noEsElDeFabrica(b) || a.id - b.id)[0];
  if (activo) return { tipo: "USAR", producto: activo };
  if (libres.length === 0 && puedeCrear && !apagado) return { tipo: "CREAR" };
  return { tipo: "OCULTA" };
}

/**
 * Lo que sale en la grilla: lo habilitado que se vende suelto. Primero las
 * tortas («sólo por pedido»), de la lista más barata a la más cara, como el
 * volante; después lo que se vende directo, en el orden del servidor. El
 * producto de la tarjeta del extra no se repite.
 */
export function grilla(productos: Producto[], puedeCobrarExtra: boolean): Producto[] {
  const extra = tarjetaExtra(productos, { puedeCobrar: puedeCobrarExtra, puedeCrear: false });
  const delExtra = extra.tipo === "USAR" ? extra.producto.id : null;
  const dePedido = (p: Producto) => (tablaDe(p)?.soloPorPedido ? tablaDe(p) : null);
  return productos
    .filter((p) => seVende(p) && !p.soloAgregado && !p.esPaquete)
    .filter((p) => !p.precioLibre || (puedeCobrarExtra && p.id !== delExtra))
    .map((p, i) => ({ p, i }))
    .sort(
      (a, b) =>
        (dePedido(a.p) ? 0 : 1) - (dePedido(b.p) ? 0 : 1) ||
        (dePedido(a.p)?.precioDesde ?? 0) - (dePedido(b.p)?.precioDesde ?? 0) ||
        a.i - b.i,
    )
    .map((x) => x.p);
}

export interface CategoriaPasteleria {
  id: number;
  nombre: string;
}

/** Los chips, en el orden en que sus productos aparecen en la grilla. */
export function categorias(enGrilla: Producto[]): CategoriaPasteleria[] {
  const vistas = new Map<number, string>();
  for (const p of enGrilla) {
    if (p.categoria && !vistas.has(p.categoria.id)) vistas.set(p.categoria.id, p.categoria.nombre);
  }
  return [...vistas].map(([id, nombre]) => ({ id, nombre }));
}
