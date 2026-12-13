import { useState } from "react";
import { fmtFecha, fmtMoney } from "../../../../lib/format";
import { useApi } from "../../../../lib/useApi";
import { apiReportes, type SueldosReporteApi } from "../../api";
import { hoja, useExportar, useReporte } from "../../contexto";
import { plural } from "../../formato";
import { Cargador, FilaLista, KpiR, Lista, Nota, Tarjeta } from "../../ui";
import { agruparPorDia, lineaDePersona, sinSueldos, textoExtra, textoHorasTotal } from "./Sueldos.datos";

type Persona = SueldosReporteApi["porPersona"][number];
type Pago = SueldosReporteApi["pagos"][number];

/** Cuántos días se ven de entrada en el detalle; el resto, con «Ver más». */
const DIAS_DE_ENTRADA = 7;

/**
 * Sueldos del personal (Kevin, 13-dic): lo que el administrador le pagó al
 * personal del billar de sueldo por día y de horas extra. Se registra en
 * Supervisión con «Sueldo» y sale del cajón: resta de la ganancia en su propia
 * línea del Estado de resultado, y este reporte es el detalle de esa línea.
 *
 * El total es el mismo que el de esa línea (los dos salen de los mismos
 * movimientos de caja, sin lo anulado).
 */
export default function Sueldos() {
  const { rango } = useReporte();
  const estado = useApi(() => apiReportes.sueldos(rango), [rango.desde, rango.hasta, rango.sucursalId]);
  const r = estado.datos;

  useExportar(
    "sueldos-del-personal",
    r && !sinSueldos(r)
      ? () => [
          hoja<Persona>(
            "Por persona",
            [
              ["Persona", (p) => p.nombre],
              ["Pagos", (p) => p.pagos],
              ["Sueldo (Bs)", (p) => p.sueldoBs],
              ["Horas extra", (p) => p.horasExtra],
              ["Horas extra (Bs)", (p) => p.horasExtraBs],
              ["Total (Bs)", (p) => p.total],
            ],
            r.porPersona,
          ),
          hoja<Pago>(
            "Pagos",
            [
              ["Día", (p) => fmtFecha(p.fecha)],
              ["Persona", (p) => p.nombre],
              ["Sueldo (Bs)", (p) => p.sueldoBs],
              ["Horas extra", (p) => p.horasExtra],
              ["Horas extra (Bs)", (p) => p.horasExtraBs],
              ["Total (Bs)", (p) => p.monto],
              ["Caja de", (p) => p.cajera],
              ["Lo registró", (p) => p.quien ?? null],
            ],
            r.pagos,
          ),
        ]
      : null,
  );

  return (
    <Cargador
      estado={estado}
      vacio={(d) =>
        sinSueldos(d)
          ? {
              titulo: "No se pagó ningún sueldo en este período",
              texto: "Los sueldos se registran en Supervisión, con «Sueldo» o «Registrar movimiento de efectivo».",
              icono: "billetera",
            }
          : null
      }
    >
      {(d) => <Contenido r={d} />}
    </Cargador>
  );
}

function Contenido({ r }: { r: SueldosReporteApi }) {
  const [todos, setTodos] = useState(false);
  const dias = agruparPorDia(r.pagos);
  const visibles = todos ? dias : dias.slice(0, DIAS_DE_ENTRADA);
  const mayor = r.porPersona[0]?.total ?? 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiR etiqueta="Total pagado" valor={fmtMoney(r.total)} icono="billetera" pie="sueldos y horas extra" />
        <KpiR etiqueta="Pagos" valor={String(r.dias)} icono="calendar" pie={r.dias === 1 ? "pago en el período" : "pagos en el período"} />
        <KpiR etiqueta="Horas extra" valor={textoHorasTotal(r.horasExtra)} icono="clock" pie="pagadas en el período" />
      </div>

      {r.porPersona.length > 0 && (
        <div className="space-y-2">
          <h3 className="px-1 text-[13px] font-bold text-texto">Por persona</h3>
          <Lista>
            {r.porPersona.map((p) => (
              <FilaLista
                key={p.personalId}
                icono="user"
                tono="gris"
                titulo={p.nombre}
                linea={lineaDePersona(p)}
                valor={fmtMoney(p.total)}
                barra={mayor > 0 ? { fraccion: p.total / mayor, tono: "azul" } : undefined}
                ajustar
              />
            ))}
          </Lista>
        </div>
      )}

      <Tarjeta
        titulo="Detalle por día"
        subtitulo="A quién se le pagó y desde qué caja salió la plata"
        extra={plural(dias.length, "día con pagos", "días con pagos")}
        cuerpo=""
      >
        <div className="divide-y divide-borde-soft">
          {visibles.map((d) => (
            <section key={d.dia} aria-label={d.etiqueta}>
              <div className="flex items-center justify-between gap-3 bg-slate-50/70 px-4 py-2 sm:px-5">
                <span className="min-w-0 truncate text-[12px] font-bold uppercase tracking-wider text-texto-3">{d.etiqueta}</span>
                <span className="shrink-0 text-[12px] font-bold tabular-nums text-texto-2">{fmtMoney(d.total)}</span>
              </div>
              <div className="divide-y divide-borde-soft">
                {d.pagos.map((p) => (
                  <FilaLista
                    key={p.id}
                    icono="billetera"
                    tono="azul"
                    titulo={p.nombre}
                    linea={[textoExtra(p), `Caja de ${p.cajera}`, p.quien ? `lo registró ${p.quien}` : null].filter(Boolean).join(" · ")}
                    valor={fmtMoney(p.monto)}
                    ajustar
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
        {dias.length > DIAS_DE_ENTRADA && (
          <div className="border-t border-borde-soft p-3 text-center">
            <button type="button" onClick={() => setTodos((v) => !v)} className="text-[13px] font-bold text-primary-700 underline">
              {todos ? "Ver menos" : `Ver los ${dias.length} días`}
            </button>
          </div>
        )}
      </Tarjeta>

      <Nota>
        <b>Cómo entra en tu ganancia:</b> el sueldo sale de la caja, así que cuenta como un gasto. Resta de lo que ganás y figura
        en su propia línea del Estado de resultado, «Sueldos pagados de la caja». Si además lo cargás en Gastos operativos →
        Sueldos, se resta dos veces: cargalo en un solo lado.
      </Nota>
    </div>
  );
}
