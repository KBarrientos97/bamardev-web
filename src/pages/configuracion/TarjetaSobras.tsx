import { useState } from "react";
import { Icon } from "../../components/Icon";
import { AvisoOk, Boton, ErrorMsg, Input, useAviso } from "../../components/ui";
import { api } from "../../lib/api";
import { MAX_NOMBRE_SOBRA, MAX_SOBRAS, mismaSobra, SOBRAS_SUGERIDAS, type ConfigSobras } from "../../lib/sobras";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";
import { SiNo, Tarjeta } from "../tickets/piezas";

/**
 * Configuración › Caja › «Comida que sobró» (1-ene-2027): si el cajero anota lo
 * cocido que quedó al cerrar, y qué se le pregunta.
 *
 * Apagado de fábrica: el cierre y la Supervisión son los de siempre. Al prenderlo
 * sin lista arranca con las presas, el arroz y la papa, para que quede andando con
 * un toque; el dueño saca y agrega lo suyo. Cambiar la lista no toca lo ya anotado.
 *
 * Con un servidor que todavía no lo conoce (o sin permiso) la tarjeta no aparece.
 */
export function TarjetaSobras() {
  const { fijarUsaSobras } = useAuth();
  const estado = useApi(() => api.configSobras(), []);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [guardado, setGuardado] = useAviso(4000);
  const [nueva, setNueva] = useState("");

  if (estado.error || !estado.datos) return null;
  const { activo, lista } = estado.datos;

  const cambiar = async (cambio: Partial<ConfigSobras>) => {
    setProcesando(true);
    setError("");
    try {
      const queda = await api.cambiarConfigSobras(cambio);
      estado.setDatos(queda);
      // Con esto aparece (o se va) su reporte sin volver a entrar.
      fijarUsaSobras(queda.activo);
      setGuardado("Guardado");
      return true;
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo guardar el cambio");
      return false;
    } finally {
      setProcesando(false);
    }
  };

  const alternar = (prender: boolean) =>
    void cambiar(prender && lista.length === 0 ? { activo: true, lista: [...SOBRAS_SUGERIDAS] } : { activo: prender });

  const quitar = (nombre: string) => {
    const queda = lista.filter((n) => n !== nombre);
    // Sin nada que preguntar se apaga: prendido y vacío, el servidor no lo acepta.
    void cambiar(queda.length === 0 ? { activo: false, lista: queda } : { lista: queda });
  };

  const agregar = async () => {
    const nombre = nueva.trim();
    if (!nombre || procesando) return;
    if (lista.some((n) => mismaSobra(n, nombre))) return setError(`«${nombre}» ya está en la lista.`);
    if (await cambiar({ lista: [...lista, nombre] })) setNueva("");
  };

  return (
    <Tarjeta titulo="Comida que sobró">
      <AvisoOk>{guardado}</AvisoOk>
      <ErrorMsg>{error}</ErrorMsg>
      <div className={procesando ? "pointer-events-none opacity-60" : undefined}>
        <SiNo
          activo={activo}
          onCambiar={alternar}
          etiqueta="Anotar la comida que sobró al cerrar la caja"
          detalle={
            activo
              ? "Prendido: al cerrar su caja, el cajero anota lo cocido que quedó. Vos lo ves en Supervisión y lo podés anotar o corregir, y en Reportes está el total del mes."
              : "Apagado: la caja cierra como siempre. Sirve para saber cuántas presas, arroz o papa se pierden por día."
          }
        />
        {activo && (
          <div className="mt-3 border-t border-borde-soft pt-3">
            <p className="mb-2 text-[13px] font-semibold text-texto-2">Qué se anota</p>
            <ul className="flex flex-wrap gap-2">
              {lista.map((n) => (
                <li
                  key={n}
                  className="flex min-w-0 items-center gap-1 rounded-full border border-borde bg-white pl-3.5 text-[13px] font-semibold text-texto"
                >
                  <span className="min-w-0 break-words py-1.5">{n}</span>
                  <button
                    type="button"
                    onClick={() => quitar(n)}
                    aria-label={`Quitar ${n} de la lista`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-texto-3 hover:bg-muted"
                  >
                    <Icon name="x" size={14} />
                  </button>
                </li>
              ))}
            </ul>
            {lista.length < MAX_SOBRAS && (
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void agregar();
                }}
              >
                <div className="min-w-0 flex-1">
                  <Input
                    value={nueva}
                    maxLength={MAX_NOMBRE_SOBRA}
                    onChange={(e) => {
                      setNueva(e.target.value);
                      setError("");
                    }}
                    placeholder="Ej.: Yuca (porción)"
                    aria-label="Agregar a la lista"
                  />
                </div>
                <Boton type="submit" variante="ghost" disabled={!nueva.trim()}>
                  Agregar
                </Boton>
              </form>
            )}
            <p className="mt-2 text-[12px] text-texto-4">
              No es una venta: no cambia la plata de la caja ni el stock.
            </p>
          </div>
        )}
      </div>
    </Tarjeta>
  );
}
