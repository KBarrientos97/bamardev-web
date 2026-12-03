import { useId, useState } from "react";
import { Chips } from "../../../components/filtros";
import { Cargando, ErrorMsg } from "../../../components/ui";
import { fmtPlata } from "../../../lib/format";
import {
  PERIODOS_DIA_A_DIA,
  diaConSemana,
  diaConSemanaEnPartes,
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
 * lo pone en «El día». Hoy es el que vino con la lista (el del negocio).
 */
export function PorDia({
  periodo,
  onPeriodo,
  lista,
  elegido,
  onElegir,
}: {
  periodo: PeriodoDiaADia;
  onPeriodo: (p: PeriodoDiaADia) => void;
  lista: { datos: ListaDiaADia | null; error: string; recargar: () => void };
  /** El día que se mira arriba; null mientras no se sabe hoy. */
  elegido: string | null;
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
        <Chips titulo="Período" valor={periodo} opciones={PERIODOS_DIA_A_DIA} onChange={onPeriodo} envolver grande />
      </div>
      {lista.error && !datos ? (
        <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>
      ) : !datos ? (
        <Cargando />
      ) : (
        <>
          <BarrasEntroSalio dias={datos.dias} hoy={datos.hoy} elegido={elegido} onElegir={onElegir} />
          <p className="text-[14px] font-semibold text-texto">{textoPromedio(datos.promedio.queda)}</p>
          <TablaDias dias={datos.dias} hoy={datos.hoy} onElegir={onElegir} />
        </>
      )}
    </section>
  );
}

/**
 * Las clases de la tabla en el teléfono (2-dic): a 360 px tiene que entrar
 * ENTERA, sin deslizarse de costado, también con montos como «−Bs 12.345».
 * Letra y rellenos más chicos, la fecha corta («mié 2») y números tabulares;
 * si aun así un monto no entra, se parte entre «Bs» y el número (el renglón
 * pasa a dos líneas) en vez de cortarse. Desde 640 px, como siempre.
 */
const TABLA_DIAS = {
  tabla: "w-full text-[13px] max-sm:text-[12px]",
  titulo: "py-1.5 text-[11px] font-semibold uppercase tracking-wide max-sm:text-[10px] max-sm:tracking-normal",
  /** Un monto: a la derecha, tabular; en el teléfono puede partirse en dos líneas. */
  monto: "whitespace-nowrap py-1 text-right tabular-nums max-sm:whitespace-normal",
  /** El aire entre columnas: la mitad en el teléfono. */
  entre: "px-2 max-sm:px-1",
  primera: "pr-2 max-sm:pr-1",
  ultima: "pl-2 max-sm:pl-1",
} as const;

/** Día por día, del más nuevo al más viejo. */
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
  const t = TABLA_DIAS;
  return (
    <div className="min-w-0">
      <div className="overflow-x-auto">
        <table className={t.tabla}>
          <caption className="sr-only">Día por día: lo que entró, lo que salió y lo que quedó</caption>
          <thead>
            <tr className="text-texto-4">
              <th scope="col" className={`${t.titulo} ${t.primera} text-left`}>
                Fecha
              </th>
              <th scope="col" className={`${t.titulo} ${t.entre} text-right`}>
                Entró
              </th>
              <th scope="col" className={`${t.titulo} ${t.entre} text-right`}>
                Salió
              </th>
              <th scope="col" className={`${t.titulo} ${t.ultima} text-right`}>
                Quedó
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde-soft">
            {visibles.map((d) => {
              const fecha = diaConSemanaEnPartes(d.fecha, hoy);
              return (
                <tr key={d.fecha}>
                  <th scope="row" className={`py-1 ${t.primera} text-left font-normal`}>
                    <button
                      type="button"
                      onClick={() => onElegir(d.fecha)}
                      // El nombre, con el mes aunque en el teléfono se lea «mié 2».
                      aria-label={diaConSemana(d.fecha, hoy)}
                      className="min-h-10 whitespace-nowrap text-left font-semibold text-texto-2 underline-offset-2 hover:underline"
                    >
                      {fecha.corta}
                      {fecha.resto && <span className="max-sm:hidden">{fecha.resto}</span>}
                    </button>
                  </th>
                  <td className={`${t.monto} ${t.entre} text-texto`}>{fmtPlata(d.ventas)}</td>
                  <td className={`${t.monto} ${t.entre} text-texto`}>{fmtPlata(d.salio)}</td>
                  <td
                    className={`${t.monto} ${t.ultima} font-semibold ${
                      Math.round(d.queda * 100) < 0 ? "text-danger-text" : "text-texto"
                    }`}
                  >
                    {plataConSigno(d.queda)}
                  </td>
                </tr>
              );
            })}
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
