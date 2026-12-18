import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../../components/Icon";
import ModalMarcaManual from "../../components/marcado/ModalMarcaManual";
import { useAuth } from "../../store/AuthContext";
import {
  apiMarcado,
  duracion,
  equipoGuardado,
  hora,
  type Marcado,
  type MiMarcado,
  nuevoPedidoId,
  type Ubicacion,
} from "../../lib/marcado/apiMarcado";
import { problemaDe, textoQueToca, type Problema } from "../../lib/marcado/marcar";
import { useLectorQr } from "../../lib/marcado/useLectorQr";
import { conTope, explicacionUbicacion, hayUbicacion, pedirUbicacion } from "../../lib/marcado/ubicacion";
import { esSoloMarca } from "../../lib/permisos";

type Fase = "inicio" | "explicacion" | "escaneando" | "enviando" | "listo" | "problema";

function saludo(d: Date): string {
  const h = d.getHours();
  return h < 12 ? "Buen día" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

const nombreTipo = (t: string) => (t === "ENTRADA" ? "Entrada" : "Salida");

/**
 * «Marcar asistencia» (`/marcar`, PLAN-MARCADO-QR M4): el empleado, con su
 * sesión de siempre, apunta el lector de la app al QR de la pantalla y queda
 * marcado. Escanear es marcar (F1): no hay botón de confirmar. Qué toca lo
 * decide el servidor; acá sólo se muestra.
 *
 * En la PC registrada de la recepción (§0.8) el botón grande marca con un
 * toque, sin escanear.
 *
 * Con el QR va también dónde estaba el celular (17-dic-2026): se pide al
 * abrir el lector, así el GPS trabaja mientras la persona apunta, y al leer
 * se espera poco. Sin permiso o sin señal se marca igual.
 *
 * Quien sólo marca (el rol «Empleado», sin ningún permiso) entra directo acá
 * y no tiene otra pantalla a la que volver: en vez de «Volver», «Salir».
 */
export default function Marcar() {
  const navigate = useNavigate();
  const { usuario, logout } = useAuth();
  const soloMarca = esSoloMarca(usuario?.permisos);
  const [yo, setYo] = useState<MiMarcado | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [fase, setFase] = useState<Fase>("inicio");
  const [listo, setListo] = useState<Marcado | null>(null);
  const [problema, setProblema] = useState<Problema | null>(null);
  const [manual, setManual] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const pedido = useRef(nuevoPedidoId());
  const ultimoQr = useRef<string | null>(null);
  const ubicacion = useRef<Promise<Ubicacion | null> | null>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await apiMarcado.yo();
      if (r.equipoInvalido) equipoGuardado.borrar();
      setYo(r);
      setErrorCarga(null);
    } catch (e) {
      setErrorCarga(problemaDe(e).texto);
    }
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const enviar = useCallback(
    async (como: { qr?: string; confirmarSalida?: boolean }) => {
      setFase("enviando");
      try {
        const r = como.qr
          ? await apiMarcado.marcarConQr({
              qr: como.qr,
              clienteRequestId: pedido.current,
              confirmarSalida: como.confirmarSalida,
              ubicacion: await conTope(ubicacion.current ?? pedirUbicacion()),
            })
          : await apiMarcado.marcarDesdeEquipo({
              clienteRequestId: pedido.current,
              confirmarSalida: como.confirmarSalida,
            });
        navigator.vibrate?.(80);
        pedido.current = nuevoPedidoId();
        setListo(r);
        setFase("listo");
        void cargar();
      } catch (e) {
        const p = problemaDe(e);
        // La pregunta del doble escaneo no marcó nada: el «Sí» repite el mismo pedido.
        if (p.accion !== "CONFIRMAR") pedido.current = nuevoPedidoId();
        setProblema(p);
        setFase("problema");
      }
    },
    [cargar],
  );

  /** Abre el lector y, a la par, pide la ubicación. */
  const escanear = useCallback(() => {
    ubicacion.current = pedirUbicacion();
    setFase("escaneando");
  }, []);
  /** La primera vez, antes del cartel del navegador, se explica para qué. */
  const empezar = useCallback(() => {
    if (hayUbicacion() && !explicacionUbicacion.vista()) setFase("explicacion");
    else escanear();
  }, [escanear]);

  const { error: errorCamara, otroQr } = useLectorQr(video, fase === "escaneando", (qr) => {
    ultimoQr.current = qr;
    void enviar({ qr });
  });

  const nombre = (yo?.nombre ?? usuario?.nombre ?? "").split(" ")[0];
  const ahora = new Date();

  if (fase === "escaneando" || fase === "enviando") {
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
        <video ref={video} className="absolute inset-0 h-full w-full object-cover" muted playsInline />
        <div className="relative flex items-center justify-between p-4">
          <button
            type="button"
            onClick={() => setFase("inicio")}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45"
            aria-label="Cerrar el lector"
          >
            <Icon name="x" size={22} />
          </button>
          <span className="rounded-full bg-black/45 px-3 py-1.5 text-sm">Marcar asistencia</span>
          <span className="w-11" />
        </div>
        <div className="relative flex flex-1 items-center justify-center">
          <div className="aspect-square w-[72vw] max-w-[320px] rounded-[28px] border-4 border-white/90 shadow-[0_0_0_100vmax_rgba(0,0,0,0.45)]" />
        </div>
        <div className="relative p-6 pb-10 text-center">
          {fase === "enviando" ? (
            <p className="text-lg font-semibold">Marcando…</p>
          ) : errorCamara ? (
            <p role="alert" className="mx-auto max-w-sm rounded-2xl bg-white px-4 py-3 text-[15px] text-slate-900">
              {errorCamara}
            </p>
          ) : (
            <>
              <p className="text-lg font-semibold">Apuntá al QR de la pantalla</p>
              <p className="mt-1 text-sm text-white/75">
                {otroQr ? "Ese no es el QR de marcado: buscá el que cambia cada 30 segundos." : "Se marca solo apenas lo lee."}
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-fondo text-texto">
      <header className="shrink-0 bg-barra px-4 pb-20 pt-3 text-white">
        <div className="flex items-center justify-between">
          {soloMarca ? (
            <span className="w-11" />
          ) : (
            <button
              type="button"
              onClick={() => navigate("/")}
              className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10"
              aria-label="Volver"
            >
              <Icon name="arrowLeft" size={22} />
            </button>
          )}
          <span className="text-[15px] font-medium text-barra-texto-2">Marcar asistencia</span>
          {soloMarca ? (
            <button
              type="button"
              onClick={logout}
              className="-mr-2 flex h-11 items-center gap-1.5 rounded-full px-3 text-[14px] font-medium hover:bg-white/10"
            >
              <Icon name="logout" size={18} />
              Salir
            </button>
          ) : (
            <span className="w-11" />
          )}
        </div>
        <div className="mt-4 px-1">
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">
            {saludo(ahora)}
            {nombre ? `, ${nombre}` : ""}
          </h1>
          <p className="mt-1 text-[15px] text-barra-texto-2 first-letter:uppercase">
            {ahora.toLocaleDateString("es-BO", { weekday: "long", day: "numeric", month: "long" })}
          </p>
        </div>
      </header>

      <main className="mx-auto -mt-14 w-full max-w-md flex-1 px-4 pb-10">
        {fase === "listo" && listo ? (
          <Listo marcado={listo} onVolver={() => setFase("inicio")} />
        ) : fase === "explicacion" ? (
          <ExplicacionUbicacion
            onSeguir={() => {
              explicacionUbicacion.marcarVista();
              escanear();
            }}
            onVolver={() => setFase("inicio")}
          />
        ) : fase === "problema" && problema ? (
          <TarjetaProblema
            problema={problema}
            onEscanear={escanear}
            onConfirmar={() => void enviar({ qr: ultimoQr.current ?? undefined, confirmarSalida: true })}
            onVolver={() => {
              setFase("inicio");
              void cargar();
            }}
            conEquipo={!!yo?.equipo}
            onReintentar={() => (yo?.equipo ? void enviar({}) : escanear())}
          />
        ) : (
          <div className="rounded-3xl bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.06),0_14px_36px_rgba(15,23,42,0.12)]">
            {errorCarga ? (
              <p role="alert" className="text-[15px] text-danger-text">
                {errorCarga}
              </p>
            ) : !yo ? (
              <p className="text-[15px] text-texto-3">Cargando…</p>
            ) : (
              <>
                <p className="text-xs font-bold uppercase tracking-wider text-primary-700">
                  {yo.equipo ? yo.equipo.nombre : "Con el QR de la pantalla"}
                </p>
                <h2 className="mt-1 text-[22px] font-bold tracking-tight">{textoQueToca(yo.toca, yo.hoy.length > 0)}</h2>
                {yo.yaMarco && (
                  <p className="mt-1 text-[15px] text-texto-3">
                    Tu {yo.yaMarco.tipo === "ENTRADA" ? "entrada" : "salida"} quedó a las {hora(yo.yaMarco.momento)}.
                  </p>
                )}
                {yo.toca && (
                  <div className="mt-5 flex flex-col gap-2.5">
                    {yo.equipo && (
                      <button
                        type="button"
                        onClick={() => void enviar({})}
                        className="flex min-h-[58px] items-center justify-center gap-2.5 rounded-2xl bg-primary-boton text-[18px] font-semibold text-white shadow-lg active:scale-[0.98]"
                      >
                        <Icon name="check" size={22} />
                        Marcar mi {yo.toca === "ENTRADA" ? "entrada" : "salida"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={empezar}
                      className={
                        yo.equipo
                          ? "flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-borde text-[15px] font-semibold text-texto-2"
                          : "flex min-h-[58px] items-center justify-center gap-2.5 rounded-2xl bg-primary-boton text-[18px] font-semibold text-white shadow-lg active:scale-[0.98]"
                      }
                    >
                      <Icon name="qr" size={22} />
                      Escanear el QR
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {yo && yo.hoy.length > 0 && fase !== "problema" && (
          <section className="mt-4 rounded-3xl bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.06)]">
            <div className="flex items-baseline justify-between">
              <h3 className="text-[15px] font-bold">Tu día</h3>
              <span className="text-sm text-texto-3">
                Llevás <strong className="tabular-nums text-texto">{duracion(yo.minutosHoy)}</strong>
              </span>
            </div>
            <ol className="mt-4">
              {yo.hoy.map((m, i) => (
                <li key={m.id} className="flex gap-3.5">
                  <div className="flex w-3.5 flex-col items-center">
                    <span
                      className={`mt-1 h-3 w-3 rounded-full ${m.tipo === "ENTRADA" ? "bg-primary" : "bg-white ring-[3px] ring-inset ring-primary"}`}
                    />
                    {i < yo.hoy.length - 1 && <span className="w-0.5 flex-1 bg-primary-200" />}
                  </div>
                  <div className="flex flex-1 justify-between pb-3.5 text-[16px]">
                    <span>
                      {nombreTipo(m.tipo)}
                      {m.metodo === "MANUAL" && <span className="ml-1.5 text-xs text-texto-4">(a mano)</span>}
                    </span>
                    <span className="font-medium tabular-nums">{hora(m.momento)}</span>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {yo?.equipo ? (
          // En la PC de la recepción: la marca de quien no pudo escanear, con
          // el PIN de un encargado (M8). Nunca un «PIN en la pantalla» (D6).
          <button
            type="button"
            onClick={() => setManual(true)}
            className="mt-5 w-full rounded-2xl border border-dashed border-borde px-4 py-3 text-[14px] font-semibold text-texto-2"
          >
            Cargar la marca de otra persona
          </button>
        ) : (
          <p className="mt-5 flex gap-2 px-2 text-[13px] leading-relaxed text-texto-3">
            <span className="mt-0.5 shrink-0 text-primary-700">
              <Icon name="info" size={16} />
            </span>
            Si tu celular no tiene batería o internet, avisale a la recepción: te cargan la marca con el PIN del encargado.
          </p>
        )}
        {aviso && (
          <p role="status" className="mt-3 rounded-xl bg-primary-50 px-3.5 py-2.5 text-[14px] text-primary-700">
            {aviso}
          </p>
        )}
      </main>
      <ModalMarcaManual
        abierto={manual}
        conPermiso={(usuario?.permisos ?? []).includes("marcado.corregir")}
        onClose={() => setManual(false)}
        onListo={setAviso}
      />
    </div>
  );
}

/**
 * Antes del cartel del navegador, la primera vez: qué se guarda y para qué.
 * Sin esto, un «¿Permitir ubicación?» de golpe en la puerta se lee como que
 * lo están siguiendo.
 */
function ExplicacionUbicacion({ onSeguir, onVolver }: { onSeguir: () => void; onVolver: () => void }) {
  return (
    <div className="rounded-3xl bg-white p-5 shadow-[0_14px_36px_rgba(15,23,42,0.12)]">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50 text-primary-700">
        <Icon name="pin" size={28} />
      </div>
      <h2 className="mt-4 text-[22px] font-bold tracking-tight">Tu ubicación al marcar</h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-texto-2">
        Para marcar guardamos dónde estás; sólo se compara con el local. Tu navegador te va a pedir el permiso.
      </p>
      <p className="mt-2 text-[13px] leading-relaxed text-texto-3">
        Si no lo das, la marca queda igual, pero el encargado la va a ver para revisar.
      </p>
      <div className="mt-5 flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onSeguir}
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-primary-boton text-[17px] font-semibold text-white"
        >
          <Icon name="qr" size={20} />
          Entendido, escanear
        </button>
        <button
          type="button"
          onClick={onVolver}
          className="min-h-12 w-full rounded-2xl border border-borde text-[15px] font-semibold text-texto-2"
        >
          Volver
        </button>
      </div>
    </div>
  );
}

function Listo({ marcado, onVolver }: { marcado: Marcado; onVolver: () => void }) {
  return (
    <div className="flex flex-col items-center rounded-3xl bg-white px-5 py-8 text-center shadow-[0_14px_36px_rgba(15,23,42,0.12)]" role="status">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary-boton text-white">
        <Icon name="check" size={40} />
      </div>
      <h2 className="mt-4 text-[28px] font-bold tabular-nums tracking-tight">{marcado.mensaje}</h2>
      <p className="mt-1 text-[15px] text-texto-3">{marcado.marca.sucursal}</p>
      {marcado.minutosHoy != null && marcado.minutosHoy > 0 && (
        <p className="mt-3 text-[15px] text-texto-2">
          Llevás <strong className="tabular-nums">{duracion(marcado.minutosHoy)}</strong> hoy
        </p>
      )}
      <button
        type="button"
        onClick={onVolver}
        className="mt-6 min-h-12 w-full rounded-2xl bg-primary-50 text-[15px] font-semibold text-primary-700"
      >
        Listo
      </button>
    </div>
  );
}

function TarjetaProblema({
  problema,
  onEscanear,
  onConfirmar,
  onVolver,
  onReintentar,
  conEquipo,
}: {
  problema: Problema;
  onEscanear: () => void;
  onConfirmar: () => void;
  onVolver: () => void;
  onReintentar: () => void;
  conEquipo: boolean;
}) {
  const principal =
    "flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-primary-boton text-[17px] font-semibold text-white";
  const secundario = "min-h-12 w-full rounded-2xl border border-borde text-[15px] font-semibold text-texto-2";
  const aviso = problema.accion === "CONFIRMAR";
  return (
    <div className="rounded-3xl bg-white p-5 shadow-[0_14px_36px_rgba(15,23,42,0.12)]" role="alert">
      <div
        className={`flex h-14 w-14 items-center justify-center rounded-2xl ${aviso ? "bg-primary-50 text-primary-700" : "bg-warning-bg text-warning-text"}`}
      >
        <Icon name={aviso ? "clock" : "alert"} size={28} />
      </div>
      <h2 className="mt-4 text-[22px] font-bold tracking-tight">{problema.titulo}</h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-texto-2">{problema.texto}</p>
      <div className="mt-5 flex flex-col gap-2.5">
        {problema.accion === "CONFIRMAR" && (
          <>
            <button type="button" className={principal} onClick={onConfirmar}>
              Sí, me voy
            </button>
            <button type="button" className={secundario} onClick={onVolver}>
              No, me equivoqué
            </button>
          </>
        )}
        {problema.accion === "ESCANEAR" && (
          <>
            <button type="button" className={principal} onClick={onEscanear}>
              <Icon name="qr" size={20} />
              Escanear de nuevo
            </button>
            <button type="button" className={secundario} onClick={onVolver}>
              Volver
            </button>
          </>
        )}
        {problema.accion === "REINTENTAR" && (
          <>
            <button type="button" className={principal} onClick={onReintentar}>
              {conEquipo ? "Probar de nuevo" : "Escanear de nuevo"}
            </button>
            <button type="button" className={secundario} onClick={onVolver}>
              Volver
            </button>
          </>
        )}
        {problema.accion === "VOLVER" && (
          <button type="button" className={principal} onClick={onVolver}>
            Entendido
          </button>
        )}
      </div>
    </div>
  );
}
