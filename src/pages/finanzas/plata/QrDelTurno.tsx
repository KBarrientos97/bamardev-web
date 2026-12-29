import { fmtMoney } from "../../../lib/format";
import { Chip } from "./Chip";

/**
 * Al cuadrar el QR con la caja abierta: lo cobrado en el turno entra al cerrar
 * (el cajero lo pasa todo junto). Si ya está en el banco se dice acá, y al
 * cerrar no se suma otra vez.
 */
export function QrDelTurno({
  monto,
  yaEstan,
  onCambio,
}: {
  monto: number;
  yaEstan: boolean;
  onCambio: (ya: boolean) => void;
}) {
  return (
    <div className="rounded-xl bg-slate-100 px-3.5 py-3">
      <p id="plata-qr-turno" className="text-[13px] text-texto-2">
        El turno abierto lleva <strong className="text-texto">{fmtMoney(monto)}</strong> por QR. ¿Ya están en tu banco?
      </p>
      <div role="group" aria-labelledby="plata-qr-turno" className="mt-2 flex flex-wrap gap-2">
        <Chip activo={!yaEstan} onClick={() => onCambio(false)}>
          Todavía no: entran al cerrar
        </Chip>
        <Chip activo={yaEstan} onClick={() => onCambio(true)}>
          Sí, ya están
        </Chip>
      </div>
    </div>
  );
}
