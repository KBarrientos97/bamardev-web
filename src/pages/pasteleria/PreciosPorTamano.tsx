import { useState } from "react";
import { useLocation } from "react-router-dom";
import { Icon } from "../../components/Icon";
import InputMonto from "../../components/InputMonto";
import { AvisoOk, Boton, Campo, Cargando, Confirmar, ErrorMsg, Input, Vacio, useAviso } from "../../components/ui";
import { api } from "../../lib/api";
import { apiPasteleria } from "../../lib/pasteleria/api";
import { claveNueva } from "../../lib/pasteleria/claves";
import { mensajeDe } from "../../lib/pasteleria/reglas";
import {
  conPersonas,
  cuerpoDeTabla,
  errorDeTabla,
  formDe,
  MAXIMO_DE_TAMANOS,
  TABLA_NUEVA,
  type FormTabla,
} from "../../lib/pasteleria/tablas";
import type { TablaTamanos } from "../../lib/pasteleria/tipos";
import { useApi } from "../../lib/useApi";
import type { Categoria, Producto } from "../../types";
import { SiNo } from "../tickets/piezas";
import { Opcion } from "./piezas";

/** Pantalla 14: las listas de precios por número de personas y dónde se usan. */
export default function PreciosPorTamano() {
  const datos = useApi(
    () => Promise.all([apiPasteleria.tablas(), api.getCategorias(false), api.getProductos(false)]),
    [],
  );
  // Desde la ficha de un artículo se llega con su lista pedida.
  const pedida = (useLocation().state as { tablaId?: number } | null)?.tablaId;
  /** La lista abierta: su id, "nueva" o null (la primera). */
  const [abierta, setAbierta] = useState<number | "nueva" | null>(pedida ?? null);
  /** Lista a la que se quiere pasar con cambios sin guardar. */
  const [pendiente, setPendiente] = useState<number | "nueva" | null>(null);
  const [sucia, setSucia] = useState(false);
  const [aviso, setAviso] = useAviso();

  if (datos.cargando && !datos.datos) return <Cargando texto="Cargando las listas…" />;
  if (!datos.datos)
    return (
      <div className="p-4">
        <ErrorMsg onReintentar={datos.recargar}>{datos.error}</ErrorMsg>
      </div>
    );

  const [tablas, categorias, productos] = datos.datos;
  const actual =
    abierta === "nueva" ? null : (tablas.find((t) => t.id === abierta) ?? tablas[0] ?? null);
  const nueva = abierta === "nueva";

  const ir = (a: number | "nueva") => {
    if (a === (nueva ? "nueva" : actual?.id)) return;
    if (sucia) return setPendiente(a);
    setAviso("");
    setAbierta(a);
  };
  /** Lo guardado reemplaza a lo leído sin volver a pedir todo. */
  const poner = (lista: TablaTamanos[]) => datos.setDatos([lista, categorias, productos]);

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 lg:p-6">
      <h1 className="text-xl font-bold text-texto">Precios por tamaño</h1>
      <AvisoOk>{aviso}</AvisoOk>

      {tablas.length === 0 && !nueva ? (
        <div className="card">
          <Vacio
            icono="tag"
            titulo="Todavía no hay listas de precios por tamaño"
            texto="Con una lista, cada torta se vende según para cuántas personas es."
            accion={
              <Boton icono="plus" onClick={() => setAbierta("nueva")}>
                Crear la primera lista
              </Boton>
            }
          />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Listas">
            {tablas.map((t) => (
              <Opcion key={t.id} activa={!nueva && actual?.id === t.id} onClick={() => ir(t.id)}>
                {t.nombre}
              </Opcion>
            ))}
            <Opcion activa={nueva} onClick={() => ir("nueva")}>
              + Lista
            </Opcion>
          </div>
          <Editor
            key={nueva ? "nueva" : actual!.id}
            tabla={actual}
            tablas={tablas}
            categorias={categorias}
            productos={productos}
            onSucia={setSucia}
            onGuardada={(t) => {
              setSucia(false);
              poner(tablas.some((x) => x.id === t.id) ? tablas.map((x) => (x.id === t.id ? t : x)) : [...tablas, t]);
              setAbierta(t.id);
              setAviso("Lista guardada.");
            }}
            onEliminada={(id) => {
              setSucia(false);
              poner(tablas.filter((x) => x.id !== id));
              setAbierta(null);
              setAviso("Lista eliminada.");
            }}
          />
        </>
      )}

      <Confirmar
        abierto={pendiente != null}
        titulo="¿Descartar los cambios?"
        texto="La lista tiene cambios sin guardar."
        etiquetaOk="Descartar"
        peligroso
        onCancel={() => setPendiente(null)}
        onOk={() => {
          setSucia(false);
          setAbierta(pendiente);
          setPendiente(null);
        }}
      />
    </div>
  );
}

function Editor({
  tabla,
  tablas,
  categorias,
  productos,
  onSucia,
  onGuardada,
  onEliminada,
}: {
  /** null = una lista nueva. */
  tabla: TablaTamanos | null;
  tablas: TablaTamanos[];
  categorias: Categoria[];
  productos: Producto[];
  onSucia: (sucia: boolean) => void;
  onGuardada: (t: TablaTamanos) => void;
  onEliminada: (id: number) => void;
}) {
  const [form, setForm] = useState<FormTabla>(() => (tabla ? formDe(tabla) : TABLA_NUEVA));
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [eliminando, setEliminando] = useState(false);

  const cambiar = (nuevo: FormTabla) => {
    setError("");
    setForm(nuevo);
    onSucia(true);
  };
  const cambiarFila = (clave: string, f: (x: FormTabla["filas"][number]) => FormTabla["filas"][number]) =>
    cambiar({ ...form, filas: form.filas.map((x) => (x.clave === clave ? f(x) : x)) });

  async function guardar() {
    const falta = errorDeTabla(form);
    if (falta) return setError(falta);
    setEnviando(true);
    setError("");
    try {
      const cuerpo = cuerpoDeTabla(form);
      onGuardada(tabla ? await apiPasteleria.editarTabla(tabla.id, cuerpo) : await apiPasteleria.crearTabla(cuerpo));
    } catch (e) {
      setError(mensajeDe(e, "No se pudo guardar la lista"));
    } finally {
      setEnviando(false);
    }
  }

  async function eliminar() {
    if (!tabla) return;
    setEnviando(true);
    try {
      await apiPasteleria.eliminarTabla(tabla.id);
      onEliminada(tabla.id);
    } catch (e) {
      setError(mensajeDe(e, "No se pudo eliminar la lista"));
    } finally {
      setEnviando(false);
      setEliminando(false);
    }
  }

  /** En qué OTRA lista está ya una categoría o un producto (cada uno admite una). */
  const enOtra = (campo: "categoriaId" | "productoId", id: number) =>
    tablas.find((t) => t.id !== tabla?.id && t.asignaciones.some((a) => a[campo] === id))?.nombre;
  const alternar = (lista: number[], id: number) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]);
  const vendibles = productos.filter((p) => !p.precioLibre);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <div className="card space-y-4 p-4">
        <Campo label="Nombre de la lista">
          <Input
            value={form.nombre}
            onChange={(e) => cambiar({ ...form, nombre: e.target.value })}
            maxLength={60}
            placeholder="Vainilla"
          />
        </Campo>

        <div>
          <div className="mb-1.5 grid grid-cols-[64px_minmax(0,1fr)_80px_28px] gap-1.5 sm:grid-cols-[72px_minmax(0,1fr)_96px_36px] sm:gap-2 text-[11px] font-bold uppercase tracking-wide text-texto-4">
            <span className="truncate">Personas</span>
            <span>Tamaño</span>
            <span>Precio (Bs)</span>
            <span />
          </div>
          <ul className="space-y-2">
            {form.filas.map((f, i) => (
              <li key={f.clave} className="grid grid-cols-[64px_minmax(0,1fr)_80px_28px] gap-1.5 sm:grid-cols-[72px_minmax(0,1fr)_96px_36px] sm:gap-2 items-center">
                <Input
                  inputMode="numeric"
                  aria-label={`Personas del tamaño ${i + 1}`}
                  value={f.personas}
                  onChange={(e) => cambiarFila(f.clave, (x) => conPersonas(x, e.target.value))}
                  className="px-2!"
                />
                <Input
                  aria-label={`Nombre del tamaño ${i + 1}`}
                  value={f.etiqueta}
                  onChange={(e) => cambiarFila(f.clave, (x) => ({ ...x, etiqueta: e.target.value }))}
                  maxLength={40}
                  placeholder="10 personas"
                  className="px-2!"
                />
                <InputMonto
                  aria-label={`Precio del tamaño ${i + 1}`}
                  value={f.precio}
                  onChange={(precio) => cambiarFila(f.clave, (x) => ({ ...x, precio }))}
                  placeholder="0,00"
                  className="px-2! font-bold"
                />
                <button
                  type="button"
                  aria-label={`Quitar el tamaño ${f.etiqueta || i + 1}`}
                  onClick={() => cambiar({ ...form, filas: form.filas.filter((x) => x.clave !== f.clave) })}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-texto-4 hover:bg-muted hover:text-danger-text"
                >
                  <Icon name="trash" size={16} />
                </button>
              </li>
            ))}
          </ul>
          <Boton
            type="button"
            variante="ghost"
            icono="plus"
            className="mt-2 w-full"
            disabled={form.filas.length >= MAXIMO_DE_TAMANOS}
            onClick={() =>
              cambiar({
                ...form,
                filas: [...form.filas, { clave: `n:${claveNueva()}`, id: null, etiqueta: "", personas: "", precio: "" }],
              })
            }
          >
            Agregar tamaño
          </Boton>
        </div>

        <SiNo
          activo={form.soloPorPedido}
          onCambiar={(soloPorPedido) => cambiar({ ...form, soloPorPedido })}
          etiqueta="Sólo por pedido"
          detalle="No se vende directo: se toma como pedido, con anticipo."
        />
      </div>

      <fieldset className="card space-y-3 p-4">
        <legend className="sr-only">Se usa en</legend>
        <p className="text-sm font-bold text-texto">Se usa en</p>
        <p className="text-xs text-texto-4">
          Una categoría entera o un producto suelto. La lista de un producto gana a la de su categoría.
        </p>
        <div className="grid gap-1 sm:grid-cols-2">
          {categorias.map((c) => {
            const otra = enOtra("categoriaId", c.id);
            const cuantos = productos.filter((p) => p.categoria?.id === c.id).length;
            return (
              <Casilla
                key={c.id}
                marcada={form.categorias.includes(c.id)}
                ocupada={otra}
                onCambiar={() => cambiar({ ...form, categorias: alternar(form.categorias, c.id) })}
              >
                Categoría «{c.nombre}» · {cuantos === 1 ? "1 producto" : `${cuantos} productos`}
              </Casilla>
            );
          })}
        </div>
        <details open={form.productos.length > 0}>
          <summary className="cursor-pointer text-[13px] font-semibold text-primary-700">Productos sueltos</summary>
          <div className="mt-2 grid gap-1 sm:grid-cols-2">
            {vendibles.map((p) => (
              <Casilla
                key={p.id}
                marcada={form.productos.includes(p.id)}
                ocupada={enOtra("productoId", p.id)}
                onCambiar={() => cambiar({ ...form, productos: alternar(form.productos, p.id) })}
              >
                {p.nombre}
              </Casilla>
            ))}
          </div>
        </details>
      </fieldset>

      <ErrorMsg>{error}</ErrorMsg>
      <div className="flex flex-wrap gap-2">
        {tabla && (
          <Boton type="button" variante="ghost" icono="trash" onClick={() => setEliminando(true)} disabled={enviando}>
            Eliminar lista
          </Boton>
        )}
        <Boton type="submit" className="flex-1" disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar lista"}
        </Boton>
      </div>

      <Confirmar
        abierto={eliminando}
        titulo={`¿Eliminar la lista «${tabla?.nombre}»?`}
        texto="Los productos que la usan dejan de venderse por tamaño."
        etiquetaOk="Eliminar lista"
        peligroso
        procesando={enviando}
        onCancel={() => setEliminando(false)}
        onOk={() => void eliminar()}
      />
    </form>
  );
}

function Casilla({
  marcada,
  ocupada,
  onCambiar,
  children,
}: {
  marcada: boolean;
  /** El nombre de la otra lista que ya lo tiene. */
  ocupada?: string;
  onCambiar: () => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={`flex items-start gap-2 rounded-lg px-2 py-1.5 text-[13px] ${ocupada ? "text-texto-4" : "cursor-pointer text-texto-2 hover:bg-muted"}`}
    >
      <input
        type="checkbox"
        checked={marcada}
        disabled={!!ocupada && !marcada}
        onChange={onCambiar}
        className="mt-0.5 h-4 w-4 accent-[var(--color-primary-boton)]"
      />
      <span>
        {children}
        {ocupada && <span className="block text-[11px]">En «{ocupada}»</span>}
      </span>
    </label>
  );
}
