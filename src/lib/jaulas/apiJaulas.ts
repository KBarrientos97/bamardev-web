import { qs, request } from "../api";

/*
 * Las jaulas de espera de la peluquería de mascotas (feature `jaulas`,
 * 26-dic-2026). La mascota llega, espera en una jaula, pasa al baño y vuelve
 * hasta que la retiran: no se queda a dormir, no se cobra y no se le avisa al
 * dueño. Se atienden perros y gatos.
 *
 * Los instantes vienen en milisegundos epoch y `minutos` ya viene calculado
 * con la hora del servidor: la compu de la recepción puede tener la hora
 * corrida, y «hace 40 min» tiene que ser el mismo en todas las pantallas.
 */

export type Tamano = "CHICO" | "MEDIANO" | "GRANDE";
export type Especie = "PERRO" | "GATO";
/** Los tres estados que se tocan desde el tablero. RETIRADO tiene su propia ruta. */
export type EstadoAbierto = "EN_ESPERA" | "EN_SERVICIO" | "LISTO";
export type EstadoEstadia = EstadoAbierto | "RETIRADO";

export interface SucursalJaulas {
  id: number;
  nombre: string;
}

export interface MascotaDeEstadia {
  id: number;
  nombre: string;
  especie: Especie;
  tamano: Tamano;
  raza: string | null;
  notas: string | null;
}

export interface Estadia {
  id: number;
  jaulaId: number;
  estado: EstadoEstadia;
  notas: string | null;
  citaId: number | null;
  ingresoEn: number;
  estadoEn: number;
  minutos: number;
  mascota: MascotaDeEstadia;
  cliente: { id: number; nombre: string };
}

export interface JaulaDelTablero {
  id: number;
  nombre: string;
  tamano: Tamano;
  orden: number;
  estadia: Estadia | null;
}

export interface MascotaDeCita {
  id: number;
  nombre: string;
  especie: Especie;
  tamano: Tamano;
  /** Nombre de la jaula donde está ahora, o null. */
  enJaula: string | null;
  /** Ya entró y salió con esta cita: no se ofrece de nuevo. */
  yaPaso: boolean;
  /** La jaula libre más chica donde entra, o null. */
  sugerida: number | null;
}

export interface CitaDeHoy {
  id: number;
  inicio: number;
  estado: string;
  cliente: { id: number; nombre: string };
  mascotas: MascotaDeCita[];
}

export interface Tablero {
  ahora: number;
  sucursal: SucursalJaulas;
  jaulas: JaulaDelTablero[];
  citasHoy: CitaDeHoy[];
}

export interface EstadiaDelHistorial extends Estadia {
  jaula: { id: number; nombre: string };
  retiradoEn: number | null;
  ingresadaPor: string | null;
  retiradaPor: string | null;
}

export interface Historial {
  fecha: string;
  sucursal: SucursalJaulas;
  estadias: EstadiaDelHistorial[];
}

/** Una jaula en la configuración: incluye las apagadas, no las quitadas. */
export interface JaulaConfig {
  id: number;
  nombre: string;
  tamano: Tamano;
  orden: number;
  activa: boolean;
  ocupada: boolean;
}

export interface Mascota {
  id: number;
  nombre: string;
  especie: Especie;
  tamano: Tamano;
  raza: string | null;
  notas: string | null;
  activa: boolean;
  cliente: { id: number; nombre: string };
  enJaula: { id: number; nombre: string } | null;
}

export interface MascotaInput {
  clienteId: number;
  nombre: string;
  especie: Especie;
  tamano: Tamano;
  raza?: string | null;
  notas?: string | null;
}

export type EditarMascotaInput = Partial<Omit<MascotaInput, "clienteId">> & { activa?: boolean };

const json = (method: string, cuerpo?: unknown): RequestInit => ({
  method,
  ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
});

export const apiJaulas = {
  tablero: (sucursalId?: number | null) => request<Tablero>(`/jaulas/tablero${qs({ sucursalId })}`),
  historial: (fecha: string, sucursalId?: number | null) =>
    request<Historial>(`/jaulas/historial${qs({ fecha, sucursalId })}`),

  // ── Configuración ──
  lista: (sucursalId?: number | null) =>
    request<{ sucursal: SucursalJaulas; jaulas: JaulaConfig[] }>(`/jaulas${qs({ sucursalId })}`),
  crear: (input: { nombre: string; tamano: Tamano; sucursalId?: number | null; orden?: number }) =>
    request<JaulaConfig>("/jaulas", json("POST", input)),
  editar: (id: number, input: { nombre?: string; tamano?: Tamano; orden?: number; activa?: boolean }) =>
    request<JaulaConfig>(`/jaulas/${id}`, json("PATCH", input)),
  quitar: (id: number) => request<{ ok: true }>(`/jaulas/${id}`, json("DELETE")),

  // ── Mover mascotas ──
  ingresar: (jaulaId: number, input: { mascotaId: number; citaId?: number; notas?: string | null; forzar?: boolean }) =>
    request<Estadia>(`/jaulas/${jaulaId}/ingresar`, json("POST", input)),
  cambiarEstadia: (id: number, input: { estado?: EstadoAbierto; notas?: string | null }) =>
    request<Estadia>(`/jaulas/estadias/${id}`, json("PATCH", input)),
  mover: (id: number, input: { jaulaId: number; forzar?: boolean }) =>
    request<Estadia>(`/jaulas/estadias/${id}/mover`, json("POST", input)),
  retirar: (id: number) => request<{ ok: true; jaulaId: number }>(`/jaulas/estadias/${id}/retirar`, json("POST")),
};

export const apiMascotas = {
  /** Por texto: nombre de la mascota, del dueño o su teléfono (≥ 4 dígitos). */
  buscar: (q: string) => request<Mascota[]>(`/mascotas${qs({ q })}`),
  delCliente: (clienteId: number) => request<Mascota[]>(`/mascotas${qs({ clienteId })}`),
  crear: (input: MascotaInput) => request<Mascota>("/mascotas", json("POST", input)),
  editar: (id: number, input: EditarMascotaInput) => request<Mascota>(`/mascotas/${id}`, json("PATCH", input)),
};
