import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../../components/Icon";
import { Boton, Campo, Confirmar, ErrorMsg, Input, Modal, Select } from "../../../components/ui";
import { api } from "../../../lib/api";
import { apiComidaPersonal } from "../../../lib/comidaPersonal/api";
import {
  MAX_NOTA,
  MAX_PARA,
  agregarLinea,
  cantidadValida,
  costoAproximado,
  cuerpoDeComida,
  esDelMenu,
  faltaElegirTurno,
  nuevaClaveDeComida,
  sePuedeGuardar,
  textoCostoAproximado,
  turnoDeLaComida,
  type LineaCargada,
} from "../../../lib/comidaPersonal/comidaPersonal";
import type { ComidaPersonal } from "../../../lib/comidaPersonal/tipos";
import { fmtFechaHora } from "../../../lib/format";
import { enfocaSolo } from "../../../lib/nutricion/foco";
import { tienePermiso } from "../../../lib/permisos";
import { admitePresa, recetaDelPlato, textoDelArmado } from "../../../lib/recetas/armado";
import { recetasActivas, recetasDe } from "../../../lib/recetas/donde";
import { useApi } from "../../../lib/useApi";
import { useAtrasConCambios } from "../../../lib/useAtrasConCambios";
import { useAvisoAlCerrar } from "../../../lib/useAvisoAlCerrar";
import { useSucursales } from "../../../lib/useSucursales";
import { useAuth } from "../../../store/AuthContext";
import type { Armado, ArticuloMovimiento, Producto, RecetaPlatoPos } from "../../../types";
import { almacenInicial } from "../almacenInicial";
import ElegirArticulo from "../ElegirArticulo";
import HojaReceta from "../../pos/HojaReceta";

/**
 * «Registrar comida del personal» (CONTRATO-comida-personal §2, 10-dic): lo que
 * comió el personal sale del stock con la receta de cada plato, como una venta
 * de mesa, pero sin tocar la caja (`POST /comida-personal`).
 *
 * Pedido de Kevin: «el personal saca 1 económico, 1 cuarto, una gaseosa… no va
 * a estar armando cada vez aceite, papa, arroz». Por eso se elige del MISMO
 * catálogo que el punto de venta, y un plato con presas o guarnición abre la
 * MISMA hoja del punto de venta (`HojaReceta`, en su modo de alta) para el
 * armado («sin arroz», la presa). No es una copia: lo que cambie allá cambia acá.
 *
 * Todo arranca vacío (ni turno marcado, ni «¿Para quién?») y ningún campo toma
 * el foco solo con el dedo (en la PC, el buscador sí). Un solo envío: el botón
 * se apaga en vuelo y la clave del intento sólo cambia si lo cargado cambió (un
 * reintento con lo mismo devuelve la comida que ya entró, sin descontar dos
 * veces). El costo que se ve es una aproximación y sólo con `costos.ver`: el real
 * lo calcula el servidor con lo que de verdad descontó.
 */

/** Del catálogo del punto de venta a lo que pide el buscador. El costo, sólo para quien lo ve. */
function paraElegir(p: Producto, veCostos: boolean): ArticuloMovimiento {
  return {
    id: p.id,
    nombre: p.nombre,
    esInsumo: false,
    costo: veCostos ? p.costo : 0,
    precio: p.precio,
    stock: p.stockTotal,
    unidad: p.unidadMedida?.nombre ?? "",
  };
}

export default function FormComidaPersonal({
  onClose,
  onRegistrada,
}: {
  onClose: () => void;
  /** Se guardó: lo que devolvió el backend. */
  onRegistrada: (comida: ComidaPersonal) => void;
}) {
  const { usuario, negocio } = useAuth();
  const veCostos = tienePermiso(usuario, "costos.ver");

  // La sucursal, como en «Registrar merma»: sólo a quien ve más de una.
  const suc = useSucursales({ incluirDepositos: true });
  const [almacenId, setAlmacenId] = useState("");
  useEffect(() => {
    if (almacenId || !suc.elegirSucursal) return;
    const sugerido = almacenInicial(suc.sucursales, usuario?.sucursalId);
    if (sugerido) setAlmacenId(String(sugerido.id));
  }, [almacenId, suc.elegirSucursal, suc.sucursales, usuario?.sucursalId]);
  const sucursal = suc.elegirSucursal && almacenId ? Number(almacenId) : null;
  const esperandoLocales = suc.cargandoLocales || (suc.elegirSucursal && !almacenId);

  // El menú del punto de venta (con la sucursal elegida) y las cajas abiertas de ese local.
  const catalogo = useApi(() => api.getProductos(false, sucursal, true), [sucursal], { clave: sucursal });
  const cajas = useApi(() => apiComidaPersonal.cajas(sucursal), [sucursal], { clave: sucursal });
  const menu = useMemo(() => (catalogo.datos ?? []).filter(esDelMenu), [catalogo.datos]);
  const articulos = useMemo(() => menu.map((p) => paraElegir(p, veCostos)), [menu, veCostos]);
  const puroDoble = recetasDe(negocio)?.puroDoble ?? false;

  const [lineas, setLineas] = useState<LineaCargada[]>([]);
  const [para, setPara] = useState("");
  const [nota, setNota] = useState("");
  const [cajaId, setCajaId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const enVuelo = useRef(false);
  /** Qué plato abrió su hoja de armado (presa y guarnición del punto de venta). */
  const [hoja, setHoja] = useState<{ producto: Producto; receta: RecetaPlatoPos } | null>(null);
  const contador = useRef(0);
  const nuevaClaveDeLinea = () => `l${++contador.current}`;

  // Otra sucursal, otras cajas: lo elegido de la anterior ya no vale.
  useEffect(() => {
    setCajaId(null);
  }, [sucursal]);

  const turno = turnoDeLaComida(cajas.datos ?? []);
  const sinTurnoElegido = cajas.datos != null && faltaElegirTurno(cajas.datos, cajaId);
  const costo = veCostos ? costoAproximado(lineas) : null;
  const listo = sePuedeGuardar({ lineas, esperando: esperandoLocales || !cajas.datos || sinTurnoElegido });

  /**
   * La clave del intento: la misma mientras lo cargado no cambie (si la respuesta se perdió, el reintento
   * devuelve la comida que ya entró), otra si cambió (una comida distinta no puede devolver la anterior).
   */
  const intento = useRef<{ clave: string; firma: string } | null>(null);

  function elegir(a: ArticuloMovimiento) {
    const producto = menu.find((p) => p.id === a.id);
    if (!producto) return;
    setError("");
    // Con las recetas prendidas, un plato con presas o guarnición pregunta cómo va (la hoja del punto de venta).
    const receta = recetasActivas(negocio) ? recetaDelPlato(producto) : null;
    if (receta && (admitePresa(receta) || receta.guarnicion.length > 0)) {
      setHoja({ producto, receta });
      return;
    }
    setLineas((ls) => agregarLinea(ls, { producto, armadoTexto: null }, nuevaClaveDeLinea()));
  }

  function conArmado(armado: Armado | undefined) {
    if (!hoja) return;
    const { producto, receta } = hoja;
    setLineas((ls) =>
      agregarLinea(ls, { producto, armado, armadoTexto: textoDelArmado(armado, receta) }, nuevaClaveDeLinea()),
    );
    setHoja(null);
  }

  const cambiarCantidad = (clave: string, delta: number) =>
    setLineas((ls) =>
      ls.map((l) => {
        if (l.clave !== clave) return l;
        const c = cantidadValida(l.cantidad + delta);
        return c == null ? l : { ...l, cantidad: c };
      }),
    );
  const quitar = (clave: string) => setLineas((ls) => ls.filter((l) => l.clave !== clave));

  /** Cerrar con algo escrito: pregunta «Salir sin guardar», como la merma. */
  const [saliendo, setSaliendo] = useState(false);
  const algoEscrito = lineas.length > 0 || para.trim() !== "" || nota.trim() !== "";
  const cerrar = () => {
    // Con la hoja o la pregunta abiertas, Escape cierra a ellas y no al formulario.
    if (guardando || saliendo || hoja) return;
    if (algoEscrito) setSaliendo(true);
    else onClose();
  };
  useAtrasConCambios(algoEscrito && !guardando, cerrar);
  useAvisoAlCerrar(algoEscrito);

  async function guardar() {
    if (enVuelo.current || !listo || esperandoLocales) return;
    setError("");
    const cuerpo = cuerpoDeComida({ clave: "", sucursalId: sucursal, cajaId, para, nota, lineas });
    const firma = JSON.stringify({ ...cuerpo, clienteRequestId: undefined });
    if (!intento.current || intento.current.firma !== firma) intento.current = { clave: nuevaClaveDeComida(), firma };
    enVuelo.current = true;
    setGuardando(true);
    try {
      const hecha = await apiComidaPersonal.registrar({ ...cuerpo, clienteRequestId: intento.current.clave });
      onRegistrada(hecha);
    } catch (e) {
      // El mensaje del backend tal cual («Ese turno ya no está abierto», «Elegí a qué turno va»).
      setError(e instanceof Error ? e.message : "No se pudo registrar la comida del personal.");
      enVuelo.current = false;
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <Modal
        abierto
        titulo="Registrar comida del personal"
        subtitulo="Lo que comió el personal. Se descuenta del stock con su receta, como una venta, pero no entra a la caja."
        ancho="max-w-2xl"
        cerrarAlClicAfuera={false}
        onClose={cerrar}
        acciones={
          <>
            <Boton variante="ghost" className="min-h-11" onClick={cerrar} disabled={guardando}>
              Cancelar
            </Boton>
            <Boton icono="save" className="min-h-11" onClick={() => void guardar()} disabled={guardando || !listo}>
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

          <section className="space-y-1.5">
            <h3 className="text-[13px] font-bold text-texto">¿Qué comieron?</h3>
            {catalogo.error && !catalogo.datos ? (
              <ErrorMsg onReintentar={catalogo.recargar}>{catalogo.error}</ErrorMsg>
            ) : (
              <ElegirArticulo
                articulos={articulos}
                placeholder="Buscá un plato o una bebida…"
                bloqueado={!catalogo.datos ? "Trayendo el menú…" : undefined}
                // En la PC el buscador toma el foco; con el dedo, el teclado sube sólo al tocarlo.
                autoFocus={enfocaSolo()}
                onElegir={elegir}
              />
            )}
            {lineas.length > 0 && (
              <ul aria-label="Lo que comieron" className="divide-y divide-borde-soft rounded-xl border border-borde">
                {lineas.map((l) => (
                  <li key={l.clave} className="flex items-center gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-[14px] font-semibold text-texto">{l.producto.nombre}</p>
                      {l.armadoTexto && <p className="break-words text-[12px] text-texto-3">{l.armadoTexto}</p>}
                    </div>
                    {/* Compacto, como el del punto de venta. */}
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Una menos de ${l.producto.nombre}`}
                        disabled={cantidadValida(l.cantidad - 1) == null}
                        onClick={() => cambiarCantidad(l.clave, -1)}
                        className="flex h-10 w-10 items-center justify-center rounded-lg border border-borde bg-white text-texto-2 hover:bg-muted disabled:opacity-40"
                      >
                        <Icon name="minus" size={16} />
                      </button>
                      <span className="min-w-6 text-center text-[14px] font-bold tabular-nums text-texto">{l.cantidad}</span>
                      <button
                        type="button"
                        aria-label={`Una más de ${l.producto.nombre}`}
                        disabled={cantidadValida(l.cantidad + 1) == null}
                        onClick={() => cambiarCantidad(l.clave, 1)}
                        className="flex h-10 w-10 items-center justify-center rounded-lg border border-borde bg-white text-texto-2 hover:bg-muted disabled:opacity-40"
                      >
                        <Icon name="plus" size={16} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Quitar ${l.producto.nombre}`}
                        onClick={() => quitar(l.clave)}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-texto-3 hover:bg-muted hover:text-texto"
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <Campo label="¿Para quién? (opcional)">
            <Input value={para} maxLength={MAX_PARA} onChange={(e) => setPara(e.target.value)} />
          </Campo>
          <Campo label="Nota (opcional)">
            <Input value={nota} maxLength={MAX_NOTA} onChange={(e) => setNota(e.target.value)} />
          </Campo>

          {/* El turno: sólo se pregunta con 2 o más cajas abiertas; con una se dice, sin ninguna queda sin turno. */}
          <section className="space-y-1.5" aria-label="Turno">
            {cajas.error && !cajas.datos ? (
              <ErrorMsg onReintentar={cajas.recargar}>{cajas.error}</ErrorMsg>
            ) : turno.tipo === "elegir" ? (
              <>
                <h3 className="text-[13px] font-bold text-texto">¿A qué turno va?</h3>
                <div role="group" aria-label="¿A qué turno va?" className="flex flex-wrap gap-2">
                  {turno.cajas.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={cajaId === c.id}
                      onClick={() => setCajaId(c.id)}
                      className={`min-h-11 rounded-full px-4 text-[13px] font-semibold transition-colors ${
                        cajaId === c.id ? "bg-primary-boton text-white" : "border border-borde bg-white text-texto-2 hover:bg-muted"
                      }`}
                    >
                      {c.cajero} · {fmtFechaHora(c.abiertaEn)}
                    </button>
                  ))}
                </div>
              </>
            ) : cajas.datos ? (
              <p className="text-[13px] text-texto-2">{turno.texto}</p>
            ) : null}
          </section>

          {costo != null && <p className="rounded-xl bg-muted px-3.5 py-2.5 text-[13px] font-semibold text-texto-2">{textoCostoAproximado(costo)}</p>}

          <ErrorMsg>{error}</ErrorMsg>
        </div>
      </Modal>

      {/* La misma hoja del punto de venta, en su alta: tocar la presa agrega; sin presa, «Agregar al pedido». */}
      {hoja && (
        <HojaReceta
          producto={hoja.producto}
          receta={hoja.receta}
          puroDoble={puroDoble}
          onClose={() => setHoja(null)}
          onConfirmar={(armado) => conArmado(armado)}
        />
      )}

      <Confirmar
        abierto={saliendo}
        titulo="Salir sin guardar"
        texto="Tenés una comida a medio cargar. Si salís ahora, se pierde lo que escribiste."
        etiquetaOk="Salir sin guardar"
        onCancel={() => setSaliendo(false)}
        onOk={() => {
          setSaliendo(false);
          onClose();
        }}
      />
    </>
  );
}
