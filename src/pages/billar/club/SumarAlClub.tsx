import { useState } from "react";
import { billar } from "../store";
import type { MiembroDeMesa } from "../tipos";
import { useAccion } from "../useAccion";
import { ErrorAccion, Rotulo } from "../ui";
import SelectorMiembro from "./SelectorMiembro";

/**
 * En la pantalla de cobrar, la mesa que no tiene cliente del club: el cliente
 * que se acuerda del club recién al pagar. Antes sólo se podía asociar al abrir
 * o desde el panel, y en el cobro no había nada: esas horas se perdían o el
 * cajero tenía que volver al tablero (Kevin, 13-dic).
 *
 * Asociarlo acá deja la venta igual: las horas se suman al cobrar y, si ya
 * tiene recompensas, aparece el bloque para usarlas en este mismo cobro.
 */
export default function SumarAlClub({
  mesaId,
  deshabilitado,
  onAsociado,
}: {
  mesaId: number;
  deshabilitado?: boolean;
  onAsociado: (m: MiembroDeMesa | null) => void;
}) {
  const accion = useAccion();
  const [eligiendo, setEligiendo] = useState(false);

  const asociar = async (miembroId: number) => {
    await accion.ejecutar(async () => {
      const mesa = await billar.asociarMiembro(mesaId, miembroId);
      onAsociado(mesa.sesion?.miembro ?? null);
    });
    // Se cierra salga bien o mal: el error tiene que quedar a la vista en la
    // pantalla de cobro, no debajo del diálogo de búsqueda.
    setEligiendo(false);
  };

  return (
    <div className="border-t border-borde-soft pt-4" data-testid="sumar-al-club">
      <Rotulo icono="userHeart">Club de jugadores</Rotulo>
      <button
        type="button"
        disabled={deshabilitado || accion.enviando}
        className="mt-2 w-full rounded-xl border border-dashed border-borde px-3.5 py-2.5 text-left hover:bg-muted disabled:opacity-50"
        onClick={() => setEligiendo(true)}
      >
        <span className="block font-semibold text-primary-700">
          {accion.enviando ? "Asociando…" : "¿Es del club? Buscar o registrar"}
        </span>
        <span className="block text-[12px] text-texto-3">Las horas de esta mesa se suman a su cuenta.</span>
      </button>
      <ErrorAccion texto={accion.error} />
      <SelectorMiembro abierto={eligiendo} onClose={() => setEligiendo(false)} onElegir={(m) => asociar(m.id)} />
    </div>
  );
}
