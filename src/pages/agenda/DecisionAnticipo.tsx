import { useState } from "react";
import { Boton, ErrorMsg, Input } from "../../components/ui";
import { apiAgenda, mensajeDe } from "../../lib/agenda/apiAgenda";
import { armarDecision, textoSeQueda, type OpcionAnticipo } from "../../lib/agenda/anticipoCita";
import type { Cita } from "../../lib/agenda/tiposAgenda";
import { fmtPlata } from "../../lib/format";

/**
 * Las tres opciones más el botón que las manda a `anticipo/resolver`: para un
 * anticipo que quedó en A_RESOLVER (cancelada sin elegir desde una APK vieja,
 * o cerrada «sin cargo»). Avisa con la cita ya actualizada.
 */
export function ResolverAnticipo({
  citaId,
  monto,
  onResuelto,
}: {
  citaId: number;
  monto: number;
  onResuelto: (cita: Cita) => void;
}) {
  const [opcion, setOpcion] = useState<OpcionAnticipo | null>(null);
  const [parte, setParte] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function guardar() {
    const r = armarDecision(opcion, parte, monto);
    if ("error" in r) return setError(r.error);
    setError("");
    setEnviando(true);
    try {
      onResuelto(await apiAgenda.resolverAnticipo(citaId, r.decision));
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-2">
      <DecisionAnticipo monto={monto} opcion={opcion} parte={parte} onOpcion={setOpcion} onParte={setParte} />
      <ErrorMsg>{error}</ErrorMsg>
      <Boton onClick={() => void guardar()} disabled={enviando || !opcion}>
        {enviando ? "Guardando…" : "Guardar decisión"}
      </Boton>
    </div>
  );
}

const OPCIONES: { valor: OpcionAnticipo; texto: (monto: number) => string }[] = [
  { valor: "DEVOLVER_TODO", texto: (m) => `Devolverle todo (${fmtPlata(m)})` },
  { valor: "DEVOLVER_PARTE", texto: () => "Devolverle una parte" },
  { valor: "RETENER", texto: () => "Se lo queda el negocio" },
];

/**
 * «¿Qué hacés con el anticipo de Bs 50?»: las tres salidas que tiene el
 * negocio cuando una cita con el anticipo pagado no se hace. Lo usan el
 * diálogo de cancelar, el detalle de la cita y «Anticipos por resolver».
 *
 * Arranca sin nada marcado a propósito, como el motivo de una anulación: una
 * opción elegida de antemano (sobre todo «devolver todo») se confirmaría sin
 * leerla, y es plata del cliente. Es controlado: quien lo usa guarda la opción
 * y valida con `armarDecision` antes de mandar.
 */
export default function DecisionAnticipo({
  monto,
  opcion,
  parte,
  onOpcion,
  onParte,
  conAyuda = false,
}: {
  monto: number;
  opcion: OpcionAnticipo | null;
  /** Lo tecleado en «una parte» (acepta coma). */
  parte: string;
  onOpcion: (o: OpcionAnticipo) => void;
  onParte: (texto: string) => void;
  /** La línea de «mejor reprogramá»: sólo tiene sentido al cancelar. */
  conAyuda?: boolean;
}) {
  const seQueda = opcion === "DEVOLVER_PARTE" ? textoSeQueda(parte, monto) : null;
  return (
    <fieldset className="space-y-2 rounded-xl border border-borde p-3">
      <legend className="px-1 text-[13px] font-bold text-texto">¿Qué hacés con el anticipo de {fmtPlata(monto)}?</legend>
      {OPCIONES.map((o) => (
        <label key={o.valor} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-texto-2">
          <input
            type="radio"
            name="decision-anticipo"
            checked={opcion === o.valor}
            onChange={() => onOpcion(o.valor)}
          />
          {o.texto(monto)}
        </label>
      ))}
      {opcion === "DEVOLVER_PARTE" && (
        <div className="space-y-1 pl-6">
          <Input
            type="number"
            value={parte}
            onChange={(e) => onParte(e.target.value)}
            placeholder="¿Cuánto le devolvés?"
            aria-label="Monto que se le devuelve"
          />
          {seQueda && <p className="text-[12px] text-texto-3">{seQueda}</p>}
        </div>
      )}
      {conAyuda && (
        <p className="text-[12px] text-texto-3">
          Si quiere otro día, mejor reprogramá la cita: el anticipo pasa a la nueva fecha.
        </p>
      )}
    </fieldset>
  );
}
