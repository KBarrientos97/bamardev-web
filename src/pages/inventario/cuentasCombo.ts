import { entranMas, indexar, llevaComponentes } from "../../lib/consumoCruzado";
import { round2 } from "../../lib/recetas/calculo";
import type { Producto } from "../../types";

/**
 * Las cuentas del formulario «Nuevo combo» (15-dic). Todas puras y en enteros:
 * la plata se pasa a centavos y el costo (que el servidor guarda con hasta seis
 * decimales) a millonésimos antes de sumar, así `2 × 14,29` da 28,58 justo y no
 * 28,580000000000002.
 *
 * El ejemplo de Kevin: la Paceña cuesta Bs 14,29 y se vende a Bs 25. Un combo de
 * 2 Paceñas a Bs 45 → por separado 50, cuesta 28,58, ganancia 16,42.
 *
 * Lo que se MUESTRA es plata a centavos, y la ganancia se resta de ese costo ya
 * redondeado: «te cuesta 28,58 · ganás 16,42» tiene que cerrar con el precio.
 * El costo que se guarda es el del servidor (`CostoDerivadoService`), con seis
 * decimales; la diferencia con lo que se lee acá es menor a un centavo.
 */

const aCents = (n: number) => Math.round(n * 100);
const deCents = (c: number) => c / 100;

/** Lo que lleva el combo, con lo que hace falta de cada artículo para contarlo. */
export interface LineaDeCombo {
  ingredienteId: number;
  nombre: string;
  cantidad: number;
  /** Lo que se vende cada uno; null = no se ve (sin `ventas.ver_precios`). */
  precio: number | null | undefined;
  /** Lo que le cuesta a quien vende; null/undefined = no se ve o no se cargó. */
  costo: number | null | undefined;
}

export interface CuentaDelCombo {
  /** Lo que sumarían vendidos cada uno a su precio. */
  porSeparado: number;
  /** Lo que le cuesta armar uno; null si no se ven los costos. */
  costo: number | null;
  /** Los que no tienen costo cargado (sólo con costos a la vista): la ganancia real es menor. */
  sinCosto: string[];
}

/** Cantidad entera de 1 para arriba; lo demás cuenta como 0 y no suma. */
const unidades = (n: number) => (Number.isInteger(n) && n >= 1 ? n : 0);

export function cuentaDelCombo(lineas: readonly LineaDeCombo[], veCostos: boolean): CuentaDelCombo {
  let precioCents = 0;
  let costoMicros = 0;
  const sinCosto: string[] = [];
  for (const l of lineas) {
    const n = unidades(l.cantidad);
    precioCents += aCents(l.precio ?? 0) * n;
    if (!veCostos) continue;
    const costo = l.costo ?? 0;
    if (!(costo > 0)) sinCosto.push(l.nombre);
    else costoMicros += Math.round(costo * 1e6) * n;
  }
  return {
    porSeparado: deCents(precioCents),
    costo: veCostos ? round2(costoMicros / 1e6) : null,
    sinCosto,
  };
}

export interface ResultadoDelPrecio {
  /** Lo que el cliente se ahorra contra comprar todo por separado (negativo si le sale más caro). */
  ahorro: number;
  /** El ahorro como fracción de «por separado» (0,10 = 10 %); null si no hay por separado. */
  ahorroPct: number | null;
  /** Lo que queda por combo; null sin costos a la vista. */
  ganancia: number | null;
  /** (precio − costo) ÷ precio, como `margenDe`; null si no se puede decir. */
  margen: number | null;
  /** Lo que se ganaría vendiendo cada cosa suelta; null sin costos. */
  gananciaPorSeparado: number | null;
  /** El precio no cubre el costo. */
  pierde: boolean;
  /** Cuesta más que comprar todo por separado. */
  masCaro: boolean;
  /** Falta el costo de algo: la ganancia sería «hasta» tanto. */
  incompleto: boolean;
}

export function resultadoDelPrecio(cuenta: CuentaDelCombo, precio: number): ResultadoDelPrecio {
  const p = aCents(precio);
  const separado = aCents(cuenta.porSeparado);
  const costo = cuenta.costo == null ? null : aCents(cuenta.costo);
  const ahorro = separado - p;
  const ganancia = costo == null ? null : p - costo;
  return {
    ahorro: deCents(ahorro),
    ahorroPct: separado > 0 ? ahorro / separado : null,
    ganancia: ganancia == null ? null : deCents(ganancia),
    // Sin costo cargado el margen sería 100 %: no se dice (igual que `margenDe`).
    margen: costo != null && costo > 0 && p > 0 ? (p - costo) / p : null,
    gananciaPorSeparado: costo == null ? null : deCents(separado - costo),
    pierde: ganancia != null && ganancia < 0,
    masCaro: ahorro < 0,
    incompleto: cuenta.costo != null && cuenta.sinCosto.length > 0,
  };
}

export interface AtajoDePrecio {
  /** El descuento con el que se llegó: 5, 10 o 15. */
  pct: 5 | 10 | 15;
  precio: number;
  /** Lo que queda por combo con ese precio; null sin costos. */
  ganancia: number | null;
}

/**
 * Tres precios de partida: 5, 10 y 15 % menos que «por separado», al múltiplo de
 * Bs 1 más cercano si «por separado» llega a 20 y al de Bs 0,50 si es menos
 * (un combo a Bs 47,50 no se cobra). Sin repetidos, sin el mismo precio de
 * «por separado» (no sería un descuento) y sin los que no cubren el costo.
 */
export function atajosDePrecioCombo(cuenta: CuentaDelCombo): AtajoDePrecio[] {
  const separado = aCents(cuenta.porSeparado);
  if (separado <= 0) return [];
  const paso = separado >= 2000 ? 100 : 50;
  const costo = cuenta.costo != null && cuenta.costo > 0 ? aCents(cuenta.costo) : null;
  const vistos = new Set<number>();
  const salida: AtajoDePrecio[] = [];
  for (const pct of [5, 10, 15] as const) {
    // Redondeo «medio hacia arriba» en enteros: separado × (100 − pct) ÷ 100 ÷ paso.
    const enPasos = Math.floor((2 * separado * (100 - pct) + 100 * paso) / (200 * paso));
    const precio = enPasos * paso;
    if (precio <= 0 || precio >= separado || vistos.has(precio)) continue;
    if (costo != null && precio <= costo) continue;
    vistos.add(precio);
    salida.push({ pct, precio: deCents(precio), ganancia: cuenta.costo == null ? null : deCents(precio - aCents(cuenta.costo)) });
  }
  return salida;
}

/**
 * Cuántos combos alcanzan con el stock de hoy; null = sin tope (todo lo que lleva
 * se vende sin stock). Usa la misma cuenta que el carrito del punto de venta
 * (`entranMas`), así que una caja y su suelto en el mismo combo no cuentan
 * dos veces las mismas unidades.
 */
export function cuantosAlcanzan(
  lineas: readonly Pick<LineaDeCombo, "ingredienteId" | "cantidad">[],
  catalogo: readonly Producto[],
): number | null {
  const validas = lineas.filter((l) => unidades(l.cantidad) > 0);
  if (validas.length === 0) return null;
  const virtual = {
    id: -1,
    tipoProducto: "SERVICIO",
    descuentaComponentes: true,
    componentes: validas.map((l) => ({ ingredienteId: l.ingredienteId, cantidad: l.cantidad })),
  } as Producto;
  if (!llevaComponentes(virtual)) return null;
  const n = entranMas(indexar(catalogo), [], virtual);
  return Number.isFinite(n) ? Math.floor(n) : null;
}

/**
 * El nombre que se propone: «2 x PACEÑA BOTELLA 710ML» con uno solo, «A + 2 x B»
 * con varios. Mientras la persona no lo toque, sigue a lo que elige.
 */
export function nombreSugerido(lineas: readonly Pick<LineaDeCombo, "nombre" | "cantidad">[]): string {
  const partes = lineas.map((l) => {
    const n = unidades(l.cantidad);
    return n > 1 || lineas.length === 1 ? `${n || 1} x ${l.nombre}` : l.nombre;
  });
  return partes.join(" + ").slice(0, 200);
}

/** Lo que el combo ofrece primero: el ícono del primer artículo que lo tenga. */
export function iconoSugerido(lineas: readonly { ingredienteId: number }[], catalogo: readonly Producto[]): string | null {
  const primero = lineas[0] && catalogo.find((p) => p.id === lineas[0].ingredienteId);
  return primero?.icono ?? null;
}

/** Lo que se gana por unidad de un artículo de la lista (precio − costo a centavos); null si falta alguno. */
export function gananciaUnitaria(p: Pick<Producto, "precio" | "costo">): number | null {
  if (p.precio == null || p.costo == null || !(p.costo > 0)) return null;
  return deCents(aCents(p.precio) - aCents(round2(p.costo)));
}

export interface CuentaDeUnCombo {
  /** Lo que sumarían sus artículos a su precio; null si alguno no está en el catálogo o no tiene precio visible. */
  porSeparado: number | null;
  /** Precio − costo del combo, a centavos; null sin costo cargado o sin permiso para verlo. */
  ganancia: number | null;
}

/**
 * Para el detalle de un combo ya guardado: «Por separado» y «Ganás», con lo que
 * lleva y lo que dice el catálogo. Un artículo que ya no está no se inventa: sin
 * todos los precios no hay «por separado».
 */
export function cuentaDeUnCombo(
  combo: Pick<Producto, "componentes" | "precio" | "costo">,
  catalogo: readonly Pick<Producto, "id" | "precio">[],
): CuentaDeUnCombo {
  let cents = 0;
  let completo = combo.componentes.length > 0;
  for (const c of combo.componentes) {
    const precio = catalogo.find((p) => p.id === c.ingredienteId)?.precio;
    if (precio == null) {
      completo = false;
      break;
    }
    cents += aCents(precio) * unidades(c.cantidad);
  }
  const conCosto = combo.precio != null && combo.costo != null && combo.costo > 0;
  return {
    porSeparado: completo ? deCents(cents) : null,
    ganancia: conCosto ? deCents(aCents(combo.precio!) - aCents(round2(combo.costo!))) : null,
  };
}
