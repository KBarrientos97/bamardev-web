import type { Armado, GuarnicionPos, RecetaPlatoPos } from "../../types";
import {
  admitePresa,
  ajustarCocciones,
  alternarGuarnicion,
  armadoDeMarcas,
  firmaDeArmado,
  marcasDelArmado,
  mismasPiezas,
  totalDePiezas,
  type MarcasHoja,
} from "./armado";

/**
 * «Plato por plato» (CONTRATO-plato-por-plato §2.3, pedido de Kevin, 9-dic): con
 * una línea de 4 cuartos, «2 pierna, 1 sin arroz, 1 sin papa» pedía abrir la
 * hoja tres veces, bajar un contador y llevar la cuenta de cuál línea era
 * cuál; ahí se equivocaba el cajero. Ahora la hoja muestra un renglón por plato
 * y estas funciones son las reglas de esos renglones, sin pantalla.
 *
 * Es la MISMA tabla de casos que `PlatosDeLinea.kt` de Android: si se toca una,
 * se toca la otra.
 */

type Piezas = NonNullable<MarcasHoja["piezas"]>;

/** Lo marcado en un plato de la línea y si es de los de mesa (los primeros `enMesa`). */
export interface PlatoDeLinea {
  marcas: MarcasHoja;
  mesa: boolean;
}

/** Los platos que quedan con el mismo armado: una línea del carrito. */
export interface Grupo {
  armado: Armado | undefined;
  cantidad: number;
  /** Cuántos de esos platos son de mesa. */
  enMesa: number;
}

/**
 * Un plato por unidad de la línea, todos con lo que ya decía la línea. Con la
 * presa a la vista, unas presas que no suman las del plato se descartan (la
 * misma regla de la hoja de un plato). Los primeros `enMesa` son de mesa: por
 * eso el renglón dice cuál es cuál cuando la línea es mixta.
 */
export function platosDeLaLinea(
  armado: Armado | undefined,
  receta: RecetaPlatoPos,
  cantidad: number,
  enMesa: number,
): PlatoDeLinea[] {
  const base = marcasDelArmado(armado, receta);
  // Las cocciones se recortan con la presa: si la presa se descarta, la contra
  // a la brasa de un plato que ya no lleva contra se cae con ella.
  const marcas: MarcasHoja = ajustarCocciones(
    admitePresa(receta) && base.piezas && totalDePiezas(base.piezas) !== receta.presas ? { ...base, piezas: null } : base,
    receta,
  );
  const n = Math.max(1, Math.floor(cantidad));
  return Array.from({ length: n }, (_, i) => ({
    // Cada plato su propio array de cocciones: tocar el de un plato no mueve el de otro.
    marcas: {
      ...marcas,
      fuera: [...marcas.fuera],
      cocciones: marcas.cocciones.map((c) => ({ insumoId: c.insumoId, piezas: { ...c.piezas } })),
    },
    mesa: i < enMesa,
  }));
}

const cambiarPlato = (platos: PlatoDeLinea[], i: number, f: (m: MarcasHoja) => MarcasHoja): PlatoDeLinea[] =>
  platos.map((p, j) => (j === i ? { ...p, marcas: f(p.marcas) } : p));

/**
 * La presa del plato i: la misma que ya tenía se quita (opcional al editar); otra,
 * se pone. Las cocciones del plato se ajustan a la presa nueva (CONTRATO-coccion-presas §5.3).
 */
export function marcarPresa(platos: PlatoDeLinea[], i: number, piezas: Piezas, receta: RecetaPlatoPos): PlatoDeLinea[] {
  return cambiarPlato(platos, i, (m) =>
    ajustarCocciones({ ...m, piezas: m.piezas && mismasPiezas(m.piezas, piezas) ? null : piezas }, receta),
  );
}

/** Tocar una guarnición del plato i: la saca o la vuelve a poner (`alternarGuarnicion`). */
export function alternarGuarnicionEn(platos: PlatoDeLinea[], i: number, g: GuarnicionPos): PlatoDeLinea[] {
  return cambiarPlato(platos, i, (m) => alternarGuarnicion(m, g));
}

/** Las presas que llevan TODOS los platos, si son las mismas; si no, null. */
export function presaDeTodos(platos: PlatoDeLinea[]): Piezas | null {
  const primera = platos[0]?.marcas.piezas;
  if (!primera || totalDePiezas(primera) === 0) return null;
  return platos.every((p) => p.marcas.piezas && mismasPiezas(p.marcas.piezas, primera)) ? primera : null;
}

/** El renglón «Todos»: si ya la llevan todos, se quita en todos; si no, todos esa. */
export function marcarPresaATodos(platos: PlatoDeLinea[], piezas: Piezas, receta: RecetaPlatoPos): PlatoDeLinea[] {
  const comun = presaDeTodos(platos);
  const quitar = comun !== null && mismasPiezas(comun, piezas);
  return platos.map((p) => ({ ...p, marcas: ajustarCocciones({ ...p.marcas, piezas: quitar ? null : piezas }, receta) }));
}

/** La guarnición g está afuera en TODOS los platos. */
export function fueraEnTodos(platos: PlatoDeLinea[], g: GuarnicionPos): boolean {
  return platos.length > 0 && platos.every((p) => p.marcas.fuera.includes(g.insumoId));
}

/**
 * «Los 6 sin fideo» de un toque. Si ya está afuera en todos, se vuelve a poner;
 * si no, se saca en los que la tienen puesta. Va plato por plato con
 * `alternarGuarnicion`, así respeta el «puro» de cada uno.
 */
export function alternarGuarnicionATodos(platos: PlatoDeLinea[], g: GuarnicionPos): PlatoDeLinea[] {
  const volver = fueraEnTodos(platos, g);
  return platos.map((p) => {
    const afuera = p.marcas.fuera.includes(g.insumoId);
    return afuera === volver ? { ...p, marcas: alternarGuarnicion(p.marcas, g) } : p;
  });
}

/**
 * El plato se puede guardar: sin presa marcada, o con presas que suman las del
 * plato («Otra combinación» a medias no). Un plato sin presa que elegir
 * conserva la que traía la línea y no frena nada (como la hoja de un plato).
 */
export function platoListo(marcas: MarcasHoja, receta: RecetaPlatoPos): boolean {
  if (!admitePresa(receta) || !marcas.piezas) return true;
  return totalDePiezas(marcas.piezas) === receta.presas;
}

/**
 * Los platos agrupados por armado, en el orden en que aparece cada uno por
 * primera vez: cada grupo es una línea del carrito.
 */
export function repartir(platos: PlatoDeLinea[], receta: RecetaPlatoPos): Grupo[] {
  const grupos = new Map<string, Grupo>();
  for (const p of platos) {
    const armado = armadoDeMarcas(p.marcas, receta);
    const firma = firmaDeArmado(armado);
    const g = grupos.get(firma) ?? { armado, cantidad: 0, enMesa: 0 };
    g.cantidad += 1;
    if (p.mesa) g.enMesa += 1;
    grupos.set(firma, g);
  }
  return [...grupos.values()];
}
