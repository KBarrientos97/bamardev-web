import { useEffect, useState, type CSSProperties } from "react";
import { esCelular, puedeCompartirImagen } from "../../lib/compartirTicket";
import { dibujarPedido, pieDeImagen, type PedidoParaImagen } from "../../lib/pagina/imagenPedido";

/**
 * El último paso del pedido por WhatsApp (8-dic): el cliente ve la imagen de lo
 * que pidió y la manda.
 *
 * WhatsApp no deja que una página abra un chat con una imagen adjunta. En el
 * celular la imagen va por «compartir» (el cliente elige el chat) y queda a mano
 * el enlace que abre el chat del local con el pedido escrito: quien todavía no
 * tiene ese número no lo va a encontrar en la lista. En la compu se copia la
 * imagen y se pega en el chat.
 */

const VERDE = "#0C7A55";

const BOTON: CSSProperties = {
  border: "none",
  borderRadius: 14,
  minHeight: 52,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontWeight: 800,
  fontSize: 16,
  fontFamily: "inherit",
  textDecoration: "none",
  textAlign: "center",
  padding: "0 14px",
  cursor: "pointer",
};
const PRINCIPAL: CSSProperties = { ...BOTON, background: VERDE, color: "#ffffff" };
const SECUNDARIO: CSSProperties = { ...BOTON, background: "#F3F4F6", color: "#111827", fontSize: 15, fontWeight: 700 };

export default function HojaImagenPedido({
  pedido,
  urlChat,
  onCerrar,
}: {
  pedido: PedidoParaImagen;
  /** `wa.me` del local con el pedido escrito: el respaldo que siempre llega. */
  urlChat: string;
  onCerrar: () => void;
}) {
  // undefined = dibujando; null = no se pudo.
  const [imagen, setImagen] = useState<{ archivo: File; url: string } | null | undefined>(undefined);
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    let vigente = true;
    let url = "";
    dibujarPedido(pedido)
      .catch(() => null)
      .then((blob) => {
        if (!vigente) return;
        if (!blob) return setImagen(null);
        url = URL.createObjectURL(blob);
        setImagen({ archivo: new File([blob], "mi-pedido.png", { type: "image/png" }), url });
      });
    return () => {
      vigente = false;
      if (url) URL.revokeObjectURL(url);
    };
    // El pedido no cambia con esta hoja abierta: se dibuja una vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const porCompartir = !!imagen && esCelular() && puedeCompartirImagen() && navigator.canShare({ files: [imagen.archivo] });

  // La imagen ya está dibujada: `share` sale directo del toque (el iPhone lo exige).
  const compartir = async () => {
    if (!imagen) return;
    try {
      await navigator.share({ files: [imagen.archivo], text: pieDeImagen(pedido) });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setAviso("No se pudo compartir. Usá el botón de abajo.");
    }
  };

  const copiar = async () => {
    if (!imagen) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": imagen.archivo })]);
      setAviso("Imagen copiada: pegala en el chat con Ctrl+V.");
    } catch {
      setAviso("No se pudo copiar. Descargala y adjuntala en el chat.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tu pedido en imagen"
      onClick={(e) => e.target === e.currentTarget && onCerrar()}
      style={{ position: "fixed", inset: 0, zIndex: 70, background: "rgba(17,24,39,.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}
    >
      <section style={{ background: "#ffffff", width: "min(440px, 100%)", maxHeight: "96dvh", borderRadius: 20, display: "flex", flexDirection: "column", gap: 10, padding: 16, color: "#1F2937", fontFamily: "Roboto, system-ui, sans-serif" }}>
        <header style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800, flex: 1 }}>Así le llega tu pedido</h2>
          <button type="button" aria-label="Volver al pedido" onClick={onCerrar} style={{ width: 40, height: 40, borderRadius: 999, border: "none", background: "#F3F4F6", fontSize: 22, lineHeight: 1, cursor: "pointer", color: "#374151" }}>
            ×
          </button>
        </header>

        <div style={{ overflowY: "auto", minHeight: 80, flex: 1, border: "1px solid #E5E7EB", borderRadius: 14, background: "#F9FAFB" }}>
          {imagen ? (
            <img src={imagen.url} alt="Imagen de tu pedido" style={{ width: "100%", display: "block" }} />
          ) : (
            <p style={{ margin: 0, padding: 24, textAlign: "center", color: "#6B7280", fontSize: 14 }}>
              {imagen === null ? "No pudimos armar la imagen. Mandá el pedido escrito." : "Armando la imagen…"}
            </p>
          )}
        </div>

        {aviso && (
          <p role="status" style={{ margin: 0, fontSize: 14, fontWeight: 600, textAlign: "center" }}>
            {aviso}
          </p>
        )}

        {porCompartir ? (
          <>
            <button type="button" className="toque" onClick={compartir} style={PRINCIPAL}>
              Enviar imagen por WhatsApp
            </button>
            <a className="toque" href={urlChat} target="_blank" rel="noopener noreferrer" style={SECUNDARIO}>
              ¿No te aparece el chat? Abrirlo acá
            </a>
          </>
        ) : (
          <>
            {imagen && (
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="toque" onClick={copiar} style={{ ...SECUNDARIO, flex: 1 }}>
                  Copiar imagen
                </button>
                <a className="toque" href={imagen.url} download="mi-pedido.png" style={{ ...SECUNDARIO, flex: 1 }}>
                  Descargar
                </a>
              </div>
            )}
            <a className="toque" href={urlChat} target="_blank" rel="noopener noreferrer" style={PRINCIPAL}>
              Abrir WhatsApp
            </a>
          </>
        )}
      </section>
    </div>
  );
}
