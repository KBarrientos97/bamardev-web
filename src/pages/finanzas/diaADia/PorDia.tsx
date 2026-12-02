import { useId, useState } from "react";
import { Chips } from "../../../components/filtros";
import { Cargando, ErrorMsg } from "../../../components/ui";
import { fmtPlata } from "../../../lib/format";
import {
  PERIODOS_DIA_A_DIA,
  diaConSemana,
  plataConSigno,
  textoPromedio,
  type PeriodoDiaADia,
} from "../../../lib/diaADia/diaADia";
import type { DiaDelNegocio, ListaDiaADia } from "../../../lib/diaADia/tipos";
import { BarrasEntroSalio } from "./BarrasEntroSalio";

/** Cuántos días muestra la tabla de entrada; el resto, con «Ver los N días». */
const FILAS_DE_ENTRADA = 7;

/**
 * «Por día»: los chips del período («7 días» de fábrica, «30 días», «Este
 * mes»), el gráfico de lo que entró y salió cada día, lo que quedó en promedio
 * y una tabla corta (fecha · entró · salió · quedó) que es también la
 * alternativa accesible al gráfico. Tocar un día (en el gráfico o en la tabla)
 * lo pone en «El día».
 */
export function PorDia({
  periodo,
  onPeriodo,
  lista,
  hoy,
  elegido,
  onElegir,
}: {
  periodo: PeriodoDiaADia;
  onPeriodo: (p: PeriodoDiaADia) => void;
  lista: { datos: ListaDiaADia | null; error: string; recargar: () => void };
  hoy: string;
  /** El día que se mira arriba. */
  elegido: string;
  onElegir: (fecha: string) => void;
}) {
  const id = useId();
  const datos = lista.datos;
  return (
    <section aria-labelledby={`${id}-titulo`} className="card min-w-0 space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-titulo`} className="text-base font-bold text-texto">
          Por día
        </h2>
        <Chips titulo="Período" valor={periodo} opciones={PERIODOS_DIA_A_DIA} onChange={onPeriodo} envolver />
      </div>
      {lista.error && !datos ? (
        <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>
      ) : !datos ? (
        <Cargando />
      ) : (
        <>
          <BarrasEntroSalio dias={datos.dias} hoy={hoy} elegido={elegido} onElegir={onElegir} />
          <p className="text-[14px] font-semibold text-texto">{textoPromedio(datos.promedio.queda)}</p>
          <TablaDias dias={datos.dias} hoy={hoy} onElegir={onElegir} />
        </>
      )}
    </section>
  );
}

/** Día por día, del más nuevo al más viejo. Se desliza de costado si un monto muy largo no entra. */
function TablaDias({
  dias,
  hoy,
  onElegir,
}: {
  dias: readonly DiaDelNegocio[];
  hoy: string;
  onElegir: (fecha: string) => void;
}) {
  const [todos, setTodos] = useState(false);
  const filas = [...dias].reverse();
  const visibles = todos ? filas : filas.slice(0, FILAS_DE_ENTRADA);
  return (
    <div className="min-w-0">
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <caption className="sr-only">Día por día: lo que entró, lo que salió y lo que quedó</caption>
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-texto-4">
              <th scope="col" className="py-1.5 pr-2 text-left font-semibold">
                Fecha
              </th>
              <th scope="col" className="px-2 py-1.5 text-right font-semibold">
                Entró
              </th>
              <th scope="col" className="px-2 py-1.5 text-right font-semibold">
                Salió
              </th>
              <th scope="col" className="py-1.5 pl-2 text-right font-semibold">
                Quedó
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde-soft">
            {visibles.map((d) => (
              <tr key={d.fecha}>
                <th scope="row" className="py-1 pr-2 text-left font-normal">
                  <button
                    type="button"
                    onClick={() => onElegir(d.fecha)}
                    className="min-h-10 whitespace-nowrap text-left font-semibold text-texto-2 underline-offset-2 hover:underline"
                  >
                    {diaConSemana(d.fecha, hoy)}
                  </button>
                </th>
                <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-texto">{fmtPlata(d.ventas)}</td>
                <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-texto">{fmtPlata(d.salio)}</td>
                <td
                  className={`whitespace-nowrap py-1 pl-2 text-right font-semibold tabular-nums ${
                    Math.round(d.queda * 100) < 0 ? "text-danger-text" : "text-texto"
                  }`}
                >
                  {plataConSigno(d.queda)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filas.length > FILAS_DE_ENTRADA && (
        <button
          type="button"
          onClick={() => setTodos((v) => !v)}
          className="mt-1 min-h-11 text-[13px] font-semibold text-primary-700 hover:underline"
        >
          {todos ? "Ver menos" : `Ver los ${filas.length} días`}
        </button>
      )}
    </div>
  );
}
