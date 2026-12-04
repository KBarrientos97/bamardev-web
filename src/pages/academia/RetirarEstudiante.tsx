import { useState } from "react";
import { MOTIVOS_RETIRO } from "../../lib/academia/vista";
import PedirMotivo from "../agenda/PedirMotivo";

/**
 * Retirar, con la pregunta de qué pasa con lo vencido (3-dic): por defecto se
 * cierra (no se le va a cobrar a quien ya no viene); desmarcado, queda debiendo
 * como antes. Las cuotas futuras se anulan siempre.
 */
export default function RetirarEstudiante({
  nombre,
  congelado = false,
  onCancelar,
  onConfirmar,
}: {
  nombre: string;
  congelado?: boolean;
  onCancelar: () => void;
  onConfirmar: (motivo: string, cerrarVencidas: boolean) => Promise<void> | void;
}) {
  const [cerrar, setCerrar] = useState(true);
  return (
    <PedirMotivo
      titulo={`Retirar a ${nombre}`}
      texto={congelado ? "Está congelado: lo que venció desde que se congeló se anula." : "Las cuotas que todavía no vencieron se anulan."}
      motivos={MOTIVOS_RETIRO}
      etiquetaOk="Retirar"
      peligroso
      faltaMotivo="Elegí el motivo: queda anotado en la ficha."
      onCancelar={onCancelar}
      onConfirmar={(motivo) => onConfirmar(motivo, cerrar)}
    >
      <label className="flex items-start gap-2.5 rounded-xl border border-borde-soft p-3">
        <input type="checkbox" checked={cerrar} onChange={(e) => setCerrar(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-primary)]" />
        <span className="text-sm text-texto-2">
          Cerrar también lo vencido sin pagar
          <span className="block text-[12px] text-texto-4">Desmarcado, queda debiendo y sigue en Cobranza. Una cuota con algún abono se sigue debiendo.</span>
        </span>
      </label>
    </PedirMotivo>
  );
}
