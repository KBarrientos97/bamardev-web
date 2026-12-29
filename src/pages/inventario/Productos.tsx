import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAtrasConCambios } from "../../lib/useAtrasConCambios";
import { useAvisoAlCerrar } from "../../lib/useAvisoAlCerrar";
import { contiene, normalizar } from "../../lib/texto";
import { Icon } from "../../components/Icon";
import HistorialCostos from "../../components/HistorialCostos";
import IconoProducto from "../../components/IconoProducto";
import { AvisoVendeSinStock } from "../../components/AvisoVendeSinStock";
import { Buscador, Chips, EncabezadoPagina, FilaFiltros } from "../../components/filtros";
import {
  AvisoOk,
  Badge,
  Boton,
  Campo,
  Cargando,
  Confirmar,
  ErrorMsg,
  Input,
  Modal,
  Select,
  Vacio,
  useAviso,
} from "../../components/ui";
import { api } from "../../lib/api";
import { Nota } from "../reportes/ui";
import { costoParaCampo, esPositivo, parsearMonto } from "../../lib/dinero";
import { fmtCantidad, fmtCosto, fmtMoney, fmtPct } from "../../lib/format";
import { iconoPorLlave } from "../../lib/iconosArticulo";
import { enfocaSolo } from "../../lib/nutricion/foco";
import SelectorIcono from "../../components/SelectorIcono";
import {
  aplicarTipo,
  candidatosDeCombo,
  cantidadEnteraValida,
  esComboQueDescuenta,
  TIPO_COMBO_DESCUENTA,
  valorDelTipo,
} from "./comboDescuenta";
import {
  admiteComboQueDescuenta,
  admiteVentaSuelta,
  esBelleza,
  esBillar,
  esFarmacia,
  esPasteleria,
  termino,
} from "../../lib/rubro";
import { refrescarCopiaDelCatalogo } from "../../lib/offline/motor";
import { tienePermiso } from "../../lib/permisos";
import { tablaDe, textoPorTamano } from "../../lib/pasteleria/catalogo";
import PrecioPorTamano from "../pasteleria/PrecioPorTamano";
import { FichaMedicamento, TarjetaMedicamento } from "../farmacia/FichaMedicamento";
import { AvisoCorregido } from "../farmacia/AvisoCorregido";
import CampoPrincipios from "../farmacia/CampoPrincipios";
import CampoSugerido from "../farmacia/CampoSugerido";
import {
  DROGAS_BASE,
  FORMAS_BASE,
  LARGO_MAX_PRINCIPIOS,
  juntarSugerencias,
  limpiarRegistro,
  partirPrincipios,
  registroConForma,
  unirPrincipios,
} from "../farmacia/fichaFarmaceutica";
import { useBusquedaProductos } from "../farmacia/useBusquedaProductos";
import { usePalabras } from "../../lib/academia/usePalabras";
import { useApi } from "../../lib/useApi";
import { useSucursales } from "../../lib/useSucursales";
import { useAuth } from "../../store/AuthContext";
import { actualizarConCombo } from "./edicionCombo";
import { Interruptor } from "./Interruptor";
import FormCombo, { type ComboInicial } from "./FormCombo";
import BloqueVentaSuelta from "./BloqueVentaSuelta";
import { armarVentaSuelta, estadoInicial as estadoDeVentaSuelta, textoDeStockSuelto } from "./ventaSuelta";
import { cuentaDeUnCombo } from "./cuentasCombo";
import { StockPorLocal } from "./StockPorLocal";
import { recetasActivas } from "../../lib/recetas/donde";
import EditorReceta from "./recetas/EditorReceta";
import { BloqueReceta, CostoDeLaReceta } from "./recetas/BloqueReceta";
import { apagarReceta } from "./recetas/apagarReceta";
import type {
  Categoria,
  CondicionVenta,
  Producto,
  ProductoInput,
  TipoProducto,
  UnidadMedida,
  VentaSueltaInput,
} from "../../types";

/**
 * Los tres tipos del backend, con la etiqueta que usa la app Android.
 * El elaborado no lleva stock: se prepara al vender. El producto y el combo
 * sí, y el del combo es el suyo propio (los que armó el local): su receta dice
 * lo que lleva y venderlo NO descuenta los ingredientes. Esto decía que el
 * combo descontaba su receta (la regla de antes del 25-ago), y la ficha se lo
 * repetía al dueño (BUG-catalogo-1).
 */
const TIPOS: Record<TipoProducto, { label: string; tono: "gris" | "verde" | "morado"; conStock: boolean }> = {
  ALMACENABLE: { label: "Producto", tono: "gris", conStock: true },
  SERVICIO: { label: "Elaborado", tono: "verde", conStock: false },
  // El combo SÍ lleva stock: es el que el local decide ofrecer hoy, y no se
  // mueve por Movimientos como el resto. Editar el artículo es su única vía de
  // carga, así que el campo también aparece al editar (a diferencia de un
  // producto, donde el stock inicial sólo tiene sentido al crear).
  COMPUESTO: { label: "Combo", tono: "morado", conStock: true },
};

/**
 * «Con receta» (CONTRATO-recetas-plato §3.4): el cuarto tipo, que se ve sólo
 * con las recetas prendidas (`recetasActivas`). No es un valor de
 * `TipoProducto` —hay apps viejas que lo leen—: por debajo es un SERVICIO con
 * `conReceta`, y lo calcula su receta de insumos.
 */
const TIPO_RECETA = { label: "Con receta", tono: "marca" } as const;

/**
 * «Producción» (pastelería, 10-dic): un ALMACENABLE con `produccionPropia`. En
 * otro rubro la marca se ignora: el tipo es el de siempre.
 */
const TIPO_PRODUCCION = { label: "Producción", tono: "marca" } as const;

/**
 * «Combo» de la pastelería (11-dic): un Elaborado que al venderse descuenta del
 * stock de lo que lleva (ver `comboDescuenta.ts`). Mismo tono que el COMPUESTO
 * porque para quien lo arma es lo mismo: un combo.
 */
const TIPO_COMBO_DESC = { label: "Combo", tono: "morado" } as const;

export function esProduccion(
  p: Pick<Producto, "tipoProducto" | "produccionPropia">,
  rubro: string | null | undefined,
): boolean {
  return esPasteleria(rubro) && p.tipoProducto === "ALMACENABLE" && p.produccionPropia === true;
}

/** ¿Se muestra como «Con receta»? Apagadas las recetas, nunca: es un elaborado más. */
function esPlatoConReceta(p: Pick<Producto, "tipoProducto" | "conReceta">, recetasOn: boolean): boolean {
  return recetasOn && p.tipoProducto === "SERVICIO" && p.conReceta === true;
}

/**
 * Condición de venta, con la palabra que usa el mostrador y su color.
 *
 * El verde (`primary`) no se usa acá a propósito: es el color de la marca y en
 * farmacia además significa "stock sano". Venta libre no necesita señal — lo
 * que tiene que saltar a la vista es lo que exige receta.
 */
const CONDICIONES: Record<
  CondicionVenta,
  { label: string; corto: string; tono: "gris" | "azul" | "amarillo" | "rojo" }
> = {
  LIBRE: { label: "Venta libre", corto: "Libre", tono: "gris" },
  RECETA_MEDICA: { label: "Receta médica", corto: "Receta", tono: "azul" },
  RECETA_ARCHIVADA: {
    label: "Receta archivada (psicotrópico)",
    corto: "Receta archivada",
    tono: "amarillo",
  },
  RECETA_VALORADA: {
    label: "Receta valorada (estupefaciente)",
    corto: "Receta valorada",
    tono: "rojo",
  },
};

/**
 * El nombre del tipo en este rubro. En un salón el SERVICIO es un servicio
 * (un corte, una manicura), no un "Elaborado" de cocina (QA DIA-17d). En una
 * farmacia también: un inyectable aplicado o una toma de presión, que se
 * cobran sin stock (12-nov, Kevin: "Elaborado" no le dice nada a un
 * farmacéutico). Los demás rubros, Omar incluido, siguen con la etiqueta de
 * siempre.
 */
function etiquetaTipo(t: TipoProducto, rubro: string | null | undefined): string {
  return t === "SERVICIO" && (esBelleza(rubro) || esFarmacia(rubro)) ? "Servicio" : TIPOS[t].label;
}

/**
 * Si el artículo muestra su stock acá. El elaborado nunca; el producto y el
 * combo, salvo que el negocio venda sin stock (Configuración › Inventario y
 * stock, 09-nov): ahí el número está en negativo de tanto vender sin cargar,
 * y "Sin stock" en rojo sobre cada bebida decía lo contrario de lo que pasa
 * —se vende igual—.
 */
function muestraStock(p: Pick<Producto, "tipoProducto" | "vendeSinStock">): boolean {
  return TIPOS[p.tipoProducto].conStock && !p.vendeSinStock;
}

type FiltroStock = "todos" | "activos" | "bajo" | "sin" | "papelera";
type FiltroTipo = "todos" | TipoProducto | "RECETA" | "PRODUCCION" | "COMBO_DESCUENTA";

const OPC_STOCK = [
  ["todos", "Todos"],
  ["activos", "Activos"],
  ["bajo", "Bajo stock"],
  ["sin", "Sin stock"],
  ["papelera", "Dados de baja"],
] as const satisfies readonly (readonly [FiltroStock, string])[];

const OPC_TIPO = [
  ["todos", "Todos los tipos"],
  ["ALMACENABLE", "Producto"],
  ["SERVICIO", "Elaborado"],
  ["COMPUESTO", "Combo"],
] as const satisfies readonly (readonly [FiltroTipo, string])[];

export default function Productos() {
  const { incluye, puede, rubro, vocabulario, negocio } = useAuth();
  // Las recetas del plato (27-nov): apagadas, la pantalla es la de siempre.
  const recetasOn = recetasActivas(negocio);
  // «Sede» en el instituto, «sucursal» en los demás rubros (Lista 2 #9).
  const pal = usePalabras();
  const [filtroStock, setFiltroStock] = useState<FiltroStock>("todos");
  // La papelera es otra lista del backend, no un filtro sobre la que ya está:
  // los dados de baja no vienen en el catálogo normal.
  const enPapelera = filtroStock === "papelera";
  // El precio y el stock son los del local elegido: es lo que el POS cobra.
  const suc = useSucursales({ incluirDepositos: true });
  /**
   * Cómo consigue la pantalla lo que muestra. Sólo en farmacia hay dos formas,
   * y la elige el chip de stock:
   *
   *  · **buscando en el servidor** ("Todos" y "Activos"): se pide de a 30 con
   *    lo que coincide y nada más. Es lo que se hace todo el día —encontrar un
   *    medicamento— y es la única forma que aguanta 1.842 artículos;
   *  · **trayendo el catálogo entero** ("Bajo stock", "Sin stock", "Dados de
   *    baja"): son preguntas sobre TODO el inventario, así que no hay página
   *    que alcance. Se usan de vez en cuando y ahí la espera se banca.
   *
   * El resto de los rubros usa siempre la segunda, que es la de siempre.
   */
  const buscaEnServidor =
    esFarmacia(rubro) && (filtroStock === "todos" || filtroStock === "activos");

  const productos = useApi(
    () =>
      buscaEnServidor
        ? Promise.resolve([])
        : api.getProductos(enPapelera, suc.sucursalId),
    [enPapelera, buscaEnServidor, suc.sucursalId],
  );
  const categorias = useApi(() => api.getCategorias(false), []);
  const unidades = useApi(() => api.getUnidades(), []);
  /**
   * Sólo farmacia: el stock del almacén elegido cuando la lista viene de la
   * búsqueda del servidor, que no sabe de sucursales y trae el total.
   *
   * `GET /almacenes` ya trae los artículos de cada uno con su cantidad, así que
   * no cuesta una consulta por producto. En los demás rubros no se pide nada:
   * el catálogo entero ya llega con el stock del local (`suc.sucursalId`).
   */
  const almacenes = useApi(
    () => (esFarmacia(rubro) ? api.getAlmacenes() : Promise.resolve([])),
    [rubro],
  );

  const [q, setQ] = useState("");
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipo>("todos");
  const [detalle, setDetalle] = useState<Producto | null>(null);
  const [editando, setEditando] = useState<Producto | null>(null);
  /**
   * Abre la edición de un artículo. Con un local elegido en el filtro, la lista
   * trae el precio de ESE local (`precio` resuelto por sucursal), y el formulario
   * lo precargaba como si fuera el del catálogo: al guardar se escribía sobre el
   * precio base de todos los locales (PLAN-SUCURSAL-TOTAL §3, etapa 3). Se pide
   * el artículo sin sucursal (consolidado) y de él sale sólo el precio; el resto
   * de la ficha —el stock del combo, por ejemplo— queda como estaba.
   */
  async function abrirEdicion(p: Producto) {
    if (suc.sucursalId == null || p.precio == null) return setEditando(p);
    try {
      const base = await api.getProducto(p.id);
      setEditando({ ...p, precio: base.precio ?? p.precio });
    } catch {
      // Sin el consolidado igual se puede editar: `guardar` no manda el precio
      // si no se tocó, así que no pisa nada.
      setEditando(p);
    }
  }
  const [creando, setCreando] = useState(false);
  // «Nuevo combo» (15-dic): el combo que descuenta lo que lleva tiene su propio formulario.
  const [creandoCombo, setCreandoCombo] = useState(false);
  const [comboInicial, setComboInicial] = useState<ComboInicial | undefined>(undefined);
  const [aBorrar, setABorrar] = useState<Producto | null>(null);
  const [borrando, setBorrando] = useState(false);
  const [errorAccion, setErrorAccion] = useState("");
  // «Nuevo combo» donde el combo descuenta lo que lleva (no la pastelería, que ya lo tiene en el
  // «Tipo»): el billar siempre; la licorería y el minimarket con la función `combos` del plan.
  const puedeComboNuevo =
    admiteComboQueDescuenta(rubro) && !esPasteleria(rubro) && (esBillar(rubro) || incluye("combos"));
  // Editar un combo que descuenta abre el formulario del combo, no el general.
  const editaComboAparte = !!editando && !esPasteleria(rubro) && esComboQueDescuenta(editando, rubro);
  // Se limpia solo a los 6s: es un aviso, no algo que haya que descartar.
  const [aviso, setAviso] = useAviso();

  /**
   * La búsqueda contra el servidor. El hook espera a que dejes de teclear,
   * descarta las respuestas que se cruzan y pagina — la misma mecánica de
   * "Buscar medicamento", que es donde se probó primero.
   */
  const busqueda = useBusquedaProductos({
    q,
    limite: 30,
    soloHabilitados: filtroStock === "activos",
    activo: buscaEnServidor,
  });

  /**
   * La red de seguridad de las tildes.
   *
   * Desde el 28-sep-2026 el servidor ya no distingue tildes (`translate` en
   * `ProductoService.idsPorTexto`): "losartan" encuentra "Losartán". Esto
   * quedó como red para un backend que todavía no tenga ese arreglo, y se
   * puede sacar cuando todos lo tengan.
   *
   * Cuando el servidor vuelve con cero, y sólo entonces, se trae el catálogo y
   * se busca en memoria con `contiene`, que ignora las tildes. Se cachea
   * mientras la búsqueda siga sin dar resultados (tecleando más letras no se
   * vuelve a pedir).
   */
  const servidorSinNada =
    buscaEnServidor && !!q.trim() && !busqueda.cargando && busqueda.total === 0;

  // Se trae UNA vez y queda. Sin esto, escribir "l-o-s-a-r-t-a-n" pedía el
  // catálogo entero en cada letra que no encontraba nada.
  const [catalogoTildes, setCatalogoTildes] = useState<Producto[] | null>(null);
  useEffect(() => {
    if (!servidorSinNada || catalogoTildes) return;
    let vivo = true;
    api
      .getProductos(false)
      .then((datos) => {
        if (vivo) setCatalogoTildes(datos);
      })
      // Si falla, la pantalla dice "no hay nada": es lo que ya decía el
      // servidor. No hay nada que avisar que la persona pueda arreglar.
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [servidorSinNada, catalogoTildes]);

  const porTildes = useMemo(() => {
    if (!servidorSinNada || !catalogoTildes) return [];
    return catalogoTildes.filter(
      (p) =>
        contiene(p.nombre, q) ||
        contiene(p.principioActivo, q) ||
        contiene(p.laboratorio, q) ||
        contiene(p.descripcion, q) ||
        contiene(p.codBarra, q),
    );
  }, [servidorSinNada, catalogoTildes, q]);

  const lista = productos.datos ?? [];
  // El negocio vende sin stock (09-nov): lo dice cada artículo con stock, así
  // que basta uno. Sin artículos así no hay stock que esconder ni aviso que dar.
  const vendeSinStock = lista.some((p) => p.vendeSinStock);
  // "Bajo stock" y "Sin stock" filtrarían por un número que ya no se mira:
  // vendiendo sin stock darían siempre la lista vacía.
  const opcionesEstado = vendeSinStock
    ? OPC_STOCK.filter(([k]) => k !== "bajo" && k !== "sin")
    : OPC_STOCK;

  // El chip de Combo se ofrece si el plan los incluye o si ya hay alguno
  // cargado de antes: filtrar por un tipo que no existe no le sirve a nadie.
  const opcionesTipo = useMemo(
    () =>
      ((incluye("combos") && !admiteComboQueDescuenta(rubro)) || lista.some((p) => p.tipoProducto === "COMPUESTO")
        ? OPC_TIPO
        : OPC_TIPO.filter(([k]) => k !== "COMPUESTO")
      ).flatMap(([k, texto]): (readonly [FiltroTipo, string])[] => {
        // Con el combo que descuenta al lado, el de stock propio se aclara: dos «Combo» no se entienden.
        const opcion = [
          k,
          k === "todos" ? texto : k === "COMPUESTO" && admiteComboQueDescuenta(rubro) && !esPasteleria(rubro) ? "Combo (stock propio)" : etiquetaTipo(k, rubro),
        ] as const;
        // «Con receta», al lado de «Elaborado», sólo con las recetas prendidas.
        if (recetasOn && k === "SERVICIO") return [opcion, ["RECETA", TIPO_RECETA.label] as const];
        // «Producción» y «Combo» van después de «Elaborado»; sólo en la pastelería.
        if (k === "SERVICIO" && esPasteleria(rubro))
          return [
            opcion,
            ["PRODUCCION", TIPO_PRODUCCION.label] as const,
            [TIPO_COMBO_DESCUENTA, TIPO_COMBO_DESC.label] as const,
          ];
        // «Combo» (15-dic): el que descuenta lo que lleva, también en billar, licorería y minimarket.
        // Sin la función en el plan, sólo si ya hay alguno cargado.
        if (k === "SERVICIO" && (puedeComboNuevo || lista.some((p) => esComboQueDescuenta(p, rubro))))
          return [opcion, [TIPO_COMBO_DESCUENTA, TIPO_COMBO_DESC.label] as const];
        return [opcion];
      }),
    [incluye, lista, rubro, recetasOn, puedeComboNuevo],
  );

  const almacenesActivos = (almacenes.datos ?? []).filter((a) => a.activo);
  // El almacén lo elige el mismo selector de sucursal que usan todos los
  // rubros: farmacia tenía uno propio y, con los dos, eran dos filas de chips
  // que decían lo mismo.
  const almacenElegido = almacenesActivos.find((a) => a.id === suc.sucursalId);

  /**
   * Cuánto hay del artículo, según el filtro puesto. Sin almacén elegido es el
   * total de siempre — que es lo único que ve un rubro que no sea farmacia,
   * porque ahí `almacenes` no se pide y `almacenElegido` queda vacío.
   */
  const stockDe = useMemo<(p: Producto) => number>(() => {
    if (!almacenElegido) return (p: Producto) => p.stockTotal;
    const porProducto = new Map<number, number>(
      (almacenElegido.articulos ?? []).map((a) => [a.id, a.stock]),
    );
    // Un almacén sólo lista lo que tiene saldo: lo que no está, está en cero.
    return (p: Producto) => porProducto.get(p.id) ?? 0;
  }, [almacenElegido]);

  const filtrados = useMemo(() => {
    const texto = q.trim().toLowerCase();
    return lista.filter((p) => {
      if (
        texto &&
        !contiene(p.nombre, texto) &&
        !contiene(p.descripcion, texto) &&
        !contiene(p.codBarra, texto)
      )
        return false;
      if (
        filtroTipo === "RECETA"
          ? !esPlatoConReceta(p, recetasOn)
          : filtroTipo === "PRODUCCION"
            ? !esProduccion(p, rubro)
            : filtroTipo === TIPO_COMBO_DESCUENTA
              ? !esComboQueDescuenta(p, rubro)
              : filtroTipo !== "todos" && p.tipoProducto !== filtroTipo
      )
        return false;
      // En la pastelería «Producto» es lo que se compra: la Producción tiene su propio filtro.
      if (filtroTipo === "ALMACENABLE" && esProduccion(p, rubro)) return false;
      // Con las recetas prendidas, «Elaborado» es el que no tiene receta.
      if (filtroTipo === "SERVICIO" && esPlatoConReceta(p, recetasOn)) return false;
      // En la pastelería «Elaborado» tampoco es el combo: tiene su propio filtro.
      if (filtroTipo === "SERVICIO" && esComboQueDescuenta(p, rubro)) return false;

      const conStock = muestraStock(p);
      if (filtroStock === "activos") return p.habilitado;
      // "Bajo stock" y "Sin stock" se leen contra el almacén elegido: con el
      // depósito puesto, "sin stock" es lo que hay que reponer AHÍ, aunque en
      // el mostrador sobre. Sin almacén elegido, `stockDe` es el total y el
      // filtro se comporta como siempre.
      const stock = stockDe(p);
      // El elaborado no lleva stock: queda fuera de esos filtros.
      if (filtroStock === "bajo")
        return conStock && stock > 0 && stock <= p.stockMinimo;
      if (filtroStock === "sin") return conStock && stock <= 0;
      // En papelera no hay sub-filtro: la lista ya viene filtrada del backend.
      return true;
    });
  }, [lista, q, filtroStock, filtroTipo, stockDe, recetasOn, rubro]);

  /**
   * Lo que se dibuja. En modo servidor ya viene filtrado y paginado de allá; en
   * modo catálogo es el filtrado en memoria de siempre.
   */
  const aMostrar = buscaEnServidor
    ? busqueda.items.length > 0
      ? busqueda.items
      : porTildes
    : filtrados;
  const cargando = buscaEnServidor
    ? busqueda.cargando || (servidorSinNada && !catalogoTildes)
    : productos.cargando;
  const errorCarga = buscaEnServidor ? busqueda.error : productos.error;
  /** Todavía no llegó nada que contar: "0 en el catálogo" sería mentira. */
  const contando = cargando && aMostrar.length === 0;
  /** Si hay algo cargado, para distinguir "no hay nada" de "no coincide". */
  const hayCatalogo = buscaEnServidor ? busqueda.total > 0 || !!q : lista.length > 0;

  function recargar() {
    if (buscaEnServidor) busqueda.recargar();
    else productos.recargar();
  }

  /** Devuelve al catálogo un artículo dado de baja. */
  async function restaurar(p: Producto) {
    setErrorAccion("");
    try {
      await api.restaurarProducto(p.id);
      setDetalle(null);
      recargar();
    } catch (err) {
      setErrorAccion(err instanceof Error ? err.message : "No se pudo restaurar");
    }
  }

  async function borrar() {
    if (!aBorrar || borrando) return;
    setErrorAccion("");
    setBorrando(true);
    try {
      const res = await api.eliminarProducto(aBorrar.id);
      setABorrar(null);
      setDetalle(null);
      recargar();
      if (res.archivado) {
        // Aviso, no error: la operación hizo lo correcto. En rojo parecía que
        // había fallado algo.
        setAviso(
          `El ${termino(rubro, "articulo", vocabulario)} ya tenía ventas o movimientos, así que se archivó en vez de borrarse.`,
        );
      }
    } catch (err) {
      setErrorAccion(err instanceof Error ? err.message : "No se pudo eliminar");
    } finally {
      setBorrando(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-5">
      <EncabezadoPagina
        titulo={termino(rubro, "articulos", vocabulario)}
        subtitulo={
          enPapelera
            ? contando
              ? "Cargando…"
              : `${lista.length} dados de baja`
            : // El catálogo muestra el stock SUMADO de todos los almacenes y el
              // formulario de movimientos el de UNO solo, así que el mismo
              // producto dice 60 acá y 0 allá. Los dos números son ciertos; sin
              // esta aclaración parece un error del sistema y alguien sale a
              // buscar una caja que sí está, pero en el otro almacén.
              `${
                contando
                  ? "Cargando…"
                  : buscaEnServidor && q
                    ? // Con el respaldo por tildes el total del servidor es 0 y
                      // el "de N" no diría nada: se muestra lo que se encontró.
                      busqueda.total > 0
                      ? `${aMostrar.length} de ${busqueda.total}`
                      : `${aMostrar.length} ${aMostrar.length === 1 ? "resultado" : "resultados"}`
                    : `${buscaEnServidor ? busqueda.total : lista.length} en el catálogo`
              }${
                !esFarmacia(rubro)
                  ? ""
                  : almacenElegido
                    ? ` · stock en ${almacenElegido.nombre}`
                    : " · stock total, sumando todas las sucursales"
              }`
        }
        // En la papelera no se ofrece "Nuevo": el alta cae en el catálogo y el
        // producto recién creado desaparecería de la lista que estás mirando.
        accion={
          !enPapelera && (
            <>
              {/* Sólo farmacia, y sólo quien puede cargar mercadería: la carga
                  mueve stock. Para el restaurante el encabezado queda igual. */}
              {esFarmacia(rubro) && puede("ingreso_mercaderia") && <BotonCargarExcel />}
              {puedeComboNuevo && (
                <Boton variante="soft" icono="plus" className="mr-2" onClick={() => setCreandoCombo(true)}>
                  Nuevo combo
                </Boton>
              )}
              <Boton icono="plus" onClick={() => setCreando(true)}>
                Nuevo
              </Boton>
            </>
          )
        }
      />

      {/* Un supervisor atado a una sede puede editar el catálogo (decisión del dueño, 13-nov), pero
          el catálogo no es de su sede: se lo decimos para que no crea que lo que cambia queda en su local. */}
      {suc.modo === "asignado" && !enPapelera && (
        <Nota>
          Los productos, las categorías y los precios de lista son de todo el negocio, no sólo de {suc.miSede ?? "tu sucursal"}: lo que cambies acá se ve en todas las sucursales.
        </Nota>
      )}

      <div className="space-y-3">
        <div className="flex gap-2">
          <Buscador
            valor={q}
            onChange={setQ}
            placeholder={
              esFarmacia(rubro)
                ? "Buscar por nombre, principio activo, laboratorio o código"
                : "Buscar por nombre, descripción o código"
            }
          />
        </div>
        <FilaFiltros>
          {suc.elegir && (
            <Chips titulo={pal.Sede} valor={suc.valorChip} opciones={suc.opciones} onChange={suc.alElegir} />
          )}
          <Chips titulo="Estado" valor={filtroStock} opciones={opcionesEstado} onChange={setFiltroStock} />
          {/* Producto / Elaborado / Combo no existe en una farmacia: no hay nada
              que se prepare al vender, así que el chip filtraba una sola opción
              contra sí misma. Y en modo servidor sólo podría filtrar la tanda que
              está en pantalla, que es peor que no estar. */}
          {!esFarmacia(rubro) && (
            <Chips titulo="Tipo" valor={filtroTipo} opciones={opcionesTipo} onChange={setFiltroTipo} />
          )}
        </FilaFiltros>
      </div>

      {vendeSinStock && !enPapelera && <AvisoVendeSinStock />}
      <ErrorMsg>{errorAccion || errorCarga}</ErrorMsg>
      <AvisoOk>{aviso}</AvisoOk>

      {/* Sólo la búsqueda del servidor deja la tanda anterior a la vista
          mientras llega la nueva, para que la lista no parpadee con cada letra.
          Traer el catálogo es otra lista entera: pasar de "Todos" a "Dados de
          baja" dejaba los activos bajo ese chip, con el botón de Restaurar. */}
      {cargando && (!buscaEnServidor || aMostrar.length === 0) ? (
        <Cargando texto={buscaEnServidor && q ? "Buscando…" : "Cargando…"} />
      ) : aMostrar.length === 0 ? (
        <div className="card">
          <Vacio
            icono={buscaEnServidor && q ? "search" : "archive"}
            // Nombrar lo que se buscó es de farmacia. Los demás rubros dicen lo
            // de siempre (ver Productos.test.tsx): la pantalla es compartida.
            titulo={
              esFarmacia(rubro) && q
                ? `No hay nada con "${q}"`
                : hayCatalogo
                  ? "Sin resultados"
                  : `Todavía no hay ${termino(rubro, "articulos", vocabulario).toLowerCase()}`
            }
            texto={
              esFarmacia(rubro) && q
                ? // En farmacia la búsqueda mira también la droga y el
                  // laboratorio, así que la pista sirve de verdad.
                  buscaEnServidor
                  ? "Probá con la droga en vez de la marca, o con menos letras."
                  : "Probá con otro texto o quitá los filtros."
                : hayCatalogo
                  ? "Probá con otro texto o quitá los filtros."
                  : "Cargá el primer producto de tu catálogo."
            }
            accion={
              !hayCatalogo && (
                <Boton icono="plus" onClick={() => setCreando(true)}>
                  Nuevo {termino(rubro, "articulo", vocabulario)}
                </Boton>
              )
            }
          />
        </div>
      ) : (
        <>
          {/* Sólo la búsqueda del servidor corrige ("ibprofen" → "ibuprofeno"),
              y lo tiene que decir: sin el aviso, la lista de otra cosa se lee
              como la respuesta a lo que se escribió. */}
          {buscaEnServidor && busqueda.corregido && (
            <AvisoCorregido
              tecleado={busqueda.consulta ?? q}
              corregido={busqueda.corregido}
              onUsar={setQ}
            />
          )}
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {aMostrar.map((p) =>
              // La tarjeta de una farmacia no lleva ícono y pone el vencimiento
              // por delante del precio; ver `FichaMedicamento.tsx`. Cualquier otro
              // rubro sigue con la de siempre, sin enterarse.
              esFarmacia(rubro) ? (
                <TarjetaMedicamento
                  key={p.id}
                  producto={p}
                  stock={stockDe(p)}
                  onClick={() => setDetalle(p)}
                />
              ) : (
                <TarjetaProducto key={p.id} producto={p} onClick={() => setDetalle(p)} />
              ),
            )}
          </ul>

          {/* Traer la tanda siguiente. Sólo en modo servidor: en el otro ya
              está todo en pantalla. */}
          {buscaEnServidor && busqueda.hayMas && (
            <button
              onClick={busqueda.traerMas}
              disabled={busqueda.trayendoMas}
              className="w-full rounded-xl border border-dashed border-borde py-3 text-[13px] font-semibold text-texto-2 hover:bg-muted disabled:opacity-60"
            >
              {busqueda.trayendoMas
                ? "Trayendo…"
                : `Ver más (${aMostrar.length} de ${busqueda.total})`}
            </button>
          )}
        </>
      )}

      {detalle && esFarmacia(rubro) ? (
        <FichaMedicamento
          producto={detalle}
          enPapelera={enPapelera}
          onClose={() => setDetalle(null)}
          onEditar={(p) => {
            setDetalle(null);
            void abrirEdicion(p);
          }}
          onEliminar={(p) => setABorrar(p)}
          onRestaurar={restaurar}
        />
      ) : (
        <DetalleProducto
          producto={detalle}
          catalogo={lista}
          enPapelera={enPapelera}
          verPorLocal={suc.modo === "organizacion"}
          onClose={() => setDetalle(null)}
          onEditar={(p) => {
            setDetalle(null);
            void abrirEdicion(p);
          }}
          onEliminar={(p) => setABorrar(p)}
          onRestaurar={restaurar}
        />
      )}

      {/* El combo que descuenta lo que lleva tiene su formulario (el de la pastelería sigue en el general). */}
      {(creandoCombo || editaComboAparte) && (
        <FormCombo
          producto={editando}
          inicial={comboInicial}
          categorias={categorias.datos ?? []}
          unidades={unidades.datos ?? []}
          productos={lista}
          onClose={() => {
            setCreandoCombo(false);
            setComboInicial(undefined);
            setEditando(null);
          }}
          onGuardado={() => {
            setCreandoCombo(false);
            setComboInicial(undefined);
            setEditando(null);
            recargar();
          }}
          onIconoBorrado={recargar}
        />
      )}

      <FormProducto
        abierto={creando || (!!editando && !editaComboAparte)}
        producto={editando}
        // Elegir «Combo» en el «Tipo» pasa al formulario del combo con lo ya escrito.
        irACombo={
          puedeComboNuevo && !editando
            ? (inicial) => {
                setComboInicial(inicial);
                setCreando(false);
                setCreandoCombo(true);
              }
            : undefined
        }
        categorias={categorias.datos ?? []}
        unidades={unidades.datos ?? []}
        productos={lista}
        // Sólo farmacia: ahí la lista viene paginada del servidor y `lista` está
        // vacía, así que las sugerencias de la ficha salen de lo que se ve.
        enPantalla={esFarmacia(rubro) ? busqueda.items : undefined}
        // El local del filtro es el que propone el formulario del combo.
        sucursalFiltradaId={suc.sucursalId}
        onClose={() => {
          setCreando(false);
          setEditando(null);
        }}
        onGuardado={() => {
          setCreando(false);
          setEditando(null);
          recargar();
        }}
        // Se borró un ícono propio: los artículos que lo tenían quedaron sin
        // ícono. Sin volver a pedir la lista, detrás del formulario seguían con
        // la foto (el navegador la guarda para siempre: su URL no cambia).
        onIconoBorrado={recargar}
      />

      <Confirmar
        abierto={!!aBorrar}
        titulo={`Eliminar ${termino(rubro, "articulo", vocabulario)}`}
        texto={`¿Eliminar "${aBorrar?.nombre}"? Si ya tiene ventas o movimientos se archivará en vez de borrarse.`}
        etiquetaOk="Eliminar"
        peligroso
        procesando={borrando}
        onCancel={() => setABorrar(null)}
        onOk={borrar}
      />
    </div>
  );
}

/**
 * Lleva a la carga desde Excel (farmacia). Va aparte para que el router sólo
 * se pida cuando el botón se dibuja: el resto del catálogo no navega.
 */
function BotonCargarExcel() {
  const navigate = useNavigate();
  return (
    <Boton
      variante="soft"
      icono="fileText"
      className="mr-2"
      onClick={() => navigate("/inventario/productos/importar")}
    >
      Cargar desde Excel
    </Boton>
  );
}

function TarjetaProducto({ producto: p, onClick }: { producto: Producto; onClick: () => void }) {
  const { rubro, negocio } = useAuth();
  const tipo = TIPOS[p.tipoProducto];
  const conReceta = esPlatoConReceta(p, recetasActivas(negocio));
  const produccion = esProduccion(p, rubro);
  const combo = esComboQueDescuenta(p, rubro);
  // El suelto de una caja (15-dic): su stock se lee en cajas y sueltos, no en unidades pelonas.
  const suelto = p.sueltoDe ?? null;
  const conStock = muestraStock(p);
  const sinStock = conStock && p.stockTotal <= 0;
  const bajoStock = conStock && p.stockTotal > 0 && p.stockTotal <= p.stockMinimo;
  // En una farmacia el laboratorio y la forma distinguen dos artículos que se
  // llaman casi igual ("Paracetamol 500 BAGÓ" vs "… IFA"). Es más útil ahí que
  // la descripción, que casi nadie carga.
  const ficha = esFarmacia(rubro)
    ? [p.laboratorio, p.formaFarmaceutica].filter(Boolean).join(" · ")
    : "";
  const condicion = esFarmacia(rubro) ? CONDICIONES[p.condicionVenta] : null;

  return (
    <li>
      <button
        onClick={onClick}
        className="card w-full p-4 text-left transition-shadow hover:shadow-md"
      >
        <div className="flex items-start justify-between gap-2">
          <IconoProducto
            nombre={p.nombre}
            icono={p.icono}
            categoria={p.categoria?.nombre}
            size={44}
          />
          <div className="flex items-center gap-2">
            {sinStock && <Badge tono="rojo">Sin stock</Badge>}
            {bajoStock && <Badge tono="amarillo">Bajo stock</Badge>}
            {!p.habilitado && <Badge tono="gris">Inactivo</Badge>}
            {p.soloAgregado && <Badge tono="azul">Agregado</Badge>}
            <Icon name="chevronRight" size={17} color="#94A3B8" />
          </div>
        </div>

        <h3 className="mt-3 truncate text-[15px] font-bold text-texto">{p.nombre}</h3>
        <p className="mt-0.5 line-clamp-1 text-[13px] text-texto-3">
          {ficha || p.descripcion || "Sin descripción"}
        </p>
        {condicion && (p.condicionVenta !== "LIBRE" || p.controlado) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {p.condicionVenta !== "LIBRE" && (
              <Badge tono={condicion.tono}>{condicion.corto}</Badge>
            )}
            {p.controlado && <Badge tono="rojo">Controlado</Badge>}
          </div>
        )}

        <div
          className={`mt-3 grid gap-2 rounded-xl bg-muted p-2.5 ${
            conStock ? "grid-cols-2" : "grid-cols-1"
          }`}
        >
          {conStock && (
            <div>
              <p className="text-[11px] font-semibold uppercase text-texto-4">Stock</p>
              <p className="text-sm font-bold text-texto">
                {suelto ? textoDeStockSuelto(suelto) : `${fmtCantidad(p.stockTotal)} ${p.unidadMedida?.nombre ?? ""}`}
              </p>
            </div>
          )}
          <div>
            <p className="text-[11px] font-semibold uppercase text-texto-4">Precio</p>
            <p className="text-sm font-bold text-texto">
              {(esPasteleria(rubro) && textoPorTamano(p)) || fmtMoney(p.precio)}
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between">
          {conReceta ? (
            <Badge tono={TIPO_RECETA.tono}>{TIPO_RECETA.label}</Badge>
          ) : produccion ? (
            <Badge tono={TIPO_PRODUCCION.tono}>{TIPO_PRODUCCION.label}</Badge>
          ) : combo ? (
            <Badge tono={TIPO_COMBO_DESC.tono}>{TIPO_COMBO_DESC.label}</Badge>
          ) : suelto ? (
            <span className="flex items-center gap-1.5">
              <Badge tono={tipo.tono}>{etiquetaTipo(p.tipoProducto, rubro)}</Badge>
              <Badge tono="azul">Suelto</Badge>
            </span>
          ) : (
            <Badge tono={tipo.tono}>{etiquetaTipo(p.tipoProducto, rubro)}</Badge>
          )}
          <span className="flex items-center gap-1 text-xs text-texto-4">
            {p.categoria?.nombre ?? "Sin categoría"}
          </span>
        </div>
      </button>
    </li>
  );
}

function DetalleProducto({
  producto: p,
  catalogo,
  enPapelera,
  verPorLocal,
  onClose,
  onEditar,
  onEliminar,
  onRestaurar,
}: {
  producto: Producto | null;
  /** El catálogo de la lista: de ahí salen los precios de lo que lleva un combo. */
  catalogo: Producto[];
  /** En la papelera el artículo no se edita: se restaura o se deja. */
  enPapelera: boolean;
  /** Organización con 2+ locales: el detalle abre el stock de cada uno. */
  verPorLocal: boolean;
  onClose: () => void;
  onEditar: (p: Producto) => void;
  onEliminar: (p: Producto) => void;
  onRestaurar: (p: Producto) => void;
}) {
  const { rubro, vocabulario, incluye, negocio, puede } = useAuth();
  const [viendoCostos, setViendoCostos] = useState(false);
  if (!p) return null;
  const tipo = TIPOS[p.tipoProducto];
  const conReceta = esPlatoConReceta(p, recetasActivas(negocio));
  // Sin `costos.ver` el backend QUITA el campo (`ocultarCosto`), aunque el
  // tipo diga `number`: no hay costo que mostrar, y "Bs 0,00" se leería como
  // que no cuesta nada.
  const veCosto = p.costo != null;
  const margen = margenDe(p);
  // Venta suelta (15-dic): el hijo de una caja y la caja de un hijo.
  const sueltoDeEsta = p.suelto?.activo ? p.suelto : null;
  const cajaDeEste = p.sueltoDe ?? null;
  // El combo que descuenta, fuera de la pastelería (donde el costo se escribe a mano): lo que
  // sumaría por separado y lo que gana, contra el catálogo de la lista.
  const cuentaCombo = !esPasteleria(rubro) && esComboQueDescuenta(p, rubro) ? cuentaDeUnCombo(p, catalogo) : null;

  return (
    <Modal
      abierto
      titulo={`Detalle del ${termino(rubro, "articulo", vocabulario)}`}
      subtitulo={p.nombre}
      onClose={onClose}
      acciones={
        enPapelera ? (
          <Boton icono="check" onClick={() => onRestaurar(p)}>
            Restaurar
          </Boton>
        ) : (
          <>
            <Boton variante="danger" icono="trash" onClick={() => onEliminar(p)}>
              Eliminar
            </Boton>
            <Boton icono="edit" onClick={() => onEditar(p)}>
              Editar
            </Boton>
          </>
        )
      }
    >
      <div className="space-y-4">
        {/* El historial también es de `costos.ver` (el endpoint lo exige): sin
            el permiso, el botón abría un modal con el error del 403 y "Sin
            compras registradas", como si nunca se hubiera comprado. */}
        {veCosto && (
          <button
            type="button"
            onClick={() => setViendoCostos(true)}
            className="flex w-full items-center gap-2 rounded-xl border border-borde px-3.5 py-2.5 text-left text-[13px] font-semibold text-texto-2 hover:bg-muted"
          >
            <Icon name="trendingDown" size={17} />
            <span className="flex-1">Historial de costos</span>
            <Icon name="chevronRight" size={16} />
          </button>
        )}

        {/* Rubros con agenda y más de una sucursal (27-dic): mandar de éste a otra. */}
        {!enPapelera && p.tipoProducto === "ALMACENABLE" && puede("traspasos") && (
          <Link
            to={`/inventario/traspasos?producto=${encodeURIComponent(p.nombre)}`}
            className="flex w-full items-center gap-2 rounded-xl border border-borde px-3.5 py-2.5 text-left text-[13px] font-semibold text-texto-2 hover:bg-muted"
          >
            <Icon name="truck" size={17} />
            <span className="flex-1">Mandar a otra sucursal</span>
            <Icon name="chevronRight" size={16} />
          </Link>
        )}

        {veCosto && viendoCostos && (
          <HistorialCostos
            productoId={p.id}
            nombre={p.nombre}
            onClose={() => setViendoCostos(false)}
          />
        )}

        <div className="flex items-center gap-3 rounded-xl bg-primary-50 p-4">
          <IconoProducto
            nombre={p.nombre}
            icono={p.icono}
            categoria={p.categoria?.nombre}
            size={56}
            className="rounded-2xl"
          />
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-texto">{p.nombre}</h3>
            <p className="text-[13px] text-texto-3">{p.descripcion || "Sin descripción"}</p>
            <Badge
              tono={conReceta ? TIPO_RECETA.tono : esProduccion(p, rubro) ? TIPO_PRODUCCION.tono : esComboQueDescuenta(p, rubro) ? TIPO_COMBO_DESC.tono : tipo.tono}
              className="mt-1.5"
            >
              {conReceta
                ? TIPO_RECETA.label
                : esProduccion(p, rubro)
                  ? TIPO_PRODUCCION.label
                  : esComboQueDescuenta(p, rubro)
                    ? TIPO_COMBO_DESC.label
                    : etiquetaTipo(p.tipoProducto, rubro)}
            </Badge>
            {cajaDeEste && (
              <Badge tono="azul" className="ml-1.5 mt-1.5">
                Suelto
              </Badge>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-3">
          <Dato
            label="Precio de venta"
            valor={(esPasteleria(rubro) && textoPorTamano(p)) || fmtMoney(p.precio)}
          />
          {veCosto && <Dato label={conReceta && !p.costoAMano ? "Costo · de la receta" : "Costo"} valor={fmtCosto(p.costo)} />}
          {margen != null && <Dato label="Margen" valor={fmtPct(margen)} />}
          {cuentaCombo?.porSeparado != null && <Dato label="Por separado" valor={fmtMoney(cuentaCombo.porSeparado)} />}
          {cuentaCombo?.ganancia != null && <Dato label="Ganás por combo" valor={fmtMoney(cuentaCombo.ganancia)} />}
          <Dato label="Categoría" valor={p.categoria?.nombre ?? "—"} />
          {muestraStock(p) && (
            <>
              <Dato
                label="Stock actual"
                valor={
                  cajaDeEste
                    ? textoDeStockSuelto(cajaDeEste)
                    : `${fmtCantidad(p.stockTotal)} ${p.unidadMedida?.nombre ?? ""}`
                }
              />
              <Dato label="Stock mínimo" valor={fmtCantidad(p.stockMinimo)} />
            </>
          )}
          <Dato label="Unidad" valor={p.unidadMedida?.nombre ?? "—"} />
          <Dato label="Código de barras" valor={p.codBarra || "—"} />
        </dl>

        {/* Venta suelta: de dónde sale el suelto, y qué suelto tiene la caja. */}
        {cajaDeEste && (
          <p className="rounded-xl bg-muted px-3.5 py-2.5 text-[13px] text-texto-2">
            Sale de <strong className="text-texto">{cajaDeEste.nombre}</strong> (trae {fmtCantidad(cajaDeEste.contenido)}): al
            acabarse los sueltos, el sistema abre una caja solo.
          </p>
        )}
        {sueltoDeEsta && (
          <p className="rounded-xl bg-muted px-3.5 py-2.5 text-[13px] text-texto-2">
            <strong className="text-texto">Suelto</strong>
            {sueltoDeEsta.precio != null && <> · {fmtMoney(sueltoDeEsta.precio)} cada una</>} · trae{" "}
            {fmtCantidad(sueltoDeEsta.contenido)}
          </p>
        )}

        {verPorLocal && muestraStock(p) && !enPapelera && <StockPorLocal producto={p} soloSueltas={!!cajaDeEste} />}

        {esFarmacia(rubro) && (
          <div>
            <h4 className="mb-2 text-[13px] font-bold text-texto">
              Ficha farmacéutica
              {p.manejaLote && incluye("lotes") && (
                <span className="ml-1.5 font-normal text-texto-3">
                  — se controla por lote y vencimiento
                </span>
              )}
            </h4>
            <dl className="grid grid-cols-2 gap-3">
              <Dato label="Principio activo" valor={p.principioActivo || "—"} />
              <Dato label="Concentración" valor={p.concentracion || "—"} />
              {/* En farmacia la descripción ES esto (ver el formulario). Sólo
                  si se cargó: "Para qué sirve: —" en cada pañal no dice nada. */}
              {p.descripcion?.trim() && (
                <Dato label="Para qué sirve" valor={p.descripcion} className="col-span-2" />
              )}
              <Dato label="Forma" valor={p.formaFarmaceutica || "—"} />
              <Dato label="Laboratorio" valor={p.laboratorio || "—"} />
              <Dato label="Registro sanitario" valor={p.registroSanitario || "—"} />
              <Dato label="Condición de venta" valor={CONDICIONES[p.condicionVenta].label} />
            </dl>
            {p.controlado && (
              <p className="mt-2.5 rounded-xl bg-danger-bg px-3.5 py-2.5 text-[13px] text-danger-text">
                <strong>Medicamento controlado.</strong> Su venta se asienta en el libro
                que corresponde.
              </p>
            )}
          </div>
        )}

        {esComboQueDescuenta(p, rubro) && (
          <div>
            <h4 className="mb-2 text-[13px] font-bold text-texto">
              Lleva
              <span className="ml-1.5 font-normal text-texto-3">— al venderlo descuenta del stock de cada uno</span>
            </h4>
            {p.componentes.length === 0 ? (
              <p className="text-[13px] text-texto-3">Sin artículos cargados.</p>
            ) : (
              <ul className="divide-y divide-borde-soft rounded-xl border border-borde">
                {p.componentes.map((c) => (
                  <li key={c.ingredienteId} className="flex items-center justify-between px-3.5 py-2.5">
                    <span className="text-[13px] text-texto">{c.nombre ?? `#${c.ingredienteId}`}</span>
                    <span className="text-[13px] font-bold text-texto">{fmtCantidad(c.cantidad)} ×</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {p.tipoProducto === "COMPUESTO" && (
          <div>
            {/* Decía "se descuenta al vender", y no: venderlo baja el stock
                del combo, no el de lo que lleva. El dueño podía creer que las
                gaseosas del combo bajaban solas (BUG-catalogo-1). */}
            <h4 className="mb-2 text-[13px] font-bold text-texto">
              Receta del combo
              <span className="ml-1.5 font-normal text-texto-3">
                — lo que lleva; venderlo no descuenta los ingredientes
              </span>
            </h4>
            {p.componentes.length === 0 ? (
              <p className="text-[13px] text-texto-3">Sin ingredientes cargados.</p>
            ) : (
              <ul className="divide-y divide-borde-soft rounded-xl border border-borde">
                {p.componentes.map((c) => (
                  <li
                    key={c.ingredienteId}
                    className="flex items-center justify-between px-3.5 py-2.5"
                  >
                    <span className="text-[13px] text-texto">{c.nombre ?? `#${c.ingredienteId}`}</span>
                    <span className="text-[13px] font-bold text-texto">
                      {/* "1", "0,25": salía "1,000" y "0,250" (Kevin, 25-oct: sin ceros de más). */}
                      {fmtCantidad(c.cantidad)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

/**
 * El margen sobre el precio de venta, o null si no se puede calcular. Un
 * porcentaje que no se puede calcular no se muestra (BUG-catalogo-4):
 *  · sin `costos.ver` no llega el costo, y `precio − undefined` pintaba
 *    "Margen NaN%";
 *  · sin costo cargado (0) daba "100%", como si no costara nada;
 *  · sin precio daba "0%", que se lee como un dato y no lo es.
 */
function margenDe(p: { precio?: number | null; costo?: number | null }): number | null {
  const { precio, costo } = p;
  if (precio == null || costo == null) return null;
  if (!esPositivo(precio) || !esPositivo(costo)) return null;
  return (precio - costo) / precio;
}

function Dato({ label, valor, className = "" }: { label: string; valor: string; className?: string }) {
  return (
    <div className={`rounded-xl bg-muted p-3 ${className}`}>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-texto-4">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm font-bold text-texto">{valor}</dd>
    </div>
  );
}

/**
 * Separador de bloque del formulario de farmacia. El alta de un medicamento
 * tiene dos partes que no se parecen —lo que se cobra y lo que dice el envase—
 * y sin un corte entre las dos son dieciséis campos seguidos.
 */
function Titulo({ children }: { children: ReactNode }) {
  return (
    <h4 className="border-b border-borde-soft pb-1.5 text-[11px] font-bold uppercase tracking-wide text-primary-700">
      {children}
    </h4>
  );
}

interface LineaCombo {
  ingredienteId: number;
  nombre: string;
  cantidad: number;
}

/**
 * Los laboratorios, formas farmacéuticas y drogas que ya se teclearon en esta
 * computadora, para sugerirlos en la ficha (sólo farmacia, M11).
 *
 * En farmacia el catálogo viene paginado del servidor y la lista en memoria
 * está vacía, así que las sugerencias que salían de ella estaban muertas: el
 * `<datalist>` no ofrecía nada y "BAGÓ" se cargaba de tres maneras. Lo que se
 * ve en pantalla ayuda, pero son 30 renglones; esto recuerda lo que se guardó
 * desde acá. Es una comodidad y no un dato: sin almacenamiento (modo privado,
 * cuota llena) se sigue igual, sólo sin memoria.
 *
 * Las drogas se suman el 12-nov, con las fichas de principios activos. Lo
 * guardado antes no las trae y se lee como "ninguna todavía".
 */
const CLAVE_SUGERENCIAS = "bamar.farmacia.sugerencias";
const TOPE_SUGERENCIAS = 50;

/** Lo recordado. No es `SugerenciasFicha` (la del servidor): ésa dice `principiosActivos`. */
interface MemoriaFicha {
  laboratorios: string[];
  formas: string[];
  principios: string[];
}

function leerSugerencias(): MemoriaFicha {
  const vacias: MemoriaFicha = { laboratorios: [], formas: [], principios: [] };
  try {
    const crudo = localStorage.getItem(CLAVE_SUGERENCIAS);
    if (!crudo) return vacias;
    const leido = JSON.parse(crudo) as Partial<Record<keyof MemoriaFicha, unknown>>;
    const lista = (x: unknown) =>
      Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : [];
    return {
      laboratorios: lista(leido.laboratorios),
      formas: lista(leido.formas),
      principios: lista(leido.principios),
    };
  } catch {
    return vacias;
  }
}

/** Anota lo tecleado al guardar: lo más reciente primero, sin repetir, hasta el tope. */
function recordarSugerencias(laboratorio: string, forma: string, principios: readonly string[]) {
  try {
    const antes = leerSugerencias();
    const sumar = (nuevo: string, lista: string[]) => {
      if (!nuevo) return lista;
      // Sin tildes ni mayúsculas: "Bagó" y "BAGÓ" son el mismo laboratorio, y
      // queda la última forma en que se escribió.
      const resto = lista.filter((v) => normalizar(v) !== normalizar(nuevo));
      return [nuevo, ...resto].slice(0, TOPE_SUGERENCIAS);
    };
    const despues: MemoriaFicha = {
      laboratorios: sumar(laboratorio, antes.laboratorios),
      formas: sumar(forma, antes.formas),
      // De atrás para adelante: así la primera droga del remedio queda
      // primera en la memoria, como se escribió.
      principios: [...principios].reverse().reduce((l, p) => sumar(p, l), antes.principios),
    };
    localStorage.setItem(CLAVE_SUGERENCIAS, JSON.stringify(despues));
  } catch {
    // Sin almacenamiento no hay memoria, y nada más.
  }
}

/**
 * Qué hace de verdad cada condición de venta, para la línea debajo de los
 * chips (12-nov, Kevin: los cuatro chips no decían qué cambiaba al elegir uno).
 *
 * Sale de lo que hace el sistema, no de la ley: `pideConfirmacion`
 * (`farmacia/medicamento.ts`) frena la venta y abre `DialogoReceta`;
 * `erroresReceta` (`farmacia/receta.ts`) pide paciente, médico, matrícula y
 * fecha, y el número sólo en la valorada; el libro lo decide `libroDe` del
 * backend (`controlado/receta.ts`). La receta médica común no frena nada: el
 * mostrador la marca y nada más. Si esas reglas cambian, esto tiene que
 * cambiar con ellas.
 */
const QUE_HACE_CONDICION: Record<CondicionVenta, string> = {
  LIBRE: "Se vende sin pedir nada.",
  RECETA_MEDICA:
    "El mostrador lo marca «Receta» para que la pidan. No frena la venta, no pide datos y no va a ningún libro.",
  RECETA_ARCHIVADA:
    "Antes de sumarlo a la venta pide paciente, médico, matrícula y fecha de la receta, y la venta queda asentada en el libro de psicotrópicos.",
  RECETA_VALORADA:
    "Pide paciente, médico, matrícula, fecha y el número del formulario de la receta valorada, y la venta queda asentada en el libro de estupefacientes.",
};

/** Las condiciones que ya mandan la venta al libro, sin importar el interruptor. */
function condicionVaAlLibro(c: CondicionVenta): boolean {
  return c === "RECETA_ARCHIVADA" || c === "RECETA_VALORADA";
}

/**
 * La línea de la condición elegida, contando el interruptor: un Libre
 * marcado controlado NO "se vende sin pedir nada". El backend lo asienta en
 * el de psicotrópicos (`libroDe`: nunca en el de estupefacientes, que exige
 * el formulario numerado que este producto no pide).
 */
function queHaceLaCondicion(c: CondicionVenta, controlado: boolean): string {
  if (controlado && !condicionVaAlLibro(c))
    return "Como está marcado controlado, antes de sumarlo a la venta pide paciente, médico, matrícula y fecha de la receta, y la venta queda asentada en el libro de psicotrópicos.";
  return QUE_HACE_CONDICION[c];
}

function FormProducto({
  abierto,
  producto,
  irACombo,
  categorias,
  unidades,
  productos,
  enPantalla,
  sucursalFiltradaId,
  onClose,
  onGuardado,
  onIconoBorrado,
}: {
  abierto: boolean;
  /** Sólo en un alta de un rubro con combo que descuenta: elegir «Combo» en el «Tipo» pasa a su formulario. */
  irACombo?: (inicial: ComboInicial) => void;
  producto: Producto | null;
  categorias: Categoria[];
  unidades: UnidadMedida[];
  productos: Producto[];
  /** Lo que la pantalla muestra ahora mismo, cuando no es `productos` (farmacia). */
  enPantalla?: Producto[];
  /** El local elegido en el filtro de la lista (null = todas): propone el del stock del combo. */
  sucursalFiltradaId?: number | null;
  onClose: () => void;
  onGuardado: () => void;
  /** Se borró un ícono propio desde el selector: la lista tiene que volver a pedirse. */
  onIconoBorrado?: () => void;
}) {
  // La clave remonta el formulario al cambiar de artículo: así los estados
  // internos arrancan siempre desde el producto que se está editando.
  if (!abierto) return null;
  return (
    <FormProductoCuerpo
      key={producto?.id ?? "nuevo"}
      producto={producto}
      irACombo={irACombo}
      categorias={categorias}
      unidades={unidades}
      productos={productos}
      enPantalla={enPantalla}
      sucursalFiltradaId={sucursalFiltradaId}
      onClose={onClose}
      onGuardado={onGuardado}
      onIconoBorrado={onIconoBorrado}
    />
  );
}

function FormProductoCuerpo({
  producto,
  irACombo,
  categorias,
  unidades,
  productos,
  enPantalla,
  sucursalFiltradaId,
  onClose,
  onGuardado,
  onIconoBorrado,
}: {
  producto: Producto | null;
  irACombo?: (inicial: ComboInicial) => void;
  categorias: Categoria[];
  unidades: UnidadMedida[];
  productos: Producto[];
  enPantalla?: Producto[];
  sucursalFiltradaId?: number | null;
  onClose: () => void;
  onGuardado: () => void;
  onIconoBorrado?: () => void;
}) {
  const esEdicion = !!producto;
  const { incluye, rubro, vocabulario, negocio, usuario } = useAuth();
  // Toppings (PLAN-AGREGADOS §7.6): la casilla «Sólo como agregado» existe sólo
  // con el ajuste de Configuración prendido; sin él nadie la ve ni la manda.
  const usaAgregados = negocio?.usaAgregados === true;
  // Recetas del plato (CONTRATO-recetas-plato §3.4): con el ajuste prendido se
  // ofrece «Con receta», que por debajo es un SERVICIO con `conReceta`.
  // Apagado, el formulario es el de siempre.
  const recetasOn = recetasActivas(negocio);
  // El usuario de un local ve en la lista el precio de SU local: el campo lo
  // dice, porque guardarlo cambiado mueve el precio del catálogo de todos.
  const suc = useSucursales();
  const conFicha = esFarmacia(rubro);
  /**
   * Sin la feature `lotes` el plan no tiene Vencimientos, ni semáforo, ni
   * FEFO: el interruptor de "Maneja lote" no se muestra y un artículo nuevo
   * nace sin lote (ver `manejaLote`).
   */
  const conLotes = incluye("lotes");
  const [nombre, setNombre] = useState(producto?.nombre ?? "");
  const [descripcion, setDescripcion] = useState(producto?.descripcion ?? "");
  const [codBarra, setCodBarra] = useState(producto?.codBarra ?? "");
  const [tipo, setTipo] = useState<TipoProducto>(producto?.tipoProducto ?? "ALMACENABLE");
  const eraConReceta = !!producto && esPlatoConReceta(producto, recetasOn);
  const [conRecetaElegido, setConRecetaElegido] = useState(eraConReceta);
  // «Producción» (pastelería): por debajo un ALMACENABLE con `produccionPropia`.
  const conProduccion = esPasteleria(rubro);
  const [produccion, setProduccion] = useState(!!producto && esProduccion(producto, rubro));
  // «Combo» de la pastelería: por debajo un SERVICIO con `descuentaComponentes` y sus `componentes`.
  const [comboDescuenta, setComboDescuenta] = useState(!!producto && esComboQueDescuenta(producto, rubro));
  /**
   * El editor de la receta va EN LUGAR de este formulario (nunca se apilan dos
   * hojas). `tras` dice a dónde se vuelve: a la lista después de un alta (el
   * artículo ya está guardado), o acá, con lo escrito intacto.
   */
  const [armandoReceta, setArmandoReceta] = useState<{ platoId: number; tras: "lista" | "formulario" } | null>(null);
  const [volvioDeReceta, setVolvioDeReceta] = useState(false);
  // Se guardó la receta desde acá: su costo, y al cerrar hay que volver a pedir la lista.
  const [costoDeReceta, setCostoDeReceta] = useState<number | null>(null);
  const [recetaGuardada, setRecetaGuardada] = useState(false);
  const [precio, setPrecio] = useState(String(producto?.precio ?? ""));
  /**
   * Quien no tiene `ventas.ver_precios` recibe el catálogo con `precio: null`
   * (`preciosSegun` del backend), y el PATCH le descarta el precio que mande
   * ("lo que no ve, no lo pisa"). Con el precio obligatorio el campo arrancaba
   * vacío y ese usuario ya no podía guardar nada: ni el nombre, ni la
   * categoría, ni la cantidad del combo. Al editar un artículo así, el precio
   * no se muestra, no se exige y no viaja. Al crear siempre se pide.
   */
  const precioOculto = esEdicion && producto.precio == null;
  const avisoPrecioDeLocal =
    esEdicion && suc.modo === "asignado"
      ? "Es el precio con el que se vende en tu sucursal. Si lo cambiás, cambia el del catálogo en todas."
      : undefined;
  // A centavos: el servidor manda el costo con hasta seis decimales (3-dic) y en
  // el campo se ve plata. Si vuelve igual a centavos, el servidor no pisa la ficha.
  const [costo, setCosto] = useState(costoParaCampo(producto?.costo));
  // La receta sólo tiene empaques: el costo lo sigue poniendo la persona (5-dic).
  const [costoAMano, setCostoAMano] = useState(producto?.costoAMano === true);
  const [stockMinimo, setStockMinimo] = useState(String(producto?.stockMinimo ?? ""));
  // «También lo vendo suelto» (15-dic): lo que tiene la caja cargado, o apagado.
  const [ventaSuelta, setVentaSuelta] = useState(() => estadoDeVentaSuelta(producto));
  /** Este artículo ES el suelto de una caja: su costo sale de ella y su tipo no se cambia. */
  const esSuelto = !!producto?.sueltoDe;
  // Lo que la persona escribió en «Stock del combo»; null = no tocó el campo y se
  // muestra lo precargado (ver `precargaStock`).
  const [stockEscrito, setStockEscrito] = useState<string | null>(null);
  /**
   * El combo guarda su stock en UN local (`fijarStockCombo`, valor absoluto, sin
   * movimiento). Con 2+ locales, quien es de organización elige cuál: antes el
   * formulario precargaba la SUMA de todos y el backend la escribía entera en la
   * sucursal principal, duplicando stock (PLAN-SUCURSAL-TOTAL §3 etapa 3, §8.5).
   * Quien es de un local, o el negocio de un solo local, no ve el campo: el
   * backend usa la sucursal de siempre y el formulario queda idéntico.
   */
  const [localComboElegido, setLocalComboElegido] = useState<string | null>(null);
  const conLocalDelCombo = suc.modo === "organizacion";
  const localComboId =
    localComboElegido ??
    (sucursalFiltradaId != null
      ? String(sucursalFiltradaId)
      : suc.sugerida
        ? String(suc.sugerida.id)
        : "");
  // Sólo un combo ya guardado trae stock que precargar, y con 2+ locales es el de
  // CADA local: `GET /productos/:id/existencias` los trae todos en una llamada.
  const precargaPorLocal =
    conLocalDelCombo && !!producto && producto.tipoProducto === "COMPUESTO";
  const existenciasCombo = useApi(
    () =>
      precargaPorLocal && producto
        ? api.existenciasProducto(producto.id)
        : Promise.resolve([]),
    [precargaPorLocal, producto?.id],
  );
  // Sólo el combo trae su stock cargado: es un dato que se corrige, no que se
  // suma. Y sólo si es > 0, para que un 0 heredado no parezca ya completado.
  const stockPrecargado = precargaPorLocal
    ? existenciasCombo.datos?.find((e) => String(e.almacenId) === localComboId)?.cantidad
    : producto?.tipoProducto === "COMPUESTO"
      ? producto.stockTotal
      : undefined;
  const precargaStock =
    stockPrecargado != null && stockPrecargado > 0 ? String(stockPrecargado) : "";
  const stockInicial = stockEscrito ?? precargaStock;
  const setStockInicial = setStockEscrito;
  const [categoriaId, setCategoriaId] = useState(String(producto?.categoria?.id ?? ""));
  // Pastelería: lo que se vende por tamaños cobra el de su lista y el precio de
  // la ficha no se usa: no se muestra, no se exige y no viaja. Con otra
  // categoría elegida puede dejar de ir por tamaños, así que el campo vuelve.
  const porTamano =
    producto && esPasteleria(rubro) && categoriaId === String(producto.categoria?.id ?? "")
      ? tablaDe(producto)
      : null;
  const [unidadId, setUnidadId] = useState(String(producto?.unidadMedida?.id ?? ""));
  const [habilitado, setHabilitado] = useState(producto?.habilitado ?? true);
  const [soloAgregado, setSoloAgregado] = useState(producto?.soloAgregado ?? false);
  // Se arrastra siempre, aunque el form no lo toque: si no viajara en el PATCH,
  // cambiar el precio desde la web le borraria el icono puesto en la app.
  const [icono, setIcono] = useState<string | null>(producto?.icono ?? null);
  const [eligiendoIcono, setEligiendoIcono] = useState(false);
  const [componentes, setComponentes] = useState<LineaCombo[]>(
    () =>
      producto?.componentes.map((c) => ({
        ingredienteId: c.ingredienteId,
        nombre: c.nombre ?? `#${c.ingredienteId}`,
        cantidad: c.cantidad,
      })) ?? [],
  );
  // Ficha farmacéutica. Se carga siempre desde el producto (aunque el rubro no
  // la muestre) para que editar un artículo desde otro rubro no la borre.
  // Las drogas, de a una (ver `CampoPrincipios`): la columna guarda texto, y
  // "Paracetamol + Cafeína" de antes vuelve partido en dos fichas.
  const [principios, setPrincipios] = useState<string[]>(() =>
    partirPrincipios(producto?.principioActivo),
  );
  const [concentracion, setConcentracion] = useState(producto?.concentracion ?? "");
  const [formaFarmaceutica, setFormaFarmaceutica] = useState(
    producto?.formaFarmaceutica ?? "",
  );
  const [laboratorio, setLaboratorio] = useState(producto?.laboratorio ?? "");
  const [registroSanitario, setRegistroSanitario] = useState(
    producto?.registroSanitario ?? "",
  );
  const [condicionVenta, setCondicionVenta] = useState<CondicionVenta>(
    producto?.condicionVenta ?? "LIBRE",
  );
  // Mientras se escribe el registro no se avisa nada: el aviso de "no tiene
  // la forma" a mitad de tecleo es retar antes de que termine.
  const [escribiendoRegistro, setEscribiendoRegistro] = useState(false);
  /**
   * El registro sanitario no es una fecha ni un número cualquiera: es el
   * código de AGEMED (NN-12345/2024). Se aceptaba "65165156165" sin decir
   * nada (12-nov, Kevin). No se bloquea —los cosméticos traen otro formato
   * (NSO) y hay registros viejos—: se avisa en ámbar y se guarda igual.
   */
  const avisoRegistro =
    !escribiendoRegistro && !!registroSanitario.trim() && !registroConForma(registroSanitario);
  // Un artículo nuevo arranca con lote SÓLO en una farmacia con `lotes`: ahí
  // casi todo vence (la carga por Excel también toma "Maneja lote" vacío como
  // Sí), olvidarse de apagarlo sólo pide un dato de más al recibir, y olvidarse
  // de prenderlo lo deja sin control de vencimiento sin que nada lo avise.
  // En cualquier otro caso arranca apagado: antes nacía prendido también sin
  // la feature, y el mostrador decía "Vence hoy" en un plan sin Vencimientos.
  // Al editar se respeta lo guardado. El valor viaja sólo con la ficha de
  // farmacia (ver `guardar`), así que en otro rubro no sale de este formulario.
  const [manejaLote, setManejaLote] = useState(
    producto?.manejaLote ?? (conFicha && conLotes),
  );
  // Lo que la persona eligió en el interruptor. Al editar arranca en lo
  // guardado aunque lo hubiera prendido la condición (ver `controladoFijo`):
  // si alguien pasa un psicotrópico de Archivada a Libre, que siga yendo al
  // libro hasta que lo apague a propósito es el error barato; el otro es una
  // venta que el SEDES no ve.
  const [controlado, setControlado] = useState(producto?.controlado ?? false);
  /**
   * Con receta archivada o valorada la venta ya va al libro por la condición
   * (`libroDe` del backend), así que el interruptor queda prendido y quieto:
   * apagado decía "no es controlado" de algo que se asienta igual. Al volver
   * a Libre o Receta vuelve a lo que la persona había elegido, porque
   * `controlado` no se tocó.
   */
  const controladoFijo = condicionVaAlLibro(condicionVenta);
  const controladoEfectivo = controladoFijo || controlado;

  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  /**
   * Lo que ya se cargó en las fichas del negocio entero (12-nov): las drogas,
   * los laboratorios y las formas. Sin esto, en una farmacia de 1.800
   * artículos los atajos salían de los 30 que estuvieran en pantalla. Si
   * falla o tarda, el formulario sigue con lo que tenga: es una ayuda para
   * escribir, no un dato que falte.
   */
  const fichaDelNegocio = useApi(
    () => (conFicha ? api.sugerenciasFicha() : Promise.resolve(null)),
    [conFicha],
  );

  /**
   * Drogas, laboratorios y formas que ya se usaron, para sugerir mientras se
   * escribe. Son texto libre a propósito (no hay tabla que administrar), y
   * esto evita que el mismo laboratorio termine cargado de tres maneras.
   *
   * Por orden: lo que se guardó desde esta computadora (ver
   * `leerSugerencias`), lo del negocio entero (servidor), lo que se ve en
   * pantalla y, para drogas y formas, la lista base de siempre. Sólo con
   * `productos` estaban muertas en farmacia: ahí esa lista viene vacía (M11).
   */
  const sugerencias = useMemo(() => {
    const vistos = [...productos, ...(enPantalla ?? [])];
    const recordadas = conFicha
      ? leerSugerencias()
      : { laboratorios: [], formas: [], principios: [] };
    const servidor = fichaDelNegocio.datos;
    return {
      laboratorios: juntarSugerencias([
        recordadas.laboratorios,
        servidor?.laboratorios,
        vistos.map((p) => p.laboratorio),
      ]),
      formas: juntarSugerencias(
        [recordadas.formas, servidor?.formas, vistos.map((p) => p.formaFarmaceutica)],
        FORMAS_BASE,
      ),
      principios: juntarSugerencias(
        [
          recordadas.principios,
          servidor?.principiosActivos,
          vistos.flatMap((p) => partirPrincipios(p.principioActivo)),
        ],
        DROGAS_BASE,
      ),
    };
  }, [productos, enPantalla, conFicha, fichaDelNegocio.datos]);

  // En farmacia el alta arranca con la unidad «Unidad» puesta (B11): es la del
  // 99 % de los medicamentos, y arrancar en "Elegí una" era un clic más por
  // artículo y un "Elegí una unidad de medida" cada vez que se olvidaba. Una
  // sola vez y sólo si el campo está vacío: si la persona la vuelve a vaciar a
  // propósito, no se le pone de nuevo. Al editar se respeta la guardada.
  const unidadSugerida = useRef(false);
  /**
   * Cómo estaba el formulario al abrirlo (una «huella» de lo que se carga):
   * cerrar con algo distinto pregunta «Salir sin guardar», como los demás
   * editores (3-dic). Null = se rehace en el próximo render.
   */
  const puntoDePartida = useRef<string | null>(null);
  const huella = JSON.stringify([
    nombre, descripcion, codBarra, tipo, conRecetaElegido, produccion, comboDescuenta, precio, costo, stockMinimo, stockEscrito,
    localComboElegido, categoriaId, unidadId, habilitado, soloAgregado, icono, componentes, principios,
    concentracion, formaFarmaceutica, laboratorio, registroSanitario, condicionVenta, manejaLote, controlado,
    ventaSuelta,
  ]);
  puntoDePartida.current ??= huella;
  const [saliendo, setSaliendo] = useState(false);
  useEffect(() => {
    if (esEdicion || !conFicha || unidadId || unidadSugerida.current) return;
    const unidad = unidades.find((u) => normalizar(u.nombre).trim() === "unidad");
    if (!unidad) return;
    unidadSugerida.current = true;
    setUnidadId(String(unidad.id));
    // La unidad puesta sola no es un cambio de quien carga: el punto de partida se rehace.
    puntoDePartida.current = null;
  }, [esEdicion, conFicha, unidadId, unidades]);
  // Sin la capacidad el negocio no arma combos: el tipo ni se ofrece. Un
  // producto que YA es combo se sigue pudiendo editar (el dato existe y
  // esconderlo lo convertiría en otra cosa al guardar).
  //
  // En una farmacia tampoco, aunque el plan lo traiga (12-nov, Kevin): el
  // combo es del restaurante, y el selector ofrecía «Producto / Elaborado /
  // Combo» para cargar un ibuprofeno. Ahí quedan Producto y Servicio (el
  // SERVICIO con la etiqueta de `etiquetaTipo`).
  const conCombos = incluye("combos") && !conFicha;
  // En la pastelería el «Combo» es el que descuenta lo que lleva: el COMPUESTO
  // (stock propio) no se ofrece, salvo para editar uno que ya existe. Dos
  // «Combo» en el mismo selector no se entienden.
  const tiposDisponibles = (Object.keys(TIPOS) as TipoProducto[]).filter(
    (t) => t !== "COMPUESTO" || (conCombos && !admiteComboQueDescuenta(rubro)) || producto?.tipoProducto === "COMPUESTO",
  );
  // «También lo vendo suelto»: sólo en una caja que se pueda vender por unidad (ver el contrato §5.1:
  // almacenable, sin lote ni producción, no insumo) y con el precio a la vista.
  const categoriaEsInsumo = categorias.find((c) => String(c.id) === categoriaId)?.esInsumo === true;
  const muestraVentaSuelta =
    admiteVentaSuelta(rubro) &&
    tipo === "ALMACENABLE" &&
    !produccion &&
    !manejaLote &&
    !conFicha &&
    !precioOculto &&
    !esSuelto &&
    !porTamano &&
    !producto?.precioLibre &&
    !categoriaEsInsumo;
  const veCostos = tienePermiso(usuario, "costos.ver");
  const precioEscrito = parsearMonto(precio);
  const precioCaja = precioEscrito != null && precioEscrito > 0 ? precioEscrito : null;
  const costoEscrito = veCostos ? parsearMonto(costo) : null;
  const costoCaja = costoEscrito != null && costoEscrito > 0 ? costoEscrito : null;

  const esCombo = tipo === "COMPUESTO";
  const esServicio = tipo === "SERVICIO";
  const conReceta = recetasOn && conRecetaElegido && esServicio;
  /** El costo lo calcula la receta: no se escribe ni viaja. */
  const costoDeLaReceta = conReceta && !costoAMano;
  const conStock = TIPOS[tipo].conStock;
  // Un servicio no se recibe ni vence: no hay lote que pedir al ingresarlo.
  const muestraLote = conLotes && !esServicio;

  // Un combo no puede llevarse a sí mismo ni repetir un ingrediente. El que
  // descuenta además sólo lleva artículos con stock (ver `candidatosDeCombo`).
  const candidatos = comboDescuenta
    ? candidatosDeCombo(productos, categorias, producto?.id, componentes)
    : productos.filter((p) => p.id !== producto?.id && !componentes.some((c) => c.ingredienteId === p.id));

  function agregarComponente(id: number) {
    const p = productos.find((x) => x.id === id);
    if (!p) return;
    setComponentes((cs) => [...cs, { ingredienteId: p.id, nombre: p.nombre, cantidad: 1 }]);
  }

  async function guardar() {
    setError("");

    if (!nombre.trim()) return setError("Poné un nombre.");
    // El precio es obligatorio. Se leía con `Number(precio)`, y `Number("")`
    // da 0: el campo vacío guardaba el artículo a Bs 0,00 y el POS lo cobraba
    // gratis sin que nadie lo notara (BUG-catalogo-2). Un 0 escrito a
    // propósito sí vale, como en la app. Sin precio a la vista
    // (`precioOculto`) queda `undefined` y no viaja. Mandar un 0 confiando en
    // que el backend lo descarta no alcanza: el permiso se lee en cada pedido,
    // y si se lo dan con el formulario abierto, ese 0 se guardaría.
    let precioNum: number | undefined;
    if (!precioOculto && !porTamano) {
      if (!precio.trim()) return setError("Poné el precio de venta.");
      const leido = parsearMonto(precio);
      if (leido == null || leido < 0)
        return setError("El precio tiene que ser un número válido.");
      // Sin tocar no viaja: el `PATCH` escribe el precio BASE del catálogo, y el
      // que precargó el formulario puede ser el de un local (usuario de una
      // sucursal) o estar viejo. Mandarlo igual pisaba lo que otro cambió, y
      // el precio propio de un local se fija en `PUT /almacenes/:id/precios`.
      if (!(esEdicion && leido === producto.precio)) precioNum = leido;
    }
    if (!unidadId) return setError("Elegí una unidad de medida.");
    // El costo se valida como el precio: «abc» o «1.500,50» no viajan como NaN.
    let costoNum = 0;
    if (!costoDeLaReceta && costo.trim()) {
      const leido = parsearMonto(costo);
      if (leido == null || leido < 0) return setError("El costo tiene que ser un número válido.");
      costoNum = leido;
    }
    // La cantidad del combo es obligatoria, al crear y al editar: es la única
    // puerta para cargarla (no pasa por Movimientos), y vacía no viajaba: el
    // combo quedaba en 0 y el POS no lo podía vender hasta volver a editarlo
    // (INV-02). Un 0 escrito vale; vacío no. Como `validarStockCombo` en la app.
    const stockCombo = parsearMonto(stockInicial);
    if (esCombo && !stockInicial.trim())
      return setError("Poné cuántos combos tenés para vender (0 si hoy no hay).");
    if (esCombo && (stockCombo == null || stockCombo < 0))
      return setError("La cantidad de combos tiene que ser un número, 0 o más.");
    // La receta es lo que lleva el combo (no descuenta nada al venderlo): sin
    // ella el combo no dice qué es. La app también pide al menos un producto.
    if (esCombo && componentes.length === 0)
      return setError("Un combo necesita al menos un ingrediente en su receta.");
    if (comboDescuenta && componentes.length === 0)
      return setError("Un combo tiene que llevar al menos un artículo.");
    const noEntera = comboDescuenta ? componentes.find((c) => !cantidadEnteraValida(c.cantidad)) : undefined;
    if (noEntera) return setError(`Poné cuántas unidades de "${noEntera.nombre}" lleva el combo (un número entero, 1 o más).`);
    const sinCantidad = componentes.find((c) => !(c.cantidad > 0));
    if (sinCantidad)
      return setError(`Poné cuánto lleva "${sinCantidad.nombre}" en la receta.`);
    // La venta por unidad: si está prendida tiene que traer su cantidad y su precio, y sólo viaja si algo cambió.
    let ventaSueltaInput: VentaSueltaInput | undefined;
    if (muestraVentaSuelta) {
      const r = armarVentaSuelta(ventaSuelta, producto);
      if (r.error) return setError(r.error);
      ventaSueltaInput = r.input;
    }
    // El backend corta en 120 (`@MaxLength`) y devolvía un 400 en inglés que
    // no decía qué campo. Con varias fichas se llega, así que se dice acá.
    const principioActivo = unirPrincipios(principios);
    if (conFicha && principioActivo.length > LARGO_MAX_PRINCIPIOS)
      return setError(
        `Los principios activos no entran: son ${principioActivo.length} letras y el máximo es ${LARGO_MAX_PRINCIPIOS}.`,
      );

    // Todo menos el precio, que se suma abajo sólo si viaja.
    const input: Omit<ProductoInput, "precio"> = {
      nombre: nombre.trim(),
      unidadMedidaId: Number(unidadId),
      tipoProducto: tipo,
      // Producción manda su marca y los otros tipos la apagan: sin el false
      // explícito, pasar de Producción a Producto no la sacaría. Fuera de la
      // pastelería no viaja.
      ...(conProduccion ? { produccionPropia: produccion } : {}),
      // Lo mismo con el combo que descuenta: al pasarlo a otro tipo viaja false y
      // el backend le borra los componentes.
      ...(conProduccion ? { descuentaComponentes: comboDescuenta } : {}),
      // Un plato cuyo costo calcula la receta no lo manda (el backend ignora el
      // que llegue). Los demás, como siempre.
      // Y el suelto de una caja tampoco: su costo sale de la caja y el servidor lo ignora.
      ...(costoDeLaReceta || esSuelto ? {} : { costo: costoNum }),
      stockMinimo: stockMinimo === "" ? 0 : Number(stockMinimo),
      descripcion: descripcion.trim(),
      // Un código vacío se omite en vez de mandarse como "": el índice único
      // del backend considera "" un valor, así que el segundo producto sin
      // código chocaba con un 409 que no decía qué campo lo causaba.
      ...(codBarra.trim() ? { codBarra: codBarra.trim() } : {}),
      habilitado,
      // Sólo con el ajuste prendido: apagado el campo no existe para este negocio.
      ...(usaAgregados ? { soloAgregado } : {}),
      // Viaja siempre, también vacío: es lo que permite QUITAR el ícono. Y va
      // aunque el usuario no lo haya tocado, con el valor que ya tenía, para
      // que editar el precio desde la web no borre lo elegido en la app.
      icono: icono ?? "",
      ...(categoriaId ? { categoriaId: Number(categoriaId) } : {}),
      ...(esCombo || comboDescuenta
        ? {
            componentes: componentes.map((c) => ({
              ingredienteId: c.ingredienteId,
              cantidad: c.cantidad,
            })),
          }
        : {}),
      // Sólo el COMBO manda su stock: no pasa por Movimientos, así que el
      // artículo es la única forma de decir cuántos hay hoy, al crear y al
      // editar. Un producto nace sin stock (lo que entra va por Movimientos) y
      // el backend no le toma este número.
      ...(esCombo && stockCombo != null ? { stockInicial: stockCombo } : {}),
      // El local donde queda ese stock, sólo cuando el formulario lo pidió (2+
      // locales y organización); si no, no viaja y rige lo de siempre.
      ...(esCombo && stockCombo != null && conLocalDelCombo && localComboId
        ? { almacenId: Number(localComboId) }
        : {}),
      // La venta por unidad, sólo si la persona la tocó (omitido = el servidor no la toca).
      ...(ventaSueltaInput ? { ventaSuelta: ventaSueltaInput } : {}),
      // La ficha viaja sólo donde el formulario la muestra. En otro rubro los
      // campos ni se dibujan, y mandarlos vacíos borraría lo que alguien haya
      // cargado desde una farmacia con el mismo catálogo.
      ...(conFicha
        ? {
            principioActivo,
            concentracion: concentracion.trim(),
            formaFarmaceutica: formaFarmaceutica.trim(),
            laboratorio: laboratorio.trim(),
            // Ordenado también acá, por si se guardó sin salir del campo.
            registroSanitario: limpiarRegistro(registroSanitario),
            condicionVenta,
            // Un servicio no tiene lote: con el interruptor escondido, el
            // valor de antes (un medicamento nuevo nace con lote) le pediría
            // lote y vencimiento a una toma de presión.
            manejaLote: esServicio ? false : manejaLote,
            controlado: controladoEfectivo,
          }
        : {}),
    };

    setGuardando(true);
    try {
      let platoId = producto?.id;
      if (producto) {
        // Deja de ser «Con receta»: primero se apaga la receta, mientras sigue
        // siendo un elaborado (ver `apagarReceta`).
        if (eraConReceta && !conReceta) await apagarReceta(producto.id);
        // Pasar a combo al editar va en dos PATCH: ver actualizarConCombo.
        await actualizarConCombo(
          producto,
          precioNum === undefined ? input : { ...input, precio: precioNum },
        );
      } else {
        // Al crear el precio siempre se pidió: `precioOculto` es sólo de la
        // edición. Si eso cambiara, el backend rechaza el alta sin precio (no
        // la guarda en 0).
        // El id sólo hace falta para abrir la receta: con `?.`, una respuesta
        // sin cuerpo no convierte en error un alta que se guardó.
        platoId = (await api.crearProducto({ ...input, precio: precioNum! }))?.id;
      }
      // Recién con el guardado confirmado: un laboratorio que el servidor
      // rechazó no es uno que haya que volver a sugerir.
      if (conFicha) recordarSugerencias(laboratorio.trim(), formaFarmaceutica.trim(), principios);
      // El suelto es un artículo nuevo del catálogo: la copia para vender sin señal tiene que verlo.
      if (ventaSueltaInput) void refrescarCopiaDelCatalogo();
      // Recién pasa a «Con receta» (un alta, o un elaborado que la estrena):
      // enseguida se abre el editor para armarla.
      if (conReceta && !eraConReceta && platoId != null) {
        setArmandoReceta({ platoId, tras: "lista" });
        return;
      }
      onGuardado();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setGuardando(false);
    }
  }

  // Con una receta guardada desde acá, la lista tiene que volver a pedirse
  // aunque el formulario se cierre sin guardar (el costo del plato cambió).
  const cerrarFormulario = recetaGuardada ? onGuardado : onClose;

  // Con algo cargado, cerrar (Cancelar, la X, Escape, el atrás) pregunta primero.
  // Un alta que ya pasó al editor de la receta quedó guardada: ahí no hay qué perder.
  const conCambios = huella !== puntoDePartida.current && armandoReceta?.tras !== "lista";
  useAtrasConCambios(conCambios && !guardando, cerrar);
  useAvisoAlCerrar(conCambios);
  function cerrar() {
    if (guardando || saliendo) return;
    if (conCambios) return setSaliendo(true);
    cerrarFormulario();
  }

  if (armandoReceta) {
    const { platoId, tras } = armandoReceta;
    const volver = () => {
      setArmandoReceta(null);
      setVolvioDeReceta(true);
    };
    return (
      <EditorReceta
        platoId={platoId}
        platos={productos.filter((p) => p.conReceta && p.id !== platoId).map((p) => ({ id: p.id, nombre: p.nombre }))}
        continua="adelante"
        onClose={tras === "lista" ? onGuardado : volver}
        onGuardada={(r) => {
          // Después de un alta, o si el editor lo volvió a Elaborado, el
          // formulario ya no tiene nada que decir: a la lista.
          if (tras === "lista" || !r.conReceta) return onGuardado();
          setCostoDeReceta(r.costo);
          setCostoAMano(r.costoAMano === true);
          // Quedó sólo con empaques: el campo arranca con lo que dice la ficha.
          if (r.costoAMano) setCosto(costoParaCampo(r.costoFicha));
          setRecetaGuardada(true);
          volver();
        }}
      />
    );
  }

  return (
    <>
    <Modal
      abierto
      titulo={`${esEdicion ? "Editar" : "Nuevo"} ${termino(rubro, "articulo", vocabulario)}`}
      cerrarAlClicAfuera={false}
      // Vuelve del editor de la receta, que ocupó su lugar: entra de costado.
      continua={volvioDeReceta ? "atras" : undefined}
      subtitulo={
        esEdicion
          ? producto.nombre
          : conFicha
            ? "Datos generales y ficha farmacéutica"
            : "Cargá los datos del producto"
      }
      onClose={cerrar}
      /* Más ancho SÓLO en farmacia: acá el formulario son dos bloques con
         catorce campos, y a 512 px las columnas quedan tan angostas que
         "Registro sanitario" no entra en su propia etiqueta. El de los demás
         rubros tiene la mitad de campos y se queda como estaba. */
      ancho={conFicha ? "max-w-2xl" : undefined}
      acciones={
        <>
          <Boton variante="ghost" onClick={cerrar}>
            Cancelar
          </Boton>
          <Boton icono="save" onClick={guardar} disabled={guardando}>
            {guardando
              ? "Guardando…"
              : conFicha
                ? `Guardar ${termino(rubro, "articulo", vocabulario)}`
                : conReceta && !eraConReceta
                  ? "Guardar y armar la receta"
                  : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        {producto?.sueltoDe && (
          <Nota>
            Es la venta suelta de <strong>{producto.sueltoDe.nombre}</strong> (trae {fmtCantidad(producto.sueltoDe.contenido)}). El
            costo sale de la caja.
          </Nota>
        )}
        {conFicha ? (
          // En una farmacia el nombre comercial y la concentración se leen
          // juntos —"Paracetamol" a secas no identifica nada— y la descripción
          // libre no va acá: en la ficha de abajo es «Para qué sirve» (12-nov),
          // que es lo único que una farmacia escribe en ese campo.
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo label="Nombre comercial">
              <Input
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                // Con el dedo no: el teclado taparía el formulario (como el de siempre, abajo).
                autoFocus={enfocaSolo()}
                maxLength={200}
              />
            </Campo>
            <Campo label="Concentración">
              <Input
                value={concentracion}
                onChange={(e) => setConcentracion(e.target.value)}
                placeholder="500 mg"
              />
            </Campo>
          </div>
        ) : (
          <>
            <Campo label="Nombre">
              {/* En la PC el foco va al nombre; con el dedo no (2-dic): subía el teclado y tapaba el formulario. */}
              <Input value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus={enfocaSolo()} />
            </Campo>

            <Campo label="Descripción">
              <Input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
            </Campo>
          </>
        )}

        {conFicha && <Titulo>Datos de venta e inventario</Titulo>}

        {/* Tres columnas en farmacia y dos en el resto: el formulario del rubro
            ya es largo (le sigue la ficha farmacéutica entera) y "qué es y a
            cuánto sale" es una sola decisión. Los campos son los MISMOS: lo
            único que cambia es cómo se acomodan. */}
        <div className={`grid gap-3 ${conFicha ? "sm:grid-cols-3" : ""}`}>
          <Campo
            label="Tipo"
            hint={
              conReceta
                ? "Con receta: al venderlo descuenta sus insumos y el sistema le calcula el costo."
                : produccion
                ? "Lo preparás en el local. Lleva stock: lo sumás en «Cargar producción», no en Movimientos."
                : esSuelto
                ? "Es el suelto de una caja: no se le cambia el tipo."
                : producto?.suelto?.activo
                ? "Tiene venta suelta: apagala primero para cambiarle el tipo."
                : comboDescuenta
                ? "Se vende a un precio y descuenta del stock de lo que lleva. Si falta alguno, el combo sale Agotado."
                :// Decía "El combo descuenta los ingredientes de su receta al
                  // venderse", y no es así desde el 25-ago (BUG-catalogo-1).
                  esCombo
                ? "Tiene su propio stock: los combos que armás. La receta es lo que lleva; venderlo no descuenta los ingredientes."
                : conStock
                  ? conFicha
                    ? "Se le lleva stock en las sucursales."
                    : "Se le lleva stock en los almacenes."
                  : conFicha
                    ? // "Se prepara al vender" es de una cocina.
                      "Inyectable aplicado, toma de presión, curación: se cobra sin stock."
                    : "Se prepara al vender: no lleva stock propio."
            }
          >
            <Select
              value={valorDelTipo({ tipo, conReceta, produccion, comboDescuenta })}
              disabled={esSuelto || producto?.suelto?.activo === true}
              onChange={(e) => {
                // «Combo» en un rubro con combo que descuenta tiene su propio formulario: se pasa
                // con lo ya escrito (el nombre no se pierde).
                if (irACombo && e.target.value === TIPO_COMBO_DESCUENTA) {
                  irACombo({
                    nombre,
                    descripcion,
                    codBarra,
                    categoriaId,
                    ...(icono ? { icono } : {}),
                  });
                  return;
                }
                // «Con receta» es un elaborado con su receta: por debajo, SERVICIO.
                // «Producción» es un producto con stock y la marca: ALMACENABLE.
                // «Combo» (pastelería) es un elaborado con la marca de descontar lo que lleva.
                const t = aplicarTipo(e.target.value);
                setConRecetaElegido(t.conReceta);
                setProduccion(t.produccion);
                setComboDescuenta(t.comboDescuenta);
                setTipo(t.tipo);
              }}
            >
              {tiposDisponibles.flatMap((t) => [
                <option key={t} value={t}>
                  {etiquetaTipo(t, rubro)}
                </option>,
                ...(recetasOn && t === "SERVICIO"
                  ? [
                      <option key="RECETA" value="RECETA">
                        {TIPO_RECETA.label}
                      </option>,
                    ]
                  : []),
                ...(t === "SERVICIO" && irACombo
                  ? [
                      <option key={TIPO_COMBO_DESCUENTA} value={TIPO_COMBO_DESCUENTA}>
                        {TIPO_COMBO_DESC.label}
                      </option>,
                    ]
                  : []),
                ...(t === "SERVICIO" && conProduccion
                  ? [
                      <option key="PRODUCCION" value="PRODUCCION">
                        {TIPO_PRODUCCION.label}
                      </option>,
                      <option key={TIPO_COMBO_DESCUENTA} value={TIPO_COMBO_DESCUENTA}>
                        {TIPO_COMBO_DESC.label}
                      </option>,
                    ]
                  : []),
              ])}
            </Select>
          </Campo>

          {conFicha && (
            <>
              {/* Sin precio a la vista no hay campo: lo que se escribiera ahí
                  el backend lo tira (ver `precioOculto`). */}
              {!precioOculto && (
                <Campo label="Precio de venta *" hint={avisoPrecioDeLocal}>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={precio}
                    onChange={(e) => setPrecio(e.target.value)}
                  />
                </Campo>
              )}
              <Campo label="Costo">
                <Input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={costo}
                  onChange={(e) => setCosto(e.target.value)}
                />
              </Campo>
            </>
          )}
        </div>

        {!conFicha && (
          <div className="grid gap-3 sm:grid-cols-2">
            {porTamano && <PrecioPorTamano tabla={porTamano} />}
            {/* Ver `precioOculto`: sin precio a la vista no hay campo. */}
            {!precioOculto && !porTamano && (
              <Campo label="Precio de venta *" hint={avisoPrecioDeLocal}>
                <Input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={precio}
                  onChange={(e) => setPrecio(e.target.value)}
                />
              </Campo>
            )}
            {costoDeLaReceta ? (
              // No se escribe: lo calcula la receta (si quien edita ve los costos).
              <CostoDeLaReceta
                costo={costoDeReceta ?? (eraConReceta ? producto?.costo : null)}
                armada={eraConReceta || recetaGuardada}
              />
            ) : (
              <Campo
                label="Costo"
                hint={
                  esSuelto
                    ? "Es el de la caja repartido: se actualiza solo."
                    : conReceta
                      ? "La receta sólo tiene empaques: el costo del plato lo cargás acá."
                      : undefined
                }
              >
                <Input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={costo}
                  disabled={esSuelto}
                  onChange={(e) => setCosto(e.target.value)}
                />
              </Campo>
            )}
          </div>
        )}

        {/* «También lo vendo suelto» (15-dic): debajo de los precios, donde se decide cuánto cuesta. */}
        {muestraVentaSuelta && (
          <BloqueVentaSuelta
            estado={ventaSuelta}
            onChange={setVentaSuelta}
            nombreCaja={nombre}
            precioCaja={precioCaja}
            costoCaja={costoCaja}
          />
        )}

        <div className={`grid gap-3 ${conFicha && conStock ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          <Campo label="Categoría">
            <Select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
              <option value="">Sin categoría</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </Select>
          </Campo>
          <Campo label={conFicha ? "Unidad" : "Unidad de medida"}>
            <Select value={unidadId} onChange={(e) => setUnidadId(e.target.value)}>
              <option value="">Elegí una</option>
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre}
                </option>
              ))}
            </Select>
          </Campo>
          {conFicha && conStock && (
            <Campo label="Stock mínimo" hint="Avisa cuando baje de acá">
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                value={stockMinimo}
                onChange={(e) => setStockMinimo(e.target.value)}
              />
            </Campo>
          )}
        </div>

        {conStock && (
          <div className={`grid gap-3 ${conFicha ? "" : "sm:grid-cols-2"}`}>
            {!conFicha && (
              <Campo label="Stock mínimo" hint="Avisa cuando baje de acá">
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={stockMinimo}
                  onChange={(e) => setStockMinimo(e.target.value)}
                />
              </Campo>
            )}
            {/* Sólo el combo fija su stock acá. Un producto nace sin stock y lo
                que entra va por Movimientos: así lo hace el backend desde el
                28-ago ("Crear un artículo ya no genera un movimiento") y así lo
                hace la app. El "Stock inicial" que se ofrecía para un producto
                se tiraba sin avisar: el artículo quedaba agotado. */}
            {esCombo ? (
              // Obligatorio (INV-02): ver `guardar`. Al editar un combo en 0
              // el campo arranca vacío a propósito, así que hay que escribir
              // el 0: un 0 heredado no es un valor que alguien eligió.
              <>
                {conLocalDelCombo && (
                  <Campo label="¿En qué local cargás el stock del combo?">
                    <Select
                      value={localComboId}
                      onChange={(e) => {
                        setLocalComboElegido(e.target.value);
                        // El número escrito era de OTRO local: se vuelve a lo guardado.
                        setStockEscrito(null);
                      }}
                    >
                      {suc.sucursales.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nombre}
                        </option>
                      ))}
                    </Select>
                  </Campo>
                )}
                <Campo label="Stock del combo *" hint="Cuántos combos tenés para vender (0 si hoy no hay)">
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    value={stockInicial}
                    onChange={(e) => setStockInicial(e.target.value)}
                  />
                </Campo>
              </>
            ) : (
              !esEdicion &&
              !produccion && (
                <p className="self-end rounded-xl bg-muted px-3.5 py-2.5 text-xs text-texto-3">
                  {conFicha
                    ? conLotes
                      ? "El stock entra después, con un Ingreso de mercadería: ahí van el lote y el vencimiento."
                      : "El stock entra después, con un Ingreso de mercadería."
                    : "El stock entra después, con una entrada en Movimientos."}
                </p>
              )
            )}
          </div>
        )}

        {!conFicha && (
          <Campo label="Código de barras">
            <Input value={codBarra} onChange={(e) => setCodBarra(e.target.value)} />
          </Campo>
        )}

        {conFicha && (
          <>
            <Titulo>Ficha farmacéutica</Titulo>
            <p className="-mt-2 text-xs text-texto-3">
              Todo opcional: un pañal o una mamadera no la necesitan.
            </p>

            <CampoPrincipios
              etiqueta="Principio activo"
              ayuda="La droga: por acá lo buscan. Si lleva más de una, agregalas todas."
              valor={principios}
              onChange={setPrincipios}
              sugerencias={sugerencias.principios}
              placeholder="Paracetamol"
            />

            {/* En farmacia la descripción libre no se muestra (ver arriba), y
                ésta es la que sí sirve en el mostrador: qué se le dice al
                cliente. Guarda en `descripcion`, que el buscador del servidor
                ya lee: "fiebre" encuentra el paracetamol. */}
            <Campo label="Para qué sirve" hint="Indicaciones o acción terapéutica. Opcional.">
              <textarea
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                rows={2}
                maxLength={500}
                placeholder="Analgésico y antifebril: dolor de cabeza, fiebre, dolor muscular"
                className="w-full resize-y rounded-xl border border-borde bg-white px-3.5 py-2.5 text-sm text-texto outline-none transition-colors placeholder:text-texto-4 focus:border-primary focus:ring-2 focus:ring-primary-100"
              />
            </Campo>

            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Forma farmacéutica">
                <CampoSugerido
                  valor={formaFarmaceutica}
                  onChange={setFormaFarmaceutica}
                  sugerencias={sugerencias.formas}
                  etiquetaLista="Formas farmacéuticas"
                  placeholder="Comprimido"
                  maxLength={60}
                />
              </Campo>
              <Campo label="Laboratorio">
                <CampoSugerido
                  valor={laboratorio}
                  onChange={setLaboratorio}
                  sugerencias={sugerencias.laboratorios}
                  etiquetaLista="Laboratorios"
                  placeholder="BAGÓ"
                  maxLength={120}
                />
              </Campo>
            </div>

            {/* Los dos códigos del envase, juntos. */}
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo
                label="Registro sanitario"
                // El aviso reemplaza la ayuda: dos renglones, uno gris y otro
                // ámbar, debajo de un campo angosto no se leen.
                hint={avisoRegistro ? undefined : "El código de AGEMED del envase"}
              >
                <Input
                  value={registroSanitario}
                  onChange={(e) => setRegistroSanitario(e.target.value)}
                  onFocus={() => setEscribiendoRegistro(true)}
                  onBlur={(e) => {
                    setEscribiendoRegistro(false);
                    setRegistroSanitario(limpiarRegistro(e.target.value));
                  }}
                  placeholder="NN-12345/2024"
                  maxLength={60}
                  autoComplete="off"
                />
                {avisoRegistro && (
                  <span className="mt-1 block text-xs text-warning-text">
                    No tiene la forma de un registro de AGEMED: NN-12345/2024 (nacional) o
                    II-12345/2024 (importado). Se guarda igual; revisalo contra el envase.
                  </span>
                )}
              </Campo>
              <Campo label="Código de barras">
                <div className="flex gap-2">
                  <Input
                    value={codBarra}
                    onChange={(e) => setCodBarra(e.target.value)}
                    className="flex-1"
                  />
                  {/* No pide cámara ni permisos: devuelve el foco al campo. El
                      lector USB del mostrador escribe como un teclado, así que
                      "escanear" es literalmente eso. Ver `CampoBusqueda`. */}
                  <Boton
                    variante="ghost"
                    icono="barcode"
                    type="button"
                    onClick={(e) => {
                      const campo = (e.currentTarget.previousElementSibling ??
                        null) as HTMLInputElement | null;
                      campo?.focus();
                    }}
                  >
                    Escanear
                  </Boton>
                </div>
              </Campo>
            </div>

            {/* Cuatro chips y no un desplegable: son cuatro, se leen de un
                vistazo y el color ya significa algo en el resto de la app. Con
                un select hay que abrirlo para saber qué está elegido. */}
            <div>
              <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">
                Condición de venta
              </span>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(CONDICIONES) as CondicionVenta[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCondicionVenta(c)}
                    aria-pressed={condicionVenta === c}
                    className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                      condicionVenta === c
                        ? "bg-primary-boton text-white"
                        : "border border-borde bg-white text-texto-2 hover:bg-muted"
                    }`}
                  >
                    {CONDICIONES[c].corto}
                  </button>
                ))}
              </div>
              {/* Qué cambia de verdad al elegir cada uno: sin esto eran cuatro
                  palabras parecidas y nadie sabía cuál pedía la receta. */}
              <p aria-live="polite" className="mt-2 flex items-start gap-1.5 text-xs text-texto-3">
                <span className="mt-px shrink-0 text-texto-4">
                  <Icon name="info" size={14} />
                </span>
                <span>{queHaceLaCondicion(condicionVenta, controlado)}</span>
              </p>
            </div>

            <div className={`grid gap-3 ${muestraLote ? "sm:grid-cols-2" : ""}`}>
              {muestraLote && (
                <Interruptor
                  titulo="Maneja lote y vencimiento"
                  ayuda="Pide lote y fecha al ingresar"
                  activo={manejaLote}
                  onChange={setManejaLote}
                />
              )}
              <Interruptor
                titulo="Medicamento controlado"
                ayuda={
                  condicionVenta === "RECETA_VALORADA"
                    ? "Ya va al libro de estupefacientes por la receta valorada"
                    : condicionVenta === "RECETA_ARCHIVADA"
                      ? "Ya va al libro de psicotrópicos por la receta archivada"
                      : "Psicotrópico o estupefaciente: va al libro"
                }
                activo={controladoEfectivo}
                onChange={setControlado}
                peligroso
                bloqueado={controladoFijo}
              />
            </div>
          </>
        )}

        {/* El ícono no se ofrece en una farmacia: su punto de venta entra por
            el buscador y no por una grilla, así que ese dibujo no se ve en
            ningún lado y elegirlo sería trabajo para nada. El valor que ya
            tuviera igual viaja en el guardado, para no pisar lo que alguien
            haya elegido desde otro rubro o desde la app. */}
        {!conFicha && (
          <Campo
            label="Ícono"
            hint="Es lo que ve el cajero en el punto de venta. Sin ícono se muestran las iniciales."
          >
            <button
              type="button"
              onClick={() => setEligiendoIcono(true)}
              className="flex w-full items-center gap-3 rounded-xl border border-borde bg-white p-2.5 text-left hover:bg-muted"
            >
              <IconoProducto
                nombre={nombre || "?"}
                icono={icono}
                categoria={categorias.find((c) => String(c.id) === categoriaId)?.nombre}
                size={44}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-texto">
                  {iconoPorLlave(icono)?.etiqueta ?? "Sin ícono"}
                </span>
                <span className="block text-xs text-texto-3">
                  {icono ? "Tocá para cambiarlo" : "Tocá para elegir"}
                </span>
              </span>
              <Icon name="chevronRight" size={18} />
            </button>
          </Campo>
        )}

        {eligiendoIcono && (
          <SelectorIcono
            actual={icono}
            rubro={rubro}
            onElegir={(llave) => {
              setIcono(llave);
              setEligiendoIcono(false);
            }}
            onCerrar={() => setEligiendoIcono(false)}
            // Borró en «Mis íconos» el que tenía puesto: queda sin ícono, como
            // los demás productos que lo usaban.
            onIconoBorrado={(llave) => {
              setIcono((puesto) => (puesto === llave ? null : puesto));
              onIconoBorrado?.();
            }}
          />
        )}

        {/* La receta del plato (recetas prendidas): lo que lleva y el botón
            que abre el editor, que ocupa el lugar de este formulario. */}
        {conReceta && (
          <BloqueReceta
            platoId={eraConReceta && producto ? producto.id : null}
            onArmar={
              eraConReceta && producto
                ? () => setArmandoReceta({ platoId: producto.id, tras: "formulario" })
                : undefined
            }
          />
        )}

        {(esCombo || comboDescuenta) && (
          <div className="rounded-xl border border-borde p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-[13px] font-bold text-texto">{comboDescuenta ? "¿Qué lleva?" : "Receta del combo"}</h4>
              <span className="text-xs text-texto-3">
                {comboDescuenta
                  ? `${componentes.length} ${componentes.length === 1 ? "artículo" : "artículos"}`
                  : `${componentes.length} ${componentes.length === 1 ? "ingrediente" : "ingredientes"}`}
              </span>
            </div>
            {comboDescuenta && (
              <p className="mb-2 text-[12px] text-texto-3">
                Al venderlo descuenta del stock de lo que lleva. Si falta alguno, el combo sale Agotado.
              </p>
            )}

            {componentes.length === 0 ? (
              <p className="py-2 text-[13px] text-texto-3">
                {comboDescuenta ? "Agregá los artículos que lleva este combo." : "Agregá los productos que lleva este combo."}
              </p>
            ) : (
              <ul className="mb-3 space-y-2">
                {componentes.map((c, i) => (
                  <li key={c.ingredienteId} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-[13px] text-texto">
                      {c.nombre}
                    </span>
                    {/* El ancho va en el contenedor: el Input trae w-full y, a 360 px, le
                        ganaba al w-24 y se comía el nombre del ingrediente. */}
                    <div className="w-24 shrink-0">
                      <Input
                        type="number"
                        // Un combo que descuenta lleva unidades enteras (3 empanadas).
                        inputMode={comboDescuenta ? "numeric" : "decimal"}
                        step={comboDescuenta ? "1" : "0.001"}
                        min={comboDescuenta ? "1" : "0.001"}
                        value={String(c.cantidad)}
                        onChange={(e) =>
                          setComponentes((cs) =>
                            cs.map((x, j) =>
                              j === i ? { ...x, cantidad: Number(e.target.value) } : x,
                            ),
                          )
                        }
                      />
                    </div>
                    <button
                      onClick={() => setComponentes((cs) => cs.filter((_, j) => j !== i))}
                      aria-label={`Quitar ${c.nombre}`}
                      className="rounded-lg p-1.5 text-danger-text hover:bg-danger-bg"
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <Select
              value=""
              onChange={(e) => e.target.value && agregarComponente(Number(e.target.value))}
            >
              <option value="">{comboDescuenta ? "+ Agregar artículo…" : "+ Agregar ingrediente…"}</option>
              {candidatos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </Select>
          </div>
        )}

        <label className="flex items-center gap-2.5">
          <input
            type="checkbox"
            checked={habilitado}
            onChange={(e) => setHabilitado(e.target.checked)}
            className="h-4 w-4 rounded border-borde accent-primary"
          />
          <span className="text-sm text-texto-2">
            Habilitado
            <span className="ml-1 text-texto-4">— si no, no aparece en el punto de venta</span>
          </span>
        </label>

        {usaAgregados && (
          <label className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={soloAgregado}
              onChange={(e) => setSoloAgregado(e.target.checked)}
              className="h-4 w-4 shrink-0 rounded border-borde accent-primary"
            />
            <span className="text-sm text-texto-2">
              Sólo como agregado
              <span className="ml-1 text-texto-4">— es un topping: no sale suelto en el punto de venta ni en la carta</span>
            </span>
          </label>
        )}

        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
    <Confirmar
      abierto={saliendo}
      titulo="Salir sin guardar"
      texto="Cargaste datos que todavía no guardaste. Si salís ahora, se pierden."
      etiquetaOk="Salir sin guardar"
      onCancel={() => setSaliendo(false)}
      onOk={() => {
        setSaliendo(false);
        cerrarFormulario();
      }}
    />
    </>
  );
}
