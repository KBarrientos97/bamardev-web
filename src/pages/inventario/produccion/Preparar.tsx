import { useEffect, useRef, useState } from "react";
import { Boton, Campo, Cargando, Confirmar, ErrorMsg, Input, Modal, Select } from "../../../components/ui";
import { tienePermiso } from "../../../lib/permisos";
import { apiProduccion, nuevaClaveDeEnvio } from "../../../lib/recetas/apiProduccion";
import { baseDeRenglon, round3 } from "../../../lib/recetas/calculo";
import { cantidadValida } from "../../../lib/recetas/medida";
import { consumosDePreparacion, costoDePreparacion, tieneReceta, vasAUsar } from "../../../lib/recetas/produccion";
import type { APreparar } from "../../../lib/recetas/produccion";
import type { Preparado, Produccion } from "../../../lib/recetas/tiposProduccion";
import { PALABRAS_BASE, baseDeNombre, pluralPorcion } from "../../../lib/recetas/unidades";
import { useApi } from "../../../lib/useApi";
import { useAtrasConCambios } from "../../../lib/useAtrasConCambios";
import { useAvisoAlCerrar } from "../../../lib/useAvisoAlCerrar";
import { useSucursales } from "../../../lib/useSucursales";
import { useAuth } from "../../../store/AuthContext";
import { almacenInicial } from "../almacenInicial";
import { faltanCostoPorTipo, textoPreparadoSinCosto } from "../recetas/textos";
import {
  resumenRecetaPreparado,
  textoCostoIncompleto,
  textoCuestaPreparar,
  textoHayCorto,
  textoHayYQueda,
  textoFaltaRegistrarCompra,
  textoNoAlcanzaInsumo,
  textoQuedaEnNegativo,
  textoRevisaLaReceta,
  textoUsa,
  type LoQuePide,
} from "./textos";

/** Movimientos › nueva entrada (es `RUTA_REGISTRAR_COMPRA` de Movimientos; acá en literal para no cargar esa pantalla). */
const RUTA_REGISTRAR_COMPRA = "/inventario/movimientos?nuevo=entrada";

/** Debajo de un campo que no vale: por qué no se puede guardar así. */
const CANTIDAD_MAL = "Tiene que ser más de 0 y hasta 100.000, con 3 decimales como mucho.";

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
  const sinStock = filas.filter((f) => f.quedan != null && f.quedan < 0);
  // Lo que se cuenta (el pollo) sigue preguntando; lo que se estima (condimentos, aceite) sólo avisa y nunca frena (17-dic).
  const noAlcanzan = sinStock.filter((f) => f.seCuenta);
  const faltaComprar = sinStock.filter((f) => !f.seCuenta);
  const plata = costoDePreparacion(consumosDePreparacion(lineas));
  const sinCostoNombres = plata.sinCosto.map((id) => filas.find((f) => f.insumoId === id)?.nombre ?? `Insumo ${id}`);
  // Lo que se compra y lo que se prepara (un preparado que va en otra receta), cada uno con lo suyo (3-dic).
  const nombresDePreparados = new Set(
    plata.sinCosto.flatMap((id, k) => (preparados.some((p) => p.id === id) ? [sinCostoNombres[k]] : [])),
  );
  const sinCosto = faltanCostoPorTipo(sinCostoNombres, nombresDePreparados);
  /** Guardar con algo que no alcanza pregunta antes (es un aviso: se puede guardar igual). */
  const [confirmando, setConfirmando] = useState(false);
  // Por si el número sale de una receta mal puesta: lo que pide cada receta de
  // lo que no alcanza, por UNA unidad del preparado. Sale de `preparados` (con
  // nombre y unidad), no de `lineas`: ahí el preparado viene recortado.
  const faltanIds = new Set(noAlcanzan.map((f) => f.insumoId));
  const sePreparan = new Set(lineas.map((l) => l.preparado.id));
  const loQuePide: LoQuePide[] = preparados.flatMap((p) => {
    const rinde = p.rinde;
    if (!sePreparan.has(p.id) || rinde == null || !(rinde > 0)) return [];
    return p.lineas.flatMap((r) => {
      const base = faltanIds.has(r.insumoId) ? baseDeRenglon(r, r) : null;
      return base != null ? [{ preparado: p, insumo: r.nombre, unidad: r.unidad, porUnidad: round3(base / rinde) }] : [];
    });
  });
  const revisaLaReceta = textoRevisaLaReceta(loQuePide);

  // La organización con varios locales espera la lista: sin ella no se sabe en cuál se prepara.
  const esperandoLocales = suc.cargandoLocales || (suc.elegirSucursal && !almacenId);
  // «Guardar» apagado sin decir por qué (3-dic): mientras no haya ninguna cantidad que sirva, se dice.
  const faltaCantidad = lista.datos != null && !lineas.length && preparados.some(tieneReceta);

  /**
   * Salir con cantidades (o la nota) escritas: X, Cancelar, Escape y el atrás
   * del navegador preguntan «Salir sin guardar» (3-dic: el atrás se las
   * llevaba). Sin nada escrito, cierra.
   */
  const [saliendo, setSaliendo] = useState(false);
  const algoEscrito = Object.values(cantidades).some((t) => t.trim() !== "") || nota.trim() !== "";
  const cerrar = () => {
    // Con una pregunta abierta, Escape la cierra a ella y no a esta hoja.
    if (guardando || confirmando || saliendo) return;
    if (algoEscrito) setSaliendo(true);
    else onClose();
  };
  useAtrasConCambios(algoEscrito && !guardando, cerrar);
  useAvisoAlCerrar(algoEscrito);

  /** `confirmado`: ya se dijo «Guardar igual» a lo que no alcanza. */
  async function guardar(confirmado = false) {
    if (enVuelo.current || !lineas.length || esperandoLocales) return;
    setError("");
    if (malEscritos.length) {
      setError(
        `Revisá cuánto preparás de «${malEscritos[0].nombre}»: tiene que ser más de 0 y hasta 100.000, con 3 decimales como mucho.`,
      );
      return;
    }
    if (noAlcanzan.length && !confirmado) {
      setConfirmando(true);
      return;
    }
    setConfirmando(false);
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
      onClose={cerrar}
      acciones={
        <>
          {faltaCantidad && (
            <p className="basis-full text-right text-[13px] text-texto-3">Escribí cuánto preparás de al menos uno.</p>
          )}
          <Boton variante="ghost" className="min-h-11" onClick={cerrar} disabled={guardando}>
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
                // La proporción de su receta, como en la tarjeta de Producción: así se ve qué multiplica lo que se escribe.
                const proporcion = resumenRecetaPreparado(p);
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-borde p-2.5">
                    <div className="min-w-0 flex-[1_1_10rem]">
                      <p className="break-words text-[15px] font-semibold text-texto">{p.nombre}</p>
                      {proporcion && <p className="break-words text-xs text-texto-2">{proporcion}</p>}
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
                          aria-describedby={mal ? `preparar-mal-${p.id}` : undefined}
                          value={texto}
                          disabled={!conReceta}
                          onChange={(e) => setCantidades((c) => ({ ...c, [p.id]: e.target.value }))}
                          className="min-h-11 text-right font-bold aria-[invalid=true]:border-danger aria-[invalid=true]:text-danger-text"
                        />
                      </div>
                      <span className="min-w-[4.5rem] text-[13px] font-semibold text-texto-2">{enSuUnidadPlural(p.unidad)}</span>
                    </div>
                    {/* En rojo y sin decir por qué no se entendía: ahora lo dice, debajo. */}
                    {mal && (
                      <p id={`preparar-mal-${p.id}`} className="basis-full text-right text-xs font-semibold text-danger-text">
                        {CANTIDAD_MAL}
                      </p>
                    )}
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
                {/* Con números, uno por insumo que falte: se ve si es poco o si la receta está mal puesta. */}
                {noAlcanzan.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-warning-borde bg-warning-suave px-3 py-2 text-[13px] text-warning-text">
                    {noAlcanzan.map((f) => (
                      <p key={f.insumoId}>{textoNoAlcanzaInsumo(f)}</p>
                    ))}
                  </div>
                )}
                {/* Lo estimado sin compra: un solo aviso, no frena y no pregunta. */}
                {faltaComprar.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-warning-borde bg-warning-suave px-3 py-2 text-[13px] text-warning-text">
                    <p>{textoFaltaRegistrarCompra(faltaComprar.map((f) => f.nombre))}</p>
                    <a
                      href={RUTA_REGISTRAR_COMPRA}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center font-semibold text-primary-700 underline underline-offset-2"
                    >
                      Registrar la compra
                    </a>
                  </div>
                )}
              </section>
            )}

            {veCostos && filas.length > 0 && (
              <div className="space-y-1">
                <p className="text-sm font-semibold text-texto">{textoCuestaPreparar(plata.costo)}</p>
                {sinCosto.insumos.length > 0 && (
                  <p className="text-[13px] text-warning-text">{textoCostoIncompleto(sinCosto.insumos)}</p>
                )}
                {sinCosto.preparados.length > 0 && (
                  <p className="text-[13px] text-warning-text">{textoPreparadoSinCosto(sinCosto.preparados)}</p>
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

      {/* Guardar con algo que no alcanza: se pregunta, con los números y la receta a revisar. Nunca se frena. */}
      {confirmando && (
        <Modal
          abierto
          titulo="No alcanza el stock"
          ancho="max-w-md"
          onClose={() => setConfirmando(false)}
          acciones={
            <>
              <Boton variante="soft" className="min-h-11" onClick={() => setConfirmando(false)}>
                Revisar
              </Boton>
              <Boton icono="save" className="min-h-11" onClick={() => void guardar(true)} disabled={guardando}>
                Guardar igual
              </Boton>
            </>
          }
        >
          <div className="space-y-3">
            {noAlcanzan.map((f) => (
              <p key={f.insumoId} className="text-sm font-semibold text-texto">
                {textoQuedaEnNegativo(f)}
              </p>
            ))}
            {revisaLaReceta && <p className="text-[13px] text-texto-2">{revisaLaReceta}</p>}
          </div>
        </Modal>
      )}

      <Confirmar
        abierto={saliendo}
        titulo="Salir sin guardar"
        texto="Tenés cantidades escritas que todavía no guardaste. Si salís ahora, se pierden."
        etiquetaOk="Salir sin guardar"
        onCancel={() => setSaliendo(false)}
        onOk={() => {
          setSaliendo(false);
          onClose();
        }}
      />
    </Modal>
  );
}
