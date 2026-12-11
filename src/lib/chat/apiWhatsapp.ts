import { request } from "../api";

/**
 * El asistente por WhatsApp (extra `asistente_pagina`): el dueño vincula su
 * número, lo enciende, elige a quién contesta y puede probarlo sin WhatsApp.
 * El backend pasa cada pedido al canal (bamardev-chat).
 */

export interface PausaWhatsapp {
  chat: string;
  motivo: string;
  /** null = pidió que no le escriban. */
  hasta: string | null;
}

export interface TurnoWhatsapp {
  chat: string;
  hora: string;
  pregunta: string;
  respuesta: string;
  via: "reglas" | "ia" | "persona";
  motivo: string;
}

export interface VistaWhatsapp {
  disponible: true;
  estado: "sin_vincular" | "preparando" | "esperando" | "conectado" | "reconectando";
  detalle: string;
  numero: string;
  /** Mientras se vincula: el QR (imagen) o el código para el celular. */
  qr: string;
  codigo: string;
  encendido: boolean;
  motivoApagado: string;
  aTodos: boolean;
  notas: string;
  conIA: boolean;
  paginaLista: boolean;
  permitidos: string[];
  ignorados: string[];
  pausas: PausaWhatsapp[];
  turnos: TurnoWhatsapp[];
  hoy: number;
  tope: number;
  calentando: boolean;
}

export type EstadoWhatsapp = VistaWhatsapp | { disponible: false; motivo: "sin_canal" | "sin_pagina" };

export interface LineaPrueba {
  de: "cliente" | "bot";
  texto: string;
}

export interface Ensayo {
  respuesta: string;
  via: TurnoWhatsapp["via"];
  /** true = por WhatsApp el bot se callaría y atiende una persona. */
  derivar: boolean;
  motivo: string;
}

const BASE = "/asistente/whatsapp";
const enviar = <T = VistaWhatsapp>(ruta: string, metodo: string, cuerpo?: unknown) =>
  request<T>(`${BASE}${ruta}`, { method: metodo, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });

export const apiWhatsapp = {
  ver: () => request<EstadoWhatsapp>(BASE),
  /** Sin número pide un QR; con número, un código. */
  vincular: (numero: string) => enviar("/vincular", "POST", { numero }),
  desvincular: () => enviar("/desvincular", "POST"),
  ajustes: (a: { encendido?: boolean; aTodos?: boolean; notas?: string }) => enviar("/ajustes", "PATCH", a),
  agregar: (numero: string) => enviar("/numeros", "POST", { numero }),
  quitar: (numero: string) => enviar(`/numeros/${encodeURIComponent(numero)}`, "DELETE"),
  reanudar: (chat: string) => enviar("/reanudar", "POST", { chat }),
  probar: (charla: string, texto: string, historial: LineaPrueba[]) =>
    enviar<Ensayo>("/probar", "POST", { charla, texto, historial }),
};

/** El número como lo lee una persona. */
export function telefono(n: string): string {
  if (n.startsWith("lid:")) return `Número oculto …${n.slice(-4)}`;
  return n.length === 11 && n.startsWith("591") ? `+591 ${n.slice(3)}` : `+${n}`;
}
