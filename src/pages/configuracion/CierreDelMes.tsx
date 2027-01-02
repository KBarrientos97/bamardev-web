import { useState } from "react";
import { EncabezadoPagina } from "../../components/filtros";
import { AvisoOk, ErrorMsg, Select, useAviso } from "../../components/ui";
import { cierreMesDe, DIA_CIERRE_MAX, mesDeDia, mesEnPalabras, mesSiguiente } from "../../lib/cierreMes";
import { configuracionEnLista, VOLVER_A_CONFIGURACION } from "../../lib/configuracion";
import { hoyIso } from "../../lib/gastos";
import { esBillar } from "../../lib/rubro";
import { useAuth } from "../../store/AuthContext";
import { apiReportes } from "../reportes/api";
import { Tarjeta } from "../tickets/piezas";

/**
 * Configuración › Cierre del mes (billar y restaurante, Kevin, 1-ene-2027): qué
 * día termina el mes del negocio (`lib/cierreMes`). Un solo ajuste que respetan
 * todas las pantallas que cuentan por mes: con uno en cada una, dos podían decir
 * dos meses distintos.
 *
 * Se guarda al elegir, como «El día de los reportes». Dice con fechas cómo
 * queda el mes de ahora y el que sigue: «cierra el 10» solo no aclara si el 10
 * entra o no.
 */
export default function CierreDelMes() {
  const { negocio, rubro, fijarDiaCierreMes } = useAuth();
  const actual = cierreMesDe(negocio);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [guardado, setGuardado] = useAviso(4000);

  const cambiar = async (dia: number) => {
    setProcesando(true);
    setError("");
    try {
      fijarDiaCierreMes((await apiReportes.guardarCierreMes(dia)).diaCierreMes);
      setGuardado("Guardado");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo guardar el cambio");
    } finally {
      setProcesando(false);
    }
  };

  const mes = mesDeDia(hoyIso(), actual);
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-5">
      <EncabezadoPagina
        titulo="Cierre del mes"
        subtitulo="Qué día termina el mes de tu negocio."
        volver={configuracionEnLista(rubro) ? VOLVER_A_CONFIGURACION : undefined}
      />
      <AvisoOk>{guardado}</AvisoOk>
      <ErrorMsg>{error}</ErrorMsg>
      <Tarjeta titulo="El mes de tu negocio">
        <label className="block">
          <span className="text-sm font-semibold text-texto">El mes cierra</span>
          <div className="mt-1.5 max-w-xs">
            <Select
              aria-label="Día en que cierra el mes"
              value={String(actual)}
              disabled={procesando}
              onChange={(e) => void cambiar(Number(e.target.value))}
            >
              <option value="0">A fin de mes (calendario)</option>
              {Array.from({ length: DIA_CIERRE_MAX }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  El día {d} de cada mes
                </option>
              ))}
            </Select>
          </div>
        </label>
        <dl className="mt-4 grid gap-2 rounded-xl bg-muted px-3.5 py-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold text-texto-3">Este mes va</dt>
            <dd className="font-bold text-texto">{mesEnPalabras(mes, actual)}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-texto-3">El que sigue</dt>
            <dd className="font-bold text-texto">{mesEnPalabras(mesSiguiente(mes), actual)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-[13px] leading-snug text-texto-3">
          Así cuentan el mes Reportes, Gastos operativos, {esBillar(rubro) ? "Mi plata" : "Día a día"} y el Reparto entre
          socios. El día del cierre entra en el mes que termina. No se mueve ninguna venta ni gasto: sólo cambia qué días junta cada mes.
        </p>
      </Tarjeta>
    </div>
  );
}
