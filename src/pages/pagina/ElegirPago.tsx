import { diaYMes } from "../../lib/academia/formato";
import type { CursoPublico, GrupoPublico, OpcionDeGrupo, OpcionPagoClave } from "../../lib/academia/tipos";
import { BotonInfo, InfoDelPago } from "./InfoInscripcion";
import { bs, tinte } from "./piezasInscripcion";
import { pagosDelPlan, restoDespuesDeReservar } from "./restos";
import ListaDeRestos from "./ListaDeRestos";

const TITULO: Record<"ADELANTO" | "CUOTA" | "COMPLETO", string> = {
  ADELANTO: "Reserva",
  CUOTA: "Primer mes",
  COMPLETO: "Todo el curso",
};

/**
 * El paso del pago cuando hay que pagar para inscribirse (28-nov, pedido del
 * dueño): una sola pregunta, cuánto paga hoy, con una línea por opción. La
 * reserva viene elegida y muestra cómo se completa después: no hay que decidir
 * el plan para asegurar el cupo. El detalle, en «¿Cómo funciona?».
 */
export default function ElegirPago({
  curso,
  grupo,
  opciones,
  elegida,
  onElegir,
  color,
}: {
  curso: CursoPublico;
  grupo: GrupoPublico;
  /** Ya ordenadas. */
  opciones: OpcionDeGrupo[];
  elegida: OpcionPagoClave;
  onElegir: (c: OpcionPagoClave) => void;
  color: string;
}) {
  const n = (curso.modulos?.length ? curso.modulos : curso.materias).length;
  const porModulo = curso.precioModulo ?? null;

  /** Las tres de siempre tienen su título; las `PLAN:<id>` llevan el nombre de su plan. */
  function titulo(o: OpcionDeGrupo): string {
    if (o.clave === "ADELANTO" || o.clave === "CUOTA" || o.clave === "COMPLETO") return TITULO[o.clave];
    const nombre = curso.planes?.find((p) => p.id === o.planPagoId)?.nombre;
    return nombre ? `Primer pago · ${nombre}` : o.titulo;
  }

  function linea(o: OpcionDeGrupo): string {
    if (o.clave === "ADELANTO") return "Lo mínimo para asegurar tu lugar";
    // Otro plan en cuotas (el Modular): sus pagos y el total, como en la hoja de precios.
    if (o.clave !== "CUOTA" && o.clave !== "COMPLETO") return o.plan ? `${pagosDelPlan(o.plan)} · total ${bs(o.plan.total)}` : o.detalle;
    if (o.clave === "CUOTA" && o.plan && o.plan.pagos.length > 1) {
      const iguales = o.plan.pagos.every((m) => m === o.plan!.pagos[0]);
      return iguales ? `Son ${o.plan.pagos.length} pagos de ${bs(o.plan.pagos[0])}, uno por mes` : `${pagosDelPlan(o.plan)} · total ${bs(o.plan.total)}`;
    }
    if (o.clave === "CUOTA") return porModulo != null && n > 1 ? `Son ${n} pagos de ${bs(porModulo)}, uno por mes` : "El resto, mes a mes";
    const fecha = diaYMes(grupo.fechaInicio);
    return (o.ahorro ?? 0) > 0 && fecha ? `Precio hasta antes del ${fecha.dia} ${fecha.mes.toLowerCase()}` : "No pagás nada más";
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[#111827]">¿Cuánto pagás hoy?</h2>
        <BotonInfo texto="¿Cómo funciona?" titulo="Cómo se paga" color={color}>
          <InfoDelPago curso={curso} grupo={grupo} color={color} />
        </BotonInfo>
      </div>
      <div role="radiogroup" aria-label="Qué vas a pagar" className="space-y-2">
        {opciones.map((o) => {
          const on = o.clave === elegida;
          const restos = o.clave === "ADELANTO" && on ? restoDespuesDeReservar(grupo, o.monto) : [];
          return (
            <div
              key={o.clave}
              className="overflow-hidden rounded-xl border"
              style={{ borderColor: on ? color : "#E5E7EB", borderWidth: on ? 2 : 1, background: on ? tinte(color) : "#ffffff" }}
            >
              <button type="button" role="radio" aria-checked={on} onClick={() => onElegir(o.clave)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left">
                <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 bg-white" style={{ borderColor: on ? color : "#D1D5DB" }}>
                  {on && <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 text-sm font-bold text-[#111827]">
                    {titulo(o)}
                    {o.ahorro != null && o.ahorro > 0 && (
                      <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#047857]">ahorrás {bs(o.ahorro)}</span>
                    )}
                  </span>
                  <span className="block text-[12px] text-[#6B7280]">{linea(o)}</span>
                </span>
                <span className="whitespace-nowrap text-xl font-extrabold text-[#111827]">{bs(o.monto)}</span>
              </button>
              {restos.length > 0 && (
                <div className="mx-3 mb-3 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2">
                  <p className="text-[12px] font-semibold text-[#6B7280]">Después completás como quieras:</p>
                  <ListaDeRestos restos={restos} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
