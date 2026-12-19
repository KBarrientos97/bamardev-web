import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AvisoOk, Boton, Cargando, ErrorMsg, Input, Vacio, useAviso } from "../../components/ui";
import ModalMarcaManual from "../../components/marcado/ModalMarcaManual";
import { useAuth } from "../../store/AuthContext";
import { apiMarcado, type AsistenciaDelDia, hora, textoBandera } from "../../lib/marcado/apiMarcado";
import {
  barras,
  CLASE_COLOR,
  escala,
  estadoDelDia,
  minutos,
  posicion,
  rutaAsistenciaDe,
  textoHorario,
} from "../../lib/marcado/asistencia";
import PestanasAsistencia from "./PestanasAsistencia";

const hoyLocal = () => new Date().toLocaleDateString("en-CA");

/** Los colores de estado son los fijos (§0.9); «trabajando» va en el del negocio. */
const CHIP = {
  verde: "bg-primary-50 text-primary-700",
  marca: "bg-slate-100 text-texto-2",
  amarillo: "bg-warning-bg text-warning-text",
  gris: "bg-slate-100 text-texto-3",
} as const;

/**
 * Asistencia de hoy (PLAN-MARCADO-QR M7): por sucursal, quién marcó entrada y
 * salida y a qué hora, quién todavía no, y lo que pide una mirada («Para
 * revisar»). Con selector de fecha para ver otro día.
 */
export default function Asistencia() {
  const { usuario } = useAuth();
  const corrige = (usuario?.permisos ?? []).includes("marcado.corregir");
  const [fecha, setFecha] = useState(hoyLocal);
  const [datos, setDatos] = useState<AsistenciaDelDia | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const [aviso, mostrarAviso] = useAviso();

  const cargar = useCallback(async () => {
    setError(null);
    try {
      setDatos(await apiMarcado.hoy(fecha));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [fecha]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const esHoy = fecha === hoyLocal();
  const todas = useMemo(() => datos?.sucursales.flatMap((s) => s.personas) ?? [], [datos]);
  const e = useMemo(() => escala(todas, esHoy ? datos?.ahora : undefined), [todas, esHoy, datos]);
  const marcas = Array.from({ length: e.hasta - e.desde + 1 }, (_, i) => e.desde + i).filter((h) => h % 2 === 0);

  const darPorBuena = async (marcaId: number) => {
    try {
      await apiMarcado.revisar(marcaId);
      await cargar();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <PestanasAsistencia />
          <h1 className="mt-3 text-xl font-bold text-texto">Asistencia {esHoy ? "de hoy" : "del día"}</h1>
          <p className="mt-0.5 text-sm text-texto-3">Quién marcó, a qué hora, quién llegó tarde y quién falta.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-44">
            <Input type="date" value={fecha} max={hoyLocal()} onChange={(ev) => ev.target.value && setFecha(ev.target.value)} aria-label="Fecha" />
          </div>
          <Boton variante="soft" icono="edit" onClick={() => setManual(true)}>
            Cargar a mano
          </Boton>
        </div>
      </div>

      {aviso && <div className="mt-4"><AvisoOk>{aviso}</AvisoOk></div>}
      <div className="mt-4">
        <ErrorMsg onReintentar={() => void cargar()}>{error}</ErrorMsg>
      </div>

      {!datos && !error && <Cargando />}

      {datos && datos.paraRevisar.length > 0 && (
        <section className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="text-[15px] font-bold text-amber-900">Para revisar · {datos.paraRevisar.length}</h2>
          <p className="mt-0.5 text-[13px] text-amber-900/80">No se rechazaron: tienen una señal rara. Si está todo bien, dalas por buenas.</p>
          <ul className="mt-3 space-y-2">
            {datos.paraRevisar.map((r) => (
              <li key={r.marcaId} className="flex flex-wrap items-center gap-3 rounded-xl bg-white px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold text-texto">
                    {r.nombre} · {r.tipo === "ENTRADA" ? "Entrada" : "Salida"} {hora(r.momento)}
                    {datos.sucursales.length > 1 && <span className="font-normal text-texto-3"> · {r.sucursal}</span>}
                  </p>
                  <p className="text-[13px] text-texto-3">
                    {r.banderas.map((b) => textoBandera(b)).join(" · ")}
                    {r.motivo ? ` · ${r.motivo}` : ""}
                  </p>
                </div>
                {corrige && (
                  <Boton variante="ghost" onClick={() => void darPorBuena(r.marcaId)}>
                    Dar por buena
                  </Boton>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {datos?.sucursales.map((s) => (
        <section key={s.id} className="mt-5 overflow-hidden rounded-2xl border border-borde bg-white">
          <header className="flex items-center justify-between border-b border-borde px-4 py-3">
            <h2 className="text-[15px] font-bold text-texto">{s.nombre}</h2>
            <span className="text-[13px] text-texto-3">
              {s.personas.filter((p) => p.estado !== "SIN_MARCAR").length} marcaron
              {s.personas.some((p) => p.falta) && ` · ${s.personas.filter((p) => p.falta).length} faltan`}
            </span>
          </header>
          {s.personas.length === 0 ? (
            <Vacio icono="clock" titulo="Nadie marcó todavía" texto="Cuando alguien marque con el QR o desde la PC, aparece acá." />
          ) : (
            <>
              <div className="hidden px-4 pt-3 sm:flex">
                <span className="w-48 shrink-0" />
                <div className="relative h-4 flex-1 text-[11px] text-texto-4">
                  {marcas.map((h) => (
                    <span key={h} className="absolute -translate-x-1/2" style={{ left: `${((h - e.desde) / (e.hasta - e.desde)) * 100}%` }}>
                      {String(h).padStart(2, "0")}
                    </span>
                  ))}
                </div>
                <span className="w-44 shrink-0" />
              </div>
              <ul className="divide-y divide-borde">
                {s.personas.map((p) => {
                  const est = estadoDelDia(p);
                  const horario = textoHorario(p.horario);
                  return (
                    <li key={p.personalId} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-0">
                      <div className="w-48 shrink-0">
                        <Link
                          to={rutaAsistenciaDe(p.personalId)}
                          className="block truncate text-[14px] font-semibold text-texto hover:text-primary-700 hover:underline"
                          title="Ver su asistencia día por día"
                        >
                          {p.nombre}
                        </Link>
                        <p className="truncate text-[12px] text-texto-4">
                          {p.tramos.length
                            ? p.tramos
                                .map((t) => `${t.entrada ? hora(t.entrada.momento) : "—"}–${t.salida ? hora(t.salida.momento) : esHoy ? "ahora" : "—"}`)
                                .join(" · ")
                            : (p.cargo ?? "")}
                        </p>
                        {horario && <p className="truncate text-[12px] text-texto-4">Horario {horario}</p>}
                      </div>
                      <div className="relative h-3 flex-1 rounded-full bg-slate-100" aria-hidden="true">
                        {barras(p, e, esHoy ? datos.ahora : null).map((b, i) => (
                          <span key={i} className={`absolute top-0 h-3 rounded-full ${CLASE_COLOR[b.color]}`} style={{ left: `${b.izq}%`, width: `${b.ancho}%` }} />
                        ))}
                        {esHoy && (
                          <span className="absolute -top-1 h-5 w-0.5 bg-texto-3/60" style={{ left: `${posicion(datos.ahora, e)}%` }} />
                        )}
                      </div>
                      <div className="flex w-44 shrink-0 flex-wrap gap-1 sm:justify-end">
                        <span className={`inline-flex rounded-lg px-2 py-0.5 text-[12px] font-semibold ${CHIP[est.tono]}`}>{est.texto}</span>
                        {/* El atraso y la salida antes de hora, sólo con horario cargado (vienen en cero sin él). */}
                        {(p.atrasoMin ?? 0) > 0 && (
                          <span className="inline-flex rounded-lg bg-danger-bg px-2 py-0.5 text-[12px] font-semibold text-danger-text">
                            Atraso {minutos(p.atrasoMin ?? 0)}
                          </span>
                        )}
                        {(p.salidaAntesMin ?? 0) > 0 && (
                          <span className="inline-flex rounded-lg bg-warning-bg px-2 py-0.5 text-[12px] font-semibold text-warning-text">
                            Salió {minutos(p.salidaAntesMin ?? 0)} antes
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      ))}

      {datos && (
        <p className="mt-4 flex flex-wrap gap-4 text-[12px] text-texto-3">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-5 rounded-full bg-primary" />Con QR</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-5 rounded-full bg-primary-700" />Desde la PC</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-5 rounded-full bg-slate-400" />A mano</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-5 rounded-full bg-amber-400" />Para revisar</span>
        </p>
      )}

      <ModalMarcaManual
        abierto={manual}
        conPermiso={corrige}
        onClose={() => setManual(false)}
        onListo={(m) => {
          mostrarAviso(m);
          void cargar();
        }}
      />
    </div>
  );
}
