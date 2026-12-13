import { Input } from "../../components/ui";
import { LARGO_NOMBRE } from "./DividirCuenta.datos";

/**
 * «¿Quién paga?» al registrar un cobro parcial o un adelanto. El nombre sólo
 * se podía poner desde Dividir (el probador, 12-dic) y quedaba en el pago para
 * saber quién puso qué. Es opcional y arranca VACÍO; sin `autoFocus`: con el
 * dedo, un campo que toma el foco solo levanta el teclado sobre el monto.
 */
export function CampoQuienPaga({ valor, onCambiar }: { valor: string; onCambiar: (v: string) => void }) {
  return (
    <label className="mt-4 block">
      <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">¿Quién paga? (opcional)</span>
      <Input value={valor} maxLength={LARGO_NOMBRE} onChange={(ev) => onCambiar(ev.target.value)} placeholder="Ej. Juan" />
    </label>
  );
}
