import { useEffect, useRef, useState } from "react";
import { Icon } from "../../../components/Icon";
import { Input, Modal } from "../../../components/ui";
import { useDialogos } from "../dialogos";
import { useAhora } from "../reloj";
import { mesasEnUso, useBillar } from "../store";
import { BotonB, ErrorAccion, Nota, Rotulo } from "../ui";
import {
  descripcionDeEspera,
  enlaceWhatsapp,
  fotoDeEstados,
  mesasLiberadas,
  mesasParaSentar,
  siguienteParaTipo,
  tiempoDeEspera,
  type Espera,
} from "./ListaEspera.datos";
import { anotarEspera, cerrarEspera, useEspera } from "./storeEspera";

/**
 * Billar · Lista de espera (F). El botón del encabezado, el diálogo y el aviso
 * «se liberó una mesa».
 *
 * No es una reserva: nadie tiene hora ni mesa. Es el orden de llegada para no
 * olvidarse de nadie cuando están todas ocupadas. Sentar a alguien sigue siendo
 * abrir una mesa de siempre (`ModalAbrir`, con el nombre ya puesto): acá sólo se
 * recuerda para quién.
 */

/** «Espera · 3», o «Espera» sin nadie: un cero en un botón se lee como un error. */
export function BotonEspera() {
  const { abrir } = useDialogos();
  const { lista } = useEspera();
  return (
    <BotonB icono="users" className="max-sm:gap-1.5 max-sm:px-3" onClick={() => abrir({ tipo: "espera" })} aria-label={`Lista de espera${lista.length ? `: ${lista.length}` : ""}`}>
      {/* Bajo 400 px sólo el número ("1"): con la palabra el encabezado del tablero se pasaba de ancho y el candado caía a una segunda fila. El aria-label sigue diciendo todo. */}
      <span>
        {lista.length > 0 ? (
          <>
            <span className="max-[400px]:hidden">Espera · </span>
            {lista.length}
          </>
        ) : (
          "Espera"
        )}
      </span>
    </BotonB>
  );
}

/**
 * La nota verde de arriba del tablero cuando una mesa se libera y hay gente
 * esperando. Compara cada tablero con el anterior (el sondeo del billar ya lo
 * trae solo): con el primero no avisa, y si la persona ya fue atendida por
 * otro cajero, el aviso se apaga porque se arma con la lista de ahora.
 */
export function AvisoEspera() {
  const e = useBillar();
  const { lista } = useEspera();
  const { abrir } = useDialogos();
  const [liberada, setLiberada] = useState<number | null>(null);
  const foto = useRef<Record<number, string> | null>(null);
  const mesas = mesasEnUso(e);

  // Depende de `e.mesas` (cambia con cada tablero) y no de `mesas`, que es
  // un arreglo nuevo en cada render y correría esto todo el tiempo.
  useEffect(() => {
    const actuales = mesasEnUso({ mesas: e.mesas } as typeof e);
    const sueltas = mesasLiberadas(foto.current, actuales);
    foto.current = fotoDeEstados(actuales);
    // La última que se liberó es la que se ofrece: las anteriores ya se
    // ofrecieron, y tres notas apiladas serían ruido.
    if (sueltas.length > 0) setLiberada(sueltas[sueltas.length - 1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e.mesas]);

  const mesa = liberada != null ? mesas.find((m) => m.id === liberada && m.estado === "libre") : undefined;
  const sigue = mesa ? siguienteParaTipo(lista, mesa.tipo) : null;
  if (!mesa || !sigue) return null;

  return (
    <Nota tono="verde" icono="users">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-0 flex-1 basis-56">
          Se liberó la <b>Mesa {mesa.id}</b> · Sigue: <b className="break-words">{descripcionDeEspera(sigue)}</b>
        </p>
        <div className="flex items-center gap-2">
          <BotonB
            variante="verde"
            icono="play"
            onClick={() => abrir({ tipo: "abrir", mesaId: mesa.id, espera: { id: sigue.id, nombre: sigue.nombre } })}
          >
            Abrir para {sigue.nombre.split(/\s+/)[0]}
          </BotonB>
          <button
            type="button"
            onClick={() => setLiberada(null)}
            aria-label="Descartar el aviso"
            className="flex h-9 w-9 items-center justify-center rounded-full text-primary-700 hover:bg-primary-100"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      </div>
    </Nota>
  );
}

const TOPE_PERSONAS = 30;

/** El diálogo: el alta arriba (todo vacío) y la lista debajo. */
export function ModalEspera({ onClose }: { onClose: () => void }) {
  const e = useBillar();
  const { lista, error: errorLista } = useEspera();
  const ahora = useAhora();
  const { abrir } = useDialogos();
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [personas, setPersonas] = useState("");
  const [tipo, setTipo] = useState("");
  const [nota, setNota] = useState("");
  const [anotando, setAnotando] = useState(false);
  const [error, setError] = useState("");
  /** Cuál fila está eligiendo mesa. */
  const [eligiendo, setEligiendo] = useState<number | null>(null);
  /** Las filas que están cerrándose: un doble toque no manda dos veces. */
  const [cerrando, setCerrando] = useState<Set<number>>(new Set());
  const mesas = mesasEnUso(e);
  const tipos = Object.values(e.tipos);

  const anotar = async () => {
    if (anotando) return;
    if (!nombre.trim()) {
      setError("Poné el nombre de quien espera.");
      return;
    }
    setAnotando(true);
    setError("");
    try {
      await anotarEspera(
        {
          nombre: nombre.trim(),
          ...(telefono.trim() ? { telefono: telefono.trim() } : {}),
          ...(personas ? { personas: Number(personas) } : {}),
          ...(tipo ? { tipoCodigo: tipo } : {}),
          ...(nota.trim() ? { nota: nota.trim() } : {}),
        },
        e.sucursalId,
      );
      setNombre("");
      setTelefono("");
      setPersonas("");
      setTipo("");
      setNota("");
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "No se pudo anotar. Probá de nuevo.");
    } finally {
      setAnotando(false);
    }
  };

  const seFue = async (f: Espera) => {
    if (cerrando.has(f.id)) return;
    setCerrando((s) => new Set(s).add(f.id));
    setError("");
    try {
      await cerrarEspera(f.id, "SE_FUE", e.sucursalId);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "No se pudo sacar de la lista.");
    } finally {
      setCerrando((s) => {
        const n = new Set(s);
        n.delete(f.id);
        return n;
      });
    }
  };

  const sentar = (f: Espera, mesaId: number) => {
    // Se cierra la lista antes de abrir el diálogo de la mesa: dos hojas una
    // sobre otra tapan el pie de la de abajo (regla del dueño, 20-nov).
    onClose();
    abrir({ tipo: "abrir", mesaId, espera: { id: f.id, nombre: f.nombre } });
  };

  return (
    <Modal
      abierto
      titulo="Lista de espera"
      subtitulo="Quién llegó cuando no había mesa, por orden de llegada."
      onClose={onClose}
      cerrarAlClicAfuera={false}
      ancho="max-w-2xl"
      acciones={<BotonB onClick={onClose}>Cerrar</BotonB>}
    >
      <div className="space-y-5">
        <section aria-label="Anotar a alguien" className="space-y-3">
          <Rotulo icono="plus">Anotar</Rotulo>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block min-w-0">
              <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">Nombre</span>
              <Input value={nombre} maxLength={60} onChange={(ev) => setNombre(ev.target.value)} placeholder="Nombre" />
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">
                Teléfono <span className="font-normal text-texto-4">(para avisarle)</span>
              </span>
              <Input
                type="tel"
                inputMode="tel"
                value={telefono}
                maxLength={20}
                onChange={(ev) => setTelefono(ev.target.value)}
                placeholder="Celular"
              />
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">
                Personas <span className="font-normal text-texto-4">(opcional)</span>
              </span>
              <Input
                inputMode="numeric"
                value={personas}
                onChange={(ev) => {
                  const n = ev.target.value.replace(/\D/g, "").slice(0, 2);
                  setPersonas(n && Number(n) > TOPE_PERSONAS ? String(TOPE_PERSONAS) : n);
                }}
                placeholder="Cuántos son"
              />
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">
                Nota <span className="font-normal text-texto-4">(opcional)</span>
              </span>
              <Input value={nota} maxLength={120} onChange={(ev) => setNota(ev.target.value)} placeholder="Algo que recordar" />
            </label>
          </div>
          {tipos.length > 1 && (
            <div>
              <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">
                Tipo de mesa que prefiere <span className="font-normal text-texto-4">(opcional)</span>
              </span>
              <div role="radiogroup" aria-label="Tipo de mesa" className="flex flex-wrap gap-2">
                {[{ id: "", nombre: "Cualquiera" }, ...tipos].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={tipo === t.id}
                    onClick={() => setTipo(t.id)}
                    className={`min-h-9 max-w-full truncate rounded-full px-3.5 text-[13px] font-semibold ring-1 ring-inset ${
                      tipo === t.id ? "bg-primary-50 text-primary-700 ring-primary-200" : "bg-white text-texto-2 ring-borde hover:bg-muted"
                    }`}
                  >
                    {t.nombre}
                  </button>
                ))}
              </div>
            </div>
          )}
          <BotonB variante="verde" icono="plus" disabled={anotando} onClick={() => void anotar()}>
            {anotando ? "Anotando…" : "Anotar en la espera"}
          </BotonB>
          <ErrorAccion texto={error} />
        </section>

        <section aria-label="Los que esperan" className="space-y-2">
          <Rotulo icono="users" extra={lista.length ? String(lista.length) : undefined}>
            Esperando
          </Rotulo>
          {errorLista && <Nota tono="ambar" icono="alert">{errorLista}</Nota>}
          {lista.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-[13px] text-texto-3">Nadie está esperando.</p>
          ) : (
            <ul className="divide-y divide-borde-soft rounded-xl border border-borde">
              {lista.map((f, i) => {
                const wa = enlaceWhatsapp(f.telefono, f.nombre);
                const { mesas: opciones, preferida } = mesasParaSentar(mesas, f.tipoCodigo);
                const tipoDe = f.tipoCodigo ? (e.tipos[f.tipoCodigo]?.nombre ?? f.tipoCodigo) : null;
                const detalle = [
                  f.personas ? `${f.personas} ${f.personas === 1 ? "persona" : "personas"}` : null,
                  tipoDe ? `Prefiere ${tipoDe}` : null,
                  tiempoDeEspera(new Date(f.creadoEn).getTime(), ahora),
                ].filter(Boolean);
                return (
                  <li key={f.id} className="space-y-2 px-3.5 py-3">
                    <div className="flex items-start gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[12px] font-bold text-texto-2">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-bold text-texto">{f.nombre}</p>
                        <p className="text-[12px] text-texto-3">{detalle.join(" · ")}</p>
                        {f.nota && <p className="break-words text-[12px] italic text-texto-3">{f.nota}</p>}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 pl-10">
                      <BotonB
                        variante="verde"
                        icono="play"
                        disabled={opciones.length === 0}
                        onClick={() => setEligiendo(eligiendo === f.id ? null : f.id)}
                      >
                        Abrir mesa
                      </BotonB>
                      {wa && (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-texto ring-1 ring-inset ring-borde transition-colors hover:bg-muted"
                        >
                          <Icon name="whatsapp" size={16} />
                          WhatsApp
                        </a>
                      )}
                      <BotonB variante="rosa" disabled={cerrando.has(f.id)} onClick={() => void seFue(f)}>
                        Se fue
                      </BotonB>
                    </div>
                    {opciones.length === 0 && <p className="pl-10 text-[12px] text-texto-3">No hay ninguna mesa libre todavía.</p>}
                    {eligiendo === f.id && opciones.length > 0 && (
                      <div className="pl-10">
                        <p className="mb-1.5 text-[12px] text-texto-3">
                          {preferida ? `Mesas libres de ${tipoDe}:` : tipoDe ? `No hay libres de ${tipoDe}. Libres:` : "Mesas libres:"}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {opciones.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => sentar(f, m.id)}
                              className="min-h-9 rounded-full bg-primary-50 px-3.5 text-[13px] font-semibold text-primary-700 ring-1 ring-inset ring-primary-200 hover:bg-primary-100"
                            >
                              Mesa {m.id}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}

