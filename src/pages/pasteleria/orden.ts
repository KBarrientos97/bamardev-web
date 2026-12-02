import { useCallback, useState } from "react";
import { normalizarConfigPos, ordenarCategorias } from "../../lib/configPos";
import { categorias, type CategoriaPasteleria } from "../../lib/pasteleria/catalogo";
import { useAuth } from "../../store/AuthContext";
import type { Categoria, Producto, SesionNegocio } from "../../types";
import { aplicarOrden, guardarOrden, leerOrden } from "../pos/ordenPos";

/**
 * El orden del punto de venta de la pastelería, con las reglas del POS de
 * siempre: los productos los acomoda cada cajero en su equipo (`ordenPos`) y
 * las categorías van al servidor (`useOrdenCategorias`): el dueño cambia las
 * del negocio, el cajero las suyas.
 */

/**
 * La clave del orden de los productos, aparte de la del POS común: «Modificar
 * venta» usa esa pantalla con sólo lo que se puede agregar (sin tortas por
 * tamaño ni precio libre) y, al reordenar ahí, guardaría un orden sin las
 * tortas.
 */
const claveDe = (alias: string | null | undefined) => `${alias || "sin_negocio"}.pasteleria`;

/** Lo guardado por este cajero, leído del equipo en el momento. */
export const ordenGuardado = (alias: string | null | undefined, username: string | null | undefined) =>
  leerOrden(claveDe(alias), username);

export function useOrdenDeProductos(): { orden: number[]; guardar: (ids: number[]) => void } {
  const { negocio, usuario } = useAuth();
  const alias = claveDe(negocio?.alias);
  const username = usuario?.username;
  const duenio = `${alias}/${username}`;
  const [leido, setLeido] = useState(() => ({ duenio, orden: leerOrden(alias, username) }));
  // Otro cajero entra en la misma máquina: el orden es de cada uno.
  if (leido.duenio !== duenio) setLeido({ duenio, orden: leerOrden(alias, username) });

  const guardar = useCallback(
    (orden: number[]) => {
      setLeido({ duenio, orden });
      guardarOrden(alias, username, orden);
    },
    [duenio, alias, username],
  );

  return { orden: leido.orden, guardar };
}

/**
 * Todo el catálogo en el orden del cajero. Sin nada guardado: la grilla como
 * sale de fábrica y detrás lo que hoy no se muestra, que así conserva su lugar
 * al guardar (un producto apagado en esta sucursal y no en otra).
 */
export function productosEnOrden(productos: Producto[], enGrilla: Producto[], orden: number[]): Producto[] {
  const mostrados = new Set(enGrilla.map((p) => p.id));
  return aplicarOrden([...enGrilla, ...productos.filter((p) => !mostrados.has(p.id))], orden, (p) => p.id);
}

/** El orden de categorías de la sesión (`negocio.pos`): el propio del cajero o el del negocio. */
export const leerConfigPos = (negocio: Pick<SesionNegocio, "pos"> | null | undefined) =>
  normalizarConfigPos(negocio?.pos);

/**
 * Todas las categorías en el orden elegido. Sin orden elegido, las de la grilla
 * como van apareciendo (lo de siempre, que no cambia al mover un producto) y
 * detrás las que hoy no tienen nada a la vista: al arrastrar se guardan todas.
 */
export function categoriasEnOrden(
  deFabrica: Producto[],
  delNegocio: Categoria[],
  orden: number[],
): CategoriaPasteleria[] {
  const conProductos = categorias(deFabrica);
  const ya = new Set(conProductos.map((c) => c.id));
  return ordenarCategorias([...conProductos, ...delNegocio.filter((c) => !ya.has(c.id))], orden);
}
