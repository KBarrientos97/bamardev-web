import type { ReactNode } from "react";
import { api } from "../../lib/api";
import { aCentavos, esCero } from "../../lib/dinero";
import { fmtMoney } from "../../lib/format";
import { filasDePedidosEnElCajon } from "../../lib/pasteleria/linea";
import { useApi } from "../../lib/useApi";
import { AnticiposDelTurno } from "./CierrePedidos";

/**
 * Las filas del cajón de un turno ya cerrado de la pastelería (Reportes ›
 * Cierres de caja). El listado de cierres trae un solo número de efectivo (lo
 * que entró en el turno); acá se separan las ventas, los saldos de las entregas
 * y los anticipos, con las filas del arqueo del turno. Si no se puede, quedan
 * las de siempre.
 */
export default function ArqueoPedidos({
  cajaId,
  esperado,
  siNoSePuede,
}: {
  cajaId: number;
  /** El esperado con el que se cerró: es el que vale. */
  esperado: number;
  siNoSePuede: ReactNode;
}) {
  const resumen = useApi(() => api.resumenCaja(cajaId), [cajaId], { clave: cajaId });
  if (resumen.cargando) return <p className="py-1 text-texto-4">Calculando el efectivo…</p>;
  const r = resumen.datos;
  const pedidos = r?.pedidosEncargo;
  if (!r || !pedidos) return <>{siNoSePuede}</>;
  const devuelto = Math.max(0, aCentavos(r.devueltoEfectivo ?? 0));
  const filas = [
    ...filasDePedidosEnElCajon(pedidos, devuelto),
    { etiqueta: "Devuelto en efectivo", valor: -devuelto },
    { etiqueta: "Abonos de créditos (efectivo)", valor: r.abonosEfectivo },
    { etiqueta: "Ingresos de efectivo", valor: r.ingresos },
    { etiqueta: "Egresos de efectivo", valor: -r.egresos },
  ].filter((f) => !esCero(f.valor));
  return (
    <>
      {filas.map((f) => (
        <div key={f.etiqueta} className="flex justify-between text-texto-2">
          <dt>{f.etiqueta}</dt>
          <dd className="font-semibold">{fmtMoney(f.valor)}</dd>
        </div>
      ))}
      <AnticiposDelTurno pedidos={pedidos} sinPendientes />
      {!esCero(r.saldoEsperado - esperado) && (
        <p className="text-[12px] text-warning-text">
          Después del cierre cambió algo en este turno (por ejemplo, una venta anulada): el esperado es el del cierre.
        </p>
      )}
    </>
  );
}
