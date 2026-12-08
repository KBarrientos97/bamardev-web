import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Paginacion } from "../../../components/Paginacion";
import { Cargando, ErrorMsg, Select, Vacio } from "../../../components/ui";
import { apiAcademia } from "../../../lib/academia/apiAcademia";
import { horarioGrupo, nombreAlumno, nombreDe, textosMovidos } from "../../../lib/academia/formato";
import type { AlumnoDelGrupo, FiltroAlumnosGrupo, GrupoResumen } from "../../../lib/academia/tipos";
import { useControlaAsistencia } from "../../../lib/academia/useControlaAsistencia";
import { usePalabras } from "../../../lib/academia/usePalabras";
import { textoSemaforo } from "../../../lib/academia/vista";
import { soloLoSuyo } from "../../../lib/permisos";
import { usePaginado } from "../../../lib/paginado";
import { useApi } from "../../../lib/useApi";
import { useAuth } from "../../../store/AuthContext";
import { PanelAlumno } from "../Grupo";
import MarcaUniforme from "../MarcaUniforme";
import { Chip, EncabezadoPagina, FiltrosConteo, PaginaAcademia, Tarjeta } from "../piezas";
import NavDocente from "./NavDocente";

/**
 * «Mis estudiantes» (3-dic): por grupo, quién debe la cuota (sólo el semáforo:
 * el docente no ve montos ni cuántos pagaron, B7) y quién tiene su uniforme,
 * que marca de un toque. Antes sólo lo veía el día de la clase, pasando lista.
 */
export default function MisAlumnos() {
  const p = usePalabras();
  const { usuario } = useAuth();
  const docente = soloLoSuyo(usuario, "asistencia.registrar");
  const [params, setParams] = useSearchParams();
  const grupos = useApi(() => apiAcademia.grupos({ pageSize: 100 }).then((r) => r.items), []);
  const vigentes = (grupos.datos ?? []).filter((g) => g.estado !== "TERMINADO" && !g.cancelado);
  const pedido = Number(params.get("grupo")) || null;
  const grupo = vigentes.find((g) => g.id === pedido) ?? vigentes.find((g) => g.estado === "EN_CURSO") ?? vigentes[0] ?? null;

  return (
    <PaginaAcademia ancho="max-w-2xl" conBarraAbajo={docente}>
      <EncabezadoPagina titulo={`Mis ${p.alumnos}`} />
      {grupos.error && !grupos.datos ? (
        <ErrorMsg onReintentar={grupos.recargar}>{grupos.error}</ErrorMsg>
      ) : !grupos.datos ? (
        <Cargando />
      ) : !grupo ? (
        <Tarjeta etiqueta="Grupos">
          <Vacio icono="users" titulo="No tenés grupos en curso" texto="Cuando te asignen un grupo, sus estudiantes aparecen acá." />
        </Tarjeta>
      ) : (
        <>
          {vigentes.length > 1 && (
            <Select aria-label="Grupo" value={String(grupo.id)} onChange={(e) => setParams({ grupo: e.target.value }, { replace: true })}>
              {vigentes.map((g) => (
                <option key={g.id} value={g.id}>
                  {rotulo(g)}
                </option>
              ))}
            </Select>
          )}
          <DelGrupo key={grupo.id} grupo={grupo} conSelector={vigentes.length > 1} />
        </>
      )}
      {docente && <NavDocente />}
    </PaginaAcademia>
  );
}

function rotulo(g: GrupoResumen) {
  return `${nombreDe(g.carrera)} · ${horarioGrupo(g)}${g.estado === "POR_EMPEZAR" ? " · por empezar" : ""}`;
}

function DelGrupo({ grupo, conSelector }: { grupo: GrupoResumen; conSelector: boolean }) {
  const p = usePalabras();
  const conAsistencia = useControlaAsistencia();
  const modulo = grupo.materiaActual ? `M${grupo.materiaActual.orden} ${grupo.materiaActual.nombre}` : "";
  // Con selector, el grupo ya está escrito arriba: acá sólo el módulo.
  const bajada = conSelector ? modulo : [rotulo(grupo), modulo].filter(Boolean).join(" · ");
  const [filtro, setFiltro] = useState<FiltroAlumnosGrupo>("todos");
  const lista = usePaginado((pg) => apiAcademia.alumnosDelGrupo(grupo.id, filtro, pg), [grupo.id, filtro], 50);
  const conteos = useApi(
    () =>
      Promise.all(
        (["todos", "deben", "sinuniforme"] as const).map((f) =>
          apiAcademia
            .alumnosDelGrupo(grupo.id, f, { page: 1, pageSize: 1 })
            .then((r) => [f, r.total] as const)
            .catch(() => [f, null] as const),
        ),
      ).then((pares) => Object.fromEntries(pares) as Partial<Record<FiltroAlumnosGrupo, number | null>>),
    [grupo.id],
  );
  const [alumno, setAlumno] = useState<AlumnoDelGrupo | null>(null);
  const [error, setError] = useState("");

  /** Se cambia la fila sin volver a la primera página. */
  const marcado = (alumnoId: number, tiene: boolean) => {
    lista.setItems((x) => x.map((a) => (a.alumno.id === alumnoId ? { ...a, uniforme: tiene } : a)));
    conteos.recargar();
  };

  return (
    <div className="space-y-3">
      {bajada && <p className="text-[13px] text-texto-3">{bajada}</p>}
      <FiltrosConteo<FiltroAlumnosGrupo>
        etiqueta={`Filtrar ${p.alumnos}`}
        valor={filtro}
        onChange={setFiltro}
        opciones={[
          { clave: "todos", label: "Todos", n: conteos.datos?.todos ?? null },
          { clave: "deben", label: "Deben la cuota", n: conteos.datos?.deben ?? null, urgente: true },
          { clave: "sinuniforme", label: "Sin uniforme", n: conteos.datos?.sinuniforme ?? null },
        ]}
      />
      <ErrorMsg>{error}</ErrorMsg>
      {lista.error && !lista.items.length ? (
        <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>
      ) : lista.cargando && !lista.items.length ? (
        <Cargando />
      ) : lista.items.length === 0 ? (
        <p className="text-sm text-texto-3">{filtro === "todos" ? `Todavía no hay ${p.alumnos} en este grupo.` : `Ningún ${p.alumno} en esta lista.`}</p>
      ) : (
        <ul aria-label={`${p.Alumnos} del grupo`} className="space-y-2">
          {lista.items.map((a) => {
            const retirado = a.estado === "RETIRADA";
            const nombre = nombreAlumno(a.alumno);
            const semaforo = a.semaforo ? textoSemaforo(a.semaforo) : null;
            return (
              <li key={a.inscripcionId} className={`card flex items-center gap-3 p-3.5 ${retirado ? "opacity-60" : ""}`}>
                <button type="button" onClick={() => setAlumno(a)} aria-label={`Ver a ${nombre}`} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-[15px] font-semibold text-texto">{nombre}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-texto-3">
                    {retirado ? (
                      <Chip tono="gris">retirado</Chip>
                    ) : semaforo ? (
                      <span title={semaforo.largo} aria-label={semaforo.largo}>
                        <Chip tono={semaforo.tono === "rojo" ? "rojo" : "ambar"}>debe la cuota</Chip>
                      </span>
                    ) : null}
                    {textosMovidos(a).map((t) => (
                      <Chip key={t} tono="azul">
                        {t}
                      </Chip>
                    ))}
                    {conAsistencia && <span>{a.asistenciaPct != null ? `${Math.round(a.asistenciaPct)} % de asistencia` : "Sin listas todavía"}</span>}
                  </span>
                </button>
                {!retirado && a.uniforme != null && (
                  <MarcaUniforme alumnoId={a.alumno.id} nombre={nombre} tiene={a.uniforme} onCambio={(t) => marcado(a.alumno.id, t)} onError={setError} />
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Paginacion {...lista.paginacion} />

      <PanelAlumno
        fila={alumno}
        sinMontos
        cobra={false}
        onCerrar={() => setAlumno(null)}
        onCobrar={() => {}}
        onUniforme={(tiene) => {
          setAlumno((a) => (a ? { ...a, uniforme: tiene } : a));
          if (alumno) marcado(alumno.alumno.id, tiene);
        }}
      />
    </div>
  );
}
