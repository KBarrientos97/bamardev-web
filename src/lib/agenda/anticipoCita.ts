import { aCentavos, excede, esPositivo, parsearMonto } from "../dinero";
import { fmtPlata } from "../format";
import type { AnticipoCita, ResolucionAnticipo } from "./tiposAgenda";

/**
 * Lo que el negocio hace con el anticipo de una reserva online cuando la cita
 * NO se cobra (decisión de Kevin, 18-dic-2026). Antes el anticipo ya pagado
 * quedaba «aprobado» para siempre y nadie volvía a verlo: la plata del cliente
 * colgada sin que el negocio decidiera nada.
 *
 * Tres opciones y nada más, para que quien está en el mostrador no tenga que
 * pensar: devolver todo, devolver una parte, o quedárselo. Un cliente que ya
 * pagó y no vino NO pasa por acá: eso se retiene solo (lo hace el backend).
 */
export type OpcionAnticipo = "DEVOLVER_TODO" | "DEVOLVER_PARTE" | "RETENER";

/** Lo que viaja en el POST de la transición y en `anticipo/resolver`. */
export interface DecisionAnticipo {
  decision: OpcionAnticipo;
  /** Sólo con DEVOLVER_PARTE; en las otras el backend lo calcula. */
  montoDevuelto?: number;
}

/** «Pagado» = el cliente ya mandó la plata y todavía no se usó ni se resolvió. */
export function anticipoPagado(a: AnticipoCita | null | undefined): boolean {
  return a?.estado === "POR_REVISAR" || a?.estado === "APROBADO";
}

/**
 * Valida y arma lo que se manda. Devuelve el error para mostrar o la decisión.
 *
 * La parte exige `0 < x < monto` con la tolerancia de medio centavo (la misma
 * regla que el backend, `MONTO_DEVOLUCION_INVALIDO`): devolver todo ya es otra
 * opción y devolver cero es «se lo queda». Si la pantalla dejara pasar 50 de
 * 50, el backend lo rechazaría recién al confirmar la cancelación.
 */
export function armarDecision(
  opcion: OpcionAnticipo | null,
  textoParte: string,
  monto: number,
): { error: string } | { decision: DecisionAnticipo } {
  if (!opcion) return { error: "Elegí qué hacés con el anticipo." };
  if (opcion !== "DEVOLVER_PARTE") return { decision: { decision: opcion } };
  const parte = parsearMonto(textoParte);
  if (parte == null || !esPositivo(parte) || excede(parte, monto) || !excede(monto, parte)) {
    return { error: `Lo que devolvés tiene que ser más que cero y menos que el anticipo (${fmtPlata(monto)}).` };
  }
  return { decision: { decision: "DEVOLVER_PARTE", montoDevuelto: aCentavos(parte) } };
}

/** «El negocio se queda con Bs 30», o null si lo tecleado todavía no es una parte válida. */
export function textoSeQueda(textoParte: string, monto: number): string | null {
  const r = armarDecision("DEVOLVER_PARTE", textoParte, monto);
  if (!("decision" in r)) return null;
  return `El negocio se queda con ${fmtPlata(aCentavos(monto - (r.decision.montoDevuelto ?? 0)))}`;
}

/**
 * El motivo «ANTICIPO_CON_SOBRANTE» del cierre de caja: la venta descontó
 * menos que el anticipo (fue por menos, o un vale ya cubría parte) y le sobra
 * plata al cliente. Sin cifras en el aviso, un cierre que no dice cuánto sobra
 * no le sirve a quien tiene que devolverlo; y si el backend no las manda, no se
 * inventan.
 */
export function textoSobrante(detalle?: { anticipo?: number; aplicado?: number; sobrante?: number } | null): string {
  if (detalle?.anticipo == null || detalle.aplicado == null) {
    return "la venta descontó menos que el anticipo: le sobra plata al cliente";
  }
  const sobra = detalle.sobrante ?? aCentavos(detalle.anticipo - detalle.aplicado);
  // «Descontó» y no «la venta fue de»: con un vale la venta puede ser más grande
  // que lo descontado (venta 140, vale 40, anticipo 200 → descuenta 100).
  return `Del anticipo de ${fmtPlata(detalle.anticipo)} la venta descontó ${fmtPlata(detalle.aplicado)}: sobran ${fmtPlata(sobra)} del cliente.`;
}

/** Por qué quedó sin resolver, para la lista de «Anticipos por resolver». */
export function porQueSinResolver(resolucion: ResolucionAnticipo | null | undefined): string {
  return resolucion === "SIN_CARGO" ? "Cerrada sin cargo" : "Cancelada";
}

/**
 * La línea del detalle de la cita con lo que pasó con el anticipo. null cuando
 * no hay nada que decir (esperando el pago o vencido). `neutro` marca la única
 * que pide acción: el ámbar es crédito y el verde no va en plata devuelta, así
 * que el resto se pinta sin color.
 */
export function lineaAnticipo(a: AnticipoCita | null | undefined): { texto: string; pendiente: boolean } | null {
  if (!a) return null;
  const monto = fmtPlata(a.monto);
  switch (a.estado) {
    // El cliente mandó la foto, pero nadie miró todavía si la plata entró:
    // «pagado» hacía creer que ya estaba en el banco (26-dic).
    case "POR_REVISAR":
      return { texto: `Mandó el comprobante de ${monto}: falta revisarlo`, pendiente: true };
    case "APROBADO":
      return { texto: `Anticipo pagado: ${monto}`, pendiente: false };
    case "APLICADO":
      return { texto: `Anticipo descontado en la venta: ${fmtPlata(a.montoAplicado ?? a.monto)}`, pendiente: false };
    case "RETENIDO":
      return {
        texto:
          a.resolucion === "NO_VINO"
            ? `No vino: el anticipo de ${monto} no se devuelve`
            : `El negocio se quedó con el anticipo de ${monto}`,
        pendiente: false,
      };
    case "DEVUELTO": {
      const devuelto = a.montoDevuelto ?? a.monto;
      // Parcial sólo si de verdad quedó algo: 50 de 50 se lee «devuelto» a secas.
      if (!excede(a.monto, devuelto)) return { texto: `Anticipo devuelto: ${monto}`, pendiente: false };
      return {
        texto: `Devuelto ${fmtPlata(devuelto)} de ${monto} · el negocio se quedó con ${fmtPlata(aCentavos(a.monto - devuelto))}`,
        pendiente: false,
      };
    }
    case "A_RESOLVER":
      return { texto: `Anticipo de ${monto} sin resolver`, pendiente: true };
    case "RECHAZADO":
      return { texto: `Solicitud rechazada: el anticipo de ${monto} se devuelve`, pendiente: false };
    default:
      return null;
  }
}
