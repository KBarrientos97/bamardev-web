import { fmtMoney } from "../../lib/format";
import { fmtTiempoClub } from "../../pages/billar/club/calculoClub";
import type { ClubPublicoApi } from "./apiRegistroClub";

/** En plural: «los sábados», no «los sábado». */
const DIAS_PLURAL = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábados", "domingos"];

/** «lunes, martes y miércoles». */
function diasEnPlural(dias: number[]): string {
  const nombres = [...dias].sort((a, b) => a - b).map((d) => DIAS_PLURAL[d - 1]);
  if (nombres.length <= 1) return nombres.join("");
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

/**
 * «Sumate al club», puro: las reglas del club en palabras del cliente y qué se
 * puede mandar. El backend decide de verdad; esto es para no hacerlo esperar
 * con un formulario que se sabe que no va a entrar.
 */

/** La forma de la llave del enlace (la misma que mira el backend). */
export function llaveConForma(llave: string): boolean {
  return /^[A-Za-z0-9_-]{20,64}$/.test(llave);
}

/**
 * Las reglas, en dos o tres frases:
 * «Por cada 10 h de mesa ganás Bs 20,00 de descuento en el tiempo de mesa.»
 * «Se usa los lunes, martes y miércoles.» (con los siete: «Se usa cualquier día.»)
 * «Cada recompensa dura 30 días.» (sólo si vence)
 */
export function reglasDelClub(c: Pick<ClubPublicoApi, "metaHoras" | "premioBs" | "diasCanje" | "venceDias">): string[] {
  const reglas = [
    `Por cada ${fmtTiempoClub(c.metaHoras)} de mesa ganás ${fmtMoney(c.premioBs)} de descuento en el tiempo de mesa.`,
    c.diasCanje.length >= 7 ? "Se usa cualquier día." : `Se usa los ${diasEnPlural(c.diasCanje)}.`,
  ];
  if (c.venceDias != null) {
    reglas.push(`Cada recompensa dura ${c.venceDias} ${c.venceDias === 1 ? "día" : "días"}.`);
  }
  return reglas;
}

/** Lo que falta para poder mandar, o null si ya se puede. */
export function faltaParaMandar(nombre: string, celular: string): string | null {
  if (nombre.trim().length < 2) return "Poné tu nombre y apellido";
  if (celular.replace(/\D/g, "").length < 7) return "Poné tu celular completo";
  return null;
}

/** El primer nombre, para el saludo: «¡Listo, Kevin!». */
export function primerNombre(nombre: string): string {
  return nombre.trim().split(/\s+/)[0] ?? "";
}
