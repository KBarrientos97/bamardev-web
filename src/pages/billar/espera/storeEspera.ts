import { useEffect, useSyncExternalStore } from "react";
import { ApiError } from "../../../lib/api";
import { billar } from "../store";
import { apiEspera, type EsperaNueva } from "./apiEspera";
import type { Espera } from "./ListaEspera.datos";

/**
 * La lista de espera en memoria. Es un store suelto (como el del billar)
 * porque la leen tres lugares que no se tocan entre sí: el botón del
 * encabezado (el número), el diálogo y el aviso «se liberó una mesa».
 */

export interface EstadoEspera {
  lista: Espera[];
  cargado: boolean;
  /** Por qué falló la última carga; null si anduvo. */
  error: string | null;
}

let estado: EstadoEspera = { lista: [], cargado: false, error: null };
const oyentes = new Set<() => void>();

function cambiar(sig: EstadoEspera) {
  estado = sig;
  for (const f of oyentes) f();
}

const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => oyentes.delete(f);
};

export const useEspera = () => useSyncExternalStore(suscribir, () => estado);

const mensaje = (err: unknown, otro: string) => (err instanceof Error && err.message ? err.message : otro);

/** Cuántos pedidos están en vuelo: una respuesta vieja no pisa a una más nueva. */
let vuelta = 0;

export async function recargarEspera(sucursalId: number | null): Promise<void> {
  const mia = ++vuelta;
  try {
    const lista = await apiEspera.listar(sucursalId);
    if (mia !== vuelta) return;
    cambiar({ lista, cargado: true, error: null });
  } catch (err) {
    if (mia !== vuelta) return;
    // Se conserva la lista que había: una falla de red no vacía la espera.
    cambiar({ ...estado, cargado: true, error: mensaje(err, "No se pudo traer la lista de espera") });
  }
}

/** Cada cuánto se vuelve a pedir: otro cajero también anota y atiende. */
const CADA_MS = 15_000;

/**
 * Mantiene la lista al día mientras la pantalla la mira. Con la pestaña
 * escondida no pregunta; al volver, pregunta enseguida.
 */
export function useSondeoEspera(sucursalId: number | null) {
  useEffect(() => {
    if (sucursalId == null) return;
    const traer = () => {
      if (!document.hidden) void recargarEspera(sucursalId);
    };
    traer();
    const reloj = setInterval(traer, CADA_MS);
    document.addEventListener("visibilitychange", traer);
    return () => {
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", traer);
    };
  }, [sucursalId]);
}

export async function anotarEspera(datos: EsperaNueva, sucursalId: number | null): Promise<void> {
  await apiEspera.anotar({ ...datos, sucursalId });
  await recargarEspera(sucursalId);
}

/** «Se fue» o «Atendido». Un 409 ESPERA_CERRADA es que otro cajero ya lo hizo: se recarga y listo. */
export async function cerrarEspera(
  id: number,
  como: "ATENDIDO" | "SE_FUE",
  sucursalId: number | null,
  mesaId?: number,
): Promise<void> {
  try {
    await apiEspera.cerrar(id, como, mesaId);
  } catch (err) {
    if (!(err instanceof ApiError && err.codigo === "ESPERA_CERRADA")) throw err;
  }
  await recargarEspera(sucursalId);
}

/**
 * Después de abrir la mesa para alguien de la lista: se lo marca atendido. Si
 * falla, la mesa ya está abierta y no se deshace: se avisa para que el cajero
 * lo saque a mano, en vez de dejarlo en la lista como si siguiera esperando.
 */
export async function atenderEspera(espera: { id: number; nombre: string }, mesaIdInterno: number, sucursalId: number | null) {
  try {
    await cerrarEspera(espera.id, "ATENDIDO", sucursalId, mesaIdInterno);
  } catch {
    billar.avisar({
      tono: "ambar",
      titulo: `${espera.nombre} sigue en la lista de espera`,
      texto: "La mesa se abrió, pero no se pudo sacarlo de la lista. Sacalo a mano desde «Espera».",
    });
  }
}
