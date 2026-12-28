import { useRef, useState } from "react";
import { Icon } from "../../../components/Icon";
import InputMonto from "../../../components/InputMonto";
import { CampoSucursalGasto } from "../../../components/SucursalGasto";
import { AvisoOk, Boton, Campo, Cargando, ErrorMsg, Modal, useAviso } from "../../../components/ui";
import { fmtFecha, fmtMoney } from "../../../lib/format";
import { leerMonto, montoParaEditar } from "../../../lib/montoTecleado";
import { useApi } from "../../../lib/useApi";
import { useSucursalDelGasto } from "../../../lib/useSucursalGasto";
import { Chip } from "../../finanzas/plata/Chip";
import { apiSueldos, type PersonaSemana, type SemanaSueldos } from "./apiSueldos";
import { moverHoras, PASO_HORAS, textoHoras } from "./FormSueldo.datos";
import { avisoDeMes, MAX_HORAS_SEMANA, rotuloDeDia, textoCuenta, textoPagados, totalSemana } from "./semana.datos";

/**
 * «Pagar la semana» al personal del billar (Kevin, 27-dic): quién, qué días,
 * las horas extra y con qué. Queda como UN gasto operativo de Sueldos, así que
 * baja de Mi plata y de la ganancia sin cargar nada más.
 *
 * El pago por día con la plata de la caja sigue en Supervisión › Sueldo: los
 * días que ya se pagaron ahí salen marcados, para no pagarlos dos veces.
 *
 * Al guardar no se cierra: se elige a la otra persona y se sigue.
 */
export default function PagarSemana({
  onClose,
  onPagado,
}: {
  onClose: () => void;
  /** Se guardó un pago: la pantalla de atrás vuelve a pedir lo suyo. */
  onPagado: () => void;
}) {
  const [lunes, setLunes] = useState<string | undefined>(undefined);
  const datos = useApi(() => apiSueldos.semana(lunes), [lunes]);
  const [personaId, setPersonaId] = useState<number | null>(null);
  const [aviso, setAviso] = useAviso();
  const s = datos.datos;
  const persona = s?.personas.find((p) => p.id === personaId) ?? null;
  // La cuenta de pagos rearma el formulario de esa persona después de pagarle.
  const [pagos, setPagos] = useState(0);

  return (
    <Modal
      abierto
      titulo="Pagar la semana"
      subtitulo="Con la plata guardada. Queda en Gastos operativos, en Sueldos."
      ancho="max-w-lg"
      cerrarAlClicAfuera={false}
      onClose={onClose}
      acciones={
        <Boton variante="ghost" className="min-h-11" onClick={onClose}>
          Cerrar
        </Boton>
      }
    >
      <div className="space-y-4">
        <AvisoOk>{aviso}</AvisoOk>
        {datos.error && !s ? (
          <ErrorMsg onReintentar={datos.recargar}>{datos.error}</ErrorMsg>
        ) : !s ? (
          <Cargando />
        ) : (
          <>
            <Semana semana={s} onCambio={setLunes} />
            {s.personas.length === 0 ? (
              <p className="rounded-xl border border-dashed border-borde px-3.5 py-3 text-[13px] text-texto-3">
                No hay nadie en el personal. Cargá a la gente en Mesas de billar → Personal.
              </p>
            ) : (
              <div>
                <p id="semana-quien" className="mb-1.5 text-[13px] font-semibold text-texto-2">
                  ¿A quién?
                </p>
                <div role="group" aria-labelledby="semana-quien" className="flex flex-wrap gap-2">
                  {s.personas.map((p) => (
                    <Chip key={p.id} activo={p.id === personaId} onClick={() => setPersonaId(p.id)}>
                      {p.nombre}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
            {persona && (
              <Pago
                key={`${s.lunes}-${persona.id}-${pagos}`}
                semana={s}
                persona={persona}
                onPagado={(nueva, texto) => {
                  datos.setDatos(nueva);
                  setPersonaId(null);
                  setPagos((n) => n + 1);
                  setAviso(texto);
                  onPagado();
                }}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

function Semana({ semana: s, onCambio }: { semana: SemanaSueldos; onCambio: (lunes: string) => void }) {
  const mes = avisoDeMes(s);
  const boton =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-borde bg-white text-texto-2 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Semana anterior" className={boton} onClick={() => onCambio(s.anterior)}>
          <Icon name="chevronLeft" size={18} />
        </button>
        <p className="min-w-0 flex-1 text-center text-base font-bold text-texto" aria-live="polite">
          Semana del {s.texto}
        </p>
        <button
          type="button"
          aria-label="Semana siguiente"
          className={boton}
          disabled={s.siguiente == null}
          onClick={() => s.siguiente && onCambio(s.siguiente)}
        >
          <Icon name="chevronRight" size={18} />
        </button>
      </div>
      {mes && <p className="text-center text-xs text-texto-3">{mes}</p>}
    </div>
  );
}

type Como = "EFECTIVO" | "QR" | "PENDIENTE";
const COMO: [Como, string][] = [
  ["EFECTIVO", "Efectivo"],
  ["QR", "QR"],
  ["PENDIENTE", "Todavía no le pagué"],
];

function Pago({
  semana: s,
  persona: p,
  onPagado,
}: {
  semana: SemanaSueldos;
  persona: PersonaSemana;
  onPagado: (semana: SemanaSueldos, texto: string) => void;
}) {
  const [dias, setDias] = useState<string[]>([]);
  const [sueldo, setSueldo] = useState(p.sueldoDiaBs != null ? montoParaEditar(p.sueldoDiaBs) : "");
  const [horas, setHoras] = useState(0);
  const [como, setComo] = useState<Como | null>(null);
  const sucursal = useSucursalDelGasto({ actual: null, sugerida: null });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const enVuelo = useRef(false);

  const pagados = new Set(p.pagados.map((x) => x.dia));
  const libres = s.dias.filter((d) => !pagados.has(d));
  const sueldoNum = leerMonto(sueldo) ?? 0;
  const total = totalSemana(dias.length, sueldoNum, horas, p.horaExtraBs);
  const repetidos = dias.some((d) => pagados.has(d));
  const yaPagado = textoPagados(p);
  const todos = libres.length > 0 && libres.every((d) => dias.includes(d));

  const alternar = (d: string) => setDias((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]));

  async function guardar() {
    if (enVuelo.current) return;
    if (dias.length === 0 && horas === 0) return setError("Elegí los días que trabajó.");
    if (dias.length > 0 && sueldoNum <= 0) return setError("Poné cuánto se le paga por día.");
    if (!como) return setError("Elegí cómo le pagaste.");
    const falta = sucursal.validar();
    if (falta) return setError(falta);
    enVuelo.current = true;
    setEnviando(true);
    setError("");
    try {
      const r = await apiSueldos.pagarSemana({
        personalId: p.id,
        lunes: s.lunes,
        dias: [...dias].sort(),
        sueldoDiaBs: sueldoNum,
        horasExtra: horas,
        monto: total,
        metodoPago: como === "PENDIENTE" ? null : como,
        sucursalId: sucursal.paraEnviar(),
        ...(repetidos ? { confirmarRepetido: true } : {}),
      });
      onPagado(
        r.semana,
        como === "PENDIENTE"
          ? `Anotado: a ${p.nombre} le debés ${fmtMoney(total)}. Cuando le pagues, tocá «Registrar pago» en Gastos operativos.`
          : `Listo: ${p.nombre}, ${fmtMoney(total)} ${como === "QR" ? "por QR" : "en efectivo"}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      enVuelo.current = false;
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-4 border-t border-borde pt-4">
      {yaPagado && <Ojo>{yaPagado}</Ojo>}
      {p.sueltos.map((g) => (
        <Ojo key={g.id}>
          En Gastos operativos ya hay «{g.concepto}» de {fmtMoney(g.monto)} ({fmtFecha(`${g.dia}T12:00:00`)}). Fijate que no sea
          este mismo pago.
        </Ojo>
      ))}

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <p id="semana-dias" className="text-[13px] font-semibold text-texto-2">
            ¿Qué días trabajó?
          </p>
          {libres.length > 1 && (
            <button
              type="button"
              className="min-h-8 text-[13px] font-semibold text-primary-700 underline underline-offset-2"
              onClick={() => setDias(todos ? [] : libres)}
            >
              {todos ? "Ninguno" : libres.length === 7 ? "Todos" : "Los que faltan"}
            </button>
          )}
        </div>
        <div role="group" aria-labelledby="semana-dias" className="grid grid-cols-7 gap-1.5">
          {s.dias.map((d, i) => {
            const { nombre, numero } = rotuloDeDia(d, i);
            const activo = dias.includes(d);
            const pagado = pagados.has(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={activo}
                aria-label={`${nombre} ${numero}${pagado ? ", ya pagado" : ""}`}
                onClick={() => alternar(d)}
                className={`flex min-h-14 min-w-0 flex-col items-center justify-center rounded-xl border px-0.5 py-1 text-center transition-colors ${
                  activo
                    ? "border-primary bg-primary-boton text-white"
                    : pagado
                      ? "border-dashed border-borde bg-slate-100 text-texto-4"
                      : "border-borde bg-white text-texto-2 hover:border-primary hover:bg-primary-50"
                }`}
              >
                <span className="text-xs font-semibold">{nombre}</span>
                <span className="text-base font-bold leading-tight">{numero}</span>
                {pagado && <span className="text-[10px] font-semibold leading-tight">Pagado</span>}
              </button>
            );
          })}
        </div>
        {repetidos && (
          <p className="mt-1.5 text-xs font-semibold text-danger-text">
            Elegiste un día que ya le pagaste: se le va a pagar otra vez.
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Sueldo por día" hint={p.sueldoDiaBs == null ? "Cargalo en Personal y la próxima viene puesto" : undefined}>
          <InputMonto value={sueldo} onChange={setSueldo} placeholder="0,00" className="font-bold" />
        </Campo>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-texto-2">Horas extra de la semana</p>
          <div className="flex items-center gap-1">
            <BotonHoras signo="menos" apagado={p.horaExtraBs == null || horas <= 0} onClick={() => setHoras(moverHoras(horas, -PASO_HORAS, MAX_HORAS_SEMANA))} />
            <span className="w-14 text-center text-lg font-extrabold tabular-nums text-texto" aria-live="polite">
              {textoHoras(horas)}
            </span>
            <BotonHoras
              signo="mas"
              apagado={p.horaExtraBs == null || horas >= MAX_HORAS_SEMANA}
              onClick={() => setHoras(moverHoras(horas, PASO_HORAS, MAX_HORAS_SEMANA))}
            />
          </div>
          {p.horaExtraBs == null && (
            <p className="mt-1 text-xs text-texto-4">Cargá cuánto vale su hora extra en Mesas de billar → Personal.</p>
          )}
        </div>
      </div>

      <CampoSucursalGasto control={sucursal} />

      <div>
        <p id="semana-como" className="mb-1.5 text-[13px] font-semibold text-texto-2">
          ¿Cómo le pagaste?
        </p>
        <div role="group" aria-labelledby="semana-como" className="flex flex-wrap gap-2">
          {COMO.map(([c, etiqueta]) => (
            <Chip key={c} activo={como === c} onClick={() => setComo(c)}>
              {etiqueta}
            </Chip>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-100 px-3.5 py-3">
        <span className="min-w-0 text-[13px] text-texto-2">
          <span className="block font-semibold">Total</span>
          {textoCuenta(dias.length, sueldoNum, horas, p.horaExtraBs)}
        </span>
        <span className="shrink-0 text-xl font-extrabold tabular-nums text-texto" data-testid="total-semana">
          {fmtMoney(total)}
        </span>
      </div>
      <ErrorMsg>{error}</ErrorMsg>
      <Boton icono="check" className="min-h-11 w-full" onClick={() => void guardar()} disabled={enviando || total <= 0}>
        {enviando ? "Guardando…" : como === "PENDIENTE" ? "Anotar lo que le debo" : `Pagar a ${p.nombre}`}
      </Boton>
    </div>
  );
}

function BotonHoras({ signo, apagado, onClick }: { signo: "mas" | "menos"; apagado: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={signo === "mas" ? "Media hora más" : "Media hora menos"}
      disabled={apagado}
      onClick={onClick}
      className="flex h-11 w-11 items-center justify-center rounded-xl border border-borde bg-white text-texto-2 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Icon name={signo === "mas" ? "plus" : "minus"} size={18} />
    </button>
  );
}

function Ojo({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] leading-snug text-warning-text">
      <Icon name="info" size={15} className="mt-0.5 shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}
