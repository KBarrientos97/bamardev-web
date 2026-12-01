import { useRef, useState } from "react";
import InputMonto from "../../components/InputMonto";
import { Boton, Campo, ErrorMsg, Input, Modal } from "../../components/ui";
import { fmtMoney, fmtPlata } from "../../lib/format";
import { leerMonto, montoParaEditar } from "../../lib/montoTecleado";
import { apiPasteleria } from "../../lib/pasteleria/api";
import { descripcionDeExtra, LARGO_DESCRIPCION, precioDeExtra } from "../../lib/pasteleria/carrito";
import { mensajeDe } from "../../lib/pasteleria/reglas";
import { useApi } from "../../lib/useApi";
import type { Producto } from "../../types";

/**
 * «Extra personalizado»: qué es y cuánto cuesta. Si el negocio todavía no tiene
 * el producto, se crea al agregar el primero (`POST /precio-libre/extra`, que
 * es idempotente).
 */
export default function DialogoExtra({
  producto,
  onAgregar,
  onCreado,
  onClose,
}: {
  /** El producto de precio libre del catálogo; null = hay que crearlo. */
  producto: Producto | null;
  onAgregar: (producto: Producto, descripcion: string, precio: number) => void;
  /** Se creó el producto: el catálogo tiene que volver a pedirse. */
  onCreado: () => void;
  onClose: () => void;
}) {
  const [descripcion, setDescripcion] = useState("");
  const [precio, setPrecio] = useState("");
  const [error, setError] = useState("");
  const [creando, setCreando] = useState(false);
  const enVuelo = useRef(false);
  // «Usados antes»: si no se pueden leer, el diálogo es el mismo sin ellos.
  const usados = useApi(() => apiPasteleria.sugerencias().catch(() => []), []);
  const monto = precioDeExtra(leerMonto(precio));

  async function agregar() {
    setError("");
    const texto = descripcionDeExtra(descripcion);
    if (!texto) return setError("Escribí qué es.");
    if (monto == null) return setError("Poné cuánto cuesta.");
    if (producto) return onAgregar(producto, texto, monto);
    if (enVuelo.current) return;
    enVuelo.current = true;
    setCreando(true);
    try {
      const creado = await apiPasteleria.crearExtra();
      onCreado();
      onAgregar(creado, texto, monto);
    } catch (e) {
      setError(mensajeDe(e, "No se pudo preparar el extra personalizado."));
    } finally {
      enVuelo.current = false;
      setCreando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo="Extra personalizado"
      onClose={onClose}
      ancho="max-w-md"
      cerrarAlClicAfuera={false}
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose}>
            Cancelar
          </Boton>
          <Boton type="submit" form="form-extra" disabled={creando}>
            {creando ? "Preparando…" : monto == null ? "Agregar" : `Agregar · ${fmtMoney(monto)}`}
          </Boton>
        </>
      }
    >
      <form
        id="form-extra"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void agregar();
        }}
      >
        <Campo label="¿Qué es?">
          <Input
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            maxLength={LARGO_DESCRIPCION}
            placeholder="Figura en fondant"
            autoFocus
            autoComplete="off"
          />
        </Campo>
        <Campo label="Precio (Bs)">
          <InputMonto value={precio} onChange={setPrecio} placeholder="0,00" className="text-lg font-bold" />
        </Campo>
        {!!usados.datos?.length && (
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-texto-2">Usados antes</p>
            <div className="flex flex-wrap gap-2">
              {usados.datos.map((s) => (
                <button
                  key={s.descripcion}
                  type="button"
                  onClick={() => {
                    setDescripcion(s.descripcion);
                    setPrecio(montoParaEditar(s.precio));
                    setError("");
                  }}
                  className="rounded-xl border border-dashed border-borde bg-white px-3 py-2 text-[13px] text-texto-2 hover:border-primary hover:bg-primary-50 hover:text-primary-700"
                >
                  {s.descripcion} · {fmtPlata(s.precio)}
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="text-xs text-texto-4">
          No descuenta inventario. Sale con este nombre en el pedido, el comprobante y los reportes.
        </p>
        <ErrorMsg>{error}</ErrorMsg>
      </form>
    </Modal>
  );
}
