import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Boton } from "../../components/ui";
import { enviarPorWhatsapp } from "../../lib/compartirTicket";
import { enlaceDeChat } from "../../lib/pasteleria/reglas";
import type { PedidoEncargo } from "../../lib/pasteleria/tipos";
import ComprobantePedido from "./ComprobantePedido";

/**
 * El botón de WhatsApp de un pedido: manda la IMAGEN del comprobante, nunca un
 * texto (3-dic). En el celular sale el diálogo de compartir con la imagen; en
 * la compu `wa.me` no puede adjuntar archivos, así que se abre el chat y la
 * imagen se descarga para arrastrarla.
 */
export default function EnviarComprobante({
  pedido,
  negocio,
  etiqueta,
  variante,
  className,
}: {
  pedido: PedidoEncargo;
  negocio: string;
  etiqueta: string;
  variante?: "soft";
  className?: string;
}) {
  const hoja = useRef<HTMLDivElement>(null);
  const [armando, setArmando] = useState(false);
  const [aviso, setAviso] = useState("");

  if (!pedido.whatsapp) return null;
  const chat = enlaceDeChat(pedido.whatsapp);

  async function enviar() {
    setAviso("");
    // El comprobante se dibuja recién ahora y en el mismo clic: la ventana del
    // chat tiene que abrirse mientras dura el gesto o el navegador la frena.
    flushSync(() => setArmando(true));
    const nodo = hoja.current?.firstElementChild as HTMLElement | null;
    if (!nodo) return setArmando(false);
    const res = await enviarPorWhatsapp(nodo, `pedido_${pedido.codigo}`, "", chat);
    setArmando(false);
    if (res.ok || res.motivo === "cancelado") return;
    setAviso(
      res.motivo === "no_soportado"
        ? "La imagen del comprobante se descargó: arrastrala al chat de WhatsApp."
        : "No se pudo armar la imagen del comprobante. Probá de nuevo.",
    );
  }

  return (
    <>
      <Boton icono="whatsapp" variante={variante} className={className} disabled={armando} onClick={() => void enviar()}>
        {etiqueta}
      </Boton>
      {aviso && (
        <p role="status" className="w-full text-[13px] font-semibold text-texto-2">
          {aviso}
        </p>
      )}
      {armando && (
        <div aria-hidden="true" className="pointer-events-none fixed -left-[10000px] top-0 w-[320px] print:hidden">
          <div ref={hoja}>
            <ComprobantePedido pedido={pedido} negocio={negocio} papel="imagen" />
          </div>
        </div>
      )}
    </>
  );
}
