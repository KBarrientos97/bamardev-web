import { useState } from "react";
import InputMonto from "../../components/InputMonto";
import { Campo } from "../../components/ui";
import { fmtMoney } from "../../lib/format";
import { leerMonto } from "../../lib/montoTecleado";
import {
  anticipoExigido,
  anticipoMinimo,
  montoDeAnticipo,
  opcionesDeAnticipo,
  problemaDelAnticipo,
  type OpcionAnticipo,
} from "../../lib/pasteleria/reglas";
import type { AnticipoInput } from "../../lib/pasteleria/tipos";
import type { FormaPago } from "../../types";
import PantallaCobro from "../pos/PantallaCobro";
import { Opcion } from "./piezas";

/**
 * «¿Cuánto paga ahora?» y con qué: el anticipo con el que se guarda el pedido.
 * El cobro (efectivo, QR o mixto) es el mismo del punto de venta, sobre el
 * monto elegido acá.
 */
export default function AnticipoPedido({
  total,
  minimoPct,
  formasPago,
  enviando,
  error,
  bloqueado,
  onAtras,
  onConfirmar,
}: {
  total: number;
  minimoPct: number;
  formasPago: FormaPago[];
  enviando: boolean;
  error: string;
  /** Sin internet. */
  bloqueado: boolean;
  onAtras: () => void;
  onConfirmar: (pagos: AnticipoInput[], monto: number) => void;
}) {
  const opciones = opcionesDeAnticipo(total, minimoPct);
  const [elegida, setElegida] = useState<OpcionAnticipo>(opciones[0]);
  const [otro, setOtro] = useState("");
  // El total o el mínimo pueden cambiar (se recargaron): la opción vieja puede ya no existir.
  const opcion = opciones.includes(elegida) ? elegida : opciones[0];
  const monto = montoDeAnticipo(opcion, total, minimoPct, leerMonto(otro));
  const problema = problemaDelAnticipo(monto, total, minimoPct);
  /** El sugerido (el botón del %) y lo menos que se acepta en «Otro». */
  const minimo = anticipoMinimo(total, minimoPct);
  const exigido = anticipoExigido(total, minimoPct);
  // Con un monto que no sirve se ve igual cómo se cobraría (entre 0 y el total);
  // el botón queda apagado.
  const cobra = Math.min(Math.max(monto ?? 0, 0), total);

  const rotulo: Record<OpcionAnticipo, [string, string]> = {
    NINGUNO: ["Sin anticipo", fmtMoney(0)],
    MINIMO: [`${minimoPct} %`, fmtMoney(minimo)],
    TODO: ["Todo", fmtMoney(total)],
    OTRO: ["Otro", "monto"],
  };

  return (
    <PantallaCobro
      titulo="Anticipo"
      total={cobra}
      totalCambiante
      enColumnas
      formasPago={formasPago}
      enviando={enviando}
      error={error}
      bloqueado={bloqueado || !!problema}
      textoConfirmar={
        problema ? "Elegí cuánto paga" : cobra > 0 ? `Cobrar ${fmtMoney(cobra)} y guardar` : "Guardar pedido"
      }
      onAtras={onAtras}
      onConfirmar={(pagos) =>
        onConfirmar(
          pagos.map((p) => ({
            formaPagoId: p.formaPagoId,
            monto: p.monto,
            ...(p.recibido != null ? { recibido: p.recibido } : {}),
          })),
          cobra,
        )
      }
      destino={
        <div className="space-y-3">
          <div className="card flex items-baseline justify-between p-4">
            <span className="text-sm text-texto-2">Total del pedido</span>
            <span className="text-2xl font-extrabold text-texto">{fmtMoney(total)}</span>
          </div>
          <p className="text-[13px] font-bold text-texto">¿Cuánto paga ahora?</p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Cuánto paga ahora">
            {opciones.map((o) => (
              <Opcion key={o} activa={o === opcion} onClick={() => setElegida(o)} className="flex flex-col items-center px-1">
                <span>{rotulo[o][0]}</span>
                <span className="text-xs font-medium">{rotulo[o][1]}</span>
              </Opcion>
            ))}
          </div>
          {opcion === "OTRO" && (
            <Campo label="Monto del anticipo">
              <InputMonto value={otro} onChange={setOtro} placeholder="0,00" className="text-lg font-bold" autoFocus />
            </Campo>
          )}
          <p
            role={problema && problema !== "SIN_MONTO" ? "alert" : undefined}
            className={`text-xs ${problema && problema !== "SIN_MONTO" ? "font-semibold text-danger-text" : "text-texto-3"}`}
          >
            {problema === "MENOR_AL_MINIMO"
              ? `El anticipo mínimo es ${fmtMoney(exigido)}.`
              : problema === "MAYOR_AL_TOTAL"
                ? `No puede pasar el total (${fmtMoney(total)}).`
                : problema === "SIN_MONTO"
                  ? "Escribí cuánto paga ahora."
                  : minimo <= 0
                    ? "El pedido se puede guardar sin anticipo."
                    : opciones.length === 1
                      ? "Este pedido se paga entero para guardarlo."
                      : `Con «Otro» podés cobrar cualquier monto desde ${fmtMoney(exigido)}.`}
          </p>
          <div className="flex items-baseline justify-between rounded-xl bg-muted px-4 py-2.5 text-sm">
            <span className="text-texto-2">Saldo al entregar</span>
            <span className="font-extrabold text-texto">{fmtMoney(Math.max(0, Math.round((total - cobra) * 100) / 100))}</span>
          </div>
          <p className="text-xs text-texto-4">
            El anticipo entra a la caja de hoy. La venta se registra el día de la entrega.
          </p>
        </div>
      }
    />
  );
}
