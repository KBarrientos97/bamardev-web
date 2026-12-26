import { useState, type ReactNode } from "react";
import { EncabezadoPagina } from "../../components/filtros";
import { Icon } from "../../components/Icon";
import { AvisoOk, Boton, Campo, Cargando, Confirmar, ErrorMsg, Input, Modal, Vacio, useAviso } from "../../components/ui";
import { mensajeDe } from "../../lib/agenda/apiAgenda";
import { useSucursalAgenda } from "../../lib/agenda/useSucursalAgenda";
import { apiJaulas, type JaulaConfig, type Tamano } from "../../lib/jaulas/apiJaulas";
import { reordenar, TAMANOS, textoTamanoJaula } from "../../lib/jaulas/jaulas";
import { useApi } from "../../lib/useApi";
import { SelectorSucursal } from "./piezas";

/**
 * Configuración › Jaulas de espera: las jaulas de cada sucursal, con su
 * nombre y su tamaño, en el orden en que se ven en el tablero. Se apagan las
 * que se rompieron (y se prenden de nuevo) y se quitan las que ya no están; el
 * historial de las quitadas se conserva. Una jaula con una mascota adentro no
 * se apaga ni se quita: el backend responde 409 y se muestra su mensaje.
 */
export default function ConfigJaulas() {
  const suc = useSucursalAgenda();
  if (!suc.listo) return <Cargando />;
  return (
    <ListaJaulas
      sucursalId={suc.sucursalId}
      selector={
        suc.elegir ? (
          <SelectorSucursal sucursales={suc.sucursales} valor={suc.sucursalId} onCambiar={suc.setSucursalId} />
        ) : null
      }
    />
  );
}

type Edicion = { tipo: "nueva" } | { tipo: "editar"; jaula: JaulaConfig };

function ListaJaulas({ sucursalId, selector }: { sucursalId: number | null; selector: ReactNode }) {
  const lista = useApi(() => apiJaulas.lista(sucursalId), [sucursalId], { clave: sucursalId });
  const jaulas = lista.datos?.jaulas ?? [];
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [quitar, setQuitar] = useState<JaulaConfig | null>(null);
  const [error, setError] = useState("");
  const [aviso, mostrarAviso] = useAviso();
  const [ocupado, setOcupado] = useState(false);

  const hacer = async (accion: () => Promise<unknown>, ok: string) => {
    setError("");
    setOcupado(true);
    try {
      await accion();
      if (ok) mostrarAviso(ok);
    } catch (e) {
      setError(mensajeDe(e, "No se pudo guardar"));
    } finally {
      setOcupado(false);
      lista.recargar();
    }
  };

  const mover = (j: JaulaConfig, hacia: "arriba" | "abajo") =>
    void hacer(async () => {
      for (const c of reordenar(jaulas, j.id, hacia)) await apiJaulas.editar(c.id, { orden: c.orden });
    }, "");

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <EncabezadoPagina
        titulo="Jaulas de espera"
        subtitulo={
          lista.datos
            ? `${lista.datos.sucursal.nombre} · en este orden se ven en el tablero`
            : "Las jaulas de cada sucursal, con su tamaño."
        }
        accion={
          <Boton icono="plus" onClick={() => setEdicion({ tipo: "nueva" })} disabled={!lista.datos}>
            Nueva jaula
          </Boton>
        }
      />
      {selector && <div className="flex justify-end">{selector}</div>}

      <AvisoOk>{aviso}</AvisoOk>
      <ErrorMsg>{error}</ErrorMsg>
      <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>

      {!lista.datos ? (
        lista.cargando && <Cargando />
      ) : jaulas.length === 0 ? (
        <div className="card">
          <Vacio
            icono="jaula"
            titulo="Todavía no hay jaulas"
            texto="Cargá cada jaula con su tamaño: así el tablero sugiere dónde va cada mascota."
          />
        </div>
      ) : (
        <ul className="divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-white">
          {jaulas.map((j, i) => (
            <li key={j.id} data-jaula={j.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="flex flex-col">
                <button
                  type="button"
                  aria-label={`Subir ${j.nombre}`}
                  disabled={ocupado || i === 0}
                  onClick={() => mover(j, "arriba")}
                  className="rounded-md p-1 text-texto-3 hover:bg-muted disabled:opacity-30"
                >
                  <Icon name="arrowUp" size={16} />
                </button>
                <button
                  type="button"
                  aria-label={`Bajar ${j.nombre}`}
                  disabled={ocupado || i === jaulas.length - 1}
                  onClick={() => mover(j, "abajo")}
                  className="rounded-md p-1 text-texto-3 hover:bg-muted disabled:opacity-30"
                >
                  <Icon name="arrowDown" size={16} />
                </button>
              </div>
              <div className="min-w-0 flex-1">
                <p className={`truncate text-[14px] font-semibold ${j.activa ? "text-texto" : "text-texto-4 line-through"}`}>
                  {j.nombre}
                </p>
                <p className="text-[12px] text-texto-3">
                  {textoTamanoJaula(j.tamano)}
                  {!j.activa && " · apagada"}
                  {j.ocupada && " · con una mascota adentro"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Boton
                  variante="ghost"
                  className="!px-3 !py-1.5"
                  disabled={ocupado}
                  onClick={() =>
                    void hacer(
                      () => apiJaulas.editar(j.id, { activa: !j.activa }),
                      j.activa ? `${j.nombre} quedó apagada: no aparece en el tablero.` : `${j.nombre} volvió al tablero.`,
                    )
                  }
                >
                  {j.activa ? "Apagar" : "Prender"}
                </Boton>
                <Boton variante="ghost" className="!px-3 !py-1.5" disabled={ocupado} onClick={() => setEdicion({ tipo: "editar", jaula: j })}>
                  Editar
                </Boton>
                <button
                  type="button"
                  aria-label={`Quitar ${j.nombre}`}
                  disabled={ocupado}
                  onClick={() => setQuitar(j)}
                  className="rounded-lg p-2 text-texto-3 hover:bg-danger-bg hover:text-danger-text disabled:opacity-40"
                >
                  <Icon name="trash" size={17} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {edicion && (
        <EditorJaula
          jaula={edicion.tipo === "editar" ? edicion.jaula : null}
          sucursalId={sucursalId}
          onClose={() => setEdicion(null)}
          onListo={(texto) => {
            setEdicion(null);
            mostrarAviso(texto);
            lista.recargar();
          }}
        />
      )}
      <Confirmar
        abierto={!!quitar}
        titulo={quitar ? `¿Quitar ${quitar.nombre}?` : "Quitar"}
        texto="Deja de existir en el tablero. Lo que pasó en ella sigue en el historial."
        etiquetaOk="Quitar"
        peligroso
        procesando={ocupado}
        onCancel={() => setQuitar(null)}
        onOk={() => {
          const j = quitar;
          if (!j) return;
          void hacer(() => apiJaulas.quitar(j.id), `${j.nombre} se quitó.`).then(() => setQuitar(null));
        }}
      />
    </div>
  );
}

function EditorJaula({
  jaula,
  sucursalId,
  onClose,
  onListo,
}: {
  jaula: JaulaConfig | null;
  sucursalId: number | null;
  onClose: () => void;
  onListo: (aviso: string) => void;
}) {
  const [nombre, setNombre] = useState(jaula?.nombre ?? "");
  const [tamano, setTamano] = useState<Tamano | "">(jaula?.tamano ?? "");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const guardar = async () => {
    if (!nombre.trim()) return setError("Poné un nombre a la jaula.");
    if (!tamano) return setError("Elegí el tamaño de la jaula.");
    setError("");
    setEnviando(true);
    try {
      if (jaula) {
        await apiJaulas.editar(jaula.id, { nombre: nombre.trim(), tamano });
        onListo("Jaula guardada.");
      } else {
        await apiJaulas.crear({ nombre: nombre.trim(), tamano, ...(sucursalId != null ? { sucursalId } : {}) });
        onListo(`${nombre.trim()} quedó lista para usar.`);
      }
    } catch (e) {
      setError(mensajeDe(e, "No se pudo guardar la jaula"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal
      abierto
      titulo={jaula ? `Editar ${jaula.nombre}` : "Nueva jaula"}
      onClose={onClose}
      cerrarAlClicAfuera={false}
      ancho="max-w-md"
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose} disabled={enviando}>
            Cancelar
          </Boton>
          <Boton onClick={() => void guardar()} disabled={enviando}>
            {enviando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        <Campo label="Nombre" hint="Como la llaman en el local: «Chica 1», «La de la ventana».">
          <Input value={nombre} maxLength={40} onChange={(e) => setNombre(e.target.value)} autoFocus />
        </Campo>
        <div>
          <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">Tamaño</span>
          <div role="radiogroup" aria-label="Tamaño" className="flex gap-2">
            {TAMANOS.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={tamano === t}
                onClick={() => setTamano(t)}
                className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                  tamano === t ? "border-primary bg-primary-50 text-primary-700" : "border-borde bg-white text-texto-2 hover:bg-muted"
                }`}
              >
                {textoTamanoJaula(t)}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-texto-4">Una mascota entra en una jaula de su tamaño o más grande.</p>
        </div>
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}
