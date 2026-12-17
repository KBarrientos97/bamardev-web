import { useEffect, useMemo, useRef, useState } from "react";
import { useAtrasConCambios } from "../../lib/useAtrasConCambios";
import { useAvisoAlCerrar } from "../../lib/useAvisoAlCerrar";
import { Icon } from "../../components/Icon";
import IconoProducto from "../../components/IconoProducto";
import SelectorIcono from "../../components/SelectorIcono";
import { Buscador } from "../../components/filtros";
import { Boton, Campo, Confirmar, ErrorMsg, Input, Modal, Select } from "../../components/ui";
import { api } from "../../lib/api";
import { parsearMonto } from "../../lib/dinero";
import { fmtCantidad, fmtCosto, fmtMoney, fmtPct } from "../../lib/format";
import { iconoPorLlave } from "../../lib/iconosArticulo";
import { refrescarCopiaDelCatalogo } from "../../lib/offline/motor";
import { tienePermiso } from "../../lib/permisos";
import { contiene, normalizar } from "../../lib/texto";
import { enfocaSolo } from "../../lib/nutricion/foco";
import { useAuth } from "../../store/AuthContext";
import type { Categoria, Producto, ProductoInput, UnidadMedida } from "../../types";
import { Nota } from "../reportes/ui";
import { candidatosDeCombo, cantidadEnteraValida } from "./comboDescuenta";
import {
  atajosDePrecioCombo,
  cuantosAlcanzan,
  cuentaDelCombo,
  gananciaUnitaria,
  iconoSugerido,
  nombreSugerido,
  resultadoDelPrecio,
  type LineaDeCombo,
} from "./cuentasCombo";

/**
 * «Nuevo combo» (15-dic): un artículo que se vende a un solo precio y, al
 * venderse, descuenta el stock de lo que lleva (`descuentaComponentes`). El
 * dueño elige qué lleva, pone el precio y el sistema le dice cuánto le cuesta y
 * cuánto gana: «Por separado 50 · Te cuesta 28,58 · Ganás 16,42».
 *
 * Va aparte del formulario general: allá un combo era un tipo más entre otros
 * y la cuenta no cabía. Las cuentas están en `cuentasCombo.ts`.
 *
 * Sin `costos.ver` no llega ningún costo: se esconde todo lo de costo y
 * ganancia y quedan el precio, el ahorro del cliente y el stock. El costo del
 * combo NUNCA se manda: lo mantiene el servidor con lo que cuesta lo que lleva.
 */

/** Lo que el formulario general ya tenía escrito cuando la persona eligió «Combo». */
export interface ComboInicial {
  nombre?: string;
  descripcion?: string;
  codBarra?: string;
  categoriaId?: string;
  icono?: string | null;
}

interface LineaElegida {
  ingredienteId: number;
  nombre: string;
  cantidad: number;
}

export default function FormCombo(props: {
  /** El combo que se edita; null = uno nuevo. */
  producto: Producto | null;
  inicial?: ComboInicial;
  categorias: Categoria[];
  unidades: UnidadMedida[];
  /** El catálogo del local: de ahí salen lo que se puede llevar, sus precios y su stock. */
  productos: Producto[];
  onClose: () => void;
  onGuardado: () => void;
  onIconoBorrado?: () => void;
}) {
  // La clave remonta el formulario al cambiar de combo: los estados arrancan del que se edita.
  return <FormComboCuerpo key={props.producto?.id ?? "nuevo"} {...props} />;
}

function FormComboCuerpo({
  producto,
  inicial,
  categorias,
  unidades,
  productos,
  onClose,
  onGuardado,
  onIconoBorrado,
}: {
  producto: Producto | null;
  inicial?: ComboInicial;
  categorias: Categoria[];
  unidades: UnidadMedida[];
  productos: Producto[];
  onClose: () => void;
  onGuardado: () => void;
  onIconoBorrado?: () => void;
}) {
  const esEdicion = !!producto;
  const { usuario, rubro } = useAuth();
  const veCostos = tienePermiso(usuario, "costos.ver");
  // Sin `ventas.ver_precios` el catálogo trae `precio: null`: no hay «por separado» que calcular.
  const vePrecios = productos.length === 0 || productos.some((p) => p.precio != null);
  // Quien edita un combo sin ver su precio no lo pisa: ni se muestra el campo ni viaja (ver Productos.tsx).
  const precioOculto = esEdicion && producto.precio == null;

  const [componentes, setComponentes] = useState<LineaElegida[]>(() =>
    (producto?.componentes ?? []).map((c) => ({
      ingredienteId: c.ingredienteId,
      nombre: c.nombre ?? `#${c.ingredienteId}`,
      cantidad: c.cantidad,
    })),
  );
  const [busqueda, setBusqueda] = useState("");
  const [precio, setPrecio] = useState(String(producto?.precio ?? ""));

  // Mientras no toque el nombre, sigue a lo que elige. Un combo ya guardado con otro nombre, o un
  // nombre que llegó escrito del formulario general, ya es de la persona.
  const [nombreEscrito, setNombreEscrito] = useState(inicial?.nombre ?? producto?.nombre ?? "");
  const [nombreTocado, setNombreTocado] = useState(() => {
    if (inicial?.nombre?.trim()) return true;
    if (!producto) return false;
    const propuesto = nombreSugerido(
      producto.componentes.map((c) => ({ nombre: c.nombre ?? `#${c.ingredienteId}`, cantidad: c.cantidad })),
    );
    return producto.nombre !== propuesto;
  });
  const nombre = nombreTocado ? nombreEscrito : nombreSugerido(componentes);

  const [descripcion, setDescripcion] = useState(inicial?.descripcion ?? producto?.descripcion ?? "");
  const [codBarra, setCodBarra] = useState(inicial?.codBarra ?? producto?.codBarra ?? "");
  const [habilitado, setHabilitado] = useState(producto?.habilitado ?? true);

  // Categoría: la «Combos» si existe; el ícono, el del primero. Los dos hasta que la persona elija.
  const idDeCombos = categorias.find((c) => !c.esInsumo && normalizar(c.nombre).trim() === "combos")?.id;
  const [categoriaEscrita, setCategoriaEscrita] = useState<string | null>(null);
  const categoriaId =
    categoriaEscrita ??
    (producto
      ? String(producto.categoria?.id ?? "")
      : (inicial?.categoriaId ?? (idDeCombos != null ? String(idDeCombos) : "")));
  const [iconoEscrito, setIconoEscrito] = useState<string | null | undefined>(inicial?.icono);
  const icono =
    iconoEscrito !== undefined
      ? iconoEscrito
      : producto
        ? (producto.icono ?? null)
        : iconoSugerido(componentes, productos);
  const [eligiendoIcono, setEligiendoIcono] = useState(false);

  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const avisoError = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // El botón de guardar queda fijo abajo: el error tiene que traerse a la vista.
    if (error) avisoError.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [error]);

  /** «Salir sin guardar»: cómo estaba el formulario al abrirlo. */
  const huella = JSON.stringify([nombre, descripcion, codBarra, precio, categoriaId, icono, habilitado, componentes]);
  const puntoDePartida = useRef<string | null>(null);
  puntoDePartida.current ??= huella;
  const conCambios = huella !== puntoDePartida.current;
  useAtrasConCambios(conCambios && !guardando, cerrar);
  useAvisoAlCerrar(conCambios);
  function cerrar() {
    if (guardando || saliendo) return;
    if (conCambios) return setSaliendo(true);
    onClose();
  }

  // ── Lo que se puede llevar ────────────────────────────────────────────────
  const catalogo = useMemo(() => new Map(productos.map((p) => [p.id, p])), [productos]);
  const candidatos = useMemo(() => {
    const todos = candidatosDeCombo(productos, categorias, producto?.id, componentes);
    const texto = busqueda.trim();
    return texto ? todos.filter((p) => contiene(p.nombre, texto) || contiene(p.codBarra, texto)) : todos;
  }, [productos, categorias, producto?.id, componentes, busqueda]);
  const LIMITE_LISTA = 40;

  /** Las líneas con su precio y su costo, para las cuentas. Un artículo que ya no está cuenta sin precio. */
  const lineas: LineaDeCombo[] = componentes.map((c) => {
    const p = catalogo.get(c.ingredienteId);
    return { ...c, precio: p?.precio, costo: p?.costo };
  });
  const cuenta = cuentaDelCombo(lineas, veCostos);
  const precioNum = parsearMonto(precio);
  const conPrecio = precioNum != null && precioNum > 0;
  const resultado = conPrecio && vePrecios ? resultadoDelPrecio(cuenta, precioNum) : null;
  const atajos = vePrecios && !precioOculto ? atajosDePrecioCombo(cuenta) : [];
  const alcanzan = componentes.length > 0 ? cuantosAlcanzan(componentes, productos) : null;

  function sumar(id: number, delta: number) {
    setComponentes((cs) => cs.map((c) => (c.ingredienteId === id ? { ...c, cantidad: Math.max(1, c.cantidad + delta) } : c)));
  }
  function agregar(p: Producto) {
    setComponentes((cs) =>
      cs.some((c) => c.ingredienteId === p.id)
        ? cs.map((c) => (c.ingredienteId === p.id ? { ...c, cantidad: c.cantidad + 1 } : c))
        : [...cs, { ingredienteId: p.id, nombre: p.nombre, cantidad: 1 }],
    );
    setBusqueda("");
  }

  async function guardar() {
    setError("");
    if (componentes.length === 0) return setError("Elegí qué lleva el combo: al menos un artículo.");
    const mala = componentes.find((c) => !cantidadEnteraValida(c.cantidad));
    if (mala) return setError(`Poné cuántas unidades de "${mala.nombre}" lleva el combo (un número entero, 1 o más).`);
    if (!nombre.trim()) return setError("Poné un nombre.");
    let precioFinal: number | undefined;
    if (!precioOculto) {
      if (!precio.trim()) return setError("Poné el precio del combo.");
      if (precioNum == null || precioNum < 0) return setError("El precio tiene que ser un número válido.");
      // Sin tocar no viaja: el PATCH escribe el precio BASE y el que precargó puede ser el de un local.
      if (!(esEdicion && precioNum === producto.precio)) precioFinal = precioNum;
    }
    const unidad =
      producto?.unidadMedida?.id ??
      unidades.find((u) => normalizar(u.nombre).trim() === "unidad")?.id ??
      unidades[0]?.id;
    if (unidad == null) return setError("Cargá una unidad de medida antes de armar el combo.");

    // Todo menos el precio, que se suma abajo sólo si viaja. Sin `costo`: lo calcula el servidor.
    const input: Omit<ProductoInput, "precio"> = {
      nombre: nombre.trim(),
      unidadMedidaId: unidad,
      tipoProducto: "SERVICIO",
      descuentaComponentes: true,
      componentes: componentes.map((c) => ({ ingredienteId: c.ingredienteId, cantidad: c.cantidad })),
      descripcion: descripcion.trim(),
      // Un código vacío se omite: el índice único lo toma como un valor y choca con el siguiente sin código.
      ...(codBarra.trim() ? { codBarra: codBarra.trim() } : {}),
      habilitado,
      // Viaja siempre, también vacío: es lo que permite quitarlo (como el formulario general).
      icono: icono ?? "",
      ...(categoriaId ? { categoriaId: Number(categoriaId) } : {}),
    };

    setGuardando(true);
    try {
      if (producto) await api.actualizarProducto(producto.id, precioFinal === undefined ? input : { ...input, precio: precioFinal });
      else await api.crearProducto({ ...input, precio: precioFinal! });
      // La copia para vender sin señal tiene que ver el combo nuevo.
      void refrescarCopiaDelCatalogo();
      onGuardado();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <Modal
        abierto
        titulo={`${esEdicion ? "Editar" : "Nuevo"} combo`}
        subtitulo={esEdicion ? producto.nombre : "Elegí qué lleva, poné el precio y mirá cuánto ganás"}
        cerrarAlClicAfuera={false}
        ancho="max-w-2xl"
        onClose={cerrar}
        acciones={
          <>
            <Boton variante="ghost" onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton icono="save" onClick={guardar} disabled={guardando}>
              {guardando ? "Guardando…" : "Guardar combo"}
            </Boton>
          </>
        }
      >
        <div className="space-y-5">
          {/* 1 · Qué lleva */}
          <section className="space-y-3">
            <h4 className="text-[13px] font-bold text-texto">¿Qué lleva?</h4>

            {componentes.length > 0 && (
              <ul className="space-y-2">
                {componentes.map((c) => {
                  const p = catalogo.get(c.ingredienteId);
                  const linea = lineas.find((l) => l.ingredienteId === c.ingredienteId);
                  const entero = cantidadEnteraValida(c.cantidad);
                  return (
                    <li key={c.ingredienteId} className="rounded-xl border border-borde p-2.5">
                      <div className="flex items-center gap-2.5">
                        <IconoProducto nombre={c.nombre} icono={p?.icono} categoria={p?.categoria?.nombre} size={36} />
                        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-texto">{c.nombre}</span>
                        <button
                          type="button"
                          onClick={() => setComponentes((cs) => cs.filter((x) => x.ingredienteId !== c.ingredienteId))}
                          aria-label={`Quitar ${c.nombre}`}
                          className="rounded-lg p-2.5 text-danger-text hover:bg-danger-bg"
                        >
                          <Icon name="trash" size={17} />
                        </button>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                        <div className="flex items-center rounded-xl border border-borde">
                          <button
                            type="button"
                            onClick={() => sumar(c.ingredienteId, -1)}
                            disabled={c.cantidad <= 1}
                            aria-label={`Uno menos de ${c.nombre}`}
                            className="flex h-10 w-10 items-center justify-center rounded-l-xl text-texto-2 hover:bg-muted disabled:opacity-30"
                          >
                            <Icon name="minus" size={16} />
                          </button>
                          <input
                            inputMode="numeric"
                            aria-label={`Cantidad de ${c.nombre}`}
                            value={c.cantidad === 0 ? "" : String(c.cantidad)}
                            onChange={(e) => {
                              const n = Number(e.target.value.replace(/\D/g, "").slice(0, 4));
                              setComponentes((cs) => cs.map((x) => (x.ingredienteId === c.ingredienteId ? { ...x, cantidad: n } : x)));
                            }}
                            // Vacío no se guarda: al salir vuelve a 1.
                            onBlur={() => {
                              if (!entero) sumar(c.ingredienteId, 1 - c.cantidad);
                            }}
                            className="h-10 w-12 border-x border-borde bg-white text-center text-sm font-bold text-texto outline-none focus:bg-primary-50"
                          />
                          <button
                            type="button"
                            onClick={() => sumar(c.ingredienteId, 1)}
                            aria-label={`Uno más de ${c.nombre}`}
                            className="flex h-10 w-10 items-center justify-center rounded-r-xl text-texto-2 hover:bg-muted"
                          >
                            <Icon name="plus" size={16} />
                          </button>
                        </div>
                        {vePrecios && linea?.precio != null && (
                          <span className="text-[13px] text-texto-2">
                            {entero ? c.cantidad : 0} × {fmtMoney(linea.precio)}
                          </span>
                        )}
                        {veCostos && (
                          <span className={`text-xs ${linea && (linea.costo ?? 0) > 0 ? "text-texto-3" : "font-semibold text-warning-text"}`}>
                            {linea && (linea.costo ?? 0) > 0 ? `costo ${fmtCosto(linea.costo)} c/u` : "sin costo cargado"}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <Buscador
              valor={busqueda}
              onChange={setBusqueda}
              placeholder="Buscar un artículo para sumar"
              etiqueta="Buscar un artículo para sumar al combo"
              autoFocus={enfocaSolo() && !esEdicion && componentes.length === 0}
            />
            <ul className="max-h-60 divide-y divide-borde-soft overflow-y-auto rounded-xl border border-borde">
              {candidatos.slice(0, LIMITE_LISTA).map((p) => {
                const gana = veCostos ? gananciaUnitaria(p) : null;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => agregar(p)}
                      className="flex min-h-12 w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-muted"
                    >
                      <IconoProducto nombre={p.nombre} icono={p.icono} categoria={p.categoria?.nombre} size={36} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-texto">{p.nombre}</span>
                        <span className="block truncate text-xs text-texto-3">
                          {p.precio != null && `${fmtMoney(p.precio)} · `}
                          {p.vendeSinStock ? "sin control de stock" : `quedan ${fmtCantidad(p.stockTotal)}`}
                          {gana != null && ` · ganás ${fmtMoney(gana)} c/u`}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-lg bg-primary-50 p-2 text-primary-700">
                        <Icon name="plus" size={16} />
                      </span>
                    </button>
                  </li>
                );
              })}
              {candidatos.length === 0 && (
                <li className="px-3.5 py-3 text-[13px] text-texto-3">
                  {busqueda.trim() ? "No hay nada con ese nombre." : "No hay más artículos para sumar."}
                </li>
              )}
              {candidatos.length > LIMITE_LISTA && (
                <li className="px-3.5 py-2.5 text-xs text-texto-3">
                  Son {candidatos.length}: escribí arriba para buscar el que querés.
                </li>
              )}
            </ul>
          </section>

          {/* 2 · La cuenta */}
          {componentes.length > 0 && vePrecios && (
            <section aria-label="La cuenta" className={`grid gap-3 ${veCostos ? "grid-cols-2" : "grid-cols-1"}`}>
              <div className="rounded-xl bg-muted p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-texto-4">Por separado</p>
                <p className="mt-0.5 text-xl font-extrabold text-texto">{fmtMoney(cuenta.porSeparado)}</p>
              </div>
              {veCostos && (
                <div className="rounded-xl bg-muted p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-texto-4">Te cuesta</p>
                  <p className="mt-0.5 text-xl font-extrabold text-texto">{fmtMoney(cuenta.costo ?? 0)}</p>
                </div>
              )}
            </section>
          )}

          {/* 3 · El precio */}
          {!precioOculto && (
            <section className="space-y-2.5">
              <Campo label="Precio del combo *">
                <Input
                  type="number"
                  inputMode="decimal"
                  value={precio}
                  onChange={(e) => setPrecio(e.target.value)}
                  placeholder="0"
                  autoComplete="off"
                />
              </Campo>
              {atajos.length > 0 && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Precios sugeridos">
                  {atajos.map((a) => {
                    const puesto = precioNum != null && Math.abs(precioNum - a.precio) < 0.005;
                    return (
                      <button
                        key={a.pct}
                        type="button"
                        onClick={() => setPrecio(String(a.precio))}
                        aria-pressed={puesto}
                        className={`min-h-10 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                          puesto ? "bg-primary-boton text-white" : "border border-borde bg-white text-texto-2 hover:bg-muted"
                        }`}
                      >
                        −{a.pct} % · {fmtMoney(a.precio)}
                        {a.ganancia != null && ` · ganás ${fmtMoney(a.ganancia)}`}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 4 · Con ese precio */}
          {resultado && componentes.length > 0 && (
            <section aria-label="Con ese precio" className="space-y-2 rounded-xl border border-borde p-3.5">
              <h4 className="text-[13px] font-bold text-texto">Con ese precio</h4>
              {resultado.ganancia != null &&
                (resultado.pierde ? (
                  <p className="text-[13px] font-semibold text-danger-text">
                    Perdés <strong className="text-base font-extrabold">{fmtMoney(-resultado.ganancia)}</strong> en cada combo: el precio está por debajo del costo.
                  </p>
                ) : (
                  <p className="text-[13px] text-texto-2">
                    Ganás {resultado.incompleto && "hasta "}
                    <strong className="text-base font-extrabold text-texto">{fmtMoney(resultado.ganancia)}</strong> por combo
                    {resultado.margen != null && ` (${fmtPct(resultado.margen)} del precio)`}
                  </p>
                ))}
              {resultado.masCaro ? (
                <p className="text-[13px] font-semibold text-warning-text">Sale más caro que por separado.</p>
              ) : resultado.ahorro > 0 ? (
                <p className="text-[13px] text-texto-2">
                  El cliente ahorra <strong className="text-texto">{fmtMoney(resultado.ahorro)}</strong>
                  {resultado.ahorroPct != null && ` (${fmtPct(resultado.ahorroPct)})`}
                </p>
              ) : (
                <p className="text-[13px] text-texto-2">Cuesta lo mismo que por separado.</p>
              )}
              {resultado.gananciaPorSeparado != null && (
                <p className="text-[13px] text-texto-3">
                  Por separado ganarías {resultado.incompleto && "hasta "}
                  {fmtMoney(resultado.gananciaPorSeparado)}
                </p>
              )}
              {resultado.incompleto && (
                <Nota tono="ambar">
                  Falta el costo de {cuenta.sinCosto.join(", ")}: la ganancia real es menor. Cargalo en su ficha o con una entrada en Movimientos.
                </Nota>
              )}
            </section>
          )}

          {/* 5 · Cuántos alcanzan */}
          {componentes.length > 0 && alcanzan != null && (
            <p className="text-[13px] text-texto-2">
              {alcanzan > 0 ? (
                <>
                  Con el stock de hoy te alcanza para{" "}
                  <strong className="text-base font-extrabold text-texto">
                    {fmtCantidad(alcanzan)} {alcanzan === 1 ? "combo" : "combos"}
                  </strong>
                  .
                </>
              ) : (
                <strong className="text-warning-text">Con el stock de hoy no alcanza para armar ni un combo.</strong>
              )}
            </p>
          )}

          {/* 6 · Los datos */}
          <section className="space-y-3">
            <Campo label="Nombre">
              <Input
                value={nombre}
                onChange={(e) => {
                  setNombreEscrito(e.target.value);
                  setNombreTocado(true);
                }}
                placeholder="Se arma solo con lo que elegís"
                maxLength={200}
              />
            </Campo>
            <Campo label="Descripción">
              <Input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
            </Campo>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Categoría">
                <Select value={categoriaId} onChange={(e) => setCategoriaEscrita(e.target.value)}>
                  <option value="">Sin categoría</option>
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </Select>
              </Campo>
              <Campo label="Código de barras">
                <Input value={codBarra} onChange={(e) => setCodBarra(e.target.value)} />
              </Campo>
            </div>
            <Campo label="Ícono" hint="Es lo que ve el cajero en el punto de venta. Sin ícono se muestran las iniciales.">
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
                  <span className="block text-xs text-texto-3">{icono ? "Tocá para cambiarlo" : "Tocá para elegir"}</span>
                </span>
                <Icon name="chevronRight" size={18} />
              </button>
            </Campo>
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
          </section>

          {eligiendoIcono && (
            <SelectorIcono
              actual={icono}
              rubro={rubro}
              onElegir={(llave) => {
                setIconoEscrito(llave);
                setEligiendoIcono(false);
              }}
              onCerrar={() => setEligiendoIcono(false)}
              onIconoBorrado={(llave) => {
                setIconoEscrito((puesto) => ((puesto ?? icono) === llave ? null : puesto));
                onIconoBorrado?.();
              }}
            />
          )}

          <div ref={avisoError}>
            <ErrorMsg>{error}</ErrorMsg>
          </div>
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
          onClose();
        }}
      />
    </>
  );
}
