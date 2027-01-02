import { fmtCantidad } from "../../lib/format";
import { loQueSobro, textoSobras, type SobrasAnotadas, type SobrasDeCaja } from "../../lib/sobras";
import { Icon } from "../Icon";

/**
 * El botón del cierre de caja, antes de contar el efectivo. Sin anotar lo dice en
 * tono de aviso; anotado, qué sobró. No frena el cierre: es un registro.
 */
export function BotonSobras({
  sobras,
  className = "",
  onClick,
}: {
  sobras: SobrasDeCaja;
  className?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-xl border border-borde px-3.5 py-2.5 text-left text-[13px] font-semibold text-texto-2 hover:bg-muted ${className}`}
    >
      <Icon name="cubiertos" size={17} />
      <span className="min-w-0 flex-1">
        Comida que sobró
        <span
          className={`block break-words text-[12px] ${sobras.anotado ? "font-normal text-texto-3" : "font-semibold text-warning-text"}`}
        >
          {sobras.anotado ? textoSobras(sobras.anotado.items) : "Todavía no la anotaste"}
        </span>
      </span>
      <Icon name="chevronRight" size={16} />
    </button>
  );
}

/** Lo anotado, una cosa por renglón; las que quedaron en 0 no se listan. */
export function ListaSobras({ anotado }: { anotado: SobrasAnotadas }) {
  const hubo = loQueSobro(anotado.items);
  if (hubo.length === 0) return <p className="text-sm text-texto-2">No sobró nada</p>;
  return (
    <dl className="space-y-1.5 text-sm">
      {hubo.map((i) => (
        <div key={i.nombre} className="flex justify-between gap-3 text-texto-2">
          <dt className="min-w-0 break-words">{i.nombre}</dt>
          <dd className="shrink-0 font-bold tabular-nums text-texto">{fmtCantidad(i.cantidad, 2)}</dd>
        </div>
      ))}
    </dl>
  );
}
