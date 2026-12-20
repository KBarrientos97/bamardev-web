import { request } from "../../../lib/api";

/**
 * Cliente de «Mi plata» (billar, Kevin, 20-dic-2026): cuánto hay en el QR y en
 * efectivo. Las cuentas las hace el backend (`src/plata/plata.ts`); la
 * pantalla sólo las muestra y manda lo que el dueño anota.
 */

export type Bolsillo = "QR" | "EFECTIVO";

export type TipoMovimiento = "APORTE" | "RETIRO" | "PROVEEDOR" | "OTRA_ENTRADA" | "OTRA_SALIDA" | "PASE";

export interface CuadreVigente {
  id: number;
  en: string;
  saldo: number;
}

export interface CajaAbiertaPlata {
  cajaId: number;
  cajero: string;
  abiertaEn: string;
  /** Lo que debería haber ahora en el cajón (el esperado del arqueo). */
  esperado: number;
}

/** TURNO sólo en la lista por período: una caja entera en un renglón. */
export type TipoHecho = "COBROS" | "APERTURA" | "CIERRE" | "TURNO" | "GASTO" | "RETIRO_SOCIO" | "MANUAL";

/** Algo que movió la plata, con lo que movió en cada bolsillo (con signo). */
export interface HechoPlata {
  clave: string;
  tipo: TipoHecho;
  en: string;
  /** Sólo los que tienen día y no hora (un gasto, un retiro de socio). */
  dia: string | null;
  titulo: string;
  detalle: string | null;
  qr: number;
  efectivo: number;
  /** Los anotados a mano: se pueden anular. */
  movimientoId: number | null;
  anulado: boolean;
}

export interface CuadrePlata {
  id: number;
  bolsillo: Bolsillo;
  en: string;
  saldoReal: number;
  /** Lo que decía el sistema; null en el punto de partida. */
  saldoSistema: number | null;
  /** real − sistema: negativo = faltaba. */
  diferencia: number | null;
  nota: string | null;
  quien: string | null;
  anulado: boolean;
}

export interface EstadoPlata {
  iniciado: boolean;
  fondoFijo: number | null;
  /** A qué hora termina el día del negocio (minutos desde la medianoche): arma «Hoy» y «Mes». */
  corteMin: number;
  qr: { saldo: number | null; cuadre: CuadreVigente | null };
  efectivo: {
    /** guardado + enCajas. */
    saldo: number | null;
    /** El efectivo fuera de una caja abierta (con el fondo que espera al próximo turno). */
    guardado: number | null;
    enCajas: number;
    cuadre: CuadreVigente | null;
  };
  total: number | null;
  cajasAbiertas: CajaAbiertaPlata[];
  /** Lo que se sugiere pasar al QR (con fondo fijo), o null. */
  aPasar: number | null;
  /**
   * «Lo dejo en efectivo»: desde cuándo lo que sobra (`aPasar`) se queda en
   * efectivo. Mientras tanto no se pide el pase: se recuerda. Se borra sola
   * cuando ya no sobra nada.
   */
  dejadoEnEfectivoEn: string | null;
  hechos: HechoPlata[];
  cuadres: CuadrePlata[];
}

export type GrupoTotal =
  | "COBROS"
  | "TURNOS"
  | "APORTE"
  | "OTRA_ENTRADA"
  | "PROVEEDOR"
  | "GASTO"
  | "RETIRO"
  | "RETIRO_SOCIO"
  | "OTRA_SALIDA"
  | "PASE_AL_QR"
  | "PASE_DEL_QR";

/** Un total del período: «Compras de mercadería · 3 — QR −Bs 150,00». */
export interface TotalPeriodo {
  grupo: GrupoTotal;
  titulo: string;
  qr: number;
  efectivo: number;
  cantidad: number;
}

/** Lo que movió la plata en un período (días de la jornada, los dos incluidos). */
export interface MovimientosPeriodo {
  desde: string;
  hasta: string;
  corteMin: number;
  totales: TotalPeriodo[];
  hechos: HechoPlata[];
  /** Hubo más renglones que los que llegaron (los totales suman todos). */
  recortado: boolean;
}

const json = (body: unknown) => ({ body: JSON.stringify(body) });

export const apiPlata = {
  estado: () => request<EstadoPlata>("/plata"),
  /** Lo que movió la plata entre dos días (`yyyy-MM-dd`), con los totales por tipo. */
  movimientos: (desde: string, hasta: string) =>
    request<MovimientosPeriodo>(`/plata/movimientos?desde=${desde}&hasta=${hasta}`),
  /** El fondo fijo (con `caja.operar`): la apertura lo propone y el cierre dice cuánto dejar. */
  fondo: () => request<{ fondoFijo: number | null }>("/plata/fondo"),
  guardarFondo: (fondoFijo: number | null) =>
    request<EstadoPlata>("/plata/ajustes", { method: "PUT", ...json({ fondoFijo }) }),
  cuadrar: (cuadres: { bolsillo: Bolsillo; saldoReal: number }[], nota?: string) =>
    request<EstadoPlata>("/plata/cuadres", { method: "POST", ...json({ cuadres, ...(nota ? { nota } : {}) }) }),
  anularCuadre: (id: number) => request<EstadoPlata>(`/plata/cuadres/${id}/anular`, { method: "POST" }),
  /** «Lo dejo en efectivo»: lo que sobra se queda en efectivo y el pase deja de pedirse. */
  dejarEnEfectivo: () => request<EstadoPlata>("/plata/dejar-en-efectivo", { method: "POST" }),
  anotar: (m: { tipo: TipoMovimiento; bolsillo: Bolsillo; monto: number; nota?: string }) =>
    request<EstadoPlata>("/plata/movimientos", { method: "POST", ...json(m) }),
  anularMovimiento: (id: number) => request<EstadoPlata>(`/plata/movimientos/${id}/anular`, { method: "POST" }),
};
