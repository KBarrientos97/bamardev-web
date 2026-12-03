import { useRef, useState } from "react";
import { Boton, Campo, Confirmar, ErrorMsg, Input, Modal } from "../../../components/ui";
import { apiMetas } from "../../../lib/diaADia/api";
import { MAX_NOTA_META, validarAporte, type BorradorAporte } from "../../../lib/diaADia/diaADia";
import type { MetaAhorro } from "../../../lib/diaADia/tipos";
import { fmtPlata } from "../../../lib/format";
import { enfocaSolo } from "../../../lib/nutricion/foco";
import { nuevaClaveDeEnvio } from "../../../lib/recetas/apiProduccion";
import { useAtrasConCambios } from "../../../lib/useAtrasConCambios";
import { useAvisoAlCerrar } from "../../../lib/useAvisoAlCerrar";
import { CampoBs } from "./FormMeta";

/**
 * «Guardé plata» (CONTRATO-dia-a-dia-tablero-movil-2dic §5.2): cuánto (vacío),
 * qué día (hoy) y una nota. Es una libreta: no mueve la caja. Si hoy quedó
 * plata, una línea lo dice para tenerlo a mano (no se escribe solo en el
 * campo).
 *
 * Un solo envío: el botón se apaga en vuelo y la clave nace al abrir (la misma
 * dos veces devuelve la meta sin anotar otra vez).
 */
export function FormAporte({
  meta,
  hoy,
  hoyQueda,
  onClose,
  onGuardado,
}: {
  meta: MetaAhorro;
  hoy: string;
  /** Lo que quedó hoy en el negocio entero; null si no se sabe. */
  hoyQueda: number | null;
  onClose: () => void;
  /** Se anotó: la meta como quedó y lo que se anotó. */
  onGuardado: (meta: MetaAhorro, monto: number) => void;
}) {
  const [inicial] = useState<BorradorAporte>({ monto: "", fecha: hoy, nota: "" });
  const [borrador, setBorrador] = useState<BorradorAporte>(inicial);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const enVuelo = useRef(false);
  const [clave] = useState(nuevaClaveDeEnvio);
  const cambiar = (campo: keyof BorradorAporte) => (valor: string) => setBorrador((b) => ({ ...b, [campo]: valor }));

  /**
   * «Salir sin guardar» (3-dic): con algo escrito (o el día cambiado), la X,
   * Cancelar, Escape y el atrás del navegador preguntan antes de perderlo.
   * Sin tocar nada, cierra directo.
   */
  const [saliendo, setSaliendo] = useState(false);
  const cambiado = (["monto", "fecha", "nota"] as const).some((c) => borrador[c] !== inicial[c]);
  const cerrar = () => {
    if (guardando || saliendo) return;
    if (cambiado) setSaliendo(true);
    else onClose();
  };
  useAtrasConCambios(cambiado && !guardando, cerrar);
  useAvisoAlCerrar(cambiado);

  async function guardar() {
    if (enVuelo.current) return;
    const leido = validarAporte(borrador, hoy);
    if ("error" in leido) {
      setError(leido.error);
      return;
    }
    enVuelo.current = true;
    setGuardando(true);
    setError("");
    try {
      const guardada = await apiMetas.aportar(meta.id, { ...leido.input, clienteRequestId: clave });
      onGuardado(guardada, leido.input.monto);
    } catch (e) {
      // El del backend tal cual («El día no puede ser futuro»).
      setError(e instanceof Error ? e.message : "No se pudo anotar lo que guardaste.");
      enVuelo.current = false;
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
    <Modal
      abierto
      titulo="Guardé plata"
      subtitulo={meta.nombre}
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
        {hoyQueda != null && Math.round(hoyQueda * 100) > 0 && (
          <p className="rounded-xl bg-primary-50 px-3.5 py-2.5 text-[13px] font-semibold text-primary-700">
            Hoy te quedaron {fmtPlata(hoyQueda)}
          </p>
        )}
        <Campo label="¿Cuánto guardaste?">
          <CampoBs value={borrador.monto} onChange={cambiar("monto")} autoFocus={enfocaSolo()} />
        </Campo>
        <Campo label="¿Qué día?">
          <Input type="date" max={hoy} value={borrador.fecha} onChange={(e) => cambiar("fecha")(e.target.value)} />
        </Campo>
        <Campo label="Nota (opcional)">
          <Input value={borrador.nota} maxLength={MAX_NOTA_META} onChange={(e) => cambiar("nota")(e.target.value)} />
        </Campo>
        <ErrorMsg>{error}</ErrorMsg>
        <p className="text-xs text-texto-3">Es una libreta: no mueve la caja.</p>
      </div>
    </Modal>
    <Confirmar
      abierto={saliendo}
      titulo="Salir sin guardar"
      texto="Todavía no anotaste lo que guardaste. Si salís ahora, se pierde lo que escribiste."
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
