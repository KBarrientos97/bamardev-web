import { useRef, useState } from "react";
import InputMonto from "../../../components/InputMonto";
import { Boton, ErrorMsg } from "../../../components/ui";
import { fmtFecha, fmtMoney } from "../../../lib/format";
import { leerMonto } from "../../../lib/montoTecleado";
import { apiPlata, type CompraPorAnotar, type EstadoPlata } from "./apiPlata";

/** Las que se ven de entrada; el resto, con «Ver las otras». */
const A_LA_VISTA = 3;

/**
 * Las compras cargadas en Inventario que todavía no dicen con qué se pagaron
 * (Kevin, 27-dic): «26 dic · 24 Paceñas · Bs 392 — ¿Cómo la pagaste?» y un
 * toque. El monto y la nota salen de la compra: no se escribe nada otra vez.
 */
export function ComprasPorAnotar({
  compras,
  onListo,
  className = "card overflow-hidden",
}: {
  compras: CompraPorAnotar[];
  onListo: (e: EstadoPlata, texto: string) => void;
  className?: string;
}) {
  const [todas, setTodas] = useState(false);
  if (compras.length === 0) return null;
  // La más nueva arriba, como el resto de las listas.
  const orden = [...compras].reverse();
  const visibles = todas ? orden : orden.slice(0, A_LA_VISTA);
  const total = compras.reduce((t, c) => t + c.falta, 0);
  return (
    <section className={className} aria-label="Compras sin anotar cómo se pagaron">
      <div className="px-4 pb-1 pt-3 sm:px-5">
        <h2 className="text-sm font-bold text-texto">{compras.length === 1 ? "¿Cómo pagaste esta compra?" : "¿Cómo pagaste estas compras?"}</h2>
        <p className="mt-0.5 text-xs text-texto-3">
          {compras.length === 1 ? "Está" : `Son ${compras.length} por ${fmtMoney(total)} y están`} en Inventario, pero falta decir de
          dónde salió la plata.
        </p>
      </div>
      <ul className="divide-y divide-borde">
        {visibles.map((c) => (
          <Compra key={c.id} compra={c} onListo={onListo} />
        ))}
      </ul>
      {orden.length > visibles.length && (
        <button
          type="button"
          className="min-h-11 w-full border-t border-borde px-4 text-[13px] font-semibold text-primary-700 hover:bg-primary-50"
          onClick={() => setTodas(true)}
        >
          {orden.length - visibles.length === 1 ? "Ver la otra" : `Ver las otras ${orden.length - visibles.length}`}
        </button>
      )}
    </section>
  );
}

/** Si ese bolsillo ya se contó después de la compra, anotarla no lo baja otra vez. */
function textoContada({ qr, efectivo }: CompraPorAnotar["contada"]): string | null {
  if (qr && efectivo) return "Ya contaste la plata después de esta compra: queda anotada y no se resta otra vez.";
  if (qr) return "Si fue por QR, ya cuadraste el banco después: no se resta otra vez.";
  if (efectivo) return "Si fue en efectivo, ya lo contaste después: no se resta otra vez.";
  return null;
}

function Compra({ compra: c, onListo }: { compra: CompraPorAnotar; onListo: (e: EstadoPlata, texto: string) => void }) {
  const [partida, setPartida] = useState(false);
  const [efectivo, setEfectivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const enVuelo = useRef(false);
  const efNum = leerMonto(efectivo);
  const porQr = efNum != null ? Math.round((c.falta - efNum) * 100) / 100 : null;
  const partidaValida = efNum != null && efNum > 0 && porQr != null && porQr > 0;
  const contada = textoContada(c.contada);

  async function pagar(ef: number, qr: number, como: string) {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setEnviando(true);
    setError("");
    try {
      onListo(await apiPlata.pagarCompra(c.id, ef, qr), `Anotado: ${c.titulo}, ${fmtMoney(c.falta)} ${como}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      enVuelo.current = false;
      setEnviando(false);
    }
  }

  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm text-texto">
          <span className="text-texto-3">{fmtFecha(`${c.dia}T12:00:00`)} · </span>
          <span className="font-semibold">{c.titulo}</span>
          {c.falta < c.total && <span className="block text-xs text-texto-3">Falta anotar esto de {fmtMoney(c.total)}</span>}
        </p>
        <span className="shrink-0 whitespace-nowrap text-sm font-bold text-texto">{fmtMoney(c.falta)}</span>
      </div>
      {partida ? (
        <div className="mt-2.5 space-y-2.5 rounded-xl bg-slate-100 p-3">
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">¿Cuánto pagaste en efectivo?</span>
            <InputMonto value={efectivo} onChange={setEfectivo} placeholder="0,00" autoFocus className="text-lg font-bold" />
          </label>
          <p role="status" className="text-[13px] text-texto-2">
            {partidaValida ? (
              <>
                El resto, por QR: <strong className="text-texto">{fmtMoney(porQr)}</strong>
              </>
            ) : (
              `Poné menos de ${fmtMoney(c.falta)}: el resto va por QR.`
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Boton
              icono="check"
              className="min-h-11"
              disabled={!partidaValida || enviando}
              onClick={() => void pagar(efNum!, porQr!, "en dos partes")}
            >
              {enviando ? "Guardando…" : "Guardar"}
            </Boton>
            <Boton variante="ghost" className="min-h-11" disabled={enviando} onClick={() => setPartida(false)}>
              Cancelar
            </Boton>
          </div>
        </div>
      ) : (
        <div role="group" aria-label={`Cómo pagaste ${c.titulo}`} className="mt-2.5 flex flex-wrap gap-2">
          <Boton variante="soft" icono="billetera" className="min-h-11" disabled={enviando} onClick={() => void pagar(c.falta, 0, "en efectivo")}>
            Efectivo
          </Boton>
          <Boton variante="soft" icono="qr" className="min-h-11" disabled={enviando} onClick={() => void pagar(0, c.falta, "por QR")}>
            QR
          </Boton>
          <Boton variante="ghost" className="min-h-11" disabled={enviando} onClick={() => setPartida(true)}>
            Una parte y una parte
          </Boton>
        </div>
      )}
      {contada && <p className="mt-2 text-xs text-texto-3">{contada}</p>}
      <ErrorMsg>{error}</ErrorMsg>
    </li>
  );
}
