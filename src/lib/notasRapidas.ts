import { normalizar } from "./texto";

/**
 * Las notas rápidas del pedido (CONTRATO-pos-rapido §5.2): frases cortas que el
 * negocio carga en Configuración › Punto de venta («Extra ají», «Sin ají») y el
 * cajero toca en vez de escribir. No son nada aparte: escriben en la MISMA nota
 * de la línea, que sigue siendo un solo texto y sale en la comanda y en el
 * recibo como siempre. Sus partes van separadas por «, ».
 *
 * Lo que el cajero escribió a mano manda: un atajo sólo suma su frase al final
 * o la saca de donde esté, sin tocar ni reordenar lo demás. Así «sin cebolla»
 * escrito antes sigue diciendo «sin cebolla» después de prender y apagar
 * «Extra ají» las veces que haga falta.
 *
 * Puro, sin React: lo usan la nota de la línea del pedido y la hoja del plato.
 */

/** Hasta cuántas letras acepta el backend en la nota de una línea (`@MaxLength(200)` de `VentaDetalleInputDto.nota`). */
export const MAX_NOTA_LINEA = 200;

/**
 * La frase como se escribe en la nota: sin espacios de más y sin coma (la coma
 * separa las partes: una frase con coma quedaría partida en dos y no se podría
 * quitar tocándola). Configuración ya las guarda así; esto es por las dudas.
 */
const limpia = (frase: string) => frase.replace(/,/g, " ").replace(/\s+/g, " ").trim();

/** Una parte comparable: sin mayúsculas, tildes ni espacios de más («Extra  AJÍ» = «extra ají»). */
const clave = (texto: string) => normalizar(limpia(texto));

/** Si alguna parte de la nota es esa frase («sin cebolla, extra aji» tiene «Extra ají»). */
export function tieneNotaRapida(nota: string, frase: string): boolean {
  const buscada = clave(frase);
  if (!buscada) return false;
  return nota.split(",").some((parte) => clave(parte) === buscada);
}

/**
 * Tocar el atajo: si la frase está, la saca (de donde esté, y lo demás queda
 * como estaba, sin una coma colgando); si no, la suma al final («sin cebolla» →
 * «sin cebolla, Extra ají»). null si al sumarla la nota pasaría de
 * `MAX_NOTA_LINEA`: el atajo se dibuja apagado, porque el backend rechazaría la
 * venta entera por una nota larga.
 */
export function alternarNotaRapida(nota: string, frase: string): string | null {
  const buscada = clave(frase);
  if (!buscada) return null;
  // Las partes tal cual las escribió el cajero, con sus espacios: al volver a
  // unirlas con la misma coma, lo suyo queda letra por letra.
  const partes = nota.split(",");
  const quedan = partes.filter((parte) => clave(parte) !== buscada);
  if (quedan.length < partes.length) return quedan.join(",").replace(/^[\s,]+|[\s,]+$/g, "");
  // Una coma que el cajero dejó al final («sin cebolla,») no se duplica.
  const base = nota.replace(/[\s,]+$/, "").trim();
  const nueva = base ? `${base}, ${limpia(frase)}` : limpia(frase);
  return nueva.length > MAX_NOTA_LINEA ? null : nueva;
}

/** Si la nota dice algo: sin ninguna parte (vacía, sólo espacios o comas) es como no tener nota. */
const conPartes = (nota: string) => nota.replace(/[\s,]/g, "") !== "";

/**
 * La nota de dos líneas que se juntan en una (el carrito, al marcar la presa).
 * La hoja del plato guarda la nota y el armado en el mismo «Guardar cambios»:
 * si el armado deja la línea igual a otra que ya tenía nota, las dos van a la
 * línea que queda. Antes quedaba una sola (la de la otra, si tenía) y lo recién
 * escrito en la hoja desaparecía sin aviso.
 *
 * `a` va primero y tal cual; al final, las partes de `b` que `a` no dice (sin
 * mirar mayúsculas, tildes ni espacios de más, como `tieneNotaRapida`),
 * recortadas y en su orden, una sola vez cada una. Si la nota pasaría de
 * `MAX_NOTA_LINEA`, se suman sólo las partes de `b` que entren: ninguna se
 * corta por la mitad (diría otra cosa en la comanda) y `a` nunca se toca,
 * aunque sola ya fuera larga.
 */
export function juntarNotas(a: string, b: string): string {
  if (!conPartes(a)) return b;
  if (!conPartes(b)) return a;
  // Como en `alternarNotaRapida`: una coma que quedó al final de `a` no se duplica.
  const base = a.replace(/[\s,]+$/, "");
  let junta = base;
  for (const cruda of b.split(",")) {
    const parte = cruda.trim();
    if (!parte || tieneNotaRapida(junta, parte)) continue;
    const con = `${junta}, ${parte}`;
    if (con.length <= MAX_NOTA_LINEA) junta = con;
  }
  return junta === base ? a : junta;
}
