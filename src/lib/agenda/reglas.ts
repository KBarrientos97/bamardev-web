import type { Feature } from "../../types";
import type {
  CampoRegla,
  ModoConfirmacion,
  OrigenRegla,
  Reglas,
  ValoresReglas,
} from "./tiposConfigAgenda";

/**
 * Las reglas del negocio (A11, PLAN-AGENDA-BELLEZA §7.4 y §8.9): qué se
 * muestra, cómo se agrupa y qué se manda al guardar. Sin React, para probarlo
 * sin montar la pantalla.
 */

export type GrupoRegla = "interna" | "online";

export const TITULO_GRUPO: Record<GrupoRegla, string> = {
  interna: "Agenda interna",
  online: "Reserva online",
};

interface MetaNumero {
  tipo: "numero";
  etiqueta: string;
  /** Lo que va después del número: "min", "horas"… */
  unidad: string;
  min: number;
  max: number;
  ayuda?: string;
}
interface MetaBooleano {
  tipo: "booleano";
  etiqueta: string;
  ayuda?: string;
}
interface MetaModo {
  tipo: "modo";
  etiqueta: string;
}
export type MetaRegla = (MetaNumero | MetaBooleano | MetaModo) & { grupo: GrupoRegla };

/**
 * Cada campo con su grupo, su texto y su rango. Los rangos son de sentido
 * común (y los del anticipo, los de §8.9): el backend valida igual, esto es
 * para avisar antes de guardar y no después.
 */
export const META_REGLAS: Record<CampoRegla, MetaRegla> = {
  granularidadMin: {
    grupo: "interna",
    tipo: "numero",
    etiqueta: "Los turnos empiezan cada",
    unidad: "min",
    min: 5,
    max: 120,
    ayuda: "9:00, 9:15, 9:30… En barbería suele ser 10. Pasada la hora (80, 100, 120) se cuentan desde que abre cada turno.",
  },
  bufferGeneralMin: {
    grupo: "interna",
    tipo: "numero",
    etiqueta: "Margen entre citas",
    unidad: "min",
    min: 0,
    max: 120,
    ayuda: "Para limpiar o preparar. Cada servicio puede tener el suyo.",
  },
  modoConfirmacion: {
    grupo: "online",
    tipo: "modo",
    etiqueta: "¿Cómo se confirma una reserva online?",
  },
  anticipacionMinHoras: {
    grupo: "online",
    tipo: "numero",
    etiqueta: "Se puede reservar con al menos",
    unidad: "horas de anticipación",
    min: 0,
    max: 168,
  },
  anticipacionMaxDias: {
    grupo: "online",
    tipo: "numero",
    etiqueta: "Y hasta",
    unidad: "días adelante",
    min: 1,
    max: 365,
  },
  ventanaCancelacionHoras: {
    grupo: "online",
    tipo: "numero",
    etiqueta: "El cliente puede cancelar o cambiar hasta",
    unidad: "horas antes",
    min: 0,
    max: 168,
  },
  vencimientoSolicitudHoras: {
    grupo: "online",
    tipo: "numero",
    // "vence a las 12 horas" se leía como una hora del reloj (B26).
    etiqueta: "Una solicitud sin respuesta vence después de",
    unidad: "horas",
    min: 1,
    max: 168,
  },
  citasActivasPorTelefono: {
    grupo: "online",
    tipo: "numero",
    etiqueta: "Reservas activas por teléfono",
    unidad: "citas",
    min: 1,
    max: 50,
  },
  citasPorTelefonoPorDia: {
    grupo: "online",
    tipo: "numero",
    etiqueta: "Reservas por teléfono en un mismo día",
    unidad: "citas",
    min: 1,
    max: 20,
  },
  noShowsParaBloquear: {
    grupo: "online",
    tipo: "numero",
    etiqueta: "Bloquear reservas online después de",
    unidad: "inasistencias",
    min: 0,
    max: 50,
    ayuda: "0 = nunca.",
  },
  mostrarPreciosOnline: {
    grupo: "online",
    tipo: "booleano",
    etiqueta: "Mostrar precios en la página de reservas",
  },
  anticipoPct: {
    grupo: "online",
    tipo: "numero",
    etiqueta: "Anticipo",
    unidad: "%",
    // Del 1 al 100 (dueño, 17-dic-2026): con 100 el cliente paga todo al reservar.
    min: 1,
    max: 100,
    ayuda: "100 % = el cliente paga el servicio completo al reservar.",
  },
  anticipoPlazoMin: {
    grupo: "online",
    tipo: "numero",
    etiqueta: "Plazo para pagarlo",
    unidad: "min",
    min: 10,
    // Hasta 60 (17-dic-2026): con el QR fijo el cliente paga y sube la foto.
    max: 60,
  },
};

export const CAMPOS_REGLA = Object.keys(META_REGLAS) as CampoRegla[];

/** Los campos de un grupo, en el orden de la tabla. */
export function camposDe(grupo: GrupoRegla): CampoRegla[] {
  return CAMPOS_REGLA.filter((c) => META_REGLAS[c].grupo === grupo);
}

/** Los dos campos del anticipo: viven dentro de la opción (c), no en la grilla. */
export const CAMPOS_ANTICIPO: CampoRegla[] = ["anticipoPct", "anticipoPlazoMin"];

/**
 * Lo editable de unas reglas resueltas: sólo los campos conocidos. Un campo
 * nuevo que mande el backend no viaja de vuelta en el PUT sin que nadie lo
 * haya mirado.
 */
export function valoresDe(r: Reglas): ValoresReglas {
  const v: Record<string, unknown> = {};
  for (const c of CAMPOS_REGLA) v[c] = r[c];
  return v as unknown as ValoresReglas;
}

/**
 * Sólo lo que cambió. Mandar todo fijaría como "propio de la sucursal" cada
 * valor que hasta ahora heredaba del negocio, y el día que el dueño cambie la
 * regla general esa sucursal ya no la seguiría.
 */
export function cambiosReglas(
  original: ValoresReglas,
  editado: ValoresReglas,
): Partial<ValoresReglas> {
  const cambios: Partial<ValoresReglas> = {};
  for (const c of CAMPOS_REGLA) {
    if (original[c] !== editado[c]) {
      (cambios as Record<string, unknown>)[c] = editado[c];
    }
  }
  return cambios;
}

/** Errores por campo numérico. Vacío = se puede guardar. */
export function erroresReglas(r: ValoresReglas): Partial<Record<CampoRegla, string>> {
  const errores: Partial<Record<CampoRegla, string>> = {};
  for (const c of CAMPOS_REGLA) {
    const meta = META_REGLAS[c];
    if (meta.tipo !== "numero") continue;
    const v = r[c] as number;
    if (!Number.isFinite(v) || !Number.isInteger(v)) {
      errores[c] = "Tiene que ser un número entero.";
    } else if (v < meta.min || v > meta.max) {
      errores[c] = `Entre ${meta.min} y ${meta.max}.`;
    }
  }
  return errores;
}

/**
 * Qué decir del origen de un valor según qué se está mirando.
 *
 * Mirando "Todo el negocio", lo único que vale la pena marcar es lo que sigue
 * con el valor del rubro (el dueño nunca lo tocó). Mirando una sucursal, lo
 * importante es lo contrario: qué es propio de ella y qué hereda, porque lo
 * heredado cambia solo cuando cambia la regla general.
 */
export function textoOrigen(
  origen: OrigenRegla | undefined,
  mirando: "NEGOCIO" | "SUCURSAL",
): string | null {
  if (!origen) return null;
  if (mirando === "NEGOCIO") return origen === "DEFECTO" ? "Valor sugerido del rubro" : null;
  if (origen === "SUCURSAL") return "Propio de esta sucursal";
  if (origen === "NEGOCIO") return "Heredado de todo el negocio";
  return "Valor sugerido del rubro";
}

export const MODOS_CONFIRMACION: {
  modo: ModoConfirmacion;
  titulo: string;
  texto: string;
}[] = [
  {
    modo: "MANUAL",
    titulo: "La apruebo yo",
    texto:
      "Cada reserva entra como solicitud y la aprobás o rechazás desde la agenda. Si nadie responde a tiempo, se libera el horario.",
  },
  {
    modo: "AUTOMATICA",
    titulo: "Queda lista cuando el cliente la confirma",
    texto:
      "El cliente elige el horario, confirma y la cita queda reservada sin que tengas que hacer nada.",
  },
  {
    modo: "AUTOMATICA_CONOCIDOS",
    titulo: "Lista sola si ya es tu cliente; si no, la apruebo yo",
    texto:
      "Si el teléfono es de un cliente que ya vino (al menos una cita completada) y nunca faltó sin avisar, la reserva queda lista sola. Un cliente nuevo, o uno que faltó alguna vez, entra como solicitud para que la apruebes.",
  },
  {
    modo: "ANTICIPO_QR",
    titulo: "Pide un anticipo por QR y la apruebo yo",
    texto:
      "El cliente paga una parte (o todo, con 100 %) con tu QR de cobro y sube la foto del comprobante; vos lo revisás y aprobás la reserva. Si no paga a tiempo, el horario se libera. El anticipo se descuenta solo al cobrar la cita.",
  },
];

/**
 * Por qué el modo con anticipo no se puede elegir, o null si se puede
 * (17-dic-2026: anda con el QR de cobro del negocio y el comprobante del
 * cliente; antes esperaba el QR del banco). Falta el QR lo dice el servidor
 * al guardar: la web no sabe si está cargado.
 */
export function motivoAnticipo(features: Feature[] | undefined): string | null {
  if (!features?.includes("sena_online")) return "Pedilo a BamarDev: es del plan Profesional.";
  return null;
}

/**
 * Las reglas del profesional que pasaron a ser permisos del rol
 * (PLAN-ROLES-NEGOCIO, decisión 4). Sus cambios viejos siguen en la bitácora
 * del backend, pero no se muestran (QA R1 W-14): hablaban de interruptores
 * que ya no están en la pantalla, y "Ve precios: No → Sí" hacía creer que
 * esa regla todavía decide algo. Hoy lo decide el rol.
 */
const CAMPOS_RETIRADOS = new Set([
  "profesionalPuedeAgendar",
  "profesionalPuedeBloquear",
  "profesionalVeTelefono",
  "profesionalVePrecios",
]);

/** ¿El cambio es de una regla que ya no existe? (no va al historial) */
export function esCampoRetirado(campo: string): boolean {
  return CAMPOS_RETIRADOS.has(campo);
}

/** Nombre de un campo para la bitácora; uno desconocido se muestra tal cual. */
export function etiquetaCampo(campo: string): string {
  if (campo === "modoAgenda") return "Modo de la agenda";
  if (campo === "vistaCelular") return "Agenda en el celular";
  const meta = META_REGLAS[campo as CampoRegla];
  if (!meta) return campo;
  if (campo === "anticipacionMaxDias") return "Anticipación máxima";
  if (campo === "modoConfirmacion") return "Modo de confirmación";
  return meta.etiqueta;
}

/** Un valor de la bitácora, legible. */
export function fmtValorRegla(campo: string, valor: unknown): string {
  if (valor === null || valor === undefined) return "—";
  if (typeof valor === "boolean") return valor ? "Sí" : "No";
  if (campo === "modoConfirmacion") {
    return MODOS_CONFIRMACION.find((m) => m.modo === valor)?.titulo ?? String(valor);
  }
  if (campo === "modoAgenda") {
    return valor === "COMPLETO" ? "Completo" : valor === "SIMPLE" ? "Rápido" : String(valor);
  }
  if (campo === "vistaCelular") return valor === "CALENDARIO" ? "Calendario" : "Tarjetas";
  const meta = META_REGLAS[campo as CampoRegla];
  if (meta?.tipo === "numero") return `${String(valor)} ${meta.unidad}`;
  return String(valor);
}
