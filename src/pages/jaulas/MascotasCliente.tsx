import { useState } from "react";
import { Icon } from "../../components/Icon";
import { Boton, Confirmar, ErrorMsg, Modal } from "../../components/ui";
import { mensajeDe } from "../../lib/agenda/apiAgenda";
import { apiMascotas, type Mascota } from "../../lib/jaulas/apiJaulas";
import {
  cuerpoMascota,
  faltaEnMascota,
  FORM_MASCOTA_VACIO,
  formDeMascota,
  textoTamanoMascota,
  type FormMascota,
} from "../../lib/jaulas/jaulas";
import { tienePermiso } from "../../lib/permisos";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";
import { Rotulo } from "../agenda/piezas";
import { CamposMascota, IconoMascota } from "./piezas";

/**
 * Las mascotas del cliente, en su ficha (sólo con la feature `jaulas`): las
 * que trae a la peluquería, con su tamaño y lo que hay que saber de cada una.
 * Desde acá se agregan, se corrigen y se dan de baja (la que ya no viene). La
 * dada de baja no se borra: su historial en las jaulas sigue.
 */
export default function MascotasCliente({ clienteId }: { clienteId: number }) {
  const { negocio, usuario } = useAuth();
  if (!negocio?.features?.includes("jaulas")) return null;
  // Lo mismo que pide el backend para cargarlas: quien mete en las jaulas o
  // quien edita clientes.
  const edita = tienePermiso(usuario, "jaulas.gestionar") || tienePermiso(usuario, "cliente.editar");
  return <ListaMascotas clienteId={clienteId} edita={edita} />;
}

type Edicion = { tipo: "nueva" } | { tipo: "editar"; mascota: Mascota };

function ListaMascotas({ clienteId, edita }: { clienteId: number; edita: boolean }) {
  const mascotas = useApi(() => apiMascotas.delCliente(clienteId), [clienteId], { clave: clienteId });
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [baja, setBaja] = useState<Mascota | null>(null);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const lista = mascotas.datos ?? [];

  const darDeBaja = async (m: Mascota) => {
    setError("");
    setEnviando(true);
    try {
      await apiMascotas.editar(m.id, { activa: false });
    } catch (e) {
      // La que está en una jaula ahora no se da de baja (409 MASCOTA_EN_JAULA).
      setError(mensajeDe(e, "No se pudo dar de baja"));
    } finally {
      setEnviando(false);
      setBaja(null);
      mascotas.recargar();
    }
  };

  return (
    <section className="space-y-2" aria-label="Mascotas">
      <Rotulo
        accion={
          edita ? (
            <button
              type="button"
              onClick={() => setEdicion({ tipo: "nueva" })}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-[13px] font-semibold text-primary-700 hover:bg-primary-50"
            >
              <Icon name="plus" size={15} /> Agregar
            </button>
          ) : undefined
        }
      >
        Mascotas
      </Rotulo>
      <ErrorMsg onReintentar={mascotas.error ? mascotas.recargar : undefined}>{mascotas.error || error}</ErrorMsg>
      {mascotas.datos && lista.length === 0 && <p className="text-[13px] text-texto-3">Sin mascotas cargadas.</p>}
      {lista.length > 0 && (
        <ul className="divide-y divide-borde-soft rounded-xl border border-borde">
          {lista.map((m) => (
            <li key={m.id} className="flex items-start gap-3 p-3">
              <IconoMascota especie={m.especie} chico />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-texto">{m.nombre}</p>
                <p className="text-[12px] text-texto-3">
                  {[textoTamanoMascota(m.tamano), m.raza].filter(Boolean).join(" · ")}
                  {m.enJaula ? ` · ahora en ${m.enJaula.nombre}` : ""}
                </p>
                {m.notas && <p className="mt-0.5 text-[12px] text-warning-text">{m.notas}</p>}
              </div>
              {edita && (
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    aria-label={`Editar a ${m.nombre}`}
                    onClick={() => setEdicion({ tipo: "editar", mascota: m })}
                    className="rounded-lg p-1.5 text-texto-3 hover:bg-muted"
                  >
                    <Icon name="edit" size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Dar de baja a ${m.nombre}`}
                    onClick={() => setBaja(m)}
                    className="rounded-lg p-1.5 text-texto-3 hover:bg-danger-bg hover:text-danger-text"
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {edicion && (
        <EditorMascota
          clienteId={clienteId}
          mascota={edicion.tipo === "editar" ? edicion.mascota : null}
          onClose={() => setEdicion(null)}
          onListo={() => {
            setEdicion(null);
            mascotas.recargar();
          }}
        />
      )}
      <Confirmar
        abierto={!!baja}
        titulo={baja ? `¿Dar de baja a ${baja.nombre}?` : "Dar de baja"}
        texto="Deja de aparecer al buscar y en las citas. Lo que pasó en las jaulas queda en el historial."
        etiquetaOk="Dar de baja"
        peligroso
        procesando={enviando}
        onCancel={() => setBaja(null)}
        onOk={() => baja && void darDeBaja(baja)}
      />
    </section>
  );
}

/** El alta o la edición de una mascota del cliente. */
export function EditorMascota({
  clienteId,
  mascota,
  onClose,
  onListo,
}: {
  clienteId: number;
  mascota: Mascota | null;
  onClose: () => void;
  onListo: (m: Mascota) => void;
}) {
  const [form, setForm] = useState<FormMascota>(mascota ? formDeMascota(mascota) : FORM_MASCOTA_VACIO);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const guardar = async () => {
    const falta = faltaEnMascota(form);
    if (falta) return setError(falta);
    setError("");
    setEnviando(true);
    try {
      const m = mascota
        ? await apiMascotas.editar(mascota.id, cuerpoMascota(form))
        : await apiMascotas.crear({ clienteId, ...cuerpoMascota(form) });
      onListo(m);
    } catch (e) {
      setError(mensajeDe(e, "No se pudo guardar la mascota"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal
      abierto
      titulo={mascota ? `Editar a ${mascota.nombre}` : "Nueva mascota"}
      onClose={onClose}
      cerrarAlClicAfuera={false}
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
        <CamposMascota form={form} onCambio={setForm} />
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}
