import { useRef, useState } from "react";
import { Boton, ErrorMsg } from "../../../components/ui";
import { fmtFechaHora } from "../../../lib/format";
import { useApi } from "../../../lib/useApi";
import { apiPlata, type Bolsillo, type CompraPorAnotar, type Deuda, type EstadoPlata, type VentaPorQr } from "./apiPlata";
import { ComprasPorAnotar } from "./ComprasPorAnotar";
import { pistasDelCuadre } from "./plata.datos";
import { usePagarDeuda } from "./TeDeben";

type AlAnotar = (e: EstadoPlata, texto: string) => void;

/**
 * «Antes de guardar, fijate»: qué puede explicar que un cuadre no dé, con el
 * botón para anotarlo ahí mismo. Al anotar, el saldo de arriba cambia y se ve
 * si ya cuadra. Guardar la diferencia igual sigue siendo posible.
 */
export function PistasDelCuadre({
  dif,
  bolsillo,
  compras,
  deudas,
  onAnotado,
  onAnotar,
}: {
  dif: number;
  bolsillo: Bolsillo;
  compras: CompraPorAnotar[];
  deudas: Deuda[];
  onAnotado: AlAnotar;
  onAnotar: () => void;
}) {
  // Sólo hacen falta si al banco le falta plata: ahí puede haber una venta que no llegó.
  const buscar = bolsillo === "QR" && dif < 0;
  const ventas = useApi(() => (buscar ? apiPlata.ventasPorQr() : Promise.resolve<VentaPorQr[]>([])), [buscar]);
  const pistas = pistasDelCuadre({ dif, bolsillo, compras, deudas, ventas: ventas.datos ?? [] });
  if (pistas.length === 0) return null;
  return (
    <section aria-label="Qué puede ser" className="space-y-3 rounded-xl border border-borde p-3.5">
      <p className="text-[13px] font-bold text-texto">Antes de guardar, fijate:</p>
      {pistas.map((p) => (
        <div key={p.clave} className="space-y-2">
          <p className="text-[13px] text-texto-2">{p.texto}</p>
          {p.clave === "compras" && (
            <ComprasPorAnotar compras={p.compras} onListo={onAnotado} className="overflow-hidden rounded-xl border border-borde" />
          )}
          {p.clave === "venta" && <VentaDudosa venta={p.venta} onAnotado={onAnotado} />}
          {p.clave === "deuda" && <DeudaCobrada deuda={p.deuda} bolsillo={bolsillo} onAnotado={onAnotado} />}
          {p.clave === "anotar" && (
            <Boton variante="ghost" icono="plus" className="min-h-11" onClick={onAnotar}>
              Anotarlo
            </Boton>
          )}
        </div>
      ))}
    </section>
  );
}

function VentaDudosa({ venta: v, onAnotado }: { venta: VentaPorQr; onAnotado: AlAnotar }) {
  const enVuelo = useRef(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  async function noPagada() {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setEnviando(true);
    setError("");
    try {
      onAnotado(await apiPlata.ventaNoPagada(v.id), "Anotado: queda en «Te deben» hasta que te paguen.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      enVuelo.current = false;
      setEnviando(false);
    }
  }
  return (
    <>
      <p className="text-[13px] text-texto-3">
        <strong className="text-texto">{v.titulo}</strong> · {fmtFechaHora(v.en)}
      </p>
      <Boton variante="soft" className="min-h-11" disabled={enviando} onClick={() => void noPagada()}>
        {enviando ? "Guardando…" : "No me la pagaron"}
      </Boton>
      <ErrorMsg>{error}</ErrorMsg>
    </>
  );
}

function DeudaCobrada({ deuda: d, bolsillo, onAnotado }: { deuda: Deuda; bolsillo: Bolsillo; onAnotado: AlAnotar }) {
  const { enviando, error, pagar } = usePagarDeuda(d, onAnotado);
  return (
    <>
      <p className="text-[13px] text-texto-3">
        <strong className="text-texto">{d.titulo}</strong> · {fmtFechaHora(d.en)}
      </p>
      <Boton variante="soft" icono="check" className="min-h-11" disabled={enviando} onClick={() => void pagar(bolsillo)}>
        {enviando ? "Guardando…" : "Sí, ya me pagó"}
      </Boton>
      <ErrorMsg>{error}</ErrorMsg>
    </>
  );
}
