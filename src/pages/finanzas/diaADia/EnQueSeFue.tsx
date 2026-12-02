import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../../components/Icon";
import { Boton } from "../../../components/ui";
import { fmtPlata } from "../../../lib/format";
import { indiceDeCompras, movimientosDelRenglon, textoCantidadRenglon } from "../../../lib/diaADia/diaADia";
import type { DetalleDelDia } from "../../../lib/diaADia/tipos";
import { PARAM_FECHA, RUTA_REGISTRAR_COMPRA } from "../../inventario/Movimientos";

/**
 * «En qué se fue la plata» del día que se mira: un renglón por categoría (las
 * compras de mercadería en uno solo) con su total y cuántas fueron. Al tocar
 * uno se abren sus movimientos: qué fue, quién lo anotó y cuánto.
 *
 * «Anotar un gasto» abre el formulario de Gastos operativos con la fecha de
 * este día; «Registrar una compra» lleva a Movimientos con la entrada abierta,
 * también con la fecha de este día (la del negocio, la que dijo el backend).
 *
 * La lista se arma con código + posición: si el dueño creó una categoría de
 * gasto llamada «Compras», su código también es `COMPRAS`.
 */
export function EnQueSeFue({
  detalle,
  registraCompras,
  onAnotarGasto,
}: {
  detalle: Pick<DetalleDelDia, "fecha" | "porCategoria" | "movimientos">;
  /** Puede abrir Movimientos: sin eso no se ofrece «Registrar una compra». */
  registraCompras: boolean;
  onAnotarGasto: () => void;
}) {
  const id = useId();
  const [abierto, setAbierto] = useState<string | null>(null);
  const renglones = detalle.porCategoria;
  const iCompras = indiceDeCompras(renglones);

  return (
    <section aria-labelledby={`${id}-titulo`} className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-titulo`} className="text-base font-bold text-texto">
          En qué se fue la plata
        </h2>
        <div className="flex flex-wrap gap-2">
          <Boton variante="soft" icono="plus" className="min-h-11" onClick={onAnotarGasto}>
            Anotar un gasto
          </Boton>
          {registraCompras && (
            <Link
              to={`${RUTA_REGISTRAR_COMPRA}&${PARAM_FECHA}=${detalle.fecha}`}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde bg-white px-4 text-sm font-semibold text-texto-2 transition-colors hover:bg-muted"
            >
              <Icon name="cart" size={17} />
              Registrar una compra
            </Link>
          )}
        </div>
      </div>

      {renglones.length === 0 ? (
        <p className="text-[13px] text-texto-3">Este día no anotaste compras ni gastos.</p>
      ) : (
        <ul className="divide-y divide-borde-soft">
          {renglones.map((r, i) => {
            const clave = `${r.codigo}-${i}`;
            const abiertoAca = abierto === clave;
            const movimientos = abiertoAca ? movimientosDelRenglon(renglones, i, detalle.movimientos) : [];
            return (
              <li key={clave}>
                <button
                  type="button"
                  aria-expanded={abiertoAca}
                  aria-controls={`${id}-${i}`}
                  onClick={() => setAbierto(abiertoAca ? null : clave)}
                  className="flex min-h-12 w-full items-center gap-3 py-2.5 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[14px] font-semibold text-texto">{r.nombre}</span>
                    <span className="block text-xs text-texto-3">{textoCantidadRenglon(r.cantidad, i === iCompras)}</span>
                  </span>
                  <span className="shrink-0 text-[14px] font-bold tabular-nums text-texto">{fmtPlata(r.total)}</span>
                  <Icon
                    name="chevronDown"
                    size={16}
                    className={`shrink-0 text-texto-4 transition-transform ${abiertoAca ? "rotate-180" : ""}`}
                  />
                </button>
                {abiertoAca && (
                  <ul id={`${id}-${i}`} aria-label={`Lo de ${r.nombre}`} className="mb-2.5 space-y-2 rounded-xl bg-muted p-3">
                    {movimientos.length === 0 ? (
                      // Los movimientos viajan hasta 200: en un día con más, los de algún renglón pueden no venir.
                      <li className="text-xs text-texto-3">No hay más detalle de este renglón.</li>
                    ) : (
                      movimientos.map((m) => (
                        <li key={`${m.tipo}-${m.id}`} className="flex items-start gap-3">
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-[13px] font-semibold text-texto">{m.concepto}</span>
                            {m.usuario && <span className="block text-xs text-texto-3">{m.usuario}</span>}
                          </span>
                          <span className="shrink-0 text-[13px] font-semibold tabular-nums text-texto">{fmtPlata(m.monto)}</span>
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
