import type { ReactNode } from "react";
import { diasCortos, diaYMes, fechaConDia } from "../../lib/academia/formato";
import type { GrupoPublico } from "../../lib/academia/tipos";
import { hoyLocal } from "./piezasInscripcion";

type Turno = "Mañana" | "Tarde" | "Noche";
const TURNOS: Turno[] = ["Mañana", "Tarde", "Noche"];

/** Cómo se le dice al horario: es lo primero que busca quien trabaja o estudia. */
const turnoDe = (horaInicio: string): Turno => (horaInicio < "12:00" ? "Mañana" : horaInicio < "18:00" ? "Tarde" : "Noche");

const DIBUJOS: Record<Turno, ReactNode> = {
  Mañana: <path d="M12 3v5M5 11l2 2M19 11l-2 2M3 18h2M19 18h2M8 18a4 4 0 0 1 8 0M3 22h18M9 6l3-3 3 3" />,
  Tarde: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19" />
    </>
  ),
  Noche: <path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z" />,
};

/** Desde cuántos lugares se avisa (pedido del dueño, 28-nov). */
const POCOS = 5;

/** La etiqueta de los lugares: nada si sobran; ámbar si quedan pocos, rojo en los dos últimos. */
function avisoDeCupos(libres: number | null): { texto: string; clases: string } | null {
  if (libres == null || libres > POCOS) return null;
  if (libres <= 0) return { texto: "Lleno", clases: "bg-[#6B7280] text-white" };
  if (libres === 1) return { texto: "Último cupo", clases: "bg-[#DC2626] text-white" };
  return { texto: `Quedan ${libres}`, clases: libres === 2 ? "bg-[#DC2626] text-white" : "bg-[#F59E0B] text-[#422006]" };
}

/** "lunes 11 de enero": el año no hace falta al lado del cuadrito. */
const sinAno = (iso: string) => fechaConDia(iso, new Date(Number(iso.slice(0, 4)), 5, 1));

function juntar<T>(lista: T[], clave: (x: T) => string): T[][] {
  const m = new Map<string, T[]>();
  for (const x of lista) m.set(clave(x), [...(m.get(clave(x)) ?? []), x]);
  return [...m.values()];
}

/**
 * Los horarios (28-nov, boceto «2A» elegido por el dueño): la fecha de inicio y
 * los días una sola vez, en una franja con el cuadrito de la página principal,
 * y debajo las horas ordenadas en mañana, tarde y noche. Con varias fechas, un
 * bloque por cada una. La sede sólo se escribe si la academia tiene más de una.
 */
export default function ElegirHorario({
  grupos,
  elegido,
  onElegir,
  color,
  conSede,
}: {
  grupos: GrupoPublico[];
  elegido: number | null;
  onElegir: (id: number) => void;
  color: string;
  conSede: boolean;
}) {
  const hoy = hoyLocal();
  return (
    <div role="radiogroup" aria-label="Elegí tu horario" className="space-y-5">
      {juntar(grupos, (g) => `${g.fechaInicio}:${g.dias.join("")}:${conSede ? g.sede.id : ""}`).map((iguales) => {
        const g0 = iguales[0];
        const fecha = diaYMes(g0.fechaInicio);
        return (
          <section key={g0.id} aria-label={`${diasCortos(g0.dias)}, ${sinAno(g0.fechaInicio)}`}>
            <div className="flex items-center gap-3 rounded-xl p-2.5 text-white" style={{ background: color }}>
              <time dateTime={g0.fechaInicio} className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg bg-white leading-none" style={{ color }}>
                <span className="text-lg font-extrabold">{fecha?.dia}</span>
                <span className="mt-0.5 text-[10px] font-bold tracking-wide">{fecha?.mes}</span>
              </time>
              <div className="min-w-0">
                <p className="text-[17px] font-bold leading-6">{diasCortos(g0.dias)}</p>
                <p className="text-[13px] text-white/85">
                  {g0.fechaInicio <= hoy ? "Empezó" : "Empieza"} el {sinAno(g0.fechaInicio)}
                  {conSede ? ` · Sede ${g0.sede.nombre}` : ""}
                </p>
              </div>
            </div>
            <div className="mt-1.5 divide-y divide-[#EEF0F3]">
              {TURNOS.map((turno) => {
                const delTurno = iguales.filter((g) => turnoDe(g.horaInicio) === turno);
                if (!delTurno.length) return null;
                return (
                  <div key={turno} className="flex items-center gap-2.5 py-3">
                    <div className="w-[62px] shrink-0 text-center text-[12px] font-bold text-[#6B7280]">
                      <svg aria-hidden="true" width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-1">
                        {DIBUJOS[turno]}
                      </svg>
                      {turno}
                    </div>
                    <div className="grid flex-1 grid-cols-2 gap-2.5">
                      {delTurno.map((g) => {
                        const lleno = g.cuposLibres === 0;
                        const on = g.id === elegido && !lleno;
                        const aviso = avisoDeCupos(g.cuposLibres);
                        return (
                          <button
                            key={g.id}
                            type="button"
                            role="radio"
                            aria-checked={g.id === elegido}
                            aria-disabled={lleno || undefined}
                            onClick={() => {
                              if (!lleno) onElegir(g.id);
                            }}
                            className={`relative flex h-[70px] flex-col items-center justify-center rounded-xl border-[1.5px] pt-2 ${lleno ? "cursor-not-allowed border-dashed" : ""}`}
                            style={
                              on
                                ? { background: color, borderColor: color, color: "#ffffff" }
                                : { background: lleno ? "#F3F4F6" : "#ffffff", borderColor: "#D1D5DB", color: lleno ? "#9CA3AF" : "#111827" }
                            }
                          >
                            <span className="text-[19px] font-bold leading-5">{g.horaInicio}</span>
                            <span className={`mt-1 text-[11px] ${on ? "text-white/80" : lleno ? "text-[#9CA3AF]" : "text-[#6B7280]"}`}>a {g.horaFin}</span>
                            {aviso && (
                              <span className={`absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-white px-2.5 text-[11px] font-bold leading-4 ${aviso.clases}`}>
                                {aviso.texto}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
