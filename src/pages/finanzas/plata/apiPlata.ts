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
  /** Con cuánto se abrió: es plata del negocio y suma al efectivo. */
  cambio: number;
  /** Lo que debería haber ahora en el cajón (el esperado del arqueo). */
  esperado: number;
  /** Lo cobrado por QR y otros medios en este turno, que todavía no suma. */
  qr: number;
}

/** Lo que lleva el turno abierto: no está en ningún saldo, entra al cerrar la caja. */
export interface TurnoAbierto {
  qr: number;
  /** Lo vendido en efectivo menos lo que salió del cajón (puede ser negativo). */
  efectivo: number;
}

/** TURNO sólo en la lista por período: una caja entera en un renglón. */
export type TipoHecho = "COBROS" | "APERTURA" | "CIERRE" | "TURNO" | "GASTO" | "RETIRO_SOCIO" | "MANUAL";

/** Una compra de Inventario sin anotar con qué se pagó. */
export interface CompraPorAnotar {
  /** El movimiento de Inventario. */
  id: number;
  /** `yyyy-MM-dd` */
  dia: string;
  /** «24 Paceña, 12 Coca». */
  titulo: string;
  total: number;
  /** Lo que falta anotar: menos que `total` si ya hay una parte. */
  falta: number;
  /** Ese bolsillo se cuadró después de la compra: anotarla ahí no resta otra vez. */
  contada: { qr: boolean; efectivo: boolean };
}

/** Una venta por QR que no pagaron. */
export interface Deuda {
  id: number;
  en: string;
  titulo: string;
  monto: number;
  nota: string | null;
}

/** Una venta cobrada por QR, para elegir la que no pagaron. */
export interface VentaPorQr {
  id: number;
  en: string;
  titulo: string;
  monto: number;
}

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
  /** De una caja que sigue abierta (su turno, o una venta suya sin pagar): se ve y no está en los totales. */
  turnoAbierto: boolean;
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
    /** El cambio con que se abrieron las cajas que siguen abiertas. */
    enCajas: number;
    cuadre: CuadreVigente | null;
  };
  total: number | null;
  cajasAbiertas: CajaAbiertaPlata[];
  /** Lo vendido con la caja abierta, que todavía no suma. null sin caja abierta. */
  turno: TurnoAbierto | null;
  /** De la más vieja a la más nueva. */
  comprasPorAnotar: CompraPorAnotar[];
  /** Las ventas por QR que todavía no pagaron. */
  teDeben: Deuda[];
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
  | "YA_PAGARON"
  | "NO_PAGARON"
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

// ───────────────────────── Cuentas claras ─────────────────────────

/** Un producto que falta reponer: habia + entraron − salieron = hay. */
export interface ProductoAReponer {
  id: number;
  nombre: string;
  habia: number;
  entraron: number;
  salieron: number;
  hay: number;
  falta: number;
  costoInicial: number;
  costoHoy: number;
  /** Cuánto subió (+) o bajó (−) el costo desde el inicio, en %. */
  variacion: number;
  alInicio: number;
  aHoy: number;
}

export interface GrupoAReponer {
  categoria: string;
  unidades: number;
  alInicio: number;
  aHoy: number;
  productos: ProductoAReponer[];
}

export interface CambioDeCosto {
  id: number;
  nombre: string;
  costoInicial: number;
  costoHoy: number;
  variacion: number;
  compras: { dia: string; cantidad: number; costo: number; variacion: number }[];
}

export interface LineaCuentas {
  clave: string;
  titulo: string;
  /** Con signo: + entró, − salió. */
  monto: number;
  detalle: { dia: string | null; titulo: string; monto: number }[];
}

export interface GastoPorVenir {
  concepto: string;
  dia: string | null;
  /** null = todavía no se sabe cuánto. */
  monto: number | null;
}

/** Lo que hay de verdad en un bolsillo. */
export interface CuadreNuevo {
  bolsillo: Bolsillo;
  saldoReal: number;
  /** Sólo del QR: los cobros del turno abierto ya están en el banco (no se suman otra vez al cerrar). */
  turnoIncluido?: boolean;
}

/** «Cuentas claras» (Kevin, 25-dic): cuánta plata hay, de dónde salió y para qué es. */
export interface CuentasClaras {
  /** Desde qué día se cuenta (`yyyy-MM-dd`). */
  desde: string;
  /** false = nadie lo eligió: es el día de la primera venta. */
  desdeElegido: boolean;
  plataInicial: number;
  hoy: string;
  /** `total` null = falta decir cuánto hay en el QR o en efectivo. */
  hay: { qr: number | null; efectivo: number | null; total: number | null };
  /** Lo del turno abierto: no está en `hay` ni en `lineas`, entra al cerrar la caja. */
  turno: TurnoAbierto | null;
  lineas: LineaCuentas[];
  deberia: number;
  /** hay − debería: + sobra, − falta. null sin `hay.total`. */
  diferencia: number | null;
  /** Compras cargadas sin anotar con qué se pagaron (`comprasPorAnotar`). */
  sinAnotar: number;
  /** Compras pagadas que no están cargadas en Inventario. */
  sinCargar: number;
  reposicion: {
    grupos: GrupoAReponer[];
    unidades: number;
    alInicio: number;
    /** Lo que se movió por el cambio de los costos: aHoy − alInicio. */
    porCostos: number;
    aHoy: number;
    sinCosto: { id: number; nombre: string; falta: number }[];
    demas: { unidades: number; monto: number };
  };
  costos: CambioDeCosto[];
  porPagar: GastoPorVenir[];
  viene: GastoPorVenir[];
  destino: {
    reponer: number;
    porPagar: number;
    fondo: number;
    libre: number;
    viene: number;
    /** libre − viene: lo que se podría repartir, o (negativo) lo que falta juntar. */
    despues: number;
  };
}

const json = (body: unknown) => ({ body: JSON.stringify(body) });

export const apiPlata = {
  estado: () => request<EstadoPlata>("/plata"),
  /** Lo que movió la plata entre dos días (`yyyy-MM-dd`), con los totales por tipo. */
  movimientos: (desde: string, hasta: string) =>
    request<MovimientosPeriodo>(`/plata/movimientos?desde=${desde}&hasta=${hasta}`),
  /** «Cuentas claras»: cuánta plata hay, de dónde salió y para qué es. */
  cuentas: () => request<CuentasClaras>("/plata/cuentas"),
  /** Desde qué día se cuenta y cuánta plata había; `desde: null` = desde la primera venta. */
  guardarInicio: (desde: string | null, plataInicial = 0) =>
    request<CuentasClaras>("/plata/cuentas/inicio", { method: "PUT", ...json({ desde, plataInicial }) }),
  /** El fondo fijo (con `caja.operar`): la apertura lo propone y el cierre dice cuánto dejar. */
  fondo: () => request<{ fondoFijo: number | null }>("/plata/fondo"),
  guardarFondo: (fondoFijo: number | null) =>
    request<EstadoPlata>("/plata/ajustes", { method: "PUT", ...json({ fondoFijo }) }),
  cuadrar: (cuadres: CuadreNuevo[], nota?: string) =>
    request<EstadoPlata>("/plata/cuadres", { method: "POST", ...json({ cuadres, ...(nota ? { nota } : {}) }) }),
  anularCuadre: (id: number) => request<EstadoPlata>(`/plata/cuadres/${id}/anular`, { method: "POST" }),
  /** «Lo dejo en efectivo»: lo que sobra se queda en efectivo y el pase deja de pedirse. */
  dejarEnEfectivo: () => request<EstadoPlata>("/plata/dejar-en-efectivo", { method: "POST" }),
  anotar: (m: { tipo: TipoMovimiento; bolsillo: Bolsillo; monto: number; nota?: string }) =>
    request<EstadoPlata>("/plata/movimientos", { method: "POST", ...json(m) }),
  /** Con qué se pagó una compra: efectivo + qr = lo que falta anotar de ella. */
  pagarCompra: (id: number, efectivo: number, qr: number) =>
    request<EstadoPlata>(`/plata/compras/${id}/pago`, { method: "POST", ...json({ efectivo, qr }) }),
  /** Las ventas por QR de los últimos 14 días. */
  ventasPorQr: () => request<VentaPorQr[]>("/plata/ventas-qr"),
  /** «No me pagaron una venta»: no cambia la venta ni la ganancia. Sin monto, toda. */
  ventaNoPagada: (id: number, datos: { monto?: number; nota?: string } = {}) =>
    request<EstadoPlata>(`/plata/ventas/${id}/no-pagada`, { method: "POST", ...json(datos) }),
  /** «Ya me pagó»: entra a ese bolsillo. */
  yaMePago: (id: number, bolsillo: Bolsillo) =>
    request<EstadoPlata>(`/plata/deudas/${id}/pagada`, { method: "POST", ...json({ bolsillo }) }),
  anularMovimiento: (id: number) => request<EstadoPlata>(`/plata/movimientos/${id}/anular`, { method: "POST" }),
};
