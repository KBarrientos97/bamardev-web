import { useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import IconoProducto from "../../components/IconoProducto";
import { Chips, EncabezadoPagina } from "../../components/filtros";
import { Icon } from "../../components/Icon";
import { AvisoOk, Badge, Boton, Cargando, Confirmar, ErrorMsg, Input, Modal, Vacio, useAviso } from "../../components/ui";
import { fmtHora } from "../../lib/format";
import { claveNueva } from "../../lib/pasteleria/claves";
import {
  admiteDecimales,
  agruparPorCategoria,
  apiProduccion,
  avisoDeCarga,
  cuerpoDeCarga,
  diaAnterior,
  filtrarArticulos,
  idsMarcados,
  leerFila,
  resumirLoEscrito,
  textoCantidad,
  textoDeLoEscrito,
  textoDeStock,
  type ArticuloProduccion,
  type CandidatoProduccion,
  type CargaProduccion,
  type ListadoProduccion,
} from "../../lib/pasteleria/produccion";
import { useAltoTeclado } from "../../lib/teclado";
import { useApi } from "../../lib/useApi";
import { useSucursales } from "../../lib/useSucursales";

type Pestana = "cargar" | "cargado";

const PESTANAS = [
  ["cargar", "Cargar"],
  ["cargado", "Lo cargado"],
] as const satisfies readonly (readonly [Pestana, string])[];

/**
 * «Cargar producción»: lo que se prepara en el local (alfajor, flan,
 * empanadas…) sale en tandas y la dueña lo suma acá, con la hora de cada
 * carga. No es una compra: no pasa por Movimientos ni toca el costo de la ficha.
 *
 * Se parece a «Contar la mercadería» a propósito: un listado «nombre · cuánto
 * hay · campo para sumar · Guardar», angosto en la PC y a todo el ancho en el
 * celular.
 */
export default function Produccion() {
  const suc = useSucursales();
  const listado = useApi(() => apiProduccion.listar(suc.sucursalId), [suc.sucursalId], {
    clave: suc.sucursalId ?? "",
  });
  const [pestana, setPestana] = useState<Pestana>("cargar");
  const [eligiendo, setEligiendo] = useState(false);
  const [aviso, setAviso] = useAviso();

  const datos = listado.datos;

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-5">
      <EncabezadoPagina
        titulo="Cargar producción"
        subtitulo="Escribí cuánto salió de cada uno. Se suma a lo que ya hay."
        accion={
          <Boton variante="ghost" icono="check" onClick={() => setEligiendo(true)} className="!px-3 !py-2 !text-[13px]">
            Elegir artículos
          </Boton>
        }
      />

      {suc.elegir && datos && (
        <Chips
          valor={String(suc.sucursalId ?? datos.almacen.id)}
          opciones={suc.sucursales.map((s) => [String(s.id), s.nombre] as const)}
          onChange={(v) => suc.setSucursalId(Number(v))}
        />
      )}

      <Chips valor={pestana} opciones={PESTANAS} onChange={setPestana} envolver />

      <AvisoOk>{aviso}</AvisoOk>

      {listado.cargando && !datos ? (
        <Cargando texto="Cargando los artículos…" />
      ) : !datos ? (
        <ErrorMsg onReintentar={listado.recargar}>{listado.error}</ErrorMsg>
      ) : (
        <>
          {/* Las dos viven montadas: cambiar de pestaña no borra lo que se estaba escribiendo. */}
          <div hidden={pestana !== "cargar"}>
            <Cargar
              key={datos.almacen.id}
              datos={datos}
              sucursalId={suc.sucursalId}
              onElegir={() => setEligiendo(true)}
              onGuardado={(nuevos, texto) => {
                listado.setDatos({ ...datos, articulos: nuevos });
                setAviso(texto);
              }}
            />
          </div>
          {pestana === "cargado" && <LoCargado datos={datos} sucursalId={suc.sucursalId} />}
        </>
      )}

      {eligiendo && (
        <ElegirArticulos
          onClose={() => setEligiendo(false)}
          onGuardado={(n) => {
            setEligiendo(false);
            setAviso(`Listo: ${n} ${n === 1 ? "artículo" : "artículos"} de Producción.`);
            listado.recargar();
          }}
        />
      )}
    </div>
  );
}

// ── Cargar ──────────────────────────────────────────────────────────────────

function Cargar({
  datos,
  sucursalId,
  onElegir,
  onGuardado,
}: {
  datos: ListadoProduccion;
  sucursalId: number | null;
  onElegir: () => void;
  onGuardado: (articulos: ArticuloProduccion[], aviso: string) => void;
}) {
  // Los campos nacen VACÍOS: nada precargado ni «recordado» (id → lo escrito).
  const [escritos, setEscritos] = useState<Record<number, string>>({});
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  // Una por carga: dos toques, o un reintento tras un corte, devuelven la misma carga y no suman dos veces.
  const [clave, setClave] = useState(claveNueva);
  const lista = useRef<HTMLDivElement>(null);

  const visibles = useMemo(() => filtrarArticulos(datos.articulos, q), [datos.articulos, q]);
  const grupos = useMemo(() => agruparPorCategoria(visibles), [visibles]);
  const resumen = resumirLoEscrito(escritos);
  // Con el teclado arriba la barra de Guardar tapaba el listado (una franja de
  // pantalla) y en el iPhone quedaba flotando en medio: se esconde y vuelve sola
  // al bajar el teclado (Enter en el último campo lo baja).
  const hayTeclado = useAltoTeclado() > 0;
  const ultimaId = grupos.at(-1)?.articulos.at(-1)?.id;

  if (datos.articulos.length === 0)
    return (
      <div className="card">
        <Vacio
          icono="box"
          titulo="Todavía no hay artículos de Producción."
          texto="Elegí qué preparás en el local (alfajores, flan, empanadas…) y después cargás acá cuánto sale cada vez."
          accion={
            <Boton icono="check" onClick={onElegir}>
              Elegir artículos
            </Boton>
          }
        />
      </div>
    );

  /** Enter pasa al campo siguiente: en la PC se carga todo con el teclado. */
  const alTeclear = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const campos = Array.from(lista.current?.querySelectorAll<HTMLInputElement>("input[data-cantidad]") ?? []);
    const siguiente = campos[campos.indexOf(e.currentTarget) + 1];
    // En el último no hay a dónde ir: se baja el teclado y vuelve la barra de Guardar.
    if (siguiente) siguiente.focus();
    else e.currentTarget.blur();
  };

  const guardar = async () => {
    if (guardando || resumen.productos === 0 || resumen.conErrores) return;
    setGuardando(true);
    setError("");
    try {
      const r = await apiProduccion.cargar(cuerpoDeCarga(clave, escritos, { sucursalId }));
      setEscritos({});
      setClave(claveNueva());
      onGuardado(r.articulos, avisoDeCarga(r.carga.unidades, r.carga.lineas.length));
    } catch (e) {
      // La clave se queda: si el servidor sí la registró, el reintento no la duplica.
      setError(e instanceof Error ? e.message : "No se pudo guardar la carga.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-texto-4">
          <Icon name="search" size={16} />
        </span>
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar un producto o una categoría"
          aria-label="Buscar un producto o una categoría"
          className="!pl-9"
        />
      </div>

      <ErrorMsg>{error}</ErrorMsg>

      <div ref={lista} className="card overflow-hidden p-0">
        {grupos.length === 0 ? (
          <p className="px-4 py-6 text-center text-[13px] text-texto-3">Ningún producto coincide con la búsqueda.</p>
        ) : (
          grupos.map((g) => (
            <section key={g.clave}>
              <h2 className="border-y border-borde-soft bg-muted px-4 py-1.5 text-[11px] font-bold uppercase tracking-wide text-texto-3 first:border-t-0">
                {g.nombre}
              </h2>
              <ul className="divide-y divide-borde-soft">
                {g.articulos.map((a) => (
                  <FilaDeCarga
                    key={a.id}
                    articulo={a}
                    valor={escritos[a.id] ?? ""}
                    onCambio={(v) => setEscritos((e) => ({ ...e, [a.id]: v }))}
                    onTecla={alTeclear}
                    ultima={a.id === ultimaId}
                  />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      {/* Fija abajo: con 40 productos el botón no puede quedar al final del scroll. Con el teclado arriba se esconde. */}
      <div hidden={hayTeclado} className="sticky bottom-0 -mx-4 flex items-center justify-between gap-3 border-t border-borde bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:mx-0 sm:rounded-xl sm:border">
        <p className="min-w-0 text-[13px] font-semibold text-texto-2" aria-live="polite">
          {resumen.productos > 0 ? textoDeLoEscrito(resumen) : "Nada escrito todavía"}
          {resumen.conErrores && <span className="block text-[12px] font-normal text-danger">Hay una cantidad que no se puede guardar.</span>}
        </p>
        <Boton icono="save" onClick={guardar} disabled={guardando || resumen.productos === 0 || resumen.conErrores}>
          {guardando ? "Guardando…" : "Guardar"}
        </Boton>
      </div>
    </div>
  );
}

function FilaDeCarga({
  articulo: a,
  valor,
  onCambio,
  onTecla,
  ultima,
}: {
  articulo: ArticuloProduccion;
  valor: string;
  onCambio: (v: string) => void;
  onTecla: (e: KeyboardEvent<HTMLInputElement>) => void;
  /** La última fila del listado: «Listo» en vez de «Siguiente» en el teclado. */
  ultima: boolean;
}) {
  const stock = textoDeStock(a.stock);
  const lectura = leerFila(valor);
  const decimal = admiteDecimales(a.unidad);
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <IconoProducto nombre={a.nombre} icono={a.icono} categoria={a.categoria?.nombre} size={40} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-semibold text-texto">{a.nombre}</p>
        <p className="text-[12px] text-texto-3">
          <span className={stock.tono === "negativo" ? "font-semibold text-danger" : stock.tono === "agotado" ? "font-semibold text-texto-2" : ""}>
            {stock.texto}
          </span>
          {a.cargadoHoy > 0 && <> · hoy +{textoCantidad(a.cargadoHoy)}</>}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {/* scroll-mb: al enfocar, el campo no queda debajo de la barra fija de Guardar. */}
        {/* Sin `autoFocus`: con el dedo el teclado sube solo al tocar el campo. */}
        <input
          data-cantidad
          type="text"
          inputMode={decimal ? "decimal" : "numeric"}
          enterKeyHint={ultima ? "done" : "next"}
          autoComplete="off"
          value={valor}
          placeholder="0"
          aria-label={`Cuánto salió de ${a.nombre}`}
          aria-invalid={lectura.tipo === "error"}
          onChange={(e) => onCambio(e.target.value)}
          onKeyDown={onTecla}
          className={`scroll-mb-28 w-20 rounded-xl border bg-white px-3 py-2 text-right text-sm tabular-nums text-texto outline-none transition-colors placeholder:text-texto-4 focus:ring-2 sm:w-24 ${
            lectura.tipo === "error"
              ? "border-danger focus:border-danger focus:ring-red-100"
              : "border-borde focus:border-primary focus:ring-primary-100"
          }`}
        />
        <span className="w-7 text-[12px] text-texto-3">{a.unidad?.abreviatura ?? ""}</span>
      </div>
    </li>
  );
}

// ── Elegir artículos ────────────────────────────────────────────────────────

function ElegirArticulos({ onClose, onGuardado }: { onClose: () => void; onGuardado: (n: number) => void }) {
  const candidatos = useApi(() => apiProduccion.candidatos(), []);
  // null = todavía no se tocó nada: las marcas son las que ya trae el servidor.
  const [tocados, setTocados] = useState<Set<number> | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  const lista = candidatos.datos?.articulos ?? [];
  const marcados = tocados ?? new Set(lista.filter((c) => c.produccion).map((c) => c.id));
  const grupos = useMemo(() => agruparPorCategoria(filtrarArticulos(lista, q)), [lista, q]);

  const poner = (ids: number[], marcar: boolean) => {
    const n = new Set(marcados);
    for (const id of ids) marcar ? n.add(id) : n.delete(id);
    setTocados(n);
  };

  const guardar = async () => {
    if (guardando) return;
    setGuardando(true);
    setError("");
    try {
      const ids = idsMarcados(lista, marcados);
      const r = await apiProduccion.marcar(ids);
      onGuardado(r.articulos.filter((a) => a.produccion).length);
    } catch (e) {
      // El 400 de stock ≠ 0 dice cuáles y cuánto: se muestra tal cual.
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      titulo="¿Qué preparás en el local?"
      subtitulo="Lo que marques pasa a ser de Producción: lleva stock y se carga acá. Lo demás sigue como Elaborado (sin stock)."
      onClose={onClose}
      ancho="max-w-2xl"
      cerrarAlClicAfuera={false}
      acciones={
        <>
          {error && (
            <div className="w-full">
              <ErrorMsg>{error}</ErrorMsg>
            </div>
          )}
          <Boton icono="save" onClick={guardar} disabled={guardando || !candidatos.datos}>
            {guardando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      {candidatos.cargando && !candidatos.datos ? (
        <Cargando />
      ) : !candidatos.datos ? (
        <ErrorMsg onReintentar={candidatos.recargar}>{candidatos.error}</ErrorMsg>
      ) : (
        <div className="space-y-3">
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar un producto o una categoría"
            aria-label="Buscar un producto o una categoría"
          />
          {grupos.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-texto-3">No hay artículos para elegir.</p>
          ) : (
            grupos.map((g) => {
              const ids = g.articulos.map((a) => a.id);
              const todos = ids.every((id) => marcados.has(id));
              return (
                <section key={g.clave}>
                  <div className="flex items-center justify-between gap-2 border-b border-borde-soft pb-1">
                    <h3 className="min-w-0 truncate text-[11px] font-bold uppercase tracking-wide text-texto-3">{g.nombre}</h3>
                    <button
                      type="button"
                      onClick={() => poner(ids, !todos)}
                      className="shrink-0 text-[12px] font-semibold text-primary-700"
                    >
                      {todos ? "Desmarcar todos" : "Marcar todos"}
                    </button>
                  </div>
                  <ul>
                    {g.articulos.map((a) => (
                      <FilaElegir key={a.id} a={a} marcado={marcados.has(a.id)} onCambio={(m) => poner([a.id], m)} />
                    ))}
                  </ul>
                </section>
              );
            })
          )}
        </div>
      )}
    </Modal>
  );
}

function FilaElegir({ a, marcado, onCambio }: { a: CandidatoProduccion; marcado: boolean; onCambio: (m: boolean) => void }) {
  return (
    <li>
      <label className="flex cursor-pointer items-center gap-3 py-2">
        <input
          type="checkbox"
          checked={marcado}
          onChange={(e) => onCambio(e.target.checked)}
          className="h-5 w-5 shrink-0 accent-[var(--color-primary,#16a34a)]"
        />
        <IconoProducto nombre={a.nombre} icono={a.icono} categoria={a.categoria?.nombre} size={32} />
        <span className="min-w-0 flex-1 truncate text-[14px] text-texto">{a.nombre}</span>
        {a.produccion && a.stock !== 0 && <span className="shrink-0 text-[12px] text-texto-3">Hay {textoCantidad(a.stock)}</span>}
      </label>
    </li>
  );
}

// ── Lo cargado ──────────────────────────────────────────────────────────────

function LoCargado({ datos, sucursalId }: { datos: ListadoProduccion; sucursalId: number | null }) {
  const hoy = datos.hoy;
  const ayer = diaAnterior(hoy);
  const [dia, setDia] = useState(hoy);
  const [anulando, setAnulando] = useState<CargaProduccion | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [errorAnular, setErrorAnular] = useState("");
  const [aviso, setAviso] = useAviso();

  const historial = useApi(
    () => apiProduccion.historial({ desde: dia, hasta: dia, sucursalId }),
    [dia, sucursalId],
    { clave: `${dia}:${sucursalId ?? ""}` },
  );
  const h = historial.datos;

  const anular = async () => {
    if (!anulando || procesando) return;
    setProcesando(true);
    setErrorAnular("");
    try {
      await apiProduccion.anular(anulando.id);
      setAnulando(null);
      setAviso("Carga anulada.");
      historial.recargar();
    } catch (e) {
      // «Ya se vendió parte» es un 400 con el detalle: va tal cual.
      setErrorAnular(e instanceof Error ? e.message : "No se pudo anular la carga.");
      setAnulando(null);
    } finally {
      setProcesando(false);
    }
  };

  const opcionesDia = [
    [hoy, "Hoy"],
    [ayer, "Ayer"],
  ] as const;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Chips valor={dia === hoy || dia === ayer ? dia : ""} opciones={opcionesDia} onChange={setDia} envolver />
        <input
          type="date"
          value={dia}
          max={hoy}
          onChange={(e) => e.target.value && setDia(e.target.value)}
          aria-label="Día"
          className="rounded-xl border border-borde bg-white px-3 py-2 text-sm text-texto outline-none focus:border-primary focus:ring-2 focus:ring-primary-100"
        />
      </div>

      <AvisoOk>{aviso}</AvisoOk>
      <ErrorMsg>{errorAnular}</ErrorMsg>

      {historial.cargando && !h ? (
        <Cargando texto="Cargando lo cargado…" />
      ) : !h ? (
        <ErrorMsg onReintentar={historial.recargar}>{historial.error}</ErrorMsg>
      ) : (
        <>
          <section className="space-y-2">
            <h2 className="text-[13px] font-bold text-texto">Resumen</h2>
            {h.resumen.length === 0 ? (
              <p className="text-[13px] text-texto-3">Nada cargado ni vendido este día.</p>
            ) : (
              <div className="card overflow-hidden p-0">
                <div className="hidden grid-cols-[1fr_5rem_5rem_6rem] gap-2 border-b border-borde-soft bg-muted px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-texto-3 sm:grid">
                  <span>Producto</span>
                  <span className="text-right">Cargado</span>
                  <span className="text-right">Vendido</span>
                  <span className="text-right">Queda ahora</span>
                </div>
                <ul className="divide-y divide-borde-soft">
                  {h.resumen.map((r) => (
                    <li key={r.productoId} className="grid grid-cols-3 gap-x-2 gap-y-0.5 px-4 py-2.5 text-[13px] sm:grid-cols-[1fr_5rem_5rem_6rem] sm:items-center">
                      <span className="col-span-3 truncate font-semibold text-texto sm:col-span-1">{r.nombre}</span>
                      <Celda etiqueta="Cargado" valor={textoCantidad(r.cargado)} />
                      <Celda etiqueta="Vendido" valor={textoCantidad(r.vendido)} />
                      <Celda etiqueta="Queda ahora" valor={textoCantidad(r.stock)} rojo={r.stock < 0} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="text-[13px] font-bold text-texto">Cargas</h2>
            {h.cargas.length === 0 ? (
              <p className="py-4 text-center text-[13px] text-texto-3">No se cargó nada este día.</p>
            ) : (
              <ul className="space-y-2">
                {h.cargas.map((c) => (
                  <TarjetaDeCarga key={c.id} carga={c} onAnular={() => setAnulando(c)} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <Confirmar
        abierto={anulando != null}
        titulo="¿Anular esta carga?"
        texto="Se resta del stock lo que sumó."
        etiquetaOk="Anular carga"
        peligroso
        procesando={procesando}
        onCancel={() => setAnulando(null)}
        onOk={anular}
      />
    </div>
  );
}

function Celda({ etiqueta, valor, rojo }: { etiqueta: string; valor: string; rojo?: boolean }) {
  return (
    <span className={`flex items-baseline gap-1.5 sm:justify-end ${rojo ? "font-semibold text-danger" : "text-texto-2"}`}>
      {/* En el celular las columnas son renglones apilados: cada número dice qué es. */}
      <span className="text-[11px] text-texto-4 sm:hidden">{etiqueta}</span>
      <span className="tabular-nums">{valor}</span>
    </span>
  );
}

function TarjetaDeCarga({ carga: c, onAnular }: { carga: CargaProduccion; onAnular: () => void }) {
  const anulada = c.estado === "ANULADA";
  return (
    <li className={`card p-3.5 ${anulada ? "bg-muted" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-[13px] font-bold text-texto">
          {fmtHora(c.fecha)} · {c.usuario} · {textoCantidad(c.unidades)} u.
        </p>
        <div className="flex items-center gap-2">
          {anulada && <Badge tono="rojo">Anulada</Badge>}
          {!anulada && (
            <Boton variante="ghost" onClick={onAnular} className="!px-3 !py-1.5 !text-[12px]">
              Anular
            </Boton>
          )}
        </div>
      </div>
      <ul className={`mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-texto-2 ${anulada ? "line-through opacity-70" : ""}`}>
        {c.lineas.map((l) => (
          <li key={l.productoId}>
            {l.nombre} +{textoCantidad(l.cantidad)}
          </li>
        ))}
      </ul>
      {c.nota && <p className="mt-1.5 text-[12px] text-texto-3">{c.nota}</p>}
      {anulada && (
        <p className="mt-1 text-[12px] text-texto-3">
          Anulada {c.anuladaEn ? fmtHora(c.anuladaEn) : ""}
          {c.anuladaPor ? ` por ${c.anuladaPor}` : ""}
        </p>
      )}
    </li>
  );
}
