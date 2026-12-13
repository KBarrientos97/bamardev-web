import { useMemo, useState } from "react";
import { Boton, ErrorMsg, Select } from "../../components/ui";
import { apiAgenda, esperaDelConflicto, mensajeDe } from "../../lib/agenda/apiAgenda";
import { profesionalesParaCola, serviciosDeLaCola } from "../../lib/agenda/cola";
import { duracionTexto, minutosEntre } from "../../lib/agenda/horaAgenda";
import type { Cita, Recurso } from "../../lib/agenda/tiposAgenda";
import { useApi } from "../../lib/useApi";
import { useBloqueoCupo } from "../../lib/useBloqueoCupo";
import SinCita from "./SinCita";

/**
 * A6 · Cola de espera (walk-in, feature `cola_walkin`). El que llega sin turno
 * se anota con lo que quiere y, si tiene, con quién; "Atender" le busca
 * el primer profesional libre que haga eso (o el preferido) y arranca la cita
 * desde este momento. Si no hay nadie, el backend contesta cuánto falta.
 *
 * Probada de punta a punta recién en los detalles chicos (la feature estaba
 * apagada en QA): ahora dice qué pidió cada uno (venía en `serviciosPedidos`,
 * no en las líneas) y deja elegir con quién atenderlo. Antes, si el preferido
 * estaba ocupado, "Atender" insistía con él y no había forma de dárselo
 * a otro que estuviera libre.
 */
export default function ColaEspera({
  cola,
  sucursalId,
  recursos,
  onCambio,
}: {
  cola: Cita[];
  sucursalId: number | null;
  /**
   * Para nombrar al preferido y ofrecer con quién atender. Sin ellos (Hoy no
   * los tiene) la cola los pide.
   */
  recursos?: Recurso[];
  onCambio: () => void;
}) {
  const [agregando, setAgregando] = useState(false);
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  /** Con quién atender a cada uno; sin elegir, el preferido o el primero libre. */
  const [conQuien, setConQuien] = useState<Record<number, number | "">>({});
  const propios = useApi(
    () => (recursos ? Promise.resolve([] as Recurso[]) : apiAgenda.recursos().catch(() => [] as Recurso[])),
    [!recursos],
  );
  const todos = recursos ?? propios.datos ?? [];
  // Plan Emprendedor: anotar en la cola no consume; "Atender" sí,
  // porque ahí el walk-in pasa a ser una cita (§2.3).
  const {
    verificar: hayLugarParaCita,
    manejarError: rechazoPorCupo,
    registrar: registrarConsumo,
  } = useBloqueoCupo("CITA");

  const ordenada = useMemo(
    () => [...cola].sort((a, b) => a.creadaEn.localeCompare(b.creadaEn)),
    [cola],
  );

  async function atender(c: Cita) {
    setError("");
    setAviso("");
    // Sin cupo ni créditos no se llama: se abre la hoja y sigue en la cola.
    if (!hayLugarParaCita()) return;
    setOcupado(c.id);
    const elegido = conQuien[c.id];
    try {
      const atendida = await apiAgenda.atenderAhora(c.id, elegido === "" || elegido == null ? undefined : elegido);
      registrarConsumo(atendida);
      onCambio();
    } catch (e) {
      if (rechazoPorCupo(e)) return;
      const espera = esperaDelConflicto(e);
      if (espera !== null) {
        // Sin elegir, el backend probó con el preferido: es a él a quien nombrar.
        const intentado = elegido || c.recursoPreferidoId;
        const quien = intentado ? todos.find((r) => r.id === intentado)?.nombre : null;
        setAviso(
          `${quien ? `${quien} no está libre` : `No hay nadie libre para ${c.cliente.nombre}`} ahora. Espera estimada: ~${duracionTexto(espera)}.` +
            (otrosQueLoHacen(c, elegido) ? " Podés elegir a otro." : ""),
        );
      } else {
        setError(mensajeDe(e));
      }
    } finally {
      setOcupado(null);
    }
  }

  /** Los que pueden atenderlo (hacen todo lo que pidió, en esta sucursal). */
  const quienesPueden = (c: Cita) =>
    profesionalesParaCola(
      todos,
      (c.serviciosPedidos ?? []).map((s) => s.id),
      sucursalId,
    );
  /** ¿Hay alguien más para elegir que el que se intentó? */
  const otrosQueLoHacen = (c: Cita, intentado: number | "" | undefined) => {
    const ya = intentado || c.recursoPreferidoId;
    return quienesPueden(c).some((r) => r.id !== ya);
  };

  async function seFue(c: Cita) {
    setError("");
    setOcupado(c.id);
    try {
      await apiAgenda.cambiarEstado(c.id, "ABANDONO");
      onCambio();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(null);
    }
  }

  return (
    <section aria-label="Cola de espera" className="card space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-texto">Cola de espera</h2>
        <Boton variante="ghost" icono="plus" onClick={() => setAgregando(true)} disabled={!sucursalId}>
          Agregar
        </Boton>
      </div>

      {aviso && (
        <p role="status" className="rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] font-semibold text-warning-text">
          {aviso}
        </p>
      )}
      <ErrorMsg>{error}</ErrorMsg>

      {ordenada.length === 0 ? (
        <p className="text-[13px] text-texto-3">Nadie esperando.</p>
      ) : (
        <ol className="space-y-2">
          {ordenada.map((c, i) => {
            const servicios = serviciosDeLaCola(c);
            const preferido = c.recursoPreferidoId
              ? todos.find((r) => r.id === c.recursoPreferidoId)?.nombre
              : null;
            const pueden = quienesPueden(c);
            const espera = minutosEntre(c.creadaEn, new Date().toISOString());
            return (
              <li key={c.id} className="space-y-2 rounded-xl border border-borde-soft px-3 py-2.5">
                <div className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-50 text-[13px] font-bold text-primary-700">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-texto">{c.cliente.nombre}</p>
                  <p className="text-[12px] text-texto-3">
                    {[servicios, preferido ? `con ${preferido} si se puede` : "", `esperando ${duracionTexto(Math.max(0, espera))}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                </div>
                <div className="flex items-center gap-2">
                  {pueden.length > 0 && (
                    <Select
                      aria-label={`Con quién atender a ${c.cliente.nombre}`}
                      className="min-w-0 flex-1 py-1.5 text-[13px]"
                      value={conQuien[c.id] ?? ""}
                      onChange={(e) =>
                        setConQuien((x) => ({ ...x, [c.id]: e.target.value ? Number(e.target.value) : "" }))
                      }
                    >
                      <option value="">{preferido ?? "El primero libre"}</option>
                      {pueden
                        .filter((r) => r.id !== c.recursoPreferidoId)
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.nombre}
                          </option>
                        ))}
                    </Select>
                  )}
                  <button
                    type="button"
                    onClick={() => atender(c)}
                    disabled={ocupado !== null}
                    className="ml-auto h-9 shrink-0 rounded-xl bg-primary-boton px-3.5 text-[13px] font-semibold text-white hover:bg-primary-boton-hover disabled:opacity-50"
                  >
                    Atender
                  </button>
                  <button
                    type="button"
                    onClick={() => seFue(c)}
                    disabled={ocupado !== null}
                    className="h-9 shrink-0 rounded-xl border border-borde bg-white px-3 text-[13px] text-texto-2 hover:bg-muted disabled:opacity-50"
                  >
                    Se fue
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {agregando && sucursalId && (
        <SinCita
          sucursalId={sucursalId}
          onClose={() => setAgregando(false)}
          onListo={(texto, atendida) => {
            setAgregando(false);
            // Si quedó esperando, se dice por qué; si arrancó, se ve en la agenda.
            setAviso(atendida ? "" : texto);
            onCambio();
          }}
        />
      )}
    </section>
  );
}
