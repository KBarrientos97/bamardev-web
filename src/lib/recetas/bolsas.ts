/**
 * «Una sola bolsa por pedido» (CONTRATO-bolsa-del-pedido, 8-dic): las cuentas
 * de la pantalla de Configuración, sin React.
 *
 * Kevin: «si es solo 1 eco, utilizará su bolsa nomás de eco, la chica; si es
 * 4 eco, no va a utilizar 4 bolsas chica». El negocio arma una lista de bolsas
 * con «le entran hasta N platos» y el backend descuenta, por pedido, la más
 * chica en la que entran todos. Acá sólo se valida lo que el dueño escribe y se
 * le muestra «cómo queda», calculado de la misma lista: así lo que lee es lo
 * que va a pasar y no una explicación aparte que se desactualiza.
 */

/** Una fila en edición: nada viene precargado (regla del dueño), por eso `null` y texto. */
export interface FilaBolsa {
  insumoId: number | null;
  nombre: string;
  /** Lo que se tipeó; se valida recién al guardar. */
  hasta: string;
}

/** Lo máximo que el backend deja (400 si hay más). */
export const MAX_BOLSAS = 6;
export const MAX_PLATOS_BOLSA = 100;

/** El número de una fila si es un entero de 1 a 100; si no, `null`. */
export function platosDeFila(texto: string): number | null {
  const t = texto.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= MAX_PLATOS_BOLSA ? n : null;
}

/**
 * Lo que está mal en la lista, con la frase para el dueño, o `null` si se
 * puede mandar. Se revisa en este orden para que el aviso hable de la primera
 * fila con problema y no de la última. Una lista vacía no se valida acá: el
 * interruptor apagado es el que la manda vacía.
 */
export function validarBolsas(filas: FilaBolsa[]): string | null {
  if (filas.length === 0) return "Agregá al menos una bolsa o apagá el interruptor.";
  if (filas.length > MAX_BOLSAS) return `Hasta ${MAX_BOLSAS} bolsas.`;
  const vistos = new Set<number>();
  const numeros = new Set<number>();
  for (const f of filas) {
    if (f.insumoId === null) return "Elegí la bolsa en cada renglón.";
    const n = platosDeFila(f.hasta);
    if (n === null) return `Poné cuántos platos le entran a «${f.nombre}»: un número entero de 1 a ${MAX_PLATOS_BOLSA}.`;
    if (vistos.has(f.insumoId)) return "Esa bolsa ya está en la lista.";
    vistos.add(f.insumoId);
    if (numeros.has(n)) return "Dos bolsas no pueden llevar la misma cantidad de platos.";
    numeros.add(n);
  }
  return null;
}

/** Lo que se manda al PATCH: ordenado por cantidad, sin el nombre. Supone `validarBolsas` en `null`. */
export function bolsasParaEnviar(filas: FilaBolsa[]): { insumoId: number; hasta: number }[] {
  return filas
    .map((f) => ({ insumoId: f.insumoId as number, hasta: platosDeFila(f.hasta) as number }))
    .sort((a, b) => a.hasta - b.hasta);
}

const platos = (n: number) => (n === 1 ? "1 plato" : `${n} platos`);

/**
 * «Cómo queda»: una línea por bolsa con los platos que lleva, y al final qué
 * pasa si el pedido es más grande. Una lista sin completar (falta la bolsa o el
 * número, o está mal) no muestra nada: una explicación a medias se lee como la
 * regla. Los huecos se respetan (chica 1 / grande 10: «2 a 10 platos → Bolsa
 * grande»), porque ahí un pedido de 5 platos usa la grande, no la chica.
 */
export function comoQueda(filas: FilaBolsa[]): string[] {
  if (filas.length === 0 || validarBolsas(filas) !== null) return [];
  const ordenadas = filas
    .map((f) => ({ nombre: f.nombre, hasta: platosDeFila(f.hasta) as number }))
    .sort((a, b) => a.hasta - b.hasta);
  const lineas: string[] = [];
  let desde = 1;
  for (const b of ordenadas) {
    lineas.push(desde === b.hasta ? `${platos(desde)} → ${b.nombre}` : `${desde} a ${platos(b.hasta)} → ${b.nombre}`);
    desde = b.hasta + 1;
  }
  const tope = ordenadas[ordenadas.length - 1].hasta;
  lineas.push(`Más de ${platos(tope)}: se juntan varias bolsas`);
  return lineas;
}
