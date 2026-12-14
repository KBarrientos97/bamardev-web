import type { Promo } from "./tipos";

/**
 * Las promos que valen en `instante`: espejo de `promosVigentes` del backend
 * (promos-horario.ts). Sin días ni horario, siempre.
 *
 * Sólo sirve para mostrar el precio ANTES de abrir la mesa: la sesión congela
 * la tarifa al abrir (el servidor decide con SU reloj) y una mesa en juego usa
 * esa tarifa congelada, nunca esto. Por eso si una cambia, cambian las dos.
 *
 * El día y el horario se miden en la JORNADA: «martes 22:00 a 02:00» es la noche
 * del martes aunque el reloj ya diga miércoles (con `corteMin` > 0).
 */
export function promosVigentes(promos: Promo[], instante: Date, corteMin: number): Promo[] {
  const corte = Math.max(0, Math.trunc(corteMin) || 0);
  // Restar el corte al instante da la fecha de la jornada: a la 01:30 con corte 6:00 sigue siendo ayer.
  const jornada = new Date(instante.getTime() - corte * 60_000);
  const dia = ((jornada.getDay() + 6) % 7) + 1; // lunes = 1 … domingo = 7
  const ahora = enJornada(instante.getHours() * 60 + instante.getMinutes(), corte);
  return promos.filter((p) => {
    if (p.dias?.length && !p.dias.includes(dia)) return false;
    const desde = minutosDeHora(p.horaDesde);
    const hasta = minutosDeHora(p.horaHasta);
    // Con una sola de las dos horas no hay horario: se ignora en vez de adivinar.
    if (desde == null || hasta == null) return true;
    const d = enJornada(desde, corte);
    const h = enJornada(hasta, corte);
    return d < h ? ahora >= d && ahora < h : ahora >= d || ahora < h;
  });
}

/** Minutos desde el corte de la jornada: la hora del corte es el minuto 0. */
function enJornada(minutoLocal: number, corte: number): number {
  return (((minutoLocal - corte) % 1440) + 1440) % 1440;
}

function minutosDeHora(hora: string | undefined): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hora ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Los tipos con sólo las promos que valen ahora: lo que se usa para precios previos a abrir. */
export function conPromosVigentes<T extends { promos: Promo[] }>(tipo: T, instante: Date, corteMin: number): T {
  return { ...tipo, promos: promosVigentes(tipo.promos, instante, corteMin) };
}
