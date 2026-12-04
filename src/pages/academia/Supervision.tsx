import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { AvisoOk, Cargando, ErrorMsg, Vacio, useAviso } from "../../components/ui";
import { apiAcademia } from "../../lib/academia/apiAcademia";
import { mesEnCurso } from "../../lib/academia/calendario";
import { avisoFotosPendientes, avisoInscripcionHecha } from "../../lib/academia/fotos";
import { horarioGrupo } from "../../lib/academia/formato";
import type { FilaSupervision, GrupoEnCalendario } from "../../lib/academia/tipos";
import { useFiltroSede } from "../../lib/academia/useFiltroSede";
import { usePalabras } from "../../lib/academia/usePalabras";
import { rutaCobroInscripcion } from "../../lib/academia/vista";
import { capitalizar, fechaLarga } from "../../lib/agenda/horaAgenda";
import { fmtMoney } from "../../lib/format";
import { cobraCuotas, tienePermiso } from "../../lib/permisos";
import { veMontosAcademia } from "../../lib/permisosAcademia";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";
import Inscribir from "./Inscribir";
import PanelGrupoCalendario from "./PanelGrupoCalendario";
import { Chip, EncabezadoPagina, PaginaAcademia, Tarjeta } from "./piezas";

/**
 * Supervisión (3-dic): en un minuto, cómo va HOY el instituto y el módulo en
 * curso de cada grupo, y qué pide atención. Sólo lectura: tocar un grupo abre
 * la misma ventana del calendario, desde donde se hace lo que haga falta.
 */
export default function Supervision() {
  const p = usePalabras();
  const navigate = useNavigate();
  const { usuario, negocio, rubro } = useAuth();
  const sede = useFiltroSede();
  const datos = useApi(() => apiAcademia.supervision(sede.sucursalId), [sede.sucursalId]);
  const ajustes = useApi(() => apiAcademia.ajustes(), []);
  const carreras = useApi(() => apiAcademia.carreras(), []);
  const [elegido, setElegido] = useState<FilaSupervision | null>(null);
  const [inscribir, setInscribir] = useState<{ id: number; nombre: string } | null>(null);
  const [aviso, setAviso] = useAviso(8000);
  const d = datos.datos;
  const inscribe = tienePermiso(usuario, "academia.inscribir");
  // La ventana del grupo es la del calendario, con su plata: sin ver la academia
  // y los montos no se abre (diría «Al día» a todos).
  const abre = tienePermiso(usuario, "academia.ver") && veMontosAcademia(usuario);
  const cobra = cobraCuotas({ features: negocio?.features, rubro, permisos: usuario?.permisos, permisosPropios: usuario?.permisosPropios });
  const abrir = (grupoId: number | null) => setElegido(d?.grupos.find((g) => g.grupoId === grupoId) ?? null);

  return (
    <PaginaAcademia>
      <EncabezadoPagina titulo="Supervisión" bajada={d ? capitalizar(fechaLarga(d.fecha)) : "Hoy"} />
      {sede.selector}
      <AvisoOk>{aviso}</AvisoOk>
      {datos.error && !d ? (
        <ErrorMsg onReintentar={datos.recargar}>{datos.error}</ErrorMsg>
      ) : !d ? (
        <Cargando />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            <Kpi etiqueta="Clases hoy" valor={String(d.resumen.clasesHoy)} pie={d.resumen.sinLista ? `${d.resumen.sinLista} sin lista` : "listas al día"} urgente={d.resumen.sinLista > 0} />
            <Kpi etiqueta="Asistencia" valor={d.resumen.asistenciaPct != null ? `${d.resumen.asistenciaPct} %` : "—"} pie="módulos en curso" />
            {d.resumen.deben != null && (
              <Kpi etiqueta="Deben" valor={String(d.resumen.deben)} pie={d.resumen.deben ? fmtMoney(d.resumen.montoDebe) : "nadie debe"} urgente={d.resumen.deben > 0} />
            )}
            <Kpi etiqueta="Sin uniforme" valor={String(d.resumen.sinUniforme)} pie={`de ${d.resumen.estudiantes} cursando`} />
            <Kpi etiqueta="Congelados" valor={String(d.resumen.congelados)} pie={d.resumen.congelados ? "esperan volver" : "ninguno"} className="col-span-2 sm:col-span-1" />
          </div>

          {d.atencion.length > 0 && (
            <Tarjeta etiqueta="Pide atención" id="t-atencion" titulo="Pide atención" contador={d.atencion.length} sinRelleno>
              <ul className="divide-y divide-borde-soft">
                {d.atencion.map((a, i) => (
                  <li key={`${a.tipo}-${a.grupoId}-${i}`}>
                    <button
                      type="button"
                      disabled={!abre || !d.grupos.some((g) => g.grupoId === a.grupoId)}
                      onClick={() => abrir(a.grupoId)}
                      className="flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-texto hover:bg-muted disabled:hover:bg-transparent sm:px-5"
                    >
                      <Icon name={a.tipo === "SIN_LISTA" ? "clock" : a.tipo === "FALTAS" ? "users" : "bell"} size={16} className="shrink-0 text-warning-text" />
                      <span className="min-w-0 flex-1">{a.texto}</span>
                      <Icon name="chevronRight" size={15} className="shrink-0 text-texto-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </Tarjeta>
          )}

          <Tarjeta etiqueta="Grupos" id="t-grupos" titulo="Grupos en curso" contador={d.grupos.length} sinRelleno>
            {d.grupos.length === 0 ? (
              <div className="p-5">
                <Vacio icono="calendar" titulo="No hay grupos en curso" />
              </div>
            ) : (
              <>
                <div aria-hidden="true" className={`hidden border-b border-borde-soft bg-muted px-5 py-2 text-[11px] font-semibold uppercase tracking-wide text-texto-4 lg:grid ${COLUMNAS}`}>
                  <span>Grupo</span>
                  <span>{p.Docente}</span>
                  <span>Hoy</span>
                  <span className="text-right">Asist.</span>
                  <span className="text-right">Pagaron</span>
                  <span className="text-right">Uniforme</span>
                </div>
                <ul className="divide-y divide-borde-soft">
                  {d.grupos.map((g) => (
                    <li key={g.grupoId}>
                      <button
                        type="button"
                        disabled={!abre}
                        onClick={() => setElegido(g)}
                        aria-label={`Ver ${g.carrera.nombre} ${horarioGrupo(g)}`}
                        className={`flex w-full flex-col gap-1.5 px-4 py-3 text-left hover:bg-muted disabled:hover:bg-transparent sm:px-5 lg:grid ${COLUMNAS}`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-texto">
                            {g.carrera.nombre} · {horarioGrupo(g)}
                          </span>
                          <span className="block truncate text-[12px] text-texto-3">
                            M{g.modulo.orden} {g.modulo.nombre}
                            {sede.sucursalId == null && g.sede ? ` · ${g.sede.nombre}` : ""}
                          </span>
                        </span>
                        <span className="truncate text-[13px] text-texto-2">{g.hoy.da ?? g.docente?.nombre ?? "sin docente"}</span>
                        <span>
                          <Hoy fila={g} />
                        </span>
                        <span className="text-[13px] tabular-nums text-texto-2 lg:text-right">
                          <span className="lg:hidden">Asistencia </span>
                          {g.asistenciaPct != null ? `${g.asistenciaPct} %` : "—"}
                        </span>
                        <span className={`text-[13px] tabular-nums lg:text-right ${g.deben ? "font-semibold text-danger-text" : "text-texto-2"}`}>
                          <span className="lg:hidden">Pagaron el módulo </span>
                          {g.pagaron != null ? `${g.pagaron}/${g.inscritos}` : "—"}
                        </span>
                        <span className="text-[13px] tabular-nums text-texto-2 lg:text-right">
                          <span className="lg:hidden">Con uniforme </span>
                          {g.conUniforme}/{g.inscritos}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Tarjeta>
        </>
      )}

      {elegido && (
        <PanelGrupoCalendario
          key={elegido.grupoId}
          grupo={tarjetaDe(elegido)}
          inicio={elegido.horaInicio}
          fin={elegido.horaFin}
          mes={elegido.mesLiquidacion}
          mesActual={mesEnCurso(ajustes.datos?.diaInicioModulo)}
          carreras={carreras.datos ?? []}
          inscribe={inscribe}
          cobra={cobra}
          onCerrar={() => setElegido(null)}
          onInscribir={() => {
            setInscribir({ id: elegido.grupoId, nombre: elegido.nombre });
            setElegido(null);
          }}
          onCambio={(texto) => {
            setAviso(texto);
            datos.recargar();
          }}
        />
      )}
      {inscribir && (
        <Inscribir
          grupoInicial={inscribir}
          onCerrar={() => setInscribir(null)}
          onInscrito={(r) => {
            setInscribir(null);
            datos.recargar();
            const sinFotos = avisoFotosPendientes(r.inscripcion);
            if (r.cobrar) navigate(rutaCobroInscripcion(r.inscripcion.id, r.inscripcion.grupo?.sede, r.montoHoy), sinFotos ? { state: { aviso: sinFotos } } : undefined);
            else setAviso(avisoInscripcionHecha(r.nombre, sinFotos));
          }}
        />
      )}
    </PaginaAcademia>
  );
}

const COLUMNAS = "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_9rem_4.5rem_5.5rem_5.5rem] lg:items-center lg:gap-3";

/** La fila como la tarjeta del calendario, que es lo que abre la ventana del grupo. */
function tarjetaDe(g: FilaSupervision): GrupoEnCalendario {
  return {
    grupoId: g.grupoId,
    nombre: g.nombre,
    carrera: g.carrera,
    sede: g.sede,
    modulo: g.modulo,
    ultimo: g.ultimo,
    dias: g.dias,
    aula: g.aula,
    docente: g.docente,
    inscritos: g.inscritos,
    cupo: g.cupo,
    inscripcionAbierta: g.inscripcionAbierta,
    pagaronModulo: g.pagaron,
  };
}

/** Cómo va la clase de hoy. */
function Hoy({ fila }: { fila: FilaSupervision }) {
  const h = fila.hoy;
  if (h.estado === "SIN_CLASE") return <span className="text-[13px] text-texto-4">sin clase hoy</span>;
  if (h.estado === "PASADA") return <Chip tono="verde">{`${h.hora} · ${h.presentes}/${h.total}`}</Chip>;
  if (h.estado === "SIN_LISTA") return <Chip tono="rojo">{`${h.hora} · sin lista`}</Chip>;
  if (h.estado === "SUSPENDIDA") return <Chip tono="gris">{`${h.hora} · suspendida`}</Chip>;
  return <Chip tono="gris">{`${h.hora} · por empezar`}</Chip>;
}

function Kpi({ etiqueta, valor, pie, urgente, className = "" }: { etiqueta: string; valor: string; pie: string; urgente?: boolean; className?: string }) {
  return (
    <div className={`card min-w-0 px-3.5 py-2.5 sm:py-3.5 ${className}`}>
      <span className="block truncate text-[11px] font-semibold uppercase tracking-wide text-texto-4">{etiqueta}</span>
      <span className={`mt-0.5 block text-xl font-bold tabular-nums sm:text-2xl ${urgente ? "text-danger-text" : "text-texto"}`}>{valor}</span>
      <span className="block truncate text-[12px] text-texto-3">{pie}</span>
    </div>
  );
}
