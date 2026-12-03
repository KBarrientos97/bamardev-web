import { useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../../../components/Icon";
import { Boton, Confirmar, ErrorMsg, Input, Modal } from "../../../components/ui";
import { parsearMonto } from "../../../lib/dinero";
import { fmtCosto, fmtMoney } from "../../../lib/format";
import { tienePermiso } from "../../../lib/permisos";
import { apiRecetas } from "../../../lib/recetas/api";
import { apiProduccion } from "../../../lib/recetas/apiProduccion";
import {
  costoDePreparado,
  costoPlato,
  costoPorcion,
  estaConfigurado,
  renglonSinCosto,
  vaPorCantidad,
} from "../../../lib/recetas/calculo";
import {
  cantidadValida,
  deBase,
  medidaDeTexto,
  porcionesValidas,
  unidadInicial,
  unidadParaMostrar,
} from "../../../lib/recetas/medida";
import type { InsumoMedible, UnidadMedidaRenglon } from "../../../lib/recetas/medida";
import { MAX_RENGLONES } from "../../../lib/recetas/planilla";
import { entraDeMas } from "../../../lib/recetas/proporcion";
import type { InsumoReceta } from "../../../lib/recetas/tipos";
import type { LineaPreparado, Preparado } from "../../../lib/recetas/tiposProduccion";
import { PALABRAS_BASE, baseDeNombre, pluralPorcion } from "../../../lib/recetas/unidades";
import { useApi } from "../../../lib/useApi";
import { useAtrasConCambios } from "../../../lib/useAtrasConCambios";
import { useAvisoAlCerrar } from "../../../lib/useAvisoAlCerrar";
import { useAuth } from "../../../store/AuthContext";
import { Agregar } from "../recetas/Agregar";
import { Medida } from "../recetas/Medida";
import { Plata } from "../recetas/Plata";
import {
  SACALO,
  cuantoEnPorciones,
  cuantoEsEnElPlato,
  faltanCostoPorTipo,
  queEsLaPorcion,
  textoCantidadMal,
  textoFueraDeLosInsumos,
  textoPoneCuanto,
  textoPreparadoSinCosto,
} from "../recetas/textos";
import { textoCostoIncompleto, textoEntraDeMas, textoParaHacer } from "./textos";

/**
 * La receta de un preparado (CONTRATO-produccion-mermas §3.5, 29-nov): lo que
 * se usa para prepararlo y cuánto sale con eso («con esta receta salen 30»).
 * Es un `Modal` como el de la receta de un plato y reusa sus piezas (`Agregar`,
 * `Medida`, las frases), pero sin partes: todo va junto, en «Lo que lleva».
 *
 * Cada renglón se mide como en un plato: un insumo con rinde, en porciones o
 * en su unidad exacta; uno sin rinde, en su unidad exacta. Lo que entra nuevo
 * arranca en su unidad exacta y vacío: en la cocina se prepara pesando o
 * contando («30 Pollo y 600 g de Sal»). Puede llevar otro preparado, nunca a
 * sí mismo ni a uno que ya lo lleva (el backend frena el ciclo entero).
 *
 * El costo, sólo para quien ve los costos: la receta entera, cada unidad (la
 * receta ÷ lo que sale, la cuenta del backend) y cada porción si tiene rinde.
 * Nada se guarda hasta «Guardar» (`PUT /produccion/preparados/:id/receta`).
 */

/** «Cargar un insumo nuevo» lleva a la lista de Insumos. */
const RUTA_INSUMOS = "/inventario/insumos";

interface Renglon {
  insumoId: number;
  /** Como está escrito, en `unidad`. Vacío en un renglón nuevo. */
  valor: string;
  unidad: UnidadMedidaRenglon;
}

/** Un renglón con lo que se sabe de su insumo. */
interface Vista {
  r: Renglon;
  nombre: string;
  unidad: string | null;
  rindeCantidad: number | null;
  rindePorciones: number | null;
  /** Cómo se llama su porción, en singular («porción» si no se dijo). */
  porcionNombre: string;
  configurado: boolean;
  costoPorcion: number | null;
  costoBase: number | null;
  /** Sigue entre los insumos que se pueden usar (por porciones, además con su rinde). */
  vigente: boolean;
  /** Es otro preparado: sin costo, le falta a su receta, no una compra. */
  sePrepara: boolean;
}

/** Un renglón guardado, como se edita: por cantidad en gramos (o ml) si es menos de un kilo (o un litro). */
function desdeLineas(lineas: LineaPreparado[]): Renglon[] {
  return lineas.map((l) => {
    if (vaPorCantidad(l)) {
      const unidad = unidadParaMostrar(l.cantidad!, l);
      return { insumoId: l.insumoId, valor: String(deBase(l.cantidad!, unidad, l)), unidad };
    }
    return { insumoId: l.insumoId, valor: String(l.porciones ?? ""), unidad: "PORCION" as const };
  });
}

/** Lo escrito, leído: las porciones, o la cantidad en la unidad base. Null si no vale. */
function leido(r: Renglon): number | null {
  return r.unidad === "PORCION" ? porcionesValidas(r.valor) : cantidadValida(r.valor, r.unidad);
}

/** La receta como se mandaría: para saber si hay algo sin guardar. El orden cuenta (es el de la receta). */
function firma(renglones: Renglon[], rinde: string): string {
  return JSON.stringify([
    cantidadValida(rinde, "BASE") ?? rinde.trim(),
    renglones.map((r) => [r.insumoId, r.unidad === "PORCION" ? "P" : "C", leido(r) ?? `${r.unidad}:${r.valor.trim()}`]),
  ]);
}

/** Lo escrito tal como se ve (200 si dice 200 ml), si vale; null si no. */
function escrito(r: Renglon): number | null {
  return leido(r) == null ? null : parsearMonto(r.valor);
}

/**
 * El insumo de un renglón, para medirlo y decirlo. Sin rinde completo no lleva
 * nombre de porción: el «porción» de relleno de la vista no tiene que hacerlo
 * pasar por configurado.
 */
function medibleDe(v: Vista): InsumoMedible {
  return {
    unidad: v.unidad,
    rindeCantidad: v.rindeCantidad,
    rindePorciones: v.rindePorciones,
    porcionNombre: v.configurado ? v.porcionNombre : null,
    configurado: v.configurado,
  };
}

/** Un renglón para las cuentas de plata: por porciones o por cantidad en la base (lo que no vale cuenta 0). */
function enCuentas(v: Vista) {
  const porCantidad = v.r.unidad !== "PORCION";
  return {
    porciones: porCantidad ? null : (porcionesValidas(v.r.valor) ?? 0),
    cantidad: porCantidad ? (cantidadValida(v.r.valor, v.r.unidad) ?? 0) : null,
    costoPorcion: v.costoPorcion,
    costoBase: v.costoBase,
  };
}

/** «unidades», «kilos», «litros» (o la unidad del preparado en plural): lo que sale con la receta. */
function enQueSale(unidad: string | null | undefined): string {
  const base = baseDeNombre(unidad);
  if (base) return PALABRAS_BASE[base].plural;
  const otra = unidad?.trim().toLowerCase();
  return otra ? pluralPorcion(otra) : "unidades";
}

/** «unidad», «kilo», «litro»: cada una de lo que sale, para «Cada unidad Bs 26,40». */
function unaDeLoQueSale(unidad: string | null | undefined): string {
  const base = baseDeNombre(unidad);
  if (base) return PALABRAS_BASE[base].singular;
  return unidad?.trim().toLowerCase() || "unidad";
}

export default function EditorPreparado({
  preparado,
  onClose,
  onGuardado,
  continua,
}: {
  preparado: Preparado;
  onClose: () => void;
  /** Se guardó la receta: lo que devolvió el backend. */
  onGuardado: (preparado: Preparado) => void;
  /** Viene en lugar de otra hoja (el formulario, el modal de preparar): nunca se apilan dos. */
  continua?: "adelante" | "atras";
}) {
  const { usuario, puede } = useAuth();
  const navigate = useNavigate();
  // La plata, sólo para quien ve los costos (el backend la manda en null igual).
  const veCostos = tienePermiso(usuario, "costos.ver");
  const idRinde = useId();

  const insumos = useApi(() => apiRecetas.insumos(), []);
  const listaInsumos = insumos.datos != null;
  const porId = useMemo(() => new Map((insumos.datos ?? []).map((i) => [i.id, i])), [insumos.datos]);
  const guardadaPorId = useMemo(() => new Map(preparado.lineas.map((l) => [l.insumoId, l])), [preparado.lineas]);

  const rindeOriginal = preparado.rinde != null ? String(preparado.rinde) : "";
  // Lo que sale arranca vacío en un preparado sin receta; si ya la tiene, con lo guardado.
  const [rinde, setRinde] = useState(rindeOriginal);
  const [renglones, setRenglones] = useState<Renglon[]>(() => desdeLineas(preparado.lineas));
  const [agregando, setAgregando] = useState(false);
  /** El error del backend al guardar (queda hasta el próximo intento). */
  const [error, setError] = useState("");
  /** Lo que faltaba al tocar «Guardar»: se va apenas se corrige (ver abajo). */
  const [problemaVisto, setProblemaVisto] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const enVuelo = useRef(false);
  /** Lo que se quería hacer con cambios sin guardar: espera el «Salir sin guardar». */
  const [saliendo, setSaliendo] = useState<(() => void) | null>(null);

  const vistas: Vista[] = renglones.map((r) => {
    const i = porId.get(r.insumoId);
    const l = guardadaPorId.get(r.insumoId);
    const rindeCantidad = i?.rindeCantidad ?? l?.rindeCantidad ?? null;
    const rindePorciones = i?.rindePorciones ?? l?.rindePorciones ?? null;
    const porcionNombre = (i?.porcionNombre ?? l?.porcionNombre ?? "").trim();
    const configurado = i ? i.configurado : estaConfigurado({ rindeCantidad, rindePorciones, porcionNombre });
    const costoBase = i ? (i.costoBase ?? null) : (l?.costoBase ?? null);
    return {
      r,
      nombre: i?.nombre ?? l?.nombre ?? `Insumo ${r.insumoId}`,
      unidad: i?.unidad ?? l?.unidad ?? null,
      rindeCantidad,
      rindePorciones,
      porcionNombre: porcionNombre || "porción",
      configurado,
      // El de la lista (lo calcula el backend); si no está, con la misma cuenta.
      costoPorcion: i ? i.costoPorcion : costoPorcion({ rindeCantidad, rindePorciones, porcionNombre, costo: costoBase }),
      costoBase,
      vigente: !listaInsumos || (!!i && (r.unidad !== "PORCION" || i.configurado)),
      sePrepara: i ? i.sePrepara === true : l?.sePrepara === true,
    };
  });

  const cambiado = firma(renglones, rinde) !== firma(desdeLineas(preparado.lineas), rindeOriginal);
  const cuentas = vistas.map(enCuentas);
  const costoReceta = costoPlato(cuentas);
  const rindeLeido = cantidadValida(rinde, "BASE");
  const cadaUnidad = costoDePreparado(cuentas, rindeLeido);
  const cadaPorcion =
    cadaUnidad != null && estaConfigurado(preparado) ? costoPorcion({ ...preparado, costo: cadaUnidad }) : null;
  const faltanCosto = [...new Set(vistas.filter((_, k) => renglonSinCosto(cuentas[k])).map((v) => v.nombre))];
  const faltan = faltanCostoPorTipo(faltanCosto, new Set(vistas.filter((v) => v.sePrepara).map((v) => v.nombre)));

  // Lo que se puede sumar: los insumos vigentes que no están, menos él mismo y
  // los preparados que ya lo llevan (se llevarían uno al otro).
  const enReceta = new Set(renglones.map((r) => r.insumoId));
  const opciones = (insumos.datos ?? []).filter(
    (i) => i.id !== preparado.id && !enReceta.has(i.id) && !(i.lleva ?? []).includes(preparado.id),
  );

  function cambiar(insumoId: number, cambio: Partial<Renglon>) {
    setRenglones((rs) => rs.map((r) => (r.insumoId === insumoId ? { ...r, ...cambio } : r)));
  }
  function agregar(i: InsumoReceta) {
    // En su unidad exacta y vacío: en la cocina se prepara pesando o contando.
    setRenglones((rs) => [...rs, { insumoId: i.id, valor: "", unidad: unidadInicial({ ...i, configurado: false }) }]);
    setError("");
  }

  /** Lo que pierde lo escrito (cerrar, ir a Insumos): con cambios sin guardar, primero pregunta. */
  function sinPerder(accion: () => void) {
    if (cambiado) setSaliendo(() => accion);
    else accion();
  }
  const cerrar = () => {
    if (guardando || saliendo) return;
    sinPerder(onClose);
  };
  // El atrás del navegador (el gesto del teléfono) pregunta lo mismo (3-dic);
  // cerrar o recargar la pestaña, el aviso del navegador.
  useAtrasConCambios(cambiado && !guardando, cerrar);
  useAvisoAlCerrar(cambiado);

  /** Lo que impide guardar la receta tal como está, o null. */
  function problema(): string | null {
    if (!rinde.trim()) return "Poné cuánto sale con esta receta.";
    if (rindeLeido == null) return "Lo que sale con esta receta tiene que ser más de 0 y hasta 100.000, con 3 decimales como mucho.";
    if (!vistas.length) return "Agregá al menos un insumo a la receta.";
    if (vistas.length > MAX_RENGLONES) return `Una receta lleva hasta ${MAX_RENGLONES} insumos.`;
    const fuera = vistas.find((v) => !v.vigente);
    if (fuera) return textoFueraDeLosInsumos(fuera.nombre);
    const mal = vistas.find((v) => leido(v.r) == null);
    if (mal) {
      return mal.r.unidad === "PORCION"
        ? `Revisá las porciones de «${mal.nombre}»: tienen que ser más de 0 y hasta 1000.`
        : textoCantidadMal(mal.nombre, mal.r.unidad, mal);
    }
    return null;
  }

  async function guardar() {
    if (enVuelo.current) return;
    setError("");
    const p = problema();
    setProblemaVisto(p);
    if (p) return;
    enVuelo.current = true;
    setGuardando(true);
    try {
      const guardado = await apiProduccion.guardarReceta(preparado.id, {
        rinde: rindeLeido!,
        // `porciones` o `cantidad` (en la base), nunca las dos; en el orden de la pantalla.
        lineas: renglones.map((r) => ({ insumoId: r.insumoId, ...medidaDeTexto(r.valor, r.unidad)! })),
      });
      onGuardado(guardado);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar la receta.");
    } finally {
      enVuelo.current = false;
      setGuardando(false);
    }
  }

  // Lo que faltaba se deja de mostrar apenas se corrige: si el problema de ahora
  // ya no es ése (se escribió lo que sale, se sumó un insumo), se va. El próximo,
  // si lo hay, aparece al volver a tocar «Guardar».
  const problemaAhora = problema();
  const errorVisible = error || (problemaVisto != null && problemaVisto === problemaAhora ? problemaVisto : "");

  // La receta en palabras y lo que no cuadra, mientras se escribe.
  const enPalabras = vistas.map((v) => ({ nombre: v.nombre, numero: escrito(v.r), unidad: v.r.unidad, insumo: medibleDe(v) }));
  const fraseReceta = textoParaHacer(preparado, rindeLeido, enPalabras);
  const avisos = vistas.flatMap((v, k) => {
    const { numero, insumo } = enPalabras[k];
    const aviso = entraDeMas({ preparado, rinde: rindeLeido, insumo, numero, unidad: v.r.unidad });
    return aviso
      ? [{ insumoId: v.r.insumoId, texto: textoEntraDeMas({ insumo: v.nombre, preparado, aviso, unidad: v.r.unidad, medible: insumo }) }]
      : [];
  });

  return (
    <>
      <Modal
        abierto
        titulo={`Receta · ${preparado.nombre}`}
        subtitulo="Lo que usás para prepararlo. El costo sale de lo que pagás por cada insumo."
        ancho="max-w-3xl"
        cerrarAlClicAfuera={false}
        continua={continua}
        onClose={cerrar}
        acciones={
          <>
            <Boton variante="ghost" className="min-h-11" onClick={cerrar} disabled={guardando}>
              Cancelar
            </Boton>
            <Boton icono="save" className="min-h-11" onClick={() => void guardar()} disabled={guardando}>
              {guardando ? "Guardando…" : "Guardar"}
            </Boton>
          </>
        }
      >
        <div className="space-y-5">
          <ErrorMsg>{errorVisible}</ErrorMsg>
          {insumos.error && (
            <ErrorMsg onReintentar={insumos.recargar}>No se pudieron traer tus insumos: {insumos.error}</ErrorMsg>
          )}

          <section className="space-y-1.5">
            <label htmlFor={idRinde} className="block text-[13px] font-bold text-texto">
              Con esta receta salen
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-28">
                <Input
                  id={idRinde}
                  type="number"
                  value={rinde}
                  onChange={(e) => setRinde(e.target.value)}
                  className="min-h-11 text-right font-bold"
                />
              </div>
              {/* De qué son: «unidades de Pollo a la brasa» (no las del insumo de abajo). */}
              <span className="min-w-0 break-words text-sm font-semibold text-texto-2">
                <span>{enQueSale(preparado.unidad)}</span> de {preparado.nombre}
              </span>
            </div>
            <p className="text-xs text-texto-3">
              Poné la cantidad que te resulte cómoda: para 1 unidad, para la olla entera o para los 30 del día.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="border-b border-borde-soft pb-1.5 text-[12px] font-bold uppercase tracking-wide text-texto-3">
              Lo que lleva
            </h3>
            {vistas.length > 0 && (
              <ul className="space-y-2">
                {vistas.map((v) => (
                  <RenglonPreparado
                    key={v.r.insumoId}
                    vista={v}
                    veCostos={veCostos}
                    onCambiar={cambiar}
                    onQuitar={(id) => setRenglones((rs) => rs.filter((r) => r.insumoId !== id))}
                  />
                ))}
              </ul>
            )}
            <Agregar
              abierto={agregando}
              etiqueta="Agregar un insumo"
              opciones={opciones}
              cargando={insumos.cargando && !listaInsumos}
              onAbrir={() => setAgregando(true)}
              onCerrar={() => setAgregando(false)}
              onElegir={agregar}
              onCargarNuevo={puede("insumos") ? () => sinPerder(() => navigate(RUTA_INSUMOS)) : undefined}
            />
          </section>

          {/* La receta en palabras (se lee de corrido lo que se escribió) y, si de un insumo entra más de lo que sale, el aviso: no impide guardar. */}
          {(fraseReceta || avisos.length > 0) && (
            <div className="space-y-2">
              {fraseReceta && (
                <p className="rounded-xl bg-muted px-3.5 py-2.5 text-[13px] font-semibold text-texto-2">{fraseReceta}</p>
              )}
              {avisos.map((a) => (
                <p
                  key={a.insumoId}
                  className="rounded-xl border border-warning-borde bg-warning-suave px-3.5 py-2.5 text-[13px] font-semibold text-warning-text"
                >
                  {a.texto}
                </p>
              ))}
            </div>
          )}

          {veCostos && (
            <section aria-label="Cuánto te sale" className="card space-y-3 p-4">
              <h3 className="text-[12px] font-bold uppercase tracking-wide text-texto-3">Cuánto te sale</h3>
              <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-2.5">
                <Cifra etiqueta="La receta entera" valor={fmtMoney(costoReceta)} />
                {/* Lo de cada una sale con seis decimales (`costoDePreparado`): se lee a centavos. */}
                {cadaUnidad != null && <Cifra etiqueta={`Cada ${unaDeLoQueSale(preparado.unidad)}`} valor={fmtCosto(cadaUnidad)} />}
                {cadaPorcion != null && (
                  <Cifra etiqueta={`Cada ${preparado.porcionNombre!.trim()}`} valor={fmtCosto(cadaPorcion)} />
                )}
              </dl>
              {/* Lo que se compra y lo que se prepara, cada uno con lo suyo (3-dic: un preparado no se compra). */}
              {faltan.insumos.length > 0 && (
                <p className="rounded-xl border border-warning-borde bg-warning-suave px-3 py-2.5 text-[13px] text-warning-text">
                  {textoCostoIncompleto(faltan.insumos)}
                </p>
              )}
              {faltan.preparados.length > 0 && (
                <p className="rounded-xl border border-warning-borde bg-warning-suave px-3 py-2.5 text-[13px] text-warning-text">
                  {textoPreparadoSinCosto(faltan.preparados)}
                </p>
              )}
            </section>
          )}
        </div>
      </Modal>

      <Confirmar
        abierto={saliendo != null}
        titulo="Salir sin guardar"
        texto="Tenés cambios en la receta que todavía no guardaste. Si salís ahora, se pierden."
        etiquetaOk="Salir sin guardar"
        onCancel={() => setSaliendo(null)}
        onOk={() => {
          const accion = saliendo;
          setSaliendo(null);
          accion?.();
        }}
      />
    </>
  );
}

/**
 * Un renglón de la receta: arriba el nombre y lo que es, con el tacho; abajo
 * cuánto lleva (número, unidad y menos / más) y, con costos, lo que suma.
 */
function RenglonPreparado({
  vista: v,
  veCostos,
  onCambiar,
  onQuitar,
}: {
  vista: Vista;
  veCostos: boolean;
  onCambiar: (insumoId: number, cambio: Partial<Renglon>) => void;
  onQuitar: (insumoId: number) => void;
}) {
  const porPorciones = v.r.unidad === "PORCION";
  const n = leido(v.r);
  const queEs = queEsLaPorcion(v);
  const cuanto = porPorciones
    ? cuantoEsEnElPlato(n, v)
    : n != null
      ? cuantoEnPorciones(deBase(n, v.r.unidad, v), v.r.unidad, v)
      : null;
  return (
    <li className="rounded-xl border border-borde p-2.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="break-words text-[15px] font-semibold text-texto">{v.nombre}</p>
          {!v.vigente ? (
            <p className="text-xs text-danger-text">{SACALO}</p>
          ) : (
            <>
              {queEs && <p className="text-xs text-texto-3">{queEs}</p>}
              {n == null ? (
                <p className="text-xs text-texto-3">{textoPoneCuanto(v.r.unidad, v)}</p>
              ) : (
                cuanto && <p className="text-xs font-semibold text-texto-2">{cuanto}</p>
              )}
            </>
          )}
        </div>
        <button
          type="button"
          aria-label={`Sacar ${v.nombre} de la receta`}
          onClick={() => onQuitar(v.r.insumoId)}
          className="-mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-danger-text hover:bg-danger-bg"
        >
          <Icon name="trash" size={17} />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-2">
        <div className="shrink-0">
          <p className="mb-1 text-[11px] font-semibold text-texto-3">En la receta</p>
          <Medida
            insumo={v}
            valor={v.r.valor}
            unidad={v.r.unidad}
            etiqueta={porPorciones ? `Porciones de ${v.nombre}` : undefined}
            onChange={(valor, unidad) => onCambiar(v.r.insumoId, { valor, unidad })}
          />
        </div>
        {veCostos &&
          (porPorciones ? (
            <Plata
              costoPorcion={v.costoPorcion}
              porciones={n}
              porcionNombre={v.porcionNombre}
              preparado={v.sePrepara}
              className="ml-auto min-w-[7rem] max-w-[11rem] flex-1"
            />
          ) : (
            <Plata
              costoBase={v.costoBase}
              cantidad={n}
              unidad={v.unidad}
              preparado={v.sePrepara}
              className="ml-auto min-w-[7rem] max-w-[11rem] flex-1"
            />
          ))}
      </div>
    </li>
  );
}

function Cifra({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-muted p-3">
      <dt className="text-xs font-semibold text-texto-3">{etiqueta}</dt>
      <dd className="mt-0.5 break-words text-lg font-bold text-texto">{valor}</dd>
    </div>
  );
}
