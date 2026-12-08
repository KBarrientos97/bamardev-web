import { useRef, useState } from "react";
import { Boton, Cargando, Confirmar, ErrorMsg, Modal, Select } from "../../components/ui";
import { apiAcademia, CODIGOS_ACADEMIA } from "../../lib/academia/apiAcademia";
import { mensajeDelBackend } from "../../lib/academia/errores";
import { fechaCorta, horarioGrupo, nombreDe } from "../../lib/academia/formato";
import type { GrupoDeModulo, OpcionesModulos } from "../../lib/academia/tipos";
import { usePalabras } from "../../lib/academia/usePalabras";
import { ApiError } from "../../lib/api";
import { useApi } from "../../lib/useApi";

type Materia = OpcionesModulos["materias"][number];

const rotulo = (g: GrupoDeModulo) => `${horarioGrupo(g)}${g.docente ? ` · ${g.docente}` : ""}`;
const fechas = (g: GrupoDeModulo) => (g.desde && g.hasta ? `${fechaCorta(g.desde)} al ${fechaCorta(g.hasta)}` : "");

/**
 * «Mover módulos» (3-dic): por cada módulo del curso, dónde se cursa hoy y a
 * qué grupo pasa. Sirve para uno o para varios a la vez (dos grupos que se
 * juntan). Lo ya cursado, con nota o ya pagado al docente no se mueve, y se
 * dice por qué.
 */
export default function MoverModulos({
  inscripcionIds,
  quien,
  onCerrar,
  onMovido,
  onCursoEntero,
}: {
  inscripcionIds: number[];
  /** «Camila Rojas» o «3 estudiantes». */
  quien: string;
  onCerrar: () => void;
  onMovido: (aviso: string) => void;
  /** Cambiar el grupo del curso entero (sólo con uno). */
  onCursoEntero?: () => void;
}) {
  const p = usePalabras();
  const clave = inscripcionIds.join(",");
  const datos = useApi(() => apiAcademia.opcionesModulos(inscripcionIds), [clave]);
  const [destino, setDestino] = useState<Record<number, number>>({});
  const [moviendo, setMoviendo] = useState(false);
  const [error, setError] = useState("");
  const [lleno, setLleno] = useState<{ texto: string; grupoId: number; materiaIds: number[] } | null>(null);

  /** Algo ya se movió aunque el resto haya fallado: cerrar tiene que recargar. */
  const algoMovido = useRef(false);
  const cerrar = () => (algoMovido.current ? onMovido(`${quien}: se movió sólo una parte.`) : onCerrar());

  const materias = datos.datos?.materias ?? [];
  const elegidos = materias.filter((m) => destino[m.materia.id]);

  /** Un pedido por grupo de destino, con sus módulos. */
  async function guardar(pendientes: [number, number[]][], confirmado?: number) {
    setError("");
    setMoviendo(true);
    for (let i = 0; i < pendientes.length; i++) {
      const [grupoId, materiaIds] = pendientes[i];
      try {
        await apiAcademia.moverModulos({ inscripcionIds, materiaIds, grupoId, ...(confirmado === grupoId ? { confirmarSobreCupo: true } : {}) });
      } catch (e) {
        setMoviendo(false);
        // Lo que ya se movió se quita de la hoja y se vuelve a pedir.
        setDestino(Object.fromEntries(pendientes.slice(i).flatMap(([g, ids]) => ids.map((id) => [id, g]))));
        if (i > 0) {
          algoMovido.current = true;
          datos.recargar();
        }
        if (e instanceof ApiError && e.codigo === CODIGOS_ACADEMIA.GRUPO_LLENO) {
          setLleno({ texto: `${e.message} ¿Los pasás igual?`, grupoId, materiaIds });
        } else setError(mensajeDelBackend(e, "No se pudo mover"));
        return;
      }
    }
    setMoviendo(false);
    onMovido(`${quien}: módulos movidos.`);
  }

  function porGrupo(): [number, number[]][] {
    const mapa = new Map<number, number[]>();
    for (const m of elegidos) {
      const g = destino[m.materia.id];
      mapa.set(g, [...(mapa.get(g) ?? []), m.materia.id]);
    }
    return [...mapa];
  }

  /** El mismo grupo para este módulo y los que siguen, donde se pueda. */
  function enAdelante(desde: Materia, grupoId: number) {
    const nuevos = { ...destino };
    for (const m of materias) {
      if (m.materia.orden < desde.materia.orden || bloqueados(m).length) continue;
      if (m.destinos.some((g) => g.grupoId === grupoId) && !m.alumnos.every((a) => a.grupoId === grupoId)) nuevos[m.materia.id] = grupoId;
    }
    setDestino(nuevos);
  }

  if (lleno) {
    return (
      <Confirmar
        abierto
        titulo="El grupo está lleno"
        texto={lleno.texto}
        etiquetaOk="Pasarlos igual"
        onCancel={() => setLleno(null)}
        onOk={() => {
          const confirmado = lleno.grupoId;
          setLleno(null);
          void guardar(porGrupo(), confirmado);
        }}
      />
    );
  }

  return (
    <Modal
      abierto
      titulo={`Mover ${p.materias}`}
      subtitulo={quien}
      onClose={cerrar}
      cerrarAlClicAfuera={false}
      ancho="max-w-2xl"
      acciones={
        <>
          {onCursoEntero && (
            <Boton variante="ghost" className="sm:mr-auto" onClick={onCursoEntero}>
              Cambiar el curso entero
            </Boton>
          )}
          <Boton variante="ghost" onClick={cerrar}>
            Cancelar
          </Boton>
          <Boton disabled={!elegidos.length || moviendo} onClick={() => void guardar(porGrupo())}>
            {moviendo ? "Moviendo…" : elegidos.length > 1 ? `Mover ${elegidos.length} ${p.materias}` : "Mover"}
          </Boton>
        </>
      }
    >
      {datos.error && !datos.datos ? (
        <ErrorMsg onReintentar={datos.recargar}>{datos.error}</ErrorMsg>
      ) : !datos.datos ? (
        <Cargando />
      ) : (
        <div className="space-y-3">
          <ErrorMsg>{error}</ErrorMsg>
          <ul className="space-y-2.5">
            {materias.map((m) => {
              const no = bloqueados(m);
              const elegido = destino[m.materia.id] ?? 0;
              // Un grupo donde ya están todos no es un destino.
              const destinos = m.destinos.filter((g) => !m.alumnos.every((a) => a.grupoId === g.grupoId));
              const g = destinos.find((x) => x.grupoId === elegido);
              const hayMas = materias.some((x) => x.materia.orden > m.materia.orden);
              return (
                <li key={m.materia.id} className={`rounded-xl border p-3 ${elegido ? "border-primary-200 bg-primary-50/40" : "border-borde-soft"}`}>
                  <p className="text-sm font-semibold text-texto">
                    M{m.materia.orden} {m.materia.nombre}
                  </p>
                  <p className="text-[13px] text-texto-3">
                    Hoy: {m.actuales.map((a) => `${rotulo(a)}${fechas(a) ? ` (${fechas(a)})` : ""}`).join(" y ")}
                  </p>
                  {no.length > 0 ? (
                    <p className="mt-1.5 text-[13px] text-texto-4">
                      No se mueve: {inscripcionIds.length === 1 ? no[0].bloqueo : no.map((a) => `${a.nombre}, ${a.bloqueo}`).join("; ")}.
                    </p>
                  ) : destinos.length === 0 ? (
                    <p className="mt-1.5 text-[13px] text-texto-4">No hay otro grupo donde se dicte todavía.</p>
                  ) : (
                    <div className="mt-2 space-y-1.5">
                      <Select
                        aria-label={`Grupo para el M${m.materia.orden}`}
                        value={elegido || ""}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setDestino(({ [m.materia.id]: _, ...resto }) => (v ? { ...resto, [m.materia.id]: v } : resto));
                        }}
                      >
                        <option value="">Se queda donde está</option>
                        {destinos.map((x) => (
                          <option key={x.grupoId} value={x.grupoId}>
                            {rotulo(x)} · {x.sede ? nombreDe(x.sede) : ""} · {x.cursan}
                            {x.cupo != null ? `/${x.cupo}` : ""}
                          </option>
                        ))}
                      </Select>
                      {g && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[12px] text-texto-3">
                            Se dicta del {fechas(g)}
                            {g.cupo != null && g.cursan + inscripcionIds.length > g.cupo ? " · pasa el cupo" : ""}
                          </span>
                          {hayMas && (
                            <button type="button" className="min-h-9 text-[13px] font-semibold text-primary-700 hover:underline" onClick={() => enAdelante(m, g.grupoId)}>
                              Igual de acá en adelante
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="text-[12px] text-texto-4">
            Lo pagado no cambia. Las cuotas pendientes que vencían al empezar el {p.materia} pasan a vencer cuando empieza en el grupo nuevo.
          </p>
        </div>
      )}
    </Modal>
  );
}

const bloqueados = (m: Materia) => m.alumnos.filter((a) => a.bloqueo);
