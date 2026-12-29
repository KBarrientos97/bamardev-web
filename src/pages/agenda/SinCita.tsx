import { useState } from "react";
import { Boton, Campo, ErrorMsg, Input, Modal, Select, Vacio } from "../../components/ui";
import { apiAgenda, esperaDelConflicto, mensajeDe } from "../../lib/agenda/apiAgenda";
import { profesionalesParaCola } from "../../lib/agenda/cola";
import { duracionTexto } from "../../lib/agenda/horaAgenda";
import type { Cita } from "../../lib/agenda/tiposAgenda";
import { useApi } from "../../lib/useApi";
import { useBloqueoCupo } from "../../lib/useBloqueoCupo";

/** El backend exige un nombre; sin teléfono no crea ficha de cliente. */
const SIN_NOMBRE = "Sin nombre";

/**
 * El que llega sin turno: servicio y «Atender». Lo anota en la cola y arranca
 * la cita en el mismo toque; si nadie está libre, queda en la cola y se dice
 * cuánto falta. «Dejar en la cola» es para cuando se sabe que va a esperar.
 */
export default function SinCita({
  sucursalId,
  onClose,
  onListo,
}: {
  sucursalId: number;
  onClose: () => void;
  /** `atendida` viene sólo si arrancó; si no, quedó esperando. */
  onListo: (aviso: string, atendida?: Cita) => void;
}) {
  const servicios = useApi(() => apiAgenda.servicios(), []);
  const recursos = useApi(() => apiAgenda.recursos(), []);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [elegidos, setElegidos] = useState<number[]>([]);
  const [preferido, setPreferido] = useState<number | "">("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState<"atender" | "cola" | null>(null);
  // Plan Emprendedor: anotar en la cola no consume; atender sí (§2.3).
  const {
    verificar: hayLugarParaCita,
    manejarError: rechazoPorCupo,
    registrar: registrarConsumo,
  } = useBloqueoCupo("CITA");

  // Sólo profesionales (no cabinas) que hacen todo lo elegido: el backend
  // rechaza (400) un preferido que no lo hace.
  const deLaSucursal = profesionalesParaCola(recursos.datos ?? [], elegidos, sucursalId);
  // Si cambian los servicios y el elegido ya no los hace, vuelve al primero libre.
  const preferidoValido = preferido !== "" && deLaSucursal.some((r) => r.id === preferido) ? preferido : "";

  async function enviar(atender: boolean) {
    setError("");
    if (elegidos.length === 0) return setError("Elegí al menos un servicio.");
    // Sin cupo ni créditos no se anota: se abre la hoja de compra.
    if (atender && !hayLugarParaCita()) return;
    const quien = nombre.trim() || SIN_NOMBRE;
    const tel = telefono.replace(/\D/g, "");
    setEnviando(atender ? "atender" : "cola");
    let enCola: Cita;
    try {
      enCola = await apiAgenda.agregarACola({
        sucursalId,
        // Vacío no se manda, para no chocar con el teléfono único.
        cliente: tel ? { nombre: quien, telefono: tel } : { nombre: quien },
        servicioIds: elegidos,
        ...(preferidoValido !== "" ? { recursoPreferidoId: preferidoValido } : {}),
      });
    } catch (e) {
      setError(mensajeDe(e, "No se pudo agregar a la cola"));
      setEnviando(null);
      return;
    }
    if (!atender) return onListo(`${quien} quedó en la cola.`);
    // Desde acá ya está anotado: cualquier problema cierra la hoja y lo deja en
    // la cola (reintentar desde el formulario lo anotaría dos veces).
    try {
      const atendida = await apiAgenda.atenderAhora(
        enCola.id,
        preferidoValido === "" ? undefined : preferidoValido,
      );
      registrarConsumo(atendida);
      const con = atendida.lineas[0]?.recurso;
      onListo(`Atendiendo a ${quien}${con ? ` con ${con}` : ""}.`, atendida);
    } catch (e) {
      if (rechazoPorCupo(e)) return onListo(`${quien} quedó en la cola.`);
      const espera = esperaDelConflicto(e);
      onListo(
        espera === null
          ? `${quien} quedó en la cola. ${mensajeDe(e)}`
          : `${quien} quedó en la cola: no hay nadie libre ahora, espera ~${duracionTexto(espera)}.`,
      );
    }
  }

  return (
    <Modal
      abierto
      titulo="Sin cita"
      onClose={onClose}
      ancho="max-w-md"
      cerrarAlClicAfuera={false}
      acciones={
        <>
          {error && (
            <div className="w-full">
              <ErrorMsg>{error}</ErrorMsg>
            </div>
          )}
          <Boton variante="ghost" onClick={() => enviar(false)} disabled={enviando !== null}>
            Dejar en la cola
          </Boton>
          <Boton onClick={() => enviar(true)} disabled={enviando !== null}>
            {enviando === "atender" ? "Atendiendo…" : "Atender"}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-texto-2">¿Qué se hace?</p>
          {servicios.cargando ? (
            <p className="text-[13px] text-texto-3">Cargando…</p>
          ) : (servicios.datos ?? []).length === 0 ? (
            <Vacio icono="calendar" titulo="No hay servicios cargados" />
          ) : (
            <div className="flex flex-wrap gap-2">
              {(servicios.datos ?? [])
                // Sin duración el servidor lo rechaza (ver NuevaCita).
                .filter((s) => s.activo !== false && s.duracionMin != null)
                .map((s) => {
                  const marcado = elegidos.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={marcado}
                      onClick={() =>
                        setElegidos((xs) => (marcado ? xs.filter((x) => x !== s.id) : [...xs, s.id]))
                      }
                      className={`rounded-full px-3.5 py-2 text-[13px] font-semibold ${
                        marcado ? "bg-primary-boton text-white" : "border border-borde bg-white text-texto-2 hover:bg-muted"
                      }`}
                    >
                      {s.nombre}
                    </button>
                  );
                })}
            </div>
          )}
        </div>
        {deLaSucursal.length > 1 && (
          <Campo label="Con quién">
            <Select
              aria-label="Con quién"
              value={preferidoValido}
              onChange={(e) => setPreferido(e.target.value ? Number(e.target.value) : "")}
            >
              <option value="">El primero libre</option>
              {deLaSucursal.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
            </Select>
          </Campo>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Nombre (opcional)">
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </Campo>
          <Campo label="Teléfono (opcional)">
            <Input type="tel" inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
          </Campo>
        </div>
      </div>
    </Modal>
  );
}
