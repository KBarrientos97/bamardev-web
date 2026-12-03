import { Icon } from "../../../components/Icon";
import { diaConSemana, sumarDias } from "../../../lib/diaADia/diaADia";

/**
 * «‹ mié 2 dic › Hoy»: el día que se mira. La flecha de adelante se apaga en
 * hoy (no hay días futuros) y «Hoy» vuelve de una. `onCambiar(null)` es hoy:
 * así la pantalla le pide al backend «hoy» sin adivinar la fecha del equipo.
 */
export function NavegadorDia({
  dia,
  hoy,
  onCambiar,
}: {
  /** El día que se está mirando. */
  dia: string;
  hoy: string;
  onCambiar: (dia: string | null) => void;
}) {
  const esHoy = dia >= hoy;
  const flecha =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-borde bg-white text-texto-2 transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white";
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="Día anterior" className={flecha} onClick={() => onCambiar(sumarDias(dia, -1))}>
        <Icon name="chevronLeft" size={18} />
      </button>
      <p aria-live="polite" className="min-w-0 flex-1 text-center text-base font-bold text-texto">
        {diaConSemana(dia, hoy)}
      </p>
      <button
        type="button"
        aria-label="Día siguiente"
        className={flecha}
        disabled={esHoy}
        onClick={() => {
          const siguiente = sumarDias(dia, 1);
          onCambiar(siguiente >= hoy ? null : siguiente);
        }}
      >
        <Icon name="chevronRight" size={18} />
      </button>
      <button
        type="button"
        aria-pressed={esHoy}
        onClick={() => onCambiar(null)}
        className={`min-h-11 shrink-0 rounded-full px-4 text-[13px] font-semibold transition-colors ${
          esHoy ? "bg-primary-boton text-white" : "border border-borde bg-white text-texto-2 hover:bg-muted"
        }`}
      >
        Hoy
      </button>
    </div>
  );
}
