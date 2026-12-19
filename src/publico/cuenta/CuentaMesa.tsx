import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { fijarMoneda, fmtMoney } from "../../lib/format";
import { pedirCuenta, type CuentaMesaApi } from "./apiCuenta";
import {
  cronometro,
  CADA_MS,
  clasificarFalla,
  llaveConForma,
  REINTENTO_MS,
  restanteAhora,
  segundosAhora,
  textoActualizado,
} from "./CuentaMesa.datos";

/**
 * «Mirá tu cuenta» (`/mesa/<llave>`): lo que ve un jugador al escanear el QR
 * de su mesa. Celular primero, sin sesión y sin nada que lleve a la app.
 *
 * Vive fuera del AuthProvider (ver App.tsx), como la TV y la reserva: no lee
 * la sesión guardada en ese navegador y un 401 de acá no puede mandar a nadie
 * al login. El cronómetro corre en el celular desde lo que dijo el servidor y
 * el saldo se refresca cada 20 s.
 */
export default function CuentaMesa() {
  const { llave = "" } = useParams();
  if (!llaveConForma(llave)) return <Mensaje titulo="Esta cuenta no está disponible" texto="El enlace está incompleto. Escaneá de nuevo el QR de la mesa." />;
  return <CuentaConLlave llave={llave} />;
}

function CuentaConLlave({ llave }: { llave: string }) {
  const [datos, setDatos] = useState<CuentaMesaApi | null>(null);
  const [recibidoEn, setRecibidoEn] = useState(0);
  const [fase, setFase] = useState<"cargando" | "lista" | "noDisponible">("cargando");
  const [sinConexion, setSinConexion] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  const traerRef = useRef<() => void>(() => undefined);

  // El reloj de la pantalla: el cronómetro y el «actualizado hace».
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let vivo = true;
    let reloj: ReturnType<typeof setTimeout> | null = null;
    let enCurso: AbortController | null = null;
    const programar = (ms: number) => {
      if (reloj) clearTimeout(reloj);
      reloj = setTimeout(() => void traer(), ms);
    };
    async function traer() {
      if (!vivo) return;
      if (reloj) clearTimeout(reloj);
      reloj = null;
      // Con la pestaña escondida no pregunta: al volver, pregunta enseguida.
      if (document.hidden) return;
      enCurso?.abort();
      const mio = new AbortController();
      enCurso = mio;
      try {
        const r = await pedirCuenta(llave, mio.signal);
        if (!vivo || mio.signal.aborted) return;
        fijarMoneda(r.moneda);
        setDatos(r);
        setRecibidoEn(Date.now());
        setFase("lista");
        setSinConexion(false);
        programar(CADA_MS);
      } catch (err) {
        if (!vivo || mio.signal.aborted) return;
        if (clasificarFalla(err) === "noDisponible") {
          // Se borra lo que había: una cuenta que el negocio apagó no puede
          // seguir a la vista como si estuviera viva.
          setDatos(null);
          setFase("noDisponible");
          return;
        }
        setSinConexion(true);
        programar(REINTENTO_MS);
      }
    }
    traerRef.current = () => void traer();
    const alVolver = () => {
      if (!document.hidden) void traer();
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alVolver);
    void traer();
    return () => {
      vivo = false;
      if (reloj) clearTimeout(reloj);
      enCurso?.abort();
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alVolver);
    };
  }, [llave]);

  useEffect(() => {
    document.title = datos ? `Mesa ${datos.mesa.numero} · ${datos.negocio.nombre}` : "Mirá tu cuenta";
  }, [datos]);

  if (fase === "noDisponible") {
    return <Mensaje titulo="Esta cuenta no está disponible" texto="Pedile al personal que te muestre la cuenta." />;
  }
  if (!datos) {
    return (
      <Pagina>
        <p className="py-16 text-center text-[15px] text-texto-3" role="status">
          {sinConexion ? "No se pudo conectar. Se vuelve a intentar solo…" : "Cargando tu cuenta…"}
        </p>
      </Pagina>
    );
  }

  const { sesion, mesa } = datos;
  return (
    <Pagina>
      <header className="text-center">
        <p className="truncate text-[13px] font-semibold uppercase tracking-wide text-texto-3">{datos.negocio.nombre}</p>
        <h1 className="mt-1 break-words text-2xl font-extrabold text-texto">
          Mesa {mesa.numero} <span className="font-semibold text-texto-3">· {mesa.tipo}</span>
        </h1>
        {mesa.alias && <p className="truncate text-[14px] text-texto-3">{mesa.alias}</p>}
      </header>

      {!sesion ? (
        <div className="mt-8 rounded-2xl bg-primary-50 px-5 py-10 text-center text-primary-700">
          <p className="text-xl font-bold">La mesa está libre</p>
          <p className="mt-1 text-[14px]">
            Ahora no tiene tiempo ni consumo. Cuando empieces a jugar, acá vas a ver cuánto vas pagando.
          </p>
        </div>
      ) : (
        <Cuenta sesion={sesion} recibidoEn={recibidoEn} ahora={ahora} />
      )}

      <footer className="mt-8 text-center text-[12px] text-texto-4" role="status">
        <p>{textoActualizado(recibidoEn, ahora)}</p>
        {sinConexion && (
          <p className="mt-1 font-semibold text-amber-700">
            Sin conexión: lo que ves es lo último que llegó.{" "}
            <button type="button" onClick={() => traerRef.current()} className="underline">
              Reintentar
            </button>
          </p>
        )}
      </footer>
    </Pagina>
  );
}

function Cuenta({
  sesion,
  recibidoEn,
  ahora,
}: {
  sesion: NonNullable<CuentaMesaApi["sesion"]>;
  recibidoEn: number;
  ahora: number;
}) {
  const jugado = segundosAhora({ jugadoSeg: sesion.jugadoSeg, pausada: sesion.pausada, recibidoEn, ahora });
  const restante =
    sesion.modo === "fijo" && sesion.restanteSeg != null
      ? restanteAhora({ restanteSeg: sesion.restanteSeg, pausada: sesion.pausada, recibidoEn, ahora })
      : null;
  return (
    <div className="mt-6 space-y-4">
      <section className="rounded-2xl bg-slate-900 px-5 py-5 text-center text-white" aria-label="Tiempo jugado">
        <p className="text-[12px] font-bold uppercase tracking-wider text-white/70">Tiempo jugado</p>
        <p className="mt-1 text-5xl font-extrabold tabular-nums">{cronometro(jugado)}</p>
        {sesion.pausada && <p className="mt-1 text-[14px] font-semibold text-amber-300">En pausa: el tiempo no corre</p>}
        {restante != null && (
          <p className="mt-1 text-[14px] text-white/85">
            {restante >= 0 ? `Te quedan ${cronometro(restante)}` : `Se cumplió hace ${cronometro(-restante)}`}
          </p>
        )}
      </section>

      <section className="card divide-y divide-borde-soft" aria-label="Detalle de la cuenta">
        <Renglon etiqueta="Tiempo" valor={fmtMoney(sesion.tiempoBs)} />
        {sesion.promo && (
          <p className="px-4 py-2 text-[12px] font-semibold text-primary-700">
            {sesion.promo.nombre}: ya descontamos {fmtMoney(sesion.promo.descuento)}
          </p>
        )}
        {sesion.consumos.map((c, i) => (
          <Renglon
            key={`${c.nombre}-${i}`}
            etiqueta={`${c.cantidad > 1 ? `${c.cantidad} × ` : ""}${c.nombre}`}
            valor={fmtMoney(c.subtotal)}
          />
        ))}
        <Renglon etiqueta="Total" valor={fmtMoney(sesion.total)} fuerte />
        {sesion.pagado > 0.005 && <Renglon etiqueta="Ya pagaste" valor={`− ${fmtMoney(sesion.pagado)}`} />}
      </section>

      <section
        aria-label="Lo que falta pagar"
        className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-center"
      >
        <p className="text-[12px] font-bold uppercase tracking-wider text-amber-800">Falta pagar</p>
        <p className="text-4xl font-extrabold tabular-nums text-amber-900">{fmtMoney(sesion.saldo)}</p>
        <p className="mt-1 text-[12px] text-amber-800">Mientras sigas jugando, el tiempo sigue sumando.</p>
      </section>
    </div>
  );
}

function Renglon({ etiqueta, valor, fuerte = false }: { etiqueta: string; valor: string; fuerte?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-4 py-2.5">
      <span className={`min-w-0 break-words ${fuerte ? "font-bold text-texto" : "text-texto-2"}`}>{etiqueta}</span>
      <span className={`shrink-0 tabular-nums ${fuerte ? "text-lg font-extrabold text-texto" : "font-semibold text-texto"}`}>
        {valor}
      </span>
    </div>
  );
}

function Pagina({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-md bg-fondo px-4 py-8 sm:py-12">
      {children}
    </main>
  );
}

function Mensaje({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <Pagina>
      <div className="mt-16 text-center">
        <h1 className="text-xl font-extrabold text-texto">{titulo}</h1>
        <p className="mt-2 text-[14px] text-texto-3">{texto}</p>
      </div>
    </Pagina>
  );
}
