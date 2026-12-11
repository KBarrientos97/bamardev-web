import { useRef, useState } from "react";
import { Boton, Campo, ErrorMsg, Input, Modal } from "../../../components/ui";
import { MAX_MOTIVO_ANULACION } from "../../../lib/comidaPersonal/comidaPersonal";

/**
 * «Anular» una comida del personal: todo vuelve al stock y queda dicho por qué
 * (CONTRATO-comida-personal §1.3: el motivo es obligatorio, hasta 200). El campo
 * arranca vacío y sin foco solo (con el dedo el teclado taparía la pregunta);
 * un solo toque en «Anular»: se apaga en vuelo.
 */
export default function AnularComida({
  titulo,
  onAnular,
  onCancel,
}: {
  titulo: string;
  /** Hace la llamada; si falla, tira el mensaje y el diálogo lo muestra sin cerrarse. */
  onAnular: (motivo: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [anulando, setAnulando] = useState(false);
  const enVuelo = useRef(false);
  const listo = motivo.trim() !== "";

  async function anular() {
    if (enVuelo.current || !listo) return;
    enVuelo.current = true;
    setAnulando(true);
    setError("");
    try {
      await onAnular(motivo.trim());
    } catch (e) {
      // El del backend tal cual («Esta comida ya está anulada»).
      setError(e instanceof Error ? e.message : "No se pudo anular la comida.");
      enVuelo.current = false;
    } finally {
      setAnulando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo={titulo}
      subtitulo="Todo vuelve al stock. Contá por qué se anula."
      ancho="max-w-md"
      cerrarAlClicAfuera={false}
      onClose={() => {
        if (!anulando) onCancel();
      }}
      acciones={
        <>
          <Boton variante="ghost" className="min-h-11" onClick={onCancel} disabled={anulando}>
            Cancelar
          </Boton>
          <Boton className="min-h-11" onClick={() => void anular()} disabled={anulando || !listo}>
            {anulando ? "Anulando…" : "Anular"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        <Campo label="Motivo">
          <Input value={motivo} maxLength={MAX_MOTIVO_ANULACION} onChange={(e) => setMotivo(e.target.value)} />
        </Campo>
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}
