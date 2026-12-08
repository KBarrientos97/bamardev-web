import { useState } from "react";
import { useNavigate } from "react-router-dom";
import MenuMas from "../../components/MenuMas";
import PanelLateral from "../../components/PanelLateral";
import { Boton, Cargando, Confirmar, ErrorMsg } from "../../components/ui";
import { apiAcademia, CODIGOS_ACADEMIA } from "../../lib/academia/apiAcademia";
import { nombreMes } from "../../lib/academia/calendario";
import { mensajeDelBackend } from "../../lib/academia/errores";
import { diasTexto, fechaCorta, horarioGrupo, modulosTexto, nombreAlumno, nombreDe, porGrupoDestino } from "../../lib/academia/formato";
import type { AlumnoDelGrupo, Carrera, FiltroAlumnosGrupo, GrupoEnCalendario } from "../../lib/academia/tipos";
import { useControlaAsistencia } from "../../lib/academia/useControlaAsistencia";
import { usePalabras } from "../../lib/academia/usePalabras";
import { MOTIVOS_CONGELAR, rutaCobroInscripcion, textoFormaPago } from "../../lib/academia/vista";
import { ApiError } from "../../lib/api";
import { fmtMoney, isoDia } from "../../lib/format";
import { usePaginado } from "../../lib/paginado";
import { Paginacion } from "../../components/Paginacion";
import { tienePermiso } from "../../lib/permisos";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";
import PedirMotivo from "../agenda/PedirMotivo";
import { CambiarGrupo } from "./FichaAlumno";
import { EditarGrupo, PanelAlumno } from "./Grupo";
import MarcaUniforme from "./MarcaUniforme";
import Descongelar from "./Descongelar";
import HorarioModulo, { modulosPorCursar } from "./HorarioModulo";
import MoverModulos from "./MoverModulos";
import RetirarEstudiante from "./RetirarEstudiante";
import { BotonFila, BotonIcono, Chip, ChipsFiltro, FiltrosConteo, LeyendaModulos, PuntosModulos, PuntosPago, ResumenPanel, SeccionPanel } from "./piezas";

/**
 * El centro de un grupo, abierto desde el calendario (3-dic): editar, pasar
 * lista, inscribir y, por estudiante, cobrar, ver su ficha, cambiarlo de grupo
 * o retirarlo. Antes editar eran cuatro pasos (tarjeta → Ver grupo → ⋯ →
 * Editar). El estudiante se abre en el mismo panel, con «volver».
 *
 * Los diálogos reemplazan al panel mientras están abiertos: en el celular el
 * panel es una hoja y nunca se apilan dos.
 */
export default function PanelGrupoCalendario({
  grupo: g,
  inicio,
  fin,
  mes,
  mesActual,
  carreras,
  inscribe,
  cobra,
  onCerrar,
  onInscribir,
  onCambio,
}: {
  grupo: GrupoEnCalendario;
  inicio: string;
  fin: string;
  /** La columna de la tarjeta: de qué módulo se habla. */
  mes: string;
  /** La columna que está en curso. */
  mesActual: string;
  carreras: Carrera[];
  inscribe: boolean;
  cobra: boolean;
  onCerrar: () => void;
  onInscribir: () => void;
  /** Algo cambió (edición, retiro, cambio de grupo): el calendario se vuelve a pedir. */
  onCambio: (aviso: string) => void;
}) {
  const p = usePalabras();
  const conAsistencia = useControlaAsistencia();
  const columnas = conAsistencia ? COLUMNAS : COLUMNAS_SIN_ASISTENCIA;
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const arma = tienePermiso(usuario, "academia.grupos");
  const detalle = useApi(() => apiAcademia.grupo(g.grupoId), [g.grupoId]);
  const d = detalle.datos;
  const [filtro, setFiltro] = useState<FiltroAlumnosGrupo>("todos");
  const [pestana, setPestana] = useState<"alumnos" | "modulos">("alumnos");
  const lista = usePaginado((pg) => apiAcademia.alumnosDelGrupo(g.grupoId, filtro, pg), [g.grupoId, filtro]);
  const conteos = useApi(
    () =>
      Promise.all(
        (["todos", "deben", "sinuniforme", "congelados", "retirados"] as const).map((f) =>
          apiAcademia
            .alumnosDelGrupo(g.grupoId, f, { page: 1, pageSize: 1 })
            .then((r) => [f, r.total] as const)
            .catch(() => [f, null] as const),
        ),
      ).then((pares) => Object.fromEntries(pares) as Record<FiltroAlumnosGrupo, number | null>),
    [g.grupoId],
  );
  const [alumno, setAlumno] = useState<AlumnoDelGrupo | null>(null);
  const [editando, setEditando] = useState(false);
  const [cambiandoHorario, setCambiandoHorario] = useState(false);
  const [moviendo, setMoviendo] = useState<AlumnoDelGrupo | null>(null);
  /** «Mover módulos»: uno (con su fila) o los seleccionados. */
  const [porMover, setMover] = useState<{ ids: number[]; quien: string; uno?: AlumnoDelGrupo } | null>(null);
  const [seleccion, setSeleccion] = useState<number[]>([]);
  const [congelando, setCongelando] = useState<AlumnoDelGrupo | null>(null);
  const [descongelando, setDescongelando] = useState<AlumnoDelGrupo | null>(null);
  const [retirando, setRetirando] = useState<AlumnoDelGrupo | null>(null);
  const [lleno, setLleno] = useState<{ texto: string; seguir: () => void } | null>(null);
  const [error, setError] = useState("");

  const carrera = carreras.find((c) => c.id === g.carrera.id);
  const completo = carrera?.planes.find((x) => x.activo && x.generado === "COMPLETO")?.total;
  // Por las fechas del módulo en ESTE grupo: uno que empezó un 19 sigue en curso
  // aunque la columna del calendario ya sea la del mes siguiente.
  const suModulo = d?.materiasGrupo.find((m) => m.materia.orden === g.modulo.orden);
  const hoy = isoDia(new Date());
  const situacion = suModulo
    ? suModulo.hasta < hoy
      ? "módulo terminado"
      : suModulo.desde > hoy
        ? "por adelantado"
        : "módulo en curso"
    : mes === mesActual
      ? "módulo en curso"
      : mes < mesActual
        ? "módulo terminado"
        : "por adelantado";
  // El docente sale del grupo ya cargado: editarlo tiene que verse acá.
  const docenteDelModulo = d ? (suModulo?.docente?.nombre ?? null) : (g.docente?.nombre ?? null);
  const delModulo = d?.resumenCobro?.porMateria?.find((m) => m.materiaOrden === g.modulo.orden) ?? null;
  const pagaron = delModulo?.pagaron ?? g.pagaronModulo;
  // Los que cursan el módulo de la tarjeta acá, con quienes llegan de otro grupo.
  const inscritos = delModulo?.total ?? g.inscritos;
  const cupo = d ? d.cupo : g.cupo;
  const nombreGrupo = d?.nombre ?? g.nombre;
  // Un módulo puede tener días y hora propios: el título dice los de ESTA tarjeta.
  const horario = d ? horarioGrupo(suModulo?.horario ?? d) : `${diasTexto(g.dias)} ${inicio}–${fin}`;
  const titulo = `${g.carrera.nombre} · ${horario}`;
  const cerrado = !!d && (d.estado === "TERMINADO" || !!d.cancelado);
  const cambiaHorario = arma && !!d && !cerrado && modulosPorCursar(d).length > 0;

  function recargar(aviso: string) {
    setAlumno(null);
    setSeleccion([]);
    detalle.recargar();
    lista.recargar();
    conteos.recargar();
    onCambio(aviso);
  }

  /** Marcó un uniforme: se cambia la fila sin volver a la primera página. */
  function marcado(alumnoId: number, tiene: boolean) {
    lista.setItems((x) => x.map((a) => (a.alumno.id === alumnoId ? { ...a, uniforme: tiene } : a)));
    conteos.recargar();
    onCambio("");
  }

  /** Si falla desde la ficha de un estudiante, se vuelve a la lista: ahí se lee el error. */
  function fallo(e: unknown, porDefecto: string) {
    setAlumno(null);
    setError(mensajeDelBackend(e, porDefecto));
  }

  async function mover(a: AlumnoDelGrupo, grupoId: number, sobreCupo = false) {
    setError("");
    try {
      await apiAcademia.cambiarGrupo(a.inscripcionId, grupoId, sobreCupo);
      recargar(`${nombreAlumno(a.alumno)} pasó a otro grupo.`);
    } catch (e) {
      if (e instanceof ApiError && e.codigo === CODIGOS_ACADEMIA.GRUPO_LLENO) {
        setLleno({
          texto: `El grupo tiene ${Number(e.detalle.inscritos ?? 0)} inscritos y el cupo es de ${Number(e.detalle.cupo ?? 0)}. ¿Lo pasás igual?`,
          seguir: () => void mover(a, grupoId, true),
        });
      } else fallo(e, "No se pudo cambiar de grupo");
    }
  }

  async function congelar(a: AlumnoDelGrupo, motivo: string) {
    setError("");
    try {
      await apiAcademia.congelar(a.inscripcionId, motivo);
      recargar(`${nombreAlumno(a.alumno)} quedó congelado.`);
    } catch (e) {
      fallo(e, "No se pudo congelar");
    }
  }

  async function retirar(a: AlumnoDelGrupo, motivo: string, cerrarVencidas: boolean) {
    setError("");
    try {
      await apiAcademia.retirar(a.inscripcionId, motivo, cerrarVencidas);
      recargar(`${nombreAlumno(a.alumno)} quedó retirado del grupo.`);
    } catch (e) {
      fallo(e, "No se pudo retirar");
    }
  }

  if (editando && d) {
    return (
      <EditarGrupo
        g={d}
        onCerrar={() => setEditando(false)}
        onGuardado={(nuevo) => {
          setEditando(false);
          detalle.setDatos(nuevo);
          lista.recargar();
          conteos.recargar();
          onCambio(["Grupo guardado.", ...(nuevo.avisos ?? [])].join(" "));
        }}
      />
    );
  }
  if (cambiandoHorario && d) {
    return (
      <HorarioModulo
        grupo={d}
        orden={g.modulo.orden}
        onCerrar={() => setCambiandoHorario(false)}
        onCambiado={(aviso) => {
          setCambiandoHorario(false);
          recargar(aviso);
        }}
      />
    );
  }
  if (porMover) {
    const uno = porMover.uno;
    return (
      <MoverModulos
        inscripcionIds={porMover.ids}
        quien={porMover.quien}
        onCerrar={() => setMover(null)}
        onMovido={(aviso) => {
          setMover(null);
          setSeleccion([]);
          recargar(aviso);
        }}
        onCursoEntero={
          uno && uno.propio !== false
            ? () => {
                setMover(null);
                setMoviendo(uno);
              }
            : undefined
        }
      />
    );
  }
  if (moviendo) {
    return (
      <CambiarGrupo
        inscripcion={{ grupo: { id: g.grupoId, nombre: nombreGrupo } }}
        onCerrar={() => setMoviendo(null)}
        onCambiar={(grupoId) => {
          const a = moviendo;
          setMoviendo(null);
          void mover(a, grupoId);
        }}
      />
    );
  }
  if (retirando) {
    return (
      <RetirarEstudiante
        nombre={retirando.alumno.nombres}
        congelado={retirando.estado === "CONGELADA"}
        onCancelar={() => setRetirando(null)}
        onConfirmar={async (motivo, cerrarVencidas) => {
          const a = retirando;
          setRetirando(null);
          await retirar(a, motivo, cerrarVencidas);
        }}
      />
    );
  }
  if (congelando) {
    return (
      <PedirMotivo
        titulo={`Congelar a ${congelando.alumno.nombres}`}
        texto="Sale de las listas y su deuda no se cobra hasta que vuelva. Lo pagado no cambia."
        motivos={MOTIVOS_CONGELAR}
        etiquetaOk="Congelar"
        faltaMotivo="Elegí el motivo: queda anotado en la ficha."
        onCancelar={() => setCongelando(null)}
        onConfirmar={async (motivo) => {
          const a = congelando;
          setCongelando(null);
          await congelar(a, motivo);
        }}
      />
    );
  }
  if (descongelando) {
    return (
      <Descongelar
        inscripcionId={descongelando.inscripcionId}
        nombre={nombreAlumno(descongelando.alumno)}
        grupoActual={descongelando.grupoPropioId ?? g.grupoId}
        carreraId={g.carrera.id}
        onCerrar={() => setDescongelando(null)}
        onHecho={(aviso) => {
          setDescongelando(null);
          recargar(aviso);
        }}
      />
    );
  }
  if (lleno) {
    return (
      <Confirmar
        abierto
        titulo="El grupo está lleno"
        texto={lleno.texto}
        etiquetaOk="Pasarlo igual"
        onCancel={() => setLleno(null)}
        onOk={() => {
          const seguir = lleno.seguir;
          setLleno(null);
          seguir();
        }}
      />
    );
  }

  if (alumno) {
    const vivo = alumno.estado !== "RETIRADA";
    return (
      <PanelAlumno
        ventana
        fila={alumno}
        sinMontos={false}
        cobra={cobra}
        onCerrar={() => setAlumno(null)}
        onCobrar={(a) => navigate(rutaCobroInscripcion(a.inscripcionId, d?.sede))}
        onUniforme={(tiene) => {
          setAlumno((a) => (a ? { ...a, uniforme: tiene } : a));
          marcado(alumno.alumno.id, tiene);
        }}
        arriba={
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <BotonFila variante="ghost" icono="chevronLeft" onClick={() => setAlumno(null)}>
              Volver al grupo
            </BotonFila>
            {inscribe && alumno.estado === "CONGELADA" && (
              <>
                <BotonFila icono="swap" onClick={() => setDescongelando(alumno)}>
                  Descongelar
                </BotonFila>
                {alumno.propio !== false && (
                  <BotonFila variante="ghost" icono="userX" className="text-danger-text" onClick={() => setRetirando(alumno)}>
                    Retirar
                  </BotonFila>
                )}
              </>
            )}
            {inscribe && vivo && alumno.estado !== "CONGELADA" && (
              <>
                <BotonFila
                  variante="ghost"
                  icono="swap"
                  onClick={() => setMover({ ids: [alumno.inscripcionId], quien: nombreAlumno(alumno.alumno), uno: alumno })}
                >
                  Mover de grupo
                </BotonFila>
                {alumno.propio !== false && (
                  <BotonFila variante="ghost" icono="clock" onClick={() => setCongelando(alumno)}>
                    Congelar
                  </BotonFila>
                )}
                {alumno.propio !== false && (
                  <BotonFila variante="ghost" icono="userX" className="text-danger-text" onClick={() => setRetirando(alumno)}>
                    Retirar
                  </BotonFila>
                )}
              </>
            )}
          </div>
        }
      />
    );
  }

  const subtitulo = [d ? nombreDe(d.sede) : "", d ? d.aula : g.aula, docenteDelModulo ? `Prof. ${docenteDelModulo}` : null].filter(Boolean).join(" · ");

  return (
    <PanelLateral
      abierto
      ventana
      titulo={titulo}
      subtitulo={subtitulo}
      onClose={onCerrar}
      acciones={
        inscribe && !cerrado ? (
          <Boton className="min-h-11 w-full sm:w-auto sm:px-8" icono="plus" onClick={onInscribir}>
            Inscribir {p.alumno}
          </Boton>
        ) : undefined
      }
    >
      {/* Alto mínimo en la compu: la ventana no salta al cambiar de pestaña o de filtro. */}
      <div className="space-y-4 lg:min-h-[58dvh]">
        {/* En el celular, de a dos: ninguna acción queda sola en su fila. */}
        <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
          {arma && (
            <BotonFila variante="soft" icono="edit" disabled={!d} onClick={() => setEditando(true)}>
              Editar grupo
            </BotonFila>
          )}
          {cambiaHorario && (
            <BotonFila variante="ghost" icono="clock" onClick={() => setCambiandoHorario(true)}>
              Cambiar horario
            </BotonFila>
          )}
          {conAsistencia && (
            <BotonFila variante="ghost" icono="lista" a={`/academia/grupos/${g.grupoId}/lista`}>
              Pasar lista
            </BotonFila>
          )}
          <BotonFila variante="ghost" icono="fileText" a={`/academia/grupos/${g.grupoId}/notas`}>
            Notas
          </BotonFila>
          <BotonFila variante="ghost" a={`/academia/grupos/${g.grupoId}`} className={cambiaHorario ? "max-sm:col-span-2" : ""}>
            Ver grupo
          </BotonFila>
        </div>

        <ResumenPanel className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4 sm:gap-3">
          <Dato etiqueta={`Cursan M${g.modulo.orden}`} valor={String(inscritos)} pie={cupo != null ? `de ${cupo} lugares` : "sin tope"} />
          <Dato
            etiqueta={`Pagaron M${g.modulo.orden}`}
            valor={pagaron != null ? `${pagaron} de ${inscritos}` : "—"}
            pie={situacion}
          />
          <Dato etiqueta="Deben" valor={d ? String(d.deben) : "—"} pie={d?.deben ? "con cuotas vencidas" : "nadie debe"} urgente={!!d?.deben} />
          <Dato etiqueta="Vencido" valor={d?.montoDebe != null ? fmtMoney(d.montoDebe) : "—"} pie="sin cobrar a la fecha" urgente={!!d?.deben} />
        </ResumenPanel>

        <ErrorMsg>{error}</ErrorMsg>

        <ChipsFiltro
          etiqueta="Qué ver del grupo"
          valor={pestana}
          onChange={(v) => setPestana(v as "alumnos" | "modulos")}
          opciones={[
            { clave: "alumnos", label: p.Alumnos },
            { clave: "modulos", label: p.Materias },
          ]}
        />

        {pestana === "modulos" ? (
          <>
            {!d ? (
              <p className="text-sm text-texto-3">{detalle.error || "Cargando…"}</p>
            ) : (
              <Modulos d={d} mesActual={mesActual} />
            )}
            {carrera?.precioModulo != null && (
              <SeccionPanel titulo="Precio">
                <p className="text-sm text-texto-2">
                  <b className="tabular-nums text-texto">{fmtMoney(carrera.precioModulo)}</b> por {p.materia}
                  {completo != null && ` · pago completo ${fmtMoney(completo)}`}
                </p>
              </SeccionPanel>
            )}
          </>
        ) : (
          // El carril de filtros se corre con el dedo, sin la barra gris que le
          // ponía la regla global de scrollbars.
          <div className="space-y-2 [&_[role=tablist]]:[scrollbar-width:none]!">
            <FiltrosConteo<FiltroAlumnosGrupo>
              etiqueta={`Filtrar ${p.alumnos}`}
              valor={filtro}
              onChange={(f) => {
                setFiltro(f);
                setSeleccion([]);
              }}
              opciones={[
                { clave: "todos", label: "Todos", n: conteos.datos?.todos ?? null },
                { clave: "deben", label: "Deben", n: conteos.datos?.deben ?? null, urgente: true },
                { clave: "sinuniforme", label: "Sin uniforme", n: conteos.datos?.sinuniforme ?? null },
                { clave: "congelados", label: "Congelados", n: conteos.datos?.congelados ?? null },
                { clave: "retirados", label: "Retirados", n: conteos.datos?.retirados ?? null },
              ]}
            />
            {lista.error && !lista.items.length ? (
              <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>
            ) : lista.cargando && !lista.items.length ? (
              <Cargando />
            ) : lista.items.length === 0 ? (
              <p className="text-sm text-texto-3">
                {filtro === "todos" ? `Todavía no hay ${p.alumnos} en este grupo.` : `Ningún ${p.alumno} en esta lista.`}
              </p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-borde-soft">
                {/* Dos grupos que se juntan: se marcan y se mueven de una vez. */}
                {inscribe && seleccion.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde-soft bg-primary-50 px-3 py-2 lg:px-4">
                    <span className="text-sm font-semibold text-primary-700">
                      {seleccion.length === 1 ? "1 seleccionado" : `${seleccion.length} seleccionados`}
                    </span>
                    <span className="flex gap-1.5">
                      <BotonFila variante="ghost" onClick={() => setSeleccion([])}>
                        Quitar
                      </BotonFila>
                      <BotonFila
                        icono="swap"
                        onClick={() =>
                          setMover({
                            ids: seleccion,
                            quien: seleccion.length === 1 ? `1 ${p.alumno}` : `${seleccion.length} ${p.alumnos}`,
                          })
                        }
                      >
                        Mover de grupo
                      </BotonFila>
                    </span>
                  </div>
                )}
                {/* En la compu cada dato tiene su columna; en el celular van apilados bajo el nombre. */}
                <div aria-hidden="true" className={`hidden border-b border-borde-soft bg-muted px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-texto-4 lg:grid ${columnas}`}>
                  <span>{p.Alumno}</span>
                  <span>{p.Materias}</span>
                  <span>Uniforme</span>
                  {conAsistencia && <span className="text-right">Asistencia</span>}
                  <span className="text-right">Por pagar</span>
                  <span />
                </div>
                <ul aria-label={`${p.Alumnos} del grupo`} className="divide-y divide-borde-soft">
                  {lista.items.map((a) => {
                    const congelado = a.estado === "CONGELADA";
                    const retirado = a.estado === "RETIRADA";
                    const debe = a.saldo ?? 0;
                    const nombre = nombreAlumno(a.alumno);
                    return (
                      <li key={a.inscripcionId} className={`flex items-center gap-3 px-3 py-2.5 lg:grid lg:px-4 lg:py-3 ${columnas} ${retirado ? "opacity-60" : ""}`}>
                        <span className="flex min-w-0 flex-1 items-center gap-2.5">
                        {inscribe && !retirado && !congelado && (
                          <label className="-my-1 -ml-2 flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center">
                          <input
                            type="checkbox"
                            aria-label={`Seleccionar a ${nombre}`}
                            checked={seleccion.includes(a.inscripcionId)}
                            onChange={(e) =>
                              setSeleccion((x) => (e.target.checked ? [...x, a.inscripcionId] : x.filter((id) => id !== a.inscripcionId)))
                            }
                            className="h-5 w-5 shrink-0 accent-[var(--color-primary)]"
                          />
                          </label>
                        )}
                        <button type="button" onClick={() => setAlumno(a)} aria-label={`Ver a ${nombre}`} className="min-w-0 flex-1 text-left">
                          <span className="block truncate text-sm font-semibold text-texto hover:text-primary-700 lg:text-[15px]">{nombre}</span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-texto-3">
                            <span className="lg:hidden">
                              <PuntosPago pagos={a.pagos} />
                            </span>
                            <span className="truncate">{textoFormaPago(a.formaPago, a.plan?.nombre)}</span>
                            {retirado && <Chip tono="gris">retirado</Chip>}
                            {congelado && <Chip tono="azul">congelado</Chip>}
                            {/* En el celular se marca al abrir al estudiante; acá sólo se avisa. */}
                            {!retirado && a.uniforme === false && (
                              <Chip tono="gris" className="lg:hidden">
                                sin uniforme
                              </Chip>
                            )}
                            {!!a.modulosAca?.length && <Chip tono="azul">viene por {modulosTexto(a.modulosAca)}</Chip>}
                            {porGrupoDestino(a.modulosFuera ?? []).map(([grupo, ordenes]) => (
                              <Chip key={grupo} tono="gris">
                                {modulosTexto(ordenes)} en {grupo}
                              </Chip>
                            ))}
                          </span>
                        </button>
                        </span>
                        <span className="hidden lg:block">
                          <PuntosModulos pagos={a.pagos} />
                        </span>
                        <span className="hidden lg:block">
                          {a.uniforme != null && !retirado ? (
                            <MarcaUniforme
                              alumnoId={a.alumno.id}
                              nombre={nombre}
                              tiene={a.uniforme}
                              onCambio={(tiene) => marcado(a.alumno.id, tiene)}
                              onError={setError}
                            />
                          ) : (
                            <span className="text-sm text-texto-4">—</span>
                          )}
                        </span>
                        {conAsistencia && (
                          <span className="hidden text-right text-sm tabular-nums text-texto-2 lg:block">
                            {a.asistenciaPct != null ? `${Math.round(a.asistenciaPct)} %` : "—"}
                          </span>
                        )}
                        <span className={`shrink-0 text-right text-[13px] font-semibold tabular-nums lg:text-sm ${debe > 0 && a.vencido ? "text-danger-text" : "text-texto-3"}`}>
                          {debe > 0 ? fmtMoney(debe) : "Al día"}
                        </span>
                        <span className="flex shrink-0 items-center justify-end gap-1.5 empty:hidden lg:empty:flex">
                          {congelado && inscribe && (
                            <BotonFila aria-label={`Descongelar a ${nombre}`} onClick={() => setDescongelando(a)}>
                              Descongelar
                            </BotonFila>
                          )}
                          {cobra && debe > 0 && !retirado && !congelado && (
                            <BotonFila icono="dollar" aria-label={`Cobrar a ${nombre}`} onClick={() => navigate(rutaCobroInscripcion(a.inscripcionId, d?.sede))}>
                              {/* En el celular sólo el signo: el nombre tiene que entrar entero. */}
                              <span className="max-sm:sr-only">Cobrar</span>
                            </BotonFila>
                          )}
                          {/* En la compu, un ícono por acción; en el celular no entran y van en un «⋯» (también están al abrir al estudiante). */}
                          {inscribe && !retirado && !congelado && (
                            <>
                              <BotonIcono
                                icono="swap"
                                etiqueta={`Mover de grupo a ${nombre}`}
                                className="max-lg:hidden"
                                onClick={() => setMover({ ids: [a.inscripcionId], quien: nombre, uno: a })}
                              />
                              {a.propio !== false && (
                                <>
                                  <BotonIcono icono="clock" etiqueta={`Congelar a ${nombre}`} className="max-lg:hidden" onClick={() => setCongelando(a)} />
                                  <BotonIcono icono="userX" etiqueta={`Retirar a ${nombre}`} className="text-danger-text max-lg:hidden" onClick={() => setRetirando(a)} />
                                </>
                              )}
                              <MenuMas
                                className="lg:hidden"
                                etiqueta={`Más acciones de ${nombre}`}
                                titulo={nombre}
                                acciones={[
                                  {
                                    clave: "mover",
                                    etiqueta: "Mover de grupo",
                                    icono: "swap",
                                    onClick: () => setMover({ ids: [a.inscripcionId], quien: nombre, uno: a }),
                                  },
                                  ...(a.propio !== false
                                    ? [
                                        { clave: "congelar", etiqueta: "Congelar", icono: "clock" as const, onClick: () => setCongelando(a) },
                                        { clave: "retirar", etiqueta: "Retirar", icono: "userX" as const, peligrosa: true, separar: true, onClick: () => setRetirando(a) },
                                      ]
                                    : []),
                                ]}
                              />
                            </>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <Paginacion {...lista.paginacion} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] text-texto-4">Tocá un nombre para ver su ficha. Marcá varios para moverlos juntos.</p>
              <div className="max-lg:hidden">
                <LeyendaModulos />
              </div>
            </div>
          </div>
        )}
      </div>
    </PanelLateral>
  );
}

/** Las columnas de la lista en la compu: la cabecera y las filas usan las mismas. */
const COLUMNAS = "lg:grid-cols-[minmax(0,1fr)_8.5rem_7rem_4.5rem_6.5rem_12.5rem] lg:items-center lg:gap-3";
const COLUMNAS_SIN_ASISTENCIA = "lg:grid-cols-[minmax(0,1fr)_8.5rem_7rem_6.5rem_12.5rem] lg:items-center lg:gap-3";

function Dato({ etiqueta, valor, pie, urgente }: { etiqueta: string; valor: string; pie: string; urgente?: boolean }) {
  return (
    <div className="min-w-0">
      <span className="block truncate text-[11px] font-semibold uppercase tracking-wide text-texto-4">{etiqueta}</span>
      <span className={`mt-0.5 block text-base font-bold tabular-nums sm:text-lg ${urgente ? "text-danger-text" : "text-texto"}`}>{valor}</span>
      {/* En el celular el pie se guarda: la lista tiene que verse sin bajar tanto. */}
      <span className="hidden truncate text-[12px] text-texto-3 sm:block">{pie}</span>
    </div>
  );
}

/** Los módulos del grupo con su docente; «en curso» por las fechas de cada uno. */
function Modulos({ d, mesActual }: { d: NonNullable<Awaited<ReturnType<typeof apiAcademia.grupo>>>; mesActual: string }) {
  const hoy = isoDia(new Date());
  const p = usePalabras();
  return (
    <ul className="divide-y divide-borde-soft">
      {[...d.materiasGrupo]
        .sort((x, y) => x.materia.orden - y.materia.orden)
        .map((mg) => {
          const enCurso = mg.desde <= hoy && hoy <= mg.hasta;
          const terminado = mg.hasta < hoy;
          return (
            <li key={mg.id} className="flex items-start gap-3 py-2.5">
              <span className={`flex h-7 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold ${enCurso ? "bg-primary-50 text-primary-700" : "bg-muted text-texto-4"}`}>
                M{mg.materia.orden}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-sm ${enCurso ? "font-semibold text-texto" : "text-texto-2"}`}>{mg.materia.nombre}</span>
                <span className="block truncate text-xs text-texto-3">
                  {mg.docente ? `Prof. ${mg.docente.nombre}` : `${p.Docente} por elegir`} · {fechaCorta(mg.desde)} al {fechaCorta(mg.hasta)}
                </span>
                {mg.horario && <span className="block text-xs font-semibold text-primary-700">{horarioGrupo(mg.horario)}</span>}
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-xs capitalize text-texto-2">{nombreMes(mg.mesLiquidacion, mesActual)}</span>
                {terminado ? <Chip tono="gris">terminado</Chip> : enCurso ? <Chip tono="marca">en curso</Chip> : null}
              </span>
            </li>
          );
        })}
    </ul>
  );
}
