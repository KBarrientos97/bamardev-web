import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import { Badge, Boton, Cargando, Confirmar, ErrorMsg, Input, Vacio } from "../../components/ui";
import { apiWhatsapp, telefono, type VistaWhatsapp } from "../../lib/chat/apiWhatsapp";
import { useApi } from "../../lib/useApi";
import ProbarAsistente from "./ProbarAsistente";

/**
 * "Mi asistente → WhatsApp": probar el bot, vincular el número del negocio,
 * encenderlo y decidir a quién contesta. La conexión es la de "dispositivos
 * vinculados" (no la API oficial): se avisa antes de vincular.
 */

const AREA =
  "w-full rounded-xl border border-borde bg-white px-3.5 py-2.5 text-sm text-texto outline-none focus:border-primary focus:ring-2 focus:ring-primary-100";
const CHICO = "!px-3 !py-1.5 text-[13px]";

const mensaje = (e: unknown) => (e instanceof Error ? e.message : "No se pudo guardar");
const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" });

type Accion = (fn: () => Promise<VistaWhatsapp>) => Promise<boolean>;

function Vinculacion({ d, accion, ocupado }: { d: VistaWhatsapp; accion: Accion; ocupado: boolean }) {
  const [numero, setNumero] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const vinculado = d.estado === "conectado" || d.estado === "reconectando";

  if (vinculado) {
    return (
      <section className="card flex flex-wrap items-center gap-3 p-4" aria-label="Tu número">
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-texto">
            {d.numero ? telefono(d.numero) : "Tu número"}
            <Badge tono={d.estado === "conectado" ? "verde" : "amarillo"}>
              {d.estado === "conectado" ? "Conectado" : "Reconectando"}
            </Badge>
          </h2>
          <p className="text-[13px] text-texto-3">
            {d.estado === "conectado" ? "El bot está leyendo los mensajes de este número." : d.detalle}
          </p>
        </div>
        {d.estado !== "conectado" && (
          <Boton variante="ghost" className={CHICO} disabled={ocupado} onClick={() => void accion(() => apiWhatsapp.vincular(""))}>
            Reconectar
          </Boton>
        )}
        <Boton variante="ghost" className={CHICO} disabled={ocupado} onClick={() => setConfirmar(true)}>
          Desvincular
        </Boton>
        <Confirmar
          abierto={confirmar}
          titulo="Desvincular el número"
          texto="El bot deja de contestar y para volver hay que vincular de nuevo."
          etiquetaOk="Desvincular"
          peligroso
          onCancel={() => setConfirmar(false)}
          onOk={() => {
            setConfirmar(false);
            void accion(apiWhatsapp.desvincular);
          }}
        />
      </section>
    );
  }

  return (
    <section className="card space-y-3 p-4" aria-label="Tu número">
      <h2 className="text-base font-semibold text-texto">Vinculá el WhatsApp del negocio</h2>
      <p className="rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] text-warning-text">
        Se conecta como WhatsApp Web, no es la API oficial: WhatsApp puede bloquear números. El bot sólo responde, nunca
        escribe primero. Usá un número que ya tenga tiempo de uso.
      </p>

      {d.qr ? (
        <div className="flex flex-wrap items-center gap-4">
          <img src={d.qr} width={240} height={240} alt="Código QR para vincular WhatsApp" className="rounded-xl border border-borde bg-white p-2" />
          <ol className="min-w-[220px] flex-1 list-decimal space-y-1.5 pl-5 text-sm text-texto-2">
            <li>Abrí WhatsApp en el celular del negocio.</li>
            <li>Entrá a Dispositivos vinculados y tocá Vincular un dispositivo.</li>
            <li>Apuntá la cámara a este código.</li>
          </ol>
        </div>
      ) : d.codigo ? (
        <div className="space-y-2">
          <p className="text-3xl font-bold tracking-[0.2em] text-texto">{d.codigo}</p>
          <p className="text-sm text-texto-2">
            En el celular del negocio: Dispositivos vinculados → Vincular un dispositivo → «Vincular con el número de
            teléfono», y escribí este código.
          </p>
        </div>
      ) : d.estado === "preparando" ? (
        <Cargando texto="Preparando el código…" />
      ) : (
        d.detalle && d.detalle !== "sin vincular" && <p className="text-sm text-texto-2">{d.detalle}</p>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <Boton disabled={ocupado} onClick={() => void accion(() => apiWhatsapp.vincular(""))}>
          {d.qr ? "Pedir otro QR" : "Vincular con QR"}
        </Boton>
        <span className="self-center text-[13px] text-texto-3">o con el número, si estás en el mismo celular:</span>
        <form
          className="flex min-w-[240px] flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (numero.trim()) void accion(() => apiWhatsapp.vincular(numero.trim()));
          }}
        >
          <div className="min-w-0 flex-1">
            <Input aria-label="Número del negocio" inputMode="tel" placeholder="70012345" value={numero} onChange={(e) => setNumero(e.target.value)} />
          </div>
          <Boton type="submit" variante="ghost" disabled={ocupado || !numero.trim()}>
            Pedir código
          </Boton>
        </form>
      </div>
    </section>
  );
}

function Destinatarios({ d, accion, ocupado }: { d: VistaWhatsapp; accion: Accion; ocupado: boolean }) {
  const [numero, setNumero] = useState("");
  const [aTodos, setATodos] = useState(false);
  return (
    <section className="card space-y-3 p-4" aria-label="A quién le contesta">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-texto">Bot {d.encendido ? "encendido" : "apagado"}</h2>
          <p className="text-[13px] text-texto-3">
            {d.encendido
              ? `Hoy: ${d.hoy} de ${d.tope} respuestas${d.calentando ? " (tope bajo la primera semana)" : ""}.`
              : d.motivoApagado}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={d.encendido}
          aria-label="Bot encendido"
          disabled={ocupado}
          onClick={() => void accion(() => apiWhatsapp.ajustes({ encendido: !d.encendido }))}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${d.encendido ? "bg-primary-boton" : "bg-borde"}`}
        >
          <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${d.encendido ? "translate-x-5" : ""}`} />
        </button>
      </div>

      <div className="space-y-2 border-t border-borde pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-texto">
            {d.aTodos ? "Contesta a todos los que escriban" : "En prueba: contesta sólo a estos números"}
          </h3>
          <Boton
            variante="ghost"
            className={CHICO}
            disabled={ocupado}
            onClick={() => (d.aTodos ? void accion(() => apiWhatsapp.ajustes({ aTodos: false })) : setATodos(true))}
          >
            {d.aTodos ? "Volver a la lista de prueba" : "Contestar a todos"}
          </Boton>
        </div>
        {!d.aTodos && (
          <>
            {!d.permitidos.length && <p className="text-sm text-texto-3">La lista está vacía: por ahora no contesta a nadie.</p>}
            <ul className="space-y-1.5">
              {d.permitidos.map((n) => (
                <li key={n} className="flex items-center justify-between gap-2 rounded-xl border border-borde px-3 py-1.5">
                  <span className="text-sm text-texto">{telefono(n)}</span>
                  <button
                    type="button"
                    aria-label={`Quitar ${telefono(n)}`}
                    onClick={() => void accion(() => apiWhatsapp.quitar(n))}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-texto-3 hover:bg-muted"
                  >
                    <Icon name="x" size={15} />
                  </button>
                </li>
              ))}
            </ul>
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (numero.trim() && (await accion(() => apiWhatsapp.agregar(numero.trim())))) setNumero("");
              }}
            >
              <div className="min-w-0 flex-1">
                <Input aria-label="Número de prueba" inputMode="tel" placeholder="Un número que te va a escribir" value={numero} onChange={(e) => setNumero(e.target.value)} />
              </div>
              <Boton type="submit" disabled={ocupado || !numero.trim()}>
                Agregar
              </Boton>
            </form>
            {d.ignorados.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-texto-3">Escribieron y no están en la lista</p>
                {d.ignorados.map((n) => (
                  <div key={n} className="flex items-center justify-between gap-2">
                    <span className="text-sm text-texto-2">{telefono(n)}</span>
                    <Boton variante="ghost" className={CHICO} onClick={() => void accion(() => apiWhatsapp.agregar(n))}>
                      Agregar
                    </Boton>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      <Confirmar
        abierto={aTodos}
        titulo="Contestar a todos"
        texto="El bot va a responder a cualquiera que escriba a este número, también a tus contactos personales."
        etiquetaOk="Contestar a todos"
        onCancel={() => setATodos(false)}
        onOk={() => {
          setATodos(false);
          void accion(() => apiWhatsapp.ajustes({ aTodos: true }));
        }}
      />
    </section>
  );
}

function Notas({ d, accion, ocupado }: { d: VistaWhatsapp; accion: Accion; ocupado: boolean }) {
  // null = sin tocar: se ve lo guardado y el refresco no pisa lo que se escribe.
  const [notas, setNotas] = useState<string | null>(null);
  return (
    <section className="card space-y-3 p-4" aria-label="Lo que el bot tiene que saber">
      <div>
        <h2 className="text-base font-semibold text-texto">Lo que el bot tiene que saber</h2>
        <p className="text-[13px] text-texto-3">
          Formas de pago, envíos, cambios, parqueo: lo que tu página no dice. Los precios y horarios ya los lee de tus datos.
        </p>
      </div>
      <textarea
        aria-label="Notas para el bot"
        className={AREA}
        rows={5}
        maxLength={4000}
        value={notas ?? d.notas}
        onChange={(e) => setNotas(e.target.value)}
        placeholder="Aceptamos efectivo y QR. Enviamos en la ciudad por Bs 15…"
      />
      <Boton
        disabled={ocupado || notas === null || notas === d.notas}
        onClick={async () => {
          if (notas !== null && (await accion(() => apiWhatsapp.ajustes({ notas })))) setNotas(null);
        }}
      >
        Guardar notas
      </Boton>
    </section>
  );
}

function Actividad({ d, accion }: { d: VistaWhatsapp; accion: Accion }) {
  if (!d.pausas.length && !d.turnos.length) return null;
  return (
    <>
      {d.pausas.length > 0 && (
        <section className="card space-y-2 p-4" aria-label="Chats en silencio">
          <h2 className="text-base font-semibold text-texto">Chats que te tocan a vos</h2>
          {d.pausas.map((p) => (
            <div key={p.chat} className="flex flex-wrap items-center gap-2 rounded-xl border border-borde p-3">
              <div className="min-w-0 flex-1">
                <strong className="block text-sm text-texto">{telefono(p.chat)}</strong>
                <span className="text-xs text-texto-3">
                  {p.motivo} · {p.hasta ? `el bot vuelve a las ${hora(p.hasta)}` : "sin fecha"}
                </span>
              </div>
              <Boton variante="ghost" className={CHICO} onClick={() => void accion(() => apiWhatsapp.reanudar(p.chat))}>
                Que siga el bot
              </Boton>
            </div>
          ))}
        </section>
      )}
      {d.turnos.length > 0 && (
        <section className="card space-y-3 p-4" aria-label="Últimas respuestas">
          <h2 className="text-base font-semibold text-texto">Últimas respuestas</h2>
          {d.turnos.map((t) => (
            <div key={`${t.chat}-${t.hora}`} className="space-y-1 border-t border-borde pt-3 first-of-type:border-0 first-of-type:pt-0">
              <p className="text-xs text-texto-3">
                {telefono(t.chat)} · {hora(t.hora)}
              </p>
              <p className="whitespace-pre-line break-words text-sm font-semibold text-texto">{t.pregunta}</p>
              <p className="whitespace-pre-line break-words text-sm text-texto-2">{t.respuesta}</p>
              {t.motivo && <p className="text-xs text-texto-3">{t.motivo}</p>}
            </div>
          ))}
        </section>
      )}
    </>
  );
}

export default function AsistenteWhatsapp() {
  const datos = useApi(() => apiWhatsapp.ver(), []);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const d = datos.datos;
  const vinculando = d?.disponible && (d.estado === "preparando" || d.estado === "esperando");

  // El QR cambia cada pocos segundos mientras se vincula; después, de a ratos.
  const { recargar } = datos;
  const disponible = d?.disponible;
  useEffect(() => {
    if (!disponible) return;
    const t = window.setInterval(recargar, vinculando ? 3_000 : 15_000);
    return () => window.clearInterval(t);
  }, [disponible, vinculando, recargar]);

  const accion: Accion = async (fn) => {
    setError("");
    setOcupado(true);
    try {
      datos.setDatos(await fn());
      return true;
    } catch (e) {
      setError(mensaje(e));
      return false;
    } finally {
      setOcupado(false);
    }
  };

  if (!d) {
    return datos.cargando ? <Cargando /> : <ErrorMsg onReintentar={datos.recargar}>{datos.error || "No se pudo cargar"}</ErrorMsg>;
  }
  if ("motivo" in d) {
    return (
      <Vacio
        icono="info"
        titulo={d.motivo === "sin_pagina" ? "Primero armá tu página" : "WhatsApp todavía no está disponible"}
        texto={
          d.motivo === "sin_pagina"
            ? "El bot responde con los datos de tu página: publicala y volvé."
            : "Lo estamos habilitando. Probá más adelante."
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {!d.paginaLista && (
        <ErrorMsg>Tu página no está publicada: el bot no puede contestar hasta que la publiques.</ErrorMsg>
      )}
      {!d.conIA && (
        <p className="rounded-xl bg-muted px-3.5 py-2.5 text-[13px] text-texto-2">
          El bot está respondiendo sin inteligencia artificial: sólo lo que encuentra en tus datos.
        </p>
      )}
      <ProbarAsistente />
      <ErrorMsg>{error}</ErrorMsg>
      <Vinculacion d={d} accion={accion} ocupado={ocupado} />
      <Destinatarios d={d} accion={accion} ocupado={ocupado} />
      <Notas d={d} accion={accion} ocupado={ocupado} />
      <Actividad d={d} accion={accion} />
    </div>
  );
}
