import { useRef, useState } from "react";
import InputMonto from "../../components/InputMonto";
import { Boton, Campo, ErrorMsg, Input, Modal } from "../../components/ui";
import { aCentavos, excede } from "../../lib/dinero";
import { fmtMoney } from "../../lib/format";
import { leerMonto, montoParaEditar } from "../../lib/montoTecleado";
import { apiPasteleria } from "../../lib/pasteleria/api";
import { claveDe, claveResuelta, operacionEntrega, operacionPago } from "../../lib/pasteleria/claves";
import { SIN_INTERNET, useConectado } from "../../lib/pasteleria/conexion";
import { codigoDe, mensajeDe, pideRecargarElPedido, sinRespuesta } from "../../lib/pasteleria/reglas";
import type { PedidoEncargo } from "../../lib/pasteleria/tipos";
import type { FormaPago, PagoInput, Venta } from "../../types";
import PantallaCobro from "../pos/PantallaCobro";

/**
 * Los tres cobros sobre un pedido ya tomado: entregar cobrando el saldo, otro
 * anticipo y cancelarlo (que puede devolver plata). Ninguno va a la cola sin
 * conexión; entregar y cobrar se reintentan con la MISMA clave hasta que el
 * servidor confirme (ver `lib/pasteleria/claves.ts`).
 */

const SIN_SABER = "No sabemos si se registró. Volvé a tocar el botón: no se cobra dos veces.";

/** El envío en curso: un doble toque no manda dos veces. */
function useEnvio() {
  const [enviando, setEnviando] = useState(false);
  const enVuelo = useRef(false);
  async function enviar(tarea: () => Promise<void>) {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setEnviando(true);
    try {
      await tarea();
    } finally {
      enVuelo.current = false;
      setEnviando(false);
    }
  }
  return { enviando, enviar };
}

/** Pantalla 10: «Entregar y cobrar». La venta nace acá, por el total del pedido. */
export function EntregarPedido({
  pedido,
  formasPago,
  onAtras,
  onEntregado,
  onCambio,
}: {
  pedido: PedidoEncargo;
  formasPago: FormaPago[];
  onAtras: () => void;
  onEntregado: (pedido: PedidoEncargo, venta: Venta) => void;
  /** El pedido ya no está como se veía: se vuelve al detalle con el porqué. */
  onCambio: (mensaje: string) => void;
}) {
  const conectado = useConectado();
  const [error, setError] = useState("");
  const { enviando, enviar } = useEnvio();
  const saldo = pedido.saldo;

  const entregar = (pagos: PagoInput[]) =>
    enviar(async () => {
      setError("");
      if (navigator.onLine === false) return setError(SIN_INTERNET);
      const operacion = operacionEntrega(pedido.id);
      try {
        const r = await apiPasteleria.entregar(pedido.id, {
          clienteRequestId: claveDe(operacion),
          saldoEsperado: saldo,
          pagos: pagos.map((p) => ({
            formaPagoId: p.formaPagoId,
            monto: p.monto,
            ...(p.recibido != null ? { recibido: p.recibido } : {}),
            ...(p.pagoQrId != null ? { pagoQrId: p.pagoQrId } : {}),
          })),
        });
        claveResuelta(operacion);
        // La clave era de una entrega que después se anuló: no se entregó nada nuevo.
        if (r.venta.estado === "ANULADO") {
          return onCambio("La entrega anterior de este pedido se anuló. Volvé a cobrar el saldo.");
        }
        onEntregado(r.pedido, r.venta);
      } catch (e) {
        const codigo = codigoDe(e);
        const mensaje = mensajeDe(e, "No se pudo entregar el pedido");
        if (codigo === "CLAVE_USADA") claveResuelta(operacion);
        if (pideRecargarElPedido(codigo)) return onCambio(mensaje);
        setError(sinRespuesta(e) ? `${mensaje} ${SIN_SABER}` : mensaje);
      }
    });

  return (
    <PantallaCobro
      titulo={`Entregar ${pedido.codigo}`}
      subtitulo={`${pedido.clienteNombre} · ${pedido.descripcion}`}
      total={saldo}
      formasPago={formasPago}
      enColumnas
      qrBanco
      enviando={enviando}
      error={error || (conectado ? "" : SIN_INTERNET)}
      bloqueado={!conectado}
      textoConfirmar={saldo > 0 ? `Cobrar ${fmtMoney(saldo)} y entregar` : "Entregar pedido"}
      onAtras={onAtras}
      onConfirmar={(pagos) => void entregar(pagos)}
      destino={
        <dl className="card space-y-1.5 p-4 text-sm">
          <div className="flex justify-between text-texto-2">
            <dt>Total del pedido</dt>
            <dd className="font-semibold">{fmtMoney(pedido.total)}</dd>
          </div>
          <div className="flex justify-between text-texto-2">
            <dt>Anticipo ya cobrado</dt>
            <dd className="font-semibold">− {fmtMoney(pedido.anticipado)}</dd>
          </div>
          <div className="flex justify-between border-t border-borde pt-1.5 font-extrabold text-texto">
            <dt>A cobrar ahora</dt>
            <dd>{fmtMoney(saldo)}</dd>
          </div>
          <p className="pt-1 text-xs text-texto-4">
            {saldo > 0 ? "" : "Ya está pagado: no hay nada que cobrar. "}La venta de {fmtMoney(pedido.total)} se registra
            hoy.
          </p>
        </dl>
      }
    />
  );
}

/** Otro anticipo antes de la entrega: un solo medio (el servidor recibe uno). */
export function RegistrarPago({
  pedido,
  formasPago,
  onAtras,
  onRegistrado,
  onCambio,
}: {
  pedido: PedidoEncargo;
  formasPago: FormaPago[];
  onAtras: () => void;
  onRegistrado: (pedido: PedidoEncargo, mensaje: string) => void;
  onCambio: (mensaje: string) => void;
}) {
  const conectado = useConectado();
  const [error, setError] = useState("");
  const [texto, setTexto] = useState(() => montoParaEditar(pedido.saldo));
  const { enviando, enviar } = useEnvio();
  const escrito = aCentavos(leerMonto(texto) ?? 0);
  const pasa = excede(escrito, pedido.saldo);
  const monto = escrito > 0 && !pasa ? escrito : 0;

  const cobrar = (pagos: PagoInput[]) =>
    enviar(async () => {
      setError("");
      if (navigator.onLine === false) return setError(SIN_INTERNET);
      const pago = pagos[0];
      if (!pago) return;
      const operacion = operacionPago(pedido.id);
      try {
        const r = await apiPasteleria.cobrar(pedido.id, {
          clienteRequestId: claveDe(operacion),
          formaPagoId: pago.formaPagoId,
          monto: pago.monto,
          ...(pago.recibido != null ? { recibido: pago.recibido } : {}),
        });
        claveResuelta(operacion);
        onRegistrado(
          r,
          r.yaExistia
            ? `Ese pago ya estaba registrado: no se cobró otra vez. Saldo ${fmtMoney(r.saldo)}.`
            : `Pago registrado. Saldo ${fmtMoney(r.saldo)}.`,
        );
      } catch (e) {
        const codigo = codigoDe(e);
        const mensaje = mensajeDe(e, "No se pudo registrar el pago");
        if (codigo === "CLAVE_USADA") claveResuelta(operacion);
        if (pideRecargarElPedido(codigo)) return onCambio(mensaje);
        setError(sinRespuesta(e) ? `${mensaje} ${SIN_SABER}` : mensaje);
      }
    });

  return (
    <PantallaCobro
      titulo="Registrar pago"
      subtitulo={`${pedido.codigo} · ${pedido.clienteNombre}`}
      total={monto}
      totalCambiante
      sinMixto
      enColumnas
      formasPago={formasPago}
      enviando={enviando}
      error={error || (conectado ? "" : SIN_INTERNET)}
      bloqueado={!conectado || monto <= 0}
      textoConfirmar={monto > 0 ? `Cobrar ${fmtMoney(monto)}` : "Escribí cuánto paga"}
      onAtras={onAtras}
      onConfirmar={(pagos) => void cobrar(pagos)}
      destino={
        <div className="space-y-3">
          <div className="card flex items-baseline justify-between p-4">
            <span className="text-sm text-texto-2">Saldo del pedido {pedido.codigo}</span>
            <span className="text-2xl font-extrabold text-texto">{fmtMoney(pedido.saldo)}</span>
          </div>
          <Campo label="Cuánto paga ahora" error={pasa ? `No puede pasar el saldo (${fmtMoney(pedido.saldo)}).` : undefined}>
            <InputMonto value={texto} onChange={setTexto} placeholder="0,00" className="text-lg font-bold" />
          </Campo>
        </div>
      }
    />
  );
}

/** Pantalla 11: cancelar, reteniendo o devolviendo según el ajuste del negocio. */
export function DialogoCancelar({
  pedido,
  onClose,
  onCancelado,
  onCambio,
}: {
  pedido: PedidoEncargo;
  onClose: () => void;
  onCancelado: (pedido: PedidoEncargo) => void;
  onCambio: (mensaje: string) => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const { enviando, enviar } = useEnvio();
  const devuelve = !!pedido.cancelacion?.devuelveAnticipo;
  const monto = pedido.cancelacion?.monto ?? pedido.anticipado;

  const cancelar = () =>
    enviar(async () => {
      setError("");
      if (!motivo.trim()) return setError("Escribí por qué se cancela.");
      if (navigator.onLine === false) return setError(SIN_INTERNET);
      try {
        onCancelado(await apiPasteleria.cancelar(pedido.id, { motivo: motivo.trim(), devolverAnticipo: devuelve }));
      } catch (e) {
        const codigo = codigoDe(e);
        const mensaje = mensajeDe(e, "No se pudo cancelar el pedido");
        if (pideRecargarElPedido(codigo)) return onCambio(mensaje);
        setError(sinRespuesta(e) ? `${mensaje} No sabemos si se canceló: volvé a tocar el botón.` : mensaje);
      }
    });

  return (
    <Modal
      abierto
      titulo={`¿Cancelar el pedido ${pedido.codigo}?`}
      subtitulo={`${pedido.clienteNombre} · ${pedido.descripcion}`}
      onClose={onClose}
      ancho="max-w-md"
      cerrarAlClicAfuera={false}
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose} disabled={enviando}>
            Volver
          </Boton>
          <Boton variante="danger" onClick={() => void cancelar()} disabled={enviando}>
            {enviando ? "Cancelando…" : "Sí, cancelar pedido"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        <div
          className={`rounded-xl px-3.5 py-3 text-[13px] ${devuelve && monto > 0 ? "bg-danger-bg text-danger-text" : "bg-warning-bg text-warning-text"}`}
        >
          {monto <= 0 ? (
            <>
              <p className="font-bold">El pedido no tiene anticipo</p>
              <p>No se mueve plata de la caja.</p>
            </>
          ) : devuelve ? (
            <>
              <p className="font-bold">Devuelve {fmtMoney(monto)} al cliente</p>
              <p>Sale de la caja de hoy como egreso en efectivo.</p>
            </>
          ) : (
            <>
              <p className="font-bold">El anticipo de {fmtMoney(monto)} no se devuelve</p>
              <p>Queda como anticipo retenido en los reportes. No se mueve plata de la caja.</p>
            </>
          )}
        </div>
        <Campo label="Motivo">
          <Input
            value={motivo}
            onChange={(e) => {
              setMotivo(e.target.value);
              setError("");
            }}
            maxLength={200}
            placeholder="Por qué se cancela"
            autoComplete="off"
          />
        </Campo>
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}
