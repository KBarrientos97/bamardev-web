import { qs, request } from "../../../lib/api";
import type { FilaSocio } from "./reparto";

/**
 * Cliente del Reparto entre socios (CONTRATO-billar-club-12dic §E). El reparto
 * se calcula en la pantalla con `reparto.ts` y el backend lo recalcula al
 * cerrar el mes; la ganancia del mes NO sale de acá: la trae la misma carga
 * del Estado de resultado.
 */

export interface AjustesSocios {
  reservaPct: number;
  arrastrarPerdidas: boolean;
  registrarRetiros: boolean;
}

export interface Socio {
  id: number;
  nombre: string;
  porcentaje: number;
  activo: boolean;
}

/** Un socio al guardar: sin `id` es nuevo. */
export interface SocioInput {
  id?: number;
  nombre: string;
  porcentaje: number;
  activo: boolean;
}

export interface ConfigSocios {
  ajustes: AjustesSocios;
  socios: Socio[];
}

export type OrigenRetiro = "CAJA" | "BANCO" | "OTRO";

export interface Retiro {
  id: number;
  socioId: number;
  socio: string;
  /** AAAA-MM-DD */
  fecha: string;
  monto: number;
  origen: OrigenRetiro;
  nota: string | null;
  /** Salió de la caja: se anula desde los movimientos de la caja. */
  deCaja: boolean;
  anulado: boolean;
  anuladoMotivo: string | null;
}

/** La foto de un mes ya repartido: lo que vio el dueño al cerrarlo. */
export interface CierreMes {
  mes: string;
  utilidadNeta: number;
  perdidaAnterior: number;
  reservaPct: number;
  reservaBs: number;
  aRepartir: number;
  perdidaQueSigue: number;
  detalle: FilaSocio[];
  cerradoEn: string;
}

export interface MesSocios {
  mes: string;
  cerrado: CierreMes | null;
  /** Es el último mes cerrado: el único que se reabre. */
  reabrible: boolean;
  anterior: { mes: string | null; perdidaQueSigue: number; saldos: Record<string, number> };
  mesesSinCerrar: string[];
  /** Los retiros del mes, sin los anulados. */
  retiros: Retiro[];
}

export interface RetiroInput {
  socioId: number;
  fecha: string;
  monto: number;
  origen: OrigenRetiro;
  nota?: string;
}

const json = (body: unknown) => ({ body: JSON.stringify(body) });

export const apiSocios = {
  leer: () => request<ConfigSocios>("/socios"),
  guardar: (config: { ajustes: AjustesSocios; socios: SocioInput[] }) =>
    request<ConfigSocios>("/socios", { method: "PUT", ...json(config) }),
  mes: (mes: string) => request<MesSocios>(`/socios/mes/${mes}`),
  cerrar: (mes: string, utilidadNeta: number) =>
    request<CierreMes>(`/socios/mes/${mes}/cerrar`, { method: "POST", ...json({ utilidadNeta }) }),
  reabrir: (mes: string) => request<{ mensaje: string }>(`/socios/mes/${mes}`, { method: "DELETE" }),
  retiros: (mes: string) => request<Retiro[]>(`/socios/retiros${qs({ mes })}`),
  registrarRetiro: (input: RetiroInput) => request<Retiro>("/socios/retiros", { method: "POST", ...json(input) }),
  anularRetiro: (id: number, motivo: string) =>
    request<Retiro>(`/socios/retiros/${id}/anular`, { method: "POST", ...json({ motivo }) }),
  /** Los socios activos para el selector de la caja (vacío con los retiros apagados). */
  paraRetiro: () => request<{ id: number; nombre: string }[]>("/socios/para-retiro"),
};
