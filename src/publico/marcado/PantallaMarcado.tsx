import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { aplicarTema } from "../../lib/temas";
import { equipoGuardado } from "../../lib/marcado/apiMarcado";
import { useAlDia, useMantenerEncendida, usePantallaCompleta } from "../tv/pantalla";
import {
  CODIGOS_FIN,
  ErrorPantalla,
  type EstadoPantalla,
  nuevas,
  pedirEstado,
  qrVigente,
} from "./apiPantalla";

/** Cada cuánto pregunta (§5.2): con el siguiente QR en mano alcanza de sobra. */
const CADA_MS = 5_000;
/** Cuánto queda el cartel «✓ Juan Pérez · Entrada 08:01» (M5). */
const CARTEL_MS = 5_000;
/** Sin respuesta en este rato, se avisa que no hay conexión. */
const SIN_RED_MS = 15_000;

const horaDe = (d: Date) =>
  d.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", hour12: false });

/**
 * La pantalla de marcado de la sucursal (`/pantalla-marcado`): el QR que
 * cambia cada 30 s, el reloj, la cuenta regresiva y la confirmación pública
 * de cada marca. Sin menú ni nada que tocar: se explica sola (F7).
 *
 * Es parte de BamarDev y usa el color del negocio (§0.9): el tema llega en el
 * estado (no hay sesión de la que sacarlo) y el fondo oscuro sale de la barra
 * del tema. El QR, siempre negro sobre blanco.
 */
export default function PantallaMarcado() {
  useMantenerEncendida();
  useAlDia();
  const completa = usePantallaCompleta();
  const [credencial] = useState(() => equipoGuardado.leer()?.credencial ?? null);
  const [estado, setEstado] = useState<EstadoPantalla | null>(null);
  const [desfase, setDesfase] = useState(0);
  const [fin, setFin] = useState<string | null>(null);
  const [sinRed, setSinRed] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  const [cartel, setCartel] = useState<{ nombre: string; tipo: string; hora: string } | null>(null);
  const [svg, setSvg] = useState("");
  const vistas = useRef<Set<number> | null>(null);
  const cola = useRef<{ nombre: string; tipo: string; hora: string }[]>([]);
  const ultimaRespuesta = useRef(Date.now());

  // Preguntar cada 5 s.
  useEffect(() => {
    if (!credencial) return;
    let vivo = true;
    const preguntar = async () => {
      try {
        const e = await pedirEstado(credencial);
        if (!vivo) return;
        ultimaRespuesta.current = Date.now();
        setSinRed(false);
        setDesfase(e.ahora - Date.now());
        setEstado(e);
        aplicarTema(e.negocio);
        if (vistas.current == null) {
          // Lo de antes de prender la pantalla no se anuncia.
          vistas.current = new Set(e.recientes.map((r) => r.id));
        } else {
          for (const r of nuevas(e.recientes, vistas.current)) {
            vistas.current.add(r.id);
            cola.current.push({
              nombre: r.nombre,
              tipo: r.tipo === "ENTRADA" ? "Entrada" : "Salida",
              hora: horaDe(new Date(r.momento)),
            });
          }
        }
      } catch (err) {
        if (!vivo) return;
        if (err instanceof ErrorPantalla && err.codigo && CODIGOS_FIN.includes(err.codigo)) {
          if (err.codigo === "EQUIPO_INVALIDO") equipoGuardado.borrar();
          setFin(err.message);
          return;
        }
        if (Date.now() - ultimaRespuesta.current > SIN_RED_MS) setSinRed(true);
      }
    };
    void preguntar();
    const id = setInterval(() => void preguntar(), CADA_MS);
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, [credencial]);

  // El reloj y la cuenta regresiva, cuatro veces por segundo.
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  // Un cartel por vez, 5 s cada uno.
  useEffect(() => {
    if (cartel || !cola.current.length) return;
    setCartel(cola.current.shift()!);
  }, [cartel, ahora]);
  useEffect(() => {
    if (!cartel) return;
    const id = setTimeout(() => setCartel(null), CARTEL_MS);
    return () => clearTimeout(id);
  }, [cartel]);

  const vigente = estado ? qrVigente(estado, ahora, desfase) : null;
  const texto = vigente?.qr ?? null;
  useEffect(() => {
    if (!texto) return;
    let vivo = true;
    void QRCode.toString(texto, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 0,
      color: { dark: "#000000", light: "#ffffff" },
    }).then((s) => {
      if (vivo) setSvg(s.replace("<svg ", '<svg width="100%" height="100%" '));
    });
    return () => {
      vivo = false;
    };
  }, [texto]);

  const fondo = { background: "color-mix(in srgb, var(--color-barra) 45%, black)" };

  if (!credencial || fin) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6 text-center text-white" style={fondo}>
        <div className="max-w-md">
          <h1 className="text-2xl font-bold">{fin ? "Esta pantalla ya no muestra el QR" : "Esta pantalla no está registrada"}</h1>
          <p className="mt-3 text-[15px] text-white/75">
            {fin ??
              "Para usarla como pantalla de marcado, entrá con el usuario del dueño, abrí Configuración → Marcado de asistencia y tocá «Registrar este equipo»."}
          </p>
          <a
            href="/"
            className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-white px-5 text-[15px] font-semibold text-slate-900"
          >
            Iniciar sesión
          </a>
        </div>
      </div>
    );
  }

  const segundos = vigente ? Math.ceil(vigente.restanMs / 1000) : 0;
  const avance = vigente ? vigente.restanMs / vigente.totalMs : 0;
  const reloj = new Date(ahora + desfase);

  return (
    <div
      className="relative flex min-h-dvh flex-col overflow-hidden text-white lg:flex-row"
      style={{
        ...fondo,
        backgroundImage: "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1.4px)",
        backgroundSize: "22px 22px",
      }}
    >
      <section className="flex flex-1 flex-col justify-between gap-8 p-6 sm:p-10 lg:p-14">
        <div>
          <p className="text-[15px] font-medium text-white/70">{estado?.negocio.nombre}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{estado?.sucursal ?? "…"}</h1>
        </div>
        <div>
          <p className="text-[64px] font-bold leading-none tabular-nums tracking-tight sm:text-[96px]">
            {horaDe(reloj)}
          </p>
          <p className="mt-3 text-lg text-white/75 first-letter:uppercase">
            {reloj.toLocaleDateString("es-BO", { weekday: "long", day: "numeric", month: "long" })}
          </p>
        </div>
        <ol className="space-y-3 text-[17px] text-white/90">
          <li className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-bold">1</span>
            Abrí la app BamarDev en tu celular
          </li>
          <li className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-bold">2</span>
            Tocá «Marcar asistencia» y apuntá a este QR
          </li>
        </ol>
      </section>

      <section className="flex flex-1 flex-col items-center justify-center gap-5 p-6 sm:p-10">
        <div className="w-full max-w-[420px] rounded-[28px] bg-white p-6 text-slate-900 shadow-2xl sm:p-8">
          <div className="aspect-square w-full" aria-label="QR de marcado de asistencia" role="img">
            {vigente && svg ? (
              <div className="h-full w-full" dangerouslySetInnerHTML={{ __html: svg }} />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-center text-[15px] text-slate-500">
                {sinRed ? "Sin conexión" : "Preparando el QR…"}
              </div>
            )}
          </div>
          <div className="mt-5" aria-live="off">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-primary-boton transition-[width] duration-200 ease-linear"
                style={{ width: `${Math.max(0, Math.min(1, avance)) * 100}%` }}
              />
            </div>
            <p className="mt-2 text-center text-sm text-slate-500 tabular-nums">
              {vigente ? `Cambia en ${segundos} s` : "Esperando conexión"}
            </p>
          </div>
        </div>
        {sinRed && (
          <p role="alert" className="max-w-[420px] rounded-xl bg-warning-bg px-4 py-3 text-center text-[15px] font-medium text-warning-text">
            Sin conexión. Si no podés marcar, avisale a la recepción: te cargan la marca con el PIN del encargado.
          </p>
        )}
        {completa.disponible && !completa.activa && (
          <button
            type="button"
            onClick={completa.pedir}
            className="min-h-11 rounded-xl border border-white/25 px-4 text-sm text-white/80 hover:bg-white/10"
          >
            Pantalla completa
          </button>
        )}
      </section>

      {cartel && (
        // Del lado del reloj y nunca encima del QR: a las 8:00 hay fila, y
        // el que sigue tiene que poder escanear mientras se ve el cartel.
        <div
          className="absolute inset-x-0 top-0 z-10 flex p-4 sm:p-6 lg:bottom-0 lg:right-1/2 lg:top-auto lg:p-14"
          role="status"
          aria-live="polite"
        >
          <div className="flex w-full max-w-xl items-center gap-5 rounded-[28px] bg-white px-8 py-7 text-slate-900 shadow-2xl">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary-boton text-white">
              <svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </div>
            <div className="min-w-0">
              <p className="truncate text-2xl font-bold">{cartel.nombre}</p>
              <p className="mt-1 text-xl text-slate-600">
                {cartel.tipo} {cartel.hora}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
