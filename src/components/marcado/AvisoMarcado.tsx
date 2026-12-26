import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../Icon";
import { useAuth } from "../../store/AuthContext";
import { apiMarcado, equipoGuardado, type MiMarcado, nuevoPedidoId } from "../../lib/marcado/apiMarcado";
import { problemaDe } from "../../lib/marcado/marcar";

const AHORA_NO_KEY = "bamardev_marcado_ahora_no";
/** Cada cuánto se vuelve a mirar si ya marcó (por si marcó desde el celular). */
const CADA_MS = 15 * 60_000;

const hoyLocal = () => new Date().toLocaleDateString("en-CA");

function dijoAhoraNo(): boolean {
  try {
    return localStorage.getItem(AHORA_NO_KEY) === hoyLocal();
  } catch {
    return false;
  }
}

/**
 * La tarjeta de arriba de todas las pantallas (PLAN-MARCADO-QR §0.7 F2 y
 * §0.8): «Te toca marcar tu entrada» con el botón que lo resuelve. En la PC
 * registrada de la recepción marca con un toque («¿Marcamos tu entrada?»); en
 * cualquier otro equipo abre el lector.
 *
 * Sólo para la PRIMERA entrada del día: la salida y la vuelta del almuerzo se
 * marcan desde «Marcar asistencia» o al cerrar la caja, sin un cartel que
 * moleste toda la tarde. «Ahora no» la esconde hasta mañana.
 */
export default function AvisoMarcado() {
  const { puede } = useAuth();
  const habilitado = puede("marcar");
  const [yo, setYo] = useState<MiMarcado | null>(null);
  const [oculto, setOculto] = useState(dijoAhoraNo);
  const [enviando, setEnviando] = useState(false);
  const [hecho, setHecho] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(() => {
    apiMarcado
      .yo()
      .then((r) => {
        if (r.equipoInvalido) equipoGuardado.borrar();
        setYo(r);
      })
      // Sin marcado (o sin red) la tarjeta no aparece: no es para trabar a nadie.
      .catch(() => setYo(null));
  }, []);

  useEffect(() => {
    if (!habilitado || oculto) return;
    cargar();
    const id = setInterval(cargar, CADA_MS);
    return () => clearInterval(id);
  }, [habilitado, oculto, cargar]);

  if (!habilitado || oculto) return null;

  if (hecho) {
    return (
      <div className="flex items-center gap-3 border-b border-borde bg-primary-50 px-4 py-2.5 text-[14px] text-primary-700" role="status">
        <Icon name="checkCirculo" size={18} />
        <span className="flex-1 font-semibold">{hecho}</span>
        <button type="button" onClick={() => setOculto(true)} className="rounded-lg px-2 py-1 text-[13px] hover:bg-primary-100">
          Cerrar
        </button>
      </div>
    );
  }

  if (!yo || yo.toca !== "ENTRADA" || yo.hoy.length > 0) return null;

  const ahoraNo = () => {
    try {
      localStorage.setItem(AHORA_NO_KEY, hoyLocal());
    } catch {
      /* sin almacenamiento: vale hasta recargar */
    }
    setOculto(true);
  };

  const marcarAca = async () => {
    setEnviando(true);
    setError(null);
    try {
      const r = await apiMarcado.marcarDesdeEquipo({ clienteRequestId: nuevoPedidoId() });
      setHecho(`Listo: ${r.mensaje}`);
    } catch (e) {
      setError(problemaDe(e).texto);
    } finally {
      setEnviando(false);
    }
  };

  const nombre = yo.nombre.split(" ")[0];
  return (
    // En el celular, una sola línea de alto: con el ícono y la bajada se comía
    // 150 px arriba de cada pantalla (26-dic).
    <div className="border-b border-borde bg-white px-4 py-2 sm:py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700 sm:flex">
          <Icon name={yo.equipo ? "clock" : "qr"} size={20} />
        </span>
        <div className="min-w-0 flex-1 basis-36 sm:basis-0">
          <p className="text-[14px] font-semibold leading-snug text-texto sm:text-[15px]">
            {yo.equipo ? `Buen día, ${nombre}. ¿Marcamos tu entrada?` : "Te toca marcar tu entrada"}
          </p>
          <p className="hidden text-[13px] text-texto-3 sm:block">
            {yo.equipo ? `Desde ${yo.equipo.nombre}, con un toque.` : "Con el QR de la pantalla de la sucursal."}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={ahoraNo} className="min-h-11 rounded-xl px-3 text-[14px] font-semibold text-texto-3 hover:bg-muted">
            Ahora no
          </button>
          {yo.equipo ? (
            <button
              type="button"
              onClick={() => void marcarAca()}
              disabled={enviando}
              className="min-h-11 rounded-xl bg-primary-boton px-4 text-[14px] font-semibold text-white disabled:opacity-60"
            >
              {enviando ? "Marcando…" : "Marcar mi entrada"}
            </button>
          ) : (
            <Link to="/marcar" className="inline-flex min-h-11 items-center rounded-xl bg-primary-boton px-4 text-[14px] font-semibold text-white">
              Marcar
            </Link>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger-text">
          {error}
        </p>
      )}
    </div>
  );
}
