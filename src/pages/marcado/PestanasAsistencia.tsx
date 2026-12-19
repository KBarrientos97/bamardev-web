import { NavLink } from "react-router-dom";
import { RUTA_ASISTENCIA_PERSONA } from "../../lib/marcado/asistencia";

/**
 * «Hoy» y «Por persona»: las dos miradas de la asistencia, una al lado de la
 * otra (17-dic-2026). Las dos piden lo mismo (`marcado.ver`).
 */
export default function PestanasAsistencia() {
  const clase = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
      isActive ? "bg-white text-texto shadow-sm" : "text-texto-3 hover:text-texto"
    }`;
  return (
    <nav aria-label="Asistencia" className="inline-flex gap-1 rounded-xl bg-slate-100 p-1">
      <NavLink to="/asistencia" end className={clase}>
        Del día
      </NavLink>
      <NavLink to={RUTA_ASISTENCIA_PERSONA} className={clase}>
        Por persona
      </NavLink>
    </nav>
  );
}
