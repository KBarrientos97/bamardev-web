/**
 * Cómo se lee cada movimiento de la historia de un cliente del club. El
 * probador vio los códigos del servidor casi crudos («canje_revertido»,
 * «revierte»): para el dueño eso no dice qué pasó. Un código que no se conoce
 * (uno nuevo del backend) se muestra tal cual, sin romper la ficha.
 */
const TEXTOS: Record<string, string> = {
  ACUMULA: "Jugó",
  REVIERTE: "Se anuló una visita",
  AJUSTE: "Ajuste manual",
  RECOMPENSA: "Ganó una recompensa",
  RECOMPENSA_ANULADA: "Recompensa anulada",
  CANJE: "Usó una recompensa",
  CANJE_REVERTIDO: "Recompensa devuelta (venta anulada)",
};

/**
 * `minutos`: una visita pagada entera con una recompensa acumula 0 y decía «Jugó
 * · 0 h», que se leía como un error (el probador, 12-dic).
 */
export function textoMovimientoClub(tipo: string, minutos?: number): string {
  const codigo = tipo.toUpperCase();
  if (codigo === "ACUMULA" && minutos === 0) return "Jugó con una recompensa (no suma horas)";
  return TEXTOS[codigo] ?? tipo;
}
