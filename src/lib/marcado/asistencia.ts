import { hora, type PersonaDelDia, type PuntoDelTramo, type TramoDelDia, type TramoHorario } from "./apiMarcado";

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

// ── Horario, atraso y asistencia por persona (17-dic-2026) ──────────────────

/** La asistencia de una persona, día por día (pestaña «Por persona»). */
export const RUTA_ASISTENCIA_PERSONA = "/asistencia/por-persona";

/** El enlace a la asistencia de una persona, con ella ya elegida. */
export const rutaAsistenciaDe = (personalId: number) => `${RUTA_ASISTENCIA_PERSONA}?persona=${personalId}`;

/** Los días como los cuenta el backend: 1 lunes … 7 domingo. */
export const DIAS = [1, 2, 3, 4, 5, 6, 7] as const;
export const NOMBRE_DIA: Record<number, string> = {
  1: "Lunes",
  2: "Martes",
  3: "Miércoles",
  4: "Jueves",
  5: "Viernes",
  6: "Sábado",
  7: "Domingo",
};
const DIA_CORTO: Record<number, string> = { 1: "lun", 2: "mar", 3: "mié", 4: "jue", 5: "vie", 6: "sáb", 7: "dom" };

/** «lun 14/12»: sin pasar por `Date`, que corre la fecha con el huso horario. */
export function fechaCorta(fecha: string, dia: number): string {
  const [, m, d] = fecha.split("-");
  return `${DIA_CORTO[dia] ?? ""} ${d}/${m}`.trim();
}

/** «09:00–13:00 · 15:00–19:00»; vacío sin horario. */
export function textoHorario(h: readonly TramoDelDia[] | undefined): string {
  return (h ?? []).map((t) => `${t.desde}–${t.hasta}`).join(" · ");
}

/** «09:20–12:30 · 15:02–…»: lo marcado; un tramo abierto termina en «…». */
export function textoTramos(ts: readonly { entrada: string | null; salida: string | null }[]): string {
  return ts.map((t) => `${t.entrada ?? "—"}–${t.salida ?? "…"}`).join(" · ");
}

/** «20 min», «1 h 05 min». */
export function minutos(n: number): string {
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, "0")} min` : `${h} h`;
}

/** Una fecha ISO corrida unos días, en UTC (las fechas del negocio no tienen hora). */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** El backend acepta hasta 62 días: se avisa antes de pedir. */
export const MAX_DIAS_ASISTENCIA = 62;

export function errorDeRango(desde: string, hasta: string): string | null {
  if (!desde || !hasta) return "Elegí las dos fechas.";
  if (desde > hasta) return "La fecha inicial va antes de la final.";
  if (sumarDias(desde, MAX_DIAS_ASISTENCIA) < hasta) return `Elegí hasta ${MAX_DIAS_ASISTENCIA} días.`;
  return null;
}

/**
 * Lo que la Supervisión muestra de cada persona: a qué hora entró, si ya se
 * fue y a qué hora, el atraso y la falta.
 */
export function resumenDePersona(p: PersonaDelDia): {
  entrada: string | null;
  salida: string | null;
  trabajando: boolean;
  atrasoMin: number;
  falta: boolean;
} {
  const primera = p.tramos.find((t) => t.entrada)?.entrada ?? null;
  const ultimo = p.tramos[p.tramos.length - 1];
  return {
    entrada: primera ? hora(primera.momento) : null,
    salida: p.estado === "SALIO" && ultimo?.salida ? hora(ultimo.salida.momento) : null,
    trabajando: p.estado === "TRABAJANDO",
    atrasoMin: p.atrasoMin ?? 0,
    falta: p.falta,
  };
}

/**
 * El estado de una persona en «Asistencia de hoy». Con horario, la falta y la
 * espera se dicen con SU hora de entrada; sin horario, con la hora a la que
 * suele llegar (lo de antes).
 */
export function estadoDelDia(p: PersonaDelDia): { texto: string; tono: "verde" | "gris" | "amarillo" | "marca" } {
  const ultimo = p.tramos[p.tramos.length - 1];
  const entra = p.horario?.[0]?.desde ?? null;
  if (p.estado === "TRABAJANDO") return { texto: `Trabajando · ${minutos(p.minutos)}`, tono: "verde" };
  if (p.estado === "SALIO" && ultimo?.salida) return { texto: `Salió ${hora(ultimo.salida.momento)} · ${minutos(p.minutos)}`, tono: "marca" };
  if (p.falta) {
    if (entra) return { texto: `Falta · entraba ${entra}`, tono: "amarillo" };
    return { texto: p.sueleLlegar ? `Falta · suele llegar ${p.sueleLlegar}` : "Falta", tono: "amarillo" };
  }
  if (entra) return { texto: `Entra ${entra}`, tono: "gris" };
  if (p.sueleLlegar) return { texto: `Suele llegar ${p.sueleLlegar}`, tono: "gris" };
  return { texto: "Todavía no marcó", tono: "gris" };
}

// ── El editor del horario ───────────────────────────────────────────────────

export type HorarioPorDia = Record<number, TramoDelDia[]>;

export const MAX_TRAMOS_POR_DIA = 3;

export function porDia(tramos: readonly TramoHorario[]): HorarioPorDia {
  const r: HorarioPorDia = {};
  for (const d of DIAS) r[d] = [];
  for (const t of tramos) r[t.dia]?.push({ desde: t.desde, hasta: t.hasta });
  for (const d of DIAS) r[d].sort((a, b) => a.desde.localeCompare(b.desde));
  return r;
}

export function aplanar(h: HorarioPorDia): TramoHorario[] {
  return DIAS.flatMap((dia) => (h[dia] ?? []).map((t) => ({ dia, desde: t.desde, hasta: t.hasta })));
}

/** El lunes, de martes a viernes: lo que casi todos cargan igual. */
export function copiarADiasHabiles(h: HorarioPorDia, desde = 1): HorarioPorDia {
  const r: HorarioPorDia = { ...h };
  for (const d of [1, 2, 3, 4, 5]) {
    if (d !== desde) r[d] = (h[desde] ?? []).map((t) => ({ ...t }));
  }
  return r;
}

const aMin = (hhmm: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/**
 * Lo mismo que revisa el backend (`erroresDeHorario`), dicho por día antes de
 * guardar. El backend vuelve a revisar: esto es para no mandar algo que va a
 * rebotar sin decir dónde.
 */
export function erroresDelHorario(h: HorarioPorDia): string[] {
  const errores: string[] = [];
  for (const d of DIAS) {
    const ts = (h[d] ?? []).map((t) => ({ desde: aMin(t.desde), hasta: t.hasta === "24:00" ? 1440 : aMin(t.hasta) }));
    if (ts.length > MAX_TRAMOS_POR_DIA) errores.push(`${NOMBRE_DIA[d]}: hasta ${MAX_TRAMOS_POR_DIA} tramos.`);
    if (ts.some((t) => t.desde == null || t.hasta == null)) {
      errores.push(`${NOMBRE_DIA[d]}: completá las dos horas de cada tramo.`);
      continue;
    }
    if (ts.some((t) => t.desde! >= t.hasta!)) {
      errores.push(`${NOMBRE_DIA[d]}: cada tramo termina después de empezar, dentro del mismo día.`);
      continue;
    }
    const orden = [...ts].sort((a, b) => a.desde! - b.desde!);
    if (orden.some((t, i) => i > 0 && t.desde! < orden[i - 1].hasta!)) errores.push(`${NOMBRE_DIA[d]}: dos tramos se pisan.`);
  }
  return errores;
}
