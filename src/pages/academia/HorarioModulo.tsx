import { useState } from "react";
import { Boton, Campo, ErrorMsg, Input, Modal, Select } from "../../components/ui";
import { apiAcademia } from "../../lib/academia/apiAcademia";
import { mensajeDelBackend } from "../../lib/academia/errores";
import { diasEnPalabras, fechaCorta, nombreDe, SEMANA } from "../../lib/academia/formato";
import type { CambioDeHorario, GrupoDetalle, HorarioClases, HorarioModuloInput } from "../../lib/academia/tipos";
import { usePalabras } from "../../lib/academia/usePalabras";
import { isoDia } from "../../lib/format";

const NOMBRE_DIA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const LETRA = ["D", "L", "M", "X", "J", "V", "S"];

const texto = (h: HorarioClases) => `${diasEnPalabras(h.dias)}, ${h.horaInicio} a ${h.horaFin}`;
const clave = (h: HorarioClases) => `${[...h.dias].sort().join("")} ${h.horaInicio} ${h.horaFin}`;

/** Los módulos a los que todavía se les puede cambiar el horario: los no terminados. */
export function modulosPorCursar(g: GrupoDetalle) {
  const hoy = isoDia(new Date());
  return g.materiasGrupo.filter((m) => m.hasta >= hoy).sort((a, b) => a.materia.orden - b.materia.orden);
}

/**
 * Pasar UN módulo del grupo a otros días u otra hora (Derick, 7-dic: en marzo
 * el módulo 3 pasa a martes, jueves y sábado). Son dos pasos: elegir y mirar
 * qué cambia. Hasta «Confirmar» no se toca nada.
 */
export default function HorarioModulo({
  grupo: g,
  orden,
  onCerrar,
  onCambiado,
}: {
  grupo: GrupoDetalle;
  /** El módulo que viene elegido; si ya terminó, el primero que falta. */
  orden?: number;
  onCerrar: () => void;
  onCambiado: (aviso: string) => void;
}) {
  const p = usePalabras();
  const modulos = modulosPorCursar(g);
  const delGrupo: HorarioClases = { dias: g.dias, horaInicio: g.horaInicio, horaFin: g.horaFin };
  const primero = modulos.find((m) => m.materia.orden === orden) ?? modulos[0];

  const [materiaId, setMateriaId] = useState(primero?.materia.id ?? 0);
  const modulo = modulos.find((m) => m.materia.id === materiaId) ?? primero;
  const actual = modulo?.horario ?? delGrupo;
  const [nuevo, setNuevo] = useState<HorarioClases>(actual);
  const [previa, setPrevia] = useState<{ cambio: HorarioModuloInput; r: CambioDeHorario } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  if (!modulo) return null;

  const incompleto = !nuevo.dias.length || !nuevo.horaInicio || !nuevo.horaFin;
  const alReves = !incompleto && nuevo.horaFin <= nuevo.horaInicio;
  const igual = !incompleto && clave(nuevo) === clave(actual);

  function elegir(id: number) {
    const m = modulos.find((x) => x.materia.id === id);
    setMateriaId(id);
    setNuevo(m?.horario ?? delGrupo);
    setError("");
  }

  function cambiar(cambios: Partial<HorarioClases>) {
    setNuevo((x) => ({ ...x, ...cambios }));
    setError("");
  }

  async function enviar(cambio: HorarioModuloInput, confirmar: boolean) {
    setOcupado(true);
    setError("");
    try {
      const r = await apiAcademia.horarioDelModulo(g.id, materiaId, confirmar ? { ...cambio, confirmar } : cambio);
      if (confirmar) onCambiado(`M${r.modulo.orden} quedó ${texto(r.despues)}.`);
      else setPrevia({ cambio, r });
    } catch (e) {
      setError(mensajeDelBackend(e, "No se pudo cambiar el horario"));
    } finally {
      setOcupado(false);
    }
  }

  const subtitulo = `${nombreDe(g.carrera)} · hoy ${texto(delGrupo)}`;

  if (previa) {
    const { r, cambio } = previa;
    return (
      <Modal
        abierto
        titulo={`Confirmar el horario del M${r.modulo.orden}`}
        subtitulo={r.modulo.nombre}
        onClose={onCerrar}
        cerrarAlClicAfuera={false}
        acciones={
          <>
            <Boton
              variante="ghost"
              disabled={ocupado}
              onClick={() => {
                setPrevia(null);
                setError("");
              }}
            >
              Volver
            </Boton>
            <Boton disabled={ocupado} onClick={() => void enviar(cambio, true)}>
              {ocupado ? "Cambiando…" : "Confirmar"}
            </Boton>
          </>
        }
      >
        <div className="space-y-4">
          <dl className="space-y-2">
            <div className="rounded-xl bg-muted px-3.5 py-2.5">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-texto-4">Antes</dt>
              <dd className="text-sm text-texto-2">{texto(r.antes)}</dd>
            </div>
            <div className="rounded-xl border border-primary-200 bg-primary-50 px-3.5 py-2.5">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-primary-700">Queda</dt>
              <dd className="text-base font-bold text-texto">{texto(r.despues)}</dd>
            </div>
          </dl>
          <ul className="list-disc space-y-1 pl-5 text-sm text-texto-2">
            <li>
              Se quitan {r.clasesQueSeQuitan} clases y se ponen {r.clasesNuevas}
              {r.desde && r.hasta ? `, del ${fechaCorta(r.desde)} al ${fechaCorta(r.hasta)}` : ""}.
            </li>
            <li>
              {r.estudiantes === 1 ? `1 ${p.alumno} cursa` : `${r.estudiantes} ${p.alumnos} cursan`} este {p.materia}: hay que avisarles.
            </li>
            <li>No cambian los pagos, las notas, las fechas, las clases ya dadas ni los otros {p.materias}.</li>
          </ul>
          {r.avisos.length > 0 && (
            <ul role="alert" className="space-y-1 rounded-xl border border-warning-text/30 px-3.5 py-2.5 text-sm text-warning-text">
              {r.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
          <ErrorMsg>{error}</ErrorMsg>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      abierto
      titulo="Cambiar horario"
      subtitulo={subtitulo}
      onClose={onCerrar}
      cerrarAlClicAfuera={false}
      acciones={
        <>
          <Boton variante="ghost" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton disabled={ocupado || incompleto || alReves || igual} onClick={() => void enviar(nuevo, false)}>
            {ocupado ? "Revisando…" : "Ver qué cambia"}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <Campo label={`Qué ${p.materia}`}>
          <Select value={materiaId} onChange={(e) => elegir(Number(e.target.value))}>
            {modulos.map((m) => (
              <option key={m.id} value={m.materia.id}>
                M{m.materia.orden} {m.materia.nombre} · {fechaCorta(m.desde)} al {fechaCorta(m.hasta)}
              </option>
            ))}
          </Select>
        </Campo>

        <div>
          <span id="et-dias-modulo" className="mb-1.5 block text-[13px] font-semibold text-texto-2">
            Días de clase
          </span>
          <div role="group" aria-labelledby="et-dias-modulo" className="flex flex-wrap gap-1.5">
            {SEMANA.map((d) => {
              const on = nuevo.dias.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={NOMBRE_DIA[d]}
                  onClick={() => cambiar({ dias: on ? nuevo.dias.filter((x) => x !== d) : [...nuevo.dias, d] })}
                  className={`h-11 w-11 rounded-xl border text-sm font-semibold transition-colors sm:h-10 sm:w-10 ${
                    on ? "border-primary bg-primary-boton text-white" : "border-borde bg-white text-texto-3 hover:border-primary-200 hover:bg-muted"
                  }`}
                >
                  {LETRA[d]}
                </button>
              );
            })}
          </div>
          <p className={`mt-1.5 text-xs ${nuevo.dias.length ? "text-texto-3" : "text-warning-text"}`}>
            {nuevo.dias.length ? diasEnPalabras(nuevo.dias) : "Elegí al menos un día"}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Campo label="Desde">
            <Input type="time" value={nuevo.horaInicio} onChange={(e) => cambiar({ horaInicio: e.target.value })} />
          </Campo>
          <Campo label="Hasta">
            <Input type="time" value={nuevo.horaFin} onChange={(e) => cambiar({ horaFin: e.target.value })} />
          </Campo>
        </div>
        {alReves && <p className="text-xs text-warning-text">La hora «hasta» tiene que ser después de la de «desde».</p>}

        {modulo.horario && (
          <Boton variante="ghost" className="w-full" disabled={ocupado} onClick={() => void enviar({ delGrupo: true }, false)}>
            Volver al horario del grupo
          </Boton>
        )}
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}
