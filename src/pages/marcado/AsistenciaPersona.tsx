import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Badge, Campo, Cargando, ErrorMsg, Input, Select, Vacio } from "../../components/ui";
import { useAuth } from "../../store/AuthContext";
import {
  apiMarcado,
  type AsistenciaDePersona,
  type DiaDeAsistencia,
  type PersonaQueMarca,
  textoBandera,
} from "../../lib/marcado/apiMarcado";
import {
  errorDeRango,
  fechaCorta,
  minutos,
  sumarDias,
  textoHorario,
  textoTramos,
} from "../../lib/marcado/asistencia";
import PestanasAsistencia from "./PestanasAsistencia";

const hoyLocal = () => new Date().toLocaleDateString("en-CA");

/**
 * La asistencia de una persona, día por día (17-dic-2026, para el esquema de
 * descuentos del dueño): lo que le tocaba, a qué hora entró y salió, lo
 * trabajado, el atraso, la salida antes de hora y las faltas, con los totales
 * del período. Lo calcula todo el backend; acá sólo se muestra.
 */
export default function AsistenciaPersona() {
  const { usuario } = useAuth();
  const configura = (usuario?.permisos ?? []).includes("marcado.configurar");
  const [params, setParams] = useSearchParams();
  const personaId = Number(params.get("persona")) || null;
  const [personas, setPersonas] = useState<PersonaQueMarca[] | null>(null);
  const [hasta, setHasta] = useState(hoyLocal);
  const [desde, setDesde] = useState(() => sumarDias(hoyLocal(), -30));
  const [datos, setDatos] = useState<AsistenciaDePersona | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiMarcado
      .personas()
      .then(setPersonas)
      .catch((e: Error) => setError(e.message));
  }, []);

  const rango = errorDeRango(desde, hasta);
  const cargar = useCallback(async () => {
    if (!personaId || rango) return;
    setCargando(true);
    setError(null);
    try {
      setDatos(await apiMarcado.asistencia(personaId, desde, hasta));
    } catch (e) {
      setDatos(null);
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  }, [personaId, desde, hasta, rango]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const elegir = (id: string) => {
    setDatos(null);
    setParams(id ? { persona: id } : {}, { replace: true });
  };

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <PestanasAsistencia />
      <h1 className="mt-3 text-xl font-bold text-texto">Asistencia por persona</h1>
      <p className="mt-0.5 text-sm text-texto-3">Día por día: a qué hora entró y salió, las horas, los atrasos y las faltas.</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_170px_170px]">
        <Campo label="Persona">
          <Select value={personaId ? String(personaId) : ""} onChange={(e) => elegir(e.target.value)} aria-label="Persona">
            <option value="">{personas ? "Elegí a quién…" : "Cargando…"}</option>
            {(personas ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
                {p.cargo ? ` · ${p.cargo}` : ""}
              </option>
            ))}
          </Select>
        </Campo>
        <Campo label="Desde">
          <Input type="date" value={desde} max={hasta} onChange={(e) => e.target.value && setDesde(e.target.value)} aria-label="Desde" />
        </Campo>
        <Campo label="Hasta">
          <Input type="date" value={hasta} max={hoyLocal()} onChange={(e) => e.target.value && setHasta(e.target.value)} aria-label="Hasta" />
        </Campo>
      </div>

      <div className="mt-4 space-y-3">
        {rango && <ErrorMsg>{rango}</ErrorMsg>}
        <ErrorMsg onReintentar={personaId ? () => void cargar() : undefined}>{error}</ErrorMsg>
      </div>

      {!personaId ? (
        <div className="card mt-5">
          <Vacio icono="users" titulo="Elegí a una persona" texto="Vas a ver su asistencia de los últimos 30 días, o del período que elijas (hasta 62 días)." />
        </div>
      ) : cargando && !datos ? (
        <Cargando />
      ) : datos ? (
        <DetalleAsistencia datos={datos} configura={configura} />
      ) : null}
    </div>
  );
}

/** Los totales y la tabla día por día. Aparte para probarla con datos fijos. */
export function DetalleAsistencia({ datos, configura }: { datos: AsistenciaDePersona; configura: boolean }) {
  const t = datos.totales;
  return (
    <>
      {!datos.conHorario && (
        <p role="status" className="mt-5 rounded-xl bg-warning-bg px-3.5 py-2.5 text-[14px] text-warning-text">
          Sin horario cargado: no se calculan atrasos ni faltas.{" "}
          {configura ? (
            <Link to={`/configuracion/marcado?horario=${datos.persona.id}`} className="font-semibold underline">
              Cargar su horario
            </Link>
          ) : (
            "Pedile al dueño que lo cargue en Configuración › Marcado de asistencia."
          )}
        </p>
      )}

      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Total etiqueta="Horas trabajadas" valor={minutos(t.minutos)} />
        <Total
          etiqueta="Atrasos"
          valor={t.atrasos ? `${t.atrasos} · ${minutos(t.atrasoMin)}` : "Ninguno"}
          rojo={t.atrasos > 0}
        />
        <Total etiqueta="Salidas antes de hora" valor={t.salidaAntesMin ? minutos(t.salidaAntesMin) : "Ninguna"} />
        <Total etiqueta="Faltas" valor={String(t.faltas)} rojo={t.faltas > 0} />
        <Total etiqueta="Para revisar" valor={String(t.paraRevisar)} ambar={t.paraRevisar > 0} />
      </dl>
      {datos.conHorario && (
        <p className="mt-2 text-[12px] text-texto-3">
          El atraso cuenta pasados {datos.toleranciaMin} min de tolerancia, y entonces entero.
        </p>
      )}

      <section className="mt-5 overflow-hidden rounded-2xl border border-borde bg-white">
        {datos.dias.length === 0 ? (
          <Vacio icono="clock" titulo="Nada en este período" texto="No marcó ningún día y no tiene horario en estas fechas." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[13px]">
              <thead className="border-b border-borde bg-slate-50 text-[12px] font-semibold text-texto-3">
                <tr>
                  <th className="px-3 py-2.5">Fecha</th>
                  <th className="px-3 py-2.5">Horario</th>
                  <th className="px-3 py-2.5">Entradas y salidas</th>
                  <th className="px-3 py-2.5 text-right">Horas</th>
                  <th className="px-3 py-2.5 text-right">Atraso</th>
                  <th className="px-3 py-2.5 text-right">Salió antes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borde">
                {[...datos.dias].reverse().map((d) => (
                  <FilaDia key={d.fecha} d={d} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function FilaDia({ d }: { d: DiaDeAsistencia }) {
  const conBanderas = d.marcas.filter((m) => m.banderas.length > 0);
  return (
    <tr className="align-top" data-fecha={d.fecha}>
      <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-texto">{fechaCorta(d.fecha, d.dia)}</td>
      <td className="whitespace-nowrap px-3 py-2.5 text-texto-3">{textoHorario(d.horario) || "—"}</td>
      <td className="px-3 py-2.5">
        {d.falta ? (
          <Badge tono="rojo">Falta</Badge>
        ) : (
          <span className="tabular-nums text-texto">{d.tramos.length ? textoTramos(d.tramos) : "—"}</span>
        )}
        {conBanderas.length > 0 && (
          <ul className="mt-1 space-y-0.5">
            {conBanderas.map((m) => (
              <li key={m.id} className={`text-[12px] ${m.revisada ? "text-texto-4" : "text-warning-text"}`}>
                {m.tipo === "ENTRADA" ? "Entrada" : "Salida"} {m.hora}: {m.banderas.map((b) => textoBandera(b, m.distanciaM)).join(" · ")}
                {m.revisada && " (revisada)"}
              </li>
            ))}
          </ul>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{d.minutos ? minutos(d.minutos) : "—"}</td>
      <td className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${d.atrasoMin > 0 ? "font-semibold text-danger-text" : "text-texto-4"}`}>
        {d.atrasoMin > 0 ? minutos(d.atrasoMin) : "—"}
      </td>
      <td className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${d.salidaAntesMin > 0 ? "font-semibold text-warning-text" : "text-texto-4"}`}>
        {d.salidaAntesMin > 0 ? minutos(d.salidaAntesMin) : "—"}
      </td>
    </tr>
  );
}

function Total({ etiqueta, valor, rojo, ambar }: { etiqueta: string; valor: string; rojo?: boolean; ambar?: boolean }) {
  return (
    <div className="rounded-2xl border border-borde bg-white px-3.5 py-3">
      <dt className="text-[12px] text-texto-3">{etiqueta}</dt>
      <dd className={`mt-0.5 text-[17px] font-bold tabular-nums ${rojo ? "text-danger-text" : ambar ? "text-warning-text" : "text-texto"}`}>
        {valor}
      </dd>
    </div>
  );
}
