import { request } from "../api";

/*
 * El marcado de asistencia con QR (PLAN-MARCADO-QR, extra `marcado_qr`).
 *
 * Dos credenciales distintas viajan acá:
 *  - la sesión de la persona (la de siempre, la pone `request`);
 *  - la del EQUIPO de la sucursal (la tablet del QR, la PC de la recepción),
 *    guardada aparte en este navegador. Marcar desde la PC pide las dos
 *    (§0.8), y la pantalla del QR sólo tiene la del equipo.
 */

export type QueSeMarca = "ENTRADA" | "SALIDA" | "AMBAS";
export type TipoMarca = "ENTRADA" | "SALIDA";
export type MetodoMarca = "QR" | "EQUIPO" | "MANUAL";

const EQUIPO_KEY = "bamardev_equipo_marcado";
const DISPOSITIVO_KEY = "bamardev_dispositivo_marcado";

/** El equipo de la sucursal registrado en este navegador. */
export interface EquipoGuardado {
  credencial: string;
  id: number;
  nombre: string;
  sucursal: string;
  muestraQr: boolean;
  permiteMarcar: boolean;
}

export const equipoGuardado = {
  leer(): EquipoGuardado | null {
    try {
      const crudo = localStorage.getItem(EQUIPO_KEY);
      return crudo ? (JSON.parse(crudo) as EquipoGuardado) : null;
    } catch {
      return null;
    }
  },
  guardar(e: EquipoGuardado) {
    try {
      localStorage.setItem(EQUIPO_KEY, JSON.stringify(e));
    } catch {
      /* sin almacenamiento: este equipo no queda registrado */
    }
  },
  borrar() {
    try {
      localStorage.removeItem(EQUIPO_KEY);
    } catch {
      /* nada que borrar */
    }
  },
};

/**
 * Un id al azar del celular (§0.7 S1): la primera marca lo crea y queda en el
 * navegador. No identifica a nadie fuera del negocio; sirve para ver «otro
 * celular» o «el mismo celular marcando a dos personas».
 */
export function idDispositivo(): string | undefined {
  try {
    let id = localStorage.getItem(DISPOSITIVO_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(DISPOSITIVO_KEY, id);
    }
    return id;
  } catch {
    return undefined;
  }
}

/** Un id por intento de marcar: el mismo pedido repetido no marca dos veces. */
export function nuevoPedidoId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

const conEquipo = (): Record<string, string> => {
  const e = equipoGuardado.leer();
  return e ? { "X-Equipo": e.credencial } : {};
};

export interface MarcaDelDia {
  id: number;
  tipo: TipoMarca;
  momento: string;
  metodo: MetodoMarca;
}

export interface MiMarcado {
  nombre: string;
  marcas: QueSeMarca;
  /** Lo que toca ahora; null si ya marcó lo único que se marca hoy. */
  toca: TipoMarca | null;
  yaMarco: { tipo: TipoMarca; momento: string } | null;
  hoy: MarcaDelDia[];
  minutosHoy: number;
  /** Está en la PC registrada de la recepción: marca con un toque. */
  equipo: { id: number; nombre: string; sucursal: string } | null;
  /** La credencial guardada ya no vale (se quitó el equipo). */
  equipoInvalido: boolean;
}

export interface Marcado {
  marca: {
    id: number;
    tipo: TipoMarca;
    momento: string;
    fecha: string;
    metodo: MetodoMarca;
    sucursal: string;
  };
  /** "Entrada 08:01" */
  mensaje: string;
  minutosHoy?: number;
}

export interface EquipoSucursal {
  id: number;
  nombre: string;
  almacenId: number;
  sucursal: string;
  muestraQr: boolean;
  permiteMarcar: boolean;
  creadoEn: string;
  ultimaVez: string | null;
  enLinea: boolean;
  otraConexionEn: string | null;
}

export interface PuntoDelTramo {
  marcaId: number;
  momento: string;
  metodo: MetodoMarca;
  equipo: string | null;
  banderas: string[];
  revisada: boolean;
}

export interface PersonaDelDia {
  personalId: number;
  nombre: string;
  cargo: string | null;
  tramos: { entrada: PuntoDelTramo | null; salida: PuntoDelTramo | null }[];
  minutos: number;
  estado: "SIN_MARCAR" | "TRABAJANDO" | "SALIO";
  sueleLlegar: string | null;
  falta: boolean;
}

export interface ParaRevisar {
  marcaId: number;
  personalId: number;
  nombre: string;
  tipo: TipoMarca;
  momento: string;
  metodo: MetodoMarca;
  banderas: string[];
  motivo: string | null;
  almacenId: number;
  sucursal: string;
}

export interface AsistenciaDelDia {
  fecha: string;
  ahora: string;
  sucursales: { id: number; nombre: string; personas: PersonaDelDia[] }[];
  paraRevisar: ParaRevisar[];
}

export interface AjustesMarcado {
  marcas: QueSeMarca;
  resumenHora: number | null;
}

export const apiMarcado = {
  yo: () => request<MiMarcado>("/marcado/yo", { headers: conEquipo() }),
  marcarConQr: (cuerpo: { qr: string; clienteRequestId: string; confirmarSalida?: boolean }) =>
    request<Marcado>("/marcado", {
      method: "POST",
      body: JSON.stringify({ ...cuerpo, dispositivo: idDispositivo() }),
    }),
  marcarDesdeEquipo: (cuerpo: { clienteRequestId: string; confirmarSalida?: boolean }) =>
    request<Marcado>("/marcado/equipo", {
      method: "POST",
      headers: conEquipo(),
      body: JSON.stringify(cuerpo),
    }),
  personas: () => request<{ id: number; nombre: string; cargo: string | null }[]>("/marcado/personas"),
  manual: (cuerpo: {
    personalId: number;
    tipo?: TipoMarca;
    hora?: string;
    motivo?: string;
    pin?: string;
    clienteRequestId: string;
  }) => request<Marcado>("/marcado/manual", { method: "POST", body: JSON.stringify(cuerpo) }),
  hoy: (fecha?: string) =>
    request<AsistenciaDelDia>(`/marcado/hoy${fecha ? `?fecha=${encodeURIComponent(fecha)}` : ""}`),
  revisar: (marcaId: number) =>
    request<{ ok: true }>(`/marcado/marcas/${marcaId}/revisar`, { method: "PATCH" }),
  ajustes: () => request<AjustesMarcado>("/marcado/ajustes"),
  guardarAjustes: (a: Partial<AjustesMarcado>) =>
    request<AjustesMarcado>("/marcado/ajustes", { method: "PUT", body: JSON.stringify(a) }),
  equipos: () => request<EquipoSucursal[]>("/marcado/equipos"),
  crearEquipo: (cuerpo: { almacenId: number; nombre?: string; muestraQr: boolean; permiteMarcar: boolean }) =>
    request<{
      equipo: { id: number; nombre: string; sucursal: string; muestraQr: boolean; permiteMarcar: boolean };
      credencial: string;
    }>("/marcado/equipos", { method: "POST", body: JSON.stringify(cuerpo) }),
  cambiarEquipo: (id: number, cuerpo: { nombre?: string; muestraQr?: boolean; permiteMarcar?: boolean }) =>
    request<EquipoSucursal>(`/marcado/equipos/${id}`, { method: "PATCH", body: JSON.stringify(cuerpo) }),
  quitarEquipo: (id: number) => request<{ ok: true }>(`/marcado/equipos/${id}`, { method: "DELETE" }),
};

/** «Llevás 4 h 06 min» */
export function duracion(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")} min`;
}

/** La hora local de un instante ISO: "08:01". */
export function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", hour12: false });
}

/** Lo que dice cada señal en criollo, para «Para revisar». */
export const BANDERAS: Record<string, string> = {
  MISMO_CELULAR: "El mismo celular marcó a otra persona hoy",
  OTRO_CELULAR: "Marcó desde un celular distinto al de siempre",
  OTRA_SUCURSAL: "Marcó en una sucursal que no es la suya",
  OTRO_LUGAR: "La PC de la recepción se usó desde otra conexión",
  PANTALLA_DUPLICADA: "La pantalla del QR apareció desde otra conexión",
  MANUAL: "Cargada a mano",
};
