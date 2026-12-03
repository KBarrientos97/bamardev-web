import { fmtFechaHora, fmtMoney, fmtNum } from "../../lib/format";
import { fechaLarga } from "../../lib/pasteleria/fechas";
import type { PedidoEncargo } from "../../lib/pasteleria/tipos";

/**
 * El comprobante del pedido que se lleva el cliente, para imprimir (rollo de
 * 80 mm, como el recibo) o mostrar. El `id="area-impresion"` es lo único que
 * `index.css` deja visible al imprimir: tiene que haber uno solo en la página.
 *
 * Adentro de una hoja (`Modal`) no se puede imprimir: el papel queda anclado a
 * la hoja y sale cortado. Ahí la hoja muestra la vista (`papel="vista"`) y lo
 * que se imprime es una copia en el `<body>` (`papel="copia"`).
 */
export default function ComprobantePedido({
  pedido: p,
  negocio,
  papel,
}: {
  pedido: PedidoEncargo;
  negocio: string;
  /**
   * Sin esto, se ve y es lo que se imprime. «imagen»: el que se manda por
   * WhatsApp, con la cabecera del color del negocio, como el de la app.
   */
  papel?: "vista" | "copia" | "imagen";
}) {
  const imagen = papel === "imagen";
  return (
    <article
      id={papel === "vista" || imagen ? undefined : "area-impresion"}
      aria-label={`Comprobante del pedido ${p.codigo}`}
      // `text-left`: la copia que se manda cuelga de la tarjeta centrada del botón.
      className={`card mx-auto w-full min-w-0 max-w-[320px] p-5 text-left text-[13px] wrap-anywhere print:border-0 print:shadow-none${
        papel === "copia" ? " hidden print:block" : ""
      }`}
    >
      <header className={imagen ? "mb-2 rounded-xl bg-marca px-3 py-3 text-center text-white" : "pb-2 text-center"}>
        <h2 className={`text-base font-bold ${imagen ? "" : "text-texto"}`}>{negocio}</h2>
        <p className={`font-bold ${imagen ? "" : "text-texto"}`}>Pedido {p.codigo}</p>
        <p className={`text-xs ${imagen ? "opacity-90" : "text-texto-3"}`}>{fmtFechaHora(p.creadoEn)}</p>
      </header>
      <dl className="space-y-0.5 border-t border-dashed border-borde py-2 text-xs">
        <Dato etiqueta="Cliente:" valor={p.clienteNombre} />
        {p.clienteTelefono && <Dato etiqueta="Celular:" valor={p.clienteTelefono} />}
        <Dato etiqueta="Entrega:" valor={`${fechaLarga(p.fechaEntrega)}, ${p.horaEntrega}`} />
        <Dato etiqueta={p.tipoEntrega === "ENVIO" ? "Envío:" : "Retira:"} valor={p.direccion ?? (p.tipoEntrega === "ENVIO" ? "Sin dirección" : "En el local")} />
        {p.dedicatoria && <Dato etiqueta="Dedicatoria:" valor={p.dedicatoria} />}
        {p.tema && <Dato etiqueta="Tema:" valor={p.tema} />}
      </dl>
      <ul className="border-t border-dashed border-borde py-1">
        {p.detalles.map((d) => (
          <li key={d.id} className="py-1">
            <p className="font-semibold text-texto">
              {d.precioLibre && d.nota ? d.nota : [d.producto, d.tamanoNombre].filter(Boolean).join(" · ")}
            </p>
            <div className="flex justify-between gap-2 text-texto-3">
              <span>
                {fmtNum(d.cantidad)} × {fmtMoney(d.precio)}
              </span>
              <span className="font-bold text-texto">{fmtMoney(d.subtotal)}</span>
            </div>
            {!d.precioLibre && d.nota && <p className="text-xs italic text-texto-3">{d.nota}</p>}
          </li>
        ))}
      </ul>
      <dl className="space-y-1 border-t border-dashed border-borde pt-2">
        <div className="flex justify-between text-base font-extrabold text-texto">
          <dt>Total</dt>
          <dd>{fmtMoney(p.total)}</dd>
        </div>
        {p.pagos.map((g) => (
          <div key={g.id} className="flex justify-between text-texto-2">
            <dt>Anticipo · {g.formaPago}</dt>
            <dd>{fmtMoney(g.monto)}</dd>
          </div>
        ))}
        {p.estado !== "CANCELADO" && (
          <div className="flex justify-between font-bold text-texto">
            <dt>Saldo</dt>
            <dd>{fmtMoney(p.saldo)}</dd>
          </div>
        )}
      </dl>
      {p.estado === "CANCELADO" && <p className="mt-2 text-center font-bold text-texto">PEDIDO CANCELADO</p>}
      {p.estado === "ENTREGADO" && <p className="mt-2 text-center font-bold text-texto">ENTREGADO</p>}
      <p className="mt-3 text-center text-xs text-texto-3">¡Gracias por tu pedido!</p>
    </article>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="shrink-0 text-texto-3">{etiqueta}</dt>
      {/* El tema puede venir en varios renglones. */}
      <dd className="min-w-0 whitespace-pre-line text-right font-bold text-texto">{valor}</dd>
    </div>
  );
}
