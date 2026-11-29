import { vaPorCantidad } from "../../../lib/recetas/calculo";
import { apiRecetas } from "../../../lib/recetas/api";

/**
 * Un plato «Con receta» que pasa a otro tipo en Artículos: la receta se guarda
 * como está pero deja de usarse (`conReceta: false`, CONTRATO-recetas-plato
 * §2.3). Va ANTES del PATCH del artículo: mientras el plato sigue con receta, el
 * backend ignora el costo escrito a mano, y el `PUT` sólo vale sobre un
 * elaborado.
 *
 * Se guardan los renglones cuyos insumos siguen listos para recetas: uno dado de
 * baja haría rechazar el `PUT`, y entonces el plato no se podría cambiar de tipo.
 * Un renglón por cantidad (29-nov) sólo pide que el insumo siga vigente; uno por
 * porciones, además, su rinde. Cada uno viaja con su medida: `porciones` o
 * `cantidad`, nunca las dos.
 */
export async function apagarReceta(platoId: number): Promise<void> {
  const [receta, insumos] = await Promise.all([apiRecetas.receta(platoId), apiRecetas.insumos()]);
  const porId = new Map(insumos.map((i) => [i.id, i]));
  const sirve = (l: (typeof receta.lineas)[number]) => {
    const i = porId.get(l.insumoId);
    return !!i && (vaPorCantidad(l) || i.configurado);
  };
  await apiRecetas.guardar(platoId, {
    conReceta: false,
    lineas: receta.lineas.filter(sirve).map((l) => ({
      insumoId: l.insumoId,
      ...(vaPorCantidad(l) ? { cantidad: l.cantidad! } : { porciones: l.porciones! }),
      grupo: l.grupo,
      puro: l.grupo === "GUARNICION" && l.puro,
    })),
  });
}
