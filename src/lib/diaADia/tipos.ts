/**
 * Lo que viaja con el backend para «Día a día» y las metas de ahorro
 * (CONTRATO-dia-a-dia-tablero-movil-2dic §3.1 a §3.3). Los nombres de campo son
 * los del backend. Toda la plata llega redondeada a centavos; los días son
 * `AAAA-MM-DD` del negocio (de medianoche a medianoche).
 *
 * Todo pide la feature `gastos`, `gastos.gestionar` y `costos.ver`: sin este
 * último el backend contesta 403 «Esta pantalla es sólo para quien ve costos y
 * ganancia».
 */

/** Lo que entró y salió en un día (o en un período). */
export interface CifrasDia {
  /** Lo vendido (lo mismo que `ventas` de Reportes › Resumen para ese día). */
  ventas: number;
  /** Cuántas ventas (los `tickets` de Reportes › Resumen). */
  cantidadVentas: number;
  /** Las compras de mercadería (entradas aprobadas con su costo). */
  compras: number;
  /** Los gastos anotados (el total de Gastos operativos). */
  gastos: number;
  /** compras + gastos. */
  salio: number;
  /** ventas − salió. Puede ser negativo. */
  queda: number;
}

/** Un día de `GET /dia-a-dia`. */
export interface DiaDelNegocio extends CifrasDia {
  fecha: string;
}

/** `GET /dia-a-dia`: todos los días del rango, de más viejo a más nuevo (también los que no tuvieron nada). */
export interface ListaDiaADia {
  /** Hoy, para el negocio. */
  hoy: string;
  dias: DiaDelNegocio[];
  totales: CifrasDia;
  /** Los totales divididos por la cantidad de días del rango. */
  promedio: { dias: number; ventas: number; salio: number; queda: number };
}

/** Un renglón de «En qué se fue la plata»: las compras (en uno solo) o una categoría de gasto. */
export interface RenglonDeCategoria {
  /** `COMPRAS` para las compras; el código de la categoría para un gasto (puede repetir `COMPRAS`). */
  codigo: string;
  nombre: string;
  total: number;
  cantidad: number;
}

/** Una compra o un gasto del día. */
export interface MovimientoDelDia {
  tipo: "COMPRA" | "GASTO";
  id: number;
  /** De una compra casi siempre «Compra de X y n más» (el proveedor se anota como texto). */
  concepto: string;
  categoria: string;
  categoriaNombre: string;
  monto: number;
  /** Quién la anotó; null si ya no se sabe. */
  usuario: string | null;
}

/** `GET /dia-a-dia/detalle`: las cifras del día (las mismas de la lista) y en qué se fue la plata. */
export interface DetalleDelDia extends DiaDelNegocio {
  /** De mayor a menor total. */
  porCategoria: RenglonDeCategoria[];
  /** De mayor a menor monto, hasta 200. */
  movimientos: MovimientoDelDia[];
}

/** Lo que vino quedando por día: los últimos 30 días completos (o desde la primera actividad). */
export interface Ritmo {
  dias: number;
  desde: string;
  hasta: string;
  /** Lo que quedó por día, en promedio. Puede ser negativo. */
  queda: number;
  /** Con 7 días o más ya se puede creer. */
  confiable: boolean;
}

/** Un «Guardé plata». */
export interface AporteAhorro {
  id: number;
  monto: number;
  fecha: string;
  nota: string | null;
  usuario: string | null;
}

/** Una meta, con sus cuentas ya hechas por el backend. */
export interface MetaAhorro {
  id: number;
  nombre: string;
  monto: number;
  /** La suma de lo que se anotó como guardado. */
  guardado: number;
  /** max(0, monto − guardado). */
  falta: number;
  /** Hasta 100, con 2 decimales. */
  avancePct: number;
  fechaLimite: string | null;
  /** De hoy a la fecha, los dos incluidos (0 si ya pasó); null sin fecha. */
  diasQueFaltan: number | null;
  /** Lo que hay que guardar por día para llegar, en bolivianos enteros; null si está cumplida, vencida o sin fecha. */
  porDia: number | null;
  /** La fecha ya pasó y no se cumplió. */
  vencida: boolean;
  cumplida: boolean;
  /** Guardando todo lo que queda por día, cuándo se llegaría; null si está cumplida o sin ritmo positivo. */
  llegaEl: string | null;
  nota: string | null;
  /** Del más nuevo al más viejo, hasta 50. */
  aportes: AporteAhorro[];
}

/** `GET /metas-ahorro`. */
export interface ListaMetas {
  hoy: string;
  /** Null si todavía no hay días cerrados con actividad. */
  ritmo: Ritmo | null;
  /** La suma de los `porDia` (las metas con fecha que siguen en carrera). */
  necesitaPorDia: number;
  /** Primero las que tienen fecha (la más próxima antes), después las sin fecha, al final las cumplidas. */
  metas: MetaAhorro[];
}

/** `POST /metas-ahorro` (y `PATCH`, con sólo lo que cambia). */
export interface MetaInput {
  nombre: string;
  monto: number;
  /** null = sin fecha. */
  fechaLimite: string | null;
  nota: string | null;
}

/** `POST /metas-ahorro/:id/aportes`. */
export interface AporteInput {
  monto: number;
  /** Sin día, hoy. Nunca futuro. */
  fecha?: string;
  nota: string | null;
  /** La misma dos veces devuelve la meta sin anotar otra vez. */
  clienteRequestId: string;
}
