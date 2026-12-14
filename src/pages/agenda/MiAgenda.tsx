import { useMemo, useState } from "react";
import { BotonCambiarMiPassword } from "../../components/CambiarMiPassword";
import ChipCupo, { BarraCupo } from "../../components/ChipCupo";
import { HojaCupoHost } from "../../components/ComprarCreditos";
import { Icon } from "../../components/Icon";
import { AvisoOk, Boton, Cargando, ErrorMsg, Modal, useAviso } from "../../components/ui";
import { apiAgenda } from "../../lib/agenda/apiAgenda";
import { accionesRapidas, esTerminal } from "../../lib/agenda/estadosCita";
import {
  capitalizar,
  diaCorto,
  duracionTexto,
  fechaLarga,
  fechaNegocio,
  horaNegocio,
  inicioDeTira,
  minutosEntre,
  sumarDias,
} from "../../lib/agenda/horaAgenda";
import type { Cita, MiAgendaRespuesta } from "../../lib/agenda/tiposAgenda";
import { tramoDe } from "../../lib/agenda/lineasCita";
import { useConsultaPeriodica } from "../../lib/agenda/useConsultaPeriodica";
import { etiquetaRol, tienePermiso } from "../../lib/permisos";
import { useSucursales, hayVariasEntre } from "../../lib/useSucursales";
import { useAuth } from "../../store/AuthContext";
import { useCupo } from "../../store/useCupo";
import DetalleCita from "./DetalleCita";
import NuevaCita from "./NuevaCita";
import TarjetaCita from "./TarjetaCita";
import { useAccionRapida } from "./useAccionRapida";
import CampanaAvisos from "./CampanaAvisos";
import MiProduccion from "./comisiones/MiProduccion";

function conCita(d: MiAgendaRespuesta | null, c: Cita): MiAgendaRespuesta | null {
  if (!d) return d;
  const esta = d.citas.some((x) => x.id === c.id);
  return { ...d, citas: esta ? d.citas.map((x) => (x.id === c.id ? c : x)) : [...d.citas, c] };
}

/**
 * A10 · Mi agenda (MiAgenda.dc del lienzo): lo del profesional que entró y
 * nada más. El día, los 7 que vienen para saltar de día, la próxima cita bien
 * grande y los botones para marcar sus citas.
 *
 * Sólo lo suyo lo decide el backend (`/agenda/mi-agenda` trae las citas de los
 * recursos vinculados a su usuario) y el teléfono del cliente llega en null si
 * su rol no se lo deja ver (`cliente.ver_telefono`). Va sin la barra lateral, como el salón del
 * mesero: es su única pantalla.
 */
export default function MiAgenda() {
  const { usuario, negocio, logout, puede } = useAuth();
  const veProduccion = puede?.("mi_produccion") ?? false;
  const { aplica: conCupo } = useCupo();
  const hoy = fechaNegocio();
  const [dia, setDia] = useState(hoy);
  const [abierta, setAbierta] = useState<Cita | null>(null);
  const [nueva, setNueva] = useState(false);
  // Quien atiende en 2+ locales elige en cuál agenda cada cita (PLAN-SUCURSAL-TOTAL).
  const [pidiendoLocal, setPidiendoLocal] = useState(false);
  const [localElegido, setLocalElegido] = useState<number | null>(null);
  const [aviso, setAviso] = useAviso(5000);
  const inicio = inicioDeTira(dia, hoy);

  const agenda = useConsultaPeriodica(
    () => apiAgenda.miAgenda(inicio, sumarDias(inicio, 6)),
    [inicio],
    { pausado: abierta !== null || nueva },
  );
  const rapida = useAccionRapida((c) => agenda.setDatos((d) => conCita(d, c)));

  const recursos = agenda.datos?.recursos ?? [];
  // Cada cita, recortada a SU tramo: sus servicios y sus horas, no la
  // secuencia entera (QA M-12). El detalle sigue mostrando la cita completa.
  const todas = useMemo(() => {
    const suyos = (agenda.datos?.recursos ?? []).map((r) => r.id);
    return (agenda.datos?.citas ?? [])
      .map((c) => tramoDe(c, suyos))
      .sort((a, b) => (a.inicio ?? "").localeCompare(b.inicio ?? ""));
  }, [agenda.datos?.citas, agenda.datos?.recursos]);
  const delDia = todas.filter(
    (c) => c.inicio && fechaNegocio(c.inicio) === dia && !["CANCELADA", "RECHAZADA", "EXPIRADA"].includes(c.estado),
  );
  const proxima = proximaCita(todas, hoy);
  const sinTelefono = delDia.some((c) => !c.cliente.telefono);
  const etiqueta = usuario ? usuario.rolNombre?.trim() || etiquetaRol(usuario.rol, negocio) : "Profesional";
  const nombre = usuario?.nombre?.trim() || usuario?.username || "";
  // Los locales donde atiende. Quien está atado a uno ve y agenda sólo el suyo
  // (el backend le recorta): el pedir el local es de quien atiende en varios
  // y no tiene sede fija.
  const localesDelProfesional = [...new Set(recursos.flatMap((r) => r.sucursalIds))];
  const enVariosLocales = usuario?.sucursalId == null && localesDelProfesional.length >= 2;
  // El nombre del local en la tarjeta sólo si las citas de la semana son de 2+ locales.
  const verLocal = hayVariasEntre(todas, (c) => c.sucursalId);
  const sucursalId = usuario?.sucursalId ?? localElegido ?? recursos[0]?.sucursalIds[0] ?? null;
  // Si su rol le deja agendar sus citas (`agenda.crear_propias`, antes la
  // regla `profesionalPuedeAgendar` de la agenda; PLAN-ROLES-NEGOCIO). Quien
  // gestiona la agenda de todos también, que lo cubre.
  const puedeAgendar =
    (tienePermiso(usuario, "agenda.crear_propias") || tienePermiso(usuario, "agenda.gestionar")) &&
    recursos.length > 0 &&
    sucursalId != null;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-fondo">
      <header className="space-y-3.5 bg-barra px-4 pb-5 pt-3.5 text-barra-texto">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-[17px] font-bold">Mi agenda</h1>
            <p className="truncate text-[12px] text-barra-texto-2">
              {nombre} · {etiqueta}
              {negocio?.nombre ? ` · ${negocio.nombre}` : ""}
            </p>
          </div>
          {/* "Cambios en tu agenda" (§9.1): el backend sólo le manda lo de
              sus recursos. */}
          <CampanaAvisos onAbrirCita={setAbierta} />
          {puedeAgendar && (
            <button
              type="button"
              aria-label="Nueva cita"
              onClick={() => (enVariosLocales ? setPidiendoLocal(true) : setNueva(true))}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-barra"
            >
              <Icon name="plus" size={20} />
            </button>
          )}
          {/* Sin menú lateral, el "Cambiar mi contraseña" va acá (QA R2-03):
              el profesional es quien más entra sin ser administrador. */}
          <BotonCambiarMiPassword
            icono
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-barra-texto hover:bg-white/25"
          />
          <button
            type="button"
            onClick={logout}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-barra-texto hover:bg-white/25"
          >
            <Icon name="logout" size={20} />
          </button>
        </div>
        {/* Plan Emprendedor: sólo a quien agenda, que es quien consume citas.
            Sin cupo el chip no existe y este bloque no ocupa lugar. */}
        {puedeAgendar && conCupo && (
          <div className="mx-auto flex max-w-2xl">
            <ChipCupo unidad="CITA" />
          </div>
        )}
        {proxima && (
          <div className="mx-auto max-w-2xl rounded-2xl bg-white/15 p-3.5">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-barra-texto-2">{proxima.rotulo}</p>
            <p className="text-lg font-bold">
              {horaNegocio(proxima.cita.inicio)} · {proxima.cita.cliente.nombre}
            </p>
            <p className="text-[13px] text-barra-texto-2">
              {[...new Set(proxima.cita.lineas.map((l) => l.servicio))].join(" + ")}
              {proxima.cita.inicio && proxima.cita.fin
                ? ` · ${duracionTexto(minutosEntre(proxima.cita.inicio, proxima.cita.fin))}`
                : ""}
            </p>
          </div>
        )}
      </header>
      {/* Los avisos del cupo de citas, como en el Layout (acá no hay Layout). */}
      {puedeAgendar && <BarraCupo avisos={["CITA"]} />}

      <main className="mx-auto w-full max-w-2xl flex-1 space-y-3 px-4 py-3">
        {agenda.cargando && !agenda.datos ? (
          <Cargando texto="Cargando tu agenda…" />
        ) : agenda.datos && recursos.length === 0 ? (
          <SinRecurso etiqueta={etiqueta} />
        ) : (
          <>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Semana anterior"
                onClick={() => setDia((d) => sumarDias(d, -7))}
                className="flex h-14 w-8 shrink-0 items-center justify-center rounded-xl text-texto-3 hover:bg-muted"
              >
                <Icon name="chevronLeft" size={18} />
              </button>
              {Array.from({ length: 7 }, (_, i) => sumarDias(inicio, i)).map((f) => {
                const activo = f === dia;
                return (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={activo}
                    aria-label={capitalizar(fechaLarga(f))}
                    onClick={() => setDia(f)}
                    className={`flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl ${
                      activo
                        ? "bg-primary-boton text-white"
                        : `border bg-white text-texto-2 ${f === hoy ? "border-primary" : "border-borde"}`
                    }`}
                  >
                    <span className="text-[11px]">{diaCorto(f)}</span>
                    <strong className="text-[15px]">{Number(f.slice(8))}</strong>
                  </button>
                );
              })}
              <button
                type="button"
                aria-label="Semana siguiente"
                onClick={() => setDia((d) => sumarDias(d, 7))}
                className="flex h-14 w-8 shrink-0 items-center justify-center rounded-xl text-texto-3 hover:bg-muted"
              >
                <Icon name="chevronRight" size={18} />
              </button>
            </div>

            <p className="text-[13px] font-semibold text-texto-2">{capitalizar(fechaLarga(dia))}</p>
            <AvisoOk>{aviso}</AvisoOk>
            <ErrorMsg>{rapida.error}</ErrorMsg>
            <ErrorMsg onReintentar={agenda.recargar}>{agenda.error}</ErrorMsg>

            {delDia.length === 0 ? (
              <p className="py-10 text-center text-sm text-texto-3">No tenés citas este día.</p>
            ) : (
              <div className="space-y-2.5">
                {delDia.map((c) => (
                  <TarjetaCita
                    key={c.id}
                    cita={c}
                    rapidas={esTerminal(c.estado) ? [] : accionesRapidas(c, { profesional: true, ahora: Date.now() })}
                    onAbrir={() => setAbierta(c)}
                    onAccion={(a) => rapida.pedir(c, a)}
                    delProfesional
                    ocupado={rapida.ocupadoId === c.id}
                    mostrarRecurso={recursos.length > 1}
                    sucursal={verLocal ? c.sucursal : null}
                    destacada={proxima?.cita.id === c.id}
                  />
                ))}
              </div>
            )}
            {/* Fase 2: su producción y su comisión, si el negocio tiene
                comisiones y su rol puede verlas (sólo las suyas). */}
            {veProduccion && <MiProduccion />}
            {sinTelefono && (
              <p className="flex items-center gap-2 px-1 text-[12px] text-texto-3">
                <Icon name="lock" size={15} />
                El teléfono de los clientes lo ve sólo recepción.
              </p>
            )}
          </>
        )}
      </main>

      {abierta && (
        <DetalleCita
          cita={abierta}
          modo="profesional"
          sucursal={verLocal ? abierta.sucursal : null}
          onClose={() => setAbierta(null)}
          onCambio={(c) => agenda.setDatos((d) => conCita(d, c))}
        />
      )}
      {pidiendoLocal && (
        <ElegirLocal
          locales={localesDelProfesional}
          onElegir={(id) => {
            setLocalElegido(id);
            setPidiendoLocal(false);
            setNueva(true);
          }}
          onCerrar={() => setPidiendoLocal(false)}
        />
      )}
      {nueva && sucursalId != null && (
        <NuevaCita
          sucursalId={sucursalId}
          precarga={{ fecha: dia }}
          // Con 2+ locales, sólo las suyas de ese local (un recurso en otra sede no se agenda desde acá).
          soloRecursoIds={(enVariosLocales ? recursos.filter((r) => r.sucursalIds.includes(sucursalId)) : recursos).map(
            (r) => r.id,
          )}
          onClose={() => {
            setNueva(false);
            setLocalElegido(null);
          }}
          onCreada={(c) => {
            setNueva(false);
            setLocalElegido(null);
            agenda.setDatos((d) => conCita(d, c));
            setAviso(`Cita agendada: ${c.cliente.nombre} a las ${horaNegocio(c.inicio)}`);
          }}
        />
      )}
      {rapida.dialogo}
      {/* Mi agenda vive fuera del Layout: la hoja de comprar créditos que
          piden el chip y la nueva cita se dibuja acá. */}
      <HojaCupoHost />
    </div>
  );
}

/**
 * «¿En qué local?»: sólo para quien atiende en 2+ y no tiene sede fija. Pide la
 * lista de locales recién acá (nadie más la necesita en esta pantalla).
 */
function ElegirLocal({
  locales,
  onElegir,
  onCerrar,
}: {
  /** Los ids donde atiende. */
  locales: number[];
  onElegir: (id: number) => void;
  onCerrar: () => void;
}) {
  const suc = useSucursales();
  const mios = suc.sucursales.filter((s) => locales.includes(s.id));
  return (
    <Modal abierto titulo="¿En qué local?" subtitulo="Atendés en más de uno: elegí dónde se agenda la cita." onClose={onCerrar}>
      <div className="space-y-2">
        {mios.map((s) => (
          <Boton key={s.id} variante="ghost" className="min-h-11 w-full justify-start" onClick={() => onElegir(s.id)}>
            {s.nombre}
          </Boton>
        ))}
        {mios.length === 0 && <Cargando />}
      </div>
    </Modal>
  );
}

/**
 * La cita para mirar ya: la que está en atención ("AHORA") o la siguiente de
 * hoy que todavía no empezó. Mañana no cuenta: a las 20:00 "próxima cita
 * mañana 9:00" se lee como un error.
 */
function proximaCita(citas: Cita[], hoy: string): { cita: Cita; rotulo: string } | null {
  const deHoy = citas.filter((c) => c.inicio && fechaNegocio(c.inicio) === hoy);
  const ahora = deHoy.find((c) => c.estado === "EN_ATENCION");
  if (ahora) return { cita: ahora, rotulo: "Ahora" };
  const ya = new Date().toISOString();
  const sig = deHoy.find(
    (c) =>
      ["RESERVADA", "CONFIRMADA", "EN_ESPERA"].includes(c.estado) &&
      (c.estado === "EN_ESPERA" || new Date(c.inicio ?? 0).getTime() >= Date.now()),
  );
  if (!sig?.inicio) return null;
  if (sig.estado === "EN_ESPERA") return { cita: sig, rotulo: "Próxima cita · ya llegó" };
  const falta = minutosEntre(ya, sig.inicio);
  return { cita: sig, rotulo: `Próxima cita · en ${duracionTexto(falta)}` };
}

function SinRecurso({ etiqueta }: { etiqueta: string }) {
  const { logout } = useAuth();
  return (
    <div className="card mx-auto mt-6 max-w-sm space-y-3 p-6 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50 text-primary-700">
        <Icon name="calendar" size={26} />
      </div>
      <h2 className="text-base font-bold text-texto">Tu usuario no está vinculado a una agenda</h2>
      <p className="text-[13px] text-texto-3">
        Para ver tus citas, el administrador tiene que vincular tu usuario con tu ficha de{" "}
        {etiqueta.toLowerCase()} en Configurar agenda. Cuando lo haga, entrá de nuevo.
      </p>
      <Boton variante="ghost" icono="logout" onClick={logout} className="w-full">
        Cerrar sesión
      </Boton>
      <BotonCambiarMiPassword className={LINEA_SECUNDARIA} />
    </div>
  );
}

const LINEA_SECUNDARIA =
  "flex w-full items-center justify-center gap-1.5 py-2 text-[13px] font-semibold text-texto-3 hover:text-texto-2";
