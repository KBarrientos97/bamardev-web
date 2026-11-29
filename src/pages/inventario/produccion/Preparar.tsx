import { useEffect, useRef, useState } from "react";
import { Boton, Campo, Cargando, ErrorMsg, Input, Modal, Select } from "../../../components/ui";
import { tienePermiso } from "../../../lib/permisos";
import { apiProduccion, nuevaClaveDeEnvio } from "../../../lib/recetas/apiProduccion";
import { cantidadValida } from "../../../lib/recetas/medida";
import { consumosDePreparacion, costoDePreparacion, tieneReceta, vasAUsar } from "../../../lib/recetas/produccion";
import type { APreparar } from "../../../lib/recetas/produccion";
import type { Preparado, Produccion } from "../../../lib/recetas/tiposProduccion";
import { PALABRAS_BASE, baseDeNombre, pluralPorcion } from "../../../lib/recetas/unidades";
import { useApi } from "../../../lib/useApi";
import { useSucursales } from "../../../lib/useSucursales";
import { useAuth } from "../../../store/AuthContext";
import { almacenInicial } from "../almacenInicial";
import {
  textoCostoIncompleto,
  textoCuestaPreparar,
  textoHayCorto,
  textoHayYQueda,
  textoNoAlcanza,
  textoUsa,
} from "./textos";

/**
 * «¿Qué preparás hoy?» (CONTRATO-produccion-mermas §3.5, 29-nov): cuánto se deja
 * listo de cada preparado. Al guardar (`POST /produccion`) se descuentan los
 * insumos de cada receta y se suma lo preparado.
 *
 * Antes de guardar, «Vas a usar» dice lo que va a salir de cada insumo, con
 * las MISMAS cuentas del backend (`lib/recetas/produccion.ts`), cuánto hay y
 * cuánto queda. Si algo no alcanza se avisa en ámbar y se puede guardar igual:
 * una producción nunca se frena por el stock.
 *
 * Todo campo arranca vacío y ninguno toma el foco solo. Un solo envío: el
 * botón se apaga en vuelo y la clave del envío nace al abrir (la misma dos
 * veces devuelve la producción ya hecha).
 */

/** Lo que se escribe al lado de cada campo: «unidades», «kilos», «litros». */
function enSuUnidadPlural(unidad: string | null | undefined): string {
  const base = baseDeNombre(unidad);
  if (base) return PALABRAS_BASE[base].plural;
  const otra = unidad?.trim().toLowerCase();
  return otra ? pluralPorcion(otra) : "unidades";
}

export default function Preparar({
  onClose,
  onListo,
  onArmar,
}: {
  onClose: () => void;
  /** Se guardó: lo que devolvió el backend. */
  onListo: (produccion: Produccion) => void;
  /** «Armarla»: la receta de un preparado que todavía no la tiene (en lugar de esta hoja). */
  onArmar: (preparado: Preparado) => void;
}) {
  const { usuario } = useAuth();
  const veCostos = tienePermiso(usuario, "costos.ver");
  // La sucursal, como el almacén de Movimientos: sólo a quien ve más de una.
  const suc = useSucursales({ incluirDepositos: true });
  const [almacenId, setAlmacenId] = useState("");
  useEffect(() => {
    if (almacenId || !suc.elegirSucursal) return;
    const sugerido = almacenInicial(suc.sucursales, usuario?.sucursalId);
    if (sugerido) setAlmacenId(String(sugerido.id));
  }, [almacenId, suc.elegirSucursal, suc.sucursales, usuario?.sucursalId]);
  const sucursal = suc.elegirSucursal && almacenId ? Number(almacenId) : null;

  // Lo que hay, de la sucursal elegida.
  const lista = useApi(() => apiProduccion.preparados(sucursal), [sucursal], { clave: sucursal });
  const [cantidades, setCantidades] = useState<Record<number, string>>({});
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const enVuelo = useRef(false);
  // Al abrir: si el primer envío llegó y la respuesta no, el segundo devuelve el mismo.
  const [clave] = useState(nuevaClaveDeEnvio);

  const preparados = lista.datos?.preparados ?? [];
  const lineas: APreparar[] = preparados.flatMap((p) => {
    const cantidad = tieneReceta(p) ? cantidadValida(cantidades[p.id], "BASE") : null;
    return cantidad != null ? [{ preparado: p, cantidad }] : [];
  });
  const malEscritos = preparados.filter(
    (p) => tieneReceta(p) && (cantidades[p.id] ?? "").trim() !== "" && cantidadValida(cantidades[p.id], "BASE") == null,
  );
  const filas = lista.datos && lineas.length ? vasAUsar(lineas, lista.datos) : [];
  const noAlcanzan = filas.filter((f) => f.quedan != null && f.quedan < 0).map((f) => f.nombre);
  const plata = costoDePreparacion(consumosDePreparacion(lineas));
  const sinCostoNombres = plata.sinCosto.map((id) => filas.find((f) => f.insumoId === id)?.nombre ?? `Insumo ${id}`);

  // La organización con varios locales espera la lista: sin ella no se sabe en cuál se prepara.
  const esperandoLocales = suc.cargandoLocales || (suc.elegirSucursal && !almacenId);

  async function guardar() {
    if (enVuelo.current || !lineas.length || esperandoLocales) return;
    setError("");
    if (malEscritos.length) {
      setError(
        `Revisá cuánto preparás de «${malEscritos[0].nombre}»: tiene que ser más de 0 y hasta 100.000, con 3 decimales como mucho.`,
      );
      return;
    }
    enVuelo.current = true;
    setGuardando(true);
    try {
      const hecha = await apiProduccion.producir({
        ...(sucursal != null ? { almacenId: sucursal } : {}),
        ...(nota.trim() ? { nota: nota.trim() } : {}),
        clienteRequestId: clave,
        lineas: lineas.map((l) => ({ preparadoId: l.preparado.id, cantidad: l.cantidad })),
      });
      onListo(hecha);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar lo preparado.");
      enVuelo.current = false;
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo="¿Qué preparás hoy?"
      subtitulo="Escribí cuánto dejás listo. Al guardar se descuentan los insumos y se suma lo preparado."
      ancho="max-w-2xl"
      cerrarAlClicAfuera={false}
      onClose={() => !guardando && onClose()}
      acciones={
        <>
          <Boton variante="ghost" className="min-h-11" onClick={onClose} disabled={guardando}>
            Cancelar
          </Boton>
          <Boton
            icono="save"
            className="min-h-11"
            onClick={() => void guardar()}
            disabled={guardando || !lineas.length || esperandoLocales}
          >
            {guardando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-5">
        {suc.elegirSucursal && (
          <Campo label="Sucursal">
            <Select value={almacenId} onChange={(e) => setAlmacenId(e.target.value)}>
              {suc.sucursales.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </Select>
          </Campo>
        )}

        {lista.error && !lista.datos ? (
          <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>
        ) : !lista.datos ? (
          <Cargando texto="Trayendo tus preparados…" />
        ) : (
          <>
            <ul className="space-y-2">
              {preparados.map((p) => {
                const conReceta = tieneReceta(p);
                const texto = cantidades[p.id] ?? "";
                const mal = texto.trim() !== "" && cantidadValida(texto, "BASE") == null;
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-borde p-2.5">
                    <div className="min-w-0 flex-[1_1_10rem]">
                      <p className="break-words text-[15px] font-semibold text-texto">{p.nombre}</p>
                      <p className="text-xs text-texto-3">{textoHayCorto(p.stock, p.unidad)}</p>
                      {!conReceta && (
                        <p className="text-xs font-semibold text-warning-text">
                          Falta su receta ·{" "}
                          <button
                            type="button"
                            onClick={() => onArmar(p)}
                            className="min-h-11 font-semibold text-primary-700 underline underline-offset-2"
                          >
                            Armarla
                          </button>
                        </p>
                      )}
                    </div>
                    <div className="ml-auto flex shrink-0 items-center gap-2">
                      <div className="w-24">
                        <Input
                          type="number"
                          aria-label={`Cuánto preparás de ${p.nombre}`}
                          aria-invalid={mal || undefined}
                          value={texto}
                          disabled={!conReceta}
                          onChange={(e) => setCantidades((c) => ({ ...c, [p.id]: e.target.value }))}
                          className="min-h-11 text-right font-bold aria-[invalid=true]:border-danger aria-[invalid=true]:text-danger-text"
                        />
                      </div>
                      <span className="min-w-[4.5rem] text-[13px] font-semibold text-texto-2">{enSuUnidadPlural(p.unidad)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>

            {filas.length > 0 && (
              <section aria-label="Vas a usar" className="space-y-2 rounded-xl bg-muted p-3.5">
                <h3 className="text-[13px] font-bold text-texto">Vas a usar</h3>
                <ul className="divide-y divide-borde-soft">
                  {filas.map((f) => {
                    const falta = f.quedan != null && f.quedan < 0;
                    return (
                      <li key={f.insumoId} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5 text-[13px]">
                        <span className="min-w-0 flex-[1_1_8rem] break-words font-semibold text-texto">{f.nombre}</span>
                        <span className="font-semibold text-texto-2">{textoUsa(f)}</span>
                        {f.hay != null && (
                          <span className={`w-full text-xs sm:w-auto ${falta ? "font-semibold text-warning-text" : "text-primary-700"}`}>
                            {textoHayYQueda(f)}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {noAlcanzan.length > 0 && (
                  <p className="rounded-lg border border-warning-borde bg-warning-suave px-3 py-2 text-[13px] text-warning-text">
                    {textoNoAlcanza(noAlcanzan)}
                  </p>
                )}
              </section>
            )}

            {veCostos && filas.length > 0 && (
              <div className="space-y-1">
                <p className="text-sm font-semibold text-texto">{textoCuestaPreparar(plata.costo)}</p>
                {sinCostoNombres.length > 0 && (
                  <p className="text-[13px] text-warning-text">{textoCostoIncompleto(sinCostoNombres)}</p>
                )}
              </div>
            )}

            <Campo label="Nota (opcional)">
              <Input value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} />
            </Campo>
          </>
        )}

        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}
