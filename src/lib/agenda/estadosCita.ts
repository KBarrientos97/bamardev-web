import { fechaNegocio } from "./horaAgenda";
import type { AccionCita, Cita, EstadoCita } from "./tiposAgenda";

/**
 * Qué se puede hacer con una cita según su estado (PLAN-AGENDA-BELLEZA §6).
 *
 * La pantalla sólo OFRECE: quien decide si la transición vale es el backend
 * (400 TRANSICION_INVALIDA, con `updateMany` sobre el estado de origen). Esta
 * tabla existe para no mostrar botones que van a fallar, no para reemplazarlo.
 */

export const ETIQUETA_ESTADO: Record<EstadoCita, string> = {
  SOLICITADA: "Solicitud",
  RESERVADA: "Reservada",
  CONFIRMADA: "Confirmada",
  EN_ESPERA: "Llegó",
  EN_COLA: "En cola",
  EN_ATENCION: "En atención",
  POR_COBRAR: "Por cobrar",
  COMPLETADA: "Completada",
  CANCELADA: "Cancelada",
  NO_ASISTIO: "No vino",
  RECHAZADA: "Rechazada",
  EXPIRADA: "Vencida",
  ABANDONADA: "Se fue",
  PENDIENTE_PAGO: "Esperando pago",
};

export const ETIQUETA_ACCION: Record<AccionCita, string> = {
  CONFIRMAR: "Confirmar",
  LLEGO: "Llegó",
  ATENDER: "Atender",
  FINALIZAR: "Finalizar",
  NO_ASISTIO: "No vino",
  CANCELAR: "Cancelar cita",
  SIN_CARGO: "Sin cargo",
  ABANDONO: "Se fue",
  DESHACER_NO_ASISTIO: "Deshacer «No vino»",
};

/** El nombre del botón: quien atiende lee «Empezar» y «Terminé». */
export function etiquetaAccion(accion: AccionCita, profesional = false): string {
  if (profesional && accion === "ATENDER") return "Empezar";
  if (profesional && accion === "FINALIZAR") return "Terminé";
  return ETIQUETA_ACCION[accion];
}

const TERMINALES: EstadoCita[] = [
  "COMPLETADA",
  "CANCELADA",
  "NO_ASISTIO",
  "RECHAZADA",
  "EXPIRADA",
  "ABANDONADA",
];

export function esTerminal(estado: EstadoCita): boolean {
  return TERMINALES.includes(estado);
}

/**
 * Las transiciones del diagrama de §6. RESERVADA salta directo a EN_ATENCION
 * (llegó y la atienden ya) y lo mismo CONFIRMADA. SOLICITADA y PENDIENTE_PAGO
 * no tienen acciones acá: son de la reserva online (fase 2), con su bandeja.
 * EN_COLA se atiende con "Atender ahora", que es otro endpoint.
 */
const ACCIONES: Record<EstadoCita, AccionCita[]> = {
  SOLICITADA: [],
  PENDIENTE_PAGO: [],
  RESERVADA: ["CONFIRMAR", "LLEGO", "ATENDER", "NO_ASISTIO", "CANCELAR"],
  CONFIRMADA: ["LLEGO", "ATENDER", "NO_ASISTIO", "CANCELAR"],
  EN_ESPERA: ["ATENDER", "CANCELAR"],
  EN_COLA: ["ABANDONO"],
  EN_ATENCION: ["FINALIZAR"],
  // Cobrar es el POS (con el carrito de la cita); sin cargo cierra sin venta.
  POR_COBRAR: ["SIN_CARGO"],
  COMPLETADA: [],
  CANCELADA: [],
  // Un "No vino" por error se corrige: suma a la ficha y puede cortarle la
  // reserva online al cliente, así que no puede quedar sin vuelta atrás.
  NO_ASISTIO: ["DESHACER_NO_ASISTIO"],
  RECHAZADA: [],
  EXPIRADA: [],
  ABANDONADA: [],
};

/**
 * Lo que el profesional marca en SUS citas (§4): llegó, en atención,
 * finalizada y no-show. Cancelar, mover y confirmar son de recepción.
 */
const DEL_PROFESIONAL: AccionCita[] = ["LLEGO", "ATENDER", "FINALIZAR", "NO_ASISTIO"];

/**
 * Lo que la hora no deja todavía (QA M-08; el backend responde 400
 * ANTES_DE_TIEMPO): "No vino" antes de la hora de inicio, y "Llegó" o
 * "Atender" en una cita de un día posterior a hoy (hora de La Paz). Sin la
 * hora de inicio (un walk-in en la cola) no se recorta nada.
 */
export function porHora(acciones: AccionCita[], inicio: string | null | undefined, ahora: number): AccionCita[] {
  if (!inicio) return acciones;
  const empieza = Date.parse(inicio);
  if (Number.isNaN(empieza)) return acciones;
  const diaFuturo = fechaNegocio(inicio) > fechaNegocio(new Date(ahora));
  return acciones.filter((a) => {
    if (a === "NO_ASISTIO") return ahora >= empieza;
    if (a === "LLEGO" || a === "ATENDER") return !diaFuturo;
    return true;
  });
}

export function accionesPara(
  estado: EstadoCita,
  opc: {
    profesional?: boolean;
    /**
     * Con `ahora` (ms) se sacan las que la hora no permite todavía (ver
     * `porHora`). Sin él, sólo por estado, como siempre.
     */
    ahora?: number;
    inicio?: string | null;
    /** ¿Puede cerrar sin cargo? Sin el dato, sí (lo decide el backend). */
    sinCargo?: boolean;
  } = {},
): AccionCita[] {
  let todas = ACCIONES[estado] ?? [];
  if (opc.profesional) todas = todas.filter((a) => DEL_PROFESIONAL.includes(a));
  // "Sin cargo" es decidir no cobrar: exige agenda.gestionar o ventas.vender
  // (QA SEG-02). El profesional no lo ve.
  if (opc.sinCargo === false) todas = todas.filter((a) => a !== "SIN_CARGO");
  return opc.ahora !== undefined ? porHora(todas, opc.inicio, opc.ahora) : todas;
}

/** Los motivos que se ofrecen al cancelar y al cerrar sin cargo (§5.2). */
export const MOTIVOS_CANCELAR = ["Cliente avisó", "Decisión del negocio", "Otro"] as const;
export const MOTIVOS_SIN_CARGO = ["Cortesía", "Retoque o garantía", "Otro"] as const;

/**
 * ¿Tiene sentido avisarle al cliente (recordatorio, WhatsApp)? Sólo si la cita
 * todavía va a pasar: a una que no vino, se canceló o ya se atendió no se le
 * manda "te recordamos tu cita" (QA B-23).
 */
export function seLeAvisa(estado: EstadoCita): boolean {
  return (
    estado === "SOLICITADA" ||
    estado === "RESERVADA" ||
    estado === "CONFIRMADA" ||
    estado === "PENDIENTE_PAGO"
  );
}

/** Acciones que piden un motivo antes de mandarse. */
export function pideMotivo(accion: AccionCita): boolean {
  return accion === "CANCELAR" || accion === "SIN_CARGO";
}

/** ¿Se puede mover (cambiar hora o profesional)? Mientras no empezó. */
export function sePuedeMover(estado: EstadoCita): boolean {
  return estado === "RESERVADA" || estado === "CONFIRMADA" || estado === "SOLICITADA";
}

/**
 * Un botón rápido de las listas (Hoy, Mi agenda). "COBRAR" es especial: no
 * es una transición sino abrir el POS con el carrito de la cita (§10); la
 * venta es la que la completa.
 */
export type Rapida = { accion: AccionCita | "COBRAR"; principal: boolean };

/**
 * Desde dónde se puede cobrar una cita (IDEAS/7-AGENDA-SIMPLE §6). El backend
 * ya acepta la venta con `citaId` desde cualquier estado no terminal
 * (`cobro-cita.service.ts`): esperar a POR_COBRAR era una decisión de
 * pantalla, y obligaba a marcar Llegó → Atender → Finalizar sólo para poder
 * cobrar.
 */
const COBRABLES: EstadoCita[] = ["RESERVADA", "CONFIRMADA", "EN_ESPERA", "EN_ATENCION", "POR_COBRAR"];

/**
 * ¿Se ofrece "Cobrar"? Una cita de un día que todavía no llegó no: cobrarla
 * hoy la completaría antes de que pase (como "Llegó" y "Atender", QA M-08).
 * Sin `ahora`, sólo por estado.
 */
export function sePuedeCobrar(
  cita: { estado: EstadoCita; inicio?: string | null },
  ahora?: number,
): boolean {
  if (!COBRABLES.includes(cita.estado)) return false;
  if (cita.estado === "POR_COBRAR" || ahora === undefined || !cita.inicio) return true;
  return fechaNegocio(cita.inicio) <= fechaNegocio(new Date(ahora));
}

/**
 * Los botones de una tarjeta. Quien atiende tiene uno por momento (empezar y
 * terminar; «Llegó» queda en el detalle). Los demás, dos: el que
 * corresponde al momento va primero y lleno. Una cita con no-show sugerido
 * ofrece "No vino" primero: el sistema sugiere, no marca solo (§5.2).
 */
export function accionesRapidas(
  cita: Cita,
  opc: {
    profesional?: boolean;
    ahora?: number;
    /**
     * Modo rápido (IDEAS/7-AGENDA-SIMPLE): sólo "Cobrar" y "No vino". Al
     * profesional no le cambia nada: no cobra.
     */
    simple?: boolean;
  } = {},
): Rapida[] {
  const posibles = new Set(accionesPara(cita.estado, { ...opc, inicio: cita.inicio }));
  const r = (accion: AccionCita, principal = false): Rapida[] =>
    posibles.has(accion) ? [{ accion, principal }] : [];
  if (opc.profesional) {
    const atender = cita.estado === "EN_ATENCION" ? r("FINALIZAR", true) : r("ATENDER", true);
    if (!cita.noShowSugerido || !posibles.has("NO_ASISTIO")) return atender;
    return [...r("NO_ASISTIO", true), ...r("ATENDER")];
  }
  // Recepción cobra desde que la cita es de hoy.
  const cobrable = sePuedeCobrar(cita, opc.ahora);
  const cobrar = (principal = false): Rapida[] => (cobrable ? [{ accion: "COBRAR", principal }] : []);

  if (opc.simple) {
    if (cita.noShowSugerido && posibles.has("NO_ASISTIO")) return [...r("NO_ASISTIO", true), ...cobrar()];
    return [...cobrar(true), ...r("NO_ASISTIO")];
  }

  if (cita.noShowSugerido && posibles.has("NO_ASISTIO")) {
    return [...r("NO_ASISTIO", true), ...r("LLEGO")];
  }
  // En el modo completo el paso del momento sigue primero; "Cobrar" va al
  // final, para el que llega, se atiende y paga sin que nadie marque los pasos.
  switch (cita.estado) {
    case "RESERVADA":
      return [...r("CONFIRMAR", true), ...r("LLEGO"), ...cobrar()];
    case "CONFIRMADA":
      return [...r("LLEGO", true), ...r("NO_ASISTIO"), ...cobrar()];
    case "EN_ESPERA":
      return [...r("ATENDER", true), ...cobrar()];
    case "EN_ATENCION":
      return [...r("FINALIZAR", true), ...cobrar()];
    case "POR_COBRAR":
      return cobrar(true);
    default:
      return [];
  }
}

/** ¿Se dibuja en la grilla? Lo que liberó el hueco o no tiene hora, no. */
export function vaEnGrilla(estado: EstadoCita): boolean {
  return !["CANCELADA", "RECHAZADA", "EXPIRADA", "ABANDONADA", "EN_COLA"].includes(estado);
}

/**
 * Clases del bloque en la grilla y del badge, con los tokens del tema: el
 * color de marca es el del negocio, nunca uno fijo. El del recurso va aparte
 * (franja izquierda), porque viene de la API.
 */
export function clasesBloque(estado: EstadoCita): string {
  switch (estado) {
    case "EN_ATENCION":
      return "bg-primary-boton border-primary-boton text-white";
    case "POR_COBRAR":
      return "bg-warning-bg border-warning-text text-warning-text";
    case "EN_ESPERA":
      return "bg-info-bg border-info-text text-info-text";
    case "SOLICITADA":
    case "PENDIENTE_PAGO":
      return "bg-white border-dashed border-primary text-primary-700";
    case "COMPLETADA":
      return "bg-slate-100 border-slate-300 text-texto-3";
    case "NO_ASISTIO":
      return "bg-white border-slate-300 text-texto-4 line-through";
    default:
      return "bg-primary-50 border-primary text-primary-700";
  }
}

export function clasesBadge(estado: EstadoCita): string {
  switch (estado) {
    case "EN_ATENCION":
      return "bg-primary-boton text-white";
    case "POR_COBRAR":
      return "bg-warning-bg text-warning-text";
    case "EN_ESPERA":
      return "bg-info-bg text-info-text";
    case "CONFIRMADA":
      return "bg-primary-50 text-primary-700";
    case "SOLICITADA":
    case "PENDIENTE_PAGO":
      return "border border-dashed border-primary bg-white text-primary-700";
    case "CANCELADA":
    case "NO_ASISTIO":
    case "RECHAZADA":
    case "EXPIRADA":
    case "ABANDONADA":
      return "bg-danger-bg text-danger-text";
    default:
      return "bg-slate-100 text-texto-2";
  }
}
