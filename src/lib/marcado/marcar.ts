import { ApiError } from "../api";

/** El prefijo del QR de marcado (`marcado/token.ts` del backend). */
export const PREFIJO_QR = "BMDM1.";

/** ¿Lo que leyó la cámara es un QR de marcado? Si no, se sigue buscando. */
export function esQrDeMarcado(texto: string | null | undefined): boolean {
  return !!texto && texto.trim().startsWith(PREFIJO_QR);
}

export type AccionError = "ESCANEAR" | "CONFIRMAR" | "VOLVER" | "REINTENTAR";

export interface Problema {
  titulo: string;
  texto: string;
  accion: AccionError;
  /** El doble escaneo trae la hora de la entrada. */
  entrada?: string;
}

/**
 * Qué decirle a quien está en la puerta, y qué botón darle (§0.7 F6): nadie se
 * queda trabado sin saber qué hacer.
 */
export function problemaDe(e: unknown): Problema {
  if (!(e instanceof ApiError)) {
    return {
      titulo: "No se pudo marcar",
      texto: "Probá de nuevo en un momento.",
      accion: "REINTENTAR",
    };
  }
  switch (e.codigo) {
    case "CONFIRMAR_SALIDA":
      return {
        titulo: "¿Te estás yendo?",
        texto: e.message,
        accion: "CONFIRMAR",
        entrada: typeof e.detalle.entrada === "string" ? e.detalle.entrada : undefined,
      };
    case "QR_VENCIDO":
      return { titulo: "Ese código ya cambió", texto: "Escaneá de nuevo el QR de la pantalla.", accion: "ESCANEAR" };
    case "QR_INVALIDO":
      return {
        titulo: "Ese no es el QR de marcado",
        texto: "Apuntá al QR de la pantalla de la sucursal, el que cambia cada 30 segundos.",
        accion: "ESCANEAR",
      };
    case "YA_MARCASTE":
      return { titulo: "Ya está marcado", texto: e.message, accion: "VOLVER" };
    case "DEMASIADOS_INTENTOS":
      return { titulo: "Muchos intentos seguidos", texto: e.message, accion: "VOLVER" };
    case "EQUIPO_INVALIDO":
    case "EQUIPO_SIN_MARCAR":
      return { titulo: "Desde este equipo no se marca", texto: e.message, accion: "VOLVER" };
    case "SIN_FICHA":
      return { titulo: "Falta tu ficha de personal", texto: e.message, accion: "VOLVER" };
  }
  if (e.status === 0) {
    return {
      titulo: "No tenés internet",
      texto: "Conectate al Wi-Fi del local y probá de nuevo. Si no se puede, la recepción te carga la marca con el PIN del encargado.",
      accion: "REINTENTAR",
    };
  }
  return { titulo: "No se pudo marcar", texto: e.message, accion: "REINTENTAR" };
}

/** El texto de la tarjeta de Inicio: «Te toca marcar tu entrada». */
export function textoQueToca(toca: "ENTRADA" | "SALIDA" | null, conMarcasHoy: boolean): string {
  if (toca === "SALIDA") return "Te toca marcar tu salida";
  if (toca === "ENTRADA") return conMarcasHoy ? "Te toca marcar tu vuelta" : "Te toca marcar tu entrada";
  return "Ya marcaste por hoy";
}

/** El error de la cámara, en criollo. */
export function problemaDeCamara(e: unknown): string {
  const nombre = e instanceof DOMException ? e.name : (e as { name?: string } | null)?.name;
  if (nombre === "NotAllowedError" || nombre === "SecurityError") {
    return "Falta el permiso de la cámara. Habilitalo en el candado de la barra de direcciones (o en los ajustes del navegador) y volvé a tocar «Escanear».";
  }
  if (nombre === "NotFoundError" || nombre === "OverconstrainedError") {
    return "Este equipo no tiene una cámara que se pueda usar.";
  }
  if (nombre === "NotReadableError") {
    return "Otra aplicación está usando la cámara. Cerrala y probá de nuevo.";
  }
  return "No se pudo abrir la cámara. Probá de nuevo.";
}
