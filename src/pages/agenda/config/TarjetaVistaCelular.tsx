import { useState } from "react";
import { ErrorMsg } from "../../../components/ui";
import { apiConfigAgenda } from "../../../lib/agenda/apiConfigAgenda";
import { olvidarModos } from "../../../lib/agenda/modoAgenda";
import type { VistaCelular } from "../../../lib/agenda/tiposAgenda";
import { useApi } from "../../../lib/useApi";

const OPCIONES: [VistaCelular, string, string][] = [
  ["TARJETAS", "Tarjetas", "Las citas del día en orden, con «Cobrar» y «No vino» a un toque."],
  ["CALENDARIO", "Calendario", "La grilla por horas, de un profesional a la vez."],
];

/** Configuración de la agenda › Reglas: cómo se ve la agenda en el celular (12-dic). */
export default function TarjetaVistaCelular() {
  const estado = useApi(
    () =>
      Promise.resolve()
        .then(() => apiConfigAgenda.vistaCelular())
        .catch(() => null),
    [],
  );
  const [elegida, setElegida] = useState<VistaCelular | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  // Un backend anterior no manda la regla: no se ofrece algo que no se guarda.
  const guardada = estado.datos?.vistaCelular;
  if (!guardada) return null;
  const actual = elegida ?? guardada;

  const cambiar = async (nueva: VistaCelular) => {
    if (nueva === actual || guardando) return;
    const antes = elegida;
    setError("");
    setElegida(nueva);
    setGuardando(true);
    try {
      await apiConfigAgenda.guardarVistaCelular(nueva);
      // La agenda recordaba la vista por sucursal: que la vuelva a pedir.
      olvidarModos();
    } catch (e) {
      setElegida(antes);
      setError(e instanceof Error && e.message ? e.message : "No se pudo cambiar la vista");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section className="card space-y-2.5 p-4 sm:p-5" aria-labelledby="vista-celular">
      <div>
        <h2 id="vista-celular" className="text-[15px] font-bold text-texto">
          La agenda en el celular
        </h2>
        <p className="mt-0.5 text-[13px] text-texto-3">En la computadora no cambia nada.</p>
      </div>
      <ErrorMsg>{error}</ErrorMsg>
      <div role="radiogroup" aria-labelledby="vista-celular" className="flex flex-wrap gap-2">
        {OPCIONES.map(([v, titulo, texto]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={actual === v}
            disabled={guardando}
            onClick={() => void cambiar(v)}
            className={`flex-1 basis-56 rounded-xl border p-3 text-left transition-colors disabled:opacity-70 ${
              actual === v ? "border-primary bg-primary-50" : "border-borde bg-white hover:bg-muted"
            }`}
          >
            <span className={`block text-sm font-bold ${actual === v ? "text-primary-700" : "text-texto"}`}>{titulo}</span>
            <span className="mt-0.5 block text-[12px] text-texto-3">{texto}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
