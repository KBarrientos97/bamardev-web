import { useEffect, useRef, useState } from "react";
import { Badge, Boton, ErrorMsg, Input } from "../../components/ui";
import { apiWhatsapp, type Ensayo } from "../../lib/chat/apiWhatsapp";

/**
 * "Probar el bot": una charla en la pantalla que responde igual que por
 * WhatsApp, sin mandar nada a nadie. Sirve para ver qué contesta antes de
 * vincular el número.
 */

type Mensaje = { de: "cliente"; texto: string } | ({ de: "bot"; texto: string } & Pick<Ensayo, "via" | "derivar">);

const EJEMPLOS = ["¿A qué hora abren?", "¿Hacen envíos?", "¿Qué me recomiendas?"];
const VIA = { ia: "IA", reglas: "Automática", persona: "Para una persona" } as const;

export default function ProbarAsistente() {
  const [charla, setCharla] = useState(() => crypto.randomUUID());
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState("");
  const [esperando, setEsperando] = useState(false);
  const [error, setError] = useState("");
  const fin = useRef<HTMLDivElement>(null);
  // Una respuesta que llega tarde no entra en una charla nueva.
  const vigente = useRef(charla);
  vigente.current = charla;

  useEffect(() => {
    // Sólo la caja de la charla: la página no se mueve.
    const caja = fin.current?.parentElement;
    if (caja) caja.scrollTop = caja.scrollHeight;
  }, [mensajes, esperando]);

  const preguntar = async (pregunta: string) => {
    const t = pregunta.trim();
    if (!t || esperando) return;
    const historial = mensajes.slice(-12).map((m) => ({ de: m.de, texto: m.texto }));
    setMensajes((m) => [...m, { de: "cliente", texto: t }]);
    setTexto("");
    setError("");
    setEsperando(true);
    try {
      const r = await apiWhatsapp.probar(charla, t, historial);
      if (vigente.current === charla) {
        setMensajes((m) => [...m, { de: "bot", texto: r.respuesta, via: r.via, derivar: r.derivar }]);
      }
    } catch (e) {
      if (vigente.current === charla) setError(e instanceof Error ? e.message : "No se pudo probar");
    } finally {
      if (vigente.current === charla) setEsperando(false);
    }
  };

  const reiniciar = () => {
    setCharla(crypto.randomUUID());
    setMensajes([]);
    setError("");
    setEsperando(false);
  };

  return (
    <section className="card space-y-3 p-4" aria-label="Probar el bot">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-texto">Probar el bot</h2>
          <p className="text-[13px] text-texto-3">Escribile como si fueras un cliente. No se manda nada por WhatsApp.</p>
        </div>
        {mensajes.length > 0 && (
          <Boton variante="ghost" className="!px-3 !py-1.5 text-[13px]" onClick={reiniciar}>
            Nueva charla
          </Boton>
        )}
      </div>

      <div className="flex h-80 flex-col gap-2 overflow-y-auto rounded-xl bg-muted p-3" aria-live="polite">
        {mensajes.length === 0 && (
          <div className="m-auto flex flex-wrap justify-center gap-2">
            {EJEMPLOS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => void preguntar(e)}
                className="rounded-full border border-borde bg-white px-3.5 py-1.5 text-[13px] font-semibold text-texto-2 hover:bg-primary-50"
              >
                {e}
              </button>
            ))}
          </div>
        )}
        {mensajes.map((m, i) =>
          m.de === "cliente" ? (
            <p key={i} className="max-w-[85%] self-end whitespace-pre-line break-words rounded-2xl rounded-br-md bg-primary-boton px-3.5 py-2 text-sm text-white">
              {m.texto}
            </p>
          ) : (
            <div key={i} className="max-w-[85%] space-y-1 self-start">
              <p className="whitespace-pre-line break-words rounded-2xl rounded-bl-md border border-borde bg-white px-3.5 py-2 text-sm text-texto">
                {m.texto}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-texto-3">
                <Badge tono={m.derivar ? "amarillo" : m.via === "ia" ? "verde" : "gris"}>{VIA[m.via]}</Badge>
                {m.derivar && <span>Por WhatsApp, acá el bot se calla y contestás vos.</span>}
              </div>
            </div>
          ),
        )}
        {esperando && <p className="self-start text-sm text-texto-3">Escribiendo…</p>}
        <div ref={fin} />
      </div>

      <ErrorMsg>{error}</ErrorMsg>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void preguntar(texto);
        }}
      >
        <div className="min-w-0 flex-1">
          <Input aria-label="Mensaje de prueba" value={texto} maxLength={500} onChange={(e) => setTexto(e.target.value)} placeholder="Escribí un mensaje" />
        </div>
        <Boton type="submit" disabled={esperando || !texto.trim()}>
          Enviar
        </Boton>
      </form>
    </section>
  );
}
