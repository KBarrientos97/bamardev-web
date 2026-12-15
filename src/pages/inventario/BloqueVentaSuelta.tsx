import { Campo, Input } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { fmtCosto, fmtMoney } from "../../lib/format";
import { parsearMonto } from "../../lib/dinero";
import { Interruptor } from "./Interruptor";
import {
  atajosDePrecio,
  compararConCaja,
  contenidoValido,
  gananciaDelSuelto,
  nombrePorDefecto,
  precioParejo,
  type EstadoVentaSuelta,
} from "./ventaSuelta";

/**
 * «También lo vendo suelto» (15-dic): el bloque del formulario del artículo que
 * deja vender la caja Y cada unidad. Kevin se lo muestra a dueños de billar y
 * licorería, así que la cuenta va a la vista y en grande: «Bs 25,00 ÷ 20 =
 * Bs 1,25 cada una» y qué gana con el precio que pone. Nada se llena solo: los
 * atajos son botones, el precio lo decide él.
 *
 * Es sólo la pantalla: las cuentas están en `ventaSuelta.ts` y lo que viaja lo
 * arma `armarVentaSuelta`.
 */
export default function BloqueVentaSuelta({
  estado,
  onChange,
  nombreCaja,
  precioCaja,
  costoCaja,
}: {
  estado: EstadoVentaSuelta;
  onChange: (e: EstadoVentaSuelta) => void;
  nombreCaja: string;
  /** El precio de la caja como está escrito ahora en el formulario (null = vacío o no válido). */
  precioCaja: number | null;
  /** Lo que cuesta la caja; null si quien edita no ve costos o todavía no tiene. */
  costoCaja: number | null;
}) {
  const contenido = contenidoValido(estado.contenido);
  const precio = parsearMonto(estado.precio);
  const parejo = precioCaja != null && contenido != null ? precioParejo(precioCaja, contenido) : null;
  const atajos = precioCaja != null && contenido != null ? atajosDePrecio(precioCaja, contenido) : [];
  const comparacion =
    precioCaja != null && contenido != null && precio != null ? compararConCaja(precioCaja, contenido, precio) : null;
  const ganancia =
    contenido != null && precio != null ? gananciaDelSuelto(costoCaja, contenido, precio) : null;
  const porDefecto = nombrePorDefecto(nombreCaja || "…");
  const cambiar = (parcial: Partial<EstadoVentaSuelta>) => onChange({ ...estado, ...parcial });

  return (
    <div className="space-y-3">
      <Interruptor
        titulo="También lo vendo suelto"
        ayuda="Para vender la caja y también cada unidad, con su precio."
        activo={estado.activo}
        onChange={(activo) => cambiar({ activo })}
      />

      {estado.activo && (
        <div className="space-y-3 rounded-xl border border-borde p-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo label="¿Cuántas trae?">
              <Input
                inputMode="numeric"
                value={estado.contenido}
                // Sólo cifras: la caja trae 20, no 20,5.
                onChange={(e) => cambiar({ contenido: e.target.value.replace(/\D/g, "").slice(0, 5) })}
                placeholder="20"
                autoComplete="off"
              />
            </Campo>
            <Campo label="Precio de cada una">
              <Input
                type="number"
                inputMode="decimal"
                value={estado.precio}
                onChange={(e) => cambiar({ precio: e.target.value })}
                placeholder="2"
                autoComplete="off"
              />
            </Campo>
          </div>

          {/* La cuenta: el precio de la caja repartido y los atajos para llenar el campo. */}
          {parejo != null && precioCaja != null && contenido != null && (
            <div className="rounded-xl bg-muted p-3">
              <p className="text-[13px] text-texto-2">
                {fmtMoney(precioCaja)} ÷ {contenido} ={" "}
                <strong className="text-base font-extrabold text-texto">{fmtMoney(parejo)}</strong> cada una
              </p>
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Precios sugeridos">
                {atajos.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => cambiar({ precio: String(a) })}
                    aria-pressed={precio != null && Math.abs(precio - a) < 0.005}
                    className={`min-h-10 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                      precio != null && Math.abs(precio - a) < 0.005
                        ? "bg-primary-boton text-white"
                        : "border border-borde bg-white text-texto-2 hover:bg-muted"
                    }`}
                  >
                    {fmtMoney(a)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Lo que pasa con su precio. */}
          {comparacion && contenido != null && (
            <div
              className={`rounded-xl border px-3.5 py-3 ${
                comparacion.tipo === "menos" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-borde bg-white text-texto-2"
              }`}
            >
              <p className="text-[13px]">
                Vendiendo las {contenido} sueltas juntás{" "}
                <strong className="text-base font-extrabold text-texto">{fmtMoney(comparacion.total)}</strong>:{" "}
                {comparacion.tipo === "igual" ? (
                  <strong>lo mismo que la caja.</strong>
                ) : (
                  <>
                    <strong className="text-base font-extrabold">{fmtMoney(comparacion.diferencia)} {comparacion.tipo === "mas" ? "más" : "menos"}</strong>{" "}
                    que la caja.
                  </>
                )}
              </p>
              {ganancia && (
                <p className={`mt-1.5 text-[13px] ${ganancia.pierde ? "font-semibold text-danger-text" : ""}`}>
                  {ganancia.pierde ? (
                    <>
                      Te cuesta {fmtCosto(ganancia.costoUnidad)} cada una: <strong>perdés {fmtMoney(-ganancia.gananciaUnidad)}</strong> en cada una.
                    </>
                  ) : (
                    <>
                      Te cuesta {fmtCosto(ganancia.costoUnidad)} cada una: ganás{" "}
                      <strong className="text-base font-extrabold text-texto">{fmtMoney(ganancia.gananciaUnidad)}</strong>.
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          <Campo label="Nombre del suelto" hint="Así sale en el punto de venta y en el ticket.">
            <Input
              value={estado.nombreTocado ? estado.nombre : porDefecto}
              onChange={(e) => cambiar({ nombre: e.target.value, nombreTocado: true })}
              maxLength={200}
            />
          </Campo>

          <p className="flex items-start gap-1.5 text-xs text-texto-3">
            <span className="mt-px shrink-0 text-texto-4">
              <Icon name="info" size={14} />
            </span>
            <span>
              Cuando se acaben los sueltos, el sistema abre una caja solo: descuenta 1 caja y suma{" "}
              {contenido ?? "las que trae"} sueltos.
            </span>
          </p>
        </div>
      )}
    </div>
  );
}
