import { cierreMesDe } from "../../../lib/cierreMes";
import { useApi } from "../../../lib/useApi";
import { eligeJornada } from "../../../lib/jornada";
import { useAuth } from "../../../store/AuthContext";
import { apiReportes } from "../../reportes/api";
import { cargarResultado, resultadoDeCarga } from "../../reportes/vistas/EstadoResultado.carga";
import { perfilResultado } from "../../reportes/vistas/EstadoResultado.datos";
import { rangoDelMes } from "./socios.datos";

/**
 * La ganancia neta de un mes, por LA MISMA carga y la misma cuenta que el
 * Estado de resultado (`EstadoResultado.carga.ts`): todas las sucursales, el
 * rango del mes entero y, en un billar, con el corte de su jornada. Nada de un
 * segundo cálculo: el número que se reparte es el que el dueño ve en el
 * reporte.
 *
 * Si falla una mitad de la carga, falla el hook entero: repartir una ganancia
 * incompleta es repartir plata que no está.
 */
export function useGananciaDelMes(mes: string) {
  const { rubro, negocio } = useAuth();
  const cierre = cierreMesDe(negocio);
  const perfil = perfilResultado(rubro);
  return useApi(
    async () => {
      // El corte de la jornada, en los rubros que lo eligen (el resto no lo pide:
      // corte 0, exactamente como en Reportes). Si no llega, falla: sin él la noche del
      // último día se partiría entre dos meses.
      const corteMin = eligeJornada(rubro) ? (await apiReportes.jornada()).corteMin : 0;
      const rango = rangoDelMes(mes, corteMin, cierre);
      const carga = await cargarResultado(rango, rango, perfil, { soloLaCuenta: true });
      return resultadoDeCarga(carga);
    },
    [mes, rubro, cierre],
    { clave: `${mes}|${cierre}` },
  );
}
