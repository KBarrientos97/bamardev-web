import { fmtFechaHora, fmtMoney, fmtNum } from "../../../lib/format";
import { apiPasteleria } from "../../../lib/pasteleria/api";
import type { CanceladoDelReporte } from "../../../lib/pasteleria/tipos";
import { useApi } from "../../../lib/useApi";
import { useAuth } from "../../../store/AuthContext";
import { useExportar, useReporte } from "../contexto";
import { plural } from "../formato";
import { Cargador, FilaLista, KpiR, Lista, Nota, Tarjeta } from "../ui";
import { hojasDePedidos } from "./PedidosEncargo.datos";

/**
 * Pastelería (PASTELERIA-CONTRATO §13): la plata de los pedidos que no está en
 * Ventas. Una venta nace recién al entregar; acá se ven los anticipos cobrados
 * en el período, lo cobrado de pedidos que siguen sin entregar y qué pasó con
 * el anticipo de los cancelados (retenido o devuelto).
 */
export default function PedidosEncargo() {
  const { rango } = useReporte();
  const datos = useApi(() => apiPasteleria.reporte(rango), [rango.desde, rango.hasta, rango.sucursalId]);
  const d = datos.datos;
  // Con algo que bajar: una planilla vacía es peor que no tener el botón.
  const hayAlgo = !!d && d.recibidos.cantidad + d.retenidos.pedidos + d.devueltos.pedidos + d.entregados.pedidos > 0;
  useExportar("pedidos-y-anticipos", d && hayAlgo ? () => hojasDePedidos(d) : null);

  return (
    <Cargador estado={datos}>
      {(x) => (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiR
              etiqueta="Anticipos recibidos"
              valor={fmtMoney(x.recibidos.total)}
              tono="marca"
              pie={plural(x.recibidos.cantidad, "cobro", "cobros")}
            />
            <KpiR
              etiqueta="Pedidos entregados"
              valor={fmtNum(x.entregados.pedidos)}
              pie={`${fmtMoney(x.entregados.total)} vendidos`}
            />
            <KpiR
              etiqueta="Anticipos retenidos"
              valor={fmtMoney(x.retenidos.total)}
              pie={plural(x.retenidos.pedidos, "pedido cancelado", "pedidos cancelados")}
            />
            <KpiR
              etiqueta="Anticipos devueltos"
              valor={fmtMoney(x.devueltos.total)}
              pie={plural(x.devueltos.pedidos, "pedido cancelado", "pedidos cancelados")}
            />
          </div>

          <Tarjeta titulo="Sin entregar" subtitulo="Lo que hay hoy, no depende del período">
            <div className="grid grid-cols-3 gap-3 text-center">
              <Cifra etiqueta="Pedidos" valor={fmtNum(x.pendientes.pedidos)} />
              <Cifra etiqueta="Anticipos cobrados" valor={fmtMoney(x.pendientes.total)} />
              <Cifra etiqueta="Falta cobrar" valor={fmtMoney(x.pendientes.porCobrar)} />
            </div>
          </Tarjeta>

          {x.recibidos.porFormaPago.length > 0 && (
            <Tarjeta titulo="Cómo se cobraron los anticipos" cuerpo="">
              <ul className="divide-y divide-borde-soft">
                {x.recibidos.porFormaPago.map((f) => (
                  <li key={f.formaPagoId}>
                    <FilaLista
                      icono="dollar"
                      titulo={f.formaPago}
                      linea={plural(f.cantidad, "cobro", "cobros")}
                      valor={fmtMoney(f.monto)}
                    />
                  </li>
                ))}
              </ul>
            </Tarjeta>
          )}

          <Cancelados titulo="Anticipos retenidos" subtitulo="Se quedaron en el negocio" filas={x.retenidos.detalle} />
          <Cancelados titulo="Anticipos devueltos" subtitulo="Salieron de la caja en efectivo" filas={x.devueltos.detalle} />

          <Nota>
            La venta de un pedido cuenta el día que se entrega. Los anticipos entran a la caja el día que se cobran: se ven
            acá y en el cierre de ese turno.
          </Nota>
        </>
      )}
    </Cargador>
  );
}

function Cifra({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-bold uppercase tracking-wide text-texto-4">{etiqueta}</p>
      <p className="mt-0.5 break-words text-[16px] font-extrabold tabular-nums text-texto">{valor}</p>
    </div>
  );
}

/** Los cancelados con anticipo del período; cada uno abre su pedido. */
function Cancelados({ titulo, subtitulo, filas }: { titulo: string; subtitulo: string; filas: CanceladoDelReporte[] }) {
  const { puede } = useAuth();
  if (filas.length === 0) return null;
  const abre = puede("pedidos_encargo");
  return (
    <section className="space-y-2">
      <div>
        <h2 className="text-[15px] font-bold text-texto">{titulo}</h2>
        <p className="text-[12px] text-texto-3">{subtitulo}</p>
      </div>
      <Lista>
        {filas.map((f) => (
          <FilaLista
            key={f.pedidoId}
            icono="x"
            tono="gris"
            titulo={`${f.codigo} · ${f.clienteNombre}`}
            linea={f.motivo ?? undefined}
            linea2={`Cancelado el ${fmtFechaHora(f.canceladoEn)}`}
            ajustar
            valor={fmtMoney(f.monto)}
            a={abre ? `/pedidos-encargo/${f.pedidoId}` : undefined}
          />
        ))}
      </Lista>
    </section>
  );
}
