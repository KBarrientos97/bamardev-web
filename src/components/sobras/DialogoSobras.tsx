import { useState } from "react";
import { api } from "../../lib/api";
import {
  filasDeSobras,
  leerCantidadSobra,
  MAX_NOMBRE_SOBRA,
  MAX_SOBRAS,
  renglonesAGuardar,
  type FilaSobra,
  type SobrasDeCaja,
} from "../../lib/sobras";
import { Boton, ErrorMsg, Modal } from "../ui";

/**
 * «Comida que sobró»: la ventana de anotar. La misma para el cajero en el cierre
 * de su caja y para el encargado en Supervisión.
 *
 * Una fila por cosa con − y +, todo en 0: se toca sólo lo que sobró. Guardar con
 * todo en 0 también vale y el botón lo dice («No sobró nada»): así el dueño
 * distingue el turno en que no quedó nada del que nadie anotó.
 *
 * Guardar reemplaza lo anotado en ese turno: dos toques no lo anotan dos veces y
 * corregir es abrir y volver a guardar.
 */
export default function DialogoSobras({
  cajaId,
  sobras,
  subtitulo,
  onClose,
  onGuardado,
}: {
  cajaId: number;
  sobras: SobrasDeCaja;
  /** De quién es la caja, cuando no es la propia. */
  subtitulo?: string;
  onClose: () => void;
  onGuardado: (nuevas: SobrasDeCaja) => void;
}) {
  const [filas, setFilas] = useState<FilaSobra[]>(() => filasDeSobras(sobras));
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");

  const cambiar = (indice: number, cambio: Partial<FilaSobra>) => {
    setError("");
    setFilas((fs) => fs.map((f, i) => (i === indice ? { ...f, ...cambio } : f)));
  };
  const sumar = (indice: number, n: number) => {
    const actual = leerCantidadSobra(filas[indice].texto) ?? 0;
    // A centavos: 0,1 + 1 no puede dejar 1,1000000000000001 en el campo.
    const nuevo = Math.min(9999, Math.max(0, Math.round((actual + n) * 100) / 100));
    cambiar(indice, { texto: nuevo === 0 ? "" : String(nuevo).replace(".", ",") });
  };

  const nada = filas.every((f) => leerCantidadSobra(f.texto) === 0);

  async function guardar() {
    if (procesando) return;
    const r = renglonesAGuardar(filas);
    if ("error" in r) return setError(r.error);
    setProcesando(true);
    setError("");
    try {
      onGuardado(await api.anotarSobras(cajaId, r.items));
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo guardar. Probá de nuevo.");
      setProcesando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo="Comida que sobró"
      subtitulo={subtitulo}
      onClose={onClose}
      ancho="max-w-md"
      cerrarAlClicAfuera={false}
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose} disabled={procesando}>
            Cancelar
          </Boton>
          <Boton onClick={() => void guardar()} disabled={procesando}>
            {procesando ? "Guardando…" : nada ? "No sobró nada" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-balance text-[13px] text-texto-3">
          Poné cuánto quedó cocido sin vender. Lo que no sobró dejalo en 0. No cambia la plata de la caja.
        </p>
        <ErrorMsg>{error}</ErrorMsg>
        <ul className="divide-y divide-borde-soft">
          {filas.map((f, i) => {
            const rotulo = f.nombre.trim() || "otra cosa";
            return (
              <li key={i} className="flex items-center gap-2 py-2">
                {f.libre ? (
                  <input
                    value={f.nombre}
                    maxLength={MAX_NOMBRE_SOBRA}
                    autoFocus
                    onChange={(e) => cambiar(i, { nombre: e.target.value })}
                    placeholder="¿Qué sobró?"
                    aria-label="Qué otra cosa sobró"
                    className="h-11 min-w-0 flex-1 rounded-lg border border-borde px-3 text-[14px] outline-none focus:border-primary"
                  />
                ) : (
                  <span className="min-w-0 flex-1 break-words text-[14px] font-semibold text-texto">{f.nombre}</span>
                )}
                <button
                  type="button"
                  onClick={() => sumar(i, -1)}
                  disabled={leerCantidadSobra(f.texto) === 0}
                  aria-label={`Quitar uno de ${rotulo}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-borde text-lg text-texto-2 disabled:opacity-40"
                >
                  −
                </button>
                <input
                  value={f.texto}
                  inputMode="decimal"
                  autoComplete="off"
                  onChange={(e) => {
                    // Lo que no es una cantidad no entra: queda lo de antes.
                    if (leerCantidadSobra(e.target.value) != null) cambiar(i, { texto: e.target.value });
                  }}
                  onFocus={(e) => e.target.select()}
                  placeholder="0"
                  aria-label={`Cuánto sobró de ${rotulo}`}
                  className="h-11 w-14 shrink-0 rounded-lg border border-borde px-1 text-center text-[16px] font-bold tabular-nums outline-none placeholder:font-normal placeholder:text-texto-4 focus:border-primary"
                />
                <button
                  type="button"
                  onClick={() => sumar(i, 1)}
                  aria-label={`Agregar uno de ${rotulo}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-borde text-lg text-texto-2"
                >
                  +
                </button>
              </li>
            );
          })}
        </ul>
        {filas.length < MAX_SOBRAS && (
          <button
            type="button"
            onClick={() => setFilas((fs) => [...fs, { nombre: "", texto: "", libre: true }])}
            className="min-h-11 text-[13px] font-semibold text-primary-700 underline"
          >
            + Otra cosa
          </button>
        )}
      </div>
    </Modal>
  );
}
