import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Buscador } from "../../../components/filtros";
import { Icon } from "../../../components/Icon";
import { Boton, Confirmar, ErrorMsg, Input, Modal } from "../../../components/ui";
import { fmtMoney } from "../../../lib/format";
import { apiRecetas } from "../../../lib/recetas/api";
import { costoCantidad, costoRenglon, loQueDeja } from "../../../lib/recetas/calculo";
import { recetasDe } from "../../../lib/recetas/donde";
import { cantidadValida, unidadInicial } from "../../../lib/recetas/medida";
import type { UnidadMedidaRenglon } from "../../../lib/recetas/medida";
import {
  MAX_PLATOS,
  PARTES,
  alternarPuro,
  armarFilas,
  cambiados,
  cambiarUnidadDeFila,
  claveFila,
  costoLlevarDelPlato,
  cuentaDelPlato,
  cuerpoDe,
  escribirCelda,
  filaNueva,
  insumosDePlanilla,
  porcionesValidas,
  problemasDe,
  puroDeFila,
} from "../../../lib/recetas/planilla";
import type { FilaPlanilla, InsumoDePlanilla } from "../../../lib/recetas/planilla";
import type { GrupoReceta, InsumoReceta, RecetaPlato } from "../../../lib/recetas/tipos";
import { contiene } from "../../../lib/texto";
import { useAuth } from "../../../store/AuthContext";
import { Agregar } from "./Agregar";
import { SelectorUnidad } from "./Medida";
import {
  SACALO,
  ayudaPuro,
  esDePresas,
  queEsLaPorcion,
  reglaDeCantidad,
  textoGuardadoParcial,
  textoGuardarRecetas,
  textoProblema,
  textoPuroDeFila,
} from "./textos";

/**
 * «Planilla de recetas» (CONTRATO-planilla-recetas, 28-nov): la receta de
 * varios platos a la vez, como la planilla de costos en papel que trae el dueño
 * al abrir un restaurante. Los platos arriba (los tamaños de un mismo plato),
 * los insumos al costado, cuántas porciones lleva cada uno y lo que cuesta cada
 * plato al pie. Sirve a cualquier cocina: las presas sólo aparecen si el
 * negocio cargó un pollo entero o si una receta ya las trae.
 *
 * Dos pasos en la misma hoja: elegir los platos (hasta 8) y la planilla. Nada se
 * guarda hasta «Guardar», y se guarda sólo el plato que cambió, con un `PUT` por
 * plato, uno detrás de otro. Toda la lógica vive en `lib/recetas/planilla.ts`;
 * acá sólo se dibuja.
 *
 * El costo y lo que deja, sólo para quien tiene `costos.ver` (el criterio del
 * editor: las recetas llegan sin plata). Sin él, la planilla sirve igual para
 * cargar las porciones.
 *
 * En el teléfono la tabla se desliza de costado dentro de su caja, con la
 * columna del insumo fija; esa caja lleva `data-sin-arrastre` para que el dedo
 * sobre la tabla nunca arrastre la hoja (`useHojaArrastrable`).
 *
 * Cada fila tiene su unidad (29-nov, CONTRATO-produccion-mermas §2.3): el
 * selector debajo del nombre del insumo («en porciones», «en gramos», «en
 * kg»…) vale para todas sus celdas, y cambiarlo las convierte. Las presas van
 * siempre en presas.
 */

/** Un plato que se puede sumar a la planilla. */
export interface PlatoDePlanilla {
  id: number;
  nombre: string;
  /** Ya es «Con receta»: van primero; los que todavía no, después y con su marca. */
  conReceta: boolean;
}

/** Lo que se trajo al abrir la planilla. */
interface Cargado {
  insumos: InsumoReceta[];
  /** Cada plato, en el orden de las columnas: lo que se trajo o lo que devolvió su `PUT`. Contra esto se mide qué cambió. */
  recetas: RecetaPlato[];
}

/** Los MISMOS nombres de la pantalla de la receta. */
const TITULO_PARTE: Record<GrupoReceta, string> = {
  FIJO: "Lo que lleva siempre",
  GUARNICION: "Guarnición o ingredientes que se pueden quitar",
  PRESA: "Presas",
  LLEVAR: "Sólo para llevar",
};
/** Con más platos que éstos aparece «Buscar plato». */
const CON_BUSCADOR = 12;
/** «Cargar un insumo nuevo» lleva a la lista de Insumos. */
const RUTA_INSUMOS = "/inventario/insumos";
const SALIR = "Tenés cambios en las recetas que todavía no guardaste. Si salís ahora, se pierden.";
/**
 * La columna del insumo: fija a la izquierda y opaca, con el mismo ancho en
 * todas sus celdas. La caja de la tabla corre su scroll ese mismo ancho
 * (`scroll-pl-*`): un campo que se enfoca no queda tapado por esta columna.
 */
const ANCHO_INSUMO = "sticky left-0 w-40 min-w-40 border-r border-r-borde sm:w-56 sm:min-w-56";
const COLUMNA_INSUMO = `${ANCHO_INSUMO} z-[1]`;
/**
 * Los nombres de los platos quedan fijos arriba mientras se baja por la planilla
 * (sin ellos, a la tercera fila ya no se sabe qué columna es cuál). La caja de
 * la tabla tiene su propio alto y scrollea adentro, también en el teléfono
 * desde el 2-dic (ahí casi todo el alto de la hoja: no es una ventana de dos
 * filas). La esquina va por encima de las dos: es fija para los dos lados.
 */
const FIJO_ARRIBA = "sticky top-0 z-[2]";
/**
 * En el teléfono cada plato ocupa todo lo que queda al lado del insumo (el ancho
 * de la caja menos los 10rem de esa columna) y al deslizar encastra justo ahí:
 * a 360 px la segunda columna quedaba cortada en el borde. Desde 640 px, como
 * siempre.
 */
const COLUMNA_PLATO_TELEFONO = "max-sm:w-[calc(100cqw-10rem)] max-sm:min-w-[calc(100cqw-10rem)] max-sm:snap-start";
const ESQUINA = `${ANCHO_INSUMO} top-0 z-[3]`;

export default function PlanillaRecetas({
  platos,
  sucursalId,
  onClose,
  onGuardadas,
}: {
  /** Los platos del tablero: con receta y sin receta. */
  platos: PlatoDePlanilla[];
  /** De qué local sale lo que se trae; sin él, el criterio de siempre del backend. */
  sucursalId?: number | null;
  /** Se cerró sin terminar de guardar. Con `huboGuardadas`, alguno se guardó antes de una falla: hay que recargar. */
  onClose: (huboGuardadas: boolean) => void;
  /** Se guardó todo lo que cambió: los nombres de los platos guardados, en el orden en que se guardaron. */
  onGuardadas: (nombres: string[]) => void;
}) {
  const { negocio, puede } = useAuth();
  // De fábrica, «puro» descuenta doble porción (CONTRATO-recetas-plato §1.1).
  const puroDoble = recetasDe(negocio)?.puroDoble !== false;
  const navigate = useNavigate();

  const [elegidos, setElegidos] = useState<number[]>([]);
  const [cargando, setCargando] = useState(false);
  const [errorCarga, setErrorCarga] = useState("");
  const [cargado, setCargado] = useState<Cargado | null>(null);
  /** Volvió a elegir los platos («Cambiar platos»): la hoja entra desde la izquierda. */
  const [volvio, setVolvio] = useState(false);
  const [filas, setFilas] = useState<FilaPlanilla[]>([]);
  const [agregandoEn, setAgregandoEn] = useState<GrupoReceta | null>(null);
  const [guardando, setGuardando] = useState(false);
  // El doble toque: el segundo llega antes de que se vea «Guardando…».
  const enVuelo = useRef(false);
  /** El error de cada plato que no se pudo guardar, por su id. */
  const [fallas, setFallas] = useState<Record<number, string>>({});
  const [parcial, setParcial] = useState("");
  /** Lo que ya se guardó en esta planilla (de una vez anterior que falló a medias). */
  const [guardadas, setGuardadas] = useState<string[]>([]);
  /** Lo que se quería hacer con cambios sin guardar: espera el «Salir sin guardar». */
  const [saliendo, setSaliendo] = useState<(() => void) | null>(null);

  const recetas = cargado?.recetas ?? [];
  const insumos = useMemo(() => insumosDePlanilla(cargado?.insumos ?? [], cargado?.recetas ?? []), [cargado]);
  const porGuardar = cambiados(filas, recetas);
  const hayCambios = porGuardar.length > 0;
  // Por cantidad alcanza con que el insumo siga vigente; por porciones, además, con su rinde.
  const problemas = problemasDe(filas, recetas, (id, porCantidad) =>
    porCantidad ? insumos.get(id)?.enLista === true : insumos.get(id)?.vigente === true,
  );
  // Sin `costos.ver` las recetas llegan sin plata: no se dibuja ninguna cifra.
  const veCostos = recetas.length > 0 && recetas.every((r) => r.costo != null);
  // Las presas, sólo si el negocio cargó un pollo que las sirva o si una receta ya
  // las trae: una hamburguesería no ve nada de presas.
  const conPresas =
    filas.some((f) => f.grupo === "PRESA") ||
    recetas.some((r) => r.lineas.some((l) => l.grupo === "PRESA")) ||
    (cargado?.insumos ?? []).some(esDePresas);
  const partes = PARTES.filter((g) => g !== "PRESA" || conPresas);
  const nombrePlato = (platoId: number) => recetas.find((r) => r.platoId === platoId)?.nombre ?? "";

  /** Lo que pierde lo escrito (cerrar, cambiar los platos, ir a Insumos): con cambios sin guardar, primero pregunta. */
  function sinPerder(accion: () => void) {
    if (hayCambios) setSaliendo(() => accion);
    else accion();
  }

  // La X, «Cancelar» y Escape. Con el «Salir sin guardar» abierto, Escape es de él.
  function cerrar() {
    if (guardando || saliendo) return;
    sinPerder(() => onClose(guardadas.length > 0));
  }

  function alternarPlato(id: number) {
    setErrorCarga("");
    setElegidos((es) => (es.includes(id) ? es.filter((x) => x !== id) : es.length >= MAX_PLATOS ? es : [...es, id]));
  }

  async function verPlanilla() {
    if (cargando || !elegidos.length) return;
    const ids = elegidos;
    setCargando(true);
    setErrorCarga("");
    try {
      const [lista, deCadaUno] = await Promise.all([
        apiRecetas.insumos(),
        Promise.all(ids.map((id) => apiRecetas.receta(id, sucursalId))),
      ]);
      setCargado({ insumos: lista, recetas: deCadaUno });
      setFilas(armarFilas(deCadaUno));
      setAgregandoEn(null);
      setFallas({});
      setParcial("");
    } catch (e) {
      setErrorCarga(e instanceof Error ? e.message : "No se pudo traer la planilla.");
    } finally {
      setCargando(false);
    }
  }

  function cambiarPlatos() {
    if (guardando) return;
    sinPerder(() => {
      setCargado(null);
      setFilas([]);
      setAgregandoEn(null);
      setFallas({});
      setParcial("");
      setVolvio(true);
    });
  }

  const cambiarFila = (clave: string, cambio: (f: FilaPlanilla) => FilaPlanilla) =>
    setFilas((fs) => fs.map((f) => (claveFila(f) === clave ? cambio(f) : f)));
  const quitarFila = (clave: string) => setFilas((fs) => fs.filter((f) => claveFila(f) !== clave));
  // Con rinde entra por porciones; sin rinde, en su unidad exacta. Las presas, en presas.
  const agregarFila = (i: InsumoReceta, grupo: GrupoReceta) =>
    setFilas((fs) => [...fs, filaNueva(i.id, grupo, grupo === "PRESA" ? "PORCION" : unidadInicial(i))]);
  /** Los que se pueden sumar a una parte: no los que ya son fila de ESA parte; en Presas, sólo los pollos. */
  const opcionesDe = (g: GrupoReceta) =>
    (cargado?.insumos ?? []).filter(
      (i) => (g === "PRESA") === esDePresas(i) && !filas.some((f) => f.grupo === g && f.insumoId === i.id),
    );
  const cargarNuevo = puede("insumos") ? () => sinPerder(() => navigate(RUTA_INSUMOS)) : undefined;

  async function guardar() {
    if (enVuelo.current || !cargado || problemas.length > 0 || !porGuardar.length) return;
    enVuelo.current = true;
    setGuardando(true);
    setFallas({});
    setParcial("");
    const lista = porGuardar;
    const foto = filas;
    const nuevas: RecetaPlato[] = [];
    const errores: Record<number, string> = {};
    // Uno detrás de otro, no en paralelo. Si uno falla, los demás se intentan igual.
    for (const r of lista) {
      try {
        nuevas.push(await apiRecetas.guardar(r.platoId, cuerpoDe(foto, r)));
      } catch (e) {
        errores[r.platoId] = e instanceof Error ? e.message : "No se pudo guardar la receta.";
      }
    }
    enVuelo.current = false;
    setGuardando(false);
    const nombres = [...guardadas, ...nuevas.map((n) => n.nombre)];
    if (nuevas.length === lista.length) {
      onGuardadas(nombres);
      return;
    }
    // Lo que se guardó queda guardado: su columna se mide contra lo que devolvió el PUT.
    setGuardadas(nombres);
    setCargado((c) => c && { ...c, recetas: c.recetas.map((x) => nuevas.find((n) => n.platoId === x.platoId) ?? x) });
    setFallas(errores);
    setParcial(textoGuardadoParcial(nuevas.length, lista.length));
  }

  const columnas = recetas.length + 1;

  return (
    <>
      <Modal
        key={cargado ? "planilla" : "elegir"}
        abierto
        titulo="Planilla de recetas"
        subtitulo="Varios platos juntos: los platos arriba y los insumos al costado."
        ancho="max-w-6xl"
        cerrarAlClicAfuera={false}
        continua={cargado ? "adelante" : volvio ? "atras" : undefined}
        onClose={cerrar}
        acciones={
          cargado ? (
            <>
              <p className="basis-full text-[13px] text-texto-3">
                Al guardar, los platos que cambiaste quedan «Con receta»: su costo sale de acá.
              </p>
              {parcial && (
                <p role="alert" className="basis-full text-[13px] font-semibold text-danger-text">
                  {parcial}
                </p>
              )}
              <Boton variante="ghost" className="min-h-11" onClick={cerrar} disabled={guardando}>
                Cancelar
              </Boton>
              <Boton
                icono="save"
                className="min-h-11"
                onClick={() => void guardar()}
                disabled={guardando || !hayCambios || problemas.length > 0}
              >
                {guardando ? "Guardando…" : textoGuardarRecetas(porGuardar.length)}
              </Boton>
            </>
          ) : (
            <>
              <Boton variante="ghost" className="min-h-11" onClick={cerrar}>
                Cancelar
              </Boton>
              <Boton className="min-h-11" onClick={() => void verPlanilla()} disabled={cargando || !elegidos.length}>
                {cargando ? "Cargando…" : "Ver la planilla"}
              </Boton>
            </>
          )
        }
      >
        {!cargado ? (
          <ElegirPlatos
            platos={platos}
            elegidos={elegidos}
            cargando={cargando}
            error={errorCarga}
            onAlternar={alternarPlato}
            onReintentar={() => void verPlanilla()}
          />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <p className="min-w-0 flex-[1_1_15rem] py-1 text-[13px] text-texto-2">
                Escribí cuántas porciones lleva cada plato. Vacío = ese plato no lo lleva.
              </p>
              <button
                type="button"
                onClick={cambiarPlatos}
                disabled={guardando}
                className="min-h-11 shrink-0 rounded-lg px-1 text-[13px] font-semibold text-primary-700 underline-offset-2 hover:underline disabled:opacity-50"
              >
                Cambiar platos
              </button>
            </div>
            {recetas.length > 1 && (
              <p className="text-xs text-texto-3 sm:hidden">Deslizá la planilla hacia el costado para ver los demás platos.</p>
            )}

            {/* La caja que se desliza de costado: ni el modal ni la página lo hacen. */}
            <div
              data-sin-arrastre
              className="@container max-h-[max(18rem,calc(92dvh-17rem))] overflow-auto overscroll-x-contain scroll-pl-40 rounded-xl border border-borde max-sm:snap-x max-sm:snap-mandatory sm:max-h-[max(20rem,calc(92dvh-19rem))] sm:scroll-pl-56"
            >
              <table className="min-w-full border-separate border-spacing-0 text-[13px]">
                <caption className="sr-only">Planilla de recetas</caption>
                <thead>
                  <tr>
                    <th
                      scope="col"
                      className={`${ESQUINA} border-b border-b-borde bg-muted px-3 py-2.5 text-left align-bottom text-xs font-semibold text-texto-3`}
                    >
                      {/* Un bloque de ancho fijo: el mínimo de la columna en cualquier navegador (no todos
                          respetan el min-width de una celda cuando la tabla no entra). */}
                      <span className="block w-[8.5rem] sm:w-[12.5rem]">Insumo</span>
                    </th>
                    {recetas.map((r) => (
                      <EncabezadoPlato key={r.platoId} receta={r} falla={fallas[r.platoId]} />
                    ))}
                  </tr>
                </thead>
                {partes.map((g) => (
                  <tbody key={g}>
                    <tr>
                      {/* A todo el ancho; el título queda a la vista aunque la tabla se deslice. */}
                      <th
                        scope="rowgroup"
                        colSpan={columnas}
                        className="border-b border-b-borde bg-white p-0 text-left font-normal"
                      >
                        <span className="sticky left-0 block max-w-[100cqw] px-3 pb-2 pt-4 text-[12px] font-bold uppercase tracking-wide text-texto-3">
                          {TITULO_PARTE[g]}
                        </span>
                      </th>
                    </tr>
                    {filas
                      .filter((f) => f.grupo === g)
                      .map((f) => {
                        const clave = claveFila(f);
                        return (
                          <FilaInsumo
                            key={clave}
                            fila={f}
                            insumo={insumos.get(f.insumoId)}
                            recetas={recetas}
                            veCostos={veCostos}
                            onEscribir={(platoId, texto) => cambiarFila(clave, (x) => escribirCelda(x, platoId, texto))}
                            onPuro={() => cambiarFila(clave, alternarPuro)}
                            onUnidad={(unidad) => {
                              const insumo = insumos.get(f.insumoId);
                              if (insumo) cambiarFila(clave, (x) => cambiarUnidadDeFila(x, unidad, insumo));
                            }}
                            onQuitar={() => quitarFila(clave)}
                          />
                        );
                      })}
                    <tr>
                      <td colSpan={columnas} className="border-b border-b-borde-soft p-0">
                        <div className="sticky left-0 max-w-[100cqw] px-3 py-2.5">
                          <Agregar
                            abierto={agregandoEn === g}
                            etiqueta={g === "LLEVAR" ? "Agregar un empaque" : "Agregar un insumo"}
                            opciones={opcionesDe(g)}
                            cargando={false}
                            onAbrir={() => setAgregandoEn(g)}
                            onCerrar={() => setAgregandoEn(null)}
                            onElegir={(i) => agregarFila(i, g)}
                            onCargarNuevo={cargarNuevo}
                            soloConRinde={g === "PRESA"}
                          />
                        </div>
                      </td>
                    </tr>
                  </tbody>
                ))}
                {veCostos && <Pie recetas={recetas} filas={filas} insumos={insumos} />}
              </table>
            </div>

            {problemas.length > 0 && (
              <ul
                aria-label="Lo que no deja guardar"
                className="space-y-1.5 rounded-xl bg-danger-bg px-3.5 py-2.5 text-[13px] text-danger-text"
              >
                {problemas.map((p, i) => {
                  const insumo = "insumoId" in p ? insumos.get(p.insumoId) : undefined;
                  return (
                    <li key={i} className="flex items-start gap-2">
                      <Icon name="alert" size={15} className="mt-0.5 shrink-0" />
                      <span className="min-w-0">
                        {textoProblema(
                          p,
                          nombrePlato(p.platoId),
                          "insumoId" in p ? (insumo?.nombre ?? "") : undefined,
                          p.tipo === "numero" && p.unidad && insumo ? reglaDeCantidad(p.unidad, insumo) : undefined,
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {/* Una sola vez, no en cada fila: depende del ajuste de Configuración. */}
            {filas.some((f) => f.grupo === "GUARNICION") && <p className="text-xs text-texto-3">{ayudaPuro(puroDoble)}</p>}
          </div>
        )}
      </Modal>

      <Confirmar
        abierto={saliendo != null}
        titulo="Salir sin guardar"
        texto={SALIR}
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
 * Paso 1: los platos como botones que se prenden y apagan, primero los que ya
 * tienen receta. Hasta 8; con más de 12 platos, «Buscar plato» (sin foco solo).
 */
function ElegirPlatos({
  platos,
  elegidos,
  cargando,
  error,
  onAlternar,
  onReintentar,
}: {
  platos: PlatoDePlanilla[];
  /** En el orden en que se eligieron: el de las columnas. */
  elegidos: number[];
  cargando: boolean;
  error: string;
  onAlternar: (id: number) => void;
  onReintentar: () => void;
}) {
  const [q, setQ] = useState("");
  const ordenados = [...platos.filter((p) => p.conReceta), ...platos.filter((p) => !p.conReceta)];
  const visibles = q.trim() ? ordenados.filter((p) => contiene(p.nombre, q)) : ordenados;
  const lleno = elegidos.length >= MAX_PLATOS;
  return (
    <div className="space-y-3">
      <p className="text-sm text-texto-2">
        ¿Qué platos querés ver juntos? Elegí los tamaños o las variantes de un mismo plato (el chico, el mediano y el
        grande). Hasta {MAX_PLATOS} a la vez.
      </p>
      {platos.length > CON_BUSCADOR && (
        <Buscador valor={q} onChange={setQ} placeholder="Buscar plato" etiqueta="Buscar plato" />
      )}
      {error && <ErrorMsg onReintentar={onReintentar}>No se pudo abrir la planilla: {error}</ErrorMsg>}
      {visibles.length === 0 ? (
        <p className="text-[13px] text-texto-3">
          {platos.length ? "Ningún plato se llama así." : "Todavía no hay platos para cargar."}
        </p>
      ) : (
        <div role="group" aria-label="Platos para la planilla" className="flex flex-wrap gap-2">
          {visibles.map((p) => {
            const on = elegidos.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                disabled={cargando || (lleno && !on)}
                onClick={() => onAlternar(p.id)}
                className={`flex min-h-11 max-w-full items-center gap-1.5 rounded-full px-4 py-1.5 text-left text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  on
                    ? "bg-primary-boton text-white hover:bg-primary-boton-hover"
                    : "border border-borde bg-white text-texto-2 hover:bg-muted"
                }`}
              >
                <span className="min-w-0 break-words">{p.nombre}</span>
                {!p.conReceta && (
                  <>
                    {" "}
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-px text-[11px] font-semibold ${
                        on ? "bg-white/20 text-white" : "bg-slate-100 text-texto-3"
                      }`}
                    >
                      sin receta
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      )}
      {lleno && (
        <p className="text-[13px] font-semibold text-texto-2">
          Ya elegiste {MAX_PLATOS}, el máximo. Para sumar otro, sacá uno.
        </p>
      )}
    </div>
  );
}

/** La columna de un plato: el nombre (se parte en renglones, no se corta), si tiene receta y, si no se pudo guardar, por qué. */
function EncabezadoPlato({ receta: r, falla }: { receta: RecetaPlato; falla?: string }) {
  return (
    <th scope="col" className={`${FIJO_ARRIBA} ${COLUMNA_PLATO_TELEFONO} border-b border-b-borde bg-muted px-1.5 py-2.5 align-bottom font-normal`}>
      <div className="mx-auto flex min-w-20 max-w-48 flex-col items-center gap-1 text-center">
        <span className="break-words text-[13px] font-semibold leading-snug text-texto">{r.nombre}</span>
        <span
          className={`whitespace-nowrap rounded-full px-2 py-px text-[11px] font-semibold ${
            r.conReceta ? "bg-primary-50 text-primary-700" : "bg-slate-100 text-texto-3"
          }`}
        >
          {r.conReceta ? "Con receta" : "Sin receta"}
        </span>
        {falla && <span className="text-xs font-semibold text-danger-text [overflow-wrap:anywhere]">{falla}</span>}
      </div>
    </th>
  );
}

/**
 * Una fila: el insumo (fijo a la izquierda) con qué es su porción, la unidad
 * en que van sus celdas, el «puro» si es de lo que se puede quitar y el tacho;
 * después, lo que lleva cada plato.
 */
function FilaInsumo({
  fila: f,
  insumo,
  recetas,
  veCostos,
  onEscribir,
  onPuro,
  onUnidad,
  onQuitar,
}: {
  fila: FilaPlanilla;
  insumo: InsumoDePlanilla | undefined;
  recetas: RecetaPlato[];
  veCostos: boolean;
  onEscribir: (platoId: number, texto: string) => void;
  onPuro: () => void;
  /** Cambiar la unidad de la fila: convierte todas sus celdas. */
  onUnidad: (unidad: UnidadMedidaRenglon) => void;
  onQuitar: () => void;
}) {
  const nombre = insumo?.nombre ?? `Insumo ${f.insumoId}`;
  const queEs = insumo ? queEsLaPorcion(insumo) : null;
  const puro = f.grupo === "GUARNICION" ? puroDeFila(f) : null;
  // Por cantidad alcanza con que siga entre los insumos; por porciones, además, con su rinde.
  const usable = f.unidad === "PORCION" ? insumo?.vigente : insumo?.enLista;
  return (
    <tr>
      <th
        scope="row"
        className={`${COLUMNA_INSUMO} border-b border-b-borde-soft bg-white px-3 py-2 text-left align-top font-normal`}
      >
        <div className="flex items-start gap-1">
          <div className="min-w-0 flex-1 pt-1">
            <p className="break-words text-[14px] font-semibold leading-snug text-texto">{nombre}</p>
            {!usable ? (
              <p className="mt-0.5 text-xs text-danger-text">{SACALO}</p>
            ) : (
              queEs && <p className="mt-0.5 text-xs text-texto-3">{queEs}</p>
            )}
          </div>
          <button
            type="button"
            aria-label={`Quitar ${nombre} de todos los platos`}
            onClick={onQuitar}
            className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-danger-text hover:bg-danger-bg"
          >
            <Icon name="trash" size={17} />
          </button>
        </div>
        {/* La unidad de la fila, a lo ancho de la columna (al lado del tacho no entraba «en porciones»).
            Las presas van siempre en presas. */}
        {f.grupo !== "PRESA" && (
          <SelectorUnidad
            insumo={insumo ?? { nombre }}
            unidad={f.unidad}
            prefijo="en "
            onCambiar={onUnidad}
            className="mt-1.5 block w-full"
          />
        )}
        {puro && (
          <button
            type="button"
            aria-pressed={puro === "algunos" ? "mixed" : puro === "si"}
            onClick={onPuro}
            className={`mt-1.5 min-h-11 w-full rounded-xl border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors ${
              puro === "si"
                ? "border-primary-200 bg-primary-50 text-primary-700"
                : puro === "algunos"
                  ? "border-borde bg-muted text-texto-2 hover:bg-slate-100"
                  : "border-borde bg-white text-texto-3 hover:bg-muted"
            }`}
          >
            {textoPuroDeFila(puro)}
          </button>
        )}
      </th>
      {recetas.map((r) => (
        <Celda
          key={r.platoId}
          fila={f}
          receta={r}
          nombre={nombre}
          costoPorcion={insumo?.costoPorcion ?? null}
          costoBase={insumo?.costoBase ?? null}
          veCostos={veCostos}
          onEscribir={(texto) => onEscribir(r.platoId, texto)}
        />
      ))}
    </tr>
  );
}

/**
 * Cuánto lleva ese plato, en la unidad de la fila (vacío: no lo lleva). Un
 * texto que no vale pinta la celda en rojo. Con `costos.ver`, debajo, lo que
 * cuesta eso en el plato.
 */
function Celda({
  fila: f,
  receta: r,
  nombre,
  costoPorcion,
  costoBase,
  veCostos,
  onEscribir,
}: {
  fila: FilaPlanilla;
  receta: RecetaPlato;
  nombre: string;
  costoPorcion: number | null;
  /** Lo que cuesta la unidad base del insumo: el de una fila por cantidad. */
  costoBase: number | null;
  veCostos: boolean;
  onEscribir: (texto: string) => void;
}) {
  const texto = f.celdas[r.platoId] ?? "";
  const porPorciones = f.unidad === "PORCION";
  // Por porciones, cuántas; por cantidad, cuánto en la unidad base del insumo.
  const n = porPorciones ? porcionesValidas(texto) : cantidadValida(texto, f.unidad);
  const mal = texto.trim() !== "" && n == null;
  const costo = n == null ? null : porPorciones ? costoRenglon(costoPorcion, n) : costoCantidad(costoBase, n);
  return (
    <td className={`border-b border-b-borde-soft px-1.5 py-2 align-top ${mal ? "bg-danger-bg" : ""}`}>
      <div className="mx-auto flex min-w-20 flex-col items-center">
        <div className="w-[4.5rem]">
          <Input
            type="number"
            aria-label={
              porPorciones
                ? `${f.grupo === "PRESA" ? "Presas" : "Porciones"} de ${nombre} en ${r.nombre}`
                : `Cuánto ${nombre} en ${r.nombre}`
            }
            aria-invalid={mal || undefined}
            value={texto}
            onChange={(e) => onEscribir(e.target.value)}
            className="min-h-11 text-center font-bold aria-[invalid=true]:border-danger aria-[invalid=true]:text-danger-text"
          />
        </div>
        {veCostos && n != null && (
          <span
            className={`mt-1 whitespace-nowrap text-xs ${costo != null ? "text-texto-3" : "font-semibold text-warning-text"}`}
          >
            {costo != null ? fmtMoney(costo) : "sin costo"}
          </span>
        )}
      </div>
    </td>
  );
}

/** El pie, sólo con `costos.ver`: lo que cuesta cada plato, su precio y lo que te queda (o lo que perdés). */
function Pie({
  recetas,
  filas,
  insumos,
}: {
  recetas: RecetaPlato[];
  filas: FilaPlanilla[];
  insumos: Map<number, InsumoDePlanilla>;
}) {
  const cuentas = recetas.map((r) => ({
    r,
    ...cuentaDelPlato(filas, r.platoId, insumos, r.costoFicha),
    llevar: costoLlevarDelPlato(filas, r.platoId, insumos),
  }));
  const rotulo = `${COLUMNA_INSUMO} bg-muted px-3 text-left text-[13px]`;
  const celda = "bg-muted px-1.5 text-center align-top";
  return (
    <tfoot>
      <tr>
        <th scope="row" className={`${rotulo} border-t border-t-borde pb-1.5 pt-3 font-bold text-texto`}>
          Costo del plato
        </th>
        {cuentas.map(({ r, costo, incompleto }) => (
          <td key={r.platoId} className={`${celda} border-t border-t-borde pb-1.5 pt-3`}>
            <span className="block whitespace-nowrap text-[14px] font-bold text-texto">{fmtMoney(costo)}</span>
            {incompleto && (
              <span className="mt-1 inline-block whitespace-nowrap rounded-full bg-warning-bg px-2 py-px text-[11px] font-semibold text-warning-text">
                Costo incompleto
              </span>
            )}
          </td>
        ))}
      </tr>
      {/* El total de arriba es el del plato en mesa: los empaques van aparte, sólo si algún plato los lleva. */}
      {cuentas.some((c) => c.llevar != null) && (
        <tr>
          <th scope="row" className={`${rotulo} py-1.5 font-medium text-texto-2`}>
            Para llevar
          </th>
          {cuentas.map(({ r, llevar }) => (
            <td key={r.platoId} className={`${celda} whitespace-nowrap py-1.5 text-texto-2`}>
              {llevar != null ? `+ ${fmtMoney(llevar)}` : ""}
            </td>
          ))}
        </tr>
      )}
      <tr>
        <th scope="row" className={`${rotulo} py-1.5 font-medium text-texto-2`}>
          Precio de venta
        </th>
        {cuentas.map(({ r }) => (
          <td key={r.platoId} className={`${celda} whitespace-nowrap py-1.5 text-texto-2`}>
            {r.precio != null ? fmtMoney(r.precio) : "—"}
          </td>
        ))}
      </tr>
      <tr>
        <th scope="row" className={`${rotulo} pb-3 pt-1.5 font-semibold text-texto-2`}>
          Te quedan
        </th>
        {cuentas.map(({ r, costo }) => {
          // La misma cuenta del editor: sin precio no hay nada que decir.
          const { ganancia } = loQueDeja(r.precio, costo);
          return (
            <td key={r.platoId} className={`${celda} pb-3 pt-1.5`}>
              {ganancia == null ? (
                <span className="text-texto-3">—</span>
              ) : ganancia < 0 ? (
                <span className="font-bold text-danger-text">
                  <span className="block text-xs font-semibold">Perdés</span>
                  <span className="whitespace-nowrap">{fmtMoney(Math.abs(ganancia))}</span>
                </span>
              ) : (
                <span className="whitespace-nowrap font-bold text-primary-700">{fmtMoney(ganancia)}</span>
              )}
            </td>
          );
        })}
      </tr>
    </tfoot>
  );
}
