import { fmtCosto, fmtMoney } from "../../../lib/format";
import { costoCantidad, costoRenglon } from "../../../lib/recetas/calculo";
import { textoCostoBase } from "./textos";

/**
 * Lo que suma un renglón de receta y, chico debajo, lo que cuesta cada porción
 * (o que todavía no tiene costo). Un renglón por cantidad dice lo que cuesta su
 * unidad base: «Bs 6,30 el kilo». Lo usan la receta de un plato y la de un
 * preparado; se dibuja sólo para quien ve los costos.
 *
 * Sin costo, un insumo dice «falta su primera compra»; un preparado no se
 * compra (su costo sale de su receta), así que dice «le falta costo a su receta».
 */
export function Plata(
  props: {
    className: string;
    /** El renglón es un preparado (con «Preparaciones y producción» prendido). */
    preparado?: boolean;
  } & (
    | { costoPorcion: number | null; porciones: number | null; porcionNombre: string }
    | { costoBase: number | null; cantidad: number | null; unidad: string | null }
  ),
) {
  const exacta = "costoBase" in props;
  const unitario = exacta ? (props.costoBase != null && props.costoBase > 0 ? props.costoBase : null) : props.costoPorcion;
  return (
    <div className={`text-right ${props.className}`}>
      {unitario != null ? (
        <>
          <p className="text-[15px] font-bold text-texto">
            {fmtMoney(
              exacta ? costoCantidad(unitario, props.cantidad ?? 0) : costoRenglon(unitario, props.porciones ?? 0),
            )}
          </p>
          <p className="text-xs text-pretty text-texto-3">
            {exacta ? textoCostoBase(unitario, props.unidad) : `${fmtCosto(unitario)} cada ${props.porcionNombre}`}
          </p>
        </>
      ) : (
        <>
          <p className="text-[13px] font-bold text-warning-text">Sin costo</p>
          <p className="text-xs text-pretty text-texto-3">
            {props.preparado ? "le falta costo a su receta" : "falta su primera compra"}
          </p>
        </>
      )}
    </div>
  );
}
