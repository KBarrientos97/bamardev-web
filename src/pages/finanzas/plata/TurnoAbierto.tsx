import { Icon } from "../../../components/Icon";
import type { TurnoAbierto } from "./apiPlata";
import { textoTurno } from "./plata.datos";

/** En el celular, que «Bs» y su número no queden en renglones distintos. */
const sinCortar = (texto: string) => texto.replace(/Bs (?=\d)/g, "Bs\u00a0");

/**
 * Lo que lleva la caja abierta, en gris y sin sumar: «Entra acá cuando cierren
 * la caja» (Kevin, 27-dic). El cajero pasa los QR del turno todos juntos al
 * cerrar, así que contarlos antes hacía que el banco nunca diera.
 */
export function AvisoTurno({ turno, className = "" }: { turno: TurnoAbierto | null; className?: string }) {
  // Recién abierta, sin nada vendido, no hay de qué hablar.
  if (!turno || (turno.qr === 0 && turno.efectivo === 0)) return null;
  return (
    <p className={`flex items-start gap-2.5 bg-slate-100 px-4 py-3 text-[13px] text-texto-3 ${className}`}>
      <Icon name="clock" size={16} className="mt-0.5 shrink-0 text-texto-4" />
      <span>
        <strong className="font-semibold text-texto-2">{sinCortar(textoTurno(turno))}.</strong> Entra acá cuando cierren la caja.
      </span>
    </p>
  );
}
