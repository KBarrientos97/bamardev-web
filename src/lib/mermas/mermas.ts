import { round2, round3 } from "../recetas/calculo";
import { cantidadValida, porcionesValidas } from "../recetas/medida";
import type { InsumoMedible, UnidadMedidaRenglon } from "../recetas/medida";
import type { MotivoMerma, ResumenMermas } from "./tipos";

/**
 * Las cuentas de una merma (CONTRATO-produccion-mermas §4.1 y §4.2, 29-nov): lo
 * que viaja al backend, lo que queda, lo que se pierde y el motivo dicho con
 * palabras. Son las del backend (`src/mermas/merma.ts`): lo que se ve antes de
 * guardar es lo que después se descuenta. El resumen del período NO se cuenta
 * acá: lo manda el backend ya calculado. Sin React ni red.
 */

/** Los motivos, en el orden de los chips de «¿Por qué?», con lo que dice cada uno. */
export const MOTIVOS_MERMA: readonly (readonly [MotivoMerma, string])[] = [
  ["VENCIDO", "Se venció"],
  ["DANADO", "Se dañó"],
  ["PREPARACION", "Se desperdició al preparar"],
  ["ACCIDENTE", "Se cayó o se quemó"],
  ["PERSONAL", "Comida del personal"],
  ["OTRO", "Otro"],
];

/**
 * Los motivos que se ofrecen en «¿Por qué?»: todos menos «Comida del personal».
 * Kevin (10-dic): «mermas dejarlo para producto dañado». Lo que comió el personal
 * tiene su propio registro (Mermas → «Comida del personal»). El motivo se queda
 * en `MOTIVOS_MERMA` porque el backend lo sigue aceptando (APKs viejos) y hay
 * mermas viejas con `PERSONAL` que se tienen que seguir viendo con su texto.
 */
export const MOTIVOS_MERMA_ELEGIBLES = MOTIVOS_MERMA.filter(([m]) => m !== "PERSONAL");

/** El motivo con palabras («Se venció»). Uno que esta pantalla no conoce (un backend más nuevo), tal cual llega. */
export function nombreDelMotivo(motivo: string): string {
  return MOTIVOS_MERMA.find(([m]) => m === motivo)?.[1] ?? motivo;
}

/**
 * En qué unidad arranca «¿Cuánto?»: la de su stock (kilos, litros, unidades),
 * que es en la que se dice lo que hay y lo que queda («2 kg de Papa»). Con el
 * selector se pasa a gramos o mililitros, o a la porción si el producto tiene
 * rinde («3 presas»).
 */
export const UNIDAD_INICIAL_MERMA: UnidadMedidaRenglon = "BASE";

/**
 * Lo escrito en «¿Cuánto?», como viaja: `cantidad` en la unidad base, a 3
 * decimales (más de 0 y hasta 100.000) y, si se escribió en porciones, también
 * `porciones` (informativo: «3 presas»). Null si no vale.
 */
export function medidaDeMerma(
  texto: string,
  unidad: UnidadMedidaRenglon,
  producto: InsumoMedible,
): { cantidad: number; porciones: number | null } | null {
  const cantidad = cantidadValida(texto, unidad, producto);
  if (cantidad == null) return null;
  if (unidad !== "PORCION") return { cantidad, porciones: null };
  const porciones = porcionesValidas(texto);
  return porciones == null ? null : { cantidad, porciones };
}

/**
 * Lo que se pierde: `round2(cantidad × costo de la unidad base)`, la cuenta del
 * backend. Null sin costo (sin `costos.ver`, o un producto que todavía no tiene
 * costo): un «Bs 0,00» se leería como que no se perdió nada.
 */
export function costoDeMerma(cantidad: number, costo: number | null | undefined): number | null {
  if (costo == null || !(costo > 0)) return null;
  return round2(cantidad * costo);
}

/** Lo que queda después de la merma, en la unidad base y a 3 decimales. Puede ser negativo: nunca se frena. */
export function quedaDespues(stock: number, cantidad: number): number {
  return round3(stock - cantidad);
}

/**
 * «Lo que más»: el primer motivo del resumen, que el backend ya ordena (por lo
 * que costó; sin `costos.ver`, por las veces). Null si no hubo mermas.
 */
export function motivoQueMas(resumen: Pick<ResumenMermas, "porMotivo">): string | null {
  const primero = resumen.porMotivo[0];
  return primero ? nombreDelMotivo(primero.motivo) : null;
}

/** ¿Se puede guardar? Hace falta qué, cuánto y por qué; con «Otro», además, contar qué pasó. */
export function sePuedeGuardar(p: {
  productoId: number | null;
  medida: { cantidad: number } | null;
  motivo: MotivoMerma | null;
  nota: string;
}): boolean {
  if (p.productoId == null || !p.medida || !p.motivo) return false;
  return p.motivo !== "OTRO" || p.nota.trim() !== "";
}
