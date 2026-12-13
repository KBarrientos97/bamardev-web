import { aCentavos } from "../../lib/dinero";

/**
 * Dividir la cuenta entre varios (pedido de Kevin, 12-dic). Todo en Bs y sin
 * `==` entre montos: cada paso redondea a centavos con `aCentavos`.
 *
 * El redondeo es a 50 centavos (decisión del dueño): pedirle a cada uno Bs 33,33
 * en la barra es incobrable, Bs 33,50 no.
 */
export const PASO_REDONDEO = 0.5;

/**
 * Redondea al paso (mitad para arriba) las n-1 primeras; la última absorbe la
 * diferencia para que la suma dé EXACTO el total. Si la última quedara
 * negativa (con cuentas chicas, Bs 1 entre 4 redondea a 0,50 cada uno), las
 * n-1 van al piso del paso: nadie paga de más ni queda una parte negativa.
 */
export function redondearPartes(exactas: number[], total: number, paso = PASO_REDONDEO): number[] {
  const n = exactas.length;
  if (n === 0) return [];
  const aPaso = (x: number, hacia: (v: number) => number) => aCentavos(hacia(aCentavos(x) / paso + 1e-9) * paso);
  const sinUltima = exactas.slice(0, n - 1);
  const alMedio = sinUltima.map((x) => aPaso(x, (v) => Math.floor(v + 0.5)));
  let ultima = aCentavos(total - alMedio.reduce((s, x) => s + x, 0));
  if (ultima >= 0) return [...alMedio, ultima];
  const alPiso = sinUltima.map((x) => aPaso(x, Math.floor));
  ultima = aCentavos(total - alPiso.reduce((s, x) => s + x, 0));
  return [...alPiso, ultima];
}

/** El total en n partes iguales, redondeadas al paso. */
export function partesIguales(total: number, n: number, paso = PASO_REDONDEO): number[] {
  if (n <= 0) return [];
  return redondearPartes(Array.from({ length: n }, () => total / n), total, paso);
}

/** Un consumo para repartir: `monto` es precio × cantidad, sin los anulados. */
export interface ConsumoDivisible {
  id: string;
  monto: number;
}

/**
 * Lo que le toca a cada uno (EXACTO, sin redondear: de eso se ocupa
 * `redondearPartes`). Cada consumo va a quien se le asignó, o se reparte entre
 * todos («todos», y también un consumo sin asignar: es lo que menos sorprende).
 * El tiempo se reparte entre `pagaTiempo` (índices de personas); por defecto, todos.
 */
export function partesPorConsumo(args: {
  tiempoBs: number;
  consumos: ConsumoDivisible[];
  asignacion: Record<string, number | "todos">;
  n: number;
  pagaTiempo?: number[];
}): number[] {
  const { tiempoBs, consumos, asignacion, n } = args;
  const partes = Array.from({ length: n }, () => 0);
  if (n <= 0) return partes;
  const pagan = (args.pagaTiempo ?? []).filter((i) => i >= 0 && i < n);
  // Sin nadie que pague el tiempo, el tiempo no puede quedar sin dueño: lo pagan todos.
  const deTiempo = pagan.length ? pagan : partes.map((_, i) => i);
  for (const i of deTiempo) partes[i] += tiempoBs / deTiempo.length;
  for (const c of consumos) {
    const a = asignacion[c.id];
    if (typeof a === "number" && a >= 0 && a < n) partes[a] += c.monto;
    else for (let i = 0; i < n; i++) partes[i] += c.monto / n;
  }
  return partes;
}
