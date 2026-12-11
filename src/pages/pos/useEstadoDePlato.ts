import { useState } from "react";
import {
  armadoDeMarcas,
  mismasPiezas,
  opcionesDePresa,
  totalDePiezas,
  type MarcasHoja,
} from "../../lib/recetas/armado";
import type { Armado, RecetaPlatoPos } from "../../types";

/**
 * Lo marcado en el editor de UN plato (`EditorDePlato`): la hoja de un plato
 * y el «Más» de la hoja plato por plato lo usan igual.
 */

/** Las presas que marcó el plato. */
export type PiezasMarcadas = NonNullable<MarcasHoja["piezas"]>;

/** «Otra combinación» abierta de entrada si lo marcado no es ninguna de las presas de siempre («contra y ala»). */
function otraAlAbrir(receta: RecetaPlatoPos, conPresa: boolean, marcas: MarcasHoja): boolean {
  return (
    conPresa &&
    receta.presas === 2 &&
    !!marcas.piezas &&
    !opcionesDePresa(receta.presas).some((o) => mismasPiezas(o.piezas, marcas.piezas))
  );
}

/**
 * Lo marcado de un plato, si «Otra combinación» está abierta y si lo está la
 * «Cocción» (de entrada, sólo si el armado ya traía cocciones). `cargar` lo
 * reemplaza (el detalle de otro plato) con la misma regla de apertura.
 */
export function useEstadoDePlato(receta: RecetaPlatoPos, conPresa: boolean, inicial: MarcasHoja) {
  const [marcas, setMarcas] = useState<MarcasHoja>(inicial);
  const [otra, setOtra] = useState(() => otraAlAbrir(receta, conPresa, inicial));
  const [coccionAbierta, setCoccionAbierta] = useState(inicial.cocciones.length > 0);
  const armadas = otra ? totalDePiezas(marcas.piezas) : 0;
  return {
    marcas,
    setMarcas,
    otra,
    setOtra,
    coccionAbierta,
    setCoccionAbierta,
    /** Cuántas presas lleva armadas «Otra combinación» (0 si está cerrada). */
    armadas,
    /** Una de las presas de la hoja está marcada (en «Otra combinación» no hay ninguna «misma» que tocar). */
    presaMarcada: !otra && !!marcas.piezas,
    armado: armadoDeMarcas(marcas, receta) as Armado | undefined,
    cargar: (m: MarcasHoja) => {
      setMarcas(m);
      setOtra(otraAlAbrir(receta, conPresa, m));
      setCoccionAbierta(m.cocciones.length > 0);
    },
  };
}

export type EstadoDePlato = ReturnType<typeof useEstadoDePlato>;
