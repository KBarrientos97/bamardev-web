import { useState } from "react";
import { Link } from "react-router-dom";
import { fmtCantidad, fmtNum } from "../../../lib/format";
import { textoSobras } from "../../../lib/sobras";
import { useApi } from "../../../lib/useApi";
import { useAuth } from "../../../store/AuthContext";
import { ArqueoDetalle } from "../CierresVista";
import { apiReportes, type CierreApi } from "../api";
import { useColumnaSucursal, useExportar, useReporte } from "../contexto";
import { plural } from "../formato";
import { Cargador, Chip, FilaLista, KpiR, Lista, Nota } from "../ui";
import { tituloCierre } from "./Cierres.datos";
import { hojasSobras, resumenSobras } from "./ComidaQueSobro.datos";

/**
 * «Comida que sobró» (1-ene-2027): todo lo cocido que se perdió en el período.
 * Arriba el total por cosa —lo que se mira a fin de mes— y abajo turno por turno,
 * con los que nadie anotó a la vista: sin ellos el total se leería como completo.
 *
 * Sólo donde está prendido en Configuración › Caja. Cantidades y no plata: es
 * comida que el local no cuenta como stock, así que no tiene un costo cargado.
 */
export default function ComidaQueSobro() {
  const { puede } = useAuth();
  const { rango } = useReporte();
  const datos = useApi(() => apiReportes.cierres(rango), [rango.desde, rango.hasta, rango.sucursalId]);
  const [abierto, setAbierto] = useState<CierreApi | null>(null);
  const historial = datos.datos?.historial ?? [];
  const { conLocal, rotulo } = useColumnaSucursal(historial, (c) => c.sucursal?.id);
  useExportar(
    "comida-que-sobro",
    historial.some((c) => c.sobras) ? () => hojasSobras(historial, conLocal, rotulo) : null,
  );

  return (
    <>
      <Cargador
        estado={datos}
        vacio={(x) =>
          x.historial.some((c) => c.sobras)
            ? null
            : {
                titulo: "Nadie anotó lo que sobró",
                texto: "En este período no se anotó en ningún cierre de caja. Probá con otro período.",
                icono: "cubiertos",
              }
        }
      >
        {(x) => {
          const r = resumenSobras(x.historial);
          const mas = r.cosas[0];
          return (
            <>
              <div className="grid grid-cols-2 gap-3">
                <KpiR
                  etiqueta="Lo que más sobró"
                  valor={mas ? mas.nombre : "Nada"}
                  pie={mas ? `${fmtCantidad(mas.cantidad, 2)} en el período` : "no sobró nada"}
                />
                <KpiR
                  etiqueta="Turnos anotados"
                  valor={`${fmtNum(r.anotados)} de ${fmtNum(r.turnos)}`}
                  pie={r.anotados < r.turnos ? `${plural(r.turnos - r.anotados, "turno", "turnos")} sin anotar` : "todos"}
                />
              </div>
              {r.cosas.length > 0 && (
                <section aria-label="Total del período" className="space-y-2">
                  <h2 className="text-[13px] font-bold text-texto-2">Total del período</h2>
                  <Lista>
                    {r.cosas.map((c) => (
                      <FilaLista
                        key={c.nombre}
                        titulo={c.nombre}
                        linea={`sobró en ${plural(c.turnos, "turno", "turnos")}`}
                        ajustar
                        valor={fmtCantidad(c.cantidad, 2)}
                        barra={{ fraccion: c.fraccion, tono: "ambar" }}
                      />
                    ))}
                  </Lista>
                </section>
              )}
              <section aria-label="Turno por turno" className="space-y-2">
                <h2 className="text-[13px] font-bold text-texto-2">Turno por turno</h2>
                <Lista>
                  {x.historial.map((c) => (
                    <FilaLista
                      key={c.id}
                      icono="cubiertos"
                      tono={c.sobras ? "ambar" : "gris"}
                      titulo={tituloCierre(c, false)}
                      chip={conLocal && c.sucursal ? <Chip>{c.sucursal.nombre}</Chip> : undefined}
                      linea={c.sobras ? textoSobras(c.sobras.items) : "Sin anotar"}
                      // Quién anotó, que puede ser el encargado y no quien abrió.
                      linea2={c.sobras?.por ? `Anotó ${c.sobras.por}` : c.cajero}
                      ajustar
                      onClick={() => setAbierto(c)}
                    />
                  ))}
                </Lista>
              </section>
              <Nota>
                Es lo cocido que quedó al cerrar cada caja. No es una venta: no cambia la plata, el stock ni la ganancia. Un
                turno entra en el período en que se cerró.
                {puede("mermas") && (
                  <>
                    {" "}
                    Lo que se dañó o se venció y tiene stock está en{" "}
                    <Link to="/inventario/mermas" className="font-semibold text-primary-700 underline">
                      Mermas
                    </Link>
                    .
                  </>
                )}
              </Nota>
            </>
          );
        }}
      </Cargador>
      {abierto && <ArqueoDetalle cierre={abierto} sede={conLocal ? abierto.sucursal?.nombre : null} onCerrar={() => setAbierto(null)} />}
    </>
  );
}
