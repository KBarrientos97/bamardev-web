import { useState, type FormEvent } from "react";
import InputMonto from "../../../components/InputMonto";
import { Campo, Cargando, ErrorMsg, Input } from "../../../components/ui";
import { fmtFechaHora, fmtMoney } from "../../../lib/format";
import { leerMonto, montoParaEditar } from "../../../lib/montoTecleado";
import { useApi } from "../../../lib/useApi";
import { apiPlata, type EstadoPlata, type VentaPorQr } from "./apiPlata";
import { buscarVentas } from "./plata.datos";

const A_LA_VISTA = 6;

/**
 * «No me pagaron una venta»: se elige la venta por QR que no llegó y queda en
 * «Te deben». No cambia la venta ni la ganancia.
 */
export function FormNoPagada({
  id,
  enviar,
  onError,
}: {
  id: string;
  enviar: (accion: () => Promise<EstadoPlata>) => Promise<void>;
  onError: (texto: string) => void;
}) {
  const ventas = useApi(() => apiPlata.ventasPorQr(), []);
  const [elegida, setElegida] = useState<VentaPorQr | null>(null);
  const [q, setQ] = useState("");
  const [todas, setTodas] = useState(false);
  const [monto, setMonto] = useState("");
  const [nota, setNota] = useState("");

  function elegir(v: VentaPorQr | null) {
    setElegida(v);
    setMonto(v ? montoParaEditar(v.monto) : "");
    onError("");
  }

  function guardar(ev: FormEvent) {
    ev.preventDefault();
    if (!elegida) return onError("Elegí la venta que no te pagaron.");
    const m = leerMonto(monto);
    if (m == null || m <= 0) return onError("Poné cuánto no te pagaron.");
    if (m > elegida.monto) return onError(`De esa venta se cobró ${fmtMoney(elegida.monto)} por QR: no puede ser más.`);
    void enviar(() => apiPlata.ventaNoPagada(elegida.id, { monto: m, ...(nota.trim() ? { nota: nota.trim() } : {}) }));
  }

  const encontradas = buscarVentas(ventas.datos ?? [], q);
  const visibles = todas ? encontradas : encontradas.slice(0, A_LA_VISTA);

  return (
    <form id={id} onSubmit={guardar} className="space-y-4">
      {elegida ? (
        <>
          <div className="flex items-start justify-between gap-3 rounded-xl border border-primary bg-primary-50 px-3.5 py-2.5">
            <p className="min-w-0 text-[13px] text-texto-2">
              <strong className="block text-sm text-texto">{elegida.titulo}</strong>
              {fmtFechaHora(elegida.en)}
            </p>
            <button
              type="button"
              className="min-h-8 shrink-0 text-[13px] font-semibold text-primary-700 underline underline-offset-2"
              onClick={() => elegir(null)}
            >
              Cambiar
            </button>
          </div>
          <Campo label="¿Cuánto no te pagaron?">
            <InputMonto value={monto} onChange={setMonto} placeholder="0,00" className="text-lg font-bold" />
          </Campo>
          <Campo label="Nota (opcional)">
            <Input value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder="Ej. dejó el celular en prenda" />
          </Campo>
        </>
      ) : ventas.error && !ventas.datos ? (
        <ErrorMsg onReintentar={ventas.recargar}>{ventas.error}</ErrorMsg>
      ) : !ventas.datos ? (
        <Cargando />
      ) : ventas.datos.length === 0 ? (
        <p className="text-[13px] text-texto-3">No hay ventas por QR en los últimos 14 días.</p>
      ) : (
        <div>
          <p id="plata-no-pagada" className="mb-1.5 text-[13px] font-semibold text-texto-2">
            ¿Cuál no te pagaron?
          </p>
          {ventas.datos.length > A_LA_VISTA && (
            <Input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setTodas(false);
              }}
              placeholder="Buscá por monto, mesa o producto"
              aria-label="Buscar la venta"
              className="mb-2"
            />
          )}
          <ul aria-labelledby="plata-no-pagada" className="divide-y divide-borde overflow-hidden rounded-xl border border-borde">
            {visibles.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  className="flex min-h-12 w-full items-center justify-between gap-3 px-3.5 py-2 text-left hover:bg-primary-50"
                  onClick={() => elegir(v)}
                >
                  <span className="min-w-0 text-[13px] text-texto-3">
                    <span className="block font-semibold text-texto">{v.titulo}</span>
                    {fmtFechaHora(v.en)}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-sm font-bold text-texto">{fmtMoney(v.monto)}</span>
                </button>
              </li>
            ))}
            {visibles.length === 0 && <li className="px-3.5 py-3 text-[13px] text-texto-3">No hay ninguna así en los últimos 14 días.</li>}
          </ul>
          {encontradas.length > visibles.length && (
            <button
              type="button"
              className="mt-1 min-h-11 text-[13px] font-semibold text-primary-700"
              onClick={() => setTodas(true)}
            >
              Ver las {encontradas.length} ventas
            </button>
          )}
        </div>
      )}
    </form>
  );
}
