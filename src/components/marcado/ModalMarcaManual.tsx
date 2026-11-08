import { useEffect, useState } from "react";
import { Boton, Campo, ErrorMsg, Input, InputPassword, Modal, Select } from "../ui";
import { apiMarcado, nuevoPedidoId, type TipoMarca } from "../../lib/marcado/apiMarcado";

/**
 * Cargar una marca a mano (PLAN-MARCADO-QR M8): para el celular sin batería o
 * sin internet. Queda como MANUAL, se ve distinta en la asistencia y sale en
 * «Para revisar». Quien no tiene `marcado.corregir` (la recepción) pone el PIN
 * de un encargado: nunca un «PIN en la pantalla» (D6).
 */
export default function ModalMarcaManual({
  abierto,
  conPermiso,
  onClose,
  onListo,
}: {
  abierto: boolean;
  /** Tiene `marcado.corregir`: no hace falta el PIN. */
  conPermiso: boolean;
  onClose: () => void;
  onListo: (mensaje: string) => void;
}) {
  const [personas, setPersonas] = useState<{ id: number; nombre: string }[]>([]);
  const [personalId, setPersonalId] = useState("");
  const [tipo, setTipo] = useState<"" | TipoMarca>("");
  const [horaMarca, setHoraMarca] = useState("");
  const [motivo, setMotivo] = useState("");
  const [pin, setPin] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!abierto) return;
    setPersonalId("");
    setTipo("");
    setHoraMarca("");
    setMotivo("");
    setPin("");
    setError(null);
    apiMarcado
      .personas()
      .then(setPersonas)
      .catch((e: Error) => setError(e.message));
  }, [abierto]);

  const guardar = async () => {
    if (!personalId) {
      setError("Elegí a quién le cargás la marca.");
      return;
    }
    if (!conPermiso && !pin) {
      setError("Falta el PIN del encargado.");
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const r = await apiMarcado.manual({
        personalId: Number(personalId),
        ...(tipo ? { tipo } : {}),
        ...(horaMarca ? { hora: horaMarca } : {}),
        ...(motivo.trim() ? { motivo: motivo.trim() } : {}),
        ...(pin ? { pin } : {}),
        clienteRequestId: nuevoPedidoId(),
      });
      const nombre = personas.find((p) => String(p.id) === personalId)?.nombre ?? "";
      onListo(`${nombre}: ${r.mensaje} (a mano)`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto={abierto}
      titulo="Cargar una marca a mano"
      subtitulo="Para quien no pudo escanear. Queda marcada como manual."
      onClose={onClose}
      cerrarAlClicAfuera={false}
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose}>
            Cancelar
          </Boton>
          <Boton onClick={() => void guardar()} disabled={guardando}>
            {guardando ? "Guardando…" : "Cargar la marca"}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <Campo label="Persona">
          <Select value={personalId} onChange={(e) => setPersonalId(e.target.value)}>
            <option value="">Elegí…</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </Select>
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Qué marca" hint="Sin elegir, la que le toca.">
            <Select value={tipo} onChange={(e) => setTipo(e.target.value as "" | TipoMarca)}>
              <option value="">La que le toca</option>
              <option value="ENTRADA">Entrada</option>
              <option value="SALIDA">Salida</option>
            </Select>
          </Campo>
          <Campo label="Hora" hint="Sin hora, ahora.">
            <Input type="time" value={horaMarca} onChange={(e) => setHoraMarca(e.target.value)} />
          </Campo>
        </div>
        <Campo label="Motivo">
          <Input value={motivo} maxLength={200} placeholder="Sin batería, se olvidó el celular…" onChange={(e) => setMotivo(e.target.value)} />
        </Campo>
        {!conPermiso && (
          <Campo label="PIN del encargado" hint="El encargado lo escribe: la marca queda a su nombre.">
            <InputPassword value={pin} inputMode="numeric" autoComplete="off" onChange={(e) => setPin(e.target.value)} />
          </Campo>
        )}
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}
