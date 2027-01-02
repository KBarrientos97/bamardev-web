import { aCentavos } from "../../../lib/dinero";
import { fmtFechaHora } from "../../../lib/format";
import type { HojaNueva } from "../../../lib/planilla";
import { mismaSobra, textoSobras, type RenglonSobra } from "../../../lib/sobras";
import type { CierreApi } from "../api";
import { columnaSucursal, hoja } from "../contexto";
import { diaDelTurno, turnoDe } from "./Cierres.datos";

/**
 * Las cuentas de «Comida que sobró»: todo lo cocido que se perdió en el período.
 * Sale de los cierres (cada turno trae lo suyo), así que el total del mes es la
 * suma de lo mismo que se ve turno por turno en Cierres de caja.
 */

export interface SobraDelPeriodo extends RenglonSobra {
  /** En cuántos turnos sobró. */
  turnos: number;
  /** Contra lo que más sobró, para la barrita. */
  fraccion: number;
}

export interface ResumenSobras {
  /** Los turnos donde alguien anotó, aunque no haya sobrado nada. */
  anotados: number;
  turnos: number;
  /** De lo que más sobró a lo que menos; lo que nunca sobró no está. */
  cosas: SobraDelPeriodo[];
}

/**
 * «Pierna» y «pierna» son la misma cosa. No se suman cosas distintas entre sí:
 * tres presas y dos porciones de arroz no son cinco de nada.
 */
export function resumenSobras(historial: readonly Pick<CierreApi, "sobras">[]): ResumenSobras {
  const cosas: SobraDelPeriodo[] = [];
  let anotados = 0;
  for (const { sobras } of historial) {
    if (!sobras) continue;
    anotados++;
    for (const { nombre, cantidad } of sobras.items) {
      if (!(cantidad > 0)) continue;
      const previa = cosas.find((c) => mismaSobra(c.nombre, nombre));
      if (previa) {
        // Van con hasta dos decimales, como la plata.
        previa.cantidad = aCentavos(previa.cantidad + cantidad);
        previa.turnos++;
      } else cosas.push({ nombre, cantidad, turnos: 1, fraccion: 0 });
    }
  }
  cosas.sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, "es"));
  const tope = cosas[0]?.cantidad ?? 0;
  for (const c of cosas) c.fraccion = tope > 0 ? c.cantidad / tope : 0;
  return { anotados, turnos: historial.length, cosas };
}

/** Dos hojas: el total del período y, turno por turno, quién anotó qué. */
export function hojasSobras(historial: CierreApi[], conLocal = false, rotulo = "Sucursal"): HojaNueva[] {
  return [
    hoja<SobraDelPeriodo>(
      "Comida que sobró",
      [
        ["Qué", (c) => c.nombre],
        ["Cantidad", (c) => c.cantidad],
        ["Turnos", (c) => c.turnos],
      ],
      resumenSobras(historial).cosas,
    ),
    hoja<CierreApi>(
      "Por turno",
      [
        ["Día", (c) => diaDelTurno(c)],
        ["Turno", (c) => turnoDe(c.fechaApertura)],
        ["Cajero (abrió)", (c) => c.cajero],
        ...columnaSucursal<CierreApi>(conLocal, (c) => c.sucursal?.nombre, rotulo),
        ["Cerró", (c) => (c.fechaCierre ? fmtFechaHora(c.fechaCierre) : null)],
        ["Comida que sobró", (c) => (c.sobras ? textoSobras(c.sobras.items) : "Sin anotar")],
        ["Anotó", (c) => c.sobras?.por ?? null],
      ],
      historial,
    ),
  ];
}
