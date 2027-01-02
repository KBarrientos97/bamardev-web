import { useState } from "react";
import { Chips, EncabezadoPagina } from "../../components/filtros";
import { AvisoOk, Badge, Boton, Cargando, Confirmar, ErrorMsg, Modal, useAviso } from "../../components/ui";
import { api } from "../../lib/api";
import { cierreMesDe } from "../../lib/cierreMes";
import { fmtFechaHora, fmtMoney, isoDia } from "../../lib/format";
import { tienePermiso } from "../../lib/permisos";
import { apiProduccion } from "../../lib/recetas/apiProduccion";
import { PERIODOS, rangoDelPeriodo, tieneReceta, type PeriodoProduccion } from "../../lib/recetas/produccion";
import type { Preparado, Produccion as ProduccionHecha } from "../../lib/recetas/tiposProduccion";
import { normalizar } from "../../lib/texto";
import { useApi } from "../../lib/useApi";
import { useSucursales } from "../../lib/useSucursales";
import { useAuth } from "../../store/AuthContext";
import type { Insumo, UnidadMedida } from "../../types";
import { FormInsumoReceta } from "./InsumosReceta";
import EditorPreparado from "./produccion/EditorPreparado";
import Preparar from "./produccion/Preparar";
import {
  preguntaAnularProduccion,
  resumenRecetaPreparado,
  textoCostoPreparado,
  textoEnPlatos,
  textoHay,
  textoListo,
  textoLoPreparado,
  textoUsados,
} from "./produccion/textos";

/**
 * «Producción» (CONTRATO-produccion-mermas §3.5, 29-nov): lo que la cocina deja
 * listo antes de vender. Arriba, los preparados (el pollo marinado, la llajua,
 * el silpancho empanizado) con lo que hay, su receta en una línea y cuántos
 * platos lo usan; abajo, lo que se preparó en el período, con «Anular».
 *
 * Existe sólo con las recetas y «Preparaciones y producción» prendidos (ver
 * `produccion` en `lib/permisos.ts`), para quien maneja los insumos. La plata,
 * sólo para quien ve los costos.
 *
 * Un preparado se da de alta y se edita con el MISMO formulario de un insumo
 * con recetas (`FormInsumoReceta` con `preparado`); al crearlo se abre su
 * receta enseguida (`EditorPreparado`). Nunca se apilan dos hojas: la que sigue
 * reemplaza a la anterior.
 */

/** La hoja abierta: el formulario del preparado, su receta o «¿Qué preparás hoy?». Una sola por vez. */
type Hoja =
  | { tipo: "formulario"; insumo: Insumo | null }
  | { tipo: "receta"; preparado: Preparado; continua?: "adelante" }
  | { tipo: "preparar" };

/**
 * Un preparado de la lista, como lo pide el formulario de un insumo. La unidad
 * se busca entre las del negocio por su nombre (la lista trae el nombre).
 */
function comoInsumo(p: Preparado, unidades: UnidadMedida[]): Insumo {
  const u = unidades.find((x) => normalizar(x.nombre) === normalizar(p.unidad ?? "")) ?? null;
  return {
    id: p.id,
    nombre: p.nombre,
    codigo: null,
    categoria: null,
    categoriaId: p.categoriaId,
    unidad: u ? { id: u.id, nombre: u.nombre, abreviatura: u.abreviatura } : p.unidad ? { id: 0, nombre: p.unidad, abreviatura: null } : null,
    unidadMedidaId: u?.id ?? null,
    stock: p.stock,
    costoCompra: p.costo ?? 0,
    // «Avisarme cuando queden menos de…» (2-dic): el formulario lo muestra y lo manda como `minimo`.
    puntoReorden: p.minimo ?? 0,
    proveedor: null,
    vencimiento: null,
    almacen: null,
    habilitado: true,
    compraUnidad: null,
    compraContenido: null,
    rindeCantidad: p.rindeCantidad,
    rindePorciones: p.rindePorciones,
    porcionNombre: p.porcionNombre,
    seCuenta: p.seCuenta,
    partes: p.partes,
    sePrepara: true,
    preparaRinde: p.rinde,
  };
}

/** El preparado recién creado, para abrir su receta sin esperar la lista (todavía no tiene receta). */
function preparadoDeInsumo(i: Insumo): Preparado {
  return {
    id: i.id,
    nombre: i.nombre,
    categoriaId: i.categoriaId,
    unidad: i.unidad?.nombre ?? null,
    stock: i.stock ?? 0,
    porcionNombre: i.porcionNombre ?? null,
    rindeCantidad: i.rindeCantidad ?? null,
    rindePorciones: i.rindePorciones ?? null,
    porciones: null,
    seCuenta: i.seCuenta ?? false,
    partes: i.partes ?? null,
    rinde: null,
    costo: null,
    enPlatos: 0,
    sinCosto: [],
    lineas: [],
  };
}

export default function Produccion() {
  const { usuario, negocio } = useAuth();
  // La plata, sólo para quien ve los costos (el backend la manda en null igual).
  const veCostos = tienePermiso(usuario, "costos.ver");
  const suc = useSucursales({ incluirDepositos: true });
  const lista = useApi(() => apiProduccion.preparados(), []);
  const [periodo, setPeriodo] = useState<PeriodoProduccion>("SEMANA");
  const rango = rangoDelPeriodo(periodo, isoDia(new Date()), cierreMesDe(negocio));
  // La clave es el rango, no el chip: el día 1 «Hoy» y «Este mes» piden lo mismo
  // (y el día 7, «7 días» y «Este mes»), y con el chip de clave la lista se
  // quedaba esperando una respuesta que no se pedía.
  const claveRango = `${rango.desde}:${rango.hasta}`;
  const hechas = useApi(() => apiProduccion.producciones(rango), [claveRango], { clave: claveRango });
  // `true`: las categorías de insumo, como en Insumos.
  const categorias = useApi(() => api.getCategorias(true), []);
  const unidades = useApi(() => api.getUnidades(), []);
  const [hoja, setHoja] = useState<Hoja | null>(null);
  const [aviso, setAviso] = useAviso();
  const [aAnular, setAAnular] = useState<ProduccionHecha | null>(null);
  const [anulando, setAnulando] = useState(false);
  const [errorAccion, setErrorAccion] = useState("");
  /** Por qué no se pudo anular (lo del servidor), en un aviso donde se está mirando y no arriba de todo. */
  const [noSePudoAnular, setNoSePudoAnular] = useState<string | null>(null);

  const preparados = lista.datos?.preparados ?? [];
  const algunoConReceta = preparados.some(tieneReceta);
  const producciones = hechas.datos?.producciones ?? [];
  // La sucursal de cada producción, sólo a la organización y si hay de más de una.
  const conSucursal = suc.mostrarColumna(producciones, (h) => h.almacen?.id);

  const nuevo = () => {
    setErrorAccion("");
    setHoja({ tipo: "formulario", insumo: null });
  };

  async function anular() {
    if (!aAnular || anulando) return;
    setAnulando(true);
    setErrorAccion("");
    try {
      await apiProduccion.anular(aAnular.id);
      setAAnular(null);
      hechas.recargar();
      lista.recargar();
    } catch (e) {
      setAAnular(null);
      // Arriba de la página quedaba fuera de la vista (en un teléfono, a más de mil píxeles) y parecía que no pasó nada.
      setNoSePudoAnular(e instanceof Error ? e.message : "No se pudo anular la producción.");
    } finally {
      setAnulando(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-5">
      <EncabezadoPagina
        titulo="Producción"
        subtitulo="Lo que dejás listo antes de vender"
        accion={
          // Uno sobre otro en el teléfono: lado a lado no entran en 360 px sin cortarse.
          <div className="flex flex-col gap-2 sm:flex-row">
            <Boton variante="ghost" icono="plus" className="min-h-11" onClick={nuevo}>
              Nuevo preparado
            </Boton>
            <Boton icono="fuego" className="min-h-11" disabled={!algunoConReceta} onClick={() => setHoja({ tipo: "preparar" })}>
              Preparar
            </Boton>
          </div>
        }
      />

      <AvisoOk>{aviso}</AvisoOk>
      <ErrorMsg>{errorAccion}</ErrorMsg>

      {lista.error && !lista.datos ? (
        <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>
      ) : !lista.datos ? (
        <Cargando />
      ) : preparados.length === 0 ? (
        <section className="card space-y-3 p-5 text-center">
          <h2 className="text-[15px] font-bold text-texto">Todavía no tenés ningún preparado.</h2>
          <p className="mx-auto max-w-xl text-sm text-texto-2">
            Un preparado es algo que dejás listo con tus insumos antes de vender: el pollo marinado, la llajua, el
            silpancho empanizado. Lo preparás, el sistema descuenta lo que usaste y los platos lo van gastando al
            venderse.
          </p>
          <Boton icono="plus" className="min-h-11" onClick={nuevo}>
            Crear el primero
          </Boton>
        </section>
      ) : (
        <section aria-label="Tus preparados" className="space-y-2.5">
          <h2 className="text-base font-bold text-texto">Tus preparados</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {preparados.map((p) => (
              <TarjetaPreparado
                key={p.id}
                preparado={p}
                veCostos={veCostos}
                onReceta={() => {
                  setErrorAccion("");
                  setHoja({ tipo: "receta", preparado: p });
                }}
                onEditar={() => {
                  setErrorAccion("");
                  setHoja({ tipo: "formulario", insumo: comoInsumo(p, unidades.datos ?? []) });
                }}
              />
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Lo que se preparó" className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-texto">Lo que se preparó</h2>
          <Chips titulo="Período" valor={periodo} opciones={PERIODOS} onChange={setPeriodo} envolver />
        </div>
        {hechas.error && !hechas.datos ? (
          <ErrorMsg onReintentar={hechas.recargar}>{hechas.error}</ErrorMsg>
        ) : !hechas.datos ? (
          <Cargando />
        ) : producciones.length === 0 ? (
          <p className="text-[13px] text-texto-3">Todavía no preparaste nada en estos días.</p>
        ) : (
          <ul className="divide-y divide-borde-soft">
            {producciones.map((h) => (
              <FilaProduccion
                key={h.id}
                produccion={h}
                veCostos={veCostos}
                conSucursal={conSucursal}
                onAnular={() => {
                  setErrorAccion("");
                  setAAnular(h);
                }}
              />
            ))}
          </ul>
        )}
      </section>

      {hoja?.tipo === "formulario" && (
        <FormInsumoReceta
          key={hoja.insumo?.id ?? "nuevo"}
          preparado
          insumo={hoja.insumo}
          plantilla={null}
          categorias={categorias.datos ?? []}
          unidades={unidades.datos ?? []}
          registraCompras={false}
          onClose={() => setHoja(null)}
          onGuardado={(guardado) => {
            lista.recargar();
            if (!hoja.insumo && guardado) {
              // Recién creado: enseguida su receta, en lugar del formulario.
              setHoja({ tipo: "receta", preparado: preparadoDeInsumo(guardado), continua: "adelante" });
              return;
            }
            setHoja(null);
            if (guardado && guardado.sePrepara === false) setAviso(`${guardado.nombre} pasó a Insumos.`);
          }}
        />
      )}

      {hoja?.tipo === "receta" && (
        <EditorPreparado
          key={hoja.preparado.id}
          preparado={hoja.preparado}
          continua={hoja.continua}
          onClose={() => setHoja(null)}
          onGuardado={(p) => {
            setHoja(null);
            lista.recargar();
            setAviso(`Receta de ${p.nombre} guardada.`);
          }}
        />
      )}

      {hoja?.tipo === "preparar" && (
        <Preparar
          onClose={() => setHoja(null)}
          onArmar={(p) => setHoja({ tipo: "receta", preparado: p, continua: "adelante" })}
          onListo={(hecha) => {
            setHoja(null);
            setAviso(textoListo(hecha.lineas));
            lista.recargar();
            hechas.recargar();
          }}
        />
      )}

      {/* Con lo que vuelve y lo que se saca, para que se sepa qué hace (2-dic). */}
      <Confirmar
        abierto={aAnular != null}
        titulo="Anular la producción"
        texto={aAnular ? preguntaAnularProduccion(aAnular) : ""}
        etiquetaOk="Anular"
        peligroso
        procesando={anulando}
        onCancel={() => setAAnular(null)}
        onOk={() => void anular()}
      />

      <Modal
        abierto={noSePudoAnular != null}
        titulo="No se pudo anular"
        ancho="max-w-sm"
        onClose={() => setNoSePudoAnular(null)}
        acciones={
          <Boton className="min-h-11" onClick={() => setNoSePudoAnular(null)}>
            Entendido
          </Boton>
        }
      >
        <p className="text-sm text-texto-2">{noSePudoAnular}</p>
      </Modal>
    </div>
  );
}

/**
 * El stock de un preparado, con la regla de Insumos: en cero o menos ya no hay;
 * con mínimo y en él o debajo, hay que reponer. Lo que se estima («Lo
 * estimo») no tiene stock que vigilar: ninguna de las dos.
 */
function estadoStockPreparado(p: Pick<Preparado, "stock" | "minimo" | "seCuenta">): "sin" | "bajo" | "ok" {
  if (p.seCuenta === false) return "ok";
  if (p.stock <= 0) return "sin";
  if ((p.minimo ?? 0) > 0 && p.stock <= (p.minimo ?? 0)) return "bajo";
  return "ok";
}

/** Un preparado: lo que hay, su receta en una línea, lo que cuesta, quién lo usa y lo que le falta. */
function TarjetaPreparado({
  preparado: p,
  veCostos,
  onReceta,
  onEditar,
}: {
  preparado: Preparado;
  veCostos: boolean;
  onReceta: () => void;
  onEditar: () => void;
}) {
  const conReceta = tieneReceta(p);
  const resumen = resumenRecetaPreparado(p);
  const costo = veCostos ? textoCostoPreparado(p) : null;
  // Como en Insumos (2-dic): en cero o menos, «Sin stock»; en su mínimo o debajo, «Reponer».
  const stock = estadoStockPreparado(p);
  return (
    <li className="card flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-[15px] font-bold text-texto">{p.nombre}</h3>
        {(!conReceta || p.sinCosto.length > 0 || stock !== "ok") && (
          <div className="flex flex-wrap gap-1.5">
            {stock === "sin" && <Badge tono="rojo">Sin stock</Badge>}
            {stock === "bajo" && <Badge tono="amarillo">Reponer</Badge>}
            {!conReceta && <Badge tono="amarillo">Falta su receta</Badge>}
            {conReceta && p.sinCosto.length > 0 && <Badge tono="amarillo">Costo incompleto</Badge>}
          </div>
        )}
      </div>
      <p className={`text-sm ${p.stock < 0 ? "font-semibold text-danger-text" : "font-semibold text-texto-2"}`}>{textoHay(p)}</p>
      {resumen && <p className="text-[13px] text-texto-3">{resumen}</p>}
      {costo && <p className="text-[13px] font-semibold text-texto">{costo}</p>}
      <p className="text-xs text-texto-3">{textoEnPlatos(p.enPlatos)}</p>
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        <Boton variante="soft" icono="lista" className="min-h-11" onClick={onReceta}>
          Su receta
        </Boton>
        <Boton variante="ghost" icono="edit" className="min-h-11" onClick={onEditar}>
          Editar
        </Boton>
      </div>
    </li>
  );
}

/** Una producción: cuándo, quién (y dónde), lo preparado, lo que usó, lo que costó, la nota y «Anular». */
function FilaProduccion({
  produccion: h,
  veCostos,
  conSucursal,
  onAnular,
}: {
  produccion: ProduccionHecha;
  veCostos: boolean;
  conSucursal: boolean;
  onAnular: () => void;
}) {
  const anulada = h.estado === "ANULADA";
  const usados = textoUsados(h.usados);
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 py-3">
      <div className={`min-w-0 flex-[1_1_14rem] space-y-0.5 ${anulada ? "line-through decoration-texto-4" : ""}`}>
        <p className="text-xs text-texto-3">
          {fmtFechaHora(h.fecha)}
          {h.usuario ? ` · ${h.usuario}` : ""}
          {conSucursal && h.almacen ? ` · ${h.almacen.nombre}` : ""}
        </p>
        <p className={`break-words text-[14px] font-semibold ${anulada ? "text-texto-3" : "text-texto"}`}>{textoLoPreparado(h.lineas)}</p>
        {usados && <p className="break-words text-[13px] text-texto-2">{usados}</p>}
        {veCostos && h.costo != null && <p className="text-[13px] font-semibold text-texto">{fmtMoney(h.costo)}</p>}
        {h.nota && <p className="break-words text-[13px] text-texto-3">{h.nota}</p>}
      </div>
      {anulada ? (
        <Badge tono="gris" className="shrink-0">
          Anulada
        </Badge>
      ) : (
        <Boton variante="ghost" className="ml-auto min-h-11 shrink-0" onClick={onAnular}>
          Anular
        </Boton>
      )}
    </li>
  );
}
