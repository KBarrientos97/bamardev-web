import { vaEnGrilla } from "./estadosCita";
import { diaSemana, fechaNegocio, sumarDias } from "./horaAgenda";
import type { Cita } from "./tiposAgenda";

/**
 * «Reservas» (26-dic, pedido de Espuma Pet): todas las citas juntas, por día,
 * en vez de ir de a un día en la agenda. Acá va lo que no es pantalla: agrupar,
 * contar, buscar y armar las semanas del mes.
 */

/** Qué se mira de la lista. */
export type FiltroReservas = "todas" | "aprobar" | "pago" | "canceladas";

/**
 * ¿Sigue en pie? Las canceladas, rechazadas y vencidas viajan en la misma
 * respuesta pero no suman a «3 reservas»: el horario quedó libre.
 */
export const vigente = (c: Cita) => vaEnGrilla(c.estado);

export function pasaFiltro(c: Cita, filtro: FiltroReservas): boolean {
  if (filtro === "canceladas") return !vigente(c);
  if (filtro === "aprobar") return c.estado === "SOLICITADA";
  if (filtro === "pago") return c.estado === "PENDIENTE_PAGO";
  return vigente(c);
}

/** Sin tildes ni mayúsculas: «Peréz» encuentra «perez». */
const llano = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * Por cliente, servicio, profesional, código o nota (ahí va el nombre de la
 * mascota). Lo que son números se busca en el teléfono, escrito como sea.
 */
export function coincide(c: Cita, buscado: string): boolean {
  const texto = llano(buscado).trim();
  if (!texto) return true;
  const donde = llano(
    [c.cliente.nombre, c.codigo, c.nota ?? "", ...c.lineas.flatMap((l) => [l.servicio, l.recurso])].join(" "),
  );
  if (texto.split(/\s+/).every((p) => donde.includes(p))) return true;
  const numeros = texto.replace(/\D/g, "");
  return (
    numeros.length >= 3 &&
    /^[\d\s+()-]+$/.test(texto) &&
    (c.cliente.telefono ?? "").replace(/\D/g, "").includes(numeros)
  );
}

export interface DiaConReservas {
  fecha: string;
  citas: Cita[];
}

/** Las citas por día del negocio, en orden. Un día sin ninguna no aparece. */
export function porDia(citas: Cita[]): DiaConReservas[] {
  const dias = new Map<string, Cita[]>();
  for (const c of [...citas].sort((a, b) => (a.inicio ?? "").localeCompare(b.inicio ?? ""))) {
    if (!c.inicio) continue;
    const f = fechaNegocio(c.inicio);
    const lista = dias.get(f);
    if (lista) lista.push(c);
    else dias.set(f, [c]);
  }
  return [...dias].map(([fecha, suyas]) => ({ fecha, citas: suyas }));
}

/** «3 reservas», «1 reserva». */
export const cuantas = (n: number) => `${n} ${n === 1 ? "reserva" : "reservas"}`;

/** «Hoy», «Mañana» o nada. */
export function cercania(fecha: string, hoy: string): string {
  if (fecha === hoy) return "Hoy";
  if (fecha === sumarDias(hoy, 1)) return "Mañana";
  return "";
}

/** El primer día del mes de esa fecha, corrido `meses`. */
export function mesDe(fecha: string, meses = 0): string {
  const [a, m] = fecha.split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1 + meses, 1));
  return t.toISOString().slice(0, 10);
}

/**
 * Los días que dibuja el calendario de un mes: semanas enteras, de lunes a
 * domingo, con los del mes de al lado para completar.
 */
export function diasDelCalendario(mes: string): string[] {
  const primero = sumarDias(mes, 1 - diaSemana(mes));
  const ultimo = sumarDias(mesDe(mes, 1), -1);
  const hasta = sumarDias(ultimo, 7 - diaSemana(ultimo));
  const dias: string[] = [];
  for (let f = primero; f <= hasta; f = sumarDias(f, 1)) dias.push(f);
  return dias;
}

/** Reemplaza la cita que cambió (después de moverla, cobrarla o cancelarla). */
export function conCitaCambiada<T extends { citas: Cita[] }>(d: T | null, c: Cita): T | null {
  return d && { ...d, citas: d.citas.map((x) => (x.id === c.id ? { ...x, ...c } : x)) };
}
