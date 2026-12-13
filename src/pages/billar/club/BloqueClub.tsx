import { fmtMoney } from "../../../lib/format";
import { Nota, Rotulo } from "../ui";
import type { MiembroDeMesa } from "../tipos";
import { avisoRecompensaDeMas, type PlanClub } from "./cierreClub.datos";
import { fmtHorasClub } from "./calculoClub";

/**
 * El bloque del Club en la pantalla de cerrar una mesa: el progreso del
 * cliente frecuente y, si tiene recompensas, el control para usarlas. Arranca
 * en 0 (la recompensa no se aplica sola) y se apaga con el motivo a la vista:
 * un control que no hace nada sin explicar por qué es peor que no tenerlo.
 */
export default function BloqueClub({
  miembro,
  plan,
  usar,
  onUsar,
  deshabilitado,
  descuentoPromo,
}: {
  miembro: MiembroDeMesa;
  plan: PlanClub;
  usar: number;
  onUsar: (n: number) => void;
  deshabilitado?: boolean;
  /** Lo que la promo descontaba antes de usar la recompensa (para avisar que no se suman). */
  descuentoPromo?: { nombre: string; monto: number } | null;
}) {
  const faltan = Math.max(0, miembro.metaHoras - miembro.horas);
  return (
    <div className="border-t border-borde-soft pt-4" data-testid="bloque-club">
      <Rotulo icono="userHeart">Club de jugadores</Rotulo>
      <p className="mt-2 min-w-0 truncate font-semibold text-texto">{miembro.nombre}</p>
      <p className="text-[12px] text-texto-3">
        {fmtHorasClub(miembro.horas)} de {fmtHorasClub(miembro.metaHoras)} h
        {miembro.recompensas.length > 0
          ? ` · ${miembro.recompensas.length} ${miembro.recompensas.length === 1 ? "recompensa" : "recompensas"}`
          : ` · le faltan ${fmtHorasClub(faltan)} h`}
      </p>
      {plan.hay && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0 text-texto">Usar recompensa</span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                aria-label="Usar una recompensa menos"
                disabled={deshabilitado || usar <= 0}
                onClick={() => onUsar(usar - 1)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-texto-2 disabled:opacity-40"
              >
                −
              </button>
              <span className="min-w-6 text-center font-bold tabular-nums" data-testid="club-usar">
                {usar}
              </span>
              <button
                type="button"
                aria-label="Usar una recompensa más"
                disabled={deshabilitado || usar >= plan.maximo}
                onClick={() => onUsar(usar + 1)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-texto-2 disabled:opacity-40"
              >
                +
              </button>
            </div>
          </div>
          {plan.motivoApagado && <Nota tono="gris">{plan.motivoApagado}</Nota>}
          {!plan.motivoApagado && usar === 0 && (
            <p className="text-[12px] text-texto-3">
              Descuenta del tiempo de mesa, no de las bebidas. Hasta {plan.maximo} en esta cuenta.
            </p>
          )}
          {avisoRecompensaDeMas(plan.canje) && (
            <Nota tono="ambar" icono="alert">
              {avisoRecompensaDeMas(plan.canje)}
            </Nota>
          )}
          {plan.canje && descuentoPromo && (
            <Nota tono="ambar" icono="alert">
              La promo «{descuentoPromo.nombre}» (−{fmtMoney(descuentoPromo.monto)}) no se suma: se cobra la tarifa
              normal menos la recompensa.
              {plan.conPromo !== null && (
                <>
                  {" "}
                  Con la recompensa {fmtMoney(plan.canje.total)} · con la promo {fmtMoney(plan.conPromo)}.
                </>
              )}
            </Nota>
          )}
        </div>
      )}
    </div>
  );
}
