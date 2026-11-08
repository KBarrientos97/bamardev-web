import { useEffect, useState } from "react";
import { useAuth } from "../../store/AuthContext";
import { apiMarcado, equipoGuardado, nuevoPedidoId } from "../../lib/marcado/apiMarcado";

/**
 * «Marcar también mi salida» en el cierre de caja (PLAN-MARCADO-QR §0.8): en
 * la PC registrada de la recepción, quien cierra la caja marca su salida en el
 * mismo paso. Aparece ya tildado, y sólo si le toca la salida.
 *
 * La marca va DESPUÉS de cerrar la caja y aparte: si fallara (sin red un
 * segundo), la caja ya quedó cerrada, que es lo que no se puede perder. La
 * salida se marca después desde «Marcar asistencia».
 */
export function useSalidaAlCerrar() {
  const { puede } = useAuth();
  const conEquipo = !!equipoGuardado.leer()?.permiteMarcar;
  const habilitado = puede("marcar") && conEquipo;
  const [visible, setVisible] = useState(false);
  const [marcar, setMarcar] = useState(true);

  useEffect(() => {
    if (!habilitado) return;
    let vivo = true;
    apiMarcado
      .yo()
      .then((yo) => {
        if (vivo) setVisible(!!yo.equipo && yo.toca === "SALIDA");
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [habilitado]);

  /** Después de cerrar la caja: la salida, si quedó tildado. Nunca tira. */
  const alCerrar = async (): Promise<string | null> => {
    if (!visible || !marcar) return null;
    try {
      const r = await apiMarcado.marcarDesdeEquipo({ clienteRequestId: nuevoPedidoId(), confirmarSalida: true });
      return r.mensaje;
    } catch {
      return null;
    }
  };

  return { visible, marcar, setMarcar, alCerrar };
}

export function CasillaSalida({ marcar, onCambiar }: { marcar: boolean; onCambiar: (v: boolean) => void }) {
  return (
    <label className="mt-3 flex cursor-pointer items-center gap-2.5 rounded-xl border border-borde px-3.5 py-3 text-[14px] font-semibold text-texto-2">
      <input
        type="checkbox"
        className="h-5 w-5 accent-[var(--color-primary-boton)]"
        checked={marcar}
        onChange={(e) => onCambiar(e.target.checked)}
      />
      Marcar también mi salida
    </label>
  );
}
