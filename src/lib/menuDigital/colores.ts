import { esClaro } from "../tickets/llamado";
import type { NavidadMenu, PantallaMenu, TemaMenu } from "../../types/menuDigital";

/**
 * Los colores de una TV del menú: los tres del tema (o los elegidos en el
 * personalizado) y los que salen de ellos (tarjeta, borde y el texto que va
 * encima del acento, negro o blanco según cuánto brille).
 */

const TEMAS: Record<Exclude<TemaMenu, "personalizado">, { fondo: string; acento: string; texto: string }> = {
  rojo: { fondo: "#B3120F", acento: "#FFC800", texto: "#FFFFFF" },
  amarillo: { fondo: "#FFC800", acento: "#C8102E", texto: "#2A1A0A" },
  brasa: { fondo: "#1A1210", acento: "#FF9F1C", texto: "#FFF4E6" },
  crema: { fondo: "#FFF4E0", acento: "#C62828", texto: "#2B1B0E" },
  verde: { fondo: "#0B4D2C", acento: "#FFC800", texto: "#FFFFFF" },
};

/**
 * Las decoraciones de Navidad que traen sus colores; "nieve" usa los del tema.
 * El tema de la TV no se toca: vuelve cuando se saca la decoración.
 */
const NAVIDAD: Record<NavidadMenu, { fondo: string; acento: string; texto: string } | null> = {
  nieve: null,
  clasica: { fondo: "#A31318", acento: "#FFD45E", texto: "#FFFFFF" },
  noche: { fondo: "#0B1B3A", acento: "#FFD166", texto: "#FFFFFF" },
};

/** "#FFC800" + 0.2 → "rgba(255,200,0,0.2)". Lo que no es un hex de 6 queda gris. */
export function conAlfa(hex: string, alfa: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(128,128,128,${alfa})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alfa})`;
}

/** Un hex aclarado u oscurecido, sólido: la tarjeta que no deja ver la nieve de atrás. */
function tarjetaSolida(fondo: string, claro: boolean): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(fondo);
  if (!m) return fondo;
  const n = parseInt(m[1], 16);
  const canal = (v: number) => Math.round(claro ? v * 0.95 : v + (255 - v) * 0.08);
  return `rgb(${canal((n >> 16) & 255)},${canal((n >> 8) & 255)},${canal(n & 255)})`;
}

export function coloresMenu(p: Pick<PantallaMenu, "tema" | "colores" | "navidad">) {
  const c = (p.navidad && NAVIDAD[p.navidad]) || (p.tema === "personalizado" ? p.colores : TEMAS[p.tema]);
  const claro = esClaro(c.fondo);
  return {
    ...c,
    tarjeta: p.navidad ? tarjetaSolida(c.fondo, claro) : claro ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.06)",
    borde: claro ? "rgba(0,0,0,0.10)" : "rgba(255,255,255,0.09)",
    sobreAcento: esClaro(c.acento) ? "#1A1A1A" : "#FFFFFF",
  };
}
