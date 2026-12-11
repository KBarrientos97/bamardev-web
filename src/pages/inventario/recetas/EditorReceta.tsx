import { useId, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../../../components/Icon";
import { AvisoOk, Boton, Cargando, Confirmar, ErrorMsg, Input, Modal } from "../../../components/ui";
import { api } from "../../../lib/api";
import { fmtMoney, fmtPlata } from "../../../lib/format";
import { apiRecetas } from "../../../lib/recetas/api";
import {
  anchoDelCosto,
  costoDeRenglon,
  costoParaLlevar,
  costoPlato,
  loQueDeja,
  rangoCosto,
  round2,
  renglonSinCosto,
  sinCosto as sinCostoDe,
  soloEmpaques,
  vaPorCantidad,
} from "../../../lib/recetas/calculo";
import { recetasDe } from "../../../lib/recetas/donde";
import { cantidadValida, deBase, medidaDeTexto, unidadInicial, unidadParaMostrar } from "../../../lib/recetas/medida";
import type { UnidadMedidaRenglon } from "../../../lib/recetas/medida";
import { MAX_RENGLONES, porcionesValidas } from "../../../lib/recetas/planilla";
import type {
  GrupoReceta,
  InsumoReceta,
  LineaRecetaInput,
  LineaRecetaPlato,
  RecetaPlato,
} from "../../../lib/recetas/tipos";
import { useApi } from "../../../lib/useApi";
import { useAtrasConCambios } from "../../../lib/useAtrasConCambios";
import { useAvisoAlCerrar } from "../../../lib/useAvisoAlCerrar";
import { useAuth } from "../../../store/AuthContext";
import type { PartesInsumo } from "../../../types";
import { RUTA_REGISTRAR_COMPRA } from "../Movimientos";
import { Agregar } from "./Agregar";
import { Medida } from "./Medida";
import { Plata } from "./Plata";
import {
  SACALO,
  ayudaPuro,
  cantidadDe,
  cuantoEnPorciones,
  cuantoEsEnElPlato,
  esDePresas,
  faltanCostoPorTipo,
  queEsLaPorcion,
  textoAlcanza,
  textoCantidadEnResumen,
  textoCantidadMal,
  textoDosVeces,
  textoFueraDeLosInsumos,
  textoParte,
  textoPoneCuanto,
  textoPreparadoSinCosto,
  textoPresas,
  unir,
} from "./textos";

/**
 * El editor de la receta de un plato (CONTRATO-recetas-plato §3.4): lo que
 * lleva siempre, la guarnición o lo que se puede quitar (sale completo; el
 * cliente puede quitar o pedir «puro») y las presas. Lo abren Artículos y
 * «Costos de platos».
 *
 * Que se entienda sola y sirva a cualquier cocina (CONTRATO-receta-clara,
 * 28-nov): la guía «Cómo se arma una receta», cada renglón dice qué es una
 * porción del insumo y cuánto es en este plato («3 porciones = 250 g»), las
 * presas sólo aparecen si el negocio cargó un pollo, y al final el «Resumen del
 * plato» como la planilla de costos en papel.
 *
 * El costo se ve EN VIVO mientras se arma, con las mismas cuentas del backend
 * (`lib/recetas/calculo.ts`); al guardar, el backend escribe el suyo en la
 * ficha del plato. Sin `costos.ver` la receta llega sin plata: no se dibuja
 * «Cuánto te deja» y ni los renglones ni el resumen muestran costos.
 *
 * Nada se guarda hasta «Guardar» (`PUT /recetas-plato/:id`, la receta entera).
 * «Volver a Elaborado» guarda los renglones pero el plato deja de calcular su
 * costo y de descontar insumos.
 *
 * Porciones o gramos (CONTRATO-produccion-mermas §2.3, 29-nov): cada renglón de
 * lo de siempre y de lo que se puede quitar se mide con `Medida`, en porciones
 * del insumo (como siempre) o en una cantidad exacta (g, kg, ml, litros,
 * unidades). Un insumo sin rinde entra igual, en su unidad exacta. Las presas
 * van siempre en presas.
 */

/** Un plato del que se puede copiar la receta. */
export interface PlatoParaCopiar {
  id: number;
  nombre: string;
}

interface Renglon {
  insumoId: number;
  grupo: GrupoReceta;
  /**
   * Como está escrito, en `unidad`: se puede estar tecleando «0,5». Vacío en las
   * presas hasta elegir cuántas, y en un renglón nuevo por cantidad.
   */
  valor: string;
  /** En qué está escrito: porciones del insumo o una unidad exacta. Las presas, siempre en porciones. */
  unidad: UnidadMedidaRenglon;
  puro: boolean;
}

/**
 * La llave de un renglón: el insumo y si es un empaque. El mismo insumo puede
 * ir en el plato y además en «Sólo para llevar» (5-dic).
 */
const claveDe = (r: Pick<Renglon, "insumoId" | "grupo">) => `${r.insumoId}:${r.grupo === "LLEVAR" ? "L" : "P"}`;

/** Un renglón con lo que se sabe de su insumo. */
interface Vista {
  r: Renglon;
  nombre: string;
  porcionNombre: string;
  costoPorcion: number | null;
  /** Lo que cuesta la unidad base del insumo: el costo de un renglón por cantidad. */
  costoBase: number | null;
  partes: PartesInsumo | null;
  /**
   * Está entre los insumos que se pueden usar: vigente y, si va por porciones,
   * con su rinde completo (por cantidad no hace falta).
   */
  vigente: boolean;
  /** Tiene su rinde completo: se puede escribir en porciones. */
  configurado: boolean;
  /** La unidad base y el rinde del insumo, para decir qué es una porción y cuánto es en el plato. Null si no llegaron. */
  unidad: string | null;
  rindeCantidad: number | null;
  rindePorciones: number | null;
  /** Es un preparado (con «Preparaciones y producción»): sin costo, le falta a su receta, no una compra. */
  sePrepara: boolean;
}

const CANTIDADES_PRESA = [1, 2, 4, 8];
const ORDEN: GrupoReceta[] = ["FIJO", "GUARNICION", "PRESA", "LLEVAR"];
/** «Cargar un insumo nuevo» lleva a la lista de Insumos. */
const RUTA_INSUMOS = "/inventario/insumos";
/** «Ir a Producción»: un preparado sin costo se arregla armando su receta. */
const RUTA_PRODUCCION = "/inventario/produccion";

// La lectura de las porciones y de las cantidades, los topes del backend y el
// selector «Agregar…» son los mismos de la «Planilla de recetas»: viven en
// `lib/recetas/medida.ts`, `lib/recetas/planilla.ts` y `./Agregar`.

/**
 * Un renglón guardado, como se edita: por porciones, como siempre; por
 * cantidad, en gramos (o ml) si es menos de un kilo (o un litro) y si no en su
 * unidad base (0,15 kg se reabre como 150 g).
 */
function desdeGuardada(lineas: LineaRecetaPlato[]): Renglon[] {
  return lineas.map((l) => {
    const base = { insumoId: l.insumoId, grupo: l.grupo, puro: l.grupo === "GUARNICION" && l.puro };
    if (vaPorCantidad(l)) {
      const unidad = unidadParaMostrar(l.cantidad!, l);
      return { ...base, valor: String(deBase(l.cantidad!, unidad, l)), unidad };
    }
    return { ...base, valor: String(l.porciones ?? ""), unidad: "PORCION" as const };
  });
}

/** En el orden de la pantalla: lo fijo, lo que se puede quitar y las presas. */
function ordenados<T extends { r: Renglon } | Renglon>(lista: T[]): T[] {
  const grupo = (x: T) => ("r" in x ? x.r.grupo : x.grupo);
  return ORDEN.flatMap((g) => lista.filter((x) => grupo(x) === g));
}

/** Lo escrito, leído: las porciones, o la cantidad en la unidad base. Null si no vale. */
function leido(r: Renglon): number | null {
  return r.unidad === "PORCION" ? porcionesValidas(r.valor) : cantidadValida(r.valor, r.unidad);
}

/**
 * La receta como se mandaría: para saber si hay algo sin guardar. Pasar de
 * gramos a kilos no es un cambio (se manda lo mismo); de porciones a gramos, sí.
 */
function firma(renglones: Renglon[]): string {
  return JSON.stringify(
    ordenados(renglones).map((r) => [
      r.insumoId,
      r.grupo,
      r.unidad === "PORCION" ? "P" : "C",
      leido(r) ?? `${r.unidad}:${r.valor.trim()}`,
      r.grupo === "GUARNICION" && r.puro,
    ]),
  );
}

/**
 * Un renglón para las cuentas de plata (`lib/recetas/calculo.ts`): por
 * porciones o por cantidad en la base, con lo que cuesta cada una. Lo que no
 * vale cuenta 0.
 */
function enCuentas(v: Vista) {
  const porCantidad = v.r.unidad !== "PORCION";
  return {
    porciones: porCantidad ? null : (porcionesValidas(v.r.valor) ?? 0),
    cantidad: porCantidad ? (cantidadValida(v.r.valor, v.r.unidad) ?? 0) : null,
    costoPorcion: v.costoPorcion,
    costoBase: v.costoBase,
  };
}

export default function EditorReceta({
  platoId,
  onClose,
  onGuardada,
  platos,
  sucursalId,
  continua,
}: {
  platoId: number;
  onClose: () => void;
  /** Se guardó (con «Guardar» o «Volver a Elaborado»): lo que devolvió el backend. */
  onGuardada: (receta: RecetaPlato) => void;
  /** Los platos con receta de los que se puede copiar. Sin la lista, se piden al tocar «Copiar». */
  platos?: PlatoParaCopiar[];
  /** De qué local sale «Alcanza para…»; sin él, el criterio de siempre del backend. */
  sucursalId?: number | null;
  /** Viene en lugar de otra hoja (el formulario del artículo): nunca se apilan dos. */
  continua?: "adelante" | "atras";
}) {
  const { negocio, puede } = useAuth();
  const ajustes = recetasDe(negocio);
  const elegirPresa = ajustes?.elegirPresa === true;
  // De fábrica, «puro» descuenta doble porción (CONTRATO §1.1).
  const puroDoble = ajustes?.puroDoble !== false;
  // «Cargar un insumo nuevo» lleva a Insumos: sólo a quien puede abrirla.
  const cargaInsumos = puede("insumos");
  // La guía nombra la «Planilla de recetas» sólo a quien puede abrir «Costos de platos», donde vive.
  const conPlanilla = puede("costos_platos");
  const navigate = useNavigate();

  // Con la clave del plato: si el editor pasa a otro, no se ve el anterior mientras llega.
  const receta = useApi(() => apiRecetas.receta(platoId, sucursalId), [platoId, sucursalId], { clave: platoId });
  const insumos = useApi(() => apiRecetas.insumos(), []);
  const guardada = receta.datos;

  const [renglones, setRenglones] = useState<Renglon[] | null>(null);
  const [cargadaDe, setCargadaDe] = useState<number | null>(null);
  // Al llegar la receta, los renglones arrancan con lo guardado (estado que
  // depende de una respuesta, sin efecto). Un cambio de sucursal la vuelve a
  // pedir pero no pisa lo que se está armando.
  if (guardada && cargadaDe !== guardada.platoId) {
    setCargadaDe(guardada.platoId);
    setRenglones(desdeGuardada(guardada.lineas));
  }

  const [agregandoEn, setAgregandoEn] = useState<"FIJO" | "GUARNICION" | "LLEVAR" | null>(null);
  const [otraPresa, setOtraPresa] = useState(false);
  const [verPlatos, setVerPlatos] = useState(false);
  const [copiandoDe, setCopiandoDe] = useState<number | null>(null);
  const [copiada, setCopiada] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [volviendo, setVolviendo] = useState(false);
  /** A qué pantalla se quiere ir con cambios sin guardar (pregunta «Salir sin guardar»). */
  const [saliendoA, setSaliendoA] = useState<string | null>(null);
  /** Cerrar (Cancelar, la X o Escape) con cambios sin guardar: la misma pregunta (2-dic). */
  const [cerrandoConCambios, setCerrandoConCambios] = useState(false);

  // Los platos para copiar: los que manda quien abre el editor, o los del
  // catálogo (sólo si hace falta, al tocar «Ver los platos»).
  const delCatalogo = useApi(
    () =>
      platos || !verPlatos
        ? Promise.resolve(null)
        : api
            .getProductos(false)
            .then((ps) => ps.filter((p) => p.conReceta).map((p) => ({ id: p.id, nombre: p.nombre }))),
    [verPlatos, !!platos],
  );
  const paraCopiar = (platos ?? delCatalogo.datos ?? []).filter((p) => p.id !== platoId);

  const porId = useMemo(() => new Map((insumos.datos ?? []).map((i) => [i.id, i])), [insumos.datos]);
  const guardadaPorId = useMemo(
    () => new Map((guardada?.lineas ?? []).map((l) => [l.insumoId, l])),
    [guardada],
  );
  // Sin la lista todavía no se sabe qué insumo sigue vigente: no se marca nada.
  const listaInsumos = insumos.datos != null;
  // Sin `costos.ver` la receta llega sin plata (QA S2SEG-04, como belleza).
  const veCostos = guardada?.costo != null;

  const vistas: Vista[] = (renglones ?? []).map((r) => {
    const i = porId.get(r.insumoId);
    const g = guardadaPorId.get(r.insumoId);
    const rindeCantidad = i?.rindeCantidad ?? g?.rindeCantidad ?? null;
    const rindePorciones = i?.rindePorciones ?? g?.rindePorciones ?? null;
    const configurado = i
      ? i.configurado
      : (rindeCantidad ?? 0) > 0 && (rindePorciones ?? 0) > 0 && !!g?.porcionNombre?.trim();
    return {
      r,
      nombre: i?.nombre ?? g?.nombre ?? `Insumo ${r.insumoId}`,
      porcionNombre: (i?.porcionNombre ?? g?.porcionNombre ?? "").trim() || "porción",
      costoPorcion: i ? i.costoPorcion : (g?.costoPorcion ?? null),
      costoBase: i ? (i.costoBase ?? null) : (g?.costoBase ?? null),
      partes: i?.partes ?? g?.partes ?? null,
      // Por cantidad alcanza con que el insumo siga vigente; por porciones, además, con su rinde.
      vigente: !listaInsumos || (!!i && (r.unidad !== "PORCION" || i.configurado)),
      configurado,
      // Un backend de antes no manda el rinde: el renglón no dice el equivalente.
      unidad: i?.unidad ?? g?.unidad ?? null,
      rindeCantidad,
      rindePorciones,
      // Sólo viaja con «Preparaciones y producción» prendido.
      sePrepara: i?.sePrepara === true,
    };
  });

  const cambiado = !!guardada && !!renglones && firma(renglones) !== firma(desdeGuardada(guardada.lineas));
  const paraCuentas = vistas.map((v) => ({
    nombre: v.nombre,
    grupo: v.r.grupo,
    ...enCuentas(v),
    puro: v.r.puro,
  }));
  // Con sólo empaques el plato conserva el costo de su ficha: la receta no lo calcula.
  const aMano = soloEmpaques(paraCuentas) && guardada?.costoFicha != null;
  const deFicha = aMano ? guardada.costoFicha! : null;
  // Sin cambios se muestra lo que dijo el backend (es lo que está en la ficha);
  // con cambios, la cuenta en vivo, que es la misma.
  const costo = deFicha ?? (!cambiado && guardada?.costo != null ? guardada.costo : costoPlato(paraCuentas));
  const rango =
    deFicha != null
      ? { minimo: deFicha, maximo: deFicha }
      : !cambiado && guardada?.costoMinimo != null && guardada.costoMaximo != null
        ? { minimo: guardada.costoMinimo, maximo: guardada.costoMaximo }
        : rangoCosto(paraCuentas, puroDoble);
  const faltanCosto = !cambiado && guardada ? guardada.sinCosto : sinCostoDe(paraCuentas);
  // Una sola cuenta de lo que deja: la usan «Cuánto te deja» y el pie del resumen.
  const deja = loQueDeja(guardada?.precio ?? null, costo);
  // Lo que suman los empaques de «Sólo para llevar» (null si el plato no tiene). Sin
  // cambios, lo que dijo el backend; un backend de antes no lo manda y se calcula.
  const costoLlevar =
    !cambiado && guardada?.costoLlevar !== undefined ? guardada.costoLlevar : costoParaLlevar(paraCuentas);
  // Lo que deja el plato si sale para llevar: precio − costo − empaques.
  const dejaLlevar =
    costoLlevar != null && guardada?.precio != null ? round2(guardada.precio - costo - costoLlevar) : null;

  // Un insumo va una sola vez en el plato y una sola vez en «Sólo para llevar»:
  // el backend rechaza los repetidos de cada lado.
  const enReceta = new Set((renglones ?? []).map(claveDe));
  const presa = vistas.find((v) => v.r.grupo === "PRESA");
  const libresEn = (grupo: GrupoReceta) =>
    (insumos.datos ?? []).filter((i) => !enReceta.has(claveDe({ insumoId: i.id, grupo })) && !esDePresas(i));
  const libres = libresEn("FIJO");
  const pollos = (insumos.datos ?? []).filter(
    (i) => esDePresas(i) && (!enReceta.has(claveDe({ insumoId: i.id, grupo: "PRESA" })) || i.id === presa?.r.insumoId),
  );
  // Las presas, sólo si el negocio cargó un pollo que las sirva o si la receta
  // ya las trae: una hamburguesería no ve nada de presas.
  const conPresas = !!presa || pollos.length > 0;

  // Se descuenta dos veces (CONTRATO-produccion-mermas §3.6): un insumo que el
  // plato lleva suelto y también dentro de un preparado que el plato lleva. El
  // motor no puede saber si es a propósito: se avisa y no se frena. `lleva`
  // sólo viaja con «Preparaciones y producción» prendido.
  const preparadosDelPlato = (renglones ?? [])
    .map((r) => porId.get(r.insumoId))
    .filter((i): i is InsumoReceta => !!i && i.sePrepara === true && (i.lleva?.length ?? 0) > 0);
  const enPreparados = (insumoId: number) =>
    preparadosDelPlato.filter((p) => p.id !== insumoId && p.lleva!.includes(insumoId)).map((p) => p.nombre);

  function cambiar(clave: string, cambio: Partial<Renglon>) {
    setRenglones((rs) => (rs ?? []).map((r) => (claveDe(r) === clave ? { ...r, ...cambio } : r)));
  }
  function quitar(clave: string) {
    setRenglones((rs) => (rs ?? []).filter((r) => claveDe(r) !== clave));
  }
  function agregar(i: InsumoReceta, grupo: GrupoReceta) {
    // Con rinde, arranca en una porción, como el stepper de la maqueta; sin rinde,
    // en su unidad exacta y vacío (un campo para cargar un dato arranca vacío).
    // Puro, apagado (como en la base). Las presas, siempre en presas.
    // Un empaque que se cuenta de a uno (bandeja, bolsa, vaso) entra en 1: es lo
    // de casi siempre, y vacío no dejaba guardar.
    const unidad = grupo === "PRESA" ? "PORCION" : unidadInicial(i);
    const deAUno = unidad === "PORCION" || (grupo === "LLEVAR" && unidad === "BASE");
    const valor = grupo !== "PRESA" && deAUno ? "1" : "";
    setRenglones((rs) => [...(rs ?? []), { insumoId: i.id, grupo, valor, unidad, puro: false }]);
    setError("");
  }
  /** El pollo de las presas: si ya había uno, se cambia y se quedan las presas elegidas. */
  function elegirPollo(i: InsumoReceta) {
    if (presa) {
      setRenglones((rs) => (rs ?? []).map((r) => (r.grupo === "PRESA" ? { ...r, insumoId: i.id } : r)));
    } else {
      agregar(i, "PRESA");
    }
  }

  async function copiarDe(p: PlatoParaCopiar) {
    if (copiandoDe != null) return;
    setCopiandoDe(p.id);
    setError("");
    try {
      const otra = await apiRecetas.receta(p.id, sucursalId);
      setRenglones(desdeGuardada(otra.lineas));
      setOtraPresa(false);
      setCopiada(`Copiaste la receta de ${p.nombre}: revisala y guardá.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo copiar la receta.");
    } finally {
      setCopiandoDe(null);
    }
  }

  /** Lo que impide guardar la receta tal como está, o null. */
  function problema(): string | null {
    if (!vistas.length) return "Agregá al menos un insumo a la receta.";
    if (vistas.length > MAX_RENGLONES) return `Una receta lleva hasta ${MAX_RENGLONES} insumos.`;
    const fuera = vistas.find((v) => !v.vigente);
    if (fuera) return textoFueraDeLosInsumos(fuera.nombre);
    if (presa && !presa.r.valor.trim()) return "Elegí cuántas presas lleva el plato.";
    const mal = vistas.find((v) => leido(v.r) == null);
    if (mal) {
      return mal.r.unidad === "PORCION"
        ? `Revisá las porciones de «${mal.nombre}»: tienen que ser más de 0 y hasta 1000.`
        : textoCantidadMal(mal.nombre, mal.r.unidad, mal);
    }
    return null;
  }

  async function guardar(conReceta: boolean) {
    if (!renglones || guardando) return;
    setError("");
    // «Volver a Elaborado» guarda lo que sirva y no pide nada: es apagar la receta.
    const usables = conReceta ? vistas : vistas.filter((v) => v.vigente && leido(v.r) != null);
    if (conReceta) {
      const p = problema();
      if (p) {
        setError(p);
        return;
      }
    }
    // `porciones` o `cantidad` (en la unidad base), nunca las dos: una receta por
    // porciones manda el mismo cuerpo de siempre.
    const lineas: LineaRecetaInput[] = ordenados(usables).map((v) => ({
      insumoId: v.r.insumoId,
      ...medidaDeTexto(v.r.valor, v.r.unidad)!,
      grupo: v.r.grupo,
      puro: v.r.grupo === "GUARNICION" && v.r.puro,
    }));
    setGuardando(true);
    try {
      onGuardada(await apiRecetas.guardar(platoId, { conReceta, lineas }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar la receta.");
    } finally {
      setGuardando(false);
      setVolviendo(false);
    }
  }

  const cerrar = () => {
    // Con una pregunta abierta, Escape la cierra a ella y no al editor.
    if (guardando || volviendo || saliendoA != null || cerrandoConCambios) return;
    // Con cambios sin guardar, primero «Salir sin guardar» (se perdía una receta entera de un toque).
    if (cambiado) setCerrandoConCambios(true);
    else onClose();
  };
  // El atrás del navegador (el gesto del teléfono) pregunta lo mismo (3-dic);
  // con otra pregunta abierta no abre una encima. Cerrar o recargar la pestaña,
  // el aviso del navegador.
  useAtrasConCambios(cambiado && !guardando, cerrar);
  useAvisoAlCerrar(cambiado);
  /** Ir a otra pantalla (registrar la compra, cargar un insumo): con cambios sin guardar, primero pregunta. */
  const irA = (ruta: string) => (cambiado ? setSaliendoA(ruta) : navigate(ruta));

  const filas = (grupo: GrupoReceta) => vistas.filter((v) => v.r.grupo === grupo);
  const fijos = filas("FIJO");
  const guarnicion = filas("GUARNICION");
  const empaques = filas("LLEVAR");
  /** «3 insumos · Bs 2,34»: lo que suma la parte, con la cuenta del plato (lo que no tiene costo no suma). */
  const parte = (lista: Vista[]) => {
    const conCosto = lista.map(enCuentas).filter((c) => !renglonSinCosto(c));
    const suma = conCosto.length ? costoPlato(conCosto) : null;
    return textoParte(lista.length, suma, veCostos) ?? undefined;
  };
  const cargarNuevo = cargaInsumos ? () => irA(RUTA_INSUMOS) : undefined;

  return (
    <>
      <Modal
        abierto
        titulo={guardada ? `Receta · ${guardada.nombre}` : "Receta del plato"}
        subtitulo="Lo que lleva cada plato. El costo sale de lo que pagás por cada insumo."
        ancho="max-w-5xl"
        cerrarAlClicAfuera={false}
        continua={continua}
        onClose={cerrar}
        acciones={
          <>
            {guardada?.conReceta && (
              <Boton
                variante="ghost"
                className="min-h-11 sm:mr-auto"
                onClick={() => setVolviendo(true)}
                disabled={guardando}
              >
                Volver a Elaborado
              </Boton>
            )}
            <Boton variante="ghost" className="min-h-11" onClick={cerrar} disabled={guardando}>
              Cancelar
            </Boton>
            <Boton icono="save" className="min-h-11" onClick={() => void guardar(true)} disabled={guardando || !renglones}>
              {guardando ? "Guardando…" : "Guardar"}
            </Boton>
          </>
        }
      >
        {receta.error && !guardada ? (
          <ErrorMsg onReintentar={receta.recargar}>{receta.error}</ErrorMsg>
        ) : !guardada || !renglones ? (
          <Cargando texto="Cargando la receta…" />
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
            {/* Arriba en el teléfono y al costado en la compu: lo que cuesta y lo
                que deja, a la vista mientras se arma (como en la maqueta). */}
            <aside className="min-w-0 space-y-3 lg:sticky lg:top-0 lg:col-start-2 lg:row-start-1">
              {veCostos && (
                <CuantoTeDeja
                  precio={guardada.precio}
                  costo={costo}
                  deja={deja}
                  costoLlevar={costoLlevar}
                  dejaLlevar={dejaLlevar}
                  aMano={aMano}
                  rango={rango}
                  faltanCosto={faltanCostoPorTipo(
                    faltanCosto,
                    new Set(vistas.filter((v) => v.sePrepara).map((v) => v.nombre)),
                  )}
                  onRegistrarCompra={() => irA(RUTA_REGISTRAR_COMPRA)}
                  onIrAProduccion={() => irA(RUTA_PRODUCCION)}
                />
              )}
              {vistas.length > 0 && <Alcanza receta={guardada} cambiado={cambiado} />}
            </aside>

            <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1">
              {/* Abierta si el plato todavía no tiene receta; con renglones, plegada. */}
              <Guia abiertaAlEntrar={guardada.lineas.length === 0} conPlanilla={conPlanilla} />
              <ErrorMsg>{error}</ErrorMsg>
              {insumos.error && (
                <ErrorMsg onReintentar={insumos.recargar}>No se pudieron traer tus insumos: {insumos.error}</ErrorMsg>
              )}
              {aMano ? (
                <p role="note" className="rounded-xl bg-primary-50 px-3.5 py-2.5 text-[13px] text-primary-700">
                  Esta receta sólo tiene empaques: el costo del plato sigue siendo el que cargaste en el artículo, y lo
                  podés cambiar ahí. Los empaques se descuentan cuando sale para llevar.
                </p>
              ) : (
                !guardada.conReceta && (
                  <p className="rounded-xl bg-primary-50 px-3.5 py-2.5 text-[13px] text-primary-700">
                    Al guardar, este plato pasa a «Con receta»: el sistema le calcula el costo y la venta descuenta sus
                    insumos.
                  </p>
                )
              )}

              <Seccion
                titulo="Lo que lleva siempre"
                cuenta={parte(fijos)}
                ayuda="Lo que va en todos los platos y el cliente no cambia: la carne, el pan, el aceite, el gas, las salsas."
              >
                {fijos.length > 0 && (
                  <ul className="space-y-2">
                    {fijos.map((v) => (
                      <Fila
                        key={claveDe(v.r)}
                        vista={v}
                        veCostos={veCostos}
                        enPreparados={enPreparados(v.r.insumoId)}
                        onCambiar={cambiar}
                        onQuitar={quitar}
                      />
                    ))}
                  </ul>
                )}
                <Agregar
                  abierto={agregandoEn === "FIJO"}
                  etiqueta="Agregar un insumo"
                  opciones={libres}
                  cargando={insumos.cargando && !listaInsumos}
                  onAbrir={() => setAgregandoEn("FIJO")}
                  onCerrar={() => setAgregandoEn(null)}
                  onElegir={(i) => agregar(i, "FIJO")}
                  onCargarNuevo={cargarNuevo}
                />
              </Seccion>

              <Seccion
                titulo="Guarnición o ingredientes que se pueden quitar"
                nota="Sale completo · el cajero marca sólo lo que el cliente no quiere"
                cuenta={parte(guarnicion)}
                ayuda="El arroz, la papa y el fideo de un pollo; la cebolla y el tomate de una hamburguesa. Si el cliente pide «sin fideo», ese insumo no se descuenta."
              >
                {guarnicion.length === 0 ? (
                  <p className="text-[13px] text-texto-3">Este plato todavía no tiene nada que el cliente pueda quitar.</p>
                ) : (
                  <>
                    <ul className="space-y-2">
                      {guarnicion.map((v) => (
                        <Fila
                          key={claveDe(v.r)}
                          vista={v}
                          veCostos={veCostos}
                          enPreparados={enPreparados(v.r.insumoId)}
                          onCambiar={cambiar}
                          onQuitar={quitar}
                        >
                          <button
                            type="button"
                            aria-pressed={v.r.puro}
                            onClick={() => cambiar(claveDe(v.r), { puro: !v.r.puro })}
                            className={`min-h-11 w-full rounded-xl border px-3 py-2 text-left text-[13px] font-semibold transition-colors ${
                              v.r.puro
                                ? "border-primary-200 bg-primary-50 text-primary-700"
                                : "border-borde bg-white text-texto-3 hover:bg-muted"
                            }`}
                          >
                            Se puede pedir «puro» (sólo eso, sin lo demás): {v.r.puro ? "sí" : "no"}
                          </button>
                        </Fila>
                      ))}
                    </ul>
                    {/* Una sola vez, no en cada renglón: depende del ajuste de Configuración. */}
                    <p className="text-xs text-texto-3">{ayudaPuro(puroDoble)}</p>
                  </>
                )}
                <Agregar
                  abierto={agregandoEn === "GUARNICION"}
                  etiqueta="Agregar lo que se puede quitar"
                  opciones={libres}
                  cargando={insumos.cargando && !listaInsumos}
                  onAbrir={() => setAgregandoEn("GUARNICION")}
                  onCerrar={() => setAgregandoEn(null)}
                  onElegir={(i) => agregar(i, "GUARNICION")}
                  onCargarNuevo={cargarNuevo}
                />
              </Seccion>

              {conPresas && (
                <Seccion titulo="Presas" cuenta={presa ? parte([presa]) : undefined}>
                  <Presas
                    presa={presa}
                    pollos={pollos}
                    veCostos={veCostos}
                    elegirPresa={elegirPresa}
                    otra={otraPresa}
                    onOtra={setOtraPresa}
                    onPollo={elegirPollo}
                    onCambiar={cambiar}
                    onQuitar={quitar}
                  />
                  {/* Afuera de «Presas», que no cambia: el mismo aviso que en los demás renglones. */}
                  {presa && enPreparados(presa.r.insumoId).length > 0 && (
                    <AvisoDosVeces insumo={presa.nombre} preparados={enPreparados(presa.r.insumoId)} />
                  )}
                </Seccion>
              )}

              <Seccion
                titulo="Sólo para llevar"
                cuenta={parte(empaques)}
                ayuda="Bandejas, bolsas, cubiertos o sachets. Se descuentan sólo cuando el plato sale para llevar (delivery, recoger, Yango, PedidosYa o marcado «Llevar» en la caja o en la mesa). Lo que usás también en la mesa va en «Lo que lleva siempre»; si para llevar se suma otro, agregalo además acá."
              >
                {empaques.length > 0 && (
                  <ul className="space-y-2">
                    {empaques.map((v) => (
                      <Fila
                        key={claveDe(v.r)}
                        vista={v}
                        veCostos={veCostos}
                        enPreparados={enPreparados(v.r.insumoId)}
                        onCambiar={cambiar}
                        onQuitar={quitar}
                      />
                    ))}
                  </ul>
                )}
                <Agregar
                  abierto={agregandoEn === "LLEVAR"}
                  etiqueta="Agregar un empaque"
                  opciones={libresEn("LLEVAR")}
                  cargando={insumos.cargando && !listaInsumos}
                  onAbrir={() => setAgregandoEn("LLEVAR")}
                  onCerrar={() => setAgregandoEn(null)}
                  onElegir={(i) => agregar(i, "LLEVAR")}
                  onCargarNuevo={cargarNuevo}
                />
              </Seccion>

              <Seccion titulo="Copiar la receta de otro plato">
                <p className="text-xs text-texto-3">¿Tiene otros tamaños? Copiá la receta de uno y cambiá sólo las cantidades.</p>
                {platos || verPlatos ? (
                  delCatalogo.cargando && !platos ? (
                    <p className="text-[13px] text-texto-3">Buscando los platos con receta…</p>
                  ) : paraCopiar.length === 0 ? (
                    <p className="text-[13px] text-texto-3">Todavía no hay otro plato con receta.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {paraCopiar.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => void copiarDe(p)}
                          disabled={copiandoDe != null}
                          className="min-h-11 rounded-full border border-borde bg-white px-4 text-[13px] font-semibold text-texto-2 hover:bg-muted disabled:opacity-60"
                        >
                          {copiandoDe === p.id ? "Copiando…" : p.nombre}
                        </button>
                      ))}
                    </div>
                  )
                ) : (
                  <Boton variante="soft" icono="copiar" className="min-h-11" onClick={() => setVerPlatos(true)}>
                    Ver los platos con receta
                  </Boton>
                )}
                <AvisoOk>{copiada}</AvisoOk>
              </Seccion>

              {vistas.length > 0 && (
                <ResumenDelPlato
                  vistas={ordenados(vistas)}
                  veCostos={veCostos}
                  costo={costo}
                  precio={guardada.precio}
                  ganancia={deja.ganancia}
                  costoLlevar={costoLlevar}
                  gananciaLlevar={dejaLlevar}
                />
              )}

              {/* Sin un pollo cargado no hay presas que elegir: sólo cómo llegar a tenerlas. */}
              {listaInsumos && !conPresas && (
                <p className="text-xs text-texto-4">
                  ¿Vendés pollo por presas? Cargá el pollo en Insumos como «pollo entero» y acá vas a poder decir cuántas
                  presas lleva cada plato.
                </p>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Confirmar
        abierto={volviendo}
        titulo="Volver a Elaborado"
        texto="El plato deja de calcular su costo con la receta y la venta ya no descuenta sus insumos. La receta queda guardada por si la volvés a usar, y el costo queda como está."
        etiquetaOk="Volver a Elaborado"
        procesando={guardando}
        onCancel={() => setVolviendo(false)}
        onOk={() => void guardar(false)}
      />
      <Confirmar
        abierto={saliendoA != null || cerrandoConCambios}
        titulo="Salir sin guardar"
        texto="Tenés cambios en la receta que todavía no guardaste. Si salís ahora, se pierden."
        etiquetaOk="Salir sin guardar"
        onCancel={() => {
          setSaliendoA(null);
          setCerrandoConCambios(false);
        }}
        onOk={() => {
          if (saliendoA != null) navigate(saliendoA);
          else {
            setCerrandoConCambios(false);
            onClose();
          }
        }}
      />
    </>
  );
}

/**
 * «Cómo se arma una receta»: tres pasos cortos. Se abre y se pliega al tocar.
 * Con `conPlanilla`, el paso 3 dice además dónde se cargan varios tamaños juntos
 * (es texto, no un enlace: la planilla vive en «Costos de platos»).
 */
function Guia({ abiertaAlEntrar, conPlanilla }: { abiertaAlEntrar: boolean; conPlanilla: boolean }) {
  const [abierta, setAbierta] = useState(abiertaAlEntrar);
  const id = useId();
  const paso = (n: number, texto: ReactNode) => (
    <li className="flex gap-2.5">
      <span
        aria-hidden="true"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-[11px] font-bold text-primary-700"
      >
        {n}
      </span>
      <span className="min-w-0">{texto}</span>
    </li>
  );
  return (
    <div className="rounded-xl border border-borde bg-white">
      <button
        type="button"
        aria-expanded={abierta}
        aria-controls={id}
        onClick={() => setAbierta((a) => !a)}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3.5 text-left text-[13px] font-bold text-texto-2 hover:bg-muted"
      >
        Cómo se arma una receta
        <Icon name="chevronDown" size={17} className={`shrink-0 transition-transform ${abierta ? "rotate-180" : ""}`} />
      </button>
      {abierta && (
        <ol id={id} className="space-y-2 px-3.5 pb-3 text-[13px] text-texto-2">
          {paso(
            1,
            <>
              Decí qué lleva <strong className="font-semibold text-texto">este plato</strong> y cuántas porciones de cada
              cosa.
            </>,
          )}
          {paso(
            2,
            "La porción es la medida de tu cocina. La definís una sola vez en cada insumo: «con 1 kilo sirvo 12 porciones».",
          )}
          {paso(
            3,
            <>
              Cada tamaño es un plato con su receta. Si el grande lleva 3 porciones de arroz y el chico 1, lo decís en
              cada uno. Para no empezar de cero, copiá la receta de otro plato y cambiá las cantidades.
              {conPlanilla && " O cargá todos los tamaños juntos en «Planilla de recetas», dentro de Costos de platos."}
            </>,
          )}
          {paso(
            4,
            <>
              <strong className="font-semibold text-texto">¿Porciones o gramos?</strong> Si en tu cocina se sirve «a
              ojo», dejalo en porciones: vos dijiste para cuánto alcanza cada insumo y el sistema hace la cuenta. Si
              pesás, o es algo que no va por plato (sal, aceite), cambiá la unidad del renglón a gramos o mililitros.
            </>,
          )}
        </ol>
      )}
    </div>
  );
}

function Seccion({
  titulo,
  nota,
  cuenta,
  ayuda,
  children,
}: {
  titulo: string;
  /** A la derecha del título: cómo sale esta parte en la venta. */
  nota?: string;
  /** A la derecha del título: cuántos insumos lleva y lo que suma («3 insumos · Bs 2,34»). */
  cuenta?: string;
  /** Debajo del título: qué va en esta parte, con ejemplos de varias cocinas. */
  ayuda?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2.5">
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-borde-soft pb-1.5">
          <h3 className="text-[12px] font-bold uppercase tracking-wide text-texto-3">{titulo}</h3>
          {(nota || cuenta) && (
            <p className="text-xs text-texto-3 sm:ml-auto sm:text-right">
              {nota && <span className="block">{nota}</span>}
              {cuenta && <span className="block font-semibold text-texto-2">{cuenta}</span>}
            </p>
          )}
        </div>
        {ayuda && <p className="text-xs text-texto-3">{ayuda}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * Debajo del nombre del insumo: qué es una porción («1 kilo rinde 12
 * porciones») y cuánto es en este plato («3 porciones = 250 g»). Cada línea,
 * sólo si hay con qué decirla (un backend de antes no manda el rinde).
 */
function QueEsYCuanto({ vista: v, porciones, palabra }: { vista: Vista; porciones: number | null; palabra?: string }) {
  const queEs = queEsLaPorcion(v);
  const cuanto = cuantoEsEnElPlato(porciones, palabra ? { ...v, porcionNombre: palabra } : v);
  return (
    <>
      {queEs && <p className="text-xs text-texto-3">{queEs}</p>}
      {cuanto && <p className="text-xs font-semibold text-texto-2">{cuanto}</p>}
    </>
  );
}

/**
 * El renglón de un insumo: arriba el nombre y lo que es, a lo ancho, con el
 * tacho a la derecha; abajo cuánto lleva en este plato (número, unidad y
 * menos / más) y, para quien ve costos, lo que suma. Si en el teléfono no
 * entran juntos, lo que suma baja a su propia línea, a la derecha.
 */
function Fila({
  vista: v,
  veCostos,
  enPreparados = [],
  onCambiar,
  onQuitar,
  children,
}: {
  vista: Vista;
  veCostos: boolean;
  /** Los preparados del plato que ya llevan este insumo en su receta (se descontaría dos veces). */
  enPreparados?: string[];
  onCambiar: (clave: string, cambio: Partial<Renglon>) => void;
  onQuitar: (clave: string) => void;
  /** Lo que va debajo, a lo ancho (el «puro» de lo que se puede quitar). */
  children?: ReactNode;
}) {
  const porPorciones = v.r.unidad === "PORCION";
  const n = leido(v.r);
  // Lo escrito en gramos, kg…, para decir cuántas porciones son.
  const escrito = !porPorciones && n != null ? deBase(n, v.r.unidad, v) : null;
  const equivalencia = escrito != null ? cuantoEnPorciones(escrito, v.r.unidad, v) : null;
  return (
    <li className="rounded-xl border border-borde p-2.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="break-words text-[15px] font-semibold text-texto">{v.nombre}</p>
          {!v.vigente ? (
            <p className="text-xs text-danger-text">{SACALO}</p>
          ) : porPorciones ? (
            <>
              <QueEsYCuanto vista={v} porciones={n} />
              {n == null && <p className="text-xs text-texto-3">{textoPoneCuanto("PORCION", v)}</p>}
            </>
          ) : (
            <>
              <QueEsYCuanto vista={v} porciones={null} />
              {n == null ? (
                <p className="text-xs text-texto-3">{textoPoneCuanto(v.r.unidad, v)}</p>
              ) : (
                equivalencia && <p className="text-xs font-semibold text-texto-2">{equivalencia}</p>
              )}
            </>
          )}
        </div>
        <button
          type="button"
          aria-label={`Sacar ${v.nombre} de la receta`}
          onClick={() => onQuitar(claveDe(v.r))}
          className="-mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-danger-text hover:bg-danger-bg"
        >
          <Icon name="trash" size={17} />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-2">
        <div className="shrink-0">
          <p className="mb-1 text-[11px] font-semibold text-texto-3">En este plato</p>
          <Medida
            insumo={v}
            valor={v.r.valor}
            unidad={v.r.unidad}
            // Las porciones se siguen llamando como siempre; en una unidad exacta, «Cuánto {insumo}».
            etiqueta={porPorciones ? `Porciones de ${v.nombre}` : undefined}
            onChange={(valor, unidad) => onCambiar(claveDe(v.r), { valor, unidad })}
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
      {enPreparados.length > 0 && <AvisoDosVeces insumo={v.nombre} preparados={enPreparados} />}
      {children && <div className="mt-2">{children}</div>}
    </li>
  );
}

/** En ámbar, debajo del renglón: el insumo ya va dentro de un preparado del plato. No frena el guardado. */
function AvisoDosVeces({ insumo, preparados }: { insumo: string; preparados: string[] }) {
  return (
    <p role="note" className="mt-2 rounded-lg bg-warning-bg px-2.5 py-1.5 text-xs text-warning-text">
      {textoDosVeces(insumo, preparados)}
    </p>
  );
}

/** Las presas del pollo: de qué insumo y cuántas (1, 2, 4, 8 u otra cantidad). */
function Presas({
  presa,
  pollos,
  veCostos,
  elegirPresa,
  otra,
  onOtra,
  onPollo,
  onCambiar,
  onQuitar,
}: {
  presa: Vista | undefined;
  pollos: InsumoReceta[];
  veCostos: boolean;
  elegirPresa: boolean;
  otra: boolean;
  onOtra: (v: boolean) => void;
  onPollo: (i: InsumoReceta) => void;
  onCambiar: (clave: string, cambio: Partial<Renglon>) => void;
  onQuitar: (clave: string) => void;
}) {
  const otrosPollos = pollos.filter((p) => p.id !== presa?.r.insumoId);
  const chipsDePollos = (lista: InsumoReceta[]) => (
    <div className="flex flex-wrap gap-2">
      {lista.map((p) =>
        p.configurado ? (
          <button
            key={p.id}
            type="button"
            onClick={() => onPollo(p)}
            className="min-h-11 rounded-full bg-primary-50 px-4 text-[13px] font-semibold text-primary-700 hover:bg-primary-100"
          >
            {presa ? p.nombre : `+ ${p.nombre}`}
          </button>
        ) : (
          <button
            key={p.id}
            type="button"
            disabled
            className="flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-borde bg-white px-4 text-[13px] text-texto-3"
          >
            {p.nombre}
            <span className="text-[11px] font-semibold text-warning-text">Falta completar</span>
          </button>
        ),
      )}
    </div>
  );

  // La sección sólo se dibuja con un pollo para elegir o con presas ya en la receta.
  if (!presa) {
    return (
      <div className="space-y-2">
        <p className="text-[13px] text-texto-2">¿Lleva presas? Elegí de qué pollo:</p>
        {chipsDePollos(pollos)}
      </div>
    );
  }

  const n = porcionesValidas(presa.r.valor);
  const conOtra = otra || (n != null && !CANTIDADES_PRESA.includes(n));
  const chip = (activo: boolean) =>
    `min-h-11 min-w-11 rounded-full px-4 text-[13px] font-bold transition-colors ${
      activo ? "bg-primary-boton text-white" : "border border-borde bg-white text-texto-2 hover:bg-muted"
    }`;
  return (
    <div className="space-y-2.5 rounded-xl border border-borde p-2.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="break-words text-[15px] font-semibold text-texto">
            {n != null ? `${cantidadDe(n, "presa")} de ${presa.nombre}` : presa.nombre}
          </p>
          {!presa.vigente ? (
            <p className="text-xs text-danger-text">{SACALO}</p>
          ) : (
            <QueEsYCuanto vista={presa} porciones={n} palabra="presa" />
          )}
        </div>
        {veCostos && n != null && (
          <Plata
            costoPorcion={presa.costoPorcion}
            porciones={n}
            porcionNombre="presa"
            preparado={presa.sePrepara}
            className="w-28 shrink-0"
          />
        )}
        <button
          type="button"
          aria-label="Sacar las presas de la receta"
          onClick={() => {
            onOtra(false);
            onQuitar(claveDe(presa.r));
          }}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-danger-text hover:bg-danger-bg"
        >
          <Icon name="trash" size={17} />
        </button>
      </div>
      {/* A todo el ancho, debajo: al lado de la cifra, en el teléfono quedaba en una columna de tres palabras. */}
      {presa.vigente && (
        <p className="text-xs text-texto-3">
          {n == null ? "Elegí cuántas presas lleva." : textoPresas(n, presa.partes, elegirPresa)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Cuántas presas">
        {CANTIDADES_PRESA.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={!conOtra && n === c}
            onClick={() => {
              onOtra(false);
              onCambiar(claveDe(presa.r), { valor: String(c) });
            }}
            className={chip(!conOtra && n === c)}
          >
            {c}
          </button>
        ))}
        <button type="button" aria-pressed={conOtra} onClick={() => onOtra(true)} className={chip(conOtra)}>
          Otra
        </button>
        {conOtra && (
          <div className="w-24">
            <Input
              type="number"
              inputMode="numeric"
              aria-label="Cuántas presas"
              value={presa.r.valor}
              onChange={(e) => onCambiar(claveDe(presa.r), { valor: e.target.value })}
              className="min-h-11 text-center font-bold"
            />
          </div>
        )}
      </div>
      {otrosPollos.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-texto-3">¿Es de otro pollo? Cambialo:</p>
          {chipsDePollos(otrosPollos)}
        </div>
      )}
    </div>
  );
}

/**
 * «Resumen del plato»: la planilla de costos que arma un dueño en papel. Los
 * renglones en el orden de la pantalla; el pie con las MISMAS cifras de
 * «Cuánto te deja». Sin `costos.ver`, sin la columna de costo ni el pie: queda
 * como ficha de la receta.
 */
function ResumenDelPlato({
  vistas,
  veCostos,
  costo,
  precio,
  ganancia,
  costoLlevar,
  gananciaLlevar,
}: {
  vistas: Vista[];
  veCostos: boolean;
  costo: number;
  precio: number | null;
  ganancia: number | null;
  /** Lo que suman los empaques de «Sólo para llevar»; null si el plato no tiene. */
  costoLlevar: number | null;
  gananciaLlevar: number | null;
}) {
  const celda = "py-1.5 align-top";
  return (
    <Seccion titulo="Resumen del plato">
      <table className="w-full text-[13px]">
        <caption className="sr-only">Resumen del plato</caption>
        <thead>
          <tr className="border-b border-borde text-left text-xs text-texto-3">
            <th scope="col" className="py-1.5 pr-3 font-semibold">
              Insumo
            </th>
            <th scope="col" className="py-1.5 pr-3 font-semibold">
              En este plato
            </th>
            {veCostos && (
              <th scope="col" className="py-1.5 text-right font-semibold">
                Costo
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {vistas.map((v) => {
            const n = leido(v.r);
            const cuentas = enCuentas(v);
            const conCosto = !renglonSinCosto(cuentas);
            // Por cantidad: lo escrito y, entre paréntesis, cuántas porciones son («250 g (3 porciones)»).
            const escrito = v.r.unidad !== "PORCION" && n != null ? deBase(n, v.r.unidad, v) : null;
            return (
              <tr key={claveDe(v.r)} className="border-b border-borde-soft">
                <th scope="row" className={`${celda} pr-3 text-left font-medium text-texto [overflow-wrap:anywhere]`}>
                  {v.nombre}
                  {v.r.grupo === "LLEVAR" && (
                    <span className="block text-xs font-normal text-texto-3">Sólo para llevar</span>
                  )}
                </th>
                <td className={`${celda} pr-3 text-texto-2`}>
                  {n == null
                    ? "—"
                    : v.r.unidad === "PORCION"
                      ? cantidadDe(n, v.r.grupo === "PRESA" ? "presa" : v.porcionNombre)
                      : escrito != null
                        ? textoCantidadEnResumen(escrito, v.r.unidad, v)
                        : "—"}
                </td>
                {veCostos && (
                  <td
                    className={`${celda} whitespace-nowrap text-right ${conCosto ? "text-texto" : "font-semibold text-warning-text"}`}
                  >
                    {conCosto ? fmtMoney(costoDeRenglon(cuentas) ?? 0) : "Sin costo"}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
        {veCostos && (
          <tfoot>
            <tr>
              <th scope="row" colSpan={2} className="pt-2.5 pb-1 text-left font-bold text-texto">
                Costo del plato
              </th>
              <td className="whitespace-nowrap pt-2.5 pb-1 text-right font-bold text-texto">{fmtMoney(costo)}</td>
            </tr>
            <tr>
              <th scope="row" colSpan={2} className="py-1 text-left font-medium text-texto-2">
                Precio de venta
              </th>
              <td className="whitespace-nowrap py-1 text-right text-texto-2">{precio != null ? fmtMoney(precio) : "—"}</td>
            </tr>
            {ganancia != null && (
              <tr className={ganancia < 0 ? "text-danger-text" : "text-primary-700"}>
                <th scope="row" colSpan={2} className="py-1 text-left font-semibold">
                  {ganancia < 0 ? "Perdés" : "Te quedan"}
                </th>
                <td className="whitespace-nowrap py-1 text-right font-bold">{fmtMoney(Math.abs(ganancia))}</td>
              </tr>
            )}
            {costoLlevar != null && (
              <tr>
                <th scope="row" colSpan={2} className="py-1 text-left font-medium text-texto-2">
                  Para llevar
                </th>
                <td className="whitespace-nowrap py-1 text-right text-texto-2">+ {fmtMoney(costoLlevar)}</td>
              </tr>
            )}
            {costoLlevar != null && gananciaLlevar != null && (
              <tr className={gananciaLlevar < 0 ? "text-danger-text" : "text-primary-700"}>
                <th scope="row" colSpan={2} className="py-1 text-left font-semibold">
                  {gananciaLlevar < 0 ? "Perdés para llevar" : "Te quedan para llevar"}
                </th>
                <td className="whitespace-nowrap py-1 text-right font-bold">{fmtMoney(Math.abs(gananciaLlevar))}</td>
              </tr>
            )}
          </tfoot>
        )}
      </table>
    </Seccion>
  );
}

/** «Cuánto te deja»: precio (no se edita acá), costo, ganancia, la barra y el rango. Sólo con `costos.ver`. */
function CuantoTeDeja({
  precio,
  costo,
  deja,
  costoLlevar,
  dejaLlevar,
  aMano,
  rango,
  faltanCosto,
  onRegistrarCompra,
  onIrAProduccion,
}: {
  precio: number | null;
  costo: number;
  /** `loQueDeja(precio, costo)`: la misma cuenta que usa el pie del resumen. */
  deja: ReturnType<typeof loQueDeja>;
  /** Lo que suman los empaques de «Sólo para llevar» (null si el plato no tiene) y lo que deja con ellos. */
  costoLlevar: number | null;
  dejaLlevar: number | null;
  /** La receta sólo tiene empaques: el costo es el del artículo. */
  aMano: boolean;
  rango: { minimo: number; maximo: number };
  /** Lo que no tiene costo: los insumos se compran; los preparados, se arman en Producción. */
  faltanCosto: { insumos: string[]; preparados: string[] };
  onRegistrarCompra: () => void;
  onIrAProduccion: () => void;
}) {
  const ancho = anchoDelCosto(precio, costo);
  const frase =
    precio == null
      ? "Sin ver el precio del plato no se puede calcular cuánto te deja."
      : !(precio > 0)
        ? "Ponele precio al artículo para ver cuánto te deja."
        : (deja.ganancia ?? 0) < 0
          ? "Ojo: hacerlo te cuesta más de lo que lo cobrás."
          : `De cada ${fmtPlata(100)} que cobrás, ${fmtPlata(deja.costoDe100)} son costo y ${fmtPlata(deja.quedaDe100)} te quedan.`;
  return (
    <section aria-label="Cuánto te deja" className="card space-y-3 p-4">
      <h3 className="text-[12px] font-bold uppercase tracking-wide text-texto-3">Cuánto te deja</h3>
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-[13px] font-semibold text-texto-2">Precio de venta</span>
          <span className="text-base font-bold text-texto">{precio != null ? fmtMoney(precio) : "—"}</span>
        </div>
        <p className="mt-0.5 text-xs text-texto-3">El precio lo ponés vos en el artículo: el sistema nunca lo cambia.</p>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Cifra titulo="Costo del plato" valor={fmtMoney(costo)} pie={aMano ? "El del artículo" : undefined} />
        {deja.ganancia != null && (
          <Cifra
            titulo={deja.ganancia < 0 ? "Perdés por plato" : "Ganás por plato"}
            valor={fmtMoney(Math.abs(deja.ganancia))}
            tono={deja.ganancia < 0 ? "rojo" : "verde"}
          />
        )}
        {costoLlevar != null && (
          <div className="col-span-2">
            <Cifra
              titulo="Para llevar"
              valor={`+ ${fmtMoney(costoLlevar)}`}
              pie={
                dejaLlevar != null ? `${dejaLlevar < 0 ? "Perdés" : "Ganás"} ${fmtMoney(Math.abs(dejaLlevar))}` : undefined
              }
              tono={dejaLlevar != null && dejaLlevar < 0 ? "rojo" : undefined}
            />
          </div>
        )}
      </div>
      {ancho != null && (
        <div aria-hidden="true" className="flex h-3 overflow-hidden rounded-full bg-primary">
          <div className="bg-slate-400" style={{ width: `${ancho}%` }} />
        </div>
      )}
      <p className="text-sm text-texto">{frase}</p>
      {rango.maximo - rango.minimo >= 0.005 && (
        <p className="text-[13px] text-texto-2">
          Si el cliente quita algo o la pide «puro», te cuesta entre {fmtMoney(rango.minimo)} y{" "}
          {fmtMoney(rango.maximo)}. El costo de arriba es con la guarnición completa.
        </p>
      )}
      {faltanCosto.insumos.length > 0 && (
        <div className="space-y-2 rounded-xl border border-warning-borde bg-warning-suave px-3 py-2.5 text-[13px] text-warning-text">
          <p>
            Costo incompleto: {unir(faltanCosto.insumos)}{" "}
            {faltanCosto.insumos.length === 1 ? "todavía no tiene" : "todavía no tienen"} ninguna compra, así que no
            entra en la cuenta. Registrá su entrada en Movimientos y el costo se completa solo.
          </p>
          <Boton variante="ghost" className="min-h-11" onClick={onRegistrarCompra}>
            Registrar la compra
          </Boton>
        </div>
      )}
      {/* Un preparado no se compra (3-dic): su costo sale de su receta, que se arma en Producción. */}
      {faltanCosto.preparados.length > 0 && (
        <div className="space-y-2 rounded-xl border border-warning-borde bg-warning-suave px-3 py-2.5 text-[13px] text-warning-text">
          <p>{textoPreparadoSinCosto(faltanCosto.preparados)}</p>
          <Boton variante="ghost" className="min-h-11" onClick={onIrAProduccion}>
            Ir a Producción
          </Boton>
        </div>
      )}
    </section>
  );
}

function Cifra({ titulo, valor, pie, tono }: { titulo: string; valor: string; pie?: string; tono?: "verde" | "rojo" }) {
  return (
    <div className="min-w-0 rounded-xl bg-muted p-3">
      <p className="text-xs font-semibold text-texto-3">{titulo}</p>
      <p
        className={`mt-0.5 break-words text-lg font-bold ${
          tono === "rojo" ? "text-danger-text" : tono === "verde" ? "text-primary-700" : "text-texto"
        }`}
      >
        {valor}
      </p>
      {pie && <p className={`text-xs font-semibold ${tono === "rojo" ? "text-danger-text" : "text-primary-700"}`}>{pie}</p>}
    </div>
  );
}

/** Para cuántos platos alcanza lo que se cuenta. Sale del stock: lo calcula el backend al guardar. */
function Alcanza({ receta, cambiado }: { receta: RecetaPlato; cambiado: boolean }) {
  if (cambiado) {
    return <p className="rounded-xl bg-muted px-3.5 py-2.5 text-[13px] text-texto-3">Para cuántos platos alcanza se ve al guardar.</p>;
  }
  const texto = textoAlcanza(receta.alcanza);
  return (
    <div className="rounded-xl bg-muted px-3.5 py-2.5">
      {texto ? (
        <>
          <p className="text-base font-bold text-texto">{texto}</p>
          {receta.limite && (
            <p className="text-[13px] text-texto-2">
              {(receta.alcanza ?? 0) <= 0 ? `Se acabó: ${receta.limite}.` : `Lo primero que se acaba: ${receta.limite}.`}
            </p>
          )}
        </>
      ) : (
        <p className="text-[13px] text-texto-3">
          Este plato sólo lleva insumos que se estiman: no hay un conteo que diga para cuántos platos alcanza.
        </p>
      )}
    </div>
  );
}
