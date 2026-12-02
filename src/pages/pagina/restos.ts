import { diaYMes } from "../../lib/academia/formato";
import type { DetalleDePlan, GrupoPublico, OpcionPagoClave } from "../../lib/academia/tipos";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** 1400 → «1.400»; con centavos, «1.250,50». */
export function bsNum(n: number): string {
  const [entero, dec] = r2(n).toFixed(2).split(".");
  return `${entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${dec === "00" ? "" : `,${dec}`}`;
}

/** «Bs 800 + Bs 600 + gratis»: los pagos del plan y los módulos que van incluidos. */
export function pagosDelPlan(p: DetalleDePlan): string {
  return [...p.pagos.map((m) => `Bs ${bsNum(m)}`), ...Array<string>(p.gratis).fill("gratis")].join(" + ");
}

/**
 * Lo que se puede pagar al inscribirse, en el orden en que se muestra: de lo más barato a lo más caro.
 * Los otros planes en cuotas (`PLAN:<id>`) van entre el primer mes y todo el curso, en el orden del servidor.
 */
export function ordenDePago(clave: OpcionPagoClave): number {
  if (clave === "ADELANTO") return 0;
  if (clave === "CUOTA") return 1;
  if (clave === "COMPLETO") return 3;
  return 2;
}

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
  // Los otros planes del grupo (el Modular): cada uno con su primer pago, como en su hoja de precios.
  for (const o of opciones.filter((x) => x.clave !== "CUOTA" && x.clave !== "COMPLETO" && x.clave !== "ADELANTO")) {
    if (o.monto <= reservado) continue;
    resto.push({
      texto: `El primer pago del ${o.plan?.nombre ?? "otro plan"}`,
      monto: r2(o.monto - reservado),
      nota: o.plan ? `${pagosDelPlan(o.plan)} · total Bs ${bsNum(o.plan.total)}` : null,
    });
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
