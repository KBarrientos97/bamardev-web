import { useState } from "react";
import { dondeSeUsaRecompensa, fmtTiempoClub } from "./calculoClub";
import { billar, useBillar } from "../store";
import type { Mesa } from "../tipos";
import { useAccion } from "../useAccion";
import { ErrorAccion } from "../ui";
import SelectorMiembro from "./SelectorMiembro";

/**
 * El cliente frecuente de la mesa en el panel: su progreso y las recompensas, o
 * el botón para asociarlo si todavía no se hizo (el cliente que se acuerda del
 * club cuando ya está jugando). Sin el Club prendido no se dibuja nada, así que
 * un negocio que no lo usa ve el panel como siempre.
 */
export default function ClubEnPanel({ mesa }: { mesa: Mesa }) {
  const e = useBillar();
  const accion = useAccion();
  const [eligiendo, setEligiendo] = useState(false);
  const m = mesa.sesion?.miembro ?? null;
  if (!e.club?.activo || !mesa.sesion) return null;

  const asociar = async (id: number | null) => {
    const ok = await accion.ejecutar(async () => {
      await billar.asociarMiembro(mesa.id, id);
    });
    if (ok) setEligiendo(false);
  };

  return (
    <section className="space-y-2 rounded-xl border border-borde px-4 py-3 text-[13px]">
      {m ? (
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold text-texto">★ {m.nombre}</span>
            <span className="block truncate text-[12px] text-texto-3">
              {fmtTiempoClub(m.horas)} de {fmtTiempoClub(m.metaHoras)}
              {m.recompensas.length > 0
                ? ` · ${m.recompensas.length} ${m.recompensas.length === 1 ? "recompensa" : "recompensas"}`
                : ""}
            </span>
            {m.recompensas.length > 0 && (
              <span className="block text-[12px] text-texto-3">{dondeSeUsaRecompensa(e.club.diasCanje)}</span>
            )}
          </span>
          <button
            type="button"
            disabled={accion.enviando}
            className="shrink-0 text-[12px] font-semibold text-texto-3 underline"
            onClick={() => void asociar(null)}
          >
            Quitar
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="w-full text-left font-semibold text-primary-700"
          onClick={() => setEligiendo(true)}
        >
          ¿Es del club? Asociarlo
        </button>
      )}
      <ErrorAccion texto={accion.error} />
      <SelectorMiembro abierto={eligiendo} onClose={() => setEligiendo(false)} onElegir={(x) => asociar(x.id)} />
    </section>
  );
}
