import { useRef, useState } from "react";
import InputMonto from "../../../components/InputMonto";
import { Boton, Campo, Confirmar, ErrorMsg, Input, Modal } from "../../../components/ui";
import { apiMetas } from "../../../lib/diaADia/api";
import {
  BORRADOR_VACIO,
  MAX_NOMBRE_META,
  MAX_NOTA_META,
  cambiosDeMeta,
  validarMeta,
  type BorradorMeta,
} from "../../../lib/diaADia/diaADia";
import type { MetaAhorro } from "../../../lib/diaADia/tipos";
import { montoParaEditar } from "../../../lib/montoTecleado";
import { enfocaSolo } from "../../../lib/nutricion/foco";
import { useAtrasConCambios } from "../../../lib/useAtrasConCambios";
import { useAvisoAlCerrar } from "../../../lib/useAvisoAlCerrar";

/**
 * Un campo de plata con «Bs» delante. La etiqueta del campo es la pregunta
 * («¿Cuánto necesitás?»); el «Bs» es de adorno (no entra en su nombre).
 */
export function CampoBs({
  value,
  onChange,
  autoFocus,
}: {
  value: string;
  onChange: (texto: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="text-sm font-semibold text-texto-3">
        Bs
      </span>
      <InputMonto value={value} onChange={onChange} autoFocus={autoFocus} />
    </span>
  );
}

/**
 * «Nueva meta» / «Editar meta»: para qué es, cuánto necesitás, para cuándo
 * (opcional) y una nota (opcional). La nueva arranca toda vacía; la edición,
 * con lo que la meta ya tiene, y manda sólo lo que cambió. Ningún campo toma el
 * foco solo con el dedo. Un solo envío: el botón se apaga en vuelo.
 */
export function FormMeta({
  meta,
  hoy,
  onClose,
  onGuardada,
}: {
  /** null = una nueva. */
  meta: MetaAhorro | null;
  hoy: string;
  onClose: () => void;
  /** Se guardó: lo que devolvió el backend, y si era nueva. */
  onGuardada: (meta: MetaAhorro, nueva: boolean) => void;
}) {
  const [inicial] = useState<BorradorMeta>(() =>
    meta
      ? { nombre: meta.nombre, monto: montoParaEditar(meta.monto), fecha: meta.fechaLimite ?? "", nota: meta.nota ?? "" }
      : BORRADOR_VACIO,
  );
  const [borrador, setBorrador] = useState<BorradorMeta>(inicial);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const enVuelo = useRef(false);
  const cambiar = (campo: keyof BorradorMeta) => (valor: string) => setBorrador((b) => ({ ...b, [campo]: valor }));

  /**
   * «Salir sin guardar» (3-dic): con algo escrito (o cambiado en una edición),
   * la X, Cancelar, Escape y el atrás del navegador preguntan antes de
   * perderlo. Una nueva vacía o una edición sin tocar cierran directo.
   */
  const [saliendo, setSaliendo] = useState(false);
  const cambiado = (["nombre", "monto", "fecha", "nota"] as const).some((c) => borrador[c] !== inicial[c]);
  const cerrar = () => {
    if (guardando || saliendo) return;
    if (cambiado) setSaliendo(true);
    else onClose();
  };
  useAtrasConCambios(cambiado && !guardando, cerrar);
  useAvisoAlCerrar(cambiado);

  async function guardar() {
    if (enVuelo.current) return;
    const leido = validarMeta(borrador, hoy, meta?.fechaLimite ?? null);
    if ("error" in leido) {
      setError(leido.error);
      return;
    }
    const cambios = meta ? cambiosDeMeta(meta, leido.input) : null;
    // Una edición sin cambios no viaja: se cierra y listo.
    if (meta && cambios && Object.keys(cambios).length === 0) {
      onClose();
      return;
    }
    enVuelo.current = true;
    setGuardando(true);
    setError("");
    try {
      const guardada = meta ? await apiMetas.editar(meta.id, cambios ?? {}) : await apiMetas.crear(leido.input);
      onGuardada(guardada, meta == null);
    } catch (e) {
      // El del backend tal cual («Podés tener hasta 20 metas a la vez»).
      setError(e instanceof Error ? e.message : "No se pudo guardar la meta.");
      enVuelo.current = false;
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
    <Modal
      abierto
      titulo={meta ? "Editar meta" : "Nueva meta"}
      ancho="max-w-md"
      cerrarAlClicAfuera={false}
      onClose={cerrar}
      acciones={
        <>
          <Boton variante="ghost" className="min-h-11" onClick={cerrar} disabled={guardando}>
            Cancelar
          </Boton>
          <Boton icono="save" className="min-h-11" onClick={() => void guardar()} disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <Campo label="¿Para qué es?">
          <Input
            value={borrador.nombre}
            maxLength={MAX_NOMBRE_META}
            placeholder="Ej.: Cocina nueva"
            autoFocus={enfocaSolo()}
            onChange={(e) => cambiar("nombre")(e.target.value)}
          />
        </Campo>
        <Campo label="¿Cuánto necesitás?">
          <CampoBs value={borrador.monto} onChange={cambiar("monto")} />
        </Campo>
        <Campo label="¿Para cuándo? (opcional)">
          <Input type="date" min={hoy} value={borrador.fecha} onChange={(e) => cambiar("fecha")(e.target.value)} />
        </Campo>
        <Campo label="Nota (opcional)">
          <Input value={borrador.nota} maxLength={MAX_NOTA_META} onChange={(e) => cambiar("nota")(e.target.value)} />
        </Campo>
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
    <Confirmar
      abierto={saliendo}
      titulo="Salir sin guardar"
      texto={
        meta
          ? "Tenés cambios en la meta que todavía no guardaste. Si salís ahora, se pierden."
          : "Tenés una meta a medio cargar. Si salís ahora, se pierde lo que escribiste."
      }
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
