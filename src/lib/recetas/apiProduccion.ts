import { qs, request } from "../api";
import type {
  ListaPreparados,
  ListaProducciones,
  Preparado,
  ProducirInput,
  Produccion,
  RecetaPreparadoInput,
} from "./tiposProduccion";

/**
 * Cliente de los preparados y la producción (CONTRATO-produccion-mermas §3.3 y
 * §3.4). Pasa por el mismo `request` que el resto de la app; acá sólo se arman
 * las rutas, como en `lib/recetas/api.ts`. Toda la regla (lo que se descuenta,
 * el costo, la cascada a los platos) vive en el backend; con «Preparaciones y
 * producción» apagado cada ruta responde 400.
 *
 * Un preparado se crea y se edita como un insumo (`api.crearInsumo` /
 * `actualizarInsumo` con `sePrepara`); acá van su receta y lo que se prepara.
 */

const json = (body: unknown) => ({ body: JSON.stringify(body) });

/** `sucursalId` sólo si hay uno: sin él, el backend usa el criterio de `GET /insumos`. */
const deSucursal = (sucursalId?: number | null) => qs({ sucursalId: sucursalId ?? undefined });

export const apiProduccion = {
  /** Los preparados con su receta y el stock de lo que llevan (`insumos.gestionar` o `catalogo.editar`). */
  preparados: (sucursalId?: number | null) =>
    request<ListaPreparados>(`/produccion/preparados${deSucursal(sucursalId)}`),

  /** Reemplaza la receta entera del preparado y lo que sale con ella (`insumos.gestionar`). Devuelve el preparado. */
  guardarReceta: (preparadoId: number, input: RecetaPreparadoInput) =>
    request<Preparado>(`/produccion/preparados/${preparadoId}/receta`, { method: "PUT", ...json(input) }),

  /** «Preparar»: descuenta los insumos y suma lo preparado (`insumos.gestionar`). */
  producir: (input: ProducirInput) => request<Produccion>("/produccion", { method: "POST", ...json(input) }),

  /**
   * Lo que se preparó, de la más nueva a la más vieja (hasta 200). `desde` y
   * `hasta` son días `AAAA-MM-DD` del negocio, los dos incluidos («hoy» es
   * `desde=hoy&hasta=hoy`); sin fechas, los últimos 7 días.
   */
  producciones: (filtro: { desde?: string; hasta?: string; sucursalId?: number | null } = {}) =>
    request<ListaProducciones>(
      `/produccion${qs({ desde: filtro.desde, hasta: filtro.hasta, sucursalId: filtro.sucursalId ?? undefined })}`,
    ),

  /** Vuelven los insumos y se saca lo preparado. Si ya se usó parte de lo preparado, 400. */
  anular: (id: number) => request<Produccion>(`/produccion/${id}/anular`, { method: "POST", ...json({}) }),
};

/**
 * La clave de un envío: la misma dos veces devuelve la producción ya hecha.
 * `crypto.randomUUID` sólo existe en contexto seguro (https o localhost); el
 * respaldo no necesita ser criptográfico, como en el cobro del punto de venta.
 */
export function nuevaClaveDeEnvio(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
