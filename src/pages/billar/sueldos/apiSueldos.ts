import { qs, request } from "../../../lib/api";

/**
 * Cliente del sueldo por día del personal del billar (CONTRATO-sueldos-billar,
 * Kevin, 13-dic). El pago en sí NO viaja por acá: es un movimiento de efectivo
 * con motivo SUELDO (`api.crearMovimientoCaja` con `sueldo`); esto es la gente
 * y sus montos. La semana entera, con la plata guardada, sí (`pagarSemana`):
 * crea su gasto operativo.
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

/** Un día de la semana que ya tiene un pago: de la caja, o de un «Pagar la semana» anterior. */
export interface DiaPagado {
  /** `yyyy-MM-dd`, el día de la jornada. */
  dia: string;
  por: "CAJA" | "SEMANA";
  monto: number;
}

export interface PersonaSemana {
  id: number;
  nombre: string;
  cargo: string | null;
  sueldoDiaBs: number | null;
  horaExtraBs: number | null;
  pagados: DiaPagado[];
  /** Gastos de Sueldos cargados a mano que pueden ser esta misma semana. */
  sueltos: { id: number; concepto: string; dia: string; monto: number }[];
}

export interface SemanaSueldos {
  lunes: string;
  domingo: string;
  /** «21 al 27 dic». */
  texto: string;
  /** Los siete, de lunes a domingo. */
  dias: string[];
  anterior: string;
  /** null: la que sigue todavía no empezó. */
  siguiente: string | null;
  personas: PersonaSemana[];
}

export interface PagarSemanaInput {
  personalId: number;
  lunes: string;
  dias: string[];
  sueldoDiaBs: number;
  horasExtra: number;
  /** El total que se ve: si la hora extra cambió mientras tanto, 409 `SUELDO_CAMBIO`. */
  monto: number;
  /** null = todavía no se pagó: queda pendiente. */
  metodoPago: "EFECTIVO" | "QR" | null;
  sucursalId: number | null;
  /** Eligió a propósito un día que ya tenía un pago. */
  confirmarRepetido?: boolean;
}

export const apiSueldos = {
  /** Sólo `billar.admin`. Activos primero y por nombre. */
  personal: (incluirInactivos = false) =>
    request<PersonaSueldo[]>(`/billar/sueldos/personal${qs({ incluirInactivos: incluirInactivos ? "true" : undefined })}`),
  /** La gente y qué días ya se pagaron. Sin `lunes`, la última semana que terminó. */
  semana: (lunes?: string) => request<SemanaSueldos>(`/billar/sueldos/semana${qs({ lunes })}`),
  /** «Pagar la semana»: un gasto operativo de Sueldos, pagado o pendiente. */
  pagarSemana: (input: PagarSemanaInput) =>
    request<{ gastoId: number; semana: SemanaSueldos }>("/billar/sueldos/semana", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  altaPersona: (input: AltaPersonaInput) =>
    request<PersonaSueldo>("/billar/sueldos/personal", { method: "POST", body: JSON.stringify(input) }),
  cambiarPersona: (id: number, input: CambioPersonaInput) =>
    request<PersonaSueldo>(`/billar/sueldos/personal/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
};
