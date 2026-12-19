import { useEffect, useState } from "react";
import { Boton, Cargando, ErrorMsg, Input, Modal } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { apiMarcado, type PersonaQueMarca } from "../../lib/marcado/apiMarcado";
import {
  aplanar,
  copiarADiasHabiles,
  DIAS,
  erroresDelHorario,
  type HorarioPorDia,
  MAX_TRAMOS_POR_DIA,
  NOMBRE_DIA,
  porDia,
} from "../../lib/marcado/asistencia";

/**
 * El horario de una persona (17-dic-2026): hasta 3 tramos por día (el turno
 * cortado: mañana y tarde). Con él, la asistencia calcula el atraso, la salida
 * antes de hora y la falta. Se guarda entero: reemplaza al anterior.
 */
export default function EditorHorario({
  persona,
  onClose,
  onGuardado,
}: {
  persona: PersonaQueMarca | null;
  onClose: () => void;
  onGuardado: (mensaje: string) => void;
}) {
  const [horario, setHorario] = useState<HorarioPorDia | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    setHorario(null);
    setError(null);
    if (!persona) return;
    let vigente = true;
    apiMarcado
      .horario(persona.id)
      .then((r) => vigente && setHorario(porDia(r.tramos)))
      .catch((e: Error) => vigente && setError(e.message));
    return () => {
      vigente = false;
    };
  }, [persona]);

  const cambiar = (dia: number, i: number, campo: "desde" | "hasta", valor: string) =>
    setHorario((h) => h && { ...h, [dia]: h[dia].map((t, j) => (j === i ? { ...t, [campo]: valor } : t)) });
  const agregar = (dia: number) =>
    setHorario((h) => {
      if (!h) return h;
      // El tramo nuevo arranca donde terminó el anterior: casi siempre es la tarde.
      const ultimo = h[dia][h[dia].length - 1];
      const nuevo = ultimo ? { desde: ultimo.hasta, hasta: "" } : { desde: "09:00", hasta: "18:00" };
      return { ...h, [dia]: [...h[dia], nuevo] };
    });
  const quitar = (dia: number, i: number) => setHorario((h) => h && { ...h, [dia]: h[dia].filter((_, j) => j !== i) });

  const guardar = async () => {
    if (!persona || !horario) return;
    const errores = erroresDelHorario(horario);
    if (errores.length) {
      setError(errores.join(" "));
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await apiMarcado.guardarHorario(persona.id, aplanar(horario));
      onGuardado(`Listo: quedó el horario de ${persona.nombre}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto={!!persona}
      titulo={`Horario de ${persona?.nombre ?? ""}`}
      subtitulo="Con su horario se calculan los atrasos, las salidas antes de hora y las faltas."
      onClose={onClose}
      cerrarAlClicAfuera={false}
      ancho="max-w-2xl"
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose}>
            Cancelar
          </Boton>
          <Boton onClick={() => void guardar()} disabled={!horario || guardando}>
            {guardando ? "Guardando…" : "Guardar horario"}
          </Boton>
        </>
      }
    >
      {!horario ? (
        error ? <ErrorMsg>{error}</ErrorMsg> : <Cargando />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] text-texto-3">Un día sin tramos es su día libre: ese día no cuenta como falta.</p>
            <Boton
              variante="soft"
              icono="copiar"
              onClick={() => setHorario((h) => h && copiarADiasHabiles(h))}
              disabled={horario[1].length === 0}
              title="Copia el horario del lunes de martes a viernes"
            >
              Copiar el lunes a los días hábiles
            </Boton>
          </div>
          <ErrorMsg>{error}</ErrorMsg>
          <ul className="divide-y divide-borde rounded-xl border border-borde">
            {DIAS.map((dia) => (
              <li key={dia} className="flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-start">
                <span className="w-24 shrink-0 pt-2 text-[14px] font-semibold text-texto">{NOMBRE_DIA[dia]}</span>
                <div className="flex-1 space-y-2">
                  {horario[dia].length === 0 && <p className="pt-2 text-[13px] text-texto-4">Libre</p>}
                  {horario[dia].map((t, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <div className="w-32">
                        <Input
                          type="time"
                          value={t.desde}
                          onChange={(e) => cambiar(dia, i, "desde", e.target.value)}
                          aria-label={`${NOMBRE_DIA[dia]}, tramo ${i + 1}: desde`}
                        />
                      </div>
                      <span className="text-texto-4">a</span>
                      <div className="w-32">
                        <Input
                          type="time"
                          value={t.hasta}
                          onChange={(e) => cambiar(dia, i, "hasta", e.target.value)}
                          aria-label={`${NOMBRE_DIA[dia]}, tramo ${i + 1}: hasta`}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => quitar(dia, i)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-texto-4 hover:bg-muted hover:text-danger-text"
                        aria-label={`Quitar el tramo ${i + 1} del ${NOMBRE_DIA[dia].toLowerCase()}`}
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    </div>
                  ))}
                </div>
                {horario[dia].length < MAX_TRAMOS_POR_DIA && (
                  <button
                    type="button"
                    onClick={() => agregar(dia)}
                    className="shrink-0 self-start rounded-lg px-2.5 py-2 text-[13px] font-semibold text-primary-700 hover:bg-primary-50"
                  >
                    {horario[dia].length ? "+ Otro tramo" : "+ Agregar horario"}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="text-[12px] text-texto-4">
            Turno cortado: un tramo para la mañana y otro para la tarde. Hasta medianoche, poné 23:59.
          </p>
          {/* Antes cambiar el horario reescribía los días anteriores y aparecían
              faltas que nunca existieron: ahora vale desde hoy. */}
          <p className="text-[12px] text-texto-4">
            Los cambios valen desde hoy: los días anteriores se siguen midiendo con el horario de antes.
          </p>
        </div>
      )}
    </Modal>
  );
}
