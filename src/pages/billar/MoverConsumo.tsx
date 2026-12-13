import { useState } from "react";
import { Modal } from "../../components/ui";
import { fmtMoney } from "../../lib/format";
import { useIntentoDeCobro } from "../pos/useIntentoDeCobro";
import { billar, mesasEnUso, useBillar } from "./store";
import type { CuentaSinMesa, Mesa } from "./tipos";
import { useAccion } from "./useAccion";
import { BotonB, ErrorAccion, Nota, Rotulo } from "./ui";

/** A dónde se puede pasar un consumo: `sesionId` es el de la SESIÓN, que es lo que pide el servidor. */
interface Destino {
  clave: string;
  sesionId: number;
  texto: string;
  detalle: string;
}

/**
 * Pasar un consumo a otra mesa o cuenta («la cerveza era de la mesa 3»). Sólo
 * cambia de quién es: el total entre las dos no se mueve, por eso no pide PIN
 * (anular sí lo pide, porque saca plata de la cuenta).
 *
 * Los destinos son las mesas en juego o pausadas y las cuentas abiertas del
 * tablero, que es el de UNA sucursal; el servidor lo vuelve a exigir.
 */
export function MoverConsumo({
  mesa,
  cuenta,
  itemId,
  onClose,
}: {
  mesa?: Mesa;
  cuenta?: CuentaSinMesa;
  itemId: string;
  onClose: () => void;
}) {
  const e = useBillar();
  const origen = mesa?.sesion ?? cuenta?.sesion;
  const item = origen?.consumos.find((c) => c.id === itemId);
  const accion = useAccion();
  const intento = useIntentoDeCobro();
  const [elegido, setElegido] = useState<string | null>(null);
  const [cantidad, setCantidad] = useState(item?.cant ?? 1);
  if (!origen || !item || item.anulado) return null;

  const destinos: Destino[] = [
    ...mesasEnUso(e)
      .filter((m) => m.estado === "abierta" && m.sesion && m.sesion.id !== origen.id)
      .map((m) => ({
        clave: `m${m.id}`,
        sesionId: Number(m.sesion!.id),
        texto: `Mesa ${m.id}`,
        detalle: m.sesion!.cliente ?? m.alias ?? "",
      })),
    ...e.cuentas
      .filter((c) => c.sesion.id !== origen.id)
      .map((c) => ({ clave: `c${c.id}`, sesionId: c.id, texto: c.nombre, detalle: "Cuenta abierta" })),
  ];
  // Con un solo destino posible viene elegido (26-pasar-1-de-2: había que tocarlo igual); con varios, nada
  // preseleccionado: lo elige quien pasa el consumo.
  const claveElegida = elegido ?? (destinos.length === 1 ? destinos[0].clave : null);
  const destino = destinos.find((d) => d.clave === claveElegida);
  const desde = mesa ? `Mesa ${mesa.id}` : `«${cuenta?.nombre ?? ""}»`;

  const pasar = async () => {
    if (!destino) return;
    const clave = intento.actual(JSON.stringify(["mover", origen.id, item.id, destino.sesionId, cantidad]));
    const todo = cantidad >= item.cant;
    const hecho = await accion.ejecutar(() =>
      mesa
        ? billar.moverConsumo(mesa.id, item.id, destino.sesionId, todo ? undefined : cantidad, clave)
        : billar.moverConsumoDeCuenta(cuenta!.id, item.id, destino.sesionId, todo ? undefined : cantidad, clave),
    );
    if (!hecho) return;
    intento.registrado();
    onClose();
  };

  return (
    <Modal
      abierto
      titulo={`Pasar ${item.nombre}`}
      subtitulo={`De ${desde} · ${item.cant}× · ${fmtMoney(item.precio)} c/u`}
      onClose={onClose}
      cerrarAlClicAfuera={false}
      ancho="max-w-lg"
      acciones={
        <>
          <BotonB onClick={onClose}>Cancelar</BotonB>
          <BotonB variante="verde" icono="check" disabled={!destino || accion.enviando} onClick={() => void pasar()}>
            {accion.enviando ? "Pasando…" : destino ? `Pasar a ${destino.texto}` : "Pasar"}
          </BotonB>
        </>
      }
    >
      <div className="space-y-4">
        {destinos.length === 0 ? (
          <Nota tono="gris">No hay otra mesa o cuenta abierta.</Nota>
        ) : (
          <div>
            <Rotulo icono="swap">¿A dónde?</Rotulo>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Destino">
              {destinos.map((d) => (
                <li key={d.clave} className="min-w-0">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={claveElegida === d.clave}
                    onClick={() => setElegido(d.clave)}
                    className={`w-full min-w-0 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      claveElegida === d.clave ? "border-primary bg-primary-50" : "border-borde bg-white hover:bg-muted"
                    }`}
                  >
                    <span className="block truncate text-[14px] font-bold text-texto">{d.texto}</span>
                    {d.detalle && <span className="block truncate text-xs text-texto-3">{d.detalle}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {item.cant > 1 && destinos.length > 0 && (
          <div>
            <Rotulo>¿Cuántas?</Rotulo>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                aria-label="Una menos"
                disabled={cantidad <= 1}
                onClick={() => setCantidad((c) => Math.max(1, c - 1))}
                className="flex h-11 w-11 items-center justify-center rounded-full text-lg font-bold ring-1 ring-inset ring-borde hover:bg-muted disabled:opacity-40"
              >
                −
              </button>
              <span className="w-12 text-center text-xl font-extrabold tabular-nums">
                {cantidad} <span className="text-sm font-semibold text-texto-3">de {item.cant}</span>
              </span>
              <button
                type="button"
                aria-label="Una más"
                disabled={cantidad >= item.cant}
                onClick={() => setCantidad((c) => Math.min(item.cant, c + 1))}
                className="flex h-11 w-11 items-center justify-center rounded-full text-lg font-bold ring-1 ring-inset ring-borde hover:bg-muted disabled:opacity-40"
              >
                +
              </button>
            </div>
          </div>
        )}
        <ErrorAccion texto={accion.error} />
      </div>
    </Modal>
  );
}
