import { mesDeDia, primerDiaDelMes } from "../cierreMes";
import { fmtNum, fmtPlata } from "../format";
import { leerMonto } from "../montoTecleado";
import type {
  CifrasDia,
  DetalleDelDia,
  ListaMetas,
  MetaAhorro,
  MetaInput,
  MovimientoDelDia,
  RenglonDeCategoria,
} from "./tipos";

/**
 * Las cuentas y las frases de «Día a día» y las metas de ahorro
 * (CONTRATO-dia-a-dia-tablero-movil-2dic §5.2). Los números los manda el
 * backend ya calculados (lo que entró, salió y quedó; lo que falta y lo que hay
 * que guardar por día): acá sólo se dicen con palabras, se arman los días que
 * se piden y se revisa lo escrito antes de mandarlo. Sin React ni red.
 */

// ── Los días ────────────────────────────────────────────────────────────────

const SEMANA = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] as const;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"] as const;

/** Un día `AAAA-MM-DD` como fecha UTC: las cuentas de días no pasan por la zona del equipo. */
function aUtc(dia: string): Date {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

/** ¿Es un día `AAAA-MM-DD` que existe? (el 31 de febrero, no). */
export function esDia(texto: string | null | undefined): texto is string {
  if (!texto || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [a, m, d] = texto.split("-").map(Number);
  const f = aUtc(texto);
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/** Un día más (o menos) `n` días. */
export function sumarDias(dia: string, n: number): string {
  const f = aUtc(dia);
  f.setUTCDate(f.getUTCDate() + n);
  return f.toISOString().slice(0, 10);
}

/** Cuántos días van de `desde` a `hasta` (negativo si `hasta` es antes). */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aUtc(hasta).getTime() - aUtc(desde).getTime()) / 86_400_000);
}

/**
 * «31 mar», «2 dic». Lejos de hoy (300 días o más, para adelante o para atrás)
 * lleva el año, «31 mar 2028»: cerca, «31 mar» es el próximo (o el último).
 */
export function fechaCorta(dia: string, hoy: string): string {
  const f = aUtc(dia);
  const corta = `${f.getUTCDate()} ${MESES[f.getUTCMonth()]}`;
  return Math.abs(diasEntre(hoy, dia)) >= 300 ? `${corta} ${f.getUTCFullYear()}` : corta;
}

/** «mié 2 dic». */
export function diaConSemana(dia: string, hoy: string): string {
  return `${SEMANA[aUtc(dia).getUTCDay()]} ${fechaCorta(dia, hoy)}`;
}

/** «mié» y «2», para debajo de una columna del gráfico. */
export function partesDelDia(dia: string): { semana: string; numero: string } {
  const f = aUtc(dia);
  return { semana: SEMANA[f.getUTCDay()], numero: String(f.getUTCDate()) };
}

/**
 * «mié 2 dic» en dos partes: «mié 2» y « dic» (« dic 2025» lejos de hoy). En el
 * teléfono la tabla de «Por día» muestra sólo la primera: el mes se lee en el
 * gráfico de arriba y así la tabla entra entera a 360 px.
 */
export function diaConSemanaEnPartes(dia: string, hoy: string): { corta: string; resto: string } {
  const { semana, numero } = partesDelDia(dia);
  const corta = `${semana} ${numero}`;
  return { corta, resto: diaConSemana(dia, hoy).slice(corta.length) };
}

/**
 * Hoy, para el NEGOCIO: el más nuevo de los que dijo el backend (`hoy` de
 * `GET /dia-a-dia` y de las metas). El reloj del equipo no sirve: en otra zona
 * (o una PC en UTC, de 20:00 a 24:00 de La Paz) es otro día. Null mientras no
 * llegó ninguna respuesta.
 */
export function hoyDelNegocio(...dichos: readonly (string | null | undefined)[]): string | null {
  let hoy: string | null = null;
  for (const d of dichos) if (esDia(d) && (hoy == null || d > hoy)) hoy = d;
  return hoy;
}

/**
 * El día que llega en la dirección (`/dia-a-dia?dia=2026-11-28`, desde el
 * tablero): uno que existe y es anterior a hoy. Hoy, uno futuro o uno mal
 * escrito → null, que es «hoy». Mientras no se sabe hoy (`null`, antes de la
 * primera respuesta) vale cualquier día que exista.
 */
export function diaDeLaDireccion(texto: string | null | undefined, hoy: string | null): string | null {
  return esDia(texto) && (hoy == null || texto < hoy) ? texto : null;
}

/** Los chips de «Por día». De fábrica, «7 días». */
export type PeriodoDiaADia = "SEMANA" | "TREINTA" | "MES";

export const PERIODOS_DIA_A_DIA: readonly (readonly [PeriodoDiaADia, string])[] = [
  ["SEMANA", "7 días"],
  ["TREINTA", "30 días"],
  ["MES", "Este mes"],
];

/**
 * Los días que pide cada chip, los dos incluidos: hoy y los 6 anteriores; hoy y
 * los 29 anteriores; desde que empezó el mes hasta hoy. `hoy` es el del negocio
 * (`hoyDelNegocio`) y `cierre`, el día en que cierra su mes (`lib/cierreMes`).
 */
export function rangoDelPeriodo(periodo: PeriodoDiaADia, hoy: string, cierre = 0): { desde: string; hasta: string } {
  if (periodo === "SEMANA") return { desde: sumarDias(hoy, -6), hasta: hoy };
  if (periodo === "TREINTA") return { desde: sumarDias(hoy, -29), hasta: hoy };
  return { desde: primerDiaDelMes(mesDeDia(hoy, cierre), cierre), hasta: hoy };
}

// ── La plata y las cifras del día ───────────────────────────────────────────

/** Plata que puede ser negativa, sin «,00» de más: «Bs 720», «−Bs 120», «Bs 60,10». */
export function plataConSigno(n: number): string {
  // `|| 0`: el redondeo de un negativo chico deja −0, que se escribiría «Bs -0».
  const centavos = Math.round(n * 100) || 0;
  return centavos < 0 ? `−${fmtPlata(-centavos / 100)}` : fmtPlata(centavos / 100);
}

const contar = (n: number, uno: string, varios: string) => `${fmtNum(n)} ${n === 1 ? uno : varios}`;

/** Debajo de «Entró»: «46 ventas», «1 venta», «Sin ventas». */
export function textoVentas(n: number): string {
  return n > 0 ? contar(n, "venta", "ventas") : "Sin ventas";
}

/** Debajo de «Salió»: «3 compras y 2 gastos», «1 compra», «2 gastos», «Sin compras ni gastos». */
export function textoComprasYGastos(compras: number, gastos: number): string {
  if (compras > 0 && gastos > 0) return `${contar(compras, "compra", "compras")} y ${contar(gastos, "gasto", "gastos")}`;
  if (compras > 0) return contar(compras, "compra", "compras");
  if (gastos > 0) return contar(gastos, "gasto", "gastos");
  return "Sin compras ni gastos";
}

/**
 * Debajo de «Salió» cuando no se sabe cuántas compras y gastos fueron (el
 * tablero sólo trae la plata): «Bs 800 en compras y Bs 320 en gastos».
 */
export function textoSalioEnPlata(d: Pick<CifrasDia, "compras" | "gastos">): string {
  if (d.compras > 0 && d.gastos > 0) return `${fmtPlata(d.compras)} en compras y ${fmtPlata(d.gastos)} en gastos`;
  if (d.compras > 0) return "En compras";
  if (d.gastos > 0) return "En gastos";
  return "Sin compras ni gastos";
}

/**
 * Debajo de «Te queda»: «39 % de lo que entró» si entró algo; si salió más de
 * lo que entró, eso; sin ventas ni pérdida, nada (null).
 */
export function textoDeLoQueEntro(queda: number, ventas: number): string | null {
  if (Math.round(queda * 100) < 0) return "Salió más de lo que entró";
  if (!(ventas > 0)) return null;
  return `${Math.round((queda / ventas) * 100)} % de lo que entró`;
}

/**
 * Debajo del gráfico: «En promedio te quedan Bs 310 por día» (o «salió Bs 589
 * por día más de lo que entró»). En bolivianos enteros, como el resto de la
 * pantalla: hacia abajo en valor absoluto (310,50 → 310; −589,57 → 589). Si lo
 * que salió de más no llega a un boliviano, quedan Bs 0.
 */
export function textoPromedio(queda: number): string {
  const entero = Math.floor(Math.abs(queda) + 1e-9);
  if (queda < 0 && entero > 0) return `En promedio salió ${fmtPlata(entero)} por día más de lo que entró`;
  return `En promedio te quedan ${fmtPlata(queda > 0 ? entero : 0)} por día`;
}

// ── En qué se fue la plata ──────────────────────────────────────────────────

/** El renglón de las compras: el backend las junta en uno solo, con este código y este nombre. */
export const CODIGO_COMPRAS = "COMPRAS";
export const NOMBRE_COMPRAS = "Compras de mercadería";

export function esRenglonDeCompras(r: Pick<RenglonDeCategoria, "codigo" | "nombre">): boolean {
  return r.codigo === CODIGO_COMPRAS && r.nombre === NOMBRE_COMPRAS;
}

/**
 * Cuál es el renglón de las compras (−1 si ese día no hubo). Una categoría de
 * gasto que el dueño llamó «Compras» también tiene el código `COMPRAS`: por eso
 * se mira el nombre, y la lista se arma con código + posición.
 */
export function indiceDeCompras(renglones: readonly RenglonDeCategoria[]): number {
  return renglones.findIndex(esRenglonDeCompras);
}

/** «3 compras» en el renglón de las compras; «1 gasto», «2 gastos» en los demás. */
export function textoCantidadRenglon(cantidad: number, esCompras: boolean): string {
  return esCompras ? contar(cantidad, "compra", "compras") : contar(cantidad, "gasto", "gastos");
}

/**
 * Cuántas compras y cuántos gastos tuvo el día. Los renglones traen las
 * cantidades enteras (los movimientos vienen hasta 200): el de las compras dice
 * cuántas fueron y el resto son gastos.
 */
export function comprasYGastosDelDia(d: Pick<DetalleDelDia, "porCategoria" | "movimientos">): { compras: number; gastos: number } {
  const total = d.porCategoria.reduce((s, r) => s + r.cantidad, 0);
  const deCompras = d.porCategoria.filter(esRenglonDeCompras);
  const compras = deCompras.length === 1 ? deCompras[0].cantidad : d.movimientos.filter((m) => m.tipo === "COMPRA").length;
  return { compras, gastos: Math.max(0, total - compras) };
}

/** Lo que se abre al tocar un renglón: las compras en el suyo; en los demás, los gastos de su categoría. */
export function movimientosDelRenglon(
  renglones: readonly RenglonDeCategoria[],
  indice: number,
  movimientos: readonly MovimientoDelDia[],
): MovimientoDelDia[] {
  const r = renglones[indice];
  if (!r) return [];
  if (indice === indiceDeCompras(renglones)) return movimientos.filter((m) => m.tipo === "COMPRA");
  return movimientos.filter((m) => m.tipo === "GASTO" && m.categoria === r.codigo && m.categoriaNombre === r.nombre);
}

// ── Las metas ───────────────────────────────────────────────────────────────

/**
 * Lo que vino quedando por día, dicho en bolivianos enteros y hacia abajo EN
 * VALOR ABSOLUTO, como el resto de la pantalla y la app (Bs 310,50 → «Bs 310»;
 * −20,50 → «salió Bs 20»). Como lo que hay que guardar es entero, «te faltan»
 * sale de los dos números que se leen: 113 − 95 = 18, y con lo que salió de
 * más, 65 + 20 = 85.
 */
export function ritmoEntero(queda: number): number {
  const entero = Math.floor(Math.abs(queda) + 1e-9);
  // `|| 0`: un −0 se escribiría «Bs -0».
  return (queda < 0 ? -entero : entero) || 0;
}

/** «En los últimos 30 días te quedaron Bs 310 por día en promedio» (o lo que salió de más). */
function fraseDelRitmo(dias: number, queda: number): string {
  if (queda < 0) {
    return dias === 1
      ? `Ayer salió ${fmtPlata(-queda)} más de lo que entró`
      : `En los últimos ${dias} días salió ${fmtPlata(-queda)} por día más de lo que entró, en promedio`;
  }
  return dias === 1
    ? `Ayer te quedaron ${fmtPlata(queda)}`
    : `En los últimos ${dias} días te quedaron ${fmtPlata(queda)} por día en promedio`;
}

/**
 * El resumen de arriba de las metas, según el caso:
 *  - con metas con fecha: lo que hay que guardar por día y si te alcanza con lo
 *    que te vino quedando (o cuánto te falta por día);
 *  - sin metas con fecha (o todas cumplidas o vencidas): sólo lo que te vino
 *    quedando, sin hablar de «tenés que guardar»;
 *  - con pocos días, la aclaración de que el promedio va a ir afinando;
 *  - sin días cerrados, que todavía no se sabe.
 */
export function resumenDeMetas(l: Pick<ListaMetas, "ritmo" | "necesitaPorDia">): string {
  const necesita = l.necesitaPorDia > 0 ? l.necesitaPorDia : 0;
  const partes: string[] = [];
  if (necesita > 0) partes.push(`Para tus metas tenés que guardar ${fmtPlata(necesita)} por día.`);
  if (!l.ritmo) {
    partes.push("Todavía no hay días cerrados para saber cuánto te queda por día.");
    return partes.join(" ");
  }
  const queda = ritmoEntero(l.ritmo.queda);
  let frase = fraseDelRitmo(l.ritmo.dias, queda);
  if (necesita > 0) {
    frase += l.ritmo.queda >= necesita ? ": te alcanza" : `: te faltan ${fmtPlata(necesita - queda)} por día`;
  }
  if (!l.ritmo.confiable) frase += " (con pocos días todavía; el promedio va a ir afinando)";
  partes.push(`${frase}.`);
  return partes.join(" ");
}

/** En qué anda una meta. */
export type EstadoMeta = "CUMPLIDA" | "VENCIDA" | "CON_FECHA" | "SIN_FECHA";

export function estadoDeMeta(m: Pick<MetaAhorro, "cumplida" | "vencida" | "fechaLimite">): EstadoMeta {
  if (m.cumplida) return "CUMPLIDA";
  if (m.vencida) return "VENCIDA";
  return m.fechaLimite ? "CON_FECHA" : "SIN_FECHA";
}

/** «Bs 2.300 de Bs 8.000». */
export function textoGuardado(m: Pick<MetaAhorro, "guardado" | "monto">): string {
  return `${fmtPlata(m.guardado)} de ${fmtPlata(m.monto)}`;
}

/** «Te faltan Bs 5.700». */
export function textoFalta(m: Pick<MetaAhorro, "falta">): string {
  return `Te faltan ${fmtPlata(m.falta)}`;
}

/** «quedan 120 días», «queda 1 día». */
export function textoQuedanDias(n: number): string {
  return n === 1 ? "queda 1 día" : `quedan ${fmtNum(n)} días`;
}

/**
 * La línea de la tarjeta que dice en qué anda la meta:
 *  - con fecha: «Para llegar el 31 mar: Bs 48 por día (quedan 120 días)»;
 *  - sin fecha: «Sin fecha. Guardando todo lo que te queda llegarías el 21 dic.»
 *    (sólo si se sabe cuándo; si no, «Sin fecha.»);
 *  - vencida: «Se pasó la fecha (31 mar). Te faltan Bs 5.700.»;
 *  - cumplida: «Meta cumplida».
 */
export function textoEstadoMeta(m: MetaAhorro, hoy: string): string {
  const estado = estadoDeMeta(m);
  if (estado === "CUMPLIDA") return "Meta cumplida";
  if (estado === "VENCIDA") return `Se pasó la fecha (${fechaCorta(m.fechaLimite ?? hoy, hoy)}). ${textoFalta(m)}.`;
  if (estado === "CON_FECHA") {
    const llegar = `Para llegar el ${fechaCorta(m.fechaLimite ?? hoy, hoy)}`;
    if (m.porDia == null) return llegar;
    return `${llegar}: ${fmtPlata(m.porDia)} por día (${textoQuedanDias(m.diasQueFaltan ?? 0)})`;
  }
  return m.llegaEl ? `Sin fecha. Guardando todo lo que te queda llegarías el ${fechaCorta(m.llegaEl, hoy)}.` : "Sin fecha.";
}

/** La pregunta antes de eliminar una meta. */
export function preguntaEliminarMeta(nombre: string): string {
  return `¿Eliminar la meta "${nombre}"? Se borra también lo que anotaste como guardado.`;
}

// ── Lo que se escribe en los formularios ────────────────────────────────────

/** Lo más que se puede querer juntar en una meta (y anotar de una vez): lo mismo que el backend. */
export const MAX_MONTO_META = 100_000_000;
export const MAX_NOMBRE_META = 60;
export const MAX_NOTA_META = 200;

const aCentavos = (n: number) => Math.round(n * 100) / 100;

/** Lo que tiene escrito el formulario de una meta (todo texto, como en los campos). */
export interface BorradorMeta {
  nombre: string;
  monto: string;
  /** `AAAA-MM-DD` o vacío. */
  fecha: string;
  nota: string;
}

export const BORRADOR_VACIO: BorradorMeta = { nombre: "", monto: "", fecha: "", nota: "" };

/**
 * Lo escrito en «Nueva meta» / «Editar», listo para mandar, o lo que falta. Las
 * reglas son las del backend (1 a 60 letras; más que 0 y hasta 100.000.000, a
 * centavos; la fecha de hoy en adelante; la nota hasta 200).
 *
 * `fechaQueYaTenia`: al editar una meta vencida su fecha ya pasó; si no se la
 * toca no viaja (ver `cambiosDeMeta`), así que no se la reclama.
 */
export function validarMeta(
  b: BorradorMeta,
  hoy: string,
  fechaQueYaTenia: string | null = null,
): { input: MetaInput } | { error: string } {
  const nombre = b.nombre.trim();
  if (!nombre) return { error: "Poné para qué es la meta." };
  if (nombre.length > MAX_NOMBRE_META) return { error: "Para qué es va en hasta 60 letras." };
  const monto = leerMonto(b.monto);
  if (monto == null || !(monto > 0)) return { error: "Poné cuánto necesitás: tiene que ser más que 0." };
  if (monto > MAX_MONTO_META) return { error: "Una meta va hasta Bs 100.000.000." };
  const fecha = b.fecha.trim();
  if (fecha && !esDia(fecha)) return { error: "La fecha no se entiende: elegila de nuevo." };
  if (fecha && fecha < hoy && fecha !== fechaQueYaTenia) return { error: "La fecha tiene que ser de hoy en adelante." };
  const nota = b.nota.trim();
  if (nota.length > MAX_NOTA_META) return { error: "La nota va en hasta 200 letras." };
  return { input: { nombre, monto: aCentavos(monto), fechaLimite: fecha || null, nota: nota || null } };
}

/**
 * Lo que cambió al editar una meta: sólo eso viaja. Una meta vencida conserva
 * su fecha pasada, y mandarla otra vez sin tocarla daría «La fecha tiene que ser
 * de hoy en adelante».
 */
export function cambiosDeMeta(original: Pick<MetaAhorro, "nombre" | "monto" | "fechaLimite" | "nota">, nueva: MetaInput): Partial<MetaInput> {
  const cambios: Partial<MetaInput> = {};
  if (nueva.nombre !== original.nombre) cambios.nombre = nueva.nombre;
  if (Math.round(nueva.monto * 100) !== Math.round(original.monto * 100)) cambios.monto = nueva.monto;
  if ((nueva.fechaLimite ?? null) !== (original.fechaLimite ?? null)) cambios.fechaLimite = nueva.fechaLimite;
  if ((nueva.nota ?? null) !== (original.nota?.trim() || null)) cambios.nota = nueva.nota;
  return cambios;
}

/** Lo que tiene escrito «Guardé plata». */
export interface BorradorAporte {
  monto: string;
  /** `AAAA-MM-DD`; vacío = hoy. */
  fecha: string;
  nota: string;
}

/** Lo escrito en «Guardé plata», listo para mandar (sin la clave del envío), o lo que falta. */
export function validarAporte(
  b: BorradorAporte,
  hoy: string,
): { input: { monto: number; fecha?: string; nota: string | null } } | { error: string } {
  const monto = leerMonto(b.monto);
  if (monto == null || !(monto > 0)) return { error: "Poné cuánto guardaste: tiene que ser más que 0." };
  if (monto > MAX_MONTO_META) return { error: "Se anota hasta Bs 100.000.000 de una vez." };
  const fecha = b.fecha.trim();
  if (fecha && !esDia(fecha)) return { error: "El día no se entiende: elegilo de nuevo." };
  if (fecha && fecha > hoy) return { error: "El día no puede ser futuro." };
  const nota = b.nota.trim();
  if (nota.length > MAX_NOTA_META) return { error: "La nota va en hasta 200 letras." };
  return { input: { monto: aCentavos(monto), ...(fecha ? { fecha } : {}), nota: nota || null } };
}
