import { api } from "../../../lib/api";
import { rangoParaApi, sinJornada } from "../../../lib/rangoApi";
import { estadoResultado, type EstadoResultado } from "../../../lib/resultado";
import type { Gasto, RangoReporte } from "../../../types";
import { apiReportes, type ClasesAcademiaApi, type EfectivoBillarApi, type FinancieroApi, type ResumenApi } from "../api";
import { gastosDeCaja, type PerfilResultado } from "./EstadoResultado.datos";

/**
 * La carga del Estado de resultado, sacada de la vista para que la use quien
 * necesite el MISMO número de ganancia (hoy, el Reparto entre socios).
 *
 * Existe para que no haya dos cálculos de la ganancia: un reparto que arma su
 * propia cuenta termina dando, un mes, otro número que el reporte y el dueño
 * no sabe cuál creerle. Quien quiera la ganancia de un rango la pide acá y la
 * cuenta con `resultadoDeCarga`.
 *
 * Si falla una mitad (el financiero, los gastos o el efectivo del billar)
 * falla la carga entera: un resultado sin los gastos mostraría una utilidad
 * inflada como si fuera real.
 */
export type CargaResultado = [FinancieroApi, Gasto[], ResumenApi | null, EfectivoBillarApi | null, ClasesAcademiaApi | null];

export interface OpcionesCarga {
  /**
   * Sólo lo que entra a la cuenta: sin el resumen (que sólo parte la primera
   * línea y cuenta las ventas) ni el detalle de las clases. La ganancia sale
   * igual; se ahorran dos pedidos. El reporte NO lo usa: él sí los muestra.
   */
  soloLaCuenta?: boolean;
}

export function cargarResultado(
  rango: RangoReporte,
  rangoAnterior: RangoReporte,
  perfil: PerfilResultado,
  { soloLaCuenta = false }: OpcionesCarga = {},
): Promise<CargaResultado> {
  // Billar: lo que el administrador registró en la caja desde Supervisión, por
  // motivo. Las cenas (24-oct) y los gastos pagados de la caja (25-oct) son
  // gastos que no están entre los cargados. Sólo un billar lo pide: los demás
  // rubros no hacen ninguna consulta más ni ven ninguna línea nueva.
  const pideEfectivo = perfil.partir === "billar";
  // Academia (L5, 28-oct): el detalle de lo cobrado por curso y módulo y qué
  // gastos son la planilla docente. No es una mitad de la cuenta: sin él la
  // cuenta da lo mismo y sólo se pierde el detalle (la planilla queda dentro
  // de los gastos del local, como antes), así que si falla, el reporte sigue.
  const pideClases = perfil.partir === "clases" && !soloLaCuenta;

  // Los gastos de los MISMOS días que las ventas: medianoche local del
  // primer día a medianoche local del día siguiente al último. Sin el corte
  // de la jornada de un billar: el gasto lleva fecha, no hora (ver `sinJornada`).
  const { desde, hasta } = rangoParaApi(sinJornada(rango));
  return Promise.all([
    apiReportes.financiero(rango, rangoAnterior),
    api.getGastos({ desde: desde ?? "", hasta: hasta ?? "", sucursalId: rango.sucursalId ?? null }),
    // Cuántas ventas fueron y de dónde vino la plata (tiempo de mesa,
    // servicios). Sólo cuenta y parte la primera línea: no entra a ninguna
    // resta. Si no llega, la línea de ventas va entera, como antes, y el
    // reporte sigue (no es una mitad de la cuenta).
    soloLaCuenta ? Promise.resolve(null) : apiReportes.resumen(rango, rangoAnterior).catch(() => null),
    // Sí es una mitad de la cuenta: sin las cenas y los gastos de la caja la
    // ganancia sale inflada, así que si falla, falla el reporte entero (como
    // los gastos). Una sola llamada, y no la de las cenas: ésa va por local y
    // con "Todas las sucursales" restaba sólo las de la principal contra las
    // ventas de todos los locales.
    pideEfectivo ? apiReportes.efectivoBillar(rango) : Promise.resolve(null),
    pideClases ? apiReportes.clasesAcademia(rango).catch(() => null) : Promise.resolve(null),
  ]);
}

/** La cuenta de la carga: la misma que dibuja el Estado de resultado. */
export function resultadoDeCarga([fin, gastos, , efectivo]: CargaResultado): EstadoResultado {
  return estadoResultado(fin, gastos, gastosDeCaja(efectivo));
}
