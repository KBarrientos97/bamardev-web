import { useRef, useState } from "react";
import { Boton, Campo, ErrorMsg, Input, Modal } from "../../../components/ui";
import { parsearMonto } from "../../../lib/dinero";
import { apiSocios, type ConfigSocios as Config } from "./apiSocios";
import { estadoSuma, sumaActivos } from "./socios.datos";

interface FilaBorrador {
  /** Sin id: un socio nuevo. */
  id?: number;
  /** Para la `key` de las nuevas, que todavía no tienen id. */
  clave: number;
  nombre: string;
  porcentaje: string;
  activo: boolean;
}

/**
 * Quiénes son los socios y cómo se reparte: el porcentaje de cada uno, la
 * reserva, qué pasa con una pérdida y si los socios retiran plata a cuenta.
 *
 * Los porcentajes de los activos tienen que sumar 100 (el botón se apaga si no
 * y la suma se ve en vivo). Un socio que se quita se borra si no tiene retiros
 * ni cierres; si los tiene, el servidor lo desactiva (un mes viejo lo nombra).
 */
export function ConfigSocios({ config, onClose, onGuardado }: { config: Config | null; onClose: () => void; onGuardado: () => void }) {
  const siguiente = useRef(1);
  const nuevaClave = () => siguiente.current++;
  const [filas, setFilas] = useState<FilaBorrador[]>(() =>
    (config?.socios ?? []).map((s) => ({ id: s.id, clave: nuevaClave(), nombre: s.nombre, porcentaje: String(s.porcentaje), activo: s.activo })),
  );
  const [reserva, setReserva] = useState(config && config.ajustes.reservaPct > 0 ? String(config.ajustes.reservaPct) : "");
  const [arrastrar, setArrastrar] = useState(config?.ajustes.arrastrarPerdidas ?? true);
  const [retiros, setRetiros] = useState(config?.ajustes.registrarRetiros ?? false);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const enVuelo = useRef(false);

  const numero = (t: string) => parsearMonto(t) ?? 0;
  const suma = sumaActivos(filas.map((f) => ({ porcentaje: numero(f.porcentaje), activo: f.activo })));
  const hayActivos = filas.some((f) => f.activo);
  const estado = estadoSuma(suma, hayActivos);

  const cambiar = (clave: number, cambio: Partial<FilaBorrador>) => setFilas((fs) => fs.map((f) => (f.clave === clave ? { ...f, ...cambio } : f)));

  async function guardar() {
    if (enVuelo.current) return;
    const nombres = filas.map((f) => f.nombre.trim());
    if (nombres.some((n) => n.length < 2)) return setError("Cada socio necesita un nombre de 2 letras o más.");
    if (new Set(nombres.map((n) => n.toLowerCase())).size !== nombres.length) return setError("Dos socios no pueden llamarse igual.");
    if (!estado.ok) return setError(`Los porcentajes de los socios activos tienen que sumar 100 %. ${estado.texto}.`);
    const reservaPct = reserva.trim() ? parsearMonto(reserva) : 0;
    if (reservaPct == null || reservaPct < 0 || reservaPct > 100) return setError("La reserva va de 0 a 100 %.");
    enVuelo.current = true;
    setGuardando(true);
    setError("");
    try {
      await apiSocios.guardar({
        ajustes: { reservaPct, arrastrarPerdidas: arrastrar, registrarRetiros: retiros },
        socios: filas.map((f) => ({ id: f.id, nombre: f.nombre.trim(), porcentaje: numero(f.porcentaje), activo: f.activo })),
      });
      onGuardado();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
      enVuelo.current = false;
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo="Socios y reparto"
      ancho="max-w-lg"
      cerrarAlClicAfuera={false}
      onClose={() => !guardando && onClose()}
      acciones={
        <>
          <Boton variante="ghost" className="min-h-11" onClick={onClose} disabled={guardando}>
            Cancelar
          </Boton>
          <Boton icono="save" className="min-h-11" onClick={() => void guardar()} disabled={guardando || !estado.ok}>
            {guardando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-5">
        <section aria-label="Socios" className="space-y-3">
          {filas.map((f) => (
            <div key={f.clave} className="space-y-2 rounded-xl border border-borde p-3">
              <Campo label="Nombre">
                <Input value={f.nombre} maxLength={60} onChange={(e) => cambiar(f.clave, { nombre: e.target.value })} />
              </Campo>
              <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
                <div className="w-28">
                  <Campo label="Porcentaje">
                    <span className="flex items-center gap-2">
                      <Input inputMode="decimal" value={f.porcentaje} onChange={(e) => cambiar(f.clave, { porcentaje: e.target.value })} />
                      <span aria-hidden="true" className="text-sm font-semibold text-texto-3">
                        %
                      </span>
                    </span>
                  </Campo>
                </div>
                <label className="flex min-h-11 items-center gap-2 text-sm text-texto-2">
                  <input type="checkbox" className="h-4 w-4" checked={f.activo} onChange={(e) => cambiar(f.clave, { activo: e.target.checked })} />
                  Activo
                </label>
                <Boton variante="ghost" className="ml-auto min-h-11" onClick={() => setFilas((fs) => fs.filter((x) => x.clave !== f.clave))}>
                  Quitar
                </Boton>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Boton variante="ghost" icono="plus" className="min-h-11" onClick={() => setFilas((fs) => [...fs, { clave: nuevaClave(), nombre: "", porcentaje: "", activo: true }])} disabled={filas.length >= 20}>
              Agregar socio
            </Boton>
            <span
              role="status"
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${estado.ok ? "bg-primary-50 text-primary-700" : "bg-warning-bg text-warning-text"}`}
            >
              {estado.texto}
            </span>
          </div>
        </section>

        <section aria-label="Cómo se reparte" className="space-y-4">
          <Campo label="Reserva (opcional)" hint="Un porcentaje de la ganancia que se aparta antes de repartir.">
            <span className="flex items-center gap-2">
              <Input inputMode="decimal" value={reserva} onChange={(e) => setReserva(e.target.value)} className="max-w-28" />
              <span aria-hidden="true" className="text-sm font-semibold text-texto-3">
                %
              </span>
            </span>
          </Campo>
          <label className="flex items-start gap-3 text-sm text-texto-2">
            <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={arrastrar} onChange={(e) => setArrastrar(e.target.checked)} />
            <span>Si un mes da pérdida, descontarla de los meses siguientes.</span>
          </label>
          <label className="flex items-start gap-3 text-sm text-texto-2">
            <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={retiros} onChange={(e) => setRetiros(e.target.checked)} />
            <span>Los socios retiran plata a cuenta durante el mes.</span>
          </label>
        </section>

        <ul className="space-y-1.5 text-xs text-texto-3">
          <li>¿Un socio cobra sueldo por atender? Cargalo en Gastos operativos › Sueldos: se descuenta antes de repartir.</li>
          <li>Un retiro de un socio no es un gasto: no baja la ganancia, se descuenta de lo que le toca.</li>
          <li>La ganancia no siempre es plata en mano: puede estar en mercadería o en fiado por cobrar.</li>
        </ul>
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}
