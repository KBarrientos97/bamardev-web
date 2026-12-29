import { qs, request } from "../../../lib/api";

/**
 * Cliente del sueldo del personal del billar (CONTRATO-sueldos-billar, Kevin,
 * 13-dic). El pago en el día con la caja NO viaja por acá: es un movimiento de
 * efectivo con motivo SUELDO (`api.crearMovimientoCaja` con `sueldo`); esto es
 * la gente y sus montos. El de un período, con la plata guardada, sí (`pagar`):
 * crea su gasto operativo.
 */

/** Cómo gana la persona. */
export type FormaSueldo = "HORA" | "DIA" | "SEMANA" | "MES" | "SEGUN_DIA";

/** Lo que gana un día de la semana quien gana según el día (lunes = 0). El que no está, no trabaja. */
export interface PatronDeDia {
  dia: number;
  forma: "HORA" | "DIA";
  montoBs: number;
}

/** Lo que se paga por un día: entero, medio o por horas. */
export interface PagoDeDia {
  /** `yyyy-MM-dd`. */
  dia: string;
  tipo: "DIA" | "MEDIO" | "HORA";
  /** Sólo por horas. */
  horas: number | null;
  /** Bs por hora, o lo de ese día. */
  tarifaBs: number;
}
/** Cada cuánto se le paga. */
export type CadaCuanto = "DIA" | "SEMANA" | "MES";

/** Una persona del personal del billar, con lo que se le paga. */
export interface PersonaSueldo {
  id: number;
  nombre: string;
  cargo: string | null;
  /** Tiene usuario del sistema. Sin usuario es gente que no entra (quien limpia). */
  conUsuario: boolean;
  activo: boolean;
  /** Cómo gana, y cuánto por cada hora, día, semana o mes (null = no cargado). */
  forma: FormaSueldo;
  montoBs: number | null;
  /** Si gana según el día: lo de cada uno, y lo que toca hoy (null = hoy no le toca). */
  porDia: PatronDeDia[];
  deHoy: PatronDeDia | null;
  /** Cada cuánto se le paga. El fijo por semana o por mes va con su ritmo. */
  cada: CadaCuanto;
  /** Lo que vale cada hora extra; null = no cargado. */
  horaExtraBs: number | null;
  /** Lo ya pagado hoy (pagos que no se anularon), para avisar del doble pago. */
  pagadoHoy: number;
  /** Hoy ya está pagado con la plata guardada: «semana 21 al 27 dic»; null = no. */
  pagadoAparte: string | null;
}

export interface AltaPersonaInput {
  nombre: string;
  telefono?: string;
  forma: FormaSueldo;
  montoBs: number | null;
  porDia?: PatronDeDia[];
  cada: CadaCuanto;
  horaExtraBs: number | null;
}

export interface CambioPersonaInput {
  forma?: FormaSueldo;
  porDia?: PatronDeDia[];
  cada?: CadaCuanto;
  /** null = borrar el monto cargado. */
  montoBs?: number | null;
  horaExtraBs?: number | null;
  /** Sólo gente sin usuario: a quien tiene login se lo cambia en Usuarios. */
  nombre?: string;
  activo?: boolean;
}

/** Un pago que ya se hizo y toca el período que se está mirando. */
export interface PagoHecho {
  /** «23 dic, de la caja», «semana 21 al 27 dic». */
  texto: string;
  /** Los días de este período que ya cubre; vacío si fueron sólo horas extra. */
  dias: string[];
  monto: number;
  /** Anotado, todavía sin pagar. */
  pendiente: boolean;
}

/** El período que le toca cobrar a una persona, y qué ya se le pagó en esas fechas. */
export interface PagosDePersona {
  personalId: number;
  periodo: {
    cada: CadaCuanto;
    /** El primer día y el último, `yyyy-MM-dd`. */
    desde: string;
    hasta: string;
    /** «Semana del 21 al 27 dic», «Enero 2027», «Dom 27 dic». */
    titulo: string;
    dias: string[];
    /** La jornada de hoy: los días que siguen todavía no se trabajaron. */
    hoy: string;
    anterior: string;
    /** null: el que sigue todavía no empezó. */
    siguiente: string | null;
  };
  pagos: PagoHecho[];
  /** Gastos de Sueldos cargados a mano que pueden ser este mismo pago. */
  sueltos: { id: number; concepto: string; dia: string; monto: number }[];
}

export interface PagarPersonalInput {
  personalId: number;
  cada: CadaCuanto;
  desde: string;
  /** Queda guardada con el pago: cambiarla después no lo toca. */
  forma: FormaSueldo;
  /** Bs por hora, por día, por semana o por mes; 0 según el día. */
  tarifaBs: number;
  /** Si gana por día. */
  dias?: string[];
  /** Lo de cada día: si gana según el día, o si alguno fue distinto. Va en vez de `dias`. */
  porDia?: PagoDeDia[];
  /** Si gana por hora. */
  horas?: number;
  horasExtra: number;
  /** A cuánto cada hora extra, en este pago. */
  valorHoraExtraBs: number | null;
  monto: number;
  /** El total se corrigió a mano: no es el de la cuenta. */
  corregido?: boolean;
  /** null = todavía no se pagó: queda pendiente. */
  metodoPago: "EFECTIVO" | "QR" | null;
  sucursalId: number | null;
  /** Vio que esas fechas ya tenían un pago y paga igual. */
  confirmarRepetido?: boolean;
}

export const apiSueldos = {
  /** Sólo `billar.admin`. Activos primero y por nombre. */
  personal: (incluirInactivos = false) =>
    request<PersonaSueldo[]>(`/billar/sueldos/personal${qs({ incluirInactivos: incluirInactivos ? "true" : undefined })}`),
  /** El período que le toca (el de `dia`, o el último que terminó) y lo ya pagado. */
  pagos: (personalId: number, dia?: string) =>
    request<PagosDePersona>(`/billar/sueldos/pagos/${personalId}${qs({ dia })}`),
  /** «Pagar al personal»: un gasto operativo de Sueldos, pagado o pendiente. */
  pagar: (input: PagarPersonalInput) =>
    request<{ gastoId: number }>("/billar/sueldos/pagos", { method: "POST", body: JSON.stringify(input) }),
  altaPersona: (input: AltaPersonaInput) =>
    request<PersonaSueldo>("/billar/sueldos/personal", { method: "POST", body: JSON.stringify(input) }),
  cambiarPersona: (id: number, input: CambioPersonaInput) =>
    request<PersonaSueldo>(`/billar/sueldos/personal/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
};
