import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Paginacion } from "../../components/Paginacion";
import { Cargando, ErrorMsg, Vacio } from "../../components/ui";
import { apiAcademia } from "../../lib/academia/apiAcademia";
import { fechaCorta, horarioGrupo, nombreAlumno } from "../../lib/academia/formato";
import type { AlumnoDelGrupo, FilaSupervision } from "../../lib/academia/tipos";
import { useFiltroSede } from "../../lib/academia/useFiltroSede";
import { usePalabras } from "../../lib/academia/usePalabras";
import { rutaCobroInscripcion } from "../../lib/academia/vista";
import { capitalizar, fechaLarga } from "../../lib/agenda/horaAgenda";
import { fmtMoney } from "../../lib/format";
import { veMontosAcademia } from "../../lib/permisosAcademia";
import { usePaginado } from "../../lib/paginado";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";
import { BotonFila, ChipsFiltro, EncabezadoPagina, PaginaAcademia, Tarjeta } from "./piezas";

const Pendientes = lazy(() => import("./control/Pendientes"));

type Pestana = "grupos" | "docentes" | "control";

/**
 * Supervisión (rehecha el 7-dic): lo que el dueño mira de un vistazo; lo único
 * que se hace desde acá es cobrarle a quien está en deuda. Cada pantalla habla de una sola cosa, para no mezclar números:
 *   · «Grupos»: los números de todo el instituto y una tarjeta por grupo.
 *   · «Docentes»: cada docente con los grupos que lleva.
 *   · «Control»: lo que conviene mirar en el mes (venía del Panel de control).
 *   · Un grupo (al tocarlo): sus números y sus estudiantes en «En deuda» y
 *     «Al día», con la marca del uniforme y dónde estaban antes.
 *
 * «En deuda» / «Al día» es siempre sobre el módulo en curso: si le falta pagar
 * algo de ese módulo (vencido o no), está en deuda.
 */
export default function Supervision() {
  const p = usePalabras();
  const { usuario, puede } = useAuth();
  const sede = useFiltroSede();
  // Un rol armado a mano puede tener sólo una de las dos cosas.
  const mira = puede("academia_supervision");
  const controla = puede("academia_control");
  const datos = useApi(() => (mira ? apiAcademia.supervision(sede.sucursalId) : Promise.resolve(null)), [sede.sucursalId, mira]);
  const [params] = useSearchParams();
  const [elegida, setPestana] = useState<Pestana>(params.get("ver") === "control" ? "control" : "grupos");
  const pestana: Pestana = !mira ? "control" : elegida === "control" && !controla ? "grupos" : elegida;
  const [grupoId, setGrupoId] = useState<number | null>(null);
  const d = datos.datos;
  // Sin permiso de montos el backend manda `pagaron`/`deben` en null: no se muestra «Pagó» a medias.
  const veMontos = veMontosAcademia(usuario);
  const elegido = d?.grupos.find((g) => g.grupoId === grupoId) ?? null;
  const deuda = {
    cuantos: d?.grupos.reduce((t, g) => t + (enDeudaDe(g) ?? 0), 0) ?? 0,
    monto: d?.grupos.reduce((t, g) => t + (g.debeModulo ?? 0), 0) ?? 0,
  };
  // La sede sólo se nombra cuando hay más de una a la vista.
  const conSede = !!sede.variasSedes && sede.sucursalId == null;

  return (
    <PaginaAcademia>
      {elegido && d ? (
        <DetalleGrupo key={elegido.grupoId} g={elegido} grupos={d.grupos} veMontos={veMontos} onVolver={() => setGrupoId(null)} />
      ) : (
        <>
          <EncabezadoPagina titulo="Supervisión" bajada={d ? capitalizar(fechaLarga(d.fecha)) : "Hoy"} />
          {sede.selector}
          {mira && (
            <ChipsFiltro<Pestana>
              etiqueta="Qué mirar"
              valor={pestana}
              onChange={setPestana}
              opciones={[
                { clave: "grupos", label: "Grupos", n: d?.grupos.length },
                { clave: "docentes", label: `${p.Docente}s` },
                ...(controla ? [{ clave: "control" as const, label: "Control" }] : []),
              ]}
            />
          )}
          {pestana === "control" ? (
            <Suspense fallback={<Cargando />}>
              <Pendientes sucursalId={sede.sucursalId} variasSedes={!!sede.variasSedes} />
            </Suspense>
          ) : datos.error && !d ? (
            <ErrorMsg onReintentar={datos.recargar}>{datos.error}</ErrorMsg>
          ) : !d ? (
            <Cargando />
          ) : (
            <>
              {pestana === "grupos" ? (
                <>
                  <Numeros>
                    <Numero etiqueta="Cursando" valor={String(d.resumen.estudiantes)} />
                    {veMontos && d.resumen.deben != null && (
                      <Numero etiqueta="En deuda" valor={String(deuda.cuantos)} pie={deuda.monto > 0 ? fmtMoney(deuda.monto) : undefined} urgente={deuda.cuantos > 0} />
                    )}
                    <Numero etiqueta="Sin uniforme" valor={String(d.resumen.sinUniforme)} urgente={d.resumen.sinUniforme > 0} />
                    <Numero etiqueta="Congelados" valor={String(d.resumen.congelados)} />
                  </Numeros>
                  <Grupos grupos={d.grupos} veMontos={veMontos} conSede={conSede} onElegir={setGrupoId} />
                </>
              ) : (
                <Docentes grupos={d.grupos} conSede={conSede} onElegir={setGrupoId} />
              )}
            </>
          )}
        </>
      )}
    </PaginaAcademia>
  );
}

/** Las tarjetas de los grupos: se toca una y se ve ese grupo. */
function Grupos({ grupos, veMontos, conSede, onElegir }: { grupos: FilaSupervision[]; veMontos: boolean; conSede: boolean; onElegir: (id: number) => void }) {
  const p = usePalabras();
  if (grupos.length === 0) return <Vacio icono="calendar" titulo="No hay grupos en curso" />;
  return (
    <ul aria-label="Grupos en curso" className="grid gap-3 lg:grid-cols-2">
      {grupos.map((g) => (
        <li key={g.grupoId}>
          <button
            type="button"
            onClick={() => onElegir(g.grupoId)}
            aria-label={`Ver ${g.carrera.nombre} ${horarioGrupo(g)}`}
            className="card block w-full p-4 text-left hover:border-primary-200"
          >
            <span className="flex items-start gap-2">
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold text-texto">{horarioGrupo(g)}</span>
                <span className="block truncate text-[13px] text-texto-3">
                  {g.carrera.nombre} · M{g.modulo.orden} · {g.inscritos} {g.inscritos === 1 ? p.alumno : p.alumnos}
                  {conSede && g.sede ? ` · ${g.sede.nombre}` : ""}
                </span>
                <span className="block truncate text-[13px] text-texto-3">
                  {p.Docente}: {g.docente?.nombre ?? "sin asignar"}
                </span>
              </span>
              <Icon name="chevronRight" size={18} className="shrink-0 text-texto-4" />
            </span>
            <span className="mt-3 grid grid-cols-3 gap-2">
              <Dato etiqueta="Al día" valor={veMontos && g.pagaron != null ? String(g.pagaron) : "—"} />
              <Dato etiqueta="En deuda" valor={veMontos && enDeudaDe(g) != null ? String(enDeudaDe(g)) : "—"} alerta={veMontos && !!enDeudaDe(g)} />
              <Dato etiqueta="Sin uniforme" valor={String(Math.max(0, g.inscritos - g.conUniforme))} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Los docentes y los grupos que llevan hoy (el del módulo en curso de cada grupo). */
function Docentes({ grupos, conSede, onElegir }: { grupos: FilaSupervision[]; conSede: boolean; onElegir: (id: number) => void }) {
  const p = usePalabras();
  const porDocente = useMemo(() => {
    const mapa = new Map<string, { clave: string; nombre: string; grupos: FilaSupervision[] }>();
    for (const g of grupos) {
      const clave = g.docente ? `d${g.docente.personalId}` : "sin";
      const fila = mapa.get(clave) ?? { clave, nombre: g.docente?.nombre ?? `Sin ${p.docente}`, grupos: [] };
      fila.grupos.push(g);
      mapa.set(clave, fila);
    }
    // Por nombre, y los grupos sin docente al final.
    return [...mapa.values()].sort((a, b) => Number(a.clave === "sin") - Number(b.clave === "sin") || a.nombre.localeCompare(b.nombre, "es"));
  }, [grupos, p.docente]);
  if (porDocente.length === 0) return <Vacio icono="users" titulo="No hay grupos en curso" />;
  return (
    <div className="grid items-start gap-3 lg:grid-cols-2">
      {porDocente.map((doc) => (
        <Tarjeta
          key={doc.clave}
          id={`t-${doc.clave}`}
          titulo={doc.nombre}
          bajada={`${doc.grupos.length} ${doc.grupos.length === 1 ? "grupo" : "grupos"}`}
          sinRelleno
        >
          <ul className="divide-y divide-borde-soft">
            {doc.grupos.map((g) => (
              <li key={g.grupoId}>
                <button type="button" onClick={() => onElegir(g.grupoId)} className="flex min-h-12 w-full items-center gap-2 px-4 py-2.5 text-left hover:bg-muted sm:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-texto">{horarioGrupo(g)}</span>
                    <span className="block truncate text-[12px] text-texto-3">
                      {g.carrera.nombre} · {g.inscritos} {p.alumnos}
                      {conSede && g.sede ? ` · ${g.sede.nombre}` : ""}
                    </span>
                  </span>
                  <Icon name="chevronRight" size={16} className="shrink-0 text-texto-4" />
                </button>
              </li>
            ))}
          </ul>
        </Tarjeta>
      ))}
    </div>
  );
}

type Bloque = "deuda" | "alDia" | "otros" | "congelado" | "retirado";

const BLOQUES: { clave: Bloque; titulo: string; punto: string; cabeza: string }[] = [
  { clave: "deuda", titulo: "En deuda", punto: "bg-red-500", cabeza: "bg-danger-bg" },
  { clave: "alDia", titulo: "Al día", punto: "bg-emerald-500", cabeza: "bg-primary-50" },
  { clave: "otros", titulo: "Sin cuota en este módulo", punto: "bg-slate-400", cabeza: "bg-muted" },
  { clave: "congelado", titulo: "Congelados", punto: "bg-sky-500", cabeza: "bg-muted" },
  { clave: "retirado", titulo: "Retirados", punto: "bg-slate-400", cabeza: "bg-muted" },
];

/** A cuántos del grupo les falta pagar el módulo (un backend anterior no lo manda). */
function enDeudaDe(g: FilaSupervision): number | null {
  if (g.enDeuda !== undefined) return g.enDeuda;
  return g.pagaron != null ? Math.max(0, g.inscritos - g.pagaron) : null;
}

function bloqueDe(a: AlumnoDelGrupo, veMontos: boolean): Bloque {
  if (a.estado === "CONGELADA") return "congelado";
  if (a.estado === "RETIRADA") return "retirado";
  if (veMontos && (a.estadoPago === "SIN_PAGAR" || a.estadoPago === "ABONO")) return "deuda";
  if (veMontos && a.estadoPago === "PAGADO") return "alDia";
  // Sin ver montos, o sin cuota en este módulo (p. ej. lo cursa en otro grupo).
  return "otros";
}

/** Un grupo solo: quién lo da, sus números y sus estudiantes separados por pago. */
function DetalleGrupo({ g, grupos, veMontos, onVolver }: { g: FilaSupervision; grupos: FilaSupervision[]; veMontos: boolean; onVolver: () => void }) {
  const p = usePalabras();
  const { puede } = useAuth();
  const cobra = puede("academia_cobrar");
  const detalle = useApi(() => apiAcademia.grupo(g.grupoId), [g.grupoId]);
  const lista = usePaginado((pg) => apiAcademia.alumnosDelGrupo(g.grupoId, "todos", pg), [g.grupoId], 50);
  // «Todos» no trae a los congelados (van aparte y sólo para quien ve la plata): se piden y van en su bloque.
  const congelados = useApi(
    () => (veMontos ? apiAcademia.alumnosDelGrupo(g.grupoId, "congelados", { page: 1, pageSize: 50 }) : Promise.resolve(null)),
    [g.grupoId, veMontos],
  );
  const filas = [...lista.items, ...(congelados.datos?.items ?? [])];
  const materias = detalle.datos?.materiasGrupo ?? [];
  const variosDocentes = new Set(materias.map((m) => m.docente?.personalId ?? 0)).size > 1;
  const nombreDeGrupo = (id: number | undefined) => {
    const o = id != null ? grupos.find((x) => x.grupoId === id) : null;
    return o ? `${o.carrera.nombre} ${horarioGrupo(o)}` : "otro grupo";
  };
  // Se llega tocando una tarjeta que puede estar muy abajo: el grupo se lee desde arriba.
  const arriba = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Sin devolver nada: en Chrome `scrollIntoView` puede devolver una promesa y React la tomaría como limpieza.
    arriba.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  return (
    <>
      <div ref={arriba}>
        <button type="button" onClick={onVolver} className="-ml-1 mb-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary-700 hover:underline">
          <Icon name="chevronLeft" size={16} />
          Todos los grupos
        </button>
        <h1 className="text-xl font-bold text-texto sm:text-2xl">{horarioGrupo(g)}</h1>
        <p className="text-sm text-texto-3">{[g.carrera.nombre, `Módulo ${g.modulo.orden}`, g.aula].filter(Boolean).join(" · ")}</p>
      </div>

      <Numeros>
        {veMontos && g.pagaron != null ? (
          <>
            <Numero etiqueta="Al día" valor={String(g.pagaron)} />
            <Numero etiqueta="En deuda" valor={String(enDeudaDe(g) ?? 0)} pie={g.debeModulo ? fmtMoney(g.debeModulo) : undefined} urgente={!!enDeudaDe(g)} />
          </>
        ) : (
          <Numero etiqueta={p.Alumnos} valor={String(g.inscritos)} />
        )}
        <Numero etiqueta="Sin uniforme" valor={String(Math.max(0, g.inscritos - g.conUniforme))} urgente={g.conUniforme < g.inscritos} />
      </Numeros>

      <div className="card px-4 py-3 sm:px-5">
        {variosDocentes ? (
          <>
            <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-texto-4">{p.Docente} por módulo</p>
            <ul className="space-y-1.5">
              {materias.map((m) => (
                <li key={m.id} className="flex items-baseline gap-2 text-sm">
                  <span className={`w-7 shrink-0 font-bold ${m.materia.orden === g.modulo.orden ? "text-primary-700" : "text-texto-4"}`}>M{m.materia.orden}</span>
                  <span className="min-w-0 truncate font-medium text-texto">{m.docente?.nombre ?? "sin asignar"}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-texto-3">
            {p.Docente}: <span className="font-semibold text-texto">{g.docente?.nombre ?? "sin asignar"}</span>
          </p>
        )}
      </div>

      {lista.error && filas.length === 0 ? (
        <ErrorMsg>{lista.error}</ErrorMsg>
      ) : lista.cargando && filas.length === 0 ? (
        <Cargando />
      ) : filas.length === 0 ? (
        <Vacio icono="users" titulo={`Este grupo no tiene ${p.alumnos}`} />
      ) : (
        BLOQUES.map((b) => {
          const suyos = filas.filter((a) => bloqueDe(a, veMontos) === b.clave);
          if (suyos.length === 0) return null;
          return (
            <section key={b.clave} aria-label={b.titulo} className="card overflow-hidden">
              <h2 className={`flex items-center gap-2 border-b border-borde-soft px-4 py-2.5 text-sm font-bold text-texto sm:px-5 ${b.cabeza}`}>
                <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${b.punto}`} />
                {b.clave === "otros" && !veMontos ? p.Alumnos : b.titulo}
                <span className="ml-auto tabular-nums text-texto-3">{suyos.length}</span>
              </h2>
              <ul className="divide-y divide-borde-soft">
                {suyos.map((a) => (
                  <Estudiante
                    key={a.inscripcionId}
                    a={a}
                    conDeuda={b.clave === "deuda"}
                    cobrar={cobra && b.clave === "deuda" ? rutaCobroInscripcion(a.inscripcionId, g.sede, a.debeModulo ?? undefined) : null}
                    nombreDeGrupo={nombreDeGrupo}
                  />
                ))}
              </ul>
            </section>
          );
        })
      )}
      <Paginacion {...lista.paginacion} />
    </>
  );
}

/** Nombre (con cuánto debe y dónde estaba antes) a la izquierda; el uniforme y «Cobrar» a la derecha. */
function Estudiante({
  a,
  conDeuda,
  cobrar,
  nombreDeGrupo,
}: {
  a: AlumnoDelGrupo;
  conDeuda: boolean;
  /** La dirección del cobro de lo que debe; null si no corresponde o no puede cobrar. */
  cobrar: string | null;
  nombreDeGrupo: (id: number | undefined) => string;
}) {
  const movimientos: string[] = [];
  if (a.vinoDe) movimientos.push(`Antes estaba en ${a.vinoDe}`);
  // Viene de otro grupo sólo por algunos módulos.
  if (a.propio === false) {
    const mods = (a.modulosAca ?? []).map((m) => `M${m}`).join(", ");
    movimientos.push(`Viene de ${nombreDeGrupo(a.grupoPropioId)}${mods ? ` (${mods})` : ""}`);
  }
  // Es de este grupo pero cursa módulos en otro.
  for (const f of a.modulosFuera ?? []) movimientos.push(`M${f.materiaOrden} lo cursa en ${f.grupo}`);

  return (
    <li className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-texto">{nombreAlumno(a.alumno)}</span>
        {conDeuda && !!a.debeModulo && (
          <span className="block text-[13px] font-semibold tabular-nums text-danger-text">
            Debe {fmtMoney(a.debeModulo)}
            {a.venceModulo ? <span className="font-normal text-texto-3"> · vence {fechaCorta(a.venceModulo)}</span> : null}
          </span>
        )}
        {movimientos.map((t) => (
          <span key={t} className="block text-[12px] text-texto-3">
            {t}
          </span>
        ))}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5">
        {a.uniforme != null && (
          <span className={`inline-flex items-center gap-1 text-[12px] font-semibold ${a.uniforme ? "text-primary-700" : "text-danger-text"}`}>
            <Icon name={a.uniforme ? "check" : "x"} size={14} />
            {a.uniforme ? "Con uniforme" : "Sin uniforme"}
          </span>
        )}
        {cobrar && (
          <BotonFila icono="dollar" a={cobrar} aria-label={`Cobrar a ${nombreAlumno(a.alumno)}`}>
            Cobrar
          </BotonFila>
        )}
      </span>
    </li>
  );
}

/** La franja de números: siempre de lo que se está mirando (el instituto o un grupo). */
function Numeros({ children }: { children: React.ReactNode }) {
  return <div className="card flex divide-x divide-borde-soft py-3">{children}</div>;
}

function Numero({ etiqueta, valor, pie, urgente }: { etiqueta: string; valor: string; pie?: string; urgente?: boolean }) {
  return (
    <div className="min-w-0 flex-1 px-1.5 text-center sm:px-4">
      <span className={`block text-2xl font-bold tabular-nums ${urgente ? "text-danger-text" : "text-texto"}`}>{valor}</span>
      <span className="block text-[11px] font-semibold leading-tight text-texto-3 sm:text-[13px]">{etiqueta}</span>
      {pie && <span className="block truncate text-[11px] text-texto-4 sm:text-[12px]">{pie}</span>}
    </div>
  );
}

/** Un dato chico de la tarjeta de un grupo. */
function Dato({ etiqueta, valor, alerta }: { etiqueta: string; valor: string; alerta?: boolean }) {
  return (
    <span className={`block min-w-0 rounded-lg px-2 py-1.5 text-center ${alerta ? "bg-danger-bg" : "bg-muted"}`}>
      <span className={`block text-sm font-bold tabular-nums ${alerta ? "text-danger-text" : "text-texto"}`}>{valor}</span>
      <span className={`block truncate text-[11px] ${alerta ? "text-danger-text" : "text-texto-3"}`}>{etiqueta}</span>
    </span>
  );
}
