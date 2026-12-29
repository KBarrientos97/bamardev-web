import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { AvisoOk, Boton, ErrorMsg, Modal } from "../../components/ui";
import { apiConfigAgenda } from "../../lib/agenda/apiConfigAgenda";
import { diaSemana } from "../../lib/agenda/horaAgenda";
import {
  enHoras,
  losDias,
  renglonesFalta,
  textoCompletado,
  type HorarioCompletado,
  type HorarioLocal,
} from "../../lib/agenda/horarioLocal";
import { tieneFeature } from "../../lib/permisos";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";
import { Casilla } from "./config/comun";
import { mensajeDe } from "./config/utilConfig";

const HORARIOS = "/configuracion/agenda?pestana=horarios";

/** Lo que cada local abre sin que nadie atienda. Sólo a quien puede arreglarlo. */
function useHorarioLocal(sucursalId?: number | null) {
  const { puede, negocio } = useAuth();
  const va = tieneFeature(negocio?.features, "agenda") && puede("agenda_config");
  const carga = useApi(
    // Si falla (o el backend es anterior) no hay aviso: no es algo que frene.
    () => (va ? apiConfigAgenda.horarioLocal(sucursalId).catch(() => []) : Promise.resolve([] as HorarioLocal[])),
    [va, sucursalId],
  );
  return { va, locales: carga.datos ?? [], cargando: carga.cargando, setLocales: carga.setDatos };
}

/**
 * «Las reservas no muestran todas las horas del local», con el botón que lo
 * arregla. Va donde el dueño carga los horarios: la ficha de la sucursal, el
 * horario del equipo y la reserva online. Si coinciden, no se ve nada.
 */
export function AvisoHorarioLocal({
  sucursalId,
  version = 0,
  onCompletado,
}: {
  /** Sin ella, todas las sucursales con algo que falte. */
  sucursalId?: number;
  /** Cambiarla vuelve a mirar (se guardó un horario). */
  version?: number;
  onCompletado?: () => void;
}) {
  return <Avisos key={version} sucursalId={sucursalId} onCompletado={onCompletado} />;
}

function Avisos({ sucursalId, onCompletado }: { sucursalId?: number; onCompletado?: () => void }) {
  const { locales, setLocales } = useHorarioLocal(sucursalId);
  const [hecho, setHecho] = useState<HorarioCompletado | null>(null);
  const conFalta = locales.filter((l) => l.faltan.length > 0);
  if (!conFalta.length && !hecho) return null;
  return (
    <div className="space-y-2">
      <Resultado r={hecho} />
      {conFalta.map((l) => (
        <div key={l.sucursalId} className="space-y-2.5 rounded-xl bg-warning-bg px-3.5 py-3 text-[13px] text-warning-text">
          <div className="flex items-start gap-2">
            <Icon name="clock" size={17} />
            <div className="min-w-0 space-y-1">
              <p className="font-bold">
                Faltan horas para reservar{sucursalId == null && locales.length > 1 ? ` en ${l.sucursal}` : ""}
              </p>
              {renglonesFalta(l.faltan).map((r) => (
                <p key={r}>{r}</p>
              ))}
            </div>
          </div>
          <BotonCompletar
            local={l}
            texto="Sumar esas horas"
            onHecho={(r) => {
              setHecho(r);
              setLocales(locales.map((x) => (x.sucursalId === r.sucursal.sucursalId ? r.sucursal : x)));
              onCompletado?.();
            }}
          />
        </div>
      ))}
    </div>
  );
}

function Resultado({ r }: { r: HorarioCompletado | null }) {
  if (!r) return null;
  return (
    <>
      <AvisoOk>{textoCompletado(r)}</AvisoOk>
      {r.omitidos.length > 0 && (
        <ErrorMsg>
          {r.omitidos.map((o) => o.nombre).join(", ")}: a esa hora ya atiende en otra sucursal, así que quedó como
          estaba.
        </ErrorMsg>
      )}
    </>
  );
}

/** Con una sola persona es un toque; con varias, primero se elige a quién. */
function BotonCompletar({
  local,
  dia,
  texto,
  onHecho,
}: {
  local: HorarioLocal;
  /** Sólo ese día de la semana. */
  dia?: number;
  texto: string;
  onHecho: (r: HorarioCompletado) => void;
}) {
  const [eligiendo, setEligiendo] = useState(false);
  const [quienes, setQuienes] = useState<number[]>(() => local.equipo.map((e) => e.id));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  // Una punta (cierra una hora antes) le toca a quien ya está a esa hora.
  const elegir = local.equipo.length > 1 && local.faltan.some((f) => f.nadie && (dia == null || f.dia === dia));

  async function guardar() {
    setGuardando(true);
    setError("");
    try {
      const r = await apiConfigAgenda.completarHorario(local.sucursalId, {
        ...(dia != null ? { dias: [dia] } : {}),
        ...(elegir && quienes.length < local.equipo.length ? { recursoIds: quienes } : {}),
      });
      setEligiendo(false);
      onHecho(r);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      {!eligiendo && <ErrorMsg>{error}</ErrorMsg>}
      <Boton
        type="button"
        className="w-full sm:w-auto"
        disabled={guardando}
        onClick={() => (elegir ? setEligiendo(true) : void guardar())}
      >
        {guardando && !eligiendo ? "Guardando…" : texto}
      </Boton>
      <Modal
        abierto={eligiendo}
        titulo="¿Quién atiende en esas horas?"
        subtitulo="Lo que ya tiene cada uno queda igual."
        onClose={() => setEligiendo(false)}
        acciones={
          <>
            <Boton type="button" variante="ghost" onClick={() => setEligiendo(false)}>
              Cancelar
            </Boton>
            <Boton type="button" disabled={guardando || !quienes.length} onClick={() => void guardar()}>
              {guardando ? "Guardando…" : "Guardar"}
            </Boton>
          </>
        }
      >
        <ErrorMsg>{error}</ErrorMsg>
        {local.equipo.map((e) => (
          <Casilla
            key={e.id}
            checked={quienes.includes(e.id)}
            onChange={(v) => setQuienes(v ? [...quienes, e.id] : quienes.filter((x) => x !== e.id))}
          >
            {e.nombre}
          </Casilla>
        ))}
      </Modal>
    </>
  );
}

/**
 * Un día en que no atiende nadie, dicho ahí donde se buscan las horas. A quien
 * puede configurar le ofrece abrirlo (si el local dice que abre) o ir al
 * horario; a los demás, a quién pedírselo.
 */
export function DiaSinEquipo({
  fecha,
  sucursalId,
  quien,
  puntual = false,
  onAbierto,
}: {
  fecha: string;
  sucursalId: number;
  /** Se pidió con esa persona: los demás pueden estar atendiendo. */
  quien?: string;
  /** No se sabe si es ese día de la semana o sólo esa fecha (un feriado). */
  puntual?: boolean;
  /** Ya hay horas ese día: se vuelve a pedir. Recibe lo que hay que decir. */
  onAbierto: (listo: string) => void;
}) {
  const dia = diaSemana(fecha);
  const { va, locales, cargando } = useHorarioLocal(sucursalId);
  const local = locales.find((l) => l.sucursalId === sucursalId);
  const falta = local?.faltan.find((f) => f.dia === dia && f.nadie);
  // Si todos ya atienden en otra sucursal a esa hora, el día sigue sin horas.
  const [sinCambio, setSinCambio] = useState<HorarioCompletado | null>(null);
  return (
    <div className="space-y-2.5 rounded-xl bg-warning-bg px-3.5 py-3 text-[13px] text-warning-text">
      <p>
        <strong>
          {falta
            ? `No hay horas porque ${losDias(dia)} no atiende nadie.`
            : puntual
              ? "Este día no atiende nadie."
              : `No hay horas porque ${quien ? `${quien} no atiende ${losDias(dia)}` : `${losDias(dia)} no atiende nadie`}.`}
        </strong>{" "}
        {!va
          ? "Si tienen que atender, pedile a quien administra que cargue el horario."
          : falta
            ? `El local abre ${enHoras(falta.tramos)}.`
            : ""}
      </p>
      {va &&
        !cargando &&
        (local && falta ? (
          <BotonCompletar
            local={local}
            dia={dia}
            texto={`Atender ${losDias(dia)}`}
            onHecho={(r) => (r.actualizados.length ? onAbierto(textoCompletado(r)) : setSinCambio(r))}
          />
        ) : (
          <Link to={HORARIOS} className="inline-block font-bold underline">
            Cargar el horario
          </Link>
        ))}
      <Resultado r={sinCambio} />
    </div>
  );
}
