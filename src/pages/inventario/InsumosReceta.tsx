import { useId, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Badge, Boton, Campo, Confirmar, ErrorMsg, Input, Modal, Select } from "../../components/ui";
import { api } from "../../lib/api";
import { parsearMonto } from "../../lib/dinero";
import { fmtCantidad, fmtCosto, fmtFecha, fmtMoney } from "../../lib/format";
import { enfocaSolo } from "../../lib/nutricion/foco";
import { round2 } from "../../lib/recetas/calculo";
import { sugeridosQueFaltan, type InsumoSugerido } from "../../lib/recetas/sugeridos";
import {
  FORMAS_COMPRA,
  NOMBRES_PORCION,
  PALABRAS_BASE,
  baseDeUnidad,
  elBulto,
  enBultos,
  formaCompra,
  redondear3,
  resumenInsumo,
  textoPorciones,
  unBulto,
  unaBase,
  unidadDeBase,
  type BaseInsumo,
  type FormaCompra,
} from "../../lib/recetas/unidades";
import { DESCARTABLES_CON_RECETAS } from "../../lib/rubro";
import { useAtrasConCambios } from "../../lib/useAtrasConCambios";
import { useAvisoAlCerrar } from "../../lib/useAvisoAlCerrar";
import type { Categoria, Insumo, InsumoInput, UnidadMedida } from "../../types";
import {
  GASTO_POR_DEFECTO,
  VaAGastos,
  nombreDeCategoria,
  textoSoloRegistro,
  textoVaEnRecetas,
  useCategoriasDeGasto,
} from "./GastoAlComprar";
import { RUTA_REGISTRAR_COMPRA } from "./Movimientos";

/**
 * Insumos con las recetas del plato prendidas (27-nov): la tarjeta, el
 * formulario y la «Lista sugerida». Insumos.tsx los usa SÓLO con
 * `recetasActivas(negocio)`; apagadas, la pantalla es la de siempre y nada de
 * esto se monta.
 *
 * Con recetas la venta descuenta los insumos, así que el stock vuelve a ser un
 * dato. Y el costo ya no se escribe en la ficha: sale de las compras
 * (Movimientos), que es lo que pagaste de verdad. La ficha dice en cambio
 * cómo lo comprás (un quintal de 46 kg) y para cuánto te alcanza (1 kg, 12
 * porciones), que es lo que el sistema necesita para el costo de cada plato.
 */

/** Un número guardado, como texto para el campo ("" si no hay). */
function textoNum(n: number | null | undefined): string {
  return n == null ? "" : String(n);
}

/** «Con cuánto» vacío vale 1 (el campo lo muestra de ayuda): un 1 guardado se ve vacío. */
function textoRindeCantidad(n: number | null | undefined): string {
  return n == null || n === 1 ? "" : String(n);
}

// ── La tarjeta de la lista ──────────────────────────────────────────────────

export function TarjetaInsumoReceta({
  insumo: i,
  estado,
  onClick,
}: {
  insumo: Insumo;
  /** El del stock, como en los demás rubros: en cero, bajo el punto de reorden o bien. */
  estado: "sin" | "bajo" | "ok";
  onClick: () => void;
}) {
  const r = resumenInsumo(i);
  const unidad = i.unidad?.abreviatura ?? i.unidad?.nombre ?? "";
  // «100 unidades · 1 paquete» (7-dic): lo que queda también en el bulto con que
  // se compra. Sin forma de compra (o con un bulto de 1) no suma nada.
  const enBulto = enBultos(i.stock, i.compraUnidad, i.compraContenido);
  const comoLoCompra = [r.compra, r.rinde].filter(Boolean).join(" · ");
  const costoDeCada = r.configurado ? r.costoPorcion : r.costoBase;
  // «Sólo registro la compra» (17-dic): no tiene stock, porciones ni costo por porción que mostrar.
  if (i.gastoAlComprar === true) return <TarjetaGastoDelMes insumo={i} onClick={onClick} comoLoCompra={comoLoCompra} />;

  return (
    <li>
      <button onClick={onClick} className="card w-full p-4 text-left transition-shadow hover:shadow-md">
        <div className="flex items-start justify-between gap-2">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-marca text-white">
            <Icon name="sack" size={21} />
          </span>
          <Icon name="chevronRight" size={17} color="#94A3B8" />
        </div>

        <h3 className="mt-3 truncate text-[15px] font-bold text-texto">{i.nombre}</h3>
        <p className="mt-0.5 line-clamp-1 text-[13px] text-texto-3">
          {i.codigo ? `${i.codigo} · ` : ""}
          {i.categoria?.nombre ?? "Sin categoría"}
        </p>

        {/* En su renglón y con salto: tres pastillas al lado del ícono no entraban en un teléfono. */}
        {(r.sinCosto || estado !== "ok" || !i.habilitado) && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {r.sinCosto && <Badge tono="gris">Todavía sin costo</Badge>}
            {estado === "sin" && <Badge tono="rojo">Sin stock</Badge>}
            {estado === "bajo" && <Badge tono="amarillo">Reponer</Badge>}
            {!i.habilitado && <Badge tono="gris">Inactivo</Badge>}
          </div>
        )}

        {comoLoCompra && <p className="mt-2 text-[13px] text-texto-2">{comoLoCompra}</p>}

        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-muted p-2.5">
          <div className="min-w-0">
            {/* Lo que se cuenta queda de verdad; lo que se estima, debería quedar. */}
            <p className="text-[11px] font-semibold uppercase text-texto-4">{i.seCuenta ? "Queda" : "Debería quedar"}</p>
            <p className="text-sm font-bold text-texto">
              {fmtCantidad(i.stock)} {unidad}
              {enBulto && ` · ${enBulto.texto}`}
            </p>
            {r.porciones != null && <p className="text-xs text-texto-3">{textoPorciones(r.porciones, r.porcion)}</p>}
          </div>
          <div className="min-w-0">
            {/* Sin rinde no hay porción (ni hace falta: en las recetas va en gramos o unidades): se dice lo que cuesta su unidad. */}
            <p className="text-[11px] font-semibold uppercase text-texto-4">Cada {r.configurado ? r.porcion : r.cadaBase}</p>
            <p className={`text-sm font-bold ${costoDeCada != null ? "text-texto" : "text-texto-4"}`}>
              {costoDeCada != null ? fmtCosto(costoDeCada) : "—"}
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="truncate text-xs text-texto-4">{i.proveedor || "Sin proveedor"}</span>
          {i.vencimiento && (
            <span className="flex shrink-0 items-center gap-1 text-xs text-texto-4">
              <Icon name="calendar" size={12} /> {fmtFecha(i.vencimiento)}
            </span>
          )}
        </div>
      </button>
    </li>
  );
}

/**
 * La tarjeta de un insumo «Sólo registro la compra»: sin stock ni porciones ni
 * «Reponer» (no hay nada que vigilar), con a dónde va su plata.
 */
function TarjetaGastoDelMes({ insumo: i, onClick, comoLoCompra }: { insumo: Insumo; onClick: () => void; comoLoCompra: string }) {
  const donde = i.gastoCategoriaNombre ?? "Descartables";
  return (
    <li>
      <button onClick={onClick} className="card w-full p-4 text-left transition-shadow hover:shadow-md">
        <div className="flex items-start justify-between gap-2">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-marca text-white">
            <Icon name="sack" size={21} />
          </span>
          <Icon name="chevronRight" size={17} color="#94A3B8" />
        </div>

        <h3 className="mt-3 truncate text-[15px] font-bold text-texto">{i.nombre}</h3>
        <p className="mt-0.5 line-clamp-1 text-[13px] text-texto-3">
          {i.codigo ? `${i.codigo} · ` : ""}
          {i.categoria?.nombre ?? "Sin categoría"}
        </p>

        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge tono="marca">Gasto del mes</Badge>
          {!i.habilitado && <Badge tono="gris">Inactivo</Badge>}
        </div>

        {comoLoCompra && <p className="mt-2 text-[13px] text-texto-2">{comoLoCompra}</p>}

        <p className="mt-3 break-words rounded-xl bg-muted p-2.5 text-[13px] font-semibold text-texto-2">
          Cada compra va a Gastos › {donde}
        </p>

        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="truncate text-xs text-texto-4">{i.proveedor || "Sin proveedor"}</span>
        </div>
      </button>
    </li>
  );
}

// ── «Lista sugerida» ────────────────────────────────────────────────────────

/**
 * Los insumos típicos de una cocina que el negocio todavía no tiene. Tocar uno
 * cierra la lista y abre el formulario con lo de fábrica cargado (nunca dos
 * hojas apiladas).
 */
export function ListaSugerida({
  abierta,
  existentes,
  onElegir,
  onClose,
}: {
  abierta: boolean;
  /** Los nombres de los insumos que ya hay. */
  existentes: readonly string[];
  onElegir: (s: InsumoSugerido) => void;
  onClose: () => void;
}) {
  if (!abierta) return null;
  const faltan = sugeridosQueFaltan(existentes);
  return (
    <Modal abierto titulo="Lista sugerida" subtitulo="Los insumos típicos de una cocina" onClose={onClose}>
      {faltan.length === 0 ? (
        <p className="text-sm text-texto-2">Ya cargaste todos los de la lista. Los demás se cargan con «Nuevo».</p>
      ) : (
        <>
          <p className="text-[13px] text-texto-2">
            Tocá uno y se abre con lo típico ya puesto: cómo se compra y para cuánto alcanza. Si lo comprás distinto,
            cambialo antes de guardar.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {faltan.map((s) => (
              <button
                key={s.nombre}
                type="button"
                onClick={() => onElegir(s)}
                className="min-h-11 whitespace-nowrap rounded-full border border-borde bg-white px-4 text-[13px] font-semibold text-texto-2 transition-colors hover:border-primary hover:bg-primary-50"
              >
                {s.nombre}
              </button>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}

// ── El formulario ───────────────────────────────────────────────────────────

/** «En qué lo medís» de un preparado: los chips que son la unidad misma, en el orden del contrato. */
const MEDIDAS_PREPARADO = ["Unidad", "Kilo", "Litro"] as const;
const CHIP_DE_BASE: Record<BaseInsumo, (typeof MEDIDAS_PREPARADO)[number]> = { UNIDAD: "Unidad", KILO: "Kilo", LITRO: "Litro" };
/**
 * La categoría de los empaques. El kit de alta no trae categorías de insumo, y
 * cargar la primera bandeja obligaba a salir a crearla (5-dic): el formulario la
 * ofrece y la crea al guardar.
 */
const CATEGORIA_DESCARTABLES = "Descartables";
const CREAR_DESCARTABLES = "crear-descartables";
const esDeDescartables = (c: Categoria) => /descartable|empaque/i.test(c.nombre);
/** Producción: a donde va un insumo que se pasa a preparado. */
export const RUTA_PRODUCCION = "/inventario/produccion";

/**
 * Alta y edición de un insumo con las recetas prendidas: cuatro bloques (qué
 * es, cómo lo comprás, para cuánto te alcanza, cómo lo controlás) y SIN campo
 * de precio: el costo se ve, de sólo lectura, y sale de las compras.
 *
 * Todo campo arranca vacío, salvo que el usuario haya elegido una plantilla de
 * la «Lista sugerida» (ahí llega con lo típico, y se puede cambiar).
 *
 * Con `preparado` (CONTRATO-produccion-mermas §3.5, 29-nov) es el formulario de
 * un preparado, el mismo y no otro: en vez de «Cómo lo comprás», «En qué lo
 * medís» (unidad, kilo o litro); el rinde, opcional; el costo sale de su
 * receta; sin proveedor ni vencimiento. Guarda con `sePrepara: true` y, en la
 * edición, ofrece volverlo a Insumos. Con `produccion` (el ajuste prendido) la
 * edición de un insumo ofrece al revés: pasarlo a Producción.
 */
export function FormInsumoReceta({
  insumo,
  plantilla,
  categorias,
  unidades,
  registraCompras,
  onClose,
  onGuardado,
  preparado = false,
  produccion = false,
  puedeCrearCategoria = false,
  puedeElegirGasto = false,
}: {
  insumo: Insumo | null;
  /** El de la «Lista sugerida» que se tocó (sólo en un alta). */
  plantilla: InsumoSugerido | null;
  categorias: Categoria[];
  unidades: UnidadMedida[];
  /** Puede abrir Movimientos: sin eso no se ofrece «Registrar una compra». */
  registraCompras: boolean;
  onClose: () => void;
  /** Se guardó: lo que devolvió el backend (el preparado recién creado abre su receta con esto). */
  onGuardado: (guardado?: Insumo) => void;
  /** El formulario de un preparado: lo que la cocina deja listo con sus insumos. */
  preparado?: boolean;
  /** «Preparaciones y producción» prendido: la edición de un insumo ofrece pasarlo a Producción. */
  produccion?: boolean;
  /** Puede editar el catálogo: se le ofrece crear la categoría «Descartables». */
  puedeCrearCategoria?: boolean;
  /** Tiene Gastos (permiso y función): puede elegir a qué categoría va un «Sólo registro la compra». */
  puedeElegirGasto?: boolean;
}) {
  const navigate = useNavigate();
  const ids = useId();
  const esEdicion = !!insumo;
  const desdePlantilla = !insumo && !!plantilla;
  const baseOriginal = baseDeUnidad(insumo?.unidad);
  // Un preparado no se compra: su chip es su unidad (la que ya tiene, en una edición).
  const formaOriginal = preparado
    ? formaCompra(baseOriginal ? CHIP_DE_BASE[baseOriginal] : null)
    : formaCompra(insumo ? insumo.compraUnidad : plantilla?.compra);

  /**
   * Cuánto trae un chip al elegirlo: el de siempre (quintal 46, arroba 11,5) o
   * vacío (bolsa, bidón, paquete). El chip con que se abrió el formulario
   * vuelve con lo que traía (lo guardado, o lo de la plantilla).
   */
  const contenidoDe = (f: FormaCompra | null): string => {
    if (!f || f.esLaBase) return "";
    if (f.nombre === formaOriginal?.nombre) {
      if (insumo) return textoNum(insumo.compraContenido);
      if (plantilla) return textoNum(plantilla.contenido ?? f.contenido);
    }
    return textoNum(f.contenido);
  };
  /**
   * En qué viene una bolsa, un bidón o un paquete al elegirlo. En una edición,
   * la unidad que el insumo ya tiene (no se la cambia sin que se pida); en la
   * plantilla, la suya; si no, la que sugiere el chip.
   */
  const baseDe = (f: FormaCompra | null): BaseInsumo | null => {
    if (!f || f.base) return null;
    if (insumo) return baseOriginal;
    return f.nombre === formaOriginal?.nombre ? (plantilla?.base ?? null) : null;
  };

  const [nombre, setNombre] = useState(insumo?.nombre ?? plantilla?.nombre ?? "");
  /** La «Descartables» recién creada desde acá: la lista de arriba todavía no la trae. */
  const [creada, setCreada] = useState<Categoria | null>(null);
  const todas = creada ? [...categorias, creada] : categorias;
  const descartables = todas.find(esDeDescartables);
  const ofreceDescartables = !preparado && puedeCrearCategoria && !descartables;
  // Una bandeja o una bolsa de la «Lista sugerida» llega con su categoría puesta.
  const [categoriaId, setCategoriaId] = useState(() => {
    if (insumo) return String(insumo.categoriaId ?? "");
    if (!plantilla?.descartable) return "";
    return descartables ? String(descartables.id) : ofreceDescartables ? CREAR_DESCARTABLES : "";
  });
  const [compra, setCompra] = useState(formaOriginal?.nombre ?? "");
  const [contenido, setContenido] = useState(() => contenidoDe(formaOriginal));
  /** En qué viene una bolsa, un bidón o un paquete (los demás chips lo fijan). */
  const [baseElegida, setBaseElegida] = useState<BaseInsumo | null>(() => baseDe(formaOriginal));
  /** La unidad a mano: sin chip (un insumo de antes), o si el negocio no tiene la del chip. */
  const [unidadId, setUnidadId] = useState(String(insumo?.unidadMedidaId ?? ""));
  const [rindeCantidad, setRindeCantidad] = useState(() =>
    textoRindeCantidad(insumo ? insumo.rindeCantidad : plantilla?.rindeCantidad),
  );
  const [rindePorciones, setRindePorciones] = useState(() =>
    textoNum(insumo ? insumo.rindePorciones : plantilla?.rindePorciones),
  );
  const [porcionNombre, setPorcionNombre] = useState(insumo?.porcionNombre ?? plantilla?.porcion ?? "");
  /** Null = todavía no eligió (el backend lo deja en «lo estimo»). */
  const [seCuenta, setSeCuenta] = useState<boolean | null>(() =>
    insumo ? (insumo.seCuenta ?? null) : plantilla ? plantilla.seCuenta : null,
  );
  /**
   * «Sólo registro la compra» (17-dic): no va en recetas, no se descuenta y cada
   * compra pasa sola a Gastos. Un preparado nunca lo es.
   */
  const [soloCompra, setSoloCompra] = useState(() =>
    preparado ? false : insumo ? insumo.gastoAlComprar === true : plantilla?.gastoAlComprar === true,
  );
  const [gastoCategoria, setGastoCategoria] = useState(insumo?.gastoCategoria || GASTO_POR_DEFECTO);
  const categoriasGasto = useCategoriasDeGasto(puedeElegirGasto && !preparado);
  const nombreGasto = nombreDeCategoria(gastoCategoria, categoriasGasto, insumo?.gastoCategoriaNombre);
  /** Si va en recetas no se puede pasar a gasto (el backend lo rechaza): se le pide sacarlo antes. */
  const enRecetas = insumo?.enRecetas ?? 0;
  const [polloEntero, setPolloEntero] = useState(insumo ? insumo.partes === "POLLO_8" : plantilla?.partes === "POLLO_8");
  /**
   * «Avisarme cuando queden menos de…» (2-dic): el `puntoReorden` de un insumo
   * o el `minimo` de un preparado (la misma columna). Vacío = sin aviso: un
   * alta arranca vacía y un 0 guardado se ve vacío.
   */
  const minimoGuardado = insumo && insumo.puntoReorden > 0 ? insumo.puntoReorden : 0;
  const [minimo, setMinimo] = useState(minimoGuardado > 0 ? String(minimoGuardado) : "");
  /**
   * Sólo lo que se cuenta tiene stock que vigilar: con «Lo estimo» (o sin
   * elegir todavía, que el backend deja en «lo estimo») el mínimo no se pide.
   */
  const vigilaStock = seCuenta === true && !soloCompra;
  const [proveedor, setProveedor] = useState(insumo?.proveedor ?? "");
  // El input date sólo entiende yyyy-MM-dd.
  const [vencimiento, setVencimiento] = useState((insumo?.vencimiento ?? "").slice(0, 10));
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  /** Preguntando si se pasa a Producción (un insumo) o a Insumos (un preparado). */
  const [pasando, setPasando] = useState(false);
  const [moviendo, setMoviendo] = useState(false);
  /** Cerrar con algo escrito: pregunta «Salir sin guardar» (2-dic). */
  const [saliendo, setSaliendo] = useState(false);
  /** Se tocó «Guardar» con «Sirvo» escrito y sin el nombre de la porción: se marca en rojo junto al campo. */
  const [faltaPorcion, setFaltaPorcion] = useState(false);
  // Lo que tiene escrito la ficha, para saber si cerrar pierde algo: se compara con como se abrió.
  const huella = JSON.stringify([
    nombre,
    categoriaId,
    compra,
    contenido,
    baseElegida,
    unidadId,
    rindeCantidad,
    rindePorciones,
    porcionNombre,
    seCuenta,
    soloCompra,
    gastoCategoria,
    polloEntero,
    proveedor,
    vencimiento,
    minimo,
  ]);
  const [huellaAlAbrir] = useState(huella);
  const cambiado = huella !== huellaAlAbrir;
  const cerrar = () => {
    // Con una pregunta abierta, Escape la cierra a ella y no a la ficha.
    if (guardando || moviendo || pasando || saliendo) return;
    if (cambiado) setSaliendo(true);
    else onClose();
  };
  // El atrás del navegador (el gesto del teléfono) pregunta lo mismo (3-dic);
  // cerrar o recargar la pestaña, el aviso del navegador.
  useAtrasConCambios(cambiado && !guardando, cerrar);
  useAvisoAlCerrar(cambiado);

  // ── Lo que se deriva de lo elegido ──
  const forma = formaCompra(compra);
  const unidadAMano = unidades.find((u) => String(u.id) === unidadId) ?? null;
  const base: BaseInsumo | null = forma
    ? (forma.base ?? baseElegida ?? baseOriginal ?? forma.baseSugerida)
    : baseDeUnidad(unidadAMano ?? insumo?.unidad);
  const unidadDelChip = forma && base ? unidadDeBase(unidades, base) : null;
  // A mano: con un chip cuya unidad el negocio no tiene (y las unidades ya
  // llegaron), o en un insumo de antes que todavía no dice cómo se compra (ahí
  // se ve la unidad que ya tiene). Un alta sin chip no la pide: falta el chip.
  const pideUnidad = forma ? unidades.length > 0 && !unidadDelChip : esEdicion;
  const unidadFinal = unidadDelChip ?? (pideUnidad ? unidadAMano : null);
  const palabras = base ? PALABRAS_BASE[base] : null;
  const enUnidad = palabras?.plural ?? unidadFinal?.nombre.toLowerCase() ?? "su unidad";
  /** La unidad que va al lado del mínimo; sin unidad elegida todavía, nada. */
  const unidadDelMinimo = palabras?.plural ?? unidadFinal?.nombre.toLowerCase() ?? null;
  const cambiaUnidad =
    esEdicion && insumo.unidadMedidaId != null && unidadFinal != null && unidadFinal.id !== insumo.unidadMedidaId;

  const contenidoNum = forma ? (forma.esLaBase ? 1 : parsearMonto(contenido)) : 1;
  // Lo que escribe en «Avisarme cuando queden menos de», dicho en el bulto con
  // que se compra (7-dic, en vivo): «Equivale a 1 paquete.». Sin forma de compra
  // con contenido mayor a 1, o con el campo vacío, no hay ayuda.
  const minimoEscritoAhora = minimo.trim() === "" ? null : parsearMonto(minimo);
  const minimoEnBultos =
    forma && minimoEscritoAhora != null && minimoEscritoAhora > 0 ? enBultos(minimoEscritoAhora, forma.nombre, contenidoNum) : null;
  const rc = rindeCantidad.trim() === "" ? 1 : parsearMonto(rindeCantidad);
  const rp = rindePorciones.trim() === "" ? null : parsearMonto(rindePorciones);
  const rindeOk = rc != null && rc > 0 && rp != null && rp > 0;
  const nombrePorcion = porcionNombre.trim();
  const porBulto = rindeOk && contenidoNum != null && contenidoNum > 0 ? (contenidoNum * rp) / rc : null;
  const sujeto = forma ? unBulto(forma) : base ? unaBase(base) : null;
  const alcanza = porBulto != null && nombrePorcion && sujeto ? `${sujeto} te alcanza para ${textoPorciones(porBulto, nombrePorcion)}.` : null;
  // Una unidad que sirve 8 presas: puede ser el pollo entero de la plantilla de partes.
  const puedeSerPollo = nombrePorcion === "presa" && rc === 1 && rp === 8;

  // El costo, de sólo lectura: el de la ficha, que sale de las compras.
  const costo = insumo && typeof insumo.costoCompra === "number" && insumo.costoCompra > 0 ? insumo.costoCompra : null;
  // El bulto es plata: sale del costo completo y se redondea al final (3-dic),
  // 6,304348 × 46 = Bs 290,00, como el aviso de «Costos de platos» y la app.
  const costoBulto =
    costo != null && forma && !forma.esLaBase && contenidoNum != null && contenidoNum > 0 ? round2(costo * contenidoNum) : null;
  const costoPorcion = costo != null && rindeOk ? (costo * rc) / rp : null;

  function elegirCompra(f: FormaCompra) {
    if (f.nombre === compra) return;
    setCompra(f.nombre);
    // Lo que trae y en qué viene son de cada chip: cambiar de chip los vuelve a empezar.
    setContenido(contenidoDe(f));
    setBaseElegida(baseDe(f));
  }

  async function guardar() {
    if (guardando) return;
    setError("");

    if (!nombre.trim()) return setError("Poné un nombre.");
    // Obligatoria, como siempre: sin categoría desaparece de los reportes de compras agrupados.
    if (!categoriaId) return setError(preparado ? "Elegí una categoría para el preparado." : "Elegí una categoría para el insumo.");
    if (!forma && !unidadAMano) return setError(preparado ? "Elegí en qué lo medís." : "Elegí cómo lo comprás.");
    if (!unidadFinal) return setError("Elegí una unidad de medida.");

    let compraContenido: number | undefined;
    // Un preparado no se compra: no lleva bulto (el backend lo limpia igual).
    if (forma && !preparado) {
      if (forma.esLaBase) compraContenido = 1;
      else {
        if (contenidoNum == null || !(contenidoNum > 0))
          return setError(`Escribí cuánto trae cada ${forma.nombre.toLowerCase()}.`);
        compraContenido = redondear3(contenidoNum);
      }
    }
    // «Sólo registro la compra» no lleva rinde: no se pide ni se valida.
    if (!soloCompra && (rc == null || !(rc > 0))) return setError("«Con cuánto» tiene que ser un número mayor a 0.");
    if (!soloCompra && rindePorciones.trim() !== "" && (rp == null || !(rp > 0)))
      return setError("«Sirvo» tiene que ser un número mayor a 0.");
    // «Sirvo 8» sin decir de qué quedaba «sin configurar» y el 8 no se veía en ningún lado (2-dic):
    // con número, el nombre de la porción es obligatorio. Se marca en rojo junto al campo.
    if (!soloCompra && rp != null && rp > 0 && !nombrePorcion) {
      setFaltaPorcion(true);
      document.getElementById(`${ids}-porcion`)?.scrollIntoView?.({ block: "center" });
      return;
    }
    // El mínimo, sólo de lo que se cuenta (lo que se estima no tiene stock que
    // vigilar: no se manda uno nuevo y queda el que hubiera). Vacío es «sin
    // aviso»; si no, de 0 a 100.000 (lo que acepta el backend), a 3 decimales.
    const minimoEscrito = !vigilaStock || minimo.trim() === "" ? null : parsearMonto(minimo);
    if (vigilaStock && minimo.trim() !== "" && (minimoEscrito == null || minimoEscrito < 0 || minimoEscrito > 100_000))
      return setError("«Avisarme cuando queden menos de» tiene que ser un número de 0 a 100.000.");
    const minimoFinal = minimoEscrito == null ? null : redondear3(minimoEscrito);
    // Un preparado manda `minimo` sólo si cambió (aditivo: quien no lo toca deja lo que había).
    const minimoDelPreparado: Pick<InsumoInput, "minimo" | "puntoReorden"> = !vigilaStock
      ? insumo
        ? {}
        : { puntoReorden: 0 }
      : insumo
        ? (minimoFinal ?? 0) !== minimoGuardado
          ? { minimo: minimoFinal }
          : {}
        : minimoFinal != null && minimoFinal > 0
          ? { minimo: minimoFinal }
          : { puntoReorden: 0 };

    const rinde: Pick<InsumoInput, "rindeCantidad" | "rindePorciones" | "porcionNombre" | "seCuenta" | "partes"> = {
      rindeCantidad: redondear3(rc ?? 1),
      ...(rp != null ? { rindePorciones: redondear3(rp) } : {}),
      ...(nombrePorcion ? { porcionNombre: nombrePorcion } : {}),
      ...(seCuenta != null ? { seCuenta } : {}),
      partes: puedeSerPollo && polloEntero ? "POLLO_8" : null,
    };
    const input: InsumoInput = preparado
      ? {
          // Un preparado: sin bulto, proveedor ni vencimiento (no se compra), y su
          // costo sale de su receta. El mínimo («Avisarme cuando queden menos
          // de…»): un alta sin él nace en 0, como siempre; una edición lo manda
          // sólo si cambió.
          nombre: nombre.trim(),
          unidadMedidaId: unidadFinal.id,
          categoriaId: Number(categoriaId),
          ...minimoDelPreparado,
          ...rinde,
          sePrepara: true,
        }
      : {
          nombre: nombre.trim(),
          unidadMedidaId: unidadFinal.id,
          categoriaId: Number(categoriaId),
          // «Avisarme cuando queden menos de…» (2-dic): lo escrito, o 0 (sin aviso); un alta sin él nace en 0.
          // Lo que se estima viaja con el que ya tenía, como antes.
          puntoReorden: soloCompra ? 0 : vigilaStock ? (minimoFinal ?? 0) : (insumo?.puntoReorden ?? 0),
          proveedor: proveedor.trim(),
          ...(vencimiento ? { vencimiento } : {}),
          // Sin `costoCompra`: con recetas el costo entra sólo por las compras.
          ...(forma ? { compraUnidad: forma.nombre, compraContenido } : {}),
          // Sin rinde ni «lo cuento»: no hay porciones ni stock que vigilar. Los campos nuevos
          // sólo viajan cuando hacen falta (un backend anterior no los conoce).
          ...(soloCompra
            ? { gastoAlComprar: true, gastoCategoria, seCuenta: false }
            : { ...rinde, ...(insumo?.gastoAlComprar ? { gastoAlComprar: false } : {}) }),
        };

    setGuardando(true);
    try {
      if (categoriaId === CREAR_DESCARTABLES) {
        const nueva = await api.crearCategoria({ nombre: CATEGORIA_DESCARTABLES, esInsumo: true });
        // Queda elegida: si el insumo no se guarda, el reintento no la crea de nuevo.
        setCreada(nueva);
        setCategoriaId(String(nueva.id));
        input.categoriaId = nueva.id;
      }
      const guardado = insumo ? await api.actualizarInsumo(insumo.id, input) : await api.crearInsumo(input);
      onGuardado(guardado);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setGuardando(false);
    }
  }

  /**
   * Un insumo que se pasa a Producción (lo prepara la cocina) o un preparado que
   * vuelve a Insumos (se va a comprar hecho). Su stock y sus recetas siguen
   * igual; cambia de dónde sale el costo. Un insumo pasado a Producción lleva a
   * esa pantalla, que es donde ahora vive.
   */
  async function pasar() {
    if (!insumo || moviendo) return;
    setMoviendo(true);
    setError("");
    try {
      const guardado = await api.actualizarInsumo(insumo.id, { sePrepara: !preparado });
      setPasando(false);
      if (preparado) onGuardado(guardado);
      else navigate(RUTA_PRODUCCION);
    } catch (err) {
      setPasando(false);
      setError(err instanceof Error ? err.message : "No se pudo cambiar");
    } finally {
      setMoviendo(false);
    }
  }

  return (
    <Modal
      abierto
      titulo={preparado ? (esEdicion ? "Editar preparado" : "Nuevo preparado") : esEdicion ? "Editar insumo" : "Nuevo insumo"}
      subtitulo={
        esEdicion
          ? insumo.nombre
          : preparado
            ? "Lo que dejás listo con tus insumos antes de vender"
            : desdePlantilla
              ? "Con lo típico ya puesto: cambialo si lo comprás distinto"
              : "Materia prima que se compra, no se vende"
      }
      onClose={cerrar}
      // Un formulario largo: un toque al costado no lo borra.
      cerrarAlClicAfuera={false}
      ancho="max-w-xl"
      acciones={
        <>
          <Boton variante="ghost" onClick={cerrar}>
            Cancelar
          </Boton>
          <Boton icono="save" onClick={guardar} disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-5">
        {/* Los descartables son de lo que se compra: un preparado no lo necesita. */}
        {!preparado && (
          <div className="flex items-start gap-2 rounded-xl bg-primary-50 px-3.5 py-2.5 text-[13px] text-primary-700">
            <Icon name="info" size={17} className="shrink-0" />
            <span>{DESCARTABLES_CON_RECETAS}</span>
          </div>
        )}

        <Bloque numero={1} titulo="Qué es">
          <Campo label="Nombre">
            {/* En la PC el foco va al nombre; con el dedo no, o el teclado tapa el formulario. */}
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus={enfocaSolo()} />
          </Campo>
          <Campo label="Categoría">
            <Select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
              <option value="">Elegí una categoría</option>
              {todas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
              {ofreceDescartables && <option value={CREAR_DESCARTABLES}>+ Crear «{CATEGORIA_DESCARTABLES}»</option>}
            </Select>
          </Campo>
        </Bloque>

        <Bloque numero={2} titulo={preparado ? "En qué lo medís" : "Cómo lo comprás"}>
          <div className="flex flex-wrap gap-2">
            {/* Un preparado no se compra: se mide en la unidad misma (unidad, kilo o litro). */}
            {(preparado ? MEDIDAS_PREPARADO.map((n) => formaCompra(n)!) : FORMAS_COMPRA).map((f) => (
              <Chip key={f.nombre} activo={f.nombre === forma?.nombre} onClick={() => elegirCompra(f)}>
                {f.nombre}
              </Chip>
            ))}
          </div>
          {preparado && (
            <p className="text-[12px] text-texto-3">
              Unidad para lo que contás (pollos, silpanchos); kilo o litro para lo que va a granel (llajua, salsa, arroz
              cocido).
            </p>
          )}

          {forma && !forma.esLaBase && (
            <div>
              <label htmlFor={`${ids}-contenido`} className="mb-1.5 block text-[13px] font-semibold text-texto-2">
                Cada {forma.nombre.toLowerCase()} trae
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id={`${ids}-contenido`}
                  type="number"
                  inputMode="decimal"
                  value={contenido}
                  onChange={(e) => setContenido(e.target.value)}
                  className="w-28 text-right"
                />
                {forma.base ? (
                  <span className="text-sm text-texto-2">{PALABRAS_BASE[forma.base].plural}</span>
                ) : (
                  <div className="w-36">
                    <Select
                      aria-label={`En qué viene ${elBulto(forma).toLowerCase()}`}
                      value={base ?? forma.baseSugerida}
                      onChange={(e) => setBaseElegida(e.target.value as BaseInsumo)}
                    >
                      {(Object.keys(PALABRAS_BASE) as BaseInsumo[]).map((b) => (
                        <option key={b} value={b}>
                          {PALABRAS_BASE[b].plural}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>
            </div>
          )}

          {pideUnidad && (
            <Campo
              label="Unidad de medida"
              hint={
                forma && palabras ? `Tu negocio no tiene una unidad de ${palabras.plural}: elegí con cuál lo llevás.` : undefined
              }
            >
              <Select value={unidadId} onChange={(e) => setUnidadId(e.target.value)}>
                <option value="">Elegí una</option>
                {unidades.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre}
                  </option>
                ))}
              </Select>
            </Campo>
          )}

          {cambiaUnidad && (
            <p role="note" className="rounded-lg bg-warning-bg px-3 py-2 text-[12px] text-warning-text">
              Ojo: la unidad pasa de {insumo.unidad?.nombre ?? "la que tenía"} a {unidadFinal.nombre}. El stock y el costo
              que ya tiene se van a leer en {enUnidad}.
            </p>
          )}
        </Bloque>

        {!soloCompra && (
        <Bloque numero={3} titulo="Para cuánto te alcanza (opcional)">
          <div className="grid grid-cols-2 items-end gap-3">
            <Campo label={`Con cuánto (en ${enUnidad})`}>
              <Input
                type="number"
                inputMode="decimal"
                placeholder="1"
                value={rindeCantidad}
                onChange={(e) => setRindeCantidad(e.target.value)}
              />
            </Campo>
            <Campo label="Sirvo (cuántas)">
              <Input type="number" inputMode="decimal" value={rindePorciones} onChange={(e) => setRindePorciones(e.target.value)} />
            </Campo>
          </div>

          <div>
            <p id={`${ids}-porcion`} className="mb-1.5 text-[13px] font-semibold text-texto-2">
              Lo que sirvo se llama
            </p>
            <div role="group" aria-labelledby={`${ids}-porcion`} className="flex flex-wrap gap-2">
              {NOMBRES_PORCION.map((p) => (
                <Chip key={p.nombre} activo={nombrePorcion === p.nombre} onClick={() => setPorcionNombre(p.nombre)}>
                  {p.plural}
                </Chip>
              ))}
            </div>
          </div>

          {alcanza ? (
            <p className="text-[13px] font-semibold text-primary-700">{alcanza}</p>
          ) : (
            rp != null &&
            rp > 0 &&
            !nombrePorcion && (
              // Después de tocar «Guardar», en rojo: sin el nombre no se guarda (2-dic).
              <p role={faltaPorcion ? "alert" : undefined} className={faltaPorcion ? "text-[12px] font-semibold text-danger-text" : "text-[12px] text-texto-3"}>
                Elegí cómo se llama lo que servís.
              </p>
            )
          )}

          {puedeSerPollo && (
            <label className="flex min-h-11 items-center gap-2.5 rounded-xl border border-borde bg-white px-3.5 py-2">
              <input
                type="checkbox"
                checked={polloEntero}
                onChange={(e) => setPolloEntero(e.target.checked)}
                className="h-5 w-5 shrink-0 rounded border-borde accent-primary"
              />
              <span className="text-sm text-texto">Es un pollo entero: 2 alas, 2 pechos, 2 piernas y 2 contras</span>
            </label>
          )}

          {preparado ? (
            <p className="text-[12px] text-texto-3">
              Si no lo sabés, dejalo vacío: en las recetas lo vas a medir en gramos, litros o unidades.
            </p>
          ) : base === "UNIDAD" && rp == null ? (
            <p className="text-[12px] text-texto-3">
              Lo que se usa de a uno (bandejas, bolsas, vasos) no lo necesita: dejalo vacío y en la receta ponés cuántas
              unidades lleva.
            </p>
          ) : (
            <p className="text-[12px] text-texto-3">
              Para lo que no va plato por plato, como el aceite o el gas: poné cuánto gastás y para cuánto te alcanza.
              Ej.: con 20 litros sirvo 500 porciones.
            </p>
          )}
        </Bloque>
        )}

        <Bloque numero={soloCompra ? 3 : 4} titulo="Cómo lo controlás">
          <div className="grid gap-2 sm:grid-cols-2">
            {/* Primero lo que pasa y después los ejemplos (3-dic): con «Lo estimo» no hay
                aviso de mínimo ni «Para reponer». Ninguno de los dos frena una venta. Quien
                quiere el aviso del arroz (su plato fuerte) lo pasa a «Lo cuento». */}
            <OpcionControl
              activa={seCuenta === true && !soloCompra}
              titulo="Lo cuento"
              texto="Te avisa cuando queda poco y dice para cuántos platos alcanza. Para lo importante: pollos, carnes, gaseosas, o el arroz si es tu plato fuerte."
              onClick={() => {
                setSoloCompra(false);
                setSeCuenta(true);
              }}
            />
            <OpcionControl
              activa={seCuenta === false && !soloCompra}
              titulo="Lo estimo"
              texto="Sólo calcula cuánto debería quedar, sin avisos. Para lo que no vale la pena medir: sal, condimentos, aceite."
              onClick={() => {
                setSoloCompra(false);
                setSeCuenta(false);
              }}
            />
            {/* Un preparado se prepara con una receta: no se ofrece. Un insumo que ya va en recetas, tampoco hasta sacarlo. */}
            {!preparado && (
              <div className="sm:col-span-2">
                <OpcionControl
                  activa={soloCompra}
                  titulo="Sólo registro la compra"
                  texto={textoSoloRegistro(nombreGasto)}
                  deshabilitada={!soloCompra && enRecetas > 0}
                  aviso={!soloCompra && enRecetas > 0 ? textoVaEnRecetas(enRecetas) : undefined}
                  onClick={() => setSoloCompra(true)}
                />
              </div>
            )}
          </div>
          {soloCompra && (
            <VaAGastos
              codigo={gastoCategoria}
              nombreGuardado={insumo?.gastoCategoriaNombre}
              categorias={categoriasGasto}
              puedeElegir={puedeElegirGasto}
              onChange={setGastoCategoria}
            />
          )}
          {/* El mínimo (2-dic): con lo que queda en él o debajo, la lista marca «Reponer» y el tablero lo avisa.
              Sólo con «Lo cuento»: lo que se estima no tiene stock que vigilar. */}
          {vigilaStock && (
            <div>
              <label htmlFor={`${ids}-minimo`} className="mb-1.5 block text-[13px] font-semibold text-texto-2">
                Avisarme cuando queden menos de
              </label>
              {/* El campo angosto y la unidad a su derecha, en el mismo renglón también a 360 px
                  (3-dic: el `w-28` del campo perdía contra su `w-full` y «litros» caía abajo). */}
              <div className="flex items-center gap-2">
                <div className="w-28 shrink-0">
                  <Input
                    id={`${ids}-minimo`}
                    type="number"
                    inputMode="decimal"
                    value={minimo}
                    onChange={(e) => setMinimo(e.target.value)}
                    className="text-right"
                  />
                </div>
                {unidadDelMinimo && <span className="min-w-0 text-sm text-texto-2">{unidadDelMinimo}</span>}
              </div>
              <p className="mt-1 text-xs text-texto-4">Opcional: vacío, no avisa.</p>
              {minimoEnBultos && <p className="mt-0.5 text-xs text-texto-3">Equivale a {minimoEnBultos.texto}.</p>}
            </div>
          )}
        </Bloque>

        {preparado ? (
          // Un preparado no se compra: su costo sale de lo que pagás por cada insumo de su receta.
          <section aria-label="Costo" className="rounded-xl border border-borde-soft bg-muted p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] font-bold text-texto">Costo · sale de su receta</p>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-texto-3">No se carga acá</span>
            </div>
            {costo != null ? (
              <dl className="mt-2.5 grid grid-cols-2 gap-2">
                <Cifra etiqueta={`Cada ${palabras?.singular ?? insumo?.unidad?.nombre.toLowerCase() ?? "unidad"}`} valor={fmtCosto(costo)} />
                {costoPorcion != null && <Cifra etiqueta={`Cada ${nombrePorcion || "porción"}`} valor={fmtCosto(costoPorcion)} />}
              </dl>
            ) : (
              <p className="mt-1.5 text-sm font-semibold text-texto-2">Todavía sin costo</p>
            )}
            <p className="mt-1.5 text-[12px] text-texto-3">
              Sale de lo que pagás por cada insumo que lleva: se calcula solo al armar su receta y con cada compra.
            </p>
          </section>
        ) : (
          <section aria-label="Costo" className="rounded-xl border border-borde-soft bg-muted p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] font-bold text-texto">Costo · sale de tus compras</p>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-texto-3">No se carga acá</span>
            </div>
            {costo != null ? (
              <>
                <dl className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {costoBulto != null && forma && <Cifra etiqueta={elBulto(forma)} valor={fmtMoney(costoBulto)} />}
                  <Cifra etiqueta={`Cada ${palabras?.singular ?? insumo?.unidad?.nombre.toLowerCase() ?? "unidad"}`} valor={fmtCosto(costo)} />
                  {costoPorcion != null && <Cifra etiqueta={`Cada ${nombrePorcion || "porción"}`} valor={fmtCosto(costoPorcion)} />}
                </dl>
                <p className="mt-2 text-[12px] text-texto-3">
                  Es lo que pagaste en tu última compra. Se actualiza solo cada vez que registrás una entrada en Movimientos.
                </p>
              </>
            ) : (
              <>
                <p className="mt-1.5 text-sm font-semibold text-texto-2">Todavía sin costo</p>
                <p className="mt-0.5 text-[12px] text-texto-3">
                  Se carga solo con tu primera compra: registrala en Movimientos como una entrada
                  {forma && !forma.esLaBase ? `, por ${forma.nombre.toLowerCase()} y con lo que pagaste` : ", con lo que pagaste"}.
                </p>
              </>
            )}
            {esEdicion && registraCompras && (
              <Boton variante="ghost" icono="cart" className="mt-3" onClick={() => navigate(RUTA_REGISTRAR_COMPRA)}>
                Registrar una compra
              </Boton>
            )}
          </section>
        )}

        {/* Un preparado no tiene proveedor ni vencimiento: no se compra. */}
        {!preparado && (
          <>
            <Campo label="Proveedor">
              <Input value={proveedor} onChange={(e) => setProveedor(e.target.value)} />
            </Campo>

            <Campo label="Vencimiento" hint="Opcional">
              <Input type="date" value={vencimiento} onChange={(e) => setVencimiento(e.target.value)} />
            </Campo>
          </>
        )}

        {/* Discretos, al pie: cambiar de lugar no es lo que se viene a hacer acá. */}
        {esEdicion && (preparado || produccion) && (
          <button
            type="button"
            onClick={() => setPasando(true)}
            className="min-h-11 rounded-lg px-1 text-left text-[13px] font-semibold text-texto-3 underline underline-offset-2 hover:text-texto-2"
          >
            {preparado ? "Pasarlo a Insumos (lo voy a comprar hecho)" : "Lo preparo yo: pasarlo a Producción"}
          </button>
        )}

        <ErrorMsg>{error}</ErrorMsg>

        {/* La pregunta se dibuja encima (va al <body>, como todo Modal). */}
        {esEdicion && (preparado || produccion) && (
          <Confirmar
            abierto={pasando}
            titulo={preparado ? "Pasarlo a Insumos" : "Pasarlo a Producción"}
            texto={
              preparado
                ? `${insumo.nombre} deja de estar en Producción y vuelve a Insumos, para comprarlo hecho. Su stock y sus recetas siguen igual; el costo va a salir de tus compras.`
                : `${insumo.nombre} deja de estar en Insumos y pasa a Producción. Su stock y sus recetas siguen igual; el costo va a salir de su receta.`
            }
            etiquetaOk={preparado ? "Pasarlo a Insumos" : "Pasarlo a Producción"}
            procesando={moviendo}
            onCancel={() => setPasando(false)}
            onOk={() => void pasar()}
          />
        )}
        <Confirmar
          abierto={saliendo}
          titulo="Salir sin guardar"
          texto="Tenés cambios en la ficha que todavía no guardaste. Si salís ahora, se pierden."
          etiquetaOk="Salir sin guardar"
          onCancel={() => setSaliendo(false)}
          onOk={() => {
            setSaliendo(false);
            onClose();
          }}
        />
      </div>
    </Modal>
  );
}

/** Un bloque numerado del formulario. El número no entra en el nombre del grupo. */
function Bloque({ numero, titulo, children }: { numero: number; titulo: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.12em] text-texto-3">
        <span
          aria-hidden="true"
          className="flex h-5 w-5 items-center justify-center rounded-full bg-primary-50 text-[11px] tracking-normal text-primary-700"
        >
          {numero}
        </span>
        {titulo}
      </legend>
      {/* El aire va en el contenido: el margen de un <legend> no se respeta igual en todos los navegadores. */}
      <div className="space-y-3 pt-2.5">{children}</div>
    </fieldset>
  );
}

/** Un chip que se elige (uno por grupo). 44 px de alto: es para el dedo. */
function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={`min-h-11 whitespace-nowrap rounded-full px-4 text-[13px] font-semibold transition-colors ${
        activo ? "bg-primary-boton text-white" : "border border-borde bg-white text-texto-2 hover:bg-muted"
      }`}
    >
      {children}
    </button>
  );
}

/** «Lo cuento» / «Lo estimo»: una tarjeta-botón con su explicación. */
function OpcionControl({
  activa,
  titulo,
  texto,
  onClick,
  deshabilitada = false,
  aviso,
}: {
  activa: boolean;
  titulo: string;
  texto: string;
  onClick: () => void;
  /** Se ve apagada y no se puede elegir (con el `aviso` de por qué). */
  deshabilitada?: boolean;
  aviso?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={activa}
      disabled={deshabilitada}
      onClick={onClick}
      className={`min-h-11 w-full rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
        activa ? "border-primary bg-primary-50" : "border-borde bg-white enabled:hover:bg-muted"
      }`}
    >
      <span className={`block text-sm font-bold ${activa ? "text-primary-700" : "text-texto"}`}>{titulo}</span>
      <span className="mt-0.5 block text-[12px] text-texto-3">{texto}</span>
      {aviso && <span className="mt-1 block text-[12px] font-semibold text-warning-text">{aviso}</span>}
    </button>
  );
}

function Cifra({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-white px-2.5 py-2">
      <dt className="text-[12px] text-texto-3">{etiqueta}</dt>
      <dd className="text-sm font-bold tabular-nums text-texto">{valor}</dd>
    </div>
  );
}

