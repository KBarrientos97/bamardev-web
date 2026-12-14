import { qs, request } from "../../../lib/api";

/**
 * Cliente del sueldo por día del personal del billar (CONTRATO-sueldos-billar,
 * Kevin, 13-dic). El pago en sí NO viaja por acá: es un movimiento de efectivo
 * con motivo SUELDO (`api.crearMovimientoCaja` con `sueldo`); esto es la gente
 * y sus montos.
 */

/** Una persona del personal del billar, con lo que se le paga. */
export interface PersonaSueldo {
  id: number;
  nombre: string;
  cargo: string | null;
  /** Tiene usuario del sistema. Sin usuario es gente que no entra (quien limpia). */
  conUsuario: boolean;
  activo: boolean;
  /** Lo que se le paga por día; null = no cargado. */
  sueldoDiaBs: number | null;
  /** Lo que vale cada hora extra; null = no cargado. */
  horaExtraBs: number | null;
  /** Lo ya pagado hoy (pagos que no se anularon), para avisar del doble pago. */
  pagadoHoy: number;
}

export interface AltaPersonaInput {
  nombre: string;
  telefono?: string;
  sueldoDiaBs?: number;
  horaExtraBs?: number;
}

export interface CambioPersonaInput {
  /** null = borrar el monto cargado. */
  sueldoDiaBs?: number | null;
  horaExtraBs?: number | null;
  /** Sólo gente sin usuario: a quien tiene login se lo cambia en Usuarios. */
  nombre?: string;
  activo?: boolean;
}

export const apiSueldos = {
  /** Sólo `billar.admin`. Activos primero y por nombre. */
  personal: (incluirInactivos = false) =>
    request<PersonaSueldo[]>(`/billar/sueldos/personal${qs({ incluirInactivos: incluirInactivos ? "true" : undefined })}`),
  altaPersona: (input: AltaPersonaInput) =>
    request<PersonaSueldo>("/billar/sueldos/personal", { method: "POST", body: JSON.stringify(input) }),
  cambiarPersona: (id: number, input: CambioPersonaInput) =>
    request<PersonaSueldo>(`/billar/sueldos/personal/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
};
