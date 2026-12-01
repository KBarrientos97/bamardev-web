import { fmtMoney } from "../../lib/format";
import { anticiposPorOtroMedio } from "../../lib/pasteleria/linea";
import type { PedidosEnCierre } from "../../lib/pasteleria/tipos";

/**
 * Lo de los pedidos en el cierre de caja y en su comprobante (contrato §12).
 * Todo sale del bloque `pedidosEncargo`, que sólo manda una pastelería; lo que
 * está en cero no se dibuja.
 */

const hay = (n: number) => Math.abs(n) >= 0.005;

/** Va dentro de la lista «Lo vendido»: los pedidos entregados en este turno. */
export function PedidosEntregados({ pedidos }: { pedidos: PedidosEnCierre }) {
  const { cantidad, total, anticipado } = pedidos.entregados;
  if (cantidad === 0) return null;
  return (
    <div className="mt-2 border-t border-borde-soft pt-2">
      <div className="flex justify-between gap-3 text-texto-2">
        <dt>{cantidad === 1 ? "1 pedido entregado" : `${cantidad} pedidos entregados`}</dt>
        <dd className="shrink-0 font-semibold">{fmtMoney(total)}</dd>
      </div>
      {hay(anticipado) && (
        <div className="flex justify-between gap-3 pl-3 text-[13px] text-texto-4">
          <dt>de eso, cobrado antes como anticipo</dt>
          <dd className="shrink-0">{fmtMoney(anticipado)}</dd>
        </div>
      )}
    </div>
  );
}

/**
 * Debajo del efectivo: lo que entró por otro medio, lo devuelto y la plata de
 * los pedidos que todavía no se entregaron (informativo, no suma al cajón).
 */
export function AnticiposDelTurno({
  pedidos,
  /** En un turno viejo, «sin entregar» es lo de hoy y no lo de ese día: no se muestra. */
  sinPendientes = false,
}: {
  pedidos: PedidosEnCierre;
  sinPendientes?: boolean;
}) {
  const porOtro = anticiposPorOtroMedio(pedidos);
  const devuelto = pedidos.devoluciones.total;
  const pendiente = sinPendientes ? 0 : pedidos.sinEntregar.total;
  if (!hay(porOtro) && !hay(devuelto) && !hay(pendiente)) return null;
  return (
    <div className="mt-3 space-y-1 rounded-xl bg-muted px-3.5 py-2.5 text-left text-[13px] text-texto-2">
      {hay(porOtro) && (
        <p>
          Además, <span className="font-bold text-texto">{fmtMoney(porOtro)}</span> de anticipos entraron por QR u otro
          medio: no van al cajón.
        </p>
      )}
      {hay(devuelto) && (
        <p>
          En los egresos van <span className="font-bold text-texto">{fmtMoney(devuelto)}</span> de anticipos devueltos.
        </p>
      )}
      {hay(pendiente) && (
        <p className="flex justify-between gap-3">
          <span>Anticipos de pedidos sin entregar</span>
          <span className="shrink-0 font-bold text-texto">{fmtMoney(pendiente)}</span>
        </p>
      )}
    </div>
  );
}
