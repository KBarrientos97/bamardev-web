import type { Categoria, Producto, TipoProducto } from "../../types";
import { admiteComboQueDescuenta } from "../../lib/rubro";

/**
 * «Combo» de la pastelería (11-dic): un Elaborado (SERVICIO) con la marca
 * `descuentaComponentes` que, al venderse, descuenta del stock de lo que lleva.
 *
 * NO es el COMPUESTO: ese tiene stock PROPIO (cuántos combos armó el local) y
 * lo cuentan el tablero, la valorización y el conteo. Y tampoco es un valor
 * nuevo de `tipoProducto`: hay apps viejas en producción que lo leen. Por eso
 * el selector tiene un pseudo-valor (`TIPO_COMBO_DESCUENTA`), como «Producción».
 * En un rubro que no lo admite (`admiteComboQueDescuenta`) la marca se ignora.
 */
export const TIPO_COMBO_DESCUENTA = "COMBO_DESCUENTA";

export function esComboQueDescuenta(
  p: Pick<Producto, "tipoProducto" | "descuentaComponentes">,
  rubro: string | null | undefined,
): boolean {
  return admiteComboQueDescuenta(rubro) && p.tipoProducto === "SERVICIO" && p.descuentaComponentes === true;
}

/** Lo que el selector de «Tipo» deja puesto en el formulario al elegir un valor. */
export interface TipoElegido {
  tipo: TipoProducto;
  conReceta: boolean;
  produccion: boolean;
  comboDescuenta: boolean;
}

/**
 * Los valores del selector son los de `TipoProducto` más tres pseudo-tipos
 * («RECETA», «PRODUCCION» y el combo): cada uno se apoya en un tipo real.
 */
export function aplicarTipo(elegido: string): TipoElegido {
  const base: TipoElegido = { tipo: elegido as TipoProducto, conReceta: false, produccion: false, comboDescuenta: false };
  if (elegido === "RECETA") return { ...base, tipo: "SERVICIO", conReceta: true };
  if (elegido === "PRODUCCION") return { ...base, tipo: "ALMACENABLE", produccion: true };
  if (elegido === TIPO_COMBO_DESCUENTA) return { ...base, tipo: "SERVICIO", comboDescuenta: true };
  return base;
}

/** El valor que muestra el selector para lo que está puesto. */
export function valorDelTipo(e: Omit<TipoElegido, never>): string {
  if (e.comboDescuenta) return TIPO_COMBO_DESCUENTA;
  if (e.produccion) return "PRODUCCION";
  if (e.conReceta) return "RECETA";
  return e.tipo;
}

/**
 * Qué puede llevar un combo que descuenta: artículos con stock (Producto o
 * Producción), no insumos, no dados de baja, ni él mismo ni los que ya lleva.
 * Un Elaborado no tiene stock que descontar, y otro combo tampoco: el backend
 * los rechaza.
 */
export function candidatosDeCombo(
  productos: Producto[],
  categorias: Pick<Categoria, "id" | "esInsumo">[],
  propioId: number | undefined,
  yaElegidos: { ingredienteId: number }[],
): Producto[] {
  const insumos = new Set(categorias.filter((c) => c.esInsumo).map((c) => c.id));
  return productos.filter(
    (p) =>
      p.id !== propioId &&
      p.tipoProducto === "ALMACENABLE" &&
      p.habilitado !== false &&
      !(p.categoria && insumos.has(p.categoria.id)) &&
      !yaElegidos.some((c) => c.ingredienteId === p.id),
  );
}

/** La cantidad de un componente del combo: entera y de 1 para arriba. */
export const cantidadEnteraValida = (n: number) => Number.isInteger(n) && n >= 1;
