import { useRef, useState } from "react";
import { Boton, ErrorMsg } from "../../../components/ui";
import { fmtFechaHora, fmtMoney } from "../../../lib/format";
import { apiPlata, type Bolsillo, type Deuda, type EstadoPlata } from "./apiPlata";
import { NOMBRE_BOLSILLO } from "./plata.datos";

/**
 * Las ventas por QR que no pagaron (Kevin, 27-dic: dejaron un celular en
 * prenda). La venta y la ganancia no cambian; acá se ve que falta esa plata, y
 * con «Ya me pagó» entra.
 */
export function TeDeben({ deudas, onListo }: { deudas: Deuda[]; onListo: (e: EstadoPlata, texto: string) => void }) {
  if (deudas.length === 0) return null;
  return (
    <section className="card overflow-hidden" aria-label="Te deben">
      <h2 className="px-4 pb-1 pt-3 text-sm font-bold text-texto sm:px-5">
        Te deben {fmtMoney(deudas.reduce((t, d) => t + d.monto, 0))}
      </h2>
      <ul className="divide-y divide-borde">
        {deudas.map((d) => (
          <FilaDeuda key={d.id} deuda={d} onListo={onListo} />
        ))}
      </ul>
    </section>
  );
}

function FilaDeuda({ deuda: d, onListo }: { deuda: Deuda; onListo: (e: EstadoPlata, texto: string) => void }) {
  const [eligiendo, setEligiendo] = useState(false);
  const { enviando, error, pagar } = usePagarDeuda(d, onListo);
  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm text-texto">
          <span className="font-semibold">{d.titulo}</span>
          <span className="block text-xs text-texto-3">
            {fmtFechaHora(d.en)}
            {d.nota ? ` · ${d.nota}` : ""}
          </span>
        </p>
        <span className="shrink-0 whitespace-nowrap text-sm font-bold text-texto">{fmtMoney(d.monto)}</span>
      </div>
      {eligiendo ? (
        <div role="group" aria-label={`Cómo te pagó ${d.titulo}`} className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-semibold text-texto-2">¿Cómo te pagó?</span>
          {(["QR", "EFECTIVO"] as const).map((b) => (
            <Boton
              key={b}
              variante="soft"
              icono={b === "QR" ? "qr" : "billetera"}
              className="min-h-11"
              disabled={enviando}
              onClick={() => void pagar(b)}
            >
              {NOMBRE_BOLSILLO[b]}
            </Boton>
          ))}
          <Boton variante="ghost" className="min-h-11" disabled={enviando} onClick={() => setEligiendo(false)}>
            Cancelar
          </Boton>
        </div>
      ) : (
        <Boton variante="soft" icono="check" className="mt-2.5 min-h-11" onClick={() => setEligiendo(true)}>
          Ya me pagó
        </Boton>
      )}
      <ErrorMsg>{error}</ErrorMsg>
    </li>
  );
}

/** «Ya me pagó», una sola vez aunque se toque dos veces. */
export function usePagarDeuda(d: Pick<Deuda, "id" | "titulo" | "monto">, onListo: (e: EstadoPlata, texto: string) => void) {
  const enVuelo = useRef(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  async function pagar(bolsillo: Bolsillo) {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setEnviando(true);
    setError("");
    try {
      onListo(
        await apiPlata.yaMePago(d.id, bolsillo),
        `Anotado: te pagaron ${fmtMoney(d.monto)} ${bolsillo === "QR" ? "por QR" : "en efectivo"}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      enVuelo.current = false;
      setEnviando(false);
    }
  }
  return { enviando, error, pagar };
}
