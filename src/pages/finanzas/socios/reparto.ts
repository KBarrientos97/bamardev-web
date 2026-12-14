import { round2 } from "../../../lib/recetas/calculo";

/**
 * El reparto de la ganancia del mes entre los socios: cuánto le toca a cada uno.
 *
 * ESPEJO de `src/socios/reparto.ts` del backend, con los mismos casos de
 * prueba en los dos lados. El backend lo recalcula al cerrar el mes para que
 * no se guarde un reparto que no cierra; si esta función y la de allá se
 * separan, el dueño ve en pantalla un número y el cierre guarda otro. Si se
 * toca una, se toca la otra.
 *
 * Mide una sola cosa: cuánto le toca a cada socio de la ganancia neta que el
 * Estado de resultado ya calculó. NO recalcula la ganancia y NO mira de dónde
 * sale la plata (mercadería, fiado por cobrar: no es asunto de esta cuenta).
 *
 *  1. Primero se pagan las cuentas: alquiler, sueldos y todo gasto ya están
 *     restados en la ganancia neta. Un retiro de socio NO es un gasto: no baja
 *     la ganancia, se descuenta de lo que le toca a ese socio.
 *  2. Si el mes da pérdida no se reparte nada y, con `arrastrar`, esa pérdida
 *     se descuenta de la ganancia de los meses siguientes antes de repartir.
 *  3. De lo que queda se aparta la reserva (un %) y no se reparte.
 *  4. Lo demás va por porcentaje; el último socio absorbe los centavos para que
 *     la suma dé exacto.
 *
 * Con `registrarRetiros`, el saldo de cada socio es lo que le toca más lo que
 * le quedó de antes menos lo que ya retiró: positivo = se le entrega, negativo
 * = retiró de más. Sin retiros, el saldo es lo que le toca.
 */

export interface EntradaReparto {
  utilidadNeta: number;
  perdidaAnterior: number;
  reservaPct: number;
  arrastrar: boolean;
  registrarRetiros: boolean;
  socios: { id: number; nombre: string; pct: number }[];
  saldosAnteriores: Record<number, number>;
  retiros: Record<number, number>;
}

export interface FilaSocio {
  socioId: number;
  nombre: string;
  pct: number;
  leToca: number;
  saldoAnterior: number;
  retirado: number;
  saldo: number;
}

export interface ResultadoReparto {
  base: number;
  reservaBs: number;
  aRepartir: number;
  perdidaQueSigue: number;
  socios: FilaSocio[];
}

export function repartir(a: EntradaReparto): ResultadoReparto {
  const perdidaPrevia = a.arrastrar ? Math.max(0, a.perdidaAnterior) : 0;
  const base = round2(a.utilidadNeta - perdidaPrevia);

  let reservaBs = 0;
  let aRepartir = 0;
  let perdidaQueSigue = 0;
  if (base > 0) {
    reservaBs = round2((base * a.reservaPct) / 100);
    aRepartir = round2(base - reservaBs);
  } else {
    // Un mes sin ganancia (o que no alcanza a tapar la pérdida de antes): no se
    // reparte y, si se arrastra, lo que falta pasa al mes siguiente.
    perdidaQueSigue = a.arrastrar ? round2(Math.max(0, -base)) : 0;
  }

  let acumulado = 0;
  const filas = a.socios.map((s, i): FilaSocio => {
    const esUltimo = i === a.socios.length - 1;
    // El último absorbe los centavos: la suma de lo que les toca es exacta.
    const leToca = esUltimo ? round2(aRepartir - acumulado) : round2((aRepartir * s.pct) / 100);
    acumulado = round2(acumulado + leToca);
    const saldoAnterior = a.registrarRetiros ? round2(a.saldosAnteriores[s.id] ?? 0) : 0;
    const retirado = a.registrarRetiros ? round2(a.retiros[s.id] ?? 0) : 0;
    return { socioId: s.id, nombre: s.nombre, pct: s.pct, leToca, saldoAnterior, retirado, saldo: round2(saldoAnterior + leToca - retirado) };
  });

  return { base, reservaBs, aRepartir, perdidaQueSigue, socios: filas };
}
