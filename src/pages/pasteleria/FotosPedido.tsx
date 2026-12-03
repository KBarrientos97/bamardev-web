import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { Confirmar, ErrorMsg } from "../../components/ui";
import VisorFotos from "../../components/VisorFotos";
import { apiPasteleria } from "../../lib/pasteleria/api";
import { claveNueva } from "../../lib/pasteleria/claves";
import type { FotoPorSubir } from "../../lib/pasteleria/enCurso";
import { prepararFotoDePedido } from "../../lib/pasteleria/fotos";
import { MAXIMO_DE_FOTOS, mensajeDe } from "../../lib/pasteleria/reglas";
import type { FotoPedido, PedidoEncargo } from "../../lib/pasteleria/tipos";

/** Las fotos de referencia de un pedido (hasta 3). */

const CUADRO = "relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-borde bg-muted";

/** El botón «+ Foto»: achica la foto en el equipo antes de entregarla. */
function SumarFoto({ onFoto, ocupado }: { onFoto: (foto: Blob) => void | Promise<void>; ocupado?: boolean }) {
  const [error, setError] = useState("");
  const [preparando, setPreparando] = useState(false);
  async function elegir(archivo: File | undefined) {
    if (!archivo) return;
    setError("");
    setPreparando(true);
    try {
      await onFoto(await prepararFotoDePedido(archivo));
    } catch (e) {
      setError(mensajeDe(e, "No se pudo usar esa foto. Probá con otra."));
    } finally {
      setPreparando(false);
    }
  }
  const apagado = ocupado || preparando;
  return (
    <>
      {/* `relative`: sin esto el input `sr-only` (absoluto) se ubicaba contra el
          <main>, y la pantalla entera se corría hacia arriba dejando un hueco
          debajo de «Continuar» (3-dic, la laptop de la pastelería). */}
      <label
        className={`relative flex h-20 w-20 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-borde text-[12px] font-semibold text-texto-3 focus-within:border-primary hover:border-primary hover:text-primary-700 ${apagado ? "pointer-events-none opacity-50" : ""}`}
      >
        <Icon name="camara" size={18} />
        {apagado ? "Un momento…" : "+ Foto"}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label="Agregar una foto de referencia"
          disabled={apagado}
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            e.target.value = "";
            void elegir(archivo);
          }}
        />
      </label>
      {error && (
        <div className="w-full">
          <ErrorMsg>{error}</ErrorMsg>
        </div>
      )}
    </>
  );
}

/** Al tomar el pedido: las fotos quedan en el equipo y suben después de guardarlo. */
export function FotosDelBorrador({
  fotos,
  onAgregar,
  onQuitar,
}: {
  fotos: FotoPorSubir[];
  onAgregar: (foto: FotoPorSubir) => void;
  onQuitar: (clave: string) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-semibold text-texto-2">Fotos de referencia (hasta {MAXIMO_DE_FOTOS})</p>
      <div className="flex flex-wrap gap-2">
        {fotos.map((f, i) => (
          <div key={f.clave} className={CUADRO}>
            <img src={f.url} alt={`Foto de referencia ${i + 1}`} className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => onQuitar(f.clave)}
              aria-label={`Quitar la foto ${i + 1}`}
              className="absolute right-1 top-1 rounded-full bg-slate-900/70 p-1 text-white"
            >
              <Icon name="close" size={13} />
            </button>
          </div>
        ))}
        {fotos.length < MAXIMO_DE_FOTOS && (
          <SumarFoto onFoto={(archivo) => onAgregar({ clave: claveNueva(), archivo, url: URL.createObjectURL(archivo) })} />
        )}
      </div>
    </div>
  );
}

/** Las URL de las fotos guardadas: se bajan con la sesión y se liberan al salir. */
function useUrls(fotos: FotoPedido[]) {
  const [urls, setUrls] = useState<Record<number, string>>({});
  const pedidas = useRef(new Map<number, string>());
  const montado = useRef(true);
  const llave = fotos.map((f) => f.id).join(",");
  // Va primero: las bajadas de abajo miran `montado`.
  useEffect(() => {
    montado.current = true;
    const guardadas = pedidas.current;
    return () => {
      montado.current = false;
      for (const url of guardadas.values()) if (url) URL.revokeObjectURL?.(url);
      guardadas.clear();
    };
  }, []);
  useEffect(() => {
    for (const f of fotos) {
      if (pedidas.current.has(f.id)) continue;
      pedidas.current.set(f.id, "");
      apiPasteleria
        .fotoComoUrl(f.url)
        .then((url) => {
          // Una foto que llega después de sumar otra se muestra igual; sólo
          // se descarta si la pantalla ya no está.
          if (!montado.current) return URL.revokeObjectURL?.(url);
          pedidas.current.set(f.id, url);
          setUrls((u) => ({ ...u, [f.id]: url }));
        })
        // Se vuelve a pedir en la próxima lectura del pedido.
        .catch(() => pedidas.current.delete(f.id));
    }
    // `fotos` cambia de identidad en cada lectura; la llave dice si cambiaron de verdad.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llave]);
  return urls;
}

/** En el detalle: ver, sumar y quitar las fotos de un pedido guardado. */
export function FotosGuardadas({
  pedido,
  editable,
  onCambio,
}: {
  pedido: PedidoEncargo;
  /** Sólo en pedidos abiertos y con `pedidos_encargo.tomar`. */
  editable: boolean;
  /** El pedido como quedó, o null si hay que volver a leerlo. */
  onCambio: (pedido: PedidoEncargo | null) => void;
}) {
  const urls = useUrls(pedido.fotos);
  const [viendo, setViendo] = useState<number | null>(null);
  const [quitando, setQuitando] = useState<FotoPedido | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  // La clave de la subida en curso: un reintento de la misma foto no la duplica.
  const pendiente = useRef<{ foto: Blob; clave: string } | null>(null);

  async function subir(foto: Blob, clave = claveNueva()) {
    setError("");
    setOcupado(true);
    pendiente.current = { foto, clave };
    try {
      onCambio(await apiPasteleria.subirFoto(pedido.id, foto, clave));
      pendiente.current = null;
    } catch (e) {
      setError(mensajeDe(e, "No se pudo subir la foto."));
      onCambio(null);
    } finally {
      setOcupado(false);
    }
  }

  async function quitar(f: FotoPedido) {
    setError("");
    setOcupado(true);
    try {
      onCambio(await apiPasteleria.quitarFoto(pedido.id, f.id));
    } catch (e) {
      setError(mensajeDe(e, "No se pudo quitar la foto."));
      onCambio(null);
    } finally {
      setOcupado(false);
      setQuitando(null);
    }
  }

  if (!editable && pedido.fotos.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-[13px] font-semibold text-texto-2">Fotos de referencia</p>
      <div className="flex flex-wrap gap-2">
        {pedido.fotos.map((f, i) => (
          <div key={f.id} className={CUADRO}>
            <button
              type="button"
              onClick={() => setViendo(i)}
              disabled={!urls[f.id]}
              aria-label={`Ver la foto ${i + 1}`}
              className="h-full w-full"
            >
              {urls[f.id] ? (
                <img src={urls[f.id]} alt={`Foto de referencia ${i + 1}`} className="h-full w-full object-cover" />
              ) : (
                <span className="text-[11px] text-texto-4">Cargando…</span>
              )}
            </button>
            {editable && (
              <button
                type="button"
                onClick={() => setQuitando(f)}
                aria-label={`Quitar la foto ${i + 1}`}
                className="absolute right-1 top-1 rounded-full bg-slate-900/70 p-1 text-white"
              >
                <Icon name="close" size={13} />
              </button>
            )}
          </div>
        ))}
        {editable && pedido.fotos.length < MAXIMO_DE_FOTOS && <SumarFoto ocupado={ocupado} onFoto={(b) => subir(b)} />}
      </div>
      <ErrorMsg
        onReintentar={
          pendiente.current ? () => void subir(pendiente.current!.foto, pendiente.current!.clave) : undefined
        }
      >
        {error}
      </ErrorMsg>
      {viendo != null && (
        <VisorFotos
          fotos={pedido.fotos.map((f, i) => ({ url: urls[f.id], titulo: `Foto ${i + 1}` }))}
          inicial={viendo}
          titulo={`${pedido.codigo} · ${pedido.clienteNombre}`}
          onCerrar={() => setViendo(null)}
        />
      )}
      <Confirmar
        abierto={!!quitando}
        titulo="¿Quitar esta foto?"
        texto="Se borra del pedido."
        etiquetaOk="Quitar foto"
        peligroso
        procesando={ocupado}
        onCancel={() => setQuitando(null)}
        onOk={() => quitando && void quitar(quitando)}
      />
    </div>
  );
}
