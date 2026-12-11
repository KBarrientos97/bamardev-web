/**
 * Lo que viaja con `GET /reponer` (CONTRATO-dia-a-dia-tablero-movil-2dic §3.4):
 * los insumos y preparados que piden atención y los platos con receta que ya
 * no alcanzan. No viaja plata. Es un aviso: nunca frena nada.
 */

/** Por qué se lista algo: sin stock, bajo su mínimo o que al ritmo de la semana no llega a mañana. */
export type MotivoReposicion = "SIN_STOCK" | "BAJO_MINIMO" | "SE_ACABA";

/** Un insumo o un preparado que hay que reponer. */
export interface RenglonReponer {
  id: number;
  nombre: string;
  /** Su unidad base: «Kilogramo», «Litro», «Unidad»… */
  unidad: string | null;
  /** En su unidad base, de la sucursal mirada. Puede ser negativo. */
  stock: number;
  /** «Avisarme cuando queden menos de…»; 0 = sin aviso. */
  minimo: number;
  /** Lo que se gastó por día en la última semana; null sin consumo. */
  consumoDiario: number | null;
  /** Para cuántos días alcanza (redondeado hacia abajo); null sin consumo. */
  diasQueAlcanza: number | null;
  /** Uno de `MotivoReposicion` (un backend más nuevo podría mandar otro). */
  motivo: string;
  /** Cómo se llama la porción; null si no tiene rinde. */
  porcionNombre: string | null;
  /** Lo que queda en porciones, entero hacia abajo; null sin rinde. */
  porciones: number | null;
  /**
   * Cómo se compra («Paquete», «Caja»…) y cuánto trae, en la unidad base
   * (7-dic): con eso «Para reponer» dice «1 paquete (100 unidades)». Opcionales:
   * el backend de PROD todavía no los manda y entonces todo se dice como antes.
   */
  compraUnidad?: string | null;
  compraContenido?: number | null;
  /** Sólo en los preparados (con «Preparaciones y producción» prendido): ya tiene su receta. */
  tieneReceta?: boolean;
}

/** Un plato con receta que ya no alcanza para uno, con lo que lo limita. */
export interface PlatoQueNoAlcanza {
  id: number;
  nombre: string;
  /** El nombre del insumo que lo limita. */
  limite: string | null;
}

/** `GET /reponer`. Con las recetas apagadas viene `activo: false` y todo vacío. */
export interface ParaReponer {
  activo: boolean;
  /** Con «Preparaciones y producción» apagado, los preparados vienen acá. */
  insumos: RenglonReponer[];
  preparados: RenglonReponer[];
  platos: PlatoQueNoAlcanza[];
  /** insumos + preparados + platos (lo que viaja: hasta 50 por lista). */
  total: number;
}
