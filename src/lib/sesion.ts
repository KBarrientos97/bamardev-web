/**
 * La sesión de la app dura 7 días desde que se emitió el token. Para que no
 * venza mientras se usa (PLAN-MARCADO-QR §0.7 F5: si no, cada semana alguien
 * escribiría su usuario y su clave en la puerta, al marcar), la app cambia su
 * token por uno nuevo cuando el que tiene ya cumplió un día (`/auth/renovar`).
 * El backend pone el tope: a los 90 días de haber entrado con la clave, hay
 * que volver a entrar.
 */

/** Pasado esto, el token se cambia por uno nuevo. */
export const RENOVAR_DESPUES_MS = 24 * 60 * 60 * 1000;

/** Cuándo se emitió el token (ms), leyendo `iat` sin verificar nada. */
export function emitidoEn(token: string): number | null {
  const partes = token.split(".");
  if (partes.length !== 3) return null;
  try {
    const base = partes[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(base.padEnd(base.length + ((4 - (base.length % 4)) % 4), "="))) as { iat?: unknown };
    return typeof json.iat === "number" ? json.iat * 1000 : null;
  } catch {
    return null;
  }
}

/** ¿Ya conviene renovarlo? Un token que no se puede leer, no se toca. */
export function debeRenovar(token: string | null, ahora = Date.now()): boolean {
  if (!token) return false;
  const iat = emitidoEn(token);
  return iat != null && ahora - iat > RENOVAR_DESPUES_MS;
}
