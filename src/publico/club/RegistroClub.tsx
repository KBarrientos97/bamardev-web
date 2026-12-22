import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { fijarMoneda } from "../../lib/format";
import { anotarme, ErrorClub, verClub, type ClubPublicoApi } from "./apiRegistroClub";
import { faltaParaMandar, llaveConForma, primerNombre, reglasDelClub } from "./RegistroClub.datos";

/**
 * «Sumate al club» (`/club/<llave>`): el cliente del billar se anota solo en
 * el Club de jugadores desde el QR del local (Kevin, 21-dic). Celular primero,
 * sin sesión y sin nada que lleve a la app.
 *
 * Vive fuera del AuthProvider (ver App.tsx), como «Mirá tu cuenta» y la TV: no
 * lee la sesión guardada en ese navegador y un 401 de acá no manda a nadie al
 * login. Entra directo: las horas se suman cuando la cajera lo elige al cobrar.
 */
export default function RegistroClub() {
  const { llave = "" } = useParams();
  if (!llaveConForma(llave)) return <EnlaceRoto />;
  return <ClubConLlave llave={llave} />;
}

function ClubConLlave({ llave }: { llave: string }) {
  const [club, setClub] = useState<ClubPublicoApi | null>(null);
  const [fase, setFase] = useState<"cargando" | "lista" | "roto" | "sinConexion">("cargando");
  const [listo, setListo] = useState<string | null>(null);

  const traer = useCallback(async () => {
    setFase("cargando");
    try {
      const c = await verClub(llave);
      fijarMoneda(c.moneda);
      setClub(c);
      setFase("lista");
    } catch (err) {
      // 404 (y cualquier "no" del enlace): la llave no existe o la cambiaron.
      if (err instanceof ErrorClub && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429) {
        setFase("roto");
      } else setFase("sinConexion");
    }
  }, [llave]);

  useEffect(() => {
    void traer();
  }, [traer]);

  useEffect(() => {
    document.title = club ? `Club de jugadores · ${club.negocio}` : "Club de jugadores";
  }, [club]);

  if (fase === "roto") return <EnlaceRoto />;
  if (fase === "sinConexion") {
    return (
      <Pagina>
        <div className="mt-16 text-center" role="alert">
          <h1 className="text-xl font-extrabold text-texto">No se pudo conectar</h1>
          <p className="mt-2 text-[14px] text-texto-3">Revisá tu internet y probá de nuevo.</p>
          <button type="button" onClick={() => void traer()} className={`${BOTON} mt-6`}>
            Reintentar
          </button>
        </div>
      </Pagina>
    );
  }
  if (!club) {
    return (
      <Pagina>
        <p className="py-16 text-center text-[15px] text-texto-3" role="status">
          Cargando…
        </p>
      </Pagina>
    );
  }
  if (!club.activo) {
    return (
      <Pagina>
        <Cabecera negocio={club.negocio} />
        <div className="mt-8 rounded-2xl bg-primary-50 px-5 py-8 text-center text-primary-700">
          <p className="text-lg font-bold">El club todavía no está abierto</p>
          <p className="mt-1 text-[14px]">Preguntale a la cajera cuándo arranca.</p>
        </div>
      </Pagina>
    );
  }
  return (
    <Pagina>
      <Cabecera negocio={club.negocio} />
      {listo != null ? (
        <Listo nombre={listo} negocio={club.negocio} />
      ) : (
        <>
          <ul className="mt-5 space-y-1.5 rounded-2xl bg-primary-50 px-5 py-4 text-[14px] text-primary-700">
            {reglasDelClub(club).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <Formulario llave={llave} onListo={setListo} />
        </>
      )}
    </Pagina>
  );
}

function Formulario({ llave, onListo }: { llave: string; onListo: (nombre: string) => void }) {
  const [nombre, setNombre] = useState("");
  const [celular, setCelular] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const falta = faltaParaMandar(nombre, celular);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (falta || enviando) return;
    setEnviando(true);
    setError("");
    try {
      const r = await anotarme(llave, { nombre, celular });
      onListo(r.nombre);
    } catch (err) {
      // Lo escrito queda: se corrige el celular o se agrega el apellido y listo.
      setError(err instanceof Error && err.message ? err.message : "No se pudo anotar. Probá de nuevo.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={enviar} className="card mt-5 space-y-4 p-5" noValidate>
      <Campo
        etiqueta="Nombre y apellido"
        valor={nombre}
        onCambio={setNombre}
        autoComplete="name"
        autoCapitalize="words"
        maxLength={120}
      />
      <Campo
        etiqueta="Tu celular"
        valor={celular}
        onCambio={setCelular}
        tipo="tel"
        inputMode="tel"
        autoComplete="tel"
        maxLength={30}
        placeholder="70012345"
      />
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">
          {error}
        </p>
      )}
      <button type="submit" disabled={!!falta || enviando} className={BOTON}>
        {enviando ? "Anotando…" : "Sumarme al club"}
      </button>
      <p className="text-center text-[12px] text-texto-3">
        Tu celular es tu tarjeta del club: cuando juegues, decíselo a la cajera.
      </p>
    </form>
  );
}

function Listo({ nombre, negocio }: { nombre: string; negocio: string }) {
  const saludo = primerNombre(nombre);
  return (
    <div className="mt-8 rounded-2xl bg-primary-50 px-5 py-8 text-center text-primary-700" role="status">
      <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary-boton text-white" aria-hidden>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 12 5 5L20 7" />
        </svg>
      </span>
      <p className="mt-4 text-xl font-extrabold">{saludo ? `¡Listo, ${saludo}!` : "¡Listo!"}</p>
      <p className="mt-1 text-[15px]">Ya estás en el club de jugadores de {negocio}.</p>
      <p className="mt-3 text-[14px]">Cuando juegues, decile tu celular a la cajera para que sume tus horas.</p>
    </div>
  );
}

function Cabecera({ negocio }: { negocio: string }) {
  return (
    <header className="text-center">
      <p className="truncate text-[13px] font-semibold uppercase tracking-wide text-texto-3">{negocio}</p>
      <h1 className="mt-1 text-2xl font-extrabold text-texto">Sumate al club de jugadores</h1>
    </header>
  );
}

const BOTON =
  "flex min-h-12 w-full items-center justify-center rounded-xl bg-primary-boton px-5 text-[15px] font-bold text-white transition-colors hover:bg-primary-boton-hover active:bg-primary-boton-activo disabled:cursor-not-allowed disabled:opacity-60";

function Campo({
  etiqueta,
  valor,
  onCambio,
  tipo = "text",
  ...resto
}: {
  etiqueta: string;
  valor: string;
  onCambio: (v: string) => void;
  tipo?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  return (
    <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-texto-2">
      {etiqueta}
      <input
        {...resto}
        type={tipo}
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        // Con menos de 16 px, el iPhone agranda la página al tocar el campo.
        className="h-12 rounded-xl border border-borde bg-white px-3.5 text-base font-normal text-texto outline-none focus:border-primary"
      />
    </label>
  );
}

function Pagina({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto min-h-dvh w-full max-w-md bg-fondo px-4 py-8 sm:py-12">{children}</main>;
}

function EnlaceRoto() {
  return (
    <Pagina>
      <div className="mt-16 text-center">
        <h1 className="text-xl font-extrabold text-texto">Este enlace ya no anda</h1>
        <p className="mt-2 text-[14px] text-texto-3">Pedile al personal el QR nuevo del club.</p>
      </div>
    </Pagina>
  );
}
