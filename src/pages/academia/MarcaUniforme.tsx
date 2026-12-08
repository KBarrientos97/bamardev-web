import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import { apiAcademia } from "../../lib/academia/apiAcademia";
import { mensajeDelBackend } from "../../lib/academia/errores";
import { tienePermiso } from "../../lib/permisos";
import { useAuth } from "../../store/AuthContext";

/**
 * «Uniforme» sí o no, a un toque (3-dic): en la lista del docente, en el grupo
 * del calendario y en la ficha. Se guarda al tocar, sin esperar a ningún
 * «Guardar»; marcado por error, se toca otra vez.
 */
export default function MarcaUniforme({
  alumnoId,
  nombre,
  tiene,
  onCambio,
  onError,
  className = "",
}: {
  alumnoId: number;
  nombre: string;
  tiene: boolean;
  onCambio?: (tiene: boolean) => void;
  onError: (mensaje: string) => void;
  className?: string;
}) {
  const [valor, setValor] = useState(tiene);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => setValor(tiene), [alumnoId, tiene]);
  // Lo marca quien pasa lista o quien inscribe (lo mismo que pide el backend).
  const { usuario } = useAuth();
  const marca = tienePermiso(usuario, "asistencia.registrar") || tienePermiso(usuario, "academia.inscribir");

  async function alternar() {
    const nuevo = !valor;
    setValor(nuevo);
    setGuardando(true);
    onError("");
    try {
      await apiAcademia.marcarUniforme(alumnoId, nuevo);
      onCambio?.(nuevo);
    } catch (e) {
      setValor(!nuevo);
      onError(mensajeDelBackend(e, "No se pudo guardar el uniforme"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <button
      type="button"
      aria-pressed={valor}
      aria-label={`Uniforme de ${nombre}`}
      title={valor ? "Tiene uniforme" : "Sin uniforme"}
      hidden={!marca && !valor}
      disabled={guardando || !marca}
      onClick={() => void alternar()}
      className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-semibold transition-colors disabled:opacity-60 sm:min-h-9 ${
        valor ? "border-primary-200 bg-primary-50 text-primary-700" : "border-dashed border-borde bg-white text-texto-3 hover:bg-muted"
      } ${className}`}
    >
      <Icon name={valor ? "check" : "plus"} size={14} />
      Uniforme
    </button>
  );
}
