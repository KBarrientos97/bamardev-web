import { useMemo, useState } from "react";
import { Buscador } from "../../components/filtros";
import { Icon } from "../../components/Icon";
import { Boton, Campo, Cargando, ErrorMsg, Input, Modal } from "../../components/ui";
import { useTextoDemorado } from "../../lib/academia/useBusquedaEstudiante";
import { apiAgenda, clienteDelConflicto, mensajeDe } from "../../lib/agenda/apiAgenda";
import type { ClienteFicha } from "../../lib/agenda/tiposAgenda";
import { apiJaulas, apiMascotas, type Especie, type JaulaDelTablero, type Tamano } from "../../lib/jaulas/apiJaulas";
import {
  cuerpoMascota,
  faltaEnMascota,
  FORM_MASCOTA_VACIO,
  queHacerCon,
  sugerirJaula,
  textoTamanoMascota,
  type FormMascota,
} from "../../lib/jaulas/jaulas";
import { useApi } from "../../lib/useApi";
import { CamposMascota, IconoMascota, SelectorJaula } from "./piezas";

/** Lo mínimo de una mascota para meterla: viene de la búsqueda, del alta o de una cita. */
export interface MascotaParaMeter {
  id: number;
  nombre: string;
  especie: Especie;
  tamano: Tamano;
  dueno?: string;
}

/**
 * Por dónde se entra al ingreso:
 *  - sin nada: «Ingresar mascota», arranca buscando;
 *  - `jaula`: «Meter en jaula» desde una cita, con la mascota y la sugerida;
 *  - `mascota`: «Agregar mascota» desde una cita cuyo dueño no tiene ninguna.
 */
export type InicioIngreso =
  | { paso: "jaula"; mascota: MascotaParaMeter; citaId?: number; sugerida?: number | null }
  | { paso: "mascota"; dueno: { id: number; nombre: string }; citaId?: number };

type Paso = "buscar" | "dueno" | "mascota" | "jaula";

/**
 * Meter una mascota en una jaula, en UNA sola hoja que va cambiando de paso
 * (nunca se apilan dos: regla del dueño, 20-nov). Si la mascota no está
 * cargada se la da de alta en el mismo flujo —primero el dueño, buscándolo o
 * creándolo, y después la mascota— y se termina eligiendo la jaula, con la
 * libre más chica donde entra ya marcada.
 *
 * Si la jaula le queda chica el backend responde 409 `JAULA_CHICA`: se muestra
 * su mensaje y «Meter igual» manda lo mismo con `forzar: true` (a veces la
 * grande está ocupada y el perro espera cinco minutos nomás).
 */
export default function IngresarMascota({
  jaulas,
  inicio,
  creaDuenos,
  onClose,
  onListo,
}: {
  /** Las del tablero: de acá salen las libres. */
  jaulas: JaulaDelTablero[];
  inicio?: InicioIngreso;
  /** ¿Puede dar de alta un cliente? (feature `clientes` y `cliente.editar`). */
  creaDuenos: boolean;
  onClose: () => void;
  onListo: (aviso: string) => void;
}) {
  const [paso, setPaso] = useState<Paso>(inicio?.paso ?? "buscar");
  const [mascota, setMascota] = useState<MascotaParaMeter | null>(inicio?.paso === "jaula" ? inicio.mascota : null);
  const [dueno, setDueno] = useState<{ id: number; nombre: string } | null>(
    inicio?.paso === "mascota" ? inicio.dueno : null,
  );
  const citaId = inicio?.citaId;

  const titulo =
    paso === "buscar" ? "Ingresar mascota" : paso === "dueno" ? "¿De quién es?" : paso === "mascota" ? "Mascota nueva" : "Meter en jaula";

  return (
    <Modal abierto titulo={titulo} onClose={onClose} cerrarAlClicAfuera={false}>
      {paso === "buscar" && (
        <PasoBuscar
          onElegir={(m) => {
            setMascota(m);
            setPaso("jaula");
          }}
          onNueva={() => setPaso("dueno")}
        />
      )}
      {paso === "dueno" && (
        <PasoDueno
          creaDuenos={creaDuenos}
          onVolver={() => setPaso("buscar")}
          onElegir={(d) => {
            setDueno(d);
            setPaso("mascota");
          }}
        />
      )}
      {paso === "mascota" && dueno && (
        <PasoMascota
          dueno={dueno}
          onVolver={inicio?.paso === "mascota" ? undefined : () => setPaso("dueno")}
          onCreada={(m) => {
            setMascota(m);
            setPaso("jaula");
          }}
        />
      )}
      {paso === "jaula" && mascota && (
        <PasoJaula
          mascota={mascota}
          jaulas={jaulas}
          citaId={citaId}
          sugeridaDelServidor={inicio?.paso === "jaula" ? inicio.sugerida : undefined}
          onVolver={inicio ? undefined : () => setPaso("buscar")}
          onListo={onListo}
        />
      )}
    </Modal>
  );
}

function Volver({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[13px] font-semibold text-primary-700 hover:bg-primary-50"
    >
      <Icon name="arrowLeft" size={15} />
      Volver
    </button>
  );
}

function PasoBuscar({ onElegir, onNueva }: { onElegir: (m: MascotaParaMeter) => void; onNueva: () => void }) {
  const [q, setQ] = useState("");
  const buscado = useTextoDemorado(q);
  const valido = buscado.length >= 2;
  const resultados = useApi(() => (valido ? apiMascotas.buscar(buscado) : Promise.resolve([])), [buscado, valido], {
    clave: buscado,
  });

  return (
    <div className="space-y-3">
      <Buscador valor={q} onChange={setQ} placeholder="Mascota, dueño o teléfono" etiqueta="Buscar mascota" autoFocus />
      <ErrorMsg>{resultados.error}</ErrorMsg>
      {valido && resultados.cargando && <Cargando texto="Buscando…" />}
      {valido && resultados.datos && resultados.datos.length === 0 && (
        <p className="text-[13px] text-texto-3">No encontramos ninguna mascota con «{buscado}».</p>
      )}
      {resultados.datos && resultados.datos.length > 0 && (
        <ul className="divide-y divide-borde-soft rounded-xl border border-borde">
          {resultados.datos.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                disabled={!!m.enJaula}
                onClick={() =>
                  onElegir({ id: m.id, nombre: m.nombre, especie: m.especie, tamano: m.tamano, dueno: m.cliente.nombre })
                }
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
              >
                <IconoMascota especie={m.especie} chico />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-texto">{m.nombre}</span>
                  <span className="block truncate text-[12px] text-texto-3">
                    {m.cliente.nombre} · {textoTamanoMascota(m.tamano)}
                    {m.raza ? ` · ${m.raza}` : ""}
                  </span>
                </span>
                {m.enJaula && <span className="shrink-0 text-[12px] font-semibold text-texto-3">Ya está en {m.enJaula.nombre}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Boton variante="soft" icono="plus" onClick={onNueva}>
        No está: cargar mascota nueva
      </Boton>
    </div>
  );
}

function PasoDueno({
  creaDuenos,
  onVolver,
  onElegir,
}: {
  creaDuenos: boolean;
  onVolver: () => void;
  onElegir: (d: { id: number; nombre: string }) => void;
}) {
  const [q, setQ] = useState("");
  const buscado = useTextoDemorado(q);
  const valido = buscado.length >= 2;
  const clientes = useApi(
    () => (valido ? apiAgenda.buscarClientes(buscado) : Promise.resolve([] as ClienteFicha[])),
    [buscado, valido],
    { clave: buscado },
  );
  const [nuevo, setNuevo] = useState(false);

  if (nuevo) return <DuenoNuevo textoBuscado={q} onVolver={() => setNuevo(false)} onCreado={onElegir} />;

  return (
    <div className="space-y-3">
      <Volver onClick={onVolver} />
      <p className="text-[13px] text-texto-3">Buscá al dueño por su nombre o su teléfono.</p>
      <Buscador valor={q} onChange={setQ} placeholder="Nombre o teléfono del dueño" etiqueta="Buscar dueño" autoFocus />
      <ErrorMsg>{clientes.error}</ErrorMsg>
      {valido && clientes.cargando && <Cargando texto="Buscando…" />}
      {clientes.datos && clientes.datos.length > 0 && (
        <ul className="divide-y divide-borde-soft rounded-xl border border-borde">
          {clientes.datos.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onElegir({ id: c.id, nombre: c.nombre })}
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted"
              >
                <Icon name="user" size={18} className="shrink-0 text-texto-3" />
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-texto">{c.nombre}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {valido && clientes.datos && clientes.datos.length === 0 && (
        <p className="text-[13px] text-texto-3">No hay ningún cliente con «{buscado}».</p>
      )}
      {creaDuenos ? (
        <Boton variante="soft" icono="plus" onClick={() => setNuevo(true)}>
          Cliente nuevo
        </Boton>
      ) : (
        valido &&
        clientes.datos?.length === 0 && (
          <p className="text-[13px] text-texto-3">Para cargar un cliente nuevo hace falta el permiso de editar clientes.</p>
        )
      )}
    </div>
  );
}

/**
 * El dueño nuevo, adentro de la misma hoja (no el diálogo de «Nuevo cliente»,
 * que sería una segunda hoja encima). Lo mismo que pide la agenda: nombre y
 * teléfono, y un teléfono que ya es de alguien ofrece usar esa ficha.
 */
function DuenoNuevo({
  textoBuscado,
  onVolver,
  onCreado,
}: {
  textoBuscado: string;
  onVolver: () => void;
  onCreado: (d: { id: number; nombre: string }) => void;
}) {
  const inicial = textoBuscado.trim();
  const [nombre, setNombre] = useState(/\d/.test(inicial) ? "" : inicial);
  const [telefono, setTelefono] = useState(/\d/.test(inicial) ? inicial : "");
  const [error, setError] = useState("");
  const [existente, setExistente] = useState<ClienteFicha | null>(null);
  const [enviando, setEnviando] = useState(false);
  const digitos = telefono.replace(/\D/g, "");

  const guardar = async () => {
    setError("");
    setExistente(null);
    if (nombre.trim().length < 2) return setError("Poné el nombre del dueño.");
    if (digitos.length < 7) return setError("Poné el teléfono del dueño.");
    setEnviando(true);
    try {
      const c = await apiAgenda.crearCliente({ nombre: nombre.trim(), telefono: digitos });
      onCreado({ id: c.id, nombre: c.nombre });
    } catch (e) {
      const ya = clienteDelConflicto(e);
      if (ya) {
        setExistente(ya);
        setError(`Ese teléfono ya es de ${ya.nombre}.`);
      } else {
        setError(mensajeDe(e, "No se pudo crear el cliente"));
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="space-y-3">
      <Volver onClick={onVolver} />
      <Campo label="Teléfono del dueño">
        <Input type="tel" inputMode="tel" autoComplete="off" value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder="70012345" />
      </Campo>
      <Campo label="Nombre del dueño">
        <Input value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </Campo>
      <ErrorMsg>{error}</ErrorMsg>
      <div className="flex flex-wrap justify-end gap-2">
        {existente && (
          <Boton variante="soft" onClick={() => onCreado({ id: existente.id, nombre: existente.nombre })}>
            Usar a {existente.nombre}
          </Boton>
        )}
        <Boton onClick={() => void guardar()} disabled={enviando}>
          {enviando ? "Guardando…" : "Seguir"}
        </Boton>
      </div>
    </div>
  );
}

function PasoMascota({
  dueno,
  onVolver,
  onCreada,
}: {
  dueno: { id: number; nombre: string };
  onVolver?: () => void;
  onCreada: (m: MascotaParaMeter) => void;
}) {
  const [form, setForm] = useState<FormMascota>(FORM_MASCOTA_VACIO);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const guardar = async () => {
    const falta = faltaEnMascota(form);
    if (falta) return setError(falta);
    setError("");
    setEnviando(true);
    try {
      const m = await apiMascotas.crear({ clienteId: dueno.id, ...cuerpoMascota(form) });
      onCreada({ id: m.id, nombre: m.nombre, especie: m.especie, tamano: m.tamano, dueno: dueno.nombre });
    } catch (e) {
      setError(mensajeDe(e, "No se pudo cargar la mascota"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="space-y-3">
      {onVolver && <Volver onClick={onVolver} />}
      <p className="text-[13px] text-texto-3">
        Dueño: <strong className="text-texto">{dueno.nombre}</strong>
      </p>
      <CamposMascota form={form} onCambio={setForm} />
      <ErrorMsg>{error}</ErrorMsg>
      <div className="flex justify-end">
        <Boton onClick={() => void guardar()} disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar y elegir jaula"}
        </Boton>
      </div>
    </div>
  );
}

function PasoJaula({
  mascota,
  jaulas,
  citaId,
  sugeridaDelServidor,
  onVolver,
  onListo,
}: {
  mascota: MascotaParaMeter;
  jaulas: JaulaDelTablero[];
  citaId?: number;
  sugeridaDelServidor?: number | null;
  onVolver?: () => void;
  onListo: (aviso: string) => void;
}) {
  const libres = useMemo(() => jaulas.filter((j) => !j.estadia), [jaulas]);
  // La del servidor si vino (desde una cita) y sigue libre; si no, la misma
  // regla calculada acá con las libres del tablero.
  const sugerida = useMemo(() => {
    if (sugeridaDelServidor != null && libres.some((j) => j.id === sugeridaDelServidor)) return sugeridaDelServidor;
    return sugerirJaula(
      jaulas.map((j) => ({ ...j, ocupada: !!j.estadia })),
      mascota.tamano,
    )?.id ?? null;
  }, [jaulas, libres, mascota.tamano, sugeridaDelServidor]);
  const [elegida, setElegida] = useState<number | null>(sugerida);
  const [notas, setNotas] = useState("");
  const [error, setError] = useState("");
  const [chica, setChica] = useState("");
  const [enviando, setEnviando] = useState(false);

  const meter = async (forzar: boolean) => {
    if (elegida == null) return setError("Elegí una jaula.");
    setError("");
    setChica("");
    setEnviando(true);
    try {
      await apiJaulas.ingresar(elegida, {
        mascotaId: mascota.id,
        ...(citaId != null ? { citaId } : {}),
        ...(notas.trim() ? { notas: notas.trim() } : {}),
        ...(forzar ? { forzar: true } : {}),
      });
      const jaula = jaulas.find((j) => j.id === elegida)?.nombre ?? "la jaula";
      onListo(`${mascota.nombre} quedó en ${jaula}.`);
    } catch (e) {
      const que = queHacerCon(e, "No se pudo meter en la jaula");
      if (que.tipo === "CHICA") setChica(que.mensaje);
      else setError(que.tipo === "ERROR" ? que.mensaje : "No se pudo meter en la jaula");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="space-y-3">
      {onVolver && <Volver onClick={onVolver} />}
      <div className="flex items-center gap-3 rounded-xl bg-muted px-3 py-2.5">
        <IconoMascota especie={mascota.especie} />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-bold text-texto">{mascota.nombre}</p>
          <p className="truncate text-[12px] text-texto-3">
            {textoTamanoMascota(mascota.tamano)}
            {mascota.dueno ? ` · ${mascota.dueno}` : ""}
          </p>
        </div>
      </div>
      <SelectorJaula
        jaulas={libres}
        elegida={elegida}
        onElegir={(id) => {
          setElegida(id);
          setChica("");
        }}
        tamanoMascota={mascota.tamano}
        sugerida={sugerida}
      />
      <Campo label="Nota de hoy (opcional)" hint="Lo de esta visita: «correa roja», «la retira la hermana».">
        <Input value={notas} maxLength={300} onChange={(e) => setNotas(e.target.value)} />
      </Campo>
      <ErrorMsg>{error}</ErrorMsg>
      {chica && (
        <div role="alert" className="space-y-2 rounded-xl bg-warning-bg px-3.5 py-3 text-[13px] text-warning-text">
          <p>{chica}</p>
          <Boton variante="ghost" onClick={() => void meter(true)} disabled={enviando}>
            Meter igual
          </Boton>
        </div>
      )}
      <div className="flex justify-end">
        <Boton icono="jaula" onClick={() => void meter(false)} disabled={enviando || libres.length === 0}>
          {enviando ? "Un momento…" : "Meter en jaula"}
        </Boton>
      </div>
    </div>
  );
}
