/**
 * Mantenimiento por horas de uso (G) y «Mirá tu cuenta» (H) del administrador,
 * puros: qué dice cada mesa de su desgaste, cuándo le toca mantenimiento, el
 * enlace del QR y la validación del aviso.
 */

/** Lo que el backend manda de cada mesa del admin para estas dos funciones. */
export interface MesaSalonAdmin {
  horasDeJuego?: number;
  mantenimientoEn?: string | null;
  mantenimientoNota?: string | null;
}

/** Los motivos de siempre; «Otro» pide escribirlo. */
export const MOTIVOS_MANTENIMIENTO = ["Cambio de paño", "Bolas", "Puntas de tacos", "Limpieza", "Otro"] as const;
export const NOTA_MAX = 120;

/** El aviso de mantenimiento admite de 10 a 10000 horas (el backend lo exige igual). */
export const HORAS_MIN = 10;
export const HORAS_MAX = 10_000;

/** «12,5 h»: coma decimal, un decimal como mucho y sin «,0» de relleno. */
export function textoHoras(horas: number): string {
  const n = Number.isFinite(horas) ? horas : 0;
  return `${n.toLocaleString("es-BO", { minimumFractionDigits: 0, maximumFractionDigits: 1 })} h`;
}

/** «12 ago»: sin el punto que algunos navegadores le agregan al mes abreviado. */
export function textoFechaCorta(iso: string): string {
  return new Date(iso).toLocaleDateString("es-BO", { day: "numeric", month: "short" }).replace(/\./g, "");
}

/** El renglón de cada mesa: «12,5 h de juego desde el 12 ago · Cambio de paño» o «… desde que se creó». */
export function renglonMantenimiento(m: MesaSalonAdmin): string {
  const horas = textoHoras(m.horasDeJuego ?? 0);
  if (!m.mantenimientoEn) return `${horas} de juego desde que se creó`;
  const nota = m.mantenimientoNota?.trim();
  return `${horas} de juego desde el ${textoFechaCorta(m.mantenimientoEn)}${nota ? ` · ${nota}` : ""}`;
}

/** ¿Le toca? Sin aviso configurado (null) nunca; al llegar a las horas, sí (no recién al pasarlas). */
export function leTocaMantenimiento(horasDeJuego: number | undefined, avisoHoras: number | null | undefined): boolean {
  if (avisoHoras == null) return false;
  return (horasDeJuego ?? 0) >= avisoHoras;
}

/**
 * La nota que viaja: el motivo elegido, o lo escrito si es «Otro». null si
 * falta (el botón queda apagado en vez de mandar una nota vacía).
 */
export function notaDeMantenimiento(motivo: string | null, libre: string): string | null {
  if (!motivo) return null;
  if (motivo !== "Otro") return motivo;
  const t = libre.trim().slice(0, NOTA_MAX);
  return t || null;
}

/**
 * El campo «avisar cada N horas»: vacío = sin aviso (null), un entero de 10 a
 * 10000 = ese aviso, otra cosa = inválido (no se guarda por adivinar).
 */
export function horasDeAviso(texto: string): { ok: true; horas: number | null } | { ok: false; error: string } {
  const t = texto.trim();
  if (!t) return { ok: true, horas: null };
  if (!/^\d+$/.test(t)) return { ok: false, error: "Poné un número entero de horas." };
  const n = Number(t);
  if (n < HORAS_MIN || n > HORAS_MAX) return { ok: false, error: `De ${HORAS_MIN} a ${HORAS_MAX} horas, o vacío para no avisar.` };
  return { ok: true, horas: n };
}

/** El enlace que lleva el QR de una mesa (absoluto: se escanea desde otro equipo). */
export function urlCuenta(origen: string, token: string): string {
  return `${origen}/mesa/${encodeURIComponent(token)}`;
}

const escapar = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * La hoja que se imprime para pegar en la mesa: la invitación, el número de
 * mesa y el QR. Sin el nombre del negocio ni nada más: es un papel que va a
 * la vista de todos. `svg` viene de la librería de QR, no de un usuario.
 */
export function htmlHojaQr(args: { numero: number; svg: string; url: string }): string {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Mesa ${args.numero} · Mirá tu cuenta</title>
<style>
  body { font-family: system-ui, sans-serif; text-align: center; margin: 0; padding: 40px 24px; color: #111827; }
  h1 { font-size: 34px; margin: 0 0 6px; }
  h2 { font-size: 26px; margin: 0 0 28px; font-weight: 600; color: #374151; }
  .qr { width: 320px; height: 320px; margin: 0 auto; }
  p { margin: 22px 0 0; font-size: 13px; color: #6b7280; word-break: break-all; }
</style></head>
<body>
  <h1>Escaneá y mirá tu cuenta</h1>
  <h2>Mesa ${args.numero}</h2>
  <div class="qr">${args.svg}</div>
  <p>${escapar(args.url)}</p>
</body></html>`;
}
