import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import MenuMas, { type AccionMenu } from "../../components/MenuMas";
import { Paginacion } from "../../components/Paginacion";
import PanelLateral from "../../components/PanelLateral";
import { AvisoOk, Boton, Campo, Cargando, Confirmar, ErrorMsg, Input, Modal, Select, Vacio, useAviso } from "../../components/ui";
import { apiAcademia } from "../../lib/academia/apiAcademia";
import { mesCorto, mesDe } from "../../lib/academia/calendario";
import { esDatoViejo, mensajeDelBackend, tieneCodigo } from "../../lib/academia/errores";
import { avisoFotosPendientes, avisoInscripcionHecha } from "../../lib/academia/fotos";
import { etiquetaParentesco, fechaCorta, horarioGrupo, horasEntre, nombreAlumno, nombreDe, SEMANA, textosMovidos } from "../../lib/academia/formato";
import { useChoques } from "../../lib/academia/choques";
import type { AlumnoDelGrupo, ConsultaChoques, Docente, FiltroAlumnosGrupo, GrupoDetalle } from "../../lib/academia/tipos";
import { useControlaAsistencia } from "../../lib/academia/useControlaAsistencia";
import { usePalabras } from "../../lib/academia/usePalabras";
import { abrirWhatsapp, rutaCobroInscripcion, textoFormaPago } from "../../lib/academia/vista";
import { enlaceWhatsApp } from "../../lib/agenda/recordatorio";
import { ApiError } from "../../lib/api";
import { fmtMoney, isoDia } from "../../lib/format";
import { usePaginado } from "../../lib/paginado";
import { cobraCuotas, tieneFeature, tienePermiso } from "../../lib/permisos";
import { veMontosAcademia } from "../../lib/permisosAcademia";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";
import { AvisoChoques } from "./AvisoChoques";
import ClasesDelGrupo from "./ClasesDelGrupo";
import Descongelar from "./Descongelar";
import { DialogoCompartir } from "./CompartirInscripcion";
import HorarioModulo, { modulosPorCursar } from "./HorarioModulo";
import Inscribir from "./Inscribir";
import MarcaUniforme from "./MarcaUniforme";
import { NuevoDocenteRapido } from "./NuevoDocenteRapido";
import {
  BotonFila,
  EncabezadoPagina,
  ErrorDeCarga,
  EstadoDeCuenta,
  PagoDelModulo,
  FiltrosConteo,
  GrillaKpi,
  KpiTarjeta,
  LISTA,
  PaginaAcademia,
  PuntosPago,
  ResumenPanel,
  SeccionPanel,
  TABLA,
  Tarjeta,
} from "./piezas";
import SelectorAula, { AULA_TEXTO_ANTERIOR, type ValorAula } from "./SelectorAula";

/**
 * E3 · Detalle de grupo, versión limpia (lienzo E3 v2): el centralizador,
 * pero vivo. Arriba el curso, el horario y la barra de módulos con su mes;
 * una acción principal (Inscribir) y el resto en "⋯". La lista lleva los
 * filtros como indicadores (Todos · Deben · Retirados; «Al día» salió el 26-oct, U4: era el complemento de «Deben») y tocar una
 * fila abre el panel del estudiante con su estado de cuenta, Cobrar y el
 * enlace de pago por WhatsApp. Asistencia y Notas son sus propias pantallas
 * (N6, E13): cada cosa en su lugar, no las dos en la misma celda.
 *
 * El docente ve a los suyos sin montos ni teléfonos: sólo si pagaron el
 * módulo actual (D6).
 */
export default function Grupo() {
  const { id } = useParams();
  const grupoId = Number(id);
  const navigate = useNavigate();
  const { state } = useLocation() as { state?: { avisos?: string[] } | null };
  const { usuario, negocio, rubro } = useAuth();
  const p = usePalabras();
  const conAsistencia = useControlaAsistencia();
  const [filtro, setFiltro] = useState<FiltroAlumnosGrupo>("todos");
  const [elegido, setElegido] = useState<AlumnoDelGrupo | null>(null);
  /** B9: el diálogo del enlace de preinscripción de este grupo. */
  const [compartiendo, setCompartiendo] = useState(false);
  const [inscribiendo, setInscribiendo] = useState(false);
  const [editando, setEditando] = useState(false);
  const [cambiandoHorario, setCambiandoHorario] = useState(false);
  const [descongelando, setDescongelando] = useState<AlumnoDelGrupo | null>(null);
  const [cancelando, setCancelando] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [errorAccion, setErrorAccion] = useState("");
  /** Lo que avisa el backend al guardar (más de 4 h por día, clases regeneradas…). */
  const [aviso, setAviso] = useAviso(8000);

  const grupo = useApi(() => apiAcademia.grupo(grupoId), [grupoId]);
  const alumnos = usePaginado((pg) => apiAcademia.alumnosDelGrupo(grupoId, filtro, pg), [grupoId, filtro]);
  /**
   * Los números de cada filtro, contados con el mismo filtro que la lista
   * (una página de 1 fila por filtro): así "Todos" incluye al retirado que se
   * ve en la lista, y "Vencidos" es exactamente lo que muestra ese filtro. Los
   * contadores del grupo (`inscritos`, `deben`) cuentan otra cosa: sólo las
   * inscripciones vivas.
   */
  const conteos = useApi(
    () =>
      Promise.all(
        (["todos", "deben", "retirados", "congelados"] as const).map((f) =>
          apiAcademia
            .alumnosDelGrupo(grupoId, f, { page: 1, pageSize: 1 })
            .then((r) => [f, r.total] as const)
            .catch(() => [f, null] as const),
        ),
      ).then((pares) => Object.fromEntries(pares) as Record<FiltroAlumnosGrupo, number | null>),
    [grupoId],
  );
  const n = (f: FiltroAlumnosGrupo) => conteos.datos?.[f] ?? null;

  /**
   * Lo que se abre sobre toda la página (inscribir, editar, cancelar,
   * compartir) cierra antes el panel del estudiante: en escritorio el panel
   * no tiene velo y el diálogo quedaba encima de él, dos cosas abiertas a la
   * vez. En el celular el panel ya tapa estos botones.
   */
  const sobreLaPagina = (abrir: () => void) => () => {
    setElegido(null);
    abrir();
  };

  // El docente ve a sus alumnos sin montos (PLAN-ACADEMIAS §4).
  const sinMontos = !veMontosAcademia(usuario);
  const volverA = sinMontos ? "/academia/mis-clases" : "/academia/calendario";
  const cobra = cobraCuotas({ features: negocio?.features, rubro, permisos: usuario?.permisos, permisosPropios: usuario?.permisosPropios });
  const inscribe = tienePermiso(usuario, "academia.inscribir");
  const arma = tienePermiso(usuario, "academia.grupos");
  // B9: el enlace de la página para preinscribirse. Sólo con la feature y
  // para quien maneja inscripciones (el docente no).
  const comparte = !sinMontos && inscribe && tieneFeature(negocio?.features, "preinscripcion_online");

  const g = grupo.datos;
  if (grupo.error && !g) {
    return (
      <PaginaAcademia>
        <EncabezadoPagina titulo="Grupo" volver={{ a: volverA, texto: sinMontos ? "Mis clases" : "Calendario" }} />
        <Tarjeta etiqueta="Grupo">
          <ErrorDeCarga
            falla={grupo.falla}
            mensaje={grupo.error}
            onReintentar={grupo.recargar}
            que="este grupo"
            volver={sinMontos ? { a: "/academia/mis-clases", texto: "Ir a mis clases" } : { a: "/academia/calendario", texto: "Volver al calendario" }}
          />
        </Tarjeta>
      </PaginaAcademia>
    );
  }
  if (!g) return <Cargando />;

  const actual = g.materiaActual;
  // Al docente no le llega `resumenCobro…pagaron` (QA 23-oct): se trata como ausente.
  const cobroActual = actual ? (g.resumenCobro?.porMateria?.find((m) => m.materiaOrden === actual.orden) ?? null) : null;
  const mgActual = actual ? g.materiasGrupo.find((m) => m.materia.orden === actual.orden) : null;
  const docenteActual = actual?.docente ?? g.materiasGrupo.find((m) => m.docente)?.docente?.nombre ?? null;
  const subtitulo = [
    nombreDe(g.sede),
    g.aula,
    docenteActual ? `Prof. ${docenteActual}` : null,
    actual && mgActual
      ? `M${actual.orden} ${actual.nombre} (${fechaCorta(mgActual.desde)} al ${fechaCorta(mgActual.hasta)})`
      : `hasta el ${fechaCorta(g.fechaFin)}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const acciones: AccionMenu[] = [
    ...(conAsistencia
      ? [{ clave: "lista", etiqueta: "Pasar lista", icono: "lista" as const, onClick: () => navigate(`/academia/grupos/${grupoId}/lista`) }]
      : []),
    // Quien no carga notas (recepción) las puede mirar, pero el menú no le
    // promete cargarlas: el servidor se lo rechazaba (QA ronda 2, B-05).
    {
      clave: "notas",
      etiqueta: tienePermiso(usuario, "notas.registrar") ? "Cargar notas" : "Ver notas",
      icono: "edit",
      onClick: () => navigate(`/academia/grupos/${grupoId}/notas`),
    },
    ...(comparte && g.inscripcionAbierta && g.estado !== "TERMINADO" && !g.cancelado
      ? [{ clave: "compartir", etiqueta: "Compartir enlace de inscripción", icono: "compartir" as const, onClick: sobreLaPagina(() => setCompartiendo(true)) }]
      : []),
    ...(arma
      ? [
          { clave: "editar", etiqueta: "Editar grupo", onClick: sobreLaPagina(() => setEditando(true)), separar: true },
          ...(!g.cancelado && modulosPorCursar(g).length
            ? [{ clave: "horario", etiqueta: `Cambiar horario de un ${p.materia}`, icono: "clock" as const, onClick: sobreLaPagina(() => setCambiandoHorario(true)) }]
            : []),
          g.cancelado
            ? { clave: "reactivar", etiqueta: "Reactivar grupo", onClick: () => void cambiarCancelado(false) }
            : { clave: "cancelar", etiqueta: "Cancelar grupo", onClick: sobreLaPagina(() => setCancelando(true)), peligrosa: true },
        ]
      : []),
  ];

  /** Cancelar (o reactivar) el grupo: deja de aparecer en la lista y no inscribe. */
  async function cambiarCancelado(cancelado: boolean) {
    setProcesando(true);
    setErrorAccion("");
    try {
      const nuevo = await apiAcademia.editarGrupo(grupoId, { cancelado });
      grupo.setDatos(nuevo);
      setCancelando(false);
      setAviso([cancelado ? "Grupo cancelado." : "Grupo reactivado.", ...(nuevo.avisos ?? [])].join(" "));
    } catch (e) {
      setErrorAccion(mensajeDelBackend(e, "No se pudo guardar"));
      setCancelando(false);
    } finally {
      setProcesando(false);
    }
  }

  // QA 23-oct: el docente ve sólo el semáforo; ni "pagaron" ni "falta pagar".
  const conPie = alumnos.items.length > 0 && ((!sinMontos && !!cobroActual) || alumnos.paginacion.total > 20);

  return (
    <PaginaAcademia conBarraAbajo className={elegido ? "md:mr-[380px] md:w-auto" : ""}>
      {/* En el celular Inscribir va en la barra de abajo y el "⋯" sube a la
          esquina, a la altura de "Calendario": solo debajo del título quedaba
          suelto. */}
      <div className="relative max-md:pr-12">
        <EncabezadoPagina
          titulo={`${nombreDe(g.carrera)} · ${horarioGrupo(g)}`}
          volver={{ a: volverA, texto: sinMontos ? "Mis clases" : "Calendario" }}
          bajada={subtitulo}
          acciones={
            <>
              {inscribe && (
                <Boton
                  icono="plus"
                  className="max-md:!hidden"
                  onClick={sobreLaPagina(() => setInscribiendo(true))}
                  disabled={g.estado === "TERMINADO" || !!g.cancelado}
                >
                  Inscribir {p.alumno}
                </Boton>
              )}
              <span className="max-md:absolute max-md:right-0 max-md:top-0">
                <MenuMas etiqueta="Más acciones del grupo" titulo={`${nombreDe(g.carrera)} · ${horarioGrupo(g)}`} acciones={acciones} />
              </span>
            </>
          }
        />
      </div>

      {state?.avisos?.length ? <AvisoOk>{`Grupo creado. ${state.avisos.join(" · ")}`}</AvisoOk> : null}
      {compartiendo && <DialogoCompartir grupo={g} onCerrar={() => setCompartiendo(false)} />}
      {g.cancelado && (
        <p role="status" className="rounded-xl border border-borde bg-white px-3.5 py-2.5 text-sm font-semibold text-texto-2">
          Grupo cancelado: no aparece en la lista ni recibe inscripciones.
        </p>
      )}
      <AvisoOk>{aviso}</AvisoOk>
      <ErrorMsg>{errorAccion}</ErrorMsg>

      {/* Los números del grupo de un vistazo. El docente ve sólo cuántos son y
          en qué módulo van: lo de pagos es el semáforo de cada uno (B7, QA 23-oct). */}
      <GrillaKpi columnas={sinMontos ? 2 : 4}>
        <KpiTarjeta
          etiqueta="Inscritos"
          icono="users"
          valor={g.inscritos}
          pie={g.cupo != null ? `de ${g.cupo} lugares` : "sin tope de cupo"}
        />
        {sinMontos ? (
          <KpiTarjeta
            etiqueta={`${p.Materia} actual`}
            icono="birrete"
            valor={actual ? `M${actual.orden}` : "—"}
            pie={actual ? actual.nombre : "todavía no empezó"}
          />
        ) : (
          <KpiTarjeta
            etiqueta={cobroActual ? `Pagaron el M${cobroActual.materiaOrden}` : `Pago del ${p.materia}`}
            icono="coins"
            valor={cobroActual ? `${cobroActual.pagaron} de ${cobroActual.total}` : "—"}
            tono={cobroActual && cobroActual.total > 0 && cobroActual.pagaron === cobroActual.total ? "ok" : "normal"}
            pie={actual ? actual.nombre : "todavía no empezó"}
          />
        )}
        {sinMontos ? null : (
          <>
            <KpiTarjeta
              etiqueta="Deben"
              icono="alert"
              valor={g.deben}
              tono={g.deben > 0 ? "urgente" : "normal"}
              pie={g.deben > 0 && g.montoDebe != null ? fmtMoney(g.montoDebe) : "nadie debe"}
            />
            <KpiTarjeta etiqueta="Al día" icono="checkCirculo" valor={g.alDia} tono={g.alDia > 0 ? "ok" : "normal"} pie={`de ${g.inscritos} inscritos`} />
          </>
        )}
      </GrillaKpi>

      <MateriasDelGrupo g={g} />

      <Tarjeta
        id="t-alumnos"
        titulo={p.Alumnos}
        sinRelleno
        acciones={
          <nav aria-label="Más del grupo" className="flex flex-wrap gap-2">
            {conAsistencia && (
              <BotonFila variante="ghost" icono="lista" a={`/academia/grupos/${grupoId}/lista`}>
                Asistencia
              </BotonFila>
            )}
            <BotonFila variante="ghost" icono="edit" a={`/academia/grupos/${grupoId}/notas`}>
              Notas
            </BotonFila>
          </nav>
        }
        barra={
          <FiltrosConteo<FiltroAlumnosGrupo>
            enTarjeta
            etiqueta={`Filtrar ${p.alumnos}`}
            opciones={[
              { clave: "todos", label: "Todos", n: n("todos") },
              ...(sinMontos
                ? // El docente: los que tienen el semáforo prendido (el backend
                  // cuenta `deben` por semáforo para él, QA 23-oct).
                  [{ clave: "deben" as const, label: "Con deuda", n: n("deben"), urgente: true }]
                : [{ clave: "deben" as const, label: "Deben", n: n("deben"), urgente: true }]),
              ...(!sinMontos && (n("congelados") || filtro === "congelados") ? [{ clave: "congelados" as const, label: "Congelados", n: n("congelados") }] : []),
              { clave: "retirados", label: "Retirados", n: n("retirados") },
            ]}
            valor={filtro}
            onChange={(v) => {
              setFiltro(v);
              setElegido(null);
            }}
          />
        }
        pie={
          conPie ? (
            <Paginacion
              {...alumnos.paginacion}
              extra={cobroActual && !sinMontos ? `M${cobroActual.materiaOrden} pagado por ${cobroActual.pagaron} de ${cobroActual.total}` : undefined}
            />
          ) : undefined
        }
      >
        {alumnos.error && !alumnos.items.length ? (
          <div className="p-4 sm:p-5">
            <ErrorMsg onReintentar={alumnos.recargar}>{alumnos.error}</ErrorMsg>
          </div>
        ) : alumnos.cargando && !alumnos.items.length ? (
          <Cargando />
        ) : alumnos.items.length === 0 ? (
          <Vacio
            icono="users"
            titulo={filtro === "todos" ? `Todavía no hay ${p.alumnos} en este grupo` : `Ningún ${p.alumno} en esta lista`}
            accion={
              filtro === "todos" && inscribe ? (
                <Boton icono="plus" onClick={() => setInscribiendo(true)}>
                  Inscribir {p.alumno}
                </Boton>
              ) : undefined
            }
          />
        ) : (
          <TablaAlumnos
            filas={alumnos.items}
            elegido={elegido?.inscripcionId ?? null}
            // Con el panel abierto la columna Cobrar quedaría debajo: el panel ya
            // tiene su "Cobrar".
            conPanel={!!elegido}
            sinMontos={sinMontos}
            cobra={cobra}
            onElegir={setElegido}
            onCobrar={(a) => navigate(rutaCobroInscripcion(a.inscripcionId, g.sede))}
          />
        )}
      </Tarjeta>

      {/* Ítem 14: las clases del grupo, debajo de los estudiantes (que es lo que más se mira):
          para corregir la lista de otro día y el «No vino». */}
      {/* La clave: al cambiar el horario de un módulo, las clases se vuelven a pedir. */}
      <ClasesDelGrupo key={g.materiasGrupo.map((m) => (m.horario ? horarioGrupo(m.horario) : "")).join("|")} g={g} />

      {inscribe && !g.cancelado && g.estado !== "TERMINADO" && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-borde-soft bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(15,23,42,0.06)] md:hidden">
          <Boton icono="plus" className="min-h-11 w-full" onClick={() => setInscribiendo(true)}>
            Inscribir {p.alumno}
          </Boton>
        </div>
      )}

      <PanelAlumno
        fila={elegido}
        sinMontos={sinMontos}
        cobra={cobra}
        onCerrar={() => setElegido(null)}
        onCobrar={(a) => navigate(rutaCobroInscripcion(a.inscripcionId, g.sede))}
        onUniforme={(tiene) => {
          const id = elegido?.alumno.id;
          setElegido((a) => (a ? { ...a, uniforme: tiene } : a));
          alumnos.setItems((x) => x.map((a) => (a.alumno.id === id ? { ...a, uniforme: tiene } : a)));
        }}
        arriba={
          elegido?.estado === "CONGELADA" && inscribe ? (
            <BotonFila icono="swap" onClick={sobreLaPagina(() => setDescongelando(elegido))}>
              Descongelar
            </BotonFila>
          ) : undefined
        }
      />
      {descongelando && (
        <Descongelar
          inscripcionId={descongelando.inscripcionId}
          nombre={nombreAlumno(descongelando.alumno)}
          grupoActual={descongelando.grupoPropioId ?? grupoId}
          carreraId={typeof g.carrera === "string" ? undefined : g.carrera.id}
          onCerrar={() => setDescongelando(null)}
          onHecho={(texto) => {
            setDescongelando(null);
            setAviso(texto);
            grupo.recargar();
            alumnos.recargar();
            conteos.recargar();
          }}
        />
      )}

      {inscribiendo && (
        <Inscribir
          grupoInicial={g}
          onCerrar={() => setInscribiendo(false)}
          onInscrito={(r) => {
            setInscribiendo(false);
            grupo.recargar();
            alumnos.recargar();
            conteos.recargar();
            const sinFotos = avisoFotosPendientes(r.inscripcion);
            if (r.cobrar) navigate(rutaCobroInscripcion(r.inscripcion.id, g.sede, r.montoHoy), sinFotos ? { state: { aviso: sinFotos } } : undefined);
            else setAviso(avisoInscripcionHecha(r.nombre, sinFotos));
          }}
        />
      )}
      {editando && (
        <EditarGrupo
          g={g}
          onCerrar={() => setEditando(false)}
          onGuardado={(nuevo) => {
            setEditando(false);
            grupo.setDatos(nuevo);
            setAviso(["Grupo guardado.", ...(nuevo.avisos ?? [])].join(" "));
          }}
        />
      )}
      {cambiandoHorario && (
        <HorarioModulo
          grupo={g}
          orden={actual?.orden}
          onCerrar={() => setCambiandoHorario(false)}
          onCambiado={(texto) => {
            setCambiandoHorario(false);
            grupo.recargar();
            setAviso(texto);
          }}
        />
      )}
      <Confirmar
        abierto={cancelando}
        titulo="Cancelar el grupo"
        texto="Deja de aparecer en la lista y en la página, y no recibe inscripciones. Se puede reactivar."
        etiquetaOk="Cancelar grupo"
        peligroso
        procesando={procesando}
        onCancel={() => setCancelando(false)}
        onOk={() => void cambiarCancelado(true)}
      />
    </PaginaAcademia>
  );
}

/** La barra de materias con su nombre: la actual resaltada, las cerradas con ✓. */
function MateriasDelGrupo({ g }: { g: GrupoDetalle }) {
  const p = usePalabras();
  const filas = [...g.materiasGrupo].sort((a, b) => a.materia.orden - b.materia.orden);
  if (!filas.length) return null;
  const conOtroHorario = filas.filter((m) => m.horario);
  const estado = (orden: number) => g.materias.find((m) => m.orden === orden)?.estado ?? "FUTURA";
  const hoy = mesDe(new Date());
  const cols = { gridTemplateColumns: `repeat(${filas.length}, minmax(0, 1fr))` };
  return (
    <Tarjeta id="t-modulos" titulo={`${p.Materias} del grupo`}>
      <div className="space-y-2">
        <div className="grid gap-1.5" style={cols}>
          {filas.map((m) => (
            <span
              key={m.id}
              className={`h-1.5 rounded-full ${estado(m.materia.orden) === "FUTURA" ? "bg-primary-100" : "bg-primary"}`}
            />
          ))}
        </div>
        <div className="grid gap-1.5 text-[12px] sm:text-[13px]" style={cols}>
          {filas.map((m) => {
            const e = estado(m.materia.orden);
            return (
              <span key={m.id} className={`truncate ${e === "ACTUAL" ? "font-semibold text-primary-700" : "text-texto-3"}`}>
                M{m.materia.orden} <span className="hidden sm:inline">{m.materia.nombre} </span>· {mesCorto(m.mesLiquidacion)}
                {e === "CERRADA" ? " ✓" : e === "ACTUAL" ? " · actual" : m.mesLiquidacion.slice(0, 4) !== hoy.slice(0, 4) ? ` ${m.mesLiquidacion.slice(0, 4)}` : ""}
              </span>
            );
          })}
        </div>
        {conOtroHorario.map((m) => (
          <p key={m.id} className="text-[13px] text-texto-2">
            M{m.materia.orden} se pasa en otro horario: <b className="text-texto">{horarioGrupo(m.horario!)}</b>
          </p>
        ))}
      </div>
    </Tarjeta>
  );
}

function subtituloFila(a: AlumnoDelGrupo, sinMontos: boolean): string {
  const partes = [a.alumno.codigo];
  if (a.alumno.menor) partes.push("menor");
  if (a.descuento && !sinMontos) {
    const tipo = a.descuento.tipo === "BECA" ? "beca" : "promo";
    partes.push(a.descuento.pct != null ? `${tipo} ${a.descuento.pct} %` : tipo);
  }
  if (a.estado === "CONGELADA") partes.push("congelado");
  partes.push(...textosMovidos(a));
  if (a.estado === "RETIRADA") partes.push("retirado");
  else if (a.estado === "OBSERVACION" || a.estado === "EN_OBSERVACION") partes.push("en observación");
  return partes.filter(Boolean).join(" · ");
}

/**
 * La tabla del grupo en escritorio y las tarjetas en el celular
 * (PLAN-TABLAS-MOVIL §2): nada de scroll lateral. La fila entera se toca; a
 * lo sumo queda el enlace "Cobrar" cuando hay algo que cobrar.
 */
function TablaAlumnos({
  filas,
  elegido,
  conPanel,
  sinMontos,
  cobra,
  onElegir,
  onCobrar,
}: {
  filas: AlumnoDelGrupo[];
  elegido: number | null;
  conPanel: boolean;
  sinMontos: boolean;
  cobra: boolean;
  onElegir: (a: AlumnoDelGrupo) => void;
  onCobrar: (a: AlumnoDelGrupo) => void;
}) {
  const p = usePalabras();
  const conAsistencia = useControlaAsistencia();
  const conCobrar = !sinMontos && !conPanel;
  // L6: la columna Cuotas del docente lleva "Debe, pasó la espera" entero (≈160 px); con
  // 140 se desbordaba sobre la asistencia.
  const columnas = sinMontos
    ? conAsistencia
      ? "grid-cols-[minmax(180px,2fr)_184px_96px] gap-x-6"
      : "grid-cols-[minmax(180px,2fr)_184px] gap-x-6"
    : conCobrar
      ? conAsistencia
        ? "grid-cols-[minmax(200px,2fr)_110px_120px_90px_110px_96px]"
        : "grid-cols-[minmax(200px,2fr)_110px_120px_110px_96px]"
      : conAsistencia
        ? "grid-cols-[minmax(180px,2fr)_100px_110px_80px_100px]"
        : "grid-cols-[minmax(180px,2fr)_100px_110px_100px]";
  return (
    <>
      <div className="hidden md:block">
        <div className={`grid ${columnas} gap-3 px-5 py-2.5 ${TABLA.encabezado}`}>
          <span>{p.Alumno}</span>
          {sinMontos ? <span>Cuotas</span> : <span>Forma de pago</span>}
          {!sinMontos && <span>Pagos</span>}
          {conAsistencia && <span>Asistencia</span>}
          {!sinMontos && <span className="text-right">Debe</span>}
          {conCobrar && <span />}
        </div>
        <ul>
          {filas.map((a) => {
            const retirado = a.estado === "RETIRADA";
            return (
              <li key={a.inscripcionId}>
                {/* La fila no es un botón: el nombre es el botón que abre el
                    panel (y se estira sobre toda la fila con `after:`), y
                    "Cobrar" es otro botón aparte, encima. Un botón dentro de
                    otro es HTML inválido y los lectores de pantalla lo pierden. */}
                <div
                  className={`relative grid ${columnas} items-center gap-3 border-t border-borde-soft px-5 py-3 transition-colors ${
                    elegido === a.inscripcionId ? "bg-primary-50" : "hover:bg-muted"
                  } ${retirado ? "opacity-50" : ""}`}
                >
                  <span className="min-w-0">
                    <button
                      type="button"
                      aria-label={`Ver a ${nombreAlumno(a.alumno)}`}
                      aria-expanded={elegido === a.inscripcionId}
                      onClick={() => onElegir(a)}
                      className="block max-w-full truncate text-left text-sm font-semibold text-texto after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-primary"
                    >
                      {nombreAlumno(a.alumno)}
                    </button>
                    <span className="block truncate text-[12px] text-texto-3">{subtituloFila(a, sinMontos)}</span>
                  </span>
                  {sinMontos ? (
                    <span className="min-w-0">
                      <PagoDelModulo estado={a.estadoPago} semaforo={a.semaforo} conSemaforo />
                    </span>
                  ) : (
                    <>
                      <span className="truncate text-sm text-texto-2">{textoFormaPago(a.formaPago, a.plan?.nombre)}</span>
                      <PuntosPago pagos={a.pagos} />
                    </>
                  )}
                  {conAsistencia && <span className="text-sm tabular-nums text-texto-2">{a.asistenciaPct != null ? `${Math.round(a.asistenciaPct)} %` : "—"}</span>}
                  {!sinMontos && (
                    <span className={`text-right text-sm font-semibold tabular-nums ${a.vencido ? "text-danger-text" : "text-texto-2"}`}>
                      {(a.saldo ?? 0) > 0 ? fmtMoney(a.saldo) : ""}
                    </span>
                  )}
                  {conCobrar && (
                    <span className="text-right">
                      {cobra && (a.saldo ?? 0) > 0 && !retirado && a.estado !== "CONGELADA" && (
                        <BotonFila
                          icono="dollar"
                          aria-label={`Cobrar a ${nombreAlumno(a.alumno)}`}
                          onClick={() => onCobrar(a)}
                          className="relative z-10"
                        >
                          Cobrar
                        </BotonFila>
                      )}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <ul className={`${LISTA.lista} md:hidden`}>
        {filas.map((a) => (
          <li key={a.inscripcionId}>
            <button
              type="button"
              onClick={() => onElegir(a)}
              className={`flex w-full items-start justify-between gap-3 text-left ${LISTA.itemHover} ${a.estado === "RETIRADA" ? "opacity-50" : ""}`}
            >
              <span className="min-w-0 space-y-1">
                <span className="block truncate text-[15px] font-semibold text-texto">{nombreAlumno(a.alumno)}</span>
                <span className="flex min-w-0 items-center gap-2 text-[13px] text-texto-3">
                  <span className="shrink-0">
                    {sinMontos ? (
                      <PagoDelModulo estado={a.estadoPago} semaforo={a.semaforo} conSemaforo />
                    ) : (
                      <PuntosPago pagos={a.pagos} />
                    )}
                  </span>
                  <span className="truncate">
                    {[sinMontos ? null : textoFormaPago(a.formaPago, a.plan?.nombre), conAsistencia && a.asistenciaPct != null ? `${Math.round(a.asistenciaPct)} %` : null, subtituloFila(a, sinMontos)]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </span>
              {!sinMontos && (a.saldo ?? 0) > 0 && (
                <span className={`shrink-0 text-[15px] font-bold tabular-nums ${a.vencido ? "text-danger-text" : "text-texto"}`}>
                  {fmtMoney(a.saldo)}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * El panel del alumno (lateral en escritorio, hoja en el celular): su estado
 * de cuenta en esta inscripción y las acciones Cobrar · WhatsApp · Ficha.
 */
export function PanelAlumno({
  fila,
  sinMontos,
  cobra,
  onCerrar,
  onCobrar,
  arriba,
  ventana = false,
  onUniforme,
}: {
  fila: AlumnoDelGrupo | null;
  sinMontos: boolean;
  cobra: boolean;
  /** Los módulos del grupo por orden: las cuotas dicen «M2 Degradados» (D6). */
  onCerrar: () => void;
  onCobrar: (a: AlumnoDelGrupo) => void;
  /** Lo que va arriba del resumen: desde el calendario, «Volver al grupo» y las acciones. */
  arriba?: ReactNode;
  /** Desde el calendario se abre en la ventana grande del grupo, no al costado. */
  ventana?: boolean;
  /** Se le marcó o quitó el uniforme: quien lista se actualiza. */
  onUniforme?: (tiene: boolean) => void;
}) {
  const navigate = useNavigate();
  const p = usePalabras();
  const conAsistencia = useControlaAsistencia();
  const alumnoId = fila?.alumno.id ?? null;
  const ficha = useApi(() => (alumnoId ? apiAcademia.alumno(alumnoId) : Promise.resolve(null)), [alumnoId]);
  const [error, setError] = useState("");
  const [avisando, setAvisando] = useState(false);
  useEffect(() => setError(""), [fila?.inscripcionId]);
  if (!fila) return null;

  const datos = ficha.datos?.id === fila.alumno.id ? ficha.datos : null;
  const inscripcion = datos?.inscripciones.find((i) => i.id === fila.inscripcionId) ?? null;
  const tutor = datos?.tutores.find((t) => t.principal) ?? datos?.tutores[0] ?? null;
  const pendiente = inscripcion?.cuotas.find((c) => c.estado !== "PAGADA" && c.estado !== "ANULADA" && c.vencida) ??
    inscripcion?.cuotas.find((c) => c.estado !== "PAGADA" && c.estado !== "ANULADA");
  // Como el recordatorio del backend: al tutor si es menor o si el alumno no
  // tiene teléfono.
  const destinoWhats = tutor && (fila.alumno.menor || !datos?.telefono) ? tutor : null;

  async function whatsapp() {
    setError("");
    // Con algo que se debe, el recordatorio de esa cuota con el enlace de
    // pago (ronda 2): queda anotado.
    if (pendiente && !sinMontos && fila!.estado !== "CONGELADA") {
      setAvisando(true);
      try {
        const r = await apiAcademia.recordatorio(pendiente.id);
        abrirWhatsapp(r.url);
      } catch (e) {
        setError(mensajeDelBackend(e, "No se pudo armar el mensaje"));
        // La cuota ya no debe nada o el grupo se canceló: el panel mostraba datos viejos.
        if (esDatoViejo(e)) ficha.recargar();
      } finally {
        setAvisando(false);
      }
      return;
    }
    const telefono = destinoWhats?.telefono ?? datos?.telefono;
    const url = enlaceWhatsApp(telefono, `Hola ${destinoWhats?.nombre.split(" ")[0] ?? fila!.alumno.nombres.split(" ")[0]}`);
    if (url) abrirWhatsapp(url);
    else setError("No tiene un teléfono cargado.");
  }

  const subtitulo = [
    fila.alumno.codigo,
    sinMontos ? null : textoFormaPago(fila.formaPago, fila.plan?.nombre),
    tutor && fila.alumno.menor && !sinMontos ? `tutor: ${tutor.nombre}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <PanelLateral
      abierto
      ventana={ventana}
      titulo={nombreAlumno(fila.alumno)}
      subtitulo={subtitulo}
      onClose={onCerrar}
      acciones={
        <>
          {cobra && !sinMontos && (fila.saldo ?? 0) > 0 && fila.estado !== "RETIRADA" && fila.estado !== "CONGELADA" && (
            <Boton className={ventana ? "w-full sm:order-last sm:w-auto sm:px-8" : "w-full"} onClick={() => onCobrar(fila)}>
              Cobrar {fmtMoney(fila.saldo)}
            </Boton>
          )}
          {/* El docente no escribe a los estudiantes ni ve su ficha: lo dice
              en clase y el recordatorio lo manda la recepción. */}
          {!sinMontos && (
            // Lado a lado si entran; si el texto es largo, uno debajo del otro (sin partir el texto).
            <div className="flex flex-wrap gap-2">
              <Boton variante="ghost" className="flex-auto whitespace-nowrap" onClick={() => void whatsapp()} disabled={avisando}>
                {pendiente && fila.estado !== "CONGELADA" ? (destinoWhats ? "Enviar QR al tutor" : "Enviar QR por WhatsApp") : destinoWhats ? "WhatsApp al tutor" : "WhatsApp"}
              </Boton>
              <Boton variante="ghost" className="flex-auto whitespace-nowrap" onClick={() => navigate(`/academia/alumnos/${fila.alumno.id}`)}>
                Ficha completa
              </Boton>
            </div>
          )}
        </>
      }
    >
      <div className={`space-y-4 ${ventana ? "lg:min-h-[58dvh]" : ""}`}>
        {arriba}
        {/* Lo que importa de un vistazo: cuánto debe (o si pagó el módulo, para
            el docente) y cómo viene de asistencia. */}
        <ResumenPanel className="grid grid-cols-2 gap-3">
          {sinMontos ? (
            <div className="min-w-0 text-sm">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-texto-4">Cuotas</span>
              <span className="mt-1 block">
                <PagoDelModulo estado={fila.estadoPago} semaforo={fila.semaforo} conSemaforo />
              </span>
            </div>
          ) : (
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-texto-4">Por pagar</span>
              <span
                className={`mt-0.5 block text-lg font-bold tabular-nums ${(fila.saldo ?? 0) > 0 && fila.vencido ? "text-danger-text" : "text-texto"}`}
              >
                {(fila.saldo ?? 0) > 0 ? fmtMoney(fila.saldo) : "Nada"}
              </span>
            </div>
          )}
          {conAsistencia && (
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-texto-4">Asistencia</span>
              <span className="mt-0.5 block text-lg font-bold tabular-nums text-texto">
                {fila.asistenciaPct != null ? `${Math.round(fila.asistenciaPct)} %` : "—"}
              </span>
            </div>
          )}
        </ResumenPanel>
        {fila.uniforme != null && fila.estado !== "RETIRADA" && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-borde-soft px-4 py-2">
            <span className="text-sm text-texto-2">{fila.uniforme ? "Ya tiene su uniforme" : "Todavía sin uniforme"}</span>
            <MarcaUniforme alumnoId={fila.alumno.id} nombre={nombreAlumno(fila.alumno)} tiene={fila.uniforme} onCambio={onUniforme} onError={setError} />
          </div>
        )}
        {/* En la ventana grande, la cuenta y el contacto van lado a lado. */}
        <div className={ventana ? "lg:grid lg:grid-cols-2 lg:items-start lg:gap-8 lg:[&>section]:border-t-0 lg:[&>section]:pt-0" : ""}>
          {!sinMontos && (
            <SeccionPanel titulo={`Estado de cuenta${fila.formaPago || fila.plan ? ` · ${textoFormaPago(fila.formaPago, fila.plan?.nombre)}` : ""}`}>
              {ficha.cargando && !datos ? (
                <Cargando />
              ) : inscripcion ? (
                <EstadoDeCuenta cuotas={inscripcion.cuotas} />
              ) : (
                <ul className="space-y-1 text-sm">
                  {fila.pagos.map((x) => (
                    <li key={x.materiaOrden} className="flex justify-between gap-3">
                      <span>M{x.materiaOrden}</span>
                      <span className={x.estado === "VENCIDA" ? "font-semibold text-danger-text" : "text-texto-3"}>{x.detalle}</span>
                    </li>
                  ))}
                </ul>
              )}
            </SeccionPanel>
          )}
          {!sinMontos && (datos?.telefono || (fila.alumno.menor && tutor)) && (
            <SeccionPanel titulo="Contacto">
              <dl className="space-y-2 text-sm">
                {datos?.telefono && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-texto-3">Teléfono</dt>
                    <dd className="tabular-nums text-texto">{datos.telefono}</dd>
                  </div>
                )}
                {fila.alumno.menor && tutor && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-texto-3">Tutor</dt>
                    <dd className="min-w-0 text-right text-texto">
                      {tutor.nombre} ({etiquetaParentesco(tutor.parentesco)}){tutor.telefono ? ` · ${tutor.telefono}` : ""}
                    </dd>
                  </div>
                )}
              </dl>
            </SeccionPanel>
          )}
        </div>
        <ErrorMsg>{error}</ErrorMsg>
        {!datos && ficha.error && <ErrorMsg>{`No se pudo cargar la ficha del ${p.alumno}.`}</ErrorMsg>}
      </div>
    </PanelLateral>
  );
}

/** El valor de la opción «+ Nuevo docente…» del desplegable: no es un id. */
const NUEVO_DOCENTE = "nuevo-docente";

/**
 * Editar el grupo: aula, cupo, la inscripción y la página, y el docente de cada materia.
 *
 * Ítem 11 de la revisión del 08-nov: como en Abrir grupo, el alta rápida de un
 * docente («+ Nuevo docente…»), «El mismo en todos» y sólo los docentes de la
 * sede del grupo (más el que ya tenía, aunque sea de otra). D6: cambiar el
 * docente de un módulo que ya empezó le pasa el pago del módulo entero al
 * nuevo; se avisa al lado, con el camino para un solo día («No vino»).
 */
export function EditarGrupo({
  g,
  onCerrar,
  onGuardado,
}: {
  g: GrupoDetalle;
  onCerrar: () => void;
  onGuardado: (g: GrupoDetalle) => void;
}) {
  const p = usePalabras();
  const { usuario } = useAuth();
  const docentes = useApi(() => apiAcademia.docentes().catch(() => []), []);
  // C9: los dados de alta desde acá (la lista del backend ya estaba cargada).
  const [altasDocente, setAltasDocente] = useState<Docente[]>([]);
  const [altaDocentePara, setAltaDocentePara] = useState<number | null>(null);
  const [avisoDocente, setAvisoDocente] = useState("");
  // Dar de alta pide lo mismo que Personal (`personal.gestionar`).
  const puedeAltaDocente = tienePermiso(usuario, "personal.gestionar");
  // El aula se elige de la lista de la sede (BACK-5). Un grupo viejo con el texto
  // sin enlazar lo conserva mientras no se toque el selector.
  const aulaInicial: ValorAula = g.aulaId ?? (g.aula ? AULA_TEXTO_ANTERIOR : null);
  const [aulaId, setAulaId] = useState<ValorAula>(aulaInicial);
  const [nombreAula, setNombreAula] = useState<string | null>(null);
  const [cupo, setCupo] = useState(g.cupo != null ? String(g.cupo) : "");
  const [abierta, setAbierta] = useState(g.inscripcionAbierta);
  const [publicar, setPublicar] = useState(g.publicarEnPagina);
  const [docentePor, setDocentePor] = useState<Record<number, number | null>>(
    Object.fromEntries(g.materiasGrupo.map((m) => [m.materia.id, m.docente?.personalId ?? null])),
  );
  // Drick, 08-nov: el grupo se edita entero, también cuándo empieza. El backend ya movía todo
  // (módulos, clases y vencimientos que siguen al inicio de un módulo, `moverInicio`); sólo
  // faltaba la pantalla, y hubo que mover a mano en la base los cuatro grupos de Drick.
  const [nombre, setNombre] = useState(g.nombre);
  const [dias, setDias] = useState<number[]>(g.dias);
  const [horaInicio, setHoraInicio] = useState(g.horaInicio);
  const [horaFin, setHoraFin] = useState(g.horaFin);
  const [fechaInicio, setFechaInicio] = useState(g.fechaInicio);
  /** `FECHA_PASADA`: el inicio quedó antes del módulo en curso; quien configura lo puede confirmar. */
  const [pasado, setPasado] = useState<{ puedeConfirmar: boolean } | null>(null);
  const [confirmarPasado, setConfirmarPasado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const delBackend = docentes.datos ?? [];
  const conocidos = [...delBackend, ...altasDocente.filter((n) => !delBackend.some((d) => d.personalId === n.personalId))];
  const asignados = new Set(g.materiasGrupo.map((m) => m.docente?.personalId).filter((x): x is number => x != null));
  // Los de la sede del grupo (o sin sede); el que ya dicta un módulo queda aunque sea de otra.
  const libres = conocidos.filter((d) => asignados.has(d.personalId) || !d.sedes.length || d.sedes.some((s) => s.id === g.sede.id));
  const nombreDe_ = (id: number | null | undefined) => conocidos.find((d) => d.personalId === id)?.nombre ?? null;
  const materiasOrden = [...g.materiasGrupo].sort((a, b) => a.materia.orden - b.materia.orden);
  /** «El mismo docente en todos»: el elegido en un módulo pasa a los demás. */
  const mismoEnTodos = (docenteId: number) =>
    setDocentePor(Object.fromEntries(g.materiasGrupo.map((m) => [m.materia.id, docenteId])) as Record<number, number | null>);
  const elegirDocente = (materiaId: number, valor: string) => {
    if (valor === NUEVO_DOCENTE) return setAltaDocentePara(materiaId);
    setDocentePor({ ...docentePor, [materiaId]: valor ? Number(valor) : null });
  };
  // D6: los módulos ya empezados (o terminados) a los que se les cambia el docente.
  const hoyIso = isoDia(new Date());
  const cambiosEmpezados = materiasOrden.filter(
    (m) => (docentePor[m.materia.id] ?? null) !== (m.docente?.personalId ?? null) && m.desde <= hoyIso,
  );

  const cambiaDias = claveDias(dias) !== claveDias(g.dias);
  const cambiaHorario = cambiaDias || horaInicio !== g.horaInicio || horaFin !== g.horaFin;
  const cambiaInicio = fechaInicio !== g.fechaInicio;
  // Para el aviso de choques: el fin se corre lo mismo que el inicio (el backend lo recalcula).
  const fechaFin = cambiaInicio && FECHA.test(fechaInicio) ? sumarDiasIso(g.fechaFin, diasEntre(g.fechaInicio, fechaInicio)) : g.fechaFin;
  const alternarDia = (d: number) => setDias((xs) => (xs.includes(d) ? xs.filter((x) => x !== d) : [...xs, d].sort((a, b) => a - b)));

  // C10: se pregunta por lo que cambió (el aula nueva, los docentes nuevos); lo que el grupo
  // ya tenía no se avisa como choque otra vez.
  const docentesNuevos = [
    ...new Set(
      g.materiasGrupo
        .filter((m) => (docentePor[m.materia.id] ?? null) !== (m.docente?.personalId ?? null))
        .map((m) => docentePor[m.materia.id])
        .filter((x): x is number => x != null),
    ),
  ];
  const aulaNueva = typeof aulaId === "number" && aulaId !== aulaInicial ? aulaId : null;
  // Con otro horario o con otra fecha, el aula y los docentes de siempre también pueden chocar.
  const mueveTodo = (cambiaHorario || cambiaInicio) && dias.length > 0 && horasEntre(horaInicio, horaFin) > 0 && FECHA.test(fechaInicio);
  const aulaAConsultar = aulaNueva ?? (mueveTodo && typeof aulaId === "number" ? aulaId : null);
  const docentesAConsultar = mueveTodo
    ? [...new Set(Object.values(docentePor).filter((x): x is number => x != null))]
    : docentesNuevos;
  const consulta: ConsultaChoques | null =
    aulaAConsultar != null || docentesAConsultar.length
      ? {
          almacenId: g.sede.id,
          dias,
          horaInicio,
          horaFin,
          fechaInicio,
          fechaFin,
          excluirGrupoId: g.id,
          ...(aulaAConsultar != null ? { aulaId: aulaAConsultar } : {}),
          ...(docentesAConsultar.length ? { docentes: docentesAConsultar } : {}),
        }
      : null;
  const avisoChoques = useChoques(consulta);

  async function guardar() {
    if (!nombre.trim()) return setError("Escribí el nombre del grupo.");
    if (!dias.length) return setError("Elegí al menos un día.");
    if (horasEntre(horaInicio, horaFin) <= 0) return setError("La hora de fin tiene que ser después de la de inicio.");
    if (!FECHA.test(fechaInicio)) return setError("Elegí la fecha de inicio.");
    setGuardando(true);
    setError("");
    try {
      let nuevo = await apiAcademia.editarGrupo(g.id, {
        // Sólo si se tocó: así editar el cupo no pisa un aula que no se ve en la lista.
        ...(aulaId !== aulaInicial ? { aulaId: typeof aulaId === "number" ? aulaId : null } : {}),
        cupo: Number(cupo) > 0 ? Number(cupo) : null,
        inscripcionAbierta: abierta,
        publicarEnPagina: publicar,
        // También sólo lo que cambió. Sin `nombre`, si era el de fábrica («Lu Mi Vi 19:00–21:00»)
        // el backend lo rehace con el horario nuevo.
        ...(nombre.trim() !== g.nombre ? { nombre: nombre.trim() } : {}),
        ...(cambiaDias ? { dias } : {}),
        ...(horaInicio !== g.horaInicio ? { horaInicio } : {}),
        ...(horaFin !== g.horaFin ? { horaFin } : {}),
        ...(cambiaInicio ? { fechaInicio } : {}),
        ...(cambiaInicio && confirmarPasado ? { confirmarInicioPasado: true } : {}),
      });
      for (const m of g.materiasGrupo) {
        const antes = m.docente?.personalId ?? null;
        const ahora = docentePor[m.materia.id] ?? null;
        if (antes !== ahora) nuevo = await apiAcademia.editarMateriaDelGrupo(g.id, m.materia.id, { personalId: ahora });
      }
      onGuardado(nuevo);
    } catch (e) {
      if (tieneCodigo(e, "FECHA_PASADA") && e instanceof ApiError) setPasado({ puedeConfirmar: e.detalle.puedeConfirmar === true });
      setError(mensajeDelBackend(e, "No se pudo guardar"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo="Editar grupo"
      subtitulo={`${nombreDe(g.carrera)} · ${horarioGrupo(g)}`}
      onClose={onCerrar}
      cerrarAlClicAfuera={false}
      acciones={
        <>
          <AvisoChoques estado={avisoChoques} aula={nombreAula} />
          <Boton variante="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Boton>
          <Boton onClick={() => void guardar()} disabled={guardando}>
            {guardando ? "Guardando…" : avisoChoques.choques ? "Guardar igual" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <Campo label="Nombre del grupo">
          <Input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} />
        </Campo>
        <div>
          <span id="editar-dias" className="mb-1.5 block text-[13px] font-semibold text-texto-2">
            Días de clase
          </span>
          <div role="group" aria-labelledby="editar-dias" className="flex flex-wrap gap-1.5">
            {SEMANA.map((d) => {
              const on = dias.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={NOMBRE_DIA[d]}
                  onClick={() => alternarDia(d)}
                  className={`h-11 w-11 rounded-xl border text-sm font-semibold transition-colors sm:h-10 sm:w-10 ${
                    on ? "border-primary bg-primary-boton text-white" : "border-borde bg-white text-texto-3 hover:border-primary-200 hover:bg-muted"
                  }`}
                >
                  {LETRA_DIA[d]}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Campo label="Desde">
            <Input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} />
          </Campo>
          <Campo label="Hasta">
            <Input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} />
          </Campo>
          <div className="col-span-2 sm:col-span-1">
            <Campo label="Empieza el">
              <Input
                type="date"
                value={fechaInicio}
                onChange={(e) => {
                  setFechaInicio(e.target.value);
                  setPasado(null);
                  setConfirmarPasado(false);
                }}
              />
            </Campo>
          </div>
        </div>
        {(cambiaInicio || cambiaHorario) && (
          <p role="note" className="rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] text-warning-text">
            {cambiaInicio
              ? `Se mueven los ${p.materias} y sus clases${
                  g.inscritos > 0
                    ? `, y el vencimiento de las cuotas de ${g.inscritos === 1 ? "1 inscrito" : `${g.inscritos} inscritos`} que vencen al empezar cada ${p.materia}`
                    : ""
                }. Lo cobrado no cambia.`
              : "Las clases que faltan se rehacen con el horario nuevo."}{" "}
            Si el grupo ya tiene clases con lista, notas o una planilla cerrada, no se puede mover.
          </p>
        )}
        {pasado?.puedeConfirmar && cambiaInicio && (
          <label className="flex items-start gap-2 text-sm text-texto">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[var(--color-primary-boton)]"
              checked={confirmarPasado}
              onChange={(e) => setConfirmarPasado(e.target.checked)}
            />
            El grupo ya venía en clases desde esa fecha: confirmo el inicio en el pasado.
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <SelectorAula
            sedeId={g.sede.id}
            valor={aulaId}
            onChange={setAulaId}
            onNombre={setNombreAula}
            actual={{ id: g.aulaId ?? null, nombre: g.aula }}
          />
          <Campo label="Cupo" hint="Vacío = sin tope.">
            <Input type="number" inputMode="numeric" value={cupo} onChange={(e) => setCupo(e.target.value)} />
          </Campo>
        </div>
        <label className="flex items-center gap-2 text-sm text-texto">
          <input type="checkbox" className="h-4 w-4 accent-[var(--color-primary-boton)]" checked={abierta} onChange={(e) => setAbierta(e.target.checked)} />
          Inscripción abierta
        </label>
        <label className="flex items-center gap-2 text-sm text-texto">
          <input type="checkbox" className="h-4 w-4 accent-[var(--color-primary-boton)]" checked={publicar} onChange={(e) => setPublicar(e.target.checked)} />
          Mostrar en la página
        </label>
        {publicar && g.webHasta && (
          <p className="text-xs font-semibold text-texto-3">
            {hoyIso > g.webHasta
              ? `La página ya no lo muestra: recibió inscripciones hasta el ${fechaCorta(g.webHasta)} (límite de clases de Ajustes). Acá se sigue inscribiendo.`
              : `La página recibe inscripciones hasta el ${fechaCorta(g.webHasta)} (límite de clases de Ajustes).`}
          </p>
        )}
        {g.materiasGrupo.length > 0 && (
          <div className="space-y-2">
            <p className="text-[13px] font-semibold text-texto-2">
              {p.Docente} por {p.materia}
            </p>
            {materiasOrden.map((m) => (
              <div key={m.id} className="grid items-center gap-2 sm:grid-cols-[1fr_14rem]">
                <span className="text-sm text-texto">
                  M{m.materia.orden} · {m.materia.nombre}
                </span>
                <Select
                  aria-label={`${p.Docente} de M${m.materia.orden}`}
                  value={docentePor[m.materia.id] ?? ""}
                  onChange={(e) => elegirDocente(m.materia.id, e.target.value)}
                >
                  <option value="">Sin asignar</option>
                  {libres.map((d) => (
                    <option key={d.personalId} value={d.personalId}>
                      {d.nombre}
                    </option>
                  ))}
                  {puedeAltaDocente && <option value={NUEVO_DOCENTE}>+ Nuevo {p.docente}…</option>}
                </Select>
                {/* C9: el docente elegido en un módulo, en todos los demás. */}
                {docentePor[m.materia.id] != null &&
                  g.materiasGrupo.length > 1 &&
                  g.materiasGrupo.some((x) => (docentePor[x.materia.id] ?? null) !== docentePor[m.materia.id]) && (
                    <div className="flex justify-end sm:col-span-2">
                      <BotonFila variante="ghost" onClick={() => mismoEnTodos(docentePor[m.materia.id]!)}>
                        El mismo {p.docente} en todos
                      </BotonFila>
                    </div>
                  )}
                {altaDocentePara === m.materia.id && (
                  <div className="sm:col-span-2">
                    <NuevoDocenteRapido
                      modulo={`M${m.materia.orden} ${m.materia.nombre}`}
                      sede={{ id: g.sede.id, nombre: nombreDe(g.sede) }}
                      onCerrar={() => setAltaDocentePara(null)}
                      onCreado={(nuevo, avisoAlta) => {
                        setAltasDocente((xs) => [...xs, nuevo]);
                        setDocentePor((por) => ({ ...por, [m.materia.id]: nuevo.personalId }));
                        setAvisoDocente(avisoAlta ?? "");
                        setAltaDocentePara(null);
                      }}
                    />
                  </div>
                )}
              </div>
            ))}
            {avisoDocente && (
              <p role="status" className="rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] text-warning-text">
                {avisoDocente}
              </p>
            )}
            {cambiosEmpezados.map((m) => {
              const nuevo = nombreDe_(docentePor[m.materia.id]);
              const terminado = m.hasta < hoyIso;
              return (
                <p key={`d6-${m.id}`} role="note" className="rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] text-warning-text">
                  <strong>
                    M{m.materia.orden} ya {terminado ? "terminó" : "empezó"}.
                  </strong>{" "}
                  {nuevo
                    ? `${nuevo} ${terminado ? "" : "da las clases que faltan y "}se lleva el pago de todo el ${p.materia}, también de las clases que ya se dieron.`
                    : `Sin ${p.docente}, el pago de todo el ${p.materia} queda sin nadie.`}{" "}
                  Si sólo faltó un día, usá «No vino» en la lista de clases del grupo.
                </p>
              );
            })}
          </div>
        )}
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}

const NOMBRE_DIA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const LETRA_DIA = ["D", "L", "M", "X", "J", "V", "S"];
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Los días como clave comparable: el orden en que se tocaron no es un cambio. */
function claveDias(dias: number[]): string {
  return [...new Set(dias)].sort((a, b) => a - b).join(",");
}

/** Días entre dos fechas ISO (b − a), sin que la hora local corra un día. */
function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

function sumarDiasIso(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
