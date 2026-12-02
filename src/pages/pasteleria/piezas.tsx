import type { ReactNode } from "react";
import { Icon } from "../../components/Icon";
import { Badge } from "../../components/ui";
import { fmtNum } from "../../lib/format";
import type { EstadoPedido, PedidoEncargo } from "../../lib/pasteleria/tipos";

/** Las piezas chicas que comparten las pantallas de la pastelería. */

const ESTADOS: Record<EstadoPedido, { texto: string; tono: "amarillo" | "verde" | "gris" | "rojo" }> = {
  PENDIENTE: { texto: "Pendiente", tono: "amarillo" },
  LISTO: { texto: "Listo", tono: "verde" },
  ENTREGADO: { texto: "Entregado", tono: "gris" },
  CANCELADO: { texto: "Cancelado", tono: "rojo" },
};

export function Estado({ estado }: { estado: EstadoPedido }) {
  const e = ESTADOS[estado] ?? { texto: estado, tono: "gris" as const };
  return <Badge tono={e.tono}>{e.texto}</Badge>;
}

/**
 * Lo que hay que hacer, en la agenda: cada torta con su tamaño y cantidad, cada
 * extra con lo que se escribió, la dedicatoria y el tema (recortado a dos
 * líneas; entero está en el detalle). Sólo `span`: va dentro de un botón.
 */
export function ResumenDelPedido({ pedido }: { pedido: PedidoEncargo }) {
  return (
    <span className="block space-y-1">
      {pedido.detalles.map((d) => (
        <span key={d.id} className="flex gap-1.5 text-sm text-texto">
          <span className="shrink-0 font-extrabold tabular-nums">
            {fmtNum(d.cantidad, Number.isInteger(d.cantidad) ? 0 : 2)}×
          </span>
          <span className="min-w-0">
            <span className="font-semibold">
              {d.precioLibre && d.nota ? d.nota : [d.producto, d.tamanoNombre].filter(Boolean).join(" · ")}
            </span>
            {d.precioLibre && d.nota && <span className="text-xs text-texto-4"> · {d.producto}</span>}
            {!d.precioLibre && d.nota && <span className="block text-xs italic text-texto-3">{d.nota}</span>}
          </span>
        </span>
      ))}
      {pedido.dedicatoria && (
        <span className="block text-[13px] text-texto-2">Dedicatoria: «{pedido.dedicatoria}»</span>
      )}
      {pedido.tema && <span className="line-clamp-2 text-[13px] text-texto-3">Tema: {pedido.tema}</span>}
    </span>
  );
}

/** La cabecera de una pantalla de paso: volver, el título y qué se está viendo. */
export function Cabecera({
  titulo,
  subtitulo,
  onAtras,
  children,
}: {
  titulo: string;
  subtitulo?: string;
  onAtras: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-borde bg-white px-4 py-3">
      <button type="button" onClick={onAtras} aria-label="Volver" className="rounded-lg p-1.5 text-texto-2 hover:bg-muted">
        <Icon name="arrowLeft" size={20} />
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="text-[15px] font-bold text-texto">{titulo}</h1>
        {subtitulo && <p className="truncate text-xs text-texto-3">{subtitulo}</p>}
      </div>
      {children}
    </div>
  );
}

/** − 2 + */
export function Contador({
  valor,
  onCambiar,
  minimo = 0,
  maximo = null,
  etiqueta,
}: {
  valor: number;
  onCambiar: (valor: number) => void;
  minimo?: number;
  maximo?: number | null;
  /** Qué se cuenta, para el lector de pantalla («Torta Oreo»). */
  etiqueta: string;
}) {
  const boton =
    "flex h-9 w-9 items-center justify-center rounded-lg border border-borde bg-white text-texto-2 transition-colors enabled:hover:border-primary enabled:hover:text-primary-700 disabled:opacity-40";
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className={boton}
        disabled={valor <= minimo}
        onClick={() => onCambiar(valor - 1)}
        aria-label={`Quitar una unidad de ${etiqueta}`}
      >
        <Icon name="minus" size={16} />
      </button>
      <span className="min-w-6 text-center text-sm font-bold tabular-nums text-texto" aria-live="polite">
        {valor}
      </span>
      <button
        type="button"
        className={boton}
        disabled={maximo != null && valor >= maximo}
        onClick={() => onCambiar(valor + 1)}
        aria-label={`Agregar una unidad de ${etiqueta}`}
      >
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

/** Un botón de elegir una opción entre varias (chips grandes). */
export function Opcion({
  activa,
  onClick,
  children,
  disabled,
  className = "",
}: {
  activa: boolean;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={activa}
      className={`rounded-xl border px-3.5 py-2.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        activa
          ? "border-primary bg-primary-50 text-primary-700"
          : "border-borde bg-white text-texto-2 enabled:hover:bg-muted"
      } ${className}`}
    >
      {children}
    </button>
  );
}

/** «Pausado» en la sucursal: no se pide por la página, pero la caja lo vende. */
export function PastillaPausado() {
  return (
    <span className="inline-flex items-center rounded-md bg-slate-200 px-1.5 py-px text-[11px] font-bold text-texto-3">
      Pausado
    </span>
  );
}

export function Aviso({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="status" className="flex items-start gap-2 rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] text-warning-text">
      <Icon name="info" size={16} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
