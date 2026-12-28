import { useState, type FormEvent } from "react";
import { CampoCategoria } from "../../../components/CategoriasGasto";
import InputMonto from "../../../components/InputMonto";
import { CampoSucursalGasto } from "../../../components/SucursalGasto";
import { Campo, ErrorMsg, Input } from "../../../components/ui";
import { api } from "../../../lib/api";
import { hoyIso } from "../../../lib/gastos";
import { leerMonto } from "../../../lib/montoTecleado";
import { useApi } from "../../../lib/useApi";
import { useSucursalDelGasto } from "../../../lib/useSucursalGasto";
import { apiPlata, type Bolsillo, type EstadoPlata } from "./apiPlata";
import { Chip } from "./Chip";
import { NOMBRE_BOLSILLO } from "./plata.datos";

/**
 * «Pagué un gasto» (hielo, vasos, luz) sin salir de Mi plata: crea el gasto
 * operativo ya pagado, el mismo que se cargaría en Gastos operativos. Es un
 * solo registro: resta de la plata y está en la ganancia. Los sueldos no se
 * ofrecen: van en «Pagar al personal», que anota a quién y qué período.
 */
export function FormGastoPagado({
  id,
  enviar,
  onError,
}: {
  id: string;
  enviar: (accion: () => Promise<EstadoPlata>) => Promise<void>;
  onError: (texto: string) => void;
}) {
  const categorias = useApi(() => api.getCategoriasGasto(), []);
  const sucursal = useSucursalDelGasto({ actual: null, sugerida: null });
  const [concepto, setConcepto] = useState("");
  const [categoria, setCategoria] = useState("");
  const [monto, setMonto] = useState("");
  const [bolsillo, setBolsillo] = useState<Bolsillo | null>(null);

  function guardar(ev: FormEvent) {
    ev.preventDefault();
    const m = leerMonto(monto);
    if (!concepto.trim()) return onError("Escribí qué pagaste.");
    if (!categoria) return onError("Elegí una categoría.");
    if (!bolsillo) return onError("Elegí de dónde salió la plata.");
    if (m == null || m <= 0) return onError("Poné cuánto fue.");
    const falta = sucursal.validar();
    if (falta) return onError(falta);
    void enviar(async () => {
      await api.crearGasto({
        concepto: concepto.trim(),
        categoria,
        monto: m,
        fecha: hoyIso(),
        pagado: true,
        metodoPago: bolsillo,
        sucursalId: sucursal.paraEnviar(),
      });
      return apiPlata.estado();
    });
  }

  return (
    <form id={id} onSubmit={guardar} className="space-y-4">
      <Campo label="¿Qué pagaste?">
        <Input value={concepto} maxLength={120} onChange={(e) => setConcepto(e.target.value)} placeholder="Ej. hielo, vasos, servilletas" />
      </Campo>
      {categorias.error && !categorias.datos ? (
        <ErrorMsg onReintentar={categorias.recargar}>{categorias.error}</ErrorMsg>
      ) : (
        <CampoCategoria categorias={(categorias.datos ?? []).filter((c) => c.codigo !== "SUELDOS")} valor={categoria} onChange={setCategoria} />
      )}
      <CampoSucursalGasto control={sucursal} />
      <div>
        <p id="plata-gasto-bolsillo" className="mb-1.5 text-[13px] font-semibold text-texto-2">
          ¿De dónde salió?
        </p>
        <div role="group" aria-labelledby="plata-gasto-bolsillo" className="flex gap-2">
          {(["QR", "EFECTIVO"] as const).map((b) => (
            <Chip key={b} activo={bolsillo === b} onClick={() => setBolsillo(b)}>
              {NOMBRE_BOLSILLO[b]}
            </Chip>
          ))}
        </div>
      </div>
      <Campo label="Monto">
        <InputMonto value={monto} onChange={setMonto} placeholder="0,00" className="text-lg font-bold" />
      </Campo>
    </form>
  );
}
