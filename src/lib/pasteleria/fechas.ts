/**
 * Las fechas de los pedidos. Son **días de Bolivia** que manda el servidor
 * (`hoy`, `primeraFecha`, `fechaEntrega`): las cuentas se hacen en UTC sobre
 * "AAAA-MM-DD", sin que la zona horaria del equipo corra un día. Calcado de
 * `FechasPedido.kt`.
 */

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

export const DIAS_EN_LA_TIRA = 6;

const UN_DIA = 86_400_000;

function leer(iso: string | null | undefined): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const aIso = (d: Date) => d.toISOString().slice(0, 10);
const mas = (d: Date, dias: number) => new Date(d.getTime() + dias * UN_DIA);
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** «miércoles 2 de diciembre». */
export function fechaLarga(iso: string): string {
  const d = leer(iso);
  return d ? `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}` : iso;
}

/** «miércoles 2». */
export function diaYNumero(iso: string): string {
  const d = leer(iso);
  return d ? `${DIAS[d.getUTCDay()]} ${d.getUTCDate()}` : iso;
}

/** «Diciembre 2026», el rótulo de la tira. */
export function mesYAnio(iso: string): string {
  const d = leer(iso);
  return d ? `${mayuscula(MESES[d.getUTCMonth()])} ${d.getUTCFullYear()}` : "";
}

export interface DiaDeLaTira {
  iso: string;
  /** «Mié». */
  nombre: string;
  numero: number;
  /** Se puede tocar: desde la primera fecha posible (o el ya elegido con «Otra fecha»). */
  elegible: boolean;
  elegido: boolean;
}

/**
 * Los seis días a la vista: desde hoy, o corridos para que se vean la primera
 * fecha posible y la elegida.
 */
export function tiraDeDias(hoy: string, primera: string, elegida: string | null): DiaDeLaTira[] {
  const dHoy = leer(hoy);
  if (!dHoy) return [];
  const dPrimera = leer(primera) ?? dHoy;
  const dElegida = leer(elegida);
  const ultima = DIAS_EN_LA_TIRA - 1;
  // Con muchos días de anticipación, una tira desde hoy no mostraría ninguno elegible.
  let desde = (dPrimera.getTime() - dHoy.getTime()) / UN_DIA > ultima - 2 ? mas(dPrimera, -2) : dHoy;
  if (dElegida && (dElegida < desde || dElegida > mas(desde, ultima))) desde = mas(dElegida, -2);
  if (desde < dHoy) desde = dHoy;
  return Array.from({ length: DIAS_EN_LA_TIRA }, (_, i) => {
    const d = mas(desde, i);
    const elegido = !!dElegida && d.getTime() === dElegida.getTime();
    return {
      iso: aIso(d),
      nombre: DIAS_CORTOS[d.getUTCDay()],
      numero: d.getUTCDate(),
      elegible: elegido || d >= dPrimera,
      elegido,
    };
  });
}

/** El título de un grupo de la agenda: «Hoy · lunes 30», «Mañana · martes 1», «Miércoles 2». */
export function grupoDeAgenda(iso: string, hoy: string): string {
  const d = leer(iso);
  if (!d) return iso;
  const dHoy = leer(hoy);
  const dia = `${DIAS[d.getUTCDay()]} ${d.getUTCDate()}`;
  // El mes sólo cuando no es el de hoy: «Miércoles 2 de enero».
  const conMes =
    dHoy && d.getUTCMonth() === dHoy.getUTCMonth() && d.getUTCFullYear() === dHoy.getUTCFullYear()
      ? dia
      : `${dia} de ${MESES[d.getUTCMonth()]}`;
  if (!dHoy) return mayuscula(conMes);
  if (d.getTime() === dHoy.getTime()) return `Hoy · ${conMes}`;
  if (d.getTime() === mas(dHoy, 1).getTime()) return `Mañana · ${conMes}`;
  return mayuscula(conMes);
}

export function atrasado(iso: string, hoy: string): boolean {
  const d = leer(iso);
  const dHoy = leer(hoy);
  return !!d && !!dHoy && d < dHoy;
}

/** «Hoy, 16:00», «Mañana, 10:00» o «Mié 2 de diciembre, 16:00». */
export function cuando(iso: string, hora: string, hoy?: string | null): string {
  const d = leer(iso);
  if (!d) return `${iso}, ${hora}`;
  const dHoy = leer(hoy);
  const dia =
    dHoy && d.getTime() === dHoy.getTime()
      ? "Hoy"
      : dHoy && d.getTime() === mas(dHoy, 1).getTime()
        ? "Mañana"
        : `${DIAS_CORTOS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
  return `${dia}, ${hora}`;
}

/** Corto, para la tabla de la compu: «Mié 2 · 16:00» (con el mes si no es el de hoy). */
export function entregaCorta(iso: string, hora: string, hoy?: string | null): string {
  const d = leer(iso);
  if (!d) return `${iso} · ${hora}`;
  const dHoy = leer(hoy);
  const mes =
    dHoy && d.getUTCMonth() === dHoy.getUTCMonth() && d.getUTCFullYear() === dHoy.getUTCFullYear()
      ? ""
      : ` ${MESES[d.getUTCMonth()].slice(0, 3)}`;
  return `${DIAS_CORTOS[d.getUTCDay()]} ${d.getUTCDate()}${mes} · ${hora}`;
}

/** «vie 27», el día (de Bolivia) en que se cobró un anticipo; vacío si no se entiende. */
export function diaDelPago(instante: string): string {
  const t = new Date(instante);
  if (Number.isNaN(t.getTime())) return "";
  // Bolivia va a UTC−4 todo el año.
  const d = new Date(t.getTime() - 4 * 3_600_000);
  return `${DIAS_CORTOS[d.getUTCDay()].toLowerCase()} ${d.getUTCDate()}`;
}
