import { Fragment, type ReactNode } from "react";
import { Icon } from "../../components/Icon";
import {
  capitalizar,
  diaCorto,
  fechaLarga,
  fechaNegocio,
  horaNegocio,
  inicioDeTira,
  sumarDias,
} from "../../lib/agenda/horaAgenda";
import type { Cita } from "../../lib/agenda/tiposAgenda";

/**
 * La agenda en el celular (pedido del dueño, 12-dic): el día arriba con los
 * próximos 7 para saltar, un botón por profesional y «Nueva cita» flotando al
 * alcance del pulgar. Debajo van las tarjetas o la grilla de UN profesional,
 * según la regla `vistaCelular` del negocio.
 */

export function CabeceraCelular({
  fecha,
  cantidad,
  onFecha,
  acciones,
}: {
  fecha: string;
  /** Citas del día; null mientras carga. */
  cantidad: number | null;
  onFecha: (f: string) => void;
  /** Pendientes, filtros, cupo y campana. */
  acciones: ReactNode;
}) {
  const hoy = fechaNegocio();
  const inicio = inicioDeTira(fecha, hoy);
  const flecha = (dir: -1 | 1) => (
    <button
      type="button"
      aria-label={dir < 0 ? "Semana anterior" : "Semana siguiente"}
      onClick={() => onFecha(sumarDias(fecha, dir * 7))}
      className="flex h-11 w-6 shrink-0 items-center justify-center text-texto-3"
    >
      <Icon name={dir < 0 ? "chevronLeft" : "chevronRight"} size={18} />
    </button>
  );
  return (
    <header className="sticky top-0 z-30 border-b border-borde bg-white px-3 pb-2 pt-2.5">
      <h1 className="sr-only">Agenda</h1>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-texto">{capitalizar(fechaLarga(fecha))}</p>
          <p className="text-[12px] text-texto-3">
            {cantidad === null ? "Cargando…" : `${cantidad} ${cantidad === 1 ? "cita" : "citas"}`}
            {fecha !== hoy && (
              <button type="button" onClick={() => onFecha(hoy)} className="ml-2 font-semibold text-primary-700">
                Ir a hoy
              </button>
            )}
          </p>
        </div>
        {acciones}
      </div>
      <nav aria-label="Elegir el día" className="mt-2 flex items-center gap-0.5">
        {flecha(-1)}
        {Array.from({ length: 7 }, (_, i) => sumarDias(inicio, i)).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={f === fecha}
            aria-label={capitalizar(fechaLarga(f))}
            onClick={() => onFecha(f)}
            className={`flex min-w-0 flex-1 flex-col items-center rounded-2xl py-1.5 ${
              f === fecha ? "bg-primary-boton text-white" : f === hoy ? "bg-primary-50 text-primary-700" : "text-texto-2"
            }`}
          >
            <span className="text-[10px] font-semibold uppercase">{diaCorto(f)}</span>
            <span className="text-[15px] font-bold leading-tight">{Number(f.slice(8))}</span>
          </button>
        ))}
        {flecha(1)}
      </nav>
    </header>
  );
}

export function ChipsProfesionales({
  etiqueta,
  opciones,
  elegido,
  onElegir,
}: {
  etiqueta: string;
  /** id null = «Todos». */
  opciones: { id: number | null; nombre: string; citas: number }[];
  elegido: number | null;
  onElegir: (id: number | null) => void;
}) {
  return (
    <div role="group" aria-label={etiqueta} className="flex shrink-0 gap-2 overflow-x-auto px-3 pt-2.5">
      {opciones.map((o) => (
        <button
          key={o.id ?? "todos"}
          type="button"
          aria-pressed={elegido === o.id}
          onClick={() => onElegir(o.id)}
          className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-2 text-[13px] font-semibold ${
            elegido === o.id
              ? "border-primary-boton bg-primary-boton text-white"
              : "border-borde bg-white text-texto-2"
          }`}
        >
          {o.nombre} · {o.citas}
        </button>
      ))}
    </div>
  );
}

/** Un rato libre más corto que esto no se ofrece. */
const HUECO_MINIMO_MIN = 20;

/** Los ratos libres ENTRE dos citas de un profesional, que todavía no pasaron. */
export function huecosEntre(
  citas: Cita[],
  recursoId: number,
  ahora: number = Date.now(),
): Map<number, { desde: string; hasta: string }> {
  const huecos = new Map<number, { desde: string; hasta: string }>();
  let libreDesde: string | null = null;
  for (const c of citas) {
    const suyas = c.lineas.filter((l) => l.recursoId === recursoId);
    if (suyas.length === 0) continue;
    const inicio = suyas.map((l) => l.inicio).sort()[0];
    const fin = suyas.map((l) => l.fin).sort().at(-1) as string;
    if (
      libreDesde !== null &&
      Date.parse(inicio) - Date.parse(libreDesde) >= HUECO_MINIMO_MIN * 60_000 &&
      Date.parse(inicio) > ahora
    ) {
      huecos.set(c.id, { desde: libreDesde, hasta: inicio });
    }
    if (libreDesde === null || Date.parse(fin) > Date.parse(libreDesde)) libreDesde = fin;
  }
  return huecos;
}

/** Las tarjetas del día, con el rato libre antes de la cita que lo cierra. */
export function ListaConHuecos({
  citas,
  recursoId,
  tarjeta,
  onAgendar,
}: {
  citas: Cita[];
  /** Con un profesional elegido se muestran sus ratos libres. */
  recursoId: number | null;
  tarjeta: (c: Cita) => ReactNode;
  onAgendar: (hora: string) => void;
}) {
  const huecos = recursoId === null ? null : huecosEntre(citas, recursoId);
  return (
    <>
      {citas.map((c) => {
        const hueco = huecos?.get(c.id);
        return (
          <Fragment key={c.id}>
            {hueco && (
              <button
                type="button"
                onClick={() => onAgendar(horaNegocio(hueco.desde))}
                className="flex w-full items-center justify-between rounded-2xl border border-dashed border-borde px-3.5 py-2.5 text-[13px] text-texto-3"
              >
                <span>
                  Libre {horaNegocio(hueco.desde)} – {horaNegocio(hueco.hasta)}
                </span>
                <span className="font-semibold text-primary-700">+ Agendar</span>
              </button>
            )}
            {tarjeta(c)}
          </Fragment>
        );
      })}
    </>
  );
}

export function BotonFlotanteCita({
  onClick,
  onSinCita,
  disabled,
}: {
  onClick: () => void;
  /** Con la cola activa: atender al que llegó sin turno. */
  onSinCita?: () => void;
  disabled?: boolean;
}) {
  return (
    <>
    {onSinCita && (
      <button
        type="button"
        onClick={onSinCita}
        disabled={disabled}
        className="fixed bottom-[calc(5rem+0.375rem+env(safe-area-inset-bottom))] right-[5.25rem] z-30 h-11 rounded-full border border-primary bg-white px-4 text-sm font-bold text-primary-700 shadow-lg active:scale-95 disabled:opacity-50"
      >
        Sin cita
      </button>
    )}
    <button
      type="button"
      aria-label="Nueva cita"
      onClick={onClick}
      disabled={disabled}
      className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-primary-boton text-white shadow-lg active:scale-95 disabled:opacity-50"
    >
      <Icon name="plus" size={26} />
    </button>
    </>
  );
}
