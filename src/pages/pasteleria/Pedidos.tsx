import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Chips } from "../../components/filtros";
import { Icon } from "../../components/Icon";
import { Badge, Boton, Cargando, ErrorMsg, Kpi, Vacio } from "../../components/ui";
import { fmtMoney } from "../../lib/format";
import { apiPasteleria } from "../../lib/pasteleria/api";
import { atrasado, entregaCorta, grupoDeAgenda } from "../../lib/pasteleria/fechas";
import { permisosDePedidos } from "../../lib/pasteleria/permisos";
import { acciones, mensajeDe } from "../../lib/pasteleria/reglas";
import type { PedidoEncargo, VistaAgenda } from "../../lib/pasteleria/tipos";
import { useApi } from "../../lib/useApi";
import { useSucursales } from "../../lib/useSucursales";
import { useAuth } from "../../store/AuthContext";
import { Estado, ResumenDelPedido } from "./piezas";

const VISTAS = [
  ["proximos", "Próximos"],
  ["entregados", "Entregados"],
  ["cancelados", "Cancelados"],
] as const;

const VACIO: Record<VistaAgenda, { titulo: string; texto: string }> = {
  proximos: {
    titulo: "No hay pedidos por entregar",
    texto: "Se toman desde el punto de venta: elegí una torta y tocá «Continuar pedido».",
  },
  entregados: { titulo: "Todavía no hay pedidos entregados", texto: "" },
  cancelados: { titulo: "No hay pedidos cancelados", texto: "" },
};

/** Cada cuánto se vuelve a leer con la pantalla a la vista: otro equipo pudo tomar uno. */
const REFRESCO_MS = 60_000;

/** «Entregar» y «Marcar listo» sin entrar al detalle. */
function accionDeFila(p: PedidoEncargo, permisos: ReturnType<typeof permisosDePedidos>) {
  const a = acciones(p, permisos);
  if (p.estado === "LISTO" && a.entregar) return "entregar" as const;
  if (a.marcarListo) return "listo" as const;
  return null;
}

/** La agenda de pedidos por encargo (pantallas 8 y 16 del diseño). */
export default function Pedidos() {
  const { negocio, usuario, puede } = useAuth();
  const navigate = useNavigate();
  const permisos = permisosDePedidos({ features: negocio?.features, usuario });
  const [params, setParams] = useSearchParams();
  const vista = (VISTAS.find(([v]) => v === params.get("vista"))?.[0] ?? "proximos") as VistaAgenda;
  const suc = useSucursales();
  const agenda = useApi(
    () => apiPasteleria.agenda({ vista, sucursalId: suc.sucursalId }),
    [vista, suc.sucursalId],
    { clave: `${vista}:${suc.sucursalId ?? ""}` },
  );
  const [error, setError] = useState("");
  const [marcando, setMarcando] = useState<number | null>(null);
  const enVuelo = useRef(false);

  const { recargar } = agenda;
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) recargar();
    }, REFRESCO_MS);
    return () => window.clearInterval(id);
  }, [recargar]);

  async function marcarListo(p: PedidoEncargo) {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setMarcando(p.id);
    setError("");
    try {
      await apiPasteleria.marcar(p.id, "listo");
    } catch (e) {
      setError(mensajeDe(e, "No se pudo marcar como listo"));
    } finally {
      enVuelo.current = false;
      setMarcando(null);
      recargar();
    }
  }

  const abrir = (p: PedidoEncargo, accion?: "entregar") =>
    navigate(`/pedidos-encargo/${p.id}`, accion ? { state: { accion } } : undefined);

  const datos = agenda.datos;
  const hoy = datos?.hoy ?? "";
  const pedidos = datos?.pedidos ?? [];
  const resumen = datos?.resumen;
  const grupos = agrupar(pedidos, vista, hoy);

  const boton = (p: PedidoEncargo, clase = "") => {
    const accion = accionDeFila(p, permisos);
    if (accion === "entregar")
      return (
        <Boton className={clase} onClick={() => abrir(p, "entregar")} aria-label={`Entregar ${p.codigo}`}>
          Entregar
        </Boton>
      );
    if (accion === "listo")
      return (
        <Boton
          variante="ghost"
          className={clase}
          disabled={marcando === p.id}
          onClick={() => void marcarListo(p)}
          aria-label={`Marcar listo ${p.codigo}`}
        >
          Marcar listo
        </Boton>
      );
    return null;
  };

  const marcas = (p: PedidoEncargo) => (
    <>
      <Estado estado={p.estado} />
      {vista === "proximos" && atrasado(p.fechaEntrega, hoy) && <Badge tono="rojo">Atrasado</Badge>}
    </>
  );

  return (
    <div className="space-y-4 p-4 lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-texto">Pedidos</h1>
          <p className="text-[13px] text-texto-3">
            {resumen
              ? `${resumen.proximos === 1 ? "1 pedido" : `${resumen.proximos} pedidos`} por entregar`
              : "Tortas por encargo"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {puede("ajustes_pedidos") && (
            <Boton variante="ghost" icono="settings" onClick={() => navigate("/configuracion/pedidos")}>
              Ajustes
            </Boton>
          )}
          {permisos.tomar && puede("pos") && (
            <Boton icono="plus" onClick={() => navigate("/pos")}>
              Nuevo pedido
            </Boton>
          )}
        </div>
      </div>

      {/* En el celular, «Para hoy» a lo ancho y las dos cifras de plata en una fila. */}
      {resumen && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 [&>*:first-child]:col-span-2 sm:[&>*:first-child]:col-span-1">
          <Kpi
            etiqueta="Para hoy"
            valor={resumen.paraHoy === 1 ? "1 pedido" : `${resumen.paraHoy} pedidos`}
            pie={
              resumen.atrasados > 0
                ? resumen.atrasados === 1
                  ? "1 atrasado"
                  : `${resumen.atrasados} atrasados`
                : undefined
            }
            alerta={resumen.atrasados > 0}
          />
          <Kpi etiqueta="Por cobrar al entregar" valor={fmtMoney(resumen.porCobrar)} />
          <Kpi etiqueta="Anticipos sin entregar" valor={fmtMoney(resumen.anticiposSinEntregar)} />
        </div>
      )}

      <Chips valor={vista} opciones={VISTAS} onChange={(v) => setParams(v === "proximos" ? {} : { vista: v }, { replace: true })} />
      {suc.elegir && (
        <Chips
          valor={String(suc.sucursalId ?? "")}
          opciones={suc.opciones}
          onChange={(v) => suc.setSucursalId(v ? Number(v) : null)}
        />
      )}

      <ErrorMsg>{error}</ErrorMsg>
      {agenda.cargando && !datos ? (
        <Cargando texto="Cargando los pedidos…" />
      ) : agenda.error ? (
        <ErrorMsg onReintentar={recargar}>{agenda.error}</ErrorMsg>
      ) : pedidos.length === 0 ? (
        <div className="card">
          <Vacio icono="calendar" titulo={VACIO[vista].titulo} texto={VACIO[vista].texto || undefined} />
        </div>
      ) : (
        <>
          {/* La compu: una tabla (pantalla 16). */}
          <div className="card hidden overflow-x-auto md:block">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-texto-4">
                  <th className="px-4 py-3">Entrega</th>
                  <th className="px-2 py-3">Pedido</th>
                  <th className="px-2 py-3">Cliente</th>
                  <th className="px-2 py-3">Estado</th>
                  <th className="px-2 py-3 text-right">Total</th>
                  <th className="px-2 py-3 text-right">Saldo</th>
                  <th className="px-4 py-3">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              {grupos.map((g) => (
                <tbody key={g.fecha}>
                  <tr className="border-t border-borde bg-muted">
                    <th
                      scope="rowgroup"
                      colSpan={7}
                      className={`px-4 py-2 text-left text-[12px] font-bold uppercase tracking-wide ${g.atrasado ? "text-danger-text" : "text-texto-3"}`}
                    >
                      {g.titulo}
                    </th>
                  </tr>
                  {g.pedidos.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => abrir(p)}
                      className="cursor-pointer border-t border-borde-soft align-top hover:bg-muted"
                    >
                      <td className="whitespace-nowrap px-4 py-3.5 font-bold text-texto">
                        {entregaCorta(p.fechaEntrega, p.horaEntrega, hoy)}
                      </td>
                      <td className="px-2 py-3.5 wrap-anywhere">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            abrir(p);
                          }}
                          className="block w-full text-left"
                        >
                          <ResumenDelPedido pedido={p} />
                          <span className="mt-1 block text-xs text-texto-4">
                            {p.codigo}
                            {suc.elegir && suc.sucursalId == null ? ` · ${p.sucursal.nombre}` : ""}
                          </span>
                        </button>
                      </td>
                      <td className="px-2 py-3.5 text-texto-2 wrap-anywhere">
                        {p.clienteNombre}
                        <span className="block text-xs text-texto-4">{p.tipoEntrega === "ENVIO" ? "Envío" : "Recoge"}</span>
                      </td>
                      <td className="px-2 py-3.5">
                        <span className="flex flex-wrap gap-1">{marcas(p)}</span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-3.5 text-right tabular-nums">{fmtMoney(p.total)}</td>
                      <td className="whitespace-nowrap px-2 py-3.5 text-right font-bold tabular-nums text-warning-text">
                        {p.saldo > 0 ? fmtMoney(p.saldo) : <span className="text-texto-4">—</span>}
                      </td>
                      <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                        {boton(p, "whitespace-nowrap")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>

          {/* El celular: tarjetas por día de entrega (pantalla 8). */}
          <div className="space-y-4 md:hidden">
            {grupos.map((g) => (
              <section key={g.fecha} className="space-y-2">
                <h2
                  className={`text-[12px] font-bold uppercase tracking-wide ${g.atrasado ? "text-danger-text" : "text-texto-4"}`}
                >
                  {g.titulo}
                </h2>
                <ul className="space-y-2">
                  {g.pedidos.map((p) => (
                    <li key={p.id} className="card p-3.5 wrap-anywhere">
                      <button type="button" onClick={() => abrir(p)} className="w-full space-y-1.5 text-left">
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-sm font-extrabold text-texto">{p.horaEntrega}</span>
                          <span className="flex gap-1">{marcas(p)}</span>
                        </span>
                        <ResumenDelPedido pedido={p} />
                        <span className="block text-xs text-texto-3">
                          {[p.clienteNombre, p.tipoEntrega === "ENVIO" ? "Envío" : "Recoge"].filter(Boolean).join(" · ")}
                        </span>
                        <span className="flex justify-between text-[13px] text-texto-2">
                          <span>Total {fmtMoney(p.total)}</span>
                          {p.saldo > 0 ? (
                            <span className="font-bold text-warning-text">Saldo {fmtMoney(p.saldo)}</span>
                          ) : (
                            vista === "proximos" && <span className="font-semibold text-primary-700">Pagado</span>
                          )}
                        </span>
                      </button>
                      {boton(p, "mt-2.5 w-full")}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <p className="flex items-center gap-1.5 text-xs text-texto-4">
            <Icon name="info" size={14} />
            Tocá un pedido para ver el detalle, cobrarle, entregarlo o cancelarlo.
          </p>
        </>
      )}
    </div>
  );
}

/**
 * Por día de entrega, respetando el orden del servidor. Un día atrasado sólo se
 * marca en «Próximos»: en las otras es historia.
 */
function agrupar(pedidos: PedidoEncargo[], vista: VistaAgenda, hoy: string) {
  const grupos: { fecha: string; titulo: string; atrasado: boolean; pedidos: PedidoEncargo[] }[] = [];
  for (const p of pedidos) {
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.fecha.startsWith(`${p.fechaEntrega}#`)) {
      ultimo.pedidos.push(p);
      continue;
    }
    const tarde = vista === "proximos" && atrasado(p.fechaEntrega, hoy);
    const titulo = grupoDeAgenda(p.fechaEntrega, hoy);
    grupos.push({
      // En entregados y cancelados una fecha puede repetirse salteada: la clave lleva la posición.
      fecha: `${p.fechaEntrega}#${grupos.length}`,
      titulo: tarde ? `Atrasado · ${titulo}` : titulo,
      atrasado: tarde,
      pedidos: [p],
    });
  }
  return grupos;
}
