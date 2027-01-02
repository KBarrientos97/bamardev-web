import { mesAnterior, mesDeDia, primerDiaDelMes, tramoCorto, ultimoDiaDelMes } from "../../../lib/cierreMes";
import { aCentavos, esCero, esPositivo } from "../../../lib/dinero";
import type { RangoReporte } from "../../../types";
import type { Socio, SocioInput } from "./apiSocios";

/**
 * Lo puro del Reparto entre socios: los meses, la suma de porcentajes y cómo se
 * dice el saldo de cada uno. Sin React ni red.
 *
 * `cierre`: qué día cierra el mes del negocio (`lib/cierreMes`). Con 10,
 * «enero 2027» va del 11 de diciembre al 10 de enero; con 0, es el calendario.
 */

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** `2027-01` → «enero 2027». */
export function etiquetaMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return `${MESES[m - 1] ?? mes} ${a}`;
}

/** La opción del selector: con otro cierre, dice de qué día a qué día va. */
export function opcionDeMes(mes: string, cierre = 0): string {
  return cierre > 0 ? `${etiquetaMes(mes)} (${tramoCorto(primerDiaDelMes(mes, cierre), ultimoDiaDelMes(mes, cierre))})` : etiquetaMes(mes);
}

/** `2027-01` → «enero» (para frases donde el año sobra). */
export function nombreMes(mes: string): string {
  return MESES[Number(mes.split("-")[1]) - 1] ?? mes;
}

/** El día de hoy del equipo como `AAAA-MM-DD`; el backend decide con el del negocio. */
export function hoyIso(ahora = new Date()): string {
  const mm = String(ahora.getMonth() + 1).padStart(2, "0");
  const dd = String(ahora.getDate()).padStart(2, "0");
  return `${ahora.getFullYear()}-${mm}-${dd}`;
}

/** Un mes ya terminó cuando el día de hoy está en uno posterior: el mes en curso no se reparte. */
export function mesTerminado(mes: string, hoy: string, cierre = 0): boolean {
  return mes < mesDeDia(hoy, cierre);
}

/** El mes que se abre por defecto: el ANTERIOR, que es el que ya se puede repartir. */
export function mesPorDefecto(hoy: string, cierre = 0): string {
  return mesAnterior(mesDeDia(hoy, cierre));
}

/** Los meses del selector: el en curso y los 11 de antes, del más nuevo al más viejo. */
export function mesesParaElegir(hoy: string, cantidad = 12, cierre = 0): string[] {
  const lista: string[] = [];
  let m = mesDeDia(hoy, cierre);
  for (let i = 0; i < cantidad; i++) {
    lista.push(m);
    m = mesAnterior(m);
  }
  return lista;
}

/**
 * El rango del mes entero, de todas las sucursales (sin `sucursalId`), como lo
 * pide el Estado de resultado. Con `corteMin` (un billar) los días son
 * jornadas, igual que en el reporte.
 */
export function rangoDelMes(mes: string, corteMin = 0, cierre = 0): RangoReporte {
  return { desde: primerDiaDelMes(mes, cierre), hasta: ultimoDiaDelMes(mes, cierre), ...(corteMin > 0 ? { corteMin } : {}) };
}

/** La suma de los porcentajes de los socios ACTIVOS. */
export function sumaActivos(socios: { porcentaje: number; activo: boolean }[]): number {
  return aCentavos(socios.filter((s) => s.activo).reduce((t, s) => t + (Number.isFinite(s.porcentaje) ? s.porcentaje : 0), 0));
}

export interface EstadoSuma {
  ok: boolean;
  texto: string;
}

/** «Suma 100 %» (verde) / «Faltan 20 %» / «Te pasaste por 5 %» (no se puede guardar). Sin socios activos no hay nada que sumar. */
export function estadoSuma(suma: number, hayActivos: boolean): EstadoSuma {
  if (!hayActivos) return { ok: true, texto: "Sin socios activos" };
  const pct = (n: number) => `${aCentavos(Math.abs(n)).toLocaleString("es-BO")} %`;
  if (Math.abs(suma - 100) <= 0.01) return { ok: true, texto: "Suma 100 %" };
  return suma < 100 ? { ok: false, texto: `Faltan ${pct(100 - suma)}` } : { ok: false, texto: `Te pasaste por ${pct(suma - 100)}` };
}

/** Los socios de la pantalla de configuración → lo que viaja en el PUT. */
export function aInput(socios: Socio[]): SocioInput[] {
  return socios.map((s) => ({ id: s.id, nombre: s.nombre.trim(), porcentaje: s.porcentaje, activo: s.activo }));
}

export type TonoSaldo = "entrega" | "demas" | "cero";

/**
 * Qué le pasa a un socio con su saldo: positivo se le entrega (verde), negativo
 * retiró de más (rojo, se descuenta el mes que viene), cero está al día. El
 * rojo es de «de más» y no de «poco»: un saldo chico en positivo sigue siendo
 * plata que se le debe.
 */
export function tonoDelSaldo(saldo: number): TonoSaldo {
  if (esCero(saldo)) return "cero";
  return esPositivo(saldo) ? "entrega" : "demas";
}

/**
 * ¿Cambió la ganancia de un mes ya cerrado? Un gasto cargado tarde o una venta
 * corregida mueven el Estado de resultado de ese mes; lo repartido no cambia, y
 * al dueño se le avisa para que decida.
 */
export function cambioDesdeElCierre(guardada: number, hoy: number): boolean {
  return Math.abs(guardada - hoy) >= 0.005;
}
