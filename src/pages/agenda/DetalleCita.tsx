import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { AvisoOk, Boton, Confirmar, ErrorMsg, useAviso } from "../../components/ui";
import { apiAgenda, mensajeDe } from "../../lib/agenda/apiAgenda";
import {
  accionesPara,
  accionesRapidas,
  etiquetaAccion,
  ETIQUETA_ESTADO,
  MOTIVOS_CANCELAR,
  MOTIVOS_SIN_CARGO,
  pideMotivo,
  seLeAvisa,
  sePuedeCobrar,
  sePuedeMover,
} from "../../lib/agenda/estadosCita";
import { capitalizar, fechaLarga, fechaNegocio, horaNegocio } from "../../lib/agenda/horaAgenda";
import {
  compartirTexto,
  copiarTexto,
  enlaceWhatsApp,
  puedeCompartirTexto,
  sucursalDeLaCita,
  textoRecordatorio,
} from "../../lib/agenda/recordatorio";
import type { AccionCita, Cita, EventoCita } from "../../lib/agenda/tiposAgenda";
import { fmtMoney, fmtPlata, iniciales } from "../../lib/format";
import {
  anticipoPagado,
  armarDecision,
  lineaAnticipo,
  type DecisionAnticipo as DecisionDeAnticipo,
  type OpcionAnticipo,
} from "../../lib/agenda/anticipoCita";
import DecisionAnticipo, { ResolverAnticipo } from "./DecisionAnticipo";
import { tienePermiso } from "../../lib/permisos";
import { Telefono } from "../../lib/telefono";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";
import { useCupo } from "../../store/useCupo";
import { ExtrasCita } from "../belleza/ExtrasAgenda";
import MoverCita from "./MoverCita";
import PedirMotivo from "./PedirMotivo";
import { useCobrarCita } from "./useCobrarCita";
import { BadgeEstado, IconoCompartir, IconoCopiar, IconoWhatsApp, Rotulo } from "./piezas";
// Fase 3 (spa): cabina, pose, paquetes y consentimientos.
import SpaCita from "./SpaCita";
import { SaludDeLaCita } from "./FichaSpa";
import { textoPose } from "../../lib/agenda/spa";
import { apiSpa, faltantesDelConflicto } from "../../lib/agenda/apiSpa";

const ORIGEN: Record<Cita["origen"], string> = {
  INTERNA: "Agendada en el local",
  ONLINE: "Reservada online",
  WALKIN: "Llegó sin turno",
};

/**
 * A4 · Detalle de la cita (Cita.dc del lienzo). Panel lateral en escritorio y
 * pantalla completa en el celular.
 *
 * Arranca con la cita que ya está en la lista (se ve al instante) y la
 * completa con `GET /agenda/citas/:id`, que es la que trae el historial.
 */
export default function DetalleCita({
  cita: inicial,
  modo = "recepcion",
  sucursal,
  simple = false,
  onClose,
  onCambio,
}: {
  cita: Cita;
  modo?: "recepcion" | "profesional";
  sucursal?: string | null;
  /**
   * Modo simple de la agenda (IDEAS/7-AGENDA-SIMPLE): abajo sólo "Cobrar" y
   * "No vino"; reprogramar y cancelar quedan como enlaces chicos. Sin los
   * pasos Confirmar/Llegó/Atender/Finalizar.
   */
  simple?: boolean;
  onClose: () => void;
  /** Después de una acción: la lista de atrás se pone al día con esto. */
  onCambio: (cita: Cita) => void;
}) {
  const { negocio, usuario, puede } = useAuth();
  const { aplica: conCupo, refrescarCupo } = useCupo();
  const cobrar = useCobrarCita();
  const profesional = modo === "profesional";
  // "Sin cargo" es decidir no cobrar (QA SEG-02): agenda.gestionar o
  // ventas.vender.
  const puedeSinCargo = tienePermiso(usuario, "agenda.gestionar") || tienePermiso(usuario, "ventas.vender");
  const completa = useApi(() => apiAgenda.cita(inicial.id), [inicial.id]);
  const cita = completa.datos ?? inicial;
  const eventos = completa.datos?.eventos ?? inicial.eventos;

  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useAviso(4000);
  const [pidiendo, setPidiendo] = useState<AccionCita | null>(null);
  const [moviendo, setMoviendo] = useState(false);
  /** Qué hace el negocio con el anticipo al cancelar (sólo si ya estaba pagado). */
  const [opcionAnticipo, setOpcionAnticipo] = useState<OpcionAnticipo | null>(null);
  const [parteAnticipo, setParteAnticipo] = useState("");
  /** Fase 3: los servicios sin consentimiento firmado, al querer atender. */
  const [sinFirma, setSinFirma] = useState<string[] | null>(null);

  // Escape cierra el panel, como cualquier cosa que se abre encima. Mientras
  // hay un diálogo arriba, lo cierra el diálogo.
  useEffect(() => {
    if (pidiendo || moviendo) return;
    const alTecla = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", alTecla);
    return () => document.removeEventListener("keydown", alTecla);
  }, [onClose, pidiendo, moviendo]);

  function aplicar(nueva: Cita) {
    onCambio(nueva);
    // La respuesta de una acción no trae el historial: se muestra la cita
    // nueva con el historial de antes y se vuelve a pedir la completa.
    completa.setDatos({ ...nueva, eventos: nueva.eventos ?? completa.datos?.eventos });
    completa.recargar();
  }

  async function ejecutar(accion: AccionCita, motivo?: string, anticipo?: DecisionDeAnticipo) {
    // Cancelar y "sin cargo" no salen sin motivo (QA B-13): vuelven a pedirlo.
    if (pideMotivo(accion) && !motivo?.trim()) {
      setPidiendo(accion);
      return;
    }
    setError("");
    setOcupado(true);
    try {
      aplicar(await apiAgenda.cambiarEstado(cita.id, accion, motivo, anticipo));
      // Plan Emprendedor (D19): cancelar devuelve la cita del día y la
      // respuesta no trae el contador. Sin pedirlo, la nueva cita seguía
      // bloqueada con 25/25 hasta el chequeo de los 15 min.
      if (accion === "CANCELAR" && conCupo) refrescarCupo();
      setPidiendo(null);
    } catch (e) {
      const faltan = faltantesDelConflicto(e);
      if (faltan) setSinFirma(faltan.map((f) => f.servicio));
      else setError(mensajeDe(e));
      setPidiendo(null);
    } finally {
      setOcupado(false);
    }
  }

  function pedir(accion: AccionCita) {
    if (accion === "CANCELAR") {
      // Cada cancelación arranca sin opción elegida: ver DecisionAnticipo.
      setOpcionAnticipo(null);
      setParteAnticipo("");
    }
    if (pideMotivo(accion) || accion === "NO_ASISTIO") setPidiendo(accion);
    else ejecutar(accion);
  }

  // La hora también decide (QA M-08): "No vino" recién desde el inicio, y
  // "Llegó"/"Atender" sólo el día de la cita.
  const ahora = Date.now();
  const conPasos = !simple || profesional;
  const acciones = accionesPara(cita.estado, {
    profesional,
    ahora,
    inicio: cita.inicio,
    sinCargo: puedeSinCargo,
  }).filter((a) => conPasos || !PASOS_DE_RECEPCION.includes(a));
  const rapidas = accionesRapidas(cita, { profesional, ahora, simple: !conPasos }).filter(
    (r) => r.accion === "COBRAR" || acciones.includes(r.accion),
  );
  const principal = rapidas.find((r) => r.principal);
  const secundarias = acciones.filter(
    (a) => a !== principal?.accion && a !== "CANCELAR" && (conPasos || a !== "NO_ASISTIO"),
  );
  const puedeMover = !profesional && sePuedeMover(cita.estado);
  const puedeCancelar = acciones.includes("CANCELAR");
  // "Cobrar" de costado (modo completo, antes de POR_COBRAR): para el que se
  // atiende y paga sin que nadie marque los pasos. Sin caja no se muestra.
  const cobrarDeCostado =
    conPasos && !profesional && !!cobrar && principal?.accion !== "COBRAR" && sePuedeCobrar(cita, ahora);
  // Modo simple: "No vino" va grande, debajo de Cobrar (salvo que ya sea el principal).
  const noVinoGrande = !conPasos && principal?.accion !== "NO_ASISTIO" && acciones.includes("NO_ASISTIO");

  const conAnticipoPagado = anticipoPagado(cita.anticipo);
  const lineaDelAnticipo = lineaAnticipo(cita.anticipo);
  const fecha = cita.inicio ? fechaNegocio(cita.inicio) : null;
  // El local de la cita, no el que se mira: abierta desde la campana puede ser de otro.
  const donde = sucursalDeLaCita(cita, sucursal);
  const recordatorio = textoRecordatorio(cita, { negocio: negocio?.nombre, sucursal: donde });
  const whatsapp = enlaceWhatsApp(cita.cliente.telefono, recordatorio);
  const conPrecios = !profesional || cita.lineas.some((l) => l.precio > 0);

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Cita de ${cita.cliente.nombre}`}
        className="flex h-full w-full flex-col bg-white shadow-2xl sm:max-w-[420px] sm:border-l sm:border-borde"
      >
        <header className="flex items-start gap-3 border-b border-borde-soft px-5 py-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <BadgeEstado estado={cita.estado} />
            <h1 className="line-clamp-2 break-words text-xl font-bold text-texto">{cita.cliente.nombre}</h1>
            <p className="text-[13px] text-texto-3">
              {fecha
                ? `${capitalizar(fechaLarga(fecha))} · ${horaNegocio(cita.inicio)} – ${horaNegocio(cita.fin)}`
                : "En la cola, sin hora todavía"}
              {/* En el celular va en su renglón: si no, el de arriba terminaba en un «·» suelto. */}
              {donde && (
                <>
                  <span className="hidden sm:inline"> · </span>
                  <span className="block sm:inline">{donde}</span>
                </>
              )}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-texto-3 hover:bg-muted"
          >
            <Icon name="close" size={20} />
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <section className="space-y-2.5">
            <Rotulo>Cliente</Rotulo>
            <div className="flex items-center gap-3 rounded-xl bg-muted p-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-50 font-bold text-primary-700">
                {iniciales(cita.cliente.nombre)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 break-words text-sm font-bold text-texto">{cita.cliente.nombre}</p>
                {cita.cliente.telefono ? (
                  <a
                    href={`tel:${cita.cliente.telefono.replace(/[^\d+]/g, "")}`}
                    className="inline-block py-1 text-[13px] text-texto-2 underline decoration-borde underline-offset-4"
                  >
                    {Telefono.paraMostrar(cita.cliente.telefono)}
                  </a>
                ) : (
                  <p className="text-[13px] text-texto-2">Teléfono oculto</p>
                )}
              </div>
              {/* «Nuevo» a secas no se entendía (26-dic): es quien todavía no
                  tiene ninguna visita completada, aunque ya haya reservado. */}
              {cita.cliente.nuevo ? (
                <span
                  title="Todavía no tiene ninguna visita completada"
                  className="shrink-0 rounded-lg bg-primary-100 px-2 py-0.5 text-[11px] font-bold uppercase text-primary-700"
                >
                  Primera vez
                </span>
              ) : (
                <span className="rounded-lg bg-primary-50 px-2 py-0.5 text-[11px] font-bold uppercase text-primary-700">Recurrente</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2 text-[12px]">
              <span
                className={`rounded-lg px-2 py-1 ${
                  cita.cliente.noShows > 0 ? "bg-danger-bg font-semibold text-danger-text" : "bg-slate-100 text-texto-2"
                }`}
              >
                {cita.cliente.noShows} {cita.cliente.noShows === 1 ? "inasistencia" : "inasistencias"}
              </span>
              {cita.cliente.alergias && (
                <span className="rounded-lg bg-danger-bg px-2 py-1 font-semibold text-danger-text">
                  Alergia: {cita.cliente.alergias}
                </span>
              )}
              {cita.noShowSugerido && (
                <span className="rounded-lg bg-warning-bg px-2 py-1 font-semibold text-warning-text">
                  Pasaron 15 min y no llegó
                </span>
              )}
              {cita.cobroRevisar && (
                <span className="rounded-lg bg-warning-bg px-2 py-1 font-semibold text-warning-text">
                  Cobro para revisar en el cierre de caja
                </span>
              )}
            </div>
          </section>

          <section className="space-y-2.5">
            <Rotulo>Servicios</Rotulo>
            <ul className="divide-y divide-borde-soft rounded-xl border border-borde">
              {cita.lineas.map((l) => (
                <li key={l.id} className="flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-texto">{l.servicio}</p>
                    <p className="text-[12px] text-texto-3">
                      {horaNegocio(l.inicio)} – {horaNegocio(l.fin)} · con {l.recurso}
                      {l.espacio ? ` · ${l.espacio}` : ""}
                      {l.sobreTurno && <span className="ml-1 font-semibold text-warning-text">· sobre-turno</span>}
                    </p>
                    {textoPose(l) && <p className="text-[12px] text-texto-3">{textoPose(l)}</p>}
                  </div>
                  {conPrecios && <span className="text-sm font-semibold text-texto">{fmtMoney(l.precio)}</span>}
                </li>
              ))}
              {cita.lineas.length === 0 && <li className="p-3 text-[13px] text-texto-3">Sin servicios asignados todavía.</li>}
            </ul>
            {conPrecios && cita.lineas.length > 1 && (
              <p className="text-right text-sm text-texto-2">
                Total <span className="font-bold text-texto">{fmtMoney(cita.total)}</span>
              </p>
            )}
          </section>

          {lineaDelAnticipo && (
            <section className="space-y-2" aria-label="Anticipo">
              <Rotulo>Anticipo</Rotulo>
              {/* Ámbar es crédito y verde no va en plata devuelta: sólo lo que
                  espera una decisión se resalta (con el aviso de la agenda). */}
              <p
                className={
                  lineaDelAnticipo.pendiente
                    ? "rounded-xl bg-warning-bg px-3 py-2 text-[13px] font-semibold text-warning-text"
                    : "rounded-xl bg-muted px-3 py-2 text-[13px] text-texto-2"
                }
              >
                {lineaDelAnticipo.texto}
              </p>
              {cita.anticipo?.estado === "A_RESOLVER" && (
                <ResolverAnticipo citaId={cita.id} monto={cita.anticipo.monto} onResuelto={aplicar} />
              )}
            </section>
          )}

          <SpaCita cita={cita} />

          {/* QA DIA-06: la terapeuta completa la ficha de salud de su clienta
              acá; Clientes es de recepción y a ella la manda a Mi agenda. */}
          {profesional && cita.cliente.id != null && <SaludDeLaCita clienteId={cita.cliente.id} />}

          {cita.nota && (
            <section className="space-y-2">
              <Rotulo>Nota</Rotulo>
              <p className="rounded-xl bg-muted p-3 text-sm text-texto-2">{cita.nota}</p>
            </section>
          )}

          {/* Belleza fase 4: insumos usados y ficha técnica (sólo con su feature). */}
          <ExtrasCita
            citaId={cita.id}
            ctx={{ features: negocio?.features, rubro: negocio?.tipoNegocio, usuario }}
          />

          {seLeAvisa(cita.estado) && (
          <section className="space-y-2">
            <Rotulo>Avisar al cliente</Rotulo>
            <div className="flex flex-wrap gap-2">
              <BotonAviso
                onClick={async () =>
                  setAviso((await copiarTexto(recordatorio)) ? "Recordatorio copiado" : "No se pudo copiar")
                }
              >
                <IconoCopiar /> Copiar recordatorio
              </BotonAviso>
              {puedeCompartirTexto() && (
                <BotonAviso onClick={() => compartirTexto(recordatorio, `Cita ${cita.codigo}`)}>
                  <IconoCompartir /> Compartir
                </BotonAviso>
              )}
              {whatsapp && (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-borde bg-white px-3 text-sm text-texto-2 hover:bg-muted"
                >
                  <IconoWhatsApp /> Enviar por WhatsApp
                </a>
              )}
            </div>
            <p className="text-[12px] text-texto-3">
              {whatsapp
                ? "Sin WhatsApp integrado: se abre con el texto escrito y lo mandás vos."
                : "Sin teléfono a la vista: copiá el texto y pasáselo a recepción."}
            </p>
            <AvisoOk>{aviso}</AvisoOk>
          </section>
          )}

          <section className="space-y-2">
            <Rotulo>Historial</Rotulo>
            <p className="text-[12px] text-texto-3">{ORIGEN[cita.origen]}</p>
            {eventos && eventos.length > 0 ? (
              <ol className="space-y-1.5 text-[13px] text-texto-2">
                {[...eventos].reverse().map((ev, i) => (
                  <li key={i}>{lineaHistorial(ev)}</li>
                ))}
              </ol>
            ) : completa.cargando ? (
              <p className="text-[13px] text-texto-3">Cargando…</p>
            ) : null}
          </section>
        </div>

        <footer className="space-y-2.5 border-t border-borde-soft bg-muted px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <ErrorMsg>{error}</ErrorMsg>
          {/* Una solicitud no tenía salida desde acá: había que cerrar, buscar
              el aviso de arriba y encontrarla de nuevo en la bandeja. */}
          {cita.estado === "SOLICITADA" && !profesional && puede?.("solicitudes") && (
            <Link
              to="/solicitudes"
              className="flex w-full items-center justify-center rounded-xl bg-primary-boton px-4 py-3 text-base font-semibold text-white hover:bg-primary-boton-hover"
            >
              Aprobar o rechazar
            </Link>
          )}
          {principal?.accion === "COBRAR" ? (
            cobrar ? (
              // Abre el POS con los servicios y quién hizo cada uno; la venta
              // completa la cita (§10).
              <Boton onClick={() => cobrar(cita.id)} className="w-full py-3 text-base">
                Cobrar {fmtMoney(cita.total)}
              </Boton>
            ) : (
              <Boton disabled className="w-full py-3 text-base" title="La cobra quien tiene la caja abierta">
                Cobrar en caja
              </Boton>
            )
          ) : principal ? (
            <Boton onClick={() => pedir(principal.accion as AccionCita)} disabled={ocupado} className="w-full py-3 text-base">
              {etiquetaAccion(principal.accion as AccionCita, profesional)}
            </Boton>
          ) : null}
          {noVinoGrande && (
            <Boton variante="ghost" onClick={() => pedir("NO_ASISTIO")} disabled={ocupado} className="w-full py-3 text-base">
              No vino
            </Boton>
          )}
          {conPasos ? (
            <>
              {(secundarias.length > 0 || cobrarDeCostado) && (
                <div className="flex flex-wrap gap-2">
                  {secundarias.map((a) => (
                    <Boton key={a} variante="ghost" onClick={() => pedir(a)} disabled={ocupado} className="flex-1">
                      {etiquetaAccion(a, profesional)}
                    </Boton>
                  ))}
                  {cobrarDeCostado && (
                    <Boton variante="ghost" onClick={() => cobrar?.(cita.id)} className="flex-1">
                      Cobrar {fmtMoney(cita.total)}
                    </Boton>
                  )}
                </div>
              )}
              {(puedeMover || puedeCancelar) && (
                <div className="flex gap-2">
                  {puedeMover && (
                    <Boton variante="ghost" onClick={() => setMoviendo(true)} disabled={ocupado} className="flex-1">
                      Mover
                    </Boton>
                  )}
                  {puedeCancelar && (
                    <button
                      type="button"
                      onClick={() => pedir("CANCELAR")}
                      disabled={ocupado}
                      className="flex-1 rounded-xl border border-borde bg-white px-4 py-2.5 text-sm font-semibold text-danger-text hover:bg-muted disabled:opacity-50"
                    >
                      Cancelar cita
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            // Lo que no es del día a día del que trabaja solo, chico y abajo:
            // sigue a mano sin competir con Cobrar.
            (secundarias.length > 0 || puedeMover || puedeCancelar) && (
              <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 pt-1">
                {puedeMover && (
                  <BotonEnlace onClick={() => setMoviendo(true)} disabled={ocupado}>
                    Reprogramar
                  </BotonEnlace>
                )}
                {secundarias.map((a) => (
                  <BotonEnlace key={a} onClick={() => pedir(a)} disabled={ocupado}>
                    {etiquetaAccion(a, profesional)}
                  </BotonEnlace>
                ))}
                {puedeCancelar && (
                  <BotonEnlace onClick={() => pedir("CANCELAR")} disabled={ocupado} peligro>
                    Cancelar cita
                  </BotonEnlace>
                )}
              </div>
            )
          )}
        </footer>
      </aside>

      {pidiendo === "CANCELAR" && (
        <PedirMotivo
          titulo="Cancelar cita"
          texto="Libera el horario. Una cita cancelada no se reabre: si vuelve, se agenda otra."
          motivos={MOTIVOS_CANCELAR}
          etiquetaOk="Cancelar cita"
          peligroso
          // Con el anticipo pagado no se cancela sin decidir qué pasa con la
          // plata: sin esto quedaba «aprobado» para siempre y nadie lo veía.
          validar={() => {
            if (!conAnticipoPagado || !cita.anticipo) return null;
            const r = armarDecision(opcionAnticipo, parteAnticipo, cita.anticipo.monto);
            return "error" in r ? r.error : null;
          }}
          onCancelar={() => setPidiendo(null)}
          onConfirmar={(m) => {
            const r =
              conAnticipoPagado && cita.anticipo ? armarDecision(opcionAnticipo, parteAnticipo, cita.anticipo.monto) : null;
            return ejecutar("CANCELAR", m, r && "decision" in r ? r.decision : undefined);
          }}
        >
          {conAnticipoPagado && cita.anticipo && (
            <DecisionAnticipo
              monto={cita.anticipo.monto}
              opcion={opcionAnticipo}
              parte={parteAnticipo}
              onOpcion={setOpcionAnticipo}
              onParte={setParteAnticipo}
              conAyuda
            />
          )}
        </PedirMotivo>
      )}
      {pidiendo === "SIN_CARGO" && (
        <PedirMotivo
          titulo="Cerrar sin cargo"
          texto="La cita queda completada sin venta."
          motivos={MOTIVOS_SIN_CARGO}
          etiquetaOk="Cerrar sin cargo"
          onCancelar={() => setPidiendo(null)}
          onConfirmar={(m) => ejecutar("SIN_CARGO", m)}
        />
      )}
      <Confirmar
        abierto={pidiendo === "NO_ASISTIO"}
        titulo="¿No vino?"
        texto={`Se marca como inasistencia de ${cita.cliente.nombre} y se libera el horario.${
          conAnticipoPagado && cita.anticipo ? ` El anticipo de ${fmtPlata(cita.anticipo.monto)} no se devuelve.` : ""
        }`}
        etiquetaOk="No vino"
        peligroso
        procesando={ocupado}
        onCancel={() => setPidiendo(null)}
        onOk={() => ejecutar("NO_ASISTIO")}
      />
      <Confirmar
        abierto={sinFirma !== null}
        titulo="Falta el consentimiento"
        texto={`No firmó el consentimiento de ${(sinFirma ?? []).join(", ")}. Lo podés hacer firmar desde el detalle. ¿Atender igual? Queda anotado en el historial.`}
        etiquetaOk="Atender igual"
        procesando={ocupado}
        onCancel={() => setSinFirma(null)}
        onOk={async () => {
          setOcupado(true);
          try {
            aplicar(await apiSpa.atenderSinConsentimiento(cita.id));
          } catch (e) {
            setError(mensajeDe(e));
          } finally {
            setSinFirma(null);
            setOcupado(false);
          }
        }}
      />
      {moviendo && (
        <MoverCita
          cita={cita}
          onClose={() => setMoviendo(false)}
          onMovida={(c) => {
            setMoviendo(false);
            aplicar(c);
          }}
        />
      )}
    </div>
  );
}

/** Las acciones de recepción que el modo simple no muestra (nace confirmada y se cobra). */
const PASOS_DE_RECEPCION: AccionCita[] = ["CONFIRMAR", "LLEGO", "ATENDER", "FINALIZAR"];

function BotonEnlace({
  onClick,
  disabled,
  peligro = false,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  peligro?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`min-h-11 px-1 text-[13px] font-semibold underline-offset-2 hover:underline disabled:opacity-50 ${
        peligro ? "text-danger-text" : "text-texto-2"
      }`}
    >
      {children}
    </button>
  );
}

function BotonAviso({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-borde bg-white px-3 text-sm text-texto-2 hover:bg-muted"
    >
      {children}
    </button>
  );
}

/** "10:02 · Lucía: Reservada → En atención". Un día que no es hoy lleva la fecha. */
function lineaHistorial(ev: EventoCita): string {
  const cuando =
    fechaNegocio(ev.en) === fechaNegocio()
      ? horaNegocio(ev.en)
      : `${fechaLarga(fechaNegocio(ev.en)).split(" ").slice(0, 2).join(" ")} · ${horaNegocio(ev.en)}`;
  const quien = ev.usuario ?? (ev.origen === "ENLACE" ? "El cliente" : "Sistema");
  // El cobro no es un cambio de estado como los otros: dice qué pasó con la plata.
  const que =
    ev.accion === "COBRAR"
      ? "la cobró en caja"
      : ev.accion === "COBRO_REVISAR"
        ? // No sólo «otra vez»: también un anticipo sin descontar o con sobrante
          // (17/18-dic). El motivo con cifras lo dice el cierre de caja.
          "la cobró y quedó para revisar en el cierre"
        : ev.accion === "ANULAR_COBRO"
          ? `se anuló su venta (${ETIQUETA_ESTADO[ev.a]})`
          : // Resolver el anticipo no mueve la cita: sin esto se leía «Cancelada → Cancelada».
            ev.accion === "ANTICIPO_RESUELTO"
            ? "resolvió el anticipo"
            : // Ni moverla: decía «Confirmada → Confirmada».
              ev.accion === "MOVER"
            ? "la cambió de horario o de servicio"
            : ev.de
            ? `${ETIQUETA_ESTADO[ev.de]} → ${ETIQUETA_ESTADO[ev.a]}`
            : `creó la cita (${ETIQUETA_ESTADO[ev.a]})`;
  return `${cuando} · ${quien}: ${que}`;
}
