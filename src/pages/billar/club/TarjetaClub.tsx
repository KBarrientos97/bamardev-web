import { useEffect, useRef, useState } from "react";
import { Boton, Input } from "../../../components/ui";
import { Casilla, Etiqueta } from "../admin/piezas";
import { ErrorAccion, Nota, Tarjeta } from "../ui";
import { apiClub, type AjustesClub } from "./apiClub";
import { EnlaceRegistroClub } from "./EnlaceRegistroClub";
import { listaDeDias } from "./calculoClub";

const DIAS = [
  { n: 1, t: "L", largo: "lunes" },
  { n: 2, t: "M", largo: "martes" },
  { n: 3, t: "M", largo: "miércoles" },
  { n: 4, t: "J", largo: "jueves" },
  { n: 5, t: "V", largo: "viernes" },
  { n: 6, t: "S", largo: "sábado" },
  { n: 7, t: "D", largo: "domingo" },
];

/** Los números del campo, tecleados como texto: vacío no es 0. */
const aNumero = (s: string) => Number(s.replace(",", "."));

/**
 * Mesas de billar → Tarifas: el Club de jugadores frecuentes. Por cada tantas
 * horas de mesa jugadas (los minutos reales, no los cobrados: Kevin, 13-dic) el cliente gana una recompensa en Bs que se descuenta
 * del TIEMPO de mesa (nunca de las bebidas) los días elegidos. Apagado de
 * fábrica. Guarda con su propio botón: es un ajuste con su ruta y no pasa por el
 * borrador de tarifas, que compara contra lo guardado de las mesas.
 *
 * Como no pasa por el borrador, «Guardar cambios» de la página no lo veía: el
 * probador (12-dic) cambió los ajustes del club, tocó «Guardar cambios» y los
 * perdió sin aviso. Por eso la tarjeta avisa a la página si tiene cambios
 * (`onSucio`), muestra un aviso ámbar mientras los tenga y entrega su guardado
 * (`registrarGuardado`) para que el botón general lo llame después del de
 * tarifas.
 */
export function TarjetaClub({
  onSucio,
  registrarGuardado,
}: {
  onSucio?: (sucio: boolean) => void;
  /** Entrega la función que guarda el club (null al desmontar): devuelve el error, o null si salió bien. */
  registrarGuardado?: (guardar: (() => Promise<string | null>) | null) => void;
} = {}) {
  const [ajustes, setAjustes] = useState<AjustesClub | null>(null);
  // Lo último guardado en el servidor: contra esto se mira si hay cambios.
  const [guardadoClub, setGuardadoClub] = useState<AjustesClub | null>(null);
  const [meta, setMeta] = useState("");
  const [premio, setPremio] = useState("");
  const [vence, setVence] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const poner = (a: AjustesClub) => {
    setAjustes(a);
    setGuardadoClub(a);
    setMeta(String(a.metaHoras));
    setPremio(String(a.premioBs));
    setVence(a.venceDias == null ? "" : String(a.venceDias));
  };

  useEffect(() => {
    apiClub
      .ajustes()
      .then(poner)
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo traer el Club."));
  }, []);

  const metaN = aNumero(meta);
  const premioN = aNumero(premio);
  const venceN = vence.trim() === "" ? null : Math.round(aNumero(vence));
  const valido =
    ajustes != null &&
    metaN >= 1 &&
    Number.isFinite(metaN) &&
    premioN > 0 &&
    Number.isFinite(premioN) &&
    ajustes.diasCanje.length > 0;
  const sucio =
    ajustes != null &&
    guardadoClub != null &&
    (ajustes.activo !== guardadoClub.activo ||
      metaN !== guardadoClub.metaHoras ||
      premioN !== guardadoClub.premioBs ||
      venceN !== (guardadoClub.venceDias ?? null) ||
      [...ajustes.diasCanje].sort().join() !== [...guardadoClub.diasCanje].sort().join());

  const guardar = async (): Promise<string | null> => {
    if (!ajustes || guardando) return null;
    if (!valido) return "Revisá los ajustes del club: horas, recompensa y al menos un día de canje.";
    setGuardando(true);
    setError("");
    setOk(false);
    try {
      poner(
        await apiClub.guardarAjustes({
          activo: ajustes.activo,
          metaHoras: metaN,
          premioBs: premioN,
          diasCanje: ajustes.diasCanje,
          venceDias: venceN,
        }),
      );
      setOk(true);
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "No se pudo guardar.";
      setError(msg);
      return msg;
    } finally {
      setGuardando(false);
    }
  };

  // La página siempre llama a la última versión (con lo que hay tecleado ahora).
  const guardarRef = useRef(guardar);
  guardarRef.current = guardar;
  useEffect(() => {
    onSucio?.(sucio);
  }, [sucio, onSucio]);
  useEffect(() => {
    registrarGuardado?.(() => guardarRef.current());
    return () => registrarGuardado?.(null);
  }, [registrarGuardado]);

  if (!ajustes) {
    return (
      <Tarjeta icono="userHeart" titulo="Club de jugadores">
        {error ? <ErrorAccion texto={error} /> : <p className="text-sm text-texto-3">Cargando…</p>}
      </Tarjeta>
    );
  }

  return (
    <Tarjeta icono="userHeart" titulo="Club de jugadores" extra={ajustes.activo ? "Prendido" : "Apagado"}>
      <div className="space-y-4">
        <Casilla
          marcada={ajustes.activo}
          onCambiar={(v) => setAjustes({ ...ajustes, activo: v })}
          ayuda="Con el club apagado nadie acumula horas ni canjea; lo acumulado se conserva."
        >
          Prender el club
        </Casilla>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Etiqueta>Horas por recompensa</Etiqueta>
            <Input aria-label="Horas por recompensa" type="number" value={meta} onChange={(e) => setMeta(e.target.value)} />
          </div>
          <div>
            <Etiqueta>Recompensa (Bs)</Etiqueta>
            <Input aria-label="Recompensa en Bs" type="number" value={premio} onChange={(e) => setPremio(e.target.value)} />
          </div>
          <div>
            <Etiqueta>Vence a los (días)</Etiqueta>
            <Input
              aria-label="Días para que venza"
              type="number"
              placeholder="No vence"
              value={vence}
              onChange={(e) => setVence(e.target.value)}
            />
          </div>
        </div>
        <div>
          <Etiqueta>Se canjea los</Etiqueta>
          <div className="flex flex-wrap gap-2">
            {DIAS.map((d) => {
              const on = ajustes.diasCanje.includes(d.n);
              return (
                <button
                  key={d.n}
                  type="button"
                  aria-pressed={on}
                  aria-label={d.largo}
                  onClick={() =>
                    setAjustes({
                      ...ajustes,
                      diasCanje: on ? ajustes.diasCanje.filter((x) => x !== d.n) : [...ajustes.diasCanje, d.n].sort(),
                    })
                  }
                  className={`h-10 w-10 rounded-full text-[13px] font-bold ${
                    on ? "bg-primary-boton text-white" : "bg-white text-texto-2 ring-1 ring-inset ring-borde"
                  }`}
                >
                  {d.t}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-texto-4">
            {ajustes.diasCanje.length > 0
              ? `Las recompensas se usan ${listaDeDias(ajustes.diasCanje)}.`
              : "Elegí al menos un día."}
          </p>
        </div>
        <Nota tono="gris">
          Se suman los minutos jugados de verdad, no los cobrados: si jugó 38 min y se le cobraron 45, suma 38. La
          recompensa es un descuento del tiempo de mesa: no es plata, no se usa en bebidas y no se suma a una promo.
          Cada una se usa una sola vez.
        </Nota>
        {sucio && (
          <Nota tono="ambar" icono="alert">
            Cambios del club sin guardar: tocá «Guardar el club».
          </Nota>
        )}
        <ErrorAccion texto={error} />
        <div className="flex items-center justify-end gap-3">
          {ok && !sucio && <span className="text-[13px] font-semibold text-primary-700">Guardado</span>}
          <Boton disabled={!valido || guardando} onClick={() => void guardar()}>
            Guardar el club
          </Boton>
        </div>
        {guardadoClub && <EnlaceRegistroClub guardado={guardadoClub} />}
      </div>
    </Tarjeta>
  );
}
