import { useEffect, useState } from "react";
import { Icon } from "../../../components/Icon";
import { useAviso } from "../../../components/ui";
import { reglasDelClub } from "../../../publico/club/RegistroClub.datos";
import { BotonB, ErrorAccion, Nota } from "../ui";
import { apiClub, type AjustesClub } from "./apiClub";
import { htmlCartelClub, urlRegistroClub } from "./enlaceRegistro.datos";

/**
 * Dentro de la tarjeta del club (Mesas de billar › Tarifas): el enlace para que
 * el cliente se registre solo (Kevin, 21-dic). Se copia, se manda por WhatsApp
 * o se imprime en un cartel con su QR. Generar uno nuevo corta al anterior,
 * como el de la TV del salón.
 *
 * Mira lo GUARDADO del club, no lo que está tecleado: la página del cliente
 * muestra las reglas que rigen, y con el club apagado le dice que todavía no
 * abrió. El backend pide `billar.admin`, igual que la pantalla de Tarifas.
 */
export function EnlaceRegistroClub({ guardado }: { guardado: AjustesClub }) {
  const [token, setToken] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [svg, setSvg] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useAviso(4000);
  const url = token ? urlRegistroClub(window.location.origin, token) : "";

  useEffect(() => {
    if (!guardado.activo) return;
    let vigente = true;
    setCargando(true);
    apiClub
      .enlaceRegistro()
      .then((r) => vigente && setToken(r.token))
      .catch((err) => vigente && setError(err instanceof Error ? err.message : "No se pudo traer el enlace."))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [guardado.activo]);

  useEffect(() => {
    if (!url) {
      setSvg("");
      return;
    }
    let vigente = true;
    // `qrcode` se baja recién acá: no viaja con el resto de Mesas de billar.
    import("../../../lib/pagina/qr")
      .then(({ svgDeQr }) => svgDeQr(url))
      .then((s) => vigente && setSvg(s))
      .catch(() => vigente && setSvg(""));
    return () => {
      vigente = false;
    };
  }, [url]);

  if (!guardado.activo) {
    return (
      <Seccion>
        <p className="text-[13px] text-texto-3">
          Prendé el club y guardalo para tener el enlace con el que tus clientes se anotan solos.
        </p>
      </Seccion>
    );
  }

  const generar = async () => {
    if (trabajando) return;
    setTrabajando(true);
    setError("");
    try {
      const r = await apiClub.nuevoEnlaceRegistro();
      setAviso(token ? "Listo: el enlace y el QR anteriores ya no andan. Imprimí el cartel nuevo." : "Listo: ya podés compartir el enlace o imprimir el cartel.");
      setToken(r.token);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "No se pudo generar el enlace.");
    } finally {
      setTrabajando(false);
      setConfirmando(false);
    }
  };

  const copiar = async () => {
    setError("");
    try {
      await navigator.clipboard.writeText(url);
      setAviso("Enlace copiado.");
    } catch {
      // Sin permiso para el portapapeles: el enlace está a la vista, seleccionable.
      setError("No se pudo copiar solo: seleccioná el enlace y copialo a mano.");
    }
  };

  const imprimir = () => {
    const w = window.open("", "_blank", "width=720,height=900");
    if (!w) {
      setError("El navegador bloqueó la ventana de impresión. Permitila para este sitio e intentá de nuevo.");
      return;
    }
    w.document.write(htmlCartelClub({ reglas: reglasDelClub(guardado), svg, url }));
    w.document.close();
    w.focus();
    w.print();
  };

  return (
    <Seccion>
      <p className="text-[13px] leading-relaxed text-texto-2">
        Pegá el QR en el local o mandá el enlace por WhatsApp: el cliente pone su nombre y su celular y queda en el
        club, sin pasar por la caja. En la lista aparece con «Se registró solo». Las horas se le suman igual que a
        todos: cuando la cajera lo elige al cobrar la mesa.
      </p>
      <div className="mt-3">
        {cargando ? (
          <p className="text-[13px] text-texto-3">Cargando…</p>
        ) : !token ? (
          <BotonB variante="verde" icono="qr" disabled={trabajando} onClick={() => void generar()}>
            {trabajando ? "Generando…" : "Generar el enlace"}
          </BotonB>
        ) : (
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div className="min-w-0 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">Enlace para anotarse</span>
                <input
                  readOnly
                  value={url}
                  onFocus={(ev) => ev.currentTarget.select()}
                  className="h-10 w-full rounded-xl border border-borde bg-muted px-3 font-mono text-[12px] text-texto outline-none focus:border-primary focus:ring-2 focus:ring-primary-100"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <BotonB variante="verde" onClick={() => void copiar()}>
                  Copiar
                </BotonB>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-texto ring-1 ring-inset ring-borde transition-colors hover:bg-muted"
                >
                  <Icon name="arrowUpRight" size={16} />
                  Abrir
                </a>
                <BotonB icono="printer" disabled={!svg} onClick={imprimir}>
                  Imprimir cartel
                </BotonB>
                <BotonB variante="rosa" icono="key" disabled={trabajando} onClick={() => setConfirmando(true)}>
                  Generar uno nuevo
                </BotonB>
              </div>
              {confirmando && (
                <Nota tono="ambar" icono="alert">
                  <p className="font-semibold">El QR y el enlace de ahora van a dejar de andar.</p>
                  <p className="mt-0.5">Vas a tener que imprimir y pegar el cartel nuevo. Usalo si el enlace se filtró.</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <BotonB variante="rosa" className="min-h-9 px-3 text-[13px]" disabled={trabajando} onClick={() => void generar()}>
                      {trabajando ? "Generando…" : "Sí, generar otro"}
                    </BotonB>
                    <BotonB className="min-h-9 px-3 text-[13px]" onClick={() => setConfirmando(false)}>
                      No
                    </BotonB>
                  </div>
                </Nota>
              )}
            </div>
            {svg && (
              <figure className="flex flex-col items-center gap-2 justify-self-center sm:justify-self-end">
                <div
                  role="img"
                  aria-label="Código QR del enlace para anotarse en el club"
                  className="h-36 w-36 rounded-xl border border-borde bg-white p-2"
                  dangerouslySetInnerHTML={{ __html: svg }}
                />
                <figcaption className="max-w-[10rem] text-center text-[11px] text-texto-4">
                  Escanealo para probar cómo lo ve el cliente.
                </figcaption>
              </figure>
            )}
          </div>
        )}
      </div>
      {aviso && (
        <div className="mt-3" role="status">
          <Nota tono="verde" icono="check">
            {aviso}
          </Nota>
        </div>
      )}
      <ErrorAccion texto={error} />
    </Seccion>
  );
}

function Seccion({ children }: { children: React.ReactNode }) {
  return (
    <section className="border-t border-borde-soft pt-4" aria-label="Que se anoten solos">
      <p className="mb-2 text-[14px] font-bold text-texto">Que se anoten solos</p>
      {children}
    </section>
  );
}
