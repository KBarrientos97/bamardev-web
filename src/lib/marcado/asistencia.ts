import type { PersonaDelDia, PuntoDelTramo } from "./apiMarcado";

/** La franja que se dibuja por defecto: de 06:00 a 22:00. */
const DESDE_H = 6;
const HASTA_H = 22;

const horasDe = (iso: string) => {
  const d = new Date(iso);
  return d.getHours() + d.getMinutes() / 60;
};

/**
 * Las horas que abarca la línea de tiempo: 06 a 22, estirada si alguien marcó
 * antes o después (el turno de noche).
 */
export function escala(personas: readonly PersonaDelDia[], ahora?: string): { desde: number; hasta: number } {
  let desde = DESDE_H;
  let hasta = HASTA_H;
  const puntos = [
    ...personas.flatMap((p) => p.tramos.flatMap((t) => [t.entrada, t.salida])).filter((x): x is PuntoDelTramo => !!x),
  ];
  for (const p of puntos) {
    const h = horasDe(p.momento);
    desde = Math.min(desde, Math.floor(h));
    hasta = Math.max(hasta, Math.ceil(h));
  }
  if (ahora) hasta = Math.max(hasta, Math.ceil(horasDe(ahora)));
  return { desde, hasta: Math.min(24, Math.max(hasta, desde + 1)) };
}

/** Dónde cae un instante en la franja, en %. */
export function posicion(iso: string, e: { desde: number; hasta: number }): number {
  const pct = ((horasDe(iso) - e.desde) / (e.hasta - e.desde)) * 100;
  return Math.max(0, Math.min(100, pct));
}

export type ColorTramo = "qr" | "equipo" | "manual" | "revisar";

/**
 * El color de un tramo (§0.9): «con QR» en el color del negocio, «desde la PC»
 * en su tono oscuro (se distinguen por la claridad, no sólo por el color),
 * «manual» en gris y «para revisar» en ámbar.
 */
export function colorTramo(t: { entrada: PuntoDelTramo | null; salida: PuntoDelTramo | null }): ColorTramo {
  const puntos = [t.entrada, t.salida].filter((x): x is PuntoDelTramo => !!x);
  const sinRevisar = puntos.some((p) => p.banderas.some((b) => b !== "MANUAL") && !p.revisada);
  if (sinRevisar) return "revisar";
  if (puntos.some((p) => p.metodo === "MANUAL")) return "manual";
  if (puntos.some((p) => p.metodo === "EQUIPO")) return "equipo";
  return "qr";
}

export const CLASE_COLOR: Record<ColorTramo, string> = {
  qr: "bg-primary",
  equipo: "bg-primary-700",
  manual: "bg-slate-400",
  revisar: "bg-amber-400",
};

/**
 * Las barras de una persona: [izquierda %, ancho %]. Un tramo abierto llega
 * hasta ahora (si es hoy) y uno sin entrada es un punto en su salida.
 */
export function barras(
  p: PersonaDelDia,
  e: { desde: number; hasta: number },
  ahora: string | null,
): { izq: number; ancho: number; color: ColorTramo }[] {
  return p.tramos.map((t) => {
    const ini = t.entrada ? posicion(t.entrada.momento, e) : t.salida ? posicion(t.salida.momento, e) : 0;
    const finIso = t.salida?.momento ?? (t.entrada && ahora ? ahora : null);
    const fin = finIso ? posicion(finIso, e) : ini;
    return { izq: ini, ancho: Math.max(1.2, fin - ini), color: colorTramo(t) };
  });
}
