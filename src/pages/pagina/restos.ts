import { diaYMes } from "../../lib/academia/formato";
import type { GrupoPublico, OpcionPagoClave } from "../../lib/academia/tipos";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Lo que se puede pagar al inscribirse, en el orden en que se muestra: de lo más barato a lo más caro. */
export const ORDEN_DE_PAGO: Record<OpcionPagoClave, number> = { ADELANTO: 0, CUOTA: 1, COMPLETO: 2 };

/** Una forma de completar el pago después de reservar. */
export interface Resto {
  texto: string;
  monto: number;
  nota: string | null;
}

/**
 * Cómo se completa después de pagar sólo la reserva: el resto del primer mes, o
 * el resto del curso (con descuento mientras el grupo no empiece; la regla es
 * la del servidor en «Pagar mi inscripción»).
 */
export function restoDespuesDeReservar(grupo: GrupoPublico, reservado: number): Resto[] {
  const opciones = grupo.opciones ?? [];
  const mes = opciones.find((o) => o.clave === "CUOTA");
  const todo = opciones.find((o) => o.clave === "COMPLETO");
  const resto: Resto[] = [];
  if (mes && mes.monto > reservado) {
    resto.push({ texto: "El primer mes", monto: r2(mes.monto - reservado), nota: null });
  }
  if (todo && todo.monto > reservado) {
    const ahorro = todo.ahorro ?? 0;
    const fecha = diaYMes(grupo.fechaInicio);
    resto.push({
      texto: "O todo el curso",
      monto: r2(todo.monto - reservado),
      nota: ahorro > 0 && fecha ? `Con descuento, antes del ${fecha.dia} ${fecha.mes.toLowerCase()}` : null,
    });
  }
  return resto;
}
