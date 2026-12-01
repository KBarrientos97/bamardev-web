import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { Boton, ErrorMsg } from "../../components/ui";
import { abrirWhatsapp } from "../../lib/academia/vista";
import { apiPasteleria } from "../../lib/pasteleria/api";
import type { FotoPorSubir } from "../../lib/pasteleria/enCurso";
import { fechaLarga } from "../../lib/pasteleria/fechas";
import { enlaceDeWhatsapp, mensajeDe } from "../../lib/pasteleria/reglas";
import type { PedidoEncargo } from "../../lib/pasteleria/tipos";
import ComprobantePedido from "./ComprobantePedido";
import { Aviso } from "./piezas";

/**
 * El pedido ya quedó guardado: el comprobante, el WhatsApp y las fotos, que
 * suben recién ahora (necesitan el número del pedido). Cada foto viaja con su
 * clave: reintentar no la duplica.
 */
export default function PedidoGuardado({
  pedido,
  fotos,
  negocio,
  aviso,
  puedeVerPedidos,
  onVerPedidos,
  onNuevaVenta,
}: {
  pedido: PedidoEncargo;
  fotos: FotoPorSubir[];
  negocio: string;
  /** El reintento devolvió un pedido guardado con otros datos. */
  aviso?: string;
  puedeVerPedidos: boolean;
  onVerPedidos: () => void;
  onNuevaVenta: () => void;
}) {
  const [faltan, setFaltan] = useState(fotos.length);
  const [errorFotos, setErrorFotos] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const pendientes = useRef(fotos);
  const enVuelo = useRef(false);

  const subir = useCallback(async () => {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setSubiendo(true);
    setErrorFotos("");
    let ultimo = "";
    for (const f of [...pendientes.current]) {
      try {
        await apiPasteleria.subirFoto(pedido.id, f.archivo, f.clave);
        pendientes.current = pendientes.current.filter((x) => x.clave !== f.clave);
        URL.revokeObjectURL?.(f.url);
        setFaltan(pendientes.current.length);
      } catch (e) {
        ultimo = mensajeDe(e, "No se pudo subir la foto.");
      }
    }
    setErrorFotos(ultimo);
    setSubiendo(false);
    enVuelo.current = false;
  }, [pedido.id]);

  useEffect(() => {
    if (pendientes.current.length) void subir();
  }, [subir]);

  return (
    <div className="h-full overflow-y-auto p-4 lg:p-8">
      <div className="mx-auto grid max-w-3xl items-start gap-6 md:grid-cols-2">
        <div className="card min-w-0 space-y-3 px-5 py-6 text-center print:hidden">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50 text-primary-700">
            <Icon name="check" size={28} strokeWidth={2.5} />
          </span>
          <div>
            <h1 className="text-lg font-bold text-texto">Pedido {pedido.codigo} guardado</h1>
            <p className="text-[13px] text-texto-3">
              Entrega {fechaLarga(pedido.fechaEntrega)}, {pedido.horaEntrega}
            </p>
          </div>
          <Aviso>{aviso}</Aviso>
          {subiendo && (
            <p role="status" className="text-[13px] font-semibold text-texto-2">
              {faltan === 1 ? "Subiendo 1 foto…" : `Subiendo ${faltan} fotos…`}
            </p>
          )}
          {!subiendo && faltan > 0 && (
            <div className="space-y-2 text-left">
              <ErrorMsg onReintentar={() => void subir()}>
                {faltan === 1 ? "Falta subir 1 foto" : `Faltan subir ${faltan} fotos`}
                {errorFotos && `: ${errorFotos}`}
              </ErrorMsg>
              <p className="text-xs text-texto-4">Si salís de esta pantalla, podés agregarlas desde el detalle del pedido.</p>
            </div>
          )}
          {pedido.whatsapp && (
            <>
              <p className="rounded-xl bg-muted px-3.5 py-2.5 text-left text-[13px] text-texto-2 wrap-anywhere">{pedido.whatsapp.mensaje}</p>
              <Boton icono="whatsapp" className="w-full" onClick={() => abrirWhatsapp(enlaceDeWhatsapp(pedido.whatsapp!))}>
                Enviar por WhatsApp
              </Boton>
            </>
          )}
          <Boton variante="ghost" icono="printer" className="w-full" onClick={() => window.print()}>
            Imprimir comprobante
          </Boton>
          <div className="flex flex-wrap gap-2">
            {puedeVerPedidos && (
              <Boton variante="ghost" className="flex-1" onClick={onVerPedidos}>
                Ver pedidos
              </Boton>
            )}
            <Boton variante="soft" className="flex-1" onClick={onNuevaVenta}>
              Nueva venta
            </Boton>
          </div>
        </div>
        <ComprobantePedido pedido={pedido} negocio={negocio} />
      </div>
    </div>
  );
}
