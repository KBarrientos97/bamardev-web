import { useEffect, useRef, useState } from "react";
import { fmtPlata } from "../../../lib/format";
import { diaConSemana, partesDelDia } from "../../../lib/diaADia/diaADia";
import type { DiaDelNegocio } from "../../../lib/diaADia/tipos";

/**
 * Lo que entró y lo que salió, día por día: dos barras por día (verde lo que
 * entró, ámbar lo que salió, los colores de «bien» y «atención» del sistema)
 * con su leyenda. `BarrasVerticales` de Reportes tiene una sola serie; ésta es
 * la misma idea con dos, sin librería.
 *
 * Cada día es un botón: pasar el mouse, tocarlo o llegar con el teclado
 * muestra arriba la plata exacta de ese día, y tocarlo lo elige (`onElegir`).
 * Con más días de los que entran (30 días en un teléfono) el gráfico se
 * desliza de costado y arranca mostrando lo más nuevo; la página no se mueve.
 * La alternativa accesible es la tabla de quien lo usa (y cada botón dice sus
 * dos montos).
 */

/** El ancho mínimo de cada día. */
const ANCHO_DIA = 30;

export function BarrasEntroSalio({
  dias,
  hoy,
  elegido = null,
  onElegir,
  alto = 168,
}: {
  /** De más viejo a más nuevo, como los manda el backend. */
  dias: readonly DiaDelNegocio[];
  hoy: string;
  /** El día que se está mirando: se marca. */
  elegido?: string | null;
  onElegir?: (fecha: string) => void;
  alto?: number;
}) {
  const [foco, setFoco] = useState<string | null>(null);
  const caja = useRef<HTMLDivElement>(null);
  const conSemana = dias.length <= 7;
  // Lo que queda para las barras, debajo van el día de la semana y el número.
  const altoBarras = alto - (conSemana ? 34 : 20);
  const max = Math.max(0, ...dias.flatMap((d) => [d.ventas, d.salio]));
  const altura = (v: number) => (max > 0 && v > 0 ? Math.max(3, Math.round((v / max) * altoBarras)) : 0);
  const visto = dias.find((d) => d.fecha === (foco ?? elegido)) ?? dias[dias.length - 1] ?? null;

  // De entrada, lo más nuevo (a la derecha), como en un diario.
  useEffect(() => {
    const el = caja.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [dias.length]);

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <ul aria-label="Leyenda" className="flex items-center gap-4 text-[12px] font-semibold text-texto-2">
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-primary" />
            Entró
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-warning" />
            Salió
          </li>
        </ul>
        {/* La lectura del día que se señala (o del elegido). Para el lector de pantalla, cada botón ya dice lo suyo. */}
        {visto && (
          <p aria-hidden="true" data-lectura className="flex flex-wrap items-center gap-x-3 text-[12px] text-texto-3">
            <span className="font-semibold text-texto-2">{diaConSemana(visto.fecha, hoy)}</span>
            <span className="inline-flex items-center gap-1">
              <span className="h-0.5 w-3 rounded-full bg-primary" />
              <b className="tabular-nums text-texto">{fmtPlata(visto.ventas)}</b> entró
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-0.5 w-3 rounded-full bg-warning" />
              <b className="tabular-nums text-texto">{fmtPlata(visto.salio)}</b> salió
            </span>
          </p>
        )}
      </div>

      <div ref={caja} className="mt-2 overflow-x-auto overscroll-x-contain pb-1">
        <div
          className="flex items-stretch"
          style={{ height: alto, minWidth: dias.length * ANCHO_DIA }}
          onPointerLeave={() => setFoco(null)}
        >
          {dias.map((d) => {
            const { semana, numero } = partesDelDia(d.fecha);
            const activo = d.fecha === elegido;
            return (
              <button
                key={d.fecha}
                type="button"
                aria-label={`${diaConSemana(d.fecha, hoy)}: entró ${fmtPlata(d.ventas)}, salió ${fmtPlata(d.salio)}`}
                // Con un día elegido (Día a día) cada columna lo elige; en el tablero sólo lleva a verlo.
                aria-pressed={onElegir && elegido != null ? activo : undefined}
                onClick={() => onElegir?.(d.fecha)}
                onPointerEnter={() => setFoco(d.fecha)}
                onFocus={() => setFoco(d.fecha)}
                onBlur={() => setFoco(null)}
                className={`flex min-w-0 flex-1 flex-col justify-end rounded-lg transition-colors ${
                  activo ? "bg-primary-50" : "hover:bg-muted"
                }`}
              >
                {/* Las dos barras: hasta 20 px de ancho, 4 px redondeadas arriba, rectas sobre la base, 2 px entre las dos. */}
                <span className="flex items-end justify-center gap-0.5 border-b border-borde" style={{ height: altoBarras }}>
                  <span className="w-[38%] max-w-5 rounded-t bg-primary" style={{ height: altura(d.ventas) }} />
                  <span className="w-[38%] max-w-5 rounded-t bg-warning" style={{ height: altura(d.salio) }} />
                </span>
                <span className="mt-1 text-center text-[10.5px] leading-tight text-texto-3">
                  {conSemana && <span className="block">{semana}</span>}
                  <span className={`block ${activo ? "font-bold text-texto" : ""}`}>{numero}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
