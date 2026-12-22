import { request } from "../../../lib/api";

/**
 * Las rutas del Club de Jugadores Frecuentes (`/billar/club`, backend de
 * dic-2026). Las horas viajan en número (con 1 o 2 decimales); las fechas, en
 * ISO. El cliente es un `Cliente` del negocio (el mismo del fiado): el celular
 * lo identifica.
 */

export interface AjustesClub {
  activo: boolean;
  metaHoras: number;
  premioBs: number;
  /** 1 = lunes … 7 = domingo. */
  diasCanje: number[];
  /** Null = no vence. */
  venceDias: number | null;
}

/** Un cliente del club, como sale en la lista y en el detalle. */
export interface MiembroLista {
  id: number;
  nombre: string;
  celular: string;
  activo: boolean;
  horas: number;
  metaHoras: number;
  faltanHoras: number;
  recompensasDisponibles: number;
  ultimaVisita: string | null;
  creadoEn: string;
  /** Se anotó solo desde el enlace del club (21-dic). Falta en un backend anterior. */
  porSuCuenta?: boolean;
}

export type EstadoRecompensa = "DISPONIBLE" | "CANJEADA" | "ANULADA" | "VENCIDA";

export interface RecompensaDetalle {
  id: number;
  monto: number;
  estado: EstadoRecompensa;
  generadaEn: string;
  venceEn: string | null;
  canjeadaEn: string | null;
  montoAplicado: number | null;
  mesa: number | null;
  canjeadaPor: string | null;
  anuladaEn: string | null;
  anuladaMotivo: string | null;
}

export interface MovimientoClub {
  id: number;
  tipo: string;
  minutos: number;
  saldoDespues: number;
  motivo: string | null;
  mesa: number | null;
  usuario: string | null;
  creadoEn: string;
}

export interface DetalleMiembroApi {
  miembro: MiembroLista;
  recompensas: RecompensaDetalle[];
  movimientos: MovimientoClub[];
  visitas: { sesionId: number | null; fecha: string; mesa: number | null; horas: number }[];
}

export interface ResumenClub {
  clientes: number;
  activos: number;
  horasAcumuladas: number;
  recompensasDisponibles: number;
  recompensasCanjeadas: number;
  descuentosBs: number;
  proximos: MiembroLista[];
}

interface Cantidad {
  cantidad: number;
  bs: number;
}

export interface ReporteClubApi {
  generadas: Cantidad;
  canjeadas: Cantidad;
  pendientes: Cantidad;
  vencidas: Cantidad;
  horasAcumuladas: number;
  topHoras: { miembroId: number; nombre: string; horas: number }[];
  topVisitas: { miembroId: number; nombre: string; visitas: number }[];
  impacto: { descuentosBs: number; ventasMiembrosBs: number; sesionesMiembros: number };
}

const enviar = <T>(ruta: string, cuerpo: object = {}, method = "POST") =>
  request<T>(ruta, { method, body: JSON.stringify(cuerpo) });

export const apiClub = {
  ajustes: () => request<AjustesClub>("/billar/club/ajustes"),
  guardarAjustes: (a: AjustesClub) => enviar<AjustesClub>("/billar/club/ajustes", a, "PUT"),
  miembros: (q: string, estado: "activos" | "inactivos" | "todos" = "activos") =>
    request<MiembroLista[]>(`/billar/club/miembros?q=${encodeURIComponent(q)}&estado=${estado}`),
  crearMiembro: (nombre: string, celular: string) => enviar<MiembroLista>("/billar/club/miembros", { nombre, celular }),
  miembro: (id: number) => request<DetalleMiembroApi>(`/billar/club/miembros/${id}`),
  editarMiembro: (id: number, cambios: { nombre?: string; celular?: string; activo?: boolean }) =>
    enviar<MiembroLista>(`/billar/club/miembros/${id}`, cambios, "PATCH"),
  ajustarHoras: (id: number, minutos: number, motivo: string) =>
    enviar<MiembroLista>(`/billar/club/miembros/${id}/ajuste`, { minutos, motivo }),
  resumen: () => request<ResumenClub>("/billar/club/resumen"),
  reporte: (desde: string, hasta: string, sucursalId?: number | null) =>
    request<ReporteClubApi>(
      `/billar/club/reporte?desde=${desde}&hasta=${hasta}${sucursalId != null ? `&sucursalId=${sucursalId}` : ""}`,
    ),
  /** El enlace para que el cliente se registre solo: la llave vigente, o null si nunca se generó. */
  enlaceRegistro: () => request<{ token: string | null }>("/billar/club/enlace-registro"),
  /** Una llave nueva: el QR o el enlace anterior dejan de andar. */
  nuevoEnlaceRegistro: () => enviar<{ token: string }>("/billar/club/enlace-registro"),
  /** Lo que se dejó de cobrar en esa caja por recompensas (para el cierre de caja). */
  deCaja: (cajaId: number) => request<{ cantidad: number; bs: number }>(`/billar/club/caja/${cajaId}`),
};
