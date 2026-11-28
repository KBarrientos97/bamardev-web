import { bs } from "./piezasInscripcion";
import type { Resto } from "./restos";

/** Cómo se completa una reserva: cada forma con su monto. */
export default function ListaDeRestos({ restos }: { restos: Resto[] }) {
  return (
    <ul className="divide-y divide-[#E5E7EB]">
      {restos.map((r) => (
        <li key={r.texto} className="py-1.5 first:pt-1 last:pb-0">
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-[13px] text-[#374151]">{r.texto}</span>
            <span className="whitespace-nowrap text-sm font-bold text-[#111827]">{bs(r.monto)}</span>
          </span>
          {r.nota && <span className="block text-[12px] font-semibold text-[#047857]">{r.nota}</span>}
        </li>
      ))}
    </ul>
  );
}
