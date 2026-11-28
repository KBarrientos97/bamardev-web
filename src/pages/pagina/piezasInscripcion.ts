/** Lo que comparten las pantallas de «Inscribirme». */

export const bs = (n: number) => `Bs ${n.toLocaleString("es-BO", { maximumFractionDigits: 2 })}`;

/** Hoy en la hora del celular, `AAAA-MM-DD`. */
export function hoyLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Un fondo apenas teñido con el color de la marca, para lo elegido; gris si el color no es `#RRGGBB`. */
export const tinte = (color: string) => (/^#[0-9a-f]{6}$/i.test(color) ? `${color}0F` : "#F9FAFB");
