import { useState } from "react";
import { Boton, Campo, Cargando, Confirmar, ErrorMsg, Modal, Select } from "../../components/ui";
import { apiAcademia, CODIGOS_ACADEMIA } from "../../lib/academia/apiAcademia";
import { mensajeDelBackend } from "../../lib/academia/errores";
import { fechaCorta, horarioGrupo, nombreDe } from "../../lib/academia/formato";
import { ApiError } from "../../lib/api";
import { useApi } from "../../lib/useApi";

/**
 * Volver de congelado: en qué grupo sigue. Lo que ya cursó queda donde fue,
 * los módulos que faltan se dictan en el grupo elegido y la deuda vuelve sin
 * vencer de antemano.
 */
export default function Descongelar({
  inscripcionId,
  nombre,
  grupoActual,
  carreraId,
  onCerrar,
  onHecho,
}: {
  inscripcionId: number;
  nombre: string;
  grupoActual: number;
  carreraId?: number;
  onCerrar: () => void;
  onHecho: (aviso: string) => void;
}) {
  const grupos = useApi(() => apiAcademia.grupos({ pageSize: 100, carreraId }).then((r) => r.items), [carreraId]);
  const opciones = (grupos.datos ?? []).filter((g) => g.estado !== "TERMINADO" && !g.cancelado);
  const [elegido, setElegido] = useState<number | null>(null);
  const grupoId = elegido ?? opciones.find((g) => g.id === grupoActual)?.id ?? null;
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [lleno, setLleno] = useState<string | null>(null);

  async function volver(sobreCupo = false) {
    if (!grupoId) return;
    setError("");
    setEnviando(true);
    try {
      await apiAcademia.descongelar(inscripcionId, { grupoId, ...(sobreCupo ? { confirmarSobreCupo: true } : {}) });
      onHecho(`${nombre} volvió a clases.`);
    } catch (e) {
      if (e instanceof ApiError && e.codigo === CODIGOS_ACADEMIA.GRUPO_LLENO) setLleno(`${e.message} ¿Vuelve igual?`);
      else setError(mensajeDelBackend(e, "No se pudo descongelar"));
    } finally {
      setEnviando(false);
    }
  }

  if (lleno) {
    return (
      <Confirmar
        abierto
        titulo="El grupo está lleno"
        texto={lleno}
        etiquetaOk="Que vuelva igual"
        onCancel={() => setLleno(null)}
        onOk={() => {
          setLleno(null);
          void volver(true);
        }}
      />
    );
  }

  return (
    <Modal
      abierto
      titulo="Descongelar"
      subtitulo={nombre}
      onClose={onCerrar}
      cerrarAlClicAfuera={false}
      acciones={
        <>
          <Boton variante="ghost" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton disabled={!grupoId || enviando} onClick={() => void volver()}>
            {enviando ? "Un momento…" : "Que vuelva a clases"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        {grupos.error && !grupos.datos ? (
          <ErrorMsg onReintentar={grupos.recargar}>{grupos.error}</ErrorMsg>
        ) : !grupos.datos ? (
          <Cargando />
        ) : (
          <Campo label="¿En qué grupo sigue?">
            <Select value={grupoId ?? ""} onChange={(e) => setElegido(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Elegí el grupo…</option>
              {opciones.map((g) => (
                <option key={g.id} value={g.id}>
                  {horarioGrupo(g)} · {nombreDe(g.sede)}
                  {g.estado === "POR_EMPEZAR" ? ` · empieza ${fechaCorta(g.fechaInicio)}` : g.materiaActual ? ` · va en M${g.materiaActual.orden}` : ""}
                  {g.id === grupoActual ? " (el que tenía)" : ""}
                </option>
              ))}
            </Select>
          </Campo>
        )}
        <p className="text-[13px] text-texto-3">
          Lo que ya cursó queda donde fue. Los módulos que le faltan los cursa en este grupo, y su deuda vuelve sin vencer de antemano. Lo pagado no cambia.
        </p>
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}
