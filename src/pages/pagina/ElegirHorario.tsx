import { useEffect, useRef } from "react";
import { diasCortos, diaYMes, fechaConDia, POCOS_CUPOS } from "../../lib/academia/formato";
import type { GrupoPublico } from "../../lib/academia/tipos";
import { hoyLocal } from "./piezasInscripcion";

type Turno = "Mañana" | "Tarde" | "Noche";
const TURNOS: Turno[] = ["Mañana", "Tarde", "Noche"];

/** Cómo se le dice al horario: es lo primero que busca quien trabaja o estudia. */
const turnoDe = (horaInicio: string): Turno => (horaInicio < "12:00" ? "Mañana" : horaInicio < "18:00" ? "Tarde" : "Noche");

/** La etiqueta de los lugares: nada si sobran; ámbar si quedan pocos, rojo en los dos últimos. */
function avisoDeCupos(libres: number | null): { texto: string; clases: string } | null {
  if (libres == null || libres > POCOS_CUPOS) return null;
  if (libres <= 0) return { texto: "Lleno", clases: "bg-[#6B7280] text-white" };
  if (libres === 1) return { texto: "Último cupo", clases: "bg-[#DC2626] text-white" };
  return { texto: `Quedan ${libres}`, clases: libres === 2 ? "bg-[#DC2626] text-white" : "bg-[#F59E0B] text-[#422006]" };
}

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
/** En la ficha de una fecha: "Sábado", o "Lu·Mi·Vi" bien junto. */
const diasDeFicha = (dias: number[]) => (dias.length === 1 ? DIAS[dias[0]] : diasCortos(dias).split(" · ").join("·"));

/** "lunes 11 de enero": el año no hace falta al lado del cuadrito. */
const sinAno = (iso: string) => fechaConDia(iso, new Date(Number(iso.slice(0, 4)), 5, 1));

function juntar<T>(lista: T[], clave: (x: T) => string): T[][] {
  const m = new Map<string, T[]>();
  for (const x of lista) m.set(clave(x), [...(m.get(clave(x)) ?? []), x]);
  return [...m.values()];
}

/**
 * Los horarios (29-nov, boceto «opción 2» elegido por el dueño; el anterior
 * ocupaba demasiado con varias fechas): arriba una ficha por fecha de inicio y
 * abajo sólo las horas de la elegida, en mañana, tarde y noche. La fecha que se
 * ve es la del grupo elegido, así nunca queda elegido uno que no está a la
 * vista. La sede sólo se escribe si la academia tiene más de una.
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
  const fechas = juntar(grupos, (g) => `${g.fechaInicio}:${g.dias.join("")}:${conSede ? g.sede.id : ""}`).sort((a, b) => a[0].fechaInicio.localeCompare(b[0].fechaInicio));
  const actual = grupos.find((g) => g.id === elegido);
  const vista = fechas.find((f) => f.some((g) => g.id === elegido)) ?? fechas[0];

  // Con muchas fechas la fila se desliza: la elegida tiene que quedar a la vista.
  const fila = useRef<HTMLDivElement>(null);
  const claveVista = vista?.[0].id;
  useEffect(() => {
    const caja = fila.current;
    const ficha = caja?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (caja && ficha) caja.scrollLeft = ficha.offsetLeft - (caja.clientWidth - ficha.offsetWidth) / 2;
  }, [claveVista]);

  /** Al cambiar de fecha se conserva la hora si está libre; si no, la primera libre. */
  function elegirFecha(lista: GrupoPublico[]) {
    const orden = [...lista].sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
    const libres = orden.filter((g) => g.cuposLibres !== 0);
    onElegir((libres.find((g) => g.horaInicio === actual?.horaInicio) ?? libres[0] ?? orden[0]).id);
  }

  if (!vista) return null;
  const g0 = vista[0];
  return (
    <div className="space-y-3">
      <div ref={fila} role="group" aria-label="Fecha de inicio" className="relative flex gap-2 overflow-x-auto pb-0.5">
        {fechas.map((lista) => {
          const f = lista[0];
          const fecha = diaYMes(f.fechaInicio);
          const on = f.id === g0.id;
          const llena = lista.every((g) => g.cuposLibres === 0);
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={on}
              aria-label={`${sinAno(f.fechaInicio)}, ${diasCortos(f.dias)}${conSede ? `, Sede ${f.sede.nombre}` : ""}${llena ? ", lleno" : ""}`}
              onClick={() => {
                if (!on) elegirFecha(lista);
              }}
              className={`flex flex-col items-center rounded-xl border-[1.5px] px-1 py-1.5 text-center leading-tight ${llena ? "border-dashed" : ""}`}
              style={{
                // Con más de tres se asoma la cuarta: se nota que hay más.
                flex: fechas.length > 3 ? "0 0 29%" : "1 1 0",
                ...(on
                  ? { background: color, borderColor: color, color: "#ffffff" }
                  : { background: llena ? "#F3F4F6" : "#ffffff", borderColor: "#D1D5DB", color: llena ? "#9CA3AF" : "#111827" }),
              }}
            >
              <span className={`text-[11px] font-bold ${on ? "" : "text-[#6B7280]"}`}>{fecha?.mes}</span>
              <span className="text-[19px] font-extrabold">{fecha?.dia}</span>
              <span className="mt-0.5 text-[11.5px]">{diasDeFicha(f.dias)}</span>
              {conSede && <span className="text-[11px] opacity-80">Sede {f.sede.nombre}</span>}
              {llena && <span className="text-[10px] font-bold">Lleno</span>}
            </button>
          );
        })}
      </div>

      <p className="text-[13px] text-[#6B7280]">
        {/* Que ya arrancó hay que decirlo: en la ficha sólo se ve la fecha. */}
        {g0.fechaInicio <= hoy ? `Empezó el ${sinAno(g0.fechaInicio)}. ` : ""}Elegí la hora:
      </p>

      <div role="radiogroup" aria-label="Elegí tu horario" className="space-y-2.5">
        {TURNOS.map((turno) => {
          const delTurno = vista.filter((g) => turnoDe(g.horaInicio) === turno);
          if (!delTurno.length) return null;
          return (
            <div key={turno} className="flex items-start gap-2">
              <span className="w-[54px] shrink-0 pt-3.5 text-[12px] font-bold text-[#6B7280]">{turno}</span>
              <div className="grid flex-1 grid-cols-2 gap-2">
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
                      className={`relative flex h-11 items-center justify-center gap-1 whitespace-nowrap rounded-[10px] border-[1.5px] ${lleno ? "cursor-not-allowed border-dashed" : ""}`}
                      style={
                        on
                          ? { background: color, borderColor: color, color: "#ffffff" }
                          : { background: lleno ? "#F3F4F6" : "#ffffff", borderColor: "#D1D5DB", color: lleno ? "#9CA3AF" : "#111827" }
                      }
                    >
                      <span className="text-[15px] font-bold">{g.horaInicio}</span>
                      <span className={`text-[12px] ${on ? "text-white/80" : lleno ? "text-[#9CA3AF]" : "text-[#6B7280]"}`}>a {g.horaFin}</span>
                      {aviso && (
                        <span className={`absolute -right-1 -top-2 whitespace-nowrap rounded-full border-2 border-white px-1.5 text-[10px] font-bold leading-[15px] ${aviso.clases}`}>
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
    </div>
  );
}
