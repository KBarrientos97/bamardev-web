import { useMemo, useState } from "react";
import { Paginacion } from "../../components/Paginacion";
import { Cargando, ErrorMsg, Select, Vacio } from "../../components/ui";
import { apiAcademia } from "../../lib/academia/apiAcademia";
import { horarioGrupo, nombreAlumno } from "../../lib/academia/formato";
import type { AlumnoDelGrupo, FilaSupervision } from "../../lib/academia/tipos";
import { useFiltroSede } from "../../lib/academia/useFiltroSede";
import { usePalabras } from "../../lib/academia/usePalabras";
import { capitalizar, fechaLarga } from "../../lib/agenda/horaAgenda";
import { fmtMoney } from "../../lib/format";
import { veMontosAcademia } from "../../lib/permisosAcademia";
import { usePaginado } from "../../lib/paginado";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";
import { Chip, EncabezadoPagina, PaginaAcademia, Tarjeta } from "./piezas";

/**
 * Supervisión (rehecha el 7-dic): lo que el dueño mira de un vistazo, sin
 * cuentas ni gráficos. Arriba, los números del instituto. Se elige un grupo y
 * salen su docente y la lista de estudiantes: quién pagó el módulo en curso,
 * quién tiene uniforme y a quién movieron de grupo. Sin elegir, una fila por
 * grupo y, aparte, los docentes con los grupos que llevan. Sólo lectura: lo que
 * haya que hacer se hace desde el calendario.
 */
export default function Supervision() {
  const p = usePalabras();
  const { usuario } = useAuth();
  const sede = useFiltroSede();
  const datos = useApi(() => apiAcademia.supervision(sede.sucursalId), [sede.sucursalId]);
  const [grupoId, setGrupoId] = useState<number | null>(null);
  const d = datos.datos;
  // Sin permiso de montos el backend manda `pagaron`/`deben` en null: no se muestra «Pagó» a medias.
  const veMontos = veMontosAcademia(usuario);
  const elegido = d?.grupos.find((g) => g.grupoId === grupoId) ?? null;

  return (
    <PaginaAcademia>
      <EncabezadoPagina titulo="Supervisión" bajada={d ? capitalizar(fechaLarga(d.fecha)) : "Hoy"} />
      {sede.selector}
      {datos.error && !d ? (
        <ErrorMsg onReintentar={datos.recargar}>{datos.error}</ErrorMsg>
      ) : !d ? (
        <Cargando />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Numero etiqueta={`${p.Alumnos} cursando`} valor={String(d.resumen.estudiantes)} />
            {d.resumen.deben != null && (
              <Numero etiqueta="Deben el módulo" valor={String(d.resumen.deben)} pie={d.resumen.deben ? fmtMoney(d.resumen.montoDebe) : "nadie debe"} urgente={d.resumen.deben > 0} />
            )}
            <Numero etiqueta="Sin uniforme" valor={String(d.resumen.sinUniforme)} urgente={d.resumen.sinUniforme > 0} />
            <Numero etiqueta="Congelados" valor={String(d.resumen.congelados)} />
          </div>

          <div className="max-w-xl">
            <label htmlFor="sup-grupo" className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-texto-4">
              Grupo
            </label>
            <Select id="sup-grupo" value={grupoId ?? ""} onChange={(e) => setGrupoId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Todos los grupos</option>
              {d.grupos.map((g) => (
                <option key={g.grupoId} value={g.grupoId}>
                  {nombreDelGrupo(g, sede.sucursalId == null)}
                </option>
              ))}
            </Select>
          </div>

          {elegido ? (
            <DetalleGrupo key={elegido.grupoId} g={elegido} grupos={d.grupos} veMontos={veMontos} />
          ) : (
            <>
              <TablaGrupos grupos={d.grupos} veMontos={veMontos} sedes={sede.sucursalId == null} onElegir={setGrupoId} />
              <Docentes grupos={d.grupos} sedes={sede.sucursalId == null} onElegir={setGrupoId} />
            </>
          )}
        </>
      )}
    </PaginaAcademia>
  );
}

function nombreDelGrupo(g: FilaSupervision, conSede: boolean) {
  return `${g.carrera.nombre} · ${horarioGrupo(g)}${conSede && g.sede ? ` · ${g.sede.nombre}` : ""}`;
}

/** Sin elegir grupo: una fila por grupo, con los números a la vista. */
function TablaGrupos({ grupos, veMontos, sedes, onElegir }: { grupos: FilaSupervision[]; veMontos: boolean; sedes: boolean; onElegir: (id: number) => void }) {
  const p = usePalabras();
  return (
    <Tarjeta etiqueta="Grupos" id="t-grupos" titulo="Grupos en curso" contador={grupos.length} sinRelleno>
      {grupos.length === 0 ? (
        <div className="p-5">
          <Vacio icono="calendar" titulo="No hay grupos en curso" />
        </div>
      ) : (
        <>
          <div aria-hidden="true" className={`hidden border-b border-borde-soft bg-muted px-5 py-2 text-[11px] font-semibold uppercase tracking-wide text-texto-4 lg:grid ${COLUMNAS}`}>
            <span>Grupo</span>
            <span>{p.Docente}</span>
            <span className="text-right">{p.Alumnos}</span>
            <span className="text-right">Pagaron</span>
            <span className="text-right">Uniforme</span>
          </div>
          <ul className="divide-y divide-borde-soft">
            {grupos.map((g) => (
              <li key={g.grupoId}>
                <button
                  type="button"
                  onClick={() => onElegir(g.grupoId)}
                  aria-label={`Ver ${nombreDelGrupo(g, sedes)}`}
                  className={`flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-muted sm:px-5 lg:grid ${COLUMNAS}`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-texto">{nombreDelGrupo(g, sedes)}</span>
                    <span className="block truncate text-[12px] text-texto-3">
                      M{g.modulo.orden} {g.modulo.nombre}
                    </span>
                  </span>
                  <span className="truncate text-[13px] text-texto-2">{g.docente?.nombre ?? "sin docente"}</span>
                  <span className="text-[13px] tabular-nums text-texto-2 lg:text-right">
                    <span className="lg:hidden">{p.Alumnos}: </span>
                    {g.inscritos}
                  </span>
                  <span className={`text-[13px] tabular-nums lg:text-right ${g.deben ? "font-semibold text-danger-text" : "text-texto-2"}`}>
                    <span className="lg:hidden">Pagaron: </span>
                    {veMontos && g.pagaron != null ? `${g.pagaron} de ${g.inscritos}` : "—"}
                  </span>
                  <span className="text-[13px] tabular-nums text-texto-2 lg:text-right">
                    <span className="lg:hidden">Con uniforme: </span>
                    {g.conUniforme} de {g.inscritos}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Tarjeta>
  );
}

const COLUMNAS = "lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_5rem_6.5rem_6.5rem] lg:items-center lg:gap-3";

/** Los docentes y los grupos que llevan hoy (el del módulo en curso de cada grupo). */
function Docentes({ grupos, sedes, onElegir }: { grupos: FilaSupervision[]; sedes: boolean; onElegir: (id: number) => void }) {
  const p = usePalabras();
  const porDocente = useMemo(() => {
    const mapa = new Map<string, { nombre: string; grupos: FilaSupervision[] }>();
    for (const g of grupos) {
      const clave = g.docente ? `d${g.docente.personalId}` : "sin";
      const fila = mapa.get(clave) ?? { nombre: g.docente?.nombre ?? `Sin ${p.docente}`, grupos: [] };
      fila.grupos.push(g);
      mapa.set(clave, fila);
    }
    return [...mapa.entries()]
      .sort(([a], [b]) => (a === "sin" ? 1 : b === "sin" ? -1 : 0))
      .map(([, f]) => f)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [grupos, p.docente]);
  if (porDocente.length === 0) return null;
  return (
    <Tarjeta etiqueta="Docentes" id="t-docentes" titulo={`${p.Docente}s y sus grupos`} contador={porDocente.length} sinRelleno>
      <ul className="divide-y divide-borde-soft">
        {porDocente.map((doc) => (
          <li key={doc.nombre} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-start sm:gap-4 sm:px-5">
            <span className="w-52 shrink-0 text-sm font-semibold text-texto">{doc.nombre}</span>
            <span className="flex min-w-0 flex-wrap gap-1.5">
              {doc.grupos.map((g) => (
                <button
                  key={g.grupoId}
                  type="button"
                  onClick={() => onElegir(g.grupoId)}
                  className="rounded-lg border border-borde bg-white px-2.5 py-1 text-left text-[12px] text-texto-2 hover:border-primary-200 hover:bg-muted"
                >
                  {nombreDelGrupo(g, sedes)}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}

/** Un grupo: quién lo da y cada estudiante con su pago, su uniforme y sus movimientos. */
function DetalleGrupo({ g, grupos, veMontos }: { g: FilaSupervision; grupos: FilaSupervision[]; veMontos: boolean }) {
  const p = usePalabras();
  const detalle = useApi(() => apiAcademia.grupo(g.grupoId), [g.grupoId]);
  const lista = usePaginado((pg) => apiAcademia.alumnosDelGrupo(g.grupoId, "todos", pg), [g.grupoId], 50);
  // «Todos» no trae a los congelados (van aparte y sólo para quien ve la plata): se piden y van al final.
  const congelados = useApi(
    () => (veMontos ? apiAcademia.alumnosDelGrupo(g.grupoId, "congelados", { page: 1, pageSize: 50 }) : Promise.resolve(null)),
    [g.grupoId, veMontos],
  );
  const filas = [...lista.items, ...(congelados.datos?.items ?? [])];
  const materias = detalle.datos?.materiasGrupo ?? [];
  const nombreDeGrupo = (id: number | undefined) => {
    const o = id != null ? grupos.find((x) => x.grupoId === id) : null;
    return o ? o.carrera.nombre + " " + horarioGrupo(o) : "otro grupo";
  };

  return (
    <>
      <Tarjeta etiqueta="Grupo" id="t-grupo" titulo={`${g.carrera.nombre} · ${horarioGrupo(g)}`} bajada={`${g.inscritos} ${p.alumnos}${g.aula ? ` · ${g.aula}` : ""}`}>
        <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-texto-3">{p.Docente} del módulo en curso</dt>
          <dd className="font-semibold text-texto">{g.docente?.nombre ?? "sin docente"}</dd>
          {materias.length > 1 && (
            <>
              <dt className="text-texto-3">{p.Docente} por módulo</dt>
              <dd>
                <ul className="space-y-0.5 text-texto-2">
                  {materias.map((m) => (
                    <li key={m.id}>
                      M{m.materia.orden} {m.materia.nombre}: <span className="font-medium text-texto">{m.docente?.nombre ?? "sin docente"}</span>
                    </li>
                  ))}
                </ul>
              </dd>
            </>
          )}
        </dl>
      </Tarjeta>

      <Tarjeta etiqueta="Estudiantes" id="t-estudiantes" titulo={p.Alumnos} contador={lista.total + (congelados.datos?.total ?? 0)} sinRelleno>
        {lista.error && filas.length === 0 ? (
          <div className="p-5">
            <ErrorMsg>{lista.error}</ErrorMsg>
          </div>
        ) : lista.cargando && filas.length === 0 ? (
          <Cargando />
        ) : filas.length === 0 ? (
          <div className="p-5">
            <Vacio icono="users" titulo={`Este grupo no tiene ${p.alumnos}`} />
          </div>
        ) : (
          <>
            <div aria-hidden="true" className={`hidden border-b border-borde-soft bg-muted px-5 py-2 text-[11px] font-semibold uppercase tracking-wide text-texto-4 lg:grid ${COLUMNAS_ALUMNOS}`}>
              <span>Estudiante</span>
              <span>Pagó el módulo</span>
              <span>Uniforme</span>
              <span>Movimientos</span>
            </div>
            <ul aria-label={`${p.Alumnos} del grupo`} className="divide-y divide-borde-soft">
              {filas.map((a) => (
                <li key={a.inscripcionId} className={`flex flex-col gap-1.5 px-4 py-2.5 sm:px-5 lg:grid ${COLUMNAS_ALUMNOS}`}>
                  <span className="truncate text-sm font-medium text-texto">{nombreAlumno(a.alumno)}</span>
                  <span>{veMontos ? <Pago a={a} /> : <span className="text-[13px] text-texto-4">—</span>}</span>
                  <span>
                    <Uniforme a={a} />
                  </span>
                  <span className="text-[13px] text-texto-2">
                    <Movimientos a={a} nombreDeGrupo={nombreDeGrupo} />
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        <Paginacion {...lista.paginacion} />
      </Tarjeta>
    </>
  );
}

const COLUMNAS_ALUMNOS = "lg:grid-cols-[minmax(0,2fr)_9rem_8rem_minmax(0,2fr)] lg:items-center lg:gap-3";

function Pago({ a }: { a: AlumnoDelGrupo }) {
  if (a.estado === "CONGELADA" || a.estado === "RETIRADA") return <span className="text-[13px] text-texto-4">—</span>;
  if (a.estadoPago === "PAGADO") return <Chip tono="verde">Pagó</Chip>;
  if (a.estadoPago === "ABONO") return <Chip tono="ambar">Pagó una parte</Chip>;
  if (a.estadoPago === "SIN_PAGAR") return <Chip tono="rojo">No pagó</Chip>;
  return <span className="text-[13px] text-texto-4">—</span>;
}

function Uniforme({ a }: { a: AlumnoDelGrupo }) {
  if (a.uniforme == null) return <span className="text-[13px] text-texto-4">—</span>;
  return a.uniforme ? <Chip tono="verde">Tiene</Chip> : <Chip tono="rojo">No tiene</Chip>;
}

/** Congelado, retirado, o movido de grupo (por módulo): en palabras, sin códigos. */
function Movimientos({ a, nombreDeGrupo }: { a: AlumnoDelGrupo; nombreDeGrupo: (id: number | undefined) => string }) {
  const partes: string[] = [];
  if (a.estado === "CONGELADA") partes.push("Congelado");
  if (a.estado === "RETIRADA") partes.push("Retirado");
  if (a.vinoDe) partes.push(`Lo movieron desde ${a.vinoDe}`);
  // Viene de otro grupo sólo por algunos módulos.
  if (a.propio === false) {
    const mods = (a.modulosAca ?? []).map((m) => `M${m}`).join(", ");
    partes.push(`Viene de ${nombreDeGrupo(a.grupoPropioId)}${mods ? ` (${mods})` : ""}`);
  }
  // Es de este grupo pero cursa módulos en otro.
  for (const f of a.modulosFuera ?? []) partes.push(`M${f.materiaOrden} lo cursa en ${f.grupo}`);
  if (partes.length === 0) return <span className="text-texto-4">—</span>;
  return (
    <ul className="space-y-0.5">
      {partes.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}

function Numero({ etiqueta, valor, pie, urgente }: { etiqueta: string; valor: string; pie?: string; urgente?: boolean }) {
  return (
    <div className="card min-w-0 px-3.5 py-3">
      <span className="block truncate text-[11px] font-semibold uppercase tracking-wide text-texto-4">{etiqueta}</span>
      <span className={`mt-0.5 block text-2xl font-bold tabular-nums ${urgente ? "text-danger-text" : "text-texto"}`}>{valor}</span>
      {pie && <span className="block truncate text-[12px] text-texto-3">{pie}</span>}
    </div>
  );
}
