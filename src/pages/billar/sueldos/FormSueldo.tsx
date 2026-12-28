import { useMemo, useState } from "react";
import { Icon } from "../../../components/Icon";
import InputMonto from "../../../components/InputMonto";
import { Campo, ErrorMsg, Input } from "../../../components/ui";
import { fmtMoney } from "../../../lib/format";
import { montoParaEditar } from "../../../lib/montoTecleado";
import type { PersonaSueldo } from "./apiSueldos";
import {
  MAX_HORAS,
  PASO_HORAS,
  avisoPagadoHoy,
  filtrarPersonas,
  moverHoras,
  personasPagables,
  pideBuscador,
  textoChipSueldo,
  textoCuentaExtra,
  textoHoras,
  type BorradorSueldo,
} from "./FormSueldo.datos";

/**
 * El bloque «Sueldo» del cuadro de movimiento (Kevin, 13-dic): reemplaza al
 * campo de monto libre. Quién, el sueldo del día, las horas extra y el total
 * (sólo lectura: es el monto del movimiento).
 *
 * Lo que decidió el dueño, y por qué se ve así:
 *   - «Sueldo del día» arranca VACÍO. El de su ficha se propone con un chip
 *     que hay que tocar: si se rellenara solo, un pago se registraría sin que
 *     nadie haya mirado la cifra.
 *   - Las horas extra van de media en media y valen lo que dice su ficha (no
 *     se escribe el monto cada vez). Sin valor cargado el stepper queda apagado
 *     y dice dónde cargarlo.
 *   - Con más de ocho personas, buscador (regla del repo). Va DENTRO del mismo
 *     cuadro y no en otro diálogo encima: un selector sobre un cuadro apila
 *     dos hojas.
 *   - Con el dedo ningún campo toma el foco solo: ni el sueldo ni el buscador.
 */
export default function FormSueldo({
  borrador,
  onCambiar,
  personal,
  cargando,
  error,
  onReintentar,
  total,
}: {
  borrador: BorradorSueldo;
  onCambiar: (b: BorradorSueldo) => void;
  /** La lista de `GET /billar/sueldos/personal`; null mientras llega. */
  personal: PersonaSueldo[] | null;
  cargando: boolean;
  error: string;
  onReintentar: () => void;
  /** Lo que se va a pagar, ya calculado por el cuadro (la misma cuenta que viaja). */
  total: number;
}) {
  const pagables = useMemo(() => personasPagables(personal ?? []), [personal]);
  const persona = pagables.find((p) => p.id === borrador.personalId) ?? null;
  const conBuscador = pideBuscador(pagables.length);
  const [eligiendo, setEligiendo] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const visibles = useMemo(() => filtrarPersonas(pagables, busqueda), [pagables, busqueda]);

  // Cambiar de persona NO arrastra lo tecleado: el sueldo de una no es el de la otra.
  const elegir = (p: PersonaSueldo) => {
    onCambiar({ personalId: p.id, sueldo: "", horasExtra: 0 });
    setEligiendo(false);
    setBusqueda("");
  };

  const sinValorExtra = persona != null && persona.horaExtraBs == null;
  const chipSueldo = persona ? textoChipSueldo(persona.sueldoDiaBs) : null;
  const aviso = persona ? avisoPagadoHoy(persona.pagadoHoy) : null;
  const cuentaExtra = persona ? textoCuentaExtra(borrador.horasExtra, persona.horaExtraBs) : null;

  const chip = (activo: boolean) =>
    `min-w-0 max-w-full truncate rounded-xl px-3 py-2 text-[13px] font-semibold transition-colors ${
      activo ? "bg-primary-boton text-white" : "border border-borde bg-white text-texto-2 hover:bg-muted"
    }`;

  return (
    <div className="space-y-3">
      {/* Un div y no un Campo: Campo es un <label>, y con chips adentro tocar el
          título activaba el primero y cada botón heredaba el título como nombre. */}
      <div>
        <p className="mb-1.5 text-[13px] font-semibold text-texto-2">¿A quién?</p>
        <div>
          {error ? (
            <ErrorMsg onReintentar={onReintentar}>{error}</ErrorMsg>
          ) : personal == null || cargando ? (
            <p className="text-[13px] text-texto-3">Trayendo al personal…</p>
          ) : pagables.length === 0 ? (
            <p className="rounded-xl border border-dashed border-borde px-3 py-3 text-[13px] text-texto-3">
              No hay nadie en el personal. Cargá a la gente en Mesas de billar → Personal.
            </p>
          ) : conBuscador ? (
            persona && !eligiendo ? (
              <div className="flex items-center gap-2 rounded-xl border border-borde bg-white px-3 py-2">
                <Icon name="user" size={16} />
                <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-texto">{persona.nombre}</span>
                <button
                  type="button"
                  onClick={() => setEligiendo(true)}
                  className="shrink-0 text-[13px] font-bold text-primary-700 underline"
                >
                  Cambiar
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <Input
                  aria-label="Buscar a quién se le paga"
                  placeholder="Buscar por nombre"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                />
                <ul className="max-h-56 divide-y divide-borde-soft overflow-y-auto rounded-xl border border-borde">
                  {visibles.length === 0 ? (
                    <li className="px-3 py-3 text-[13px] text-texto-3">No hay nadie con ese nombre.</li>
                  ) : (
                    visibles.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => elegir(p)}
                          className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted"
                        >
                          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-texto">{p.nombre}</span>
                          {p.cargo && <span className="min-w-0 max-w-[40%] truncate text-[12px] text-texto-3">{p.cargo}</span>}
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )
          ) : (
            <div className="flex flex-wrap gap-2">
              {pagables.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={p.id === borrador.personalId}
                  onClick={() => elegir(p)}
                  className={chip(p.id === borrador.personalId)}
                >
                  {p.nombre}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {persona && !persona.conUsuario && (
        <p className="text-[12px] text-texto-3">{persona.nombre} no usa el sistema: se le paga igual desde acá.</p>
      )}

      {aviso && (
        <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] leading-snug text-amber-800">
          <span className="mt-0.5 shrink-0">
            <Icon name="info" size={15} />
          </span>
          <span className="min-w-0">{aviso}. Se puede pagar de nuevo (doble turno), pero fijate que no sea un duplicado.</span>
        </p>
      )}

      {persona && (
        <>
          <div>
            <Campo label="Sueldo del día">
              <InputMonto
                value={borrador.sueldo}
                onChange={(t) => onCambiar({ ...borrador, sueldo: t })}
                placeholder="0,00"
                className="font-bold"
              />
            </Campo>
            {chipSueldo && (
              <button
                type="button"
                onClick={() => onCambiar({ ...borrador, sueldo: montoParaEditar(persona.sueldoDiaBs ?? 0) })}
                className="mt-2 max-w-full truncate rounded-xl border border-borde bg-white px-3 py-2 text-[13px] font-semibold text-texto-2 hover:bg-muted"
              >
                {chipSueldo}
              </button>
            )}
          </div>

          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-texto-2">Horas extra</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-label="Una media hora menos"
                  disabled={sinValorExtra || borrador.horasExtra <= 0}
                  onClick={() => onCambiar({ ...borrador, horasExtra: moverHoras(borrador.horasExtra, -PASO_HORAS) })}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-borde bg-white text-texto-2 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Icon name="minus" size={18} />
                </button>
                <span className="w-14 text-center text-[18px] font-extrabold tabular-nums text-texto" aria-live="polite">
                  {textoHoras(borrador.horasExtra)}
                </span>
                <button
                  type="button"
                  aria-label="Una media hora más"
                  disabled={sinValorExtra || borrador.horasExtra >= MAX_HORAS}
                  onClick={() => onCambiar({ ...borrador, horasExtra: moverHoras(borrador.horasExtra, PASO_HORAS) })}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-borde bg-white text-texto-2 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Icon name="plus" size={18} />
                </button>
              </div>
              {cuentaExtra && <span className="min-w-0 text-[13px] font-semibold tabular-nums text-texto-2">{cuentaExtra}</span>}
            </div>
            {sinValorExtra && (
              <p className="mt-1.5 text-[12px] text-texto-3">Cargá cuánto vale su hora extra en Mesas de billar → Personal.</p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-3">
            <span className="min-w-0 text-[13px] font-semibold text-texto-2">Total a pagar</span>
            <span className="shrink-0 text-[20px] font-extrabold tabular-nums text-texto" data-testid="total-sueldo">
              {fmtMoney(total)}
            </span>
          </div>
          {/* Es la misma plata que «Gastos operativos → Sueldos»: cargada en los
              dos lados, el Estado de resultado la restaría dos veces. */}
          <p className="text-[12px] text-texto-3">
            Es para pagar en el día con la plata de la caja: sale del cajón y resta de la ganancia. No lo cargues también en
            Gastos operativos. Si pagás la semana con la plata guardada, va en Gastos operativos → Pagar la semana.
          </p>
        </>
      )}
    </div>
  );
}
