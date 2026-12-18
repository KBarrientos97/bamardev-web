import { Select } from "../../components/ui";
import { api } from "../../lib/api";
import { useApi } from "../../lib/useApi";
import type { CategoriaGasto } from "../../types";

/**
 * «Sólo registro la compra» (17-dic): lo que no se mide ni va en una receta
 * (servilletas, vasos y cubiertos descartables). Cada compra aprobada pasa sola
 * a Gastos, en la categoría elegida (Descartables de fábrica), y resta de la
 * ganancia del mes. Lo comparten la ficha con recetas y la ficha de siempre.
 */

/** La categoría de fábrica: la que usa el backend cuando no se elige otra. */
export const GASTO_POR_DEFECTO = "DESCARTABLES";
const NOMBRE_POR_DEFECTO = "Descartables";

/** Van debajo de la línea de la ganancia: el backend no las acepta para una compra. */
const NO_ADMITIDAS = ["GASTOS_FINANCIEROS", "IMPUESTOS"];

/** Las categorías activas a las que puede ir una compra, sin las que van bajo la línea. */
export function categoriasDeCompra(lista: readonly CategoriaGasto[] | null | undefined): CategoriaGasto[] {
  return (lista ?? []).filter((c) => c.activa !== false && !NO_ADMITIDAS.includes(c.codigo));
}

/**
 * Lo que explica la opción, con el nombre de la categoría elegida. Una sola
 * frase para la ficha con recetas y la de siempre.
 */
export function textoSoloRegistro(categoria: string): string {
  return `No va en las recetas ni se descuenta: cada compra pasa sola a Gastos › ${categoria} y resta de la ganancia del mes. Para servilletas, vasos y cubiertos descartables, o lo que no vale la pena medir.`;
}

/** «Va en 1 receta» / «Va en 3 recetas: sacalo de ahí primero.» */
export function textoVaEnRecetas(n: number): string {
  return `Va en ${n} ${n === 1 ? "receta" : "recetas"}: sacalo de ahí primero.`;
}

/**
 * Las categorías de gasto, sólo si el usuario puede verlas (permiso de Gastos y
 * la función en su plan). Sin permiso no se pide nada (daría 403) y la ficha
 * dice «Descartables» fijo.
 */
export function useCategoriasDeGasto(puedeElegir: boolean): CategoriaGasto[] {
  const r = useApi<CategoriaGasto[]>(
    () => (puedeElegir ? api.getCategoriasGasto() : Promise.resolve([])),
    [puedeElegir],
  );
  return categoriasDeCompra(r.datos);
}

/** El nombre con que se muestra un código: el de la lista, o el de fábrica. */
export function nombreDeCategoria(codigo: string, categorias: readonly CategoriaGasto[], guardado?: string): string {
  const c = categorias.find((x) => x.codigo === codigo);
  if (c) return c.nombre;
  if (guardado) return guardado;
  return codigo === GASTO_POR_DEFECTO ? NOMBRE_POR_DEFECTO : codigo;
}

/**
 * «Va a Gastos ›» + la categoría: un selector si el usuario puede elegirla; si
 * no, el texto fijo. El renglón cae a dos líneas en el teléfono, sin cortarse.
 */
export function VaAGastos({
  codigo,
  nombreGuardado,
  categorias,
  onChange,
  puedeElegir,
}: {
  codigo: string;
  /** El nombre que ya trajo el backend (por si la lista todavía no llegó). */
  nombreGuardado?: string;
  categorias: readonly CategoriaGasto[];
  onChange: (codigo: string) => void;
  puedeElegir: boolean;
}) {
  const nombre = nombreDeCategoria(codigo, categorias, nombreGuardado);
  if (!puedeElegir || categorias.length === 0) {
    return <p className="text-[13px] font-semibold text-texto-2">Va a Gastos › {nombre}</p>;
  }
  // Si la categoría guardada ya no está en la lista (se desactivó), igual se ofrece para no cambiarla sin querer.
  const hay = categorias.some((c) => c.codigo === codigo);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <label htmlFor="gasto-categoria" className="text-[13px] font-semibold text-texto-2">
        Va a Gastos ›
      </label>
      <div className="min-w-[10rem] flex-1 sm:max-w-xs">
        <Select id="gasto-categoria" value={codigo} onChange={(e) => onChange(e.target.value)}>
          {!hay && <option value={codigo}>{nombre}</option>}
          {categorias.map((c) => (
            <option key={c.codigo} value={c.codigo}>
              {c.nombre}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}
