import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Boton, Cargando, ErrorMsg, Modal, AvisoOk } from "../../components/ui";
import { api } from "../../lib/api";
import { fmtFechaHora, fmtMoney, fmtNum } from "../../lib/format";
import { apiPasteleria } from "../../lib/pasteleria/api";
import { cuando, diaDelPago } from "../../lib/pasteleria/fechas";
import { permisosDePedidos } from "../../lib/pasteleria/permisos";
import { acciones, codigoDe, estaAbierto, mensajeDe } from "../../lib/pasteleria/reglas";
import type { PedidoEncargo } from "../../lib/pasteleria/tipos";
import { Telefono } from "../../lib/telefono";
import { useApi } from "../../lib/useApi";
import { useHayVariasSucursales } from "../../lib/useHayVariasSucursales";
import { useAuth } from "../../store/AuthContext";
import { useCupo } from "../../store/useCupo";
import type { Venta } from "../../types";
import PantallaRecibo from "../pos/PantallaRecibo";
import { DialogoCancelar, EntregarPedido, RegistrarPago } from "./CobrosDePedido";
import ComprobantePedido from "./ComprobantePedido";
import EnviarComprobante from "./EnviarComprobante";
import { FotosGuardadas } from "./FotosPedido";
import HojaCocina from "./HojaCocina";
import { Aviso, Cabecera, Estado } from "./piezas";

type Paso = "detalle" | "entregar" | "pago";

/** Pantalla 9: el pedido con todo lo que se le puede hacer. */
export default function DetallePedido() {
  const { id } = useParams();
  const numero = Number(id);
  const { negocio, usuario, puede } = useAuth();
  const navigate = useNavigate();
  const { state, pathname } = useLocation();
  const variasSedes = useHayVariasSucursales();
  const { aplica: conCupo, refrescarCupo } = useCupo();
  const permisos = permisosDePedidos({ features: negocio?.features, usuario });
  const lectura = useApi(() => apiPasteleria.pedido(numero), [numero], { clave: numero });
  const hoy = useApi(() => apiPasteleria.ajustes().then((a) => a.hoy).catch(() => null), []);
  const formasPago = useApi(() => api.getFormasPago(), []);
  const [paso, setPaso] = useState<Paso>("detalle");
  const [cancelando, setCancelando] = useState(false);
  const [comprobante, setComprobante] = useState(false);
  const [cocina, setCocina] = useState(false);
  const [recibo, setRecibo] = useState<{ venta: Venta; reimpresion: boolean } | null>(null);
  const [aviso, setAviso] = useState("");
  const [rechazo, setRechazo] = useState("");
  const [sinCaja, setSinCaja] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const enVuelo = useRef(false);

  const pedido = lectura.datos;
  const { recargar } = lectura;
  const poner = (p: PedidoEncargo) => lectura.setDatos(p);

  // «Entregar» desde la agenda llega acá pidiendo el cobro; se consume una vez.
  const accion = (state as { accion?: string } | null)?.accion;
  useEffect(() => {
    if (accion !== "entregar" || !pedido) return;
    if (estaAbierto(pedido) && permisos.entregar) setPaso("entregar");
    navigate(pathname, { replace: true, state: null });
  }, [accion, pedido, permisos.entregar, navigate, pathname]);

  /** Algo cambió por otro lado: se muestra el porqué y se vuelve a leer. */
  const cambio = (mensaje: string) => {
    setPaso("detalle");
    setCancelando(false);
    setRechazo(mensaje);
    recargar();
  };

  async function tarea(fn: () => Promise<void>, porDefecto: string) {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setOcupado(true);
    setAviso("");
    setRechazo("");
    setSinCaja(false);
    try {
      await fn();
    } catch (e) {
      setRechazo(mensajeDe(e, porDefecto));
      setSinCaja(codigoDe(e) === "SIN_CAJA_ABIERTA");
      recargar();
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  }

  /** Antes de cobrar hace falta una caja: se dice acá y no al final del cobro. */
  const conCaja = (siguiente: Paso) =>
    tarea(async () => {
      const { caja } = await api.cajaActual();
      if (!caja) {
        setSinCaja(true);
        setRechazo("No tenés una caja abierta. Abrí una caja para cobrar.");
        return;
      }
      setPaso(siguiente);
    }, "No se pudo revisar la caja");

  if (!pedido) {
    return (
      <div className="flex h-full flex-col">
        <Cabecera titulo="Pedido" onAtras={() => navigate("/pedidos-encargo")} />
        {lectura.cargando ? (
          <Cargando texto="Cargando el pedido…" />
        ) : (
          <div className="p-4">
            <ErrorMsg onReintentar={recargar}>{lectura.error || "Ese pedido no existe."}</ErrorMsg>
          </div>
        )}
      </div>
    );
  }

  if (recibo)
    return (
      <PantallaRecibo
        venta={recibo.venta}
        reimpresion={recibo.reimpresion}
        etiquetaNueva="Volver a pedidos"
        onNuevaVenta={() => {
          setRecibo(null);
          navigate("/pedidos-encargo");
        }}
        onHistorial={() => {
          if (puede("pos")) navigate("/pos", { state: { pantalla: "historial" } });
          else setRecibo(null);
        }}
      />
    );

  if (paso === "entregar")
    return (
      <EntregarPedido
        pedido={pedido}
        formasPago={formasPago.datos ?? []}
        onAtras={() => setPaso("detalle")}
        onCambio={cambio}
        onEntregado={(p, venta) => {
          poner(p);
          setPaso("detalle");
          // La entrega no consume cupo; el contador se relee por si acaso.
          if (conCupo) refrescarCupo();
          setRecibo({ venta, reimpresion: false });
        }}
      />
    );

  if (paso === "pago")
    return (
      <RegistrarPago
        pedido={pedido}
        formasPago={formasPago.datos ?? []}
        onAtras={() => setPaso("detalle")}
        onCambio={cambio}
        onRegistrado={(p, mensaje) => {
          poner(p);
          setPaso("detalle");
          setRechazo("");
          setAviso(mensaje);
        }}
      />
    );

  const a = acciones(pedido, permisos);
  const marcar = (destino: "listo" | "pendiente") =>
    tarea(async () => {
      poner(await apiPasteleria.marcar(pedido.id, destino));
      setAviso(destino === "listo" ? "Pedido marcado como listo." : "El pedido volvió a pendiente.");
    }, "No se pudo cambiar el estado");

  const verVenta = () =>
    tarea(async () => {
      if (pedido.ventaId == null) return;
      setRecibo({ venta: await api.getVenta(pedido.ventaId), reimpresion: true });
    }, "No se pudo abrir la venta");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Cabecera
        titulo={`Pedido ${pedido.codigo}`}
        subtitulo={`${cuando(pedido.fechaEntrega, pedido.horaEntrega, hoy.datos)} · ${pedido.tipoEntrega === "ENVIO" ? "Envío" : "Recoge"}`}
        onAtras={() => navigate("/pedidos-encargo")}
      >
        <Estado estado={pedido.estado} />
      </Cabecera>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 lg:p-6">
        <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] items-start gap-4 wrap-anywhere lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-4">
            <AvisoOk>{aviso}</AvisoOk>
            <ErrorMsg>{rechazo}</ErrorMsg>
            {sinCaja && puede("pos") && (
              <Boton variante="ghost" icono="lock" onClick={() => navigate("/pos")}>
                Abrir caja
              </Boton>
            )}
            {pedido.estado === "CANCELADO" && (
              <Aviso>
                Cancelado{pedido.motivoCancelacion ? `: ${pedido.motivoCancelacion}` : ""}.{" "}
                {pedido.anticipado > 0 &&
                  (pedido.anticipoDevuelto
                    ? `Se devolvieron ${fmtMoney(pedido.anticipado)} al cliente.`
                    : `El anticipo de ${fmtMoney(pedido.anticipado)} quedó retenido.`)}
              </Aviso>
            )}

            <section aria-label="Cliente" className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="text-base font-bold text-texto">{pedido.clienteNombre}</p>
                <p className="text-[13px] text-texto-3">
                  {pedido.clienteTelefono ? Telefono.paraMostrar(pedido.clienteTelefono) : "Sin celular"}
                  {variasSedes ? ` · ${pedido.sucursal.nombre}` : ""}
                </p>
                {pedido.direccion && <p className="text-[13px] text-texto-2">Envío a: {pedido.direccion}</p>}
              </div>
              <EnviarComprobante pedido={pedido} negocio={negocio?.nombre ?? ""} etiqueta="WhatsApp" variante="soft" />
            </section>

            <section aria-label="Lo pedido" className="card space-y-3 p-4">
              <ul className="divide-y divide-borde-soft">
                {pedido.detalles.map((d) => (
                  <li key={d.id} className="flex items-start justify-between gap-3 py-2 first:pt-0">
                    <div className="min-w-0">
                      <p className="text-sm text-texto">
                        <span className="font-bold">{fmtNum(d.cantidad, Number.isInteger(d.cantidad) ? 0 : 2)}×</span>{" "}
                        {d.precioLibre && d.nota ? d.nota : [d.producto, d.tamanoNombre].filter(Boolean).join(" · ")}
                      </p>
                      {d.precioLibre && d.nota && <p className="text-xs text-texto-4">{d.producto}</p>}
                      {!d.precioLibre && d.nota && <p className="text-xs italic text-texto-3">{d.nota}</p>}
                    </div>
                    <span className="shrink-0 text-sm font-bold text-texto">{fmtMoney(d.subtotal)}</span>
                  </li>
                ))}
              </ul>
              {(pedido.dedicatoria || pedido.tema) && (
                <div className="space-y-1 border-t border-borde-soft pt-3 text-[13px] text-texto-2">
                  {pedido.dedicatoria && <p>Dedicatoria: «{pedido.dedicatoria}»</p>}
                  {pedido.tema && <p className="whitespace-pre-line">Tema: {pedido.tema}</p>}
                </div>
              )}
              <FotosGuardadas pedido={pedido} editable={a.fotos} onCambio={(p) => (p ? poner(p) : recargar())} />
            </section>
            <p className="text-xs text-texto-4">
              Tomado {pedido.tomadoPor ? `por ${pedido.tomadoPor} ` : ""}el {fmtFechaHora(pedido.creadoEn)}
              {pedido.otraFecha ? " · con «Otra fecha»" : ""}
              {pedido.entregadoEn ? ` · Entregado el ${fmtFechaHora(pedido.entregadoEn)}` : ""}
            </p>
          </div>

          <aside className="space-y-3 lg:sticky lg:top-0">
            <section aria-label="Pagos" className="card p-4">
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between text-base font-extrabold text-texto">
                  <dt>Total</dt>
                  <dd>{fmtMoney(pedido.total)}</dd>
                </div>
                {pedido.pagos.map((g) => (
                  <div key={g.id} className="flex justify-between gap-3 text-texto-2">
                    <dt>
                      Anticipo · {g.formaPago} · {diaDelPago(g.fecha)}
                    </dt>
                    <dd className="shrink-0">{fmtMoney(g.monto)}</dd>
                  </div>
                ))}
                {estaAbierto(pedido) && (
                  <div className="flex justify-between border-t border-borde pt-1.5 font-extrabold text-warning-text">
                    <dt>Saldo</dt>
                    <dd>{fmtMoney(pedido.saldo)}</dd>
                  </div>
                )}
              </dl>
            </section>

            <div className="space-y-2">
              {a.entregar && (
                <Boton className="w-full py-3 text-base" disabled={ocupado} onClick={() => void conCaja("entregar")}>
                  {pedido.saldo > 0 ? "Entregar y cobrar saldo" : "Entregar pedido"}
                </Boton>
              )}
              {a.marcarListo && (
                <Boton variante="soft" icono="check" className="w-full" disabled={ocupado} onClick={() => void marcar("listo")}>
                  Marcar listo
                </Boton>
              )}
              {a.volverAPendiente && (
                <Boton variante="ghost" icono="clock" className="w-full" disabled={ocupado} onClick={() => void marcar("pendiente")}>
                  Volver a pendiente
                </Boton>
              )}
              {a.registrarPago && (
                <Boton variante="ghost" icono="dollar" className="w-full" disabled={ocupado} onClick={() => void conCaja("pago")}>
                  Registrar pago
                </Boton>
              )}
              {a.editar && (
                <Boton variante="ghost" icono="edit" className="w-full" onClick={() => navigate(`/pedidos-encargo/${pedido.id}/editar`)}>
                  Editar
                </Boton>
              )}
              {pedido.ventaId != null && puede("pos") && usuario?.permisos?.includes("ventas.historial") && (
                <Boton variante="ghost" icono="fileText" className="w-full" disabled={ocupado} onClick={() => void verVenta()}>
                  Ver la venta {pedido.comprobante ?? ""}
                </Boton>
              )}
              <Boton variante="ghost" icono="printer" className="w-full" onClick={() => setComprobante(true)}>
                Comprobante del pedido
              </Boton>
              {pedido.fotos.length > 0 && (
                <Boton variante="ghost" icono="camara" className="w-full" onClick={() => setCocina(true)}>
                  Imprimir para cocina
                </Boton>
              )}
              {a.cancelar && (
                <Boton
                  variante="ghost"
                  icono="x"
                  className="w-full text-danger-text"
                  disabled={ocupado}
                  // Se relee antes: lo que dice la confirmación es lo que pasaría ahora.
                  onClick={() =>
                    void tarea(async () => {
                      poner(await apiPasteleria.pedido(pedido.id));
                      setCancelando(true);
                    }, "No se pudo abrir la cancelación")
                  }
                >
                  Cancelar pedido
                </Boton>
              )}
            </div>
          </aside>
        </div>
      </div>

      {cancelando && estaAbierto(pedido) && (
        <DialogoCancelar
          pedido={pedido}
          onClose={() => setCancelando(false)}
          onCambio={cambio}
          onCancelado={(p) => {
            poner(p);
            setCancelando(false);
            setRechazo("");
            setAviso(`Pedido ${p.codigo} cancelado.`);
            // El cupo del plan vuelve con la regla de siempre.
            if (conCupo) refrescarCupo();
          }}
        />
      )}
      {cocina && <HojaCocina pedido={pedido} onCerrar={() => setCocina(false)} />}
      <Modal
        abierto={comprobante}
        titulo={`Comprobante ${pedido.codigo}`}
        onClose={() => setComprobante(false)}
        ancho="max-w-sm"
        acciones={
          <>
            <Boton variante="ghost" onClick={() => setComprobante(false)}>
              Cerrar
            </Boton>
            <Boton icono="printer" onClick={() => window.print()}>
              Imprimir
            </Boton>
          </>
        }
      >
        <ComprobantePedido pedido={pedido} negocio={negocio?.nombre ?? ""} papel="vista" />
      </Modal>
      {comprobante &&
        createPortal(<ComprobantePedido pedido={pedido} negocio={negocio?.nombre ?? ""} papel="copia" />, document.body)}
    </div>
  );
}
