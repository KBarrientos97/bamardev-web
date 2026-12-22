import { useCallback, useEffect, useState } from "react";
import { Boton, Cargando, ErrorMsg, Input, Modal } from "../../../components/ui";
import { fmtFecha, fmtFechaHora, fmtMoney } from "../../../lib/format";
import { ErrorAccion, Rotulo } from "../ui";
import { apiClub, type DetalleMiembroApi, type EstadoRecompensa } from "./apiClub";
import { dondeSeUsaRecompensa, fmtTiempoClub, fmtTiempoClubConSigno } from "./calculoClub";
import { Barra } from "./Club";
import { textoMovimientoClub } from "./movimientos.datos";

const ESTADO: Record<EstadoRecompensa, { texto: string; color: string }> = {
  DISPONIBLE: { texto: "Disponible", color: "bg-primary-50 text-primary-700" },
  CANJEADA: { texto: "Usada", color: "bg-slate-100 text-slate-600" },
  VENCIDA: { texto: "Vencida", color: "bg-rose-100 text-rose-700" },
  ANULADA: { texto: "Anulada", color: "bg-rose-100 text-rose-700" },
};

/**
 * La ficha de un cliente del club: su avance, las recompensas con su estado y
 * quién las usó, y la historia de movimientos. Sólo el administrador ajusta
 * horas (con motivo, queda en la historia) o lo da de baja.
 */
export default function DetalleMiembro({
  id,
  admin,
  diasCanje,
  onClose,
  onCambio,
}: {
  id: number | null;
  admin: boolean;
  /** Los días de canje del club, para decir cuándo se usa la recompensa (null mientras cargan). */
  diasCanje: number[] | null;
  onClose: () => void;
  onCambio: () => void;
}) {
  const [d, setD] = useState<DetalleMiembroApi | null>(null);
  const [error, setError] = useState("");
  const [ajustando, setAjustando] = useState(false);
  const [horas, setHoras] = useState("");
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [errorAccion, setErrorAccion] = useState("");

  const cargar = useCallback(() => {
    if (id == null) return;
    setError("");
    apiClub.miembro(id).then(setD).catch((e) => setError(e instanceof Error ? e.message : "No se pudo cargar."));
  }, [id]);

  useEffect(() => {
    setD(null);
    setAjustando(false);
    setHoras("");
    setMotivo("");
    setErrorAccion("");
    cargar();
  }, [cargar]);

  const accion = async (fn: () => Promise<unknown>) => {
    if (enviando) return;
    setEnviando(true);
    setErrorAccion("");
    try {
      await fn();
      setAjustando(false);
      setHoras("");
      setMotivo("");
      cargar();
      onCambio();
    } catch (e) {
      setErrorAccion(e instanceof Error ? e.message : "No se pudo completar.");
    } finally {
      setEnviando(false);
    }
  };

  const h = Number(horas.replace(",", "."));
  const puedeAjustar = Number.isFinite(h) && h !== 0 && motivo.trim().length >= 3;
  const m = d?.miembro;

  return (
    <Modal abierto={id != null} titulo={m?.nombre ?? "Cliente del club"} subtitulo={m ? (m.porSuCuenta ? `${m.celular} · se registró solo` : m.celular) : undefined} onClose={onClose} ancho="max-w-xl">
      {error ? (
        <ErrorMsg onReintentar={cargar}>{error}</ErrorMsg>
      ) : !d || !m ? (
        <Cargando />
      ) : (
        <div className="space-y-4 text-[13px]">
          <Barra horas={m.horas} meta={m.metaHoras} />
          {!m.activo && <p className="font-semibold text-rose-700">Dado de baja: no acumula ni canjea.</p>}

          <section className="space-y-2">
            <Rotulo icono="gift">Recompensas</Rotulo>
            {d.recompensas.length === 0 ? (
              <p className="text-texto-3">Todavía no ganó ninguna.</p>
            ) : (
              <ul className="space-y-1.5">
                {d.recompensas.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 rounded-xl border border-borde px-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold tabular-nums text-texto">{fmtMoney(r.montoAplicado ?? r.monto)}</span>
                      <span className="block truncate text-[12px] text-texto-3">
                        {r.estado === "CANJEADA"
                          ? `Usada ${r.canjeadaEn ? fmtFecha(r.canjeadaEn) : ""}${r.mesa ? ` · mesa ${r.mesa}` : ""}${r.canjeadaPor ? ` · ${r.canjeadaPor}` : ""}`
                          : r.estado === "DISPONIBLE"
                            ? `Ganada ${fmtFecha(r.generadaEn)}${r.venceEn ? ` · vence ${fmtFecha(r.venceEn)}` : ""}`
                            : (r.anuladaMotivo ?? `Ganada ${fmtFecha(r.generadaEn)}`)}
                      </span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${ESTADO[r.estado].color}`}>
                      {ESTADO[r.estado].texto}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {m.activo && diasCanje && d.recompensas.some((r) => r.estado === "DISPONIBLE") && (
              <p className="text-[12px] text-texto-3">
                {dondeSeUsaRecompensa(diasCanje)} Descuenta sólo el tiempo de mesa: si juega menos, lo que sobra se pierde.
              </p>
            )}
          </section>

          {/* Con el formulario de ajuste abierto, en el celular se esconden Visitas y Movimientos: a 360x740 empujaban Cancelar y Ajustar fuera de la hoja y había que scrollear para confirmar. */}
          <section className={`space-y-2 ${ajustando ? "max-sm:hidden" : ""}`}>
            <Rotulo icono="clock">Visitas</Rotulo>
            {d.visitas.length === 0 ? (
              <p className="text-texto-3">Sin visitas todavía.</p>
            ) : (
              <ul className="space-y-1">
                {d.visitas.slice(0, 15).map((v, i) => (
                  <li key={`${v.sesionId ?? "x"}-${i}`} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate text-texto">
                      {fmtFecha(v.fecha)}
                      {v.mesa ? ` · mesa ${v.mesa}` : ""}
                    </span>
                    <span className="shrink-0 tabular-nums text-texto-2">{fmtTiempoClub(v.horas)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`space-y-2 ${ajustando ? "max-sm:hidden" : ""}`}>
            <Rotulo icono="lista">Movimientos</Rotulo>
            {d.movimientos.length === 0 ? (
              <p className="text-texto-3">Todavía no hay movimientos.</p>
            ) : (
              <ul className="max-h-56 space-y-1.5 overflow-y-auto">
                {d.movimientos.map((x) => (
                  <li key={x.id} className="flex justify-between gap-4">
                    {/* Con salto de línea, no truncado: a 390 px «Se anuló la…» cortaba justo el motivo. */}
                    <span className="min-w-0 break-words text-texto-2">
                      {fmtFechaHora(x.creadoEn)} · {textoMovimientoClub(x.tipo, x.minutos)}
                      {x.motivo ? ` · ${x.motivo}` : ""}
                    </span>
                    <span className="shrink-0 pr-1 tabular-nums text-texto-3">
                      {fmtTiempoClubConSigno(x.minutos)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {admin && (
            <section className="space-y-2 border-t border-borde-soft pt-3">
              {ajustando ? (
                <div className="space-y-2">
                  <label className="block text-[13px] font-semibold text-texto-2">
                    Horas a sumar o restar
                    <Input className="mt-1" type="number" value={horas} onChange={(e) => setHoras(e.target.value)} placeholder="Ej. 2 o -1,5" />
                  </label>
                  <label className="block text-[13px] font-semibold text-texto-2">
                    Motivo
                    <Input className="mt-1" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} />
                  </label>
                  <div className="flex gap-2">
                    <Boton variante="ghost" className="flex-1" onClick={() => setAjustando(false)}>
                      Cancelar
                    </Boton>
                    <Boton
                      className="flex-1"
                      disabled={!puedeAjustar || enviando}
                      onClick={() => void accion(() => apiClub.ajustarHoras(m.id, Math.round(h * 60), motivo.trim()))}
                    >
                      Ajustar
                    </Boton>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Boton variante="ghost" onClick={() => setAjustando(true)}>
                    Ajustar horas
                  </Boton>
                  <Boton
                    variante={m.activo ? "danger" : "soft"}
                    disabled={enviando}
                    onClick={() => void accion(() => apiClub.editarMiembro(m.id, { activo: !m.activo }))}
                  >
                    {m.activo ? "Desactivar" : "Reactivar"}
                  </Boton>
                </div>
              )}
            </section>
          )}
          <ErrorAccion texto={errorAccion} />
        </div>
      )}
    </Modal>
  );
}
