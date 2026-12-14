import { useState } from "react";
import { SelectorColor } from "../../../components/SelectorColor";
import { colorParaNuevo } from "../../../lib/colores/paleta";
import { PreviaColorAgenda } from "../piezas";
import {
  AvisoOk,
  Badge,
  Boton,
  Campo,
  ErrorMsg,
  Input,
  Modal,
  Select,
  useAviso,
  Vacio,
} from "../../../components/ui";
import { api } from "../../../lib/api";
import { apiConfigAgenda } from "../../../lib/agenda/apiConfigAgenda";
import type {
  CitaAfectada,
  Recurso,
  RecursoInput,
  Servicio,
  TipoRecurso,
} from "../../../lib/agenda/tiposConfigAgenda";
import { useApi } from "../../../lib/useApi";
import { tienePermiso } from "../../../lib/permisos";
import { apiRoles, veSoloSuAgendaRol } from "../../../lib/roles";
import { useAuth } from "../../../store/AuthContext";
import { AvisoCitasAfectadas, Casilla, PuntoColor, SelectorVarios } from "./comun";
import { mensajeDe, useNombreProfesional, type Sucursal } from "./utilConfig";
import { apiSpa } from "../../../lib/agenda/apiSpa";
import { useSpa } from "../../../lib/agenda/spa";
import { apiPersonal, type Persona } from "../../../lib/personal";

/** Un profesional activo sin ningún tramo de horario (con un backend que lo dice). */
const sinHorario = (r: Recurso) => r.tipo === "PROFESIONAL" && r.activo && r.conHorario === false;

/**
 * Profesionales y espacios (cabinas, sillones): lo que se agenda. Un
 * profesional puede tener usuario (entra a "Mi agenda") o no: en una barbería
 * chica los barberos son nombres en una columna y sólo el dueño entra.
 */
export default function TabRecursos({
  recursos,
  servicios,
  sucursales,
  onCambio,
}: {
  recursos: Recurso[];
  servicios: Servicio[];
  sucursales: Sucursal[];
  onCambio: () => void;
}) {
  const nombres = useNombreProfesional();
  const [editando, setEditando] = useState<Recurso | "nuevo" | null>(null);
  const [tipoNuevo, setTipoNuevo] = useState<TipoRecurso>("PROFESIONAL");
  const [aviso, setAviso] = useAviso();
  // Las citas que quedaron con un profesional o un espacio recién desactivado
  // (§7.3, QA S2-03): no se cancelan solas, se listan para reprogramarlas.
  const [afectadas, setAfectadas] = useState<{ nombre: string; citas: CitaAfectada[] } | null>(null);

  const ordenados = [...recursos].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));
  const profesionales = ordenados.filter((r) => r.tipo === "PROFESIONAL");
  const espacios = ordenados.filter((r) => r.tipo === "ESPACIO");
  const nombreSucursal = (id: number) => sucursales.find((s) => s.id === id)?.nombre ?? `#${id}`;

  const nuevo = (tipo: TipoRecurso) => {
    setTipoNuevo(tipo);
    setEditando("nuevo");
  };

  const lista = (titulo: string, items: Recurso[], tipo: TipoRecurso, vacio: string) => (
    <section className="card" aria-label={titulo}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-borde-soft px-4 py-3">
        <h2 className="text-[15px] font-bold text-texto">
          {titulo} <span className="font-normal text-texto-4">({items.filter((r) => r.activo).length})</span>
        </h2>
        <Boton variante="soft" icono="plus" onClick={() => nuevo(tipo)}>
          {tipo === "PROFESIONAL" ? `Agregar ${nombres.singular.toLowerCase()}` : "Nuevo espacio"}
        </Boton>
      </header>
      {items.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-texto-3">{vacio}</p>
      ) : (
        <ul className="divide-y divide-borde-soft">
          {items.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-3 px-4 py-3 sm:flex-nowrap">
              <span className="mt-1">
                <PuntoColor color={r.color} grande />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-texto">{r.nombre}</span>
                  {r.nombrePublico && r.nombrePublico !== r.nombre && (
                    <span className="text-[13px] text-texto-3">“{r.nombrePublico}”</span>
                  )}
                  {!r.activo && <Badge>Inactivo</Badge>}
                  {r.publicadoOnline && <Badge tono="marca">Online</Badge>}
                  {sinHorario(r) && <Badge tono="amarillo">Sin horario</Badge>}
                </div>
                <p className="mt-0.5 text-[13px] text-texto-3">
                  {r.sucursalIds.length ? r.sucursalIds.map(nombreSucursal).join(", ") : "Sin sucursal"}
                  {" · "}
                  {r.servicioIds.length === 1 ? "1 servicio" : `${r.servicioIds.length} servicios`}
                  {r.usuario
                    ? r.usuario.activo === false
                      ? ` · @${r.usuario.username} sin acceso`
                      : ` · entra como @${r.usuario.username}`
                    : ""}
                </p>
                {sinHorario(r) && (
                  <p className="mt-0.5 text-[12px] text-warning-text">
                    Sin horario no se le ofrece ningún turno, ni online ni en &quot;Nueva cita&quot;: cargalo en
                    Horarios.
                  </p>
                )}
              </div>
              <Boton
                variante="ghost"
                icono="edit"
                onClick={() => setEditando(r)}
                aria-label={`Editar ${r.nombre}`}
                className="shrink-0"
              >
                Editar
              </Boton>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="space-y-4">
      <AvisoOk>{aviso}</AvisoOk>
      {afectadas && (
        <AvisoCitasAfectadas
          citas={afectadas.citas}
          donde={`con "${afectadas.nombre}", que quedó inactivo`}
          onCerrar={() => setAfectadas(null)}
        />
      )}
      {recursos.length === 0 ? (
        <div className="card">
          <Vacio
            icono="users"
            titulo={`Todavía no hay ${nombres.plural.toLowerCase()}`}
            texto="Cada uno es una columna de la agenda. Puede tener usuario para ver su propia agenda, o no."
            accion={
              <Boton icono="plus" onClick={() => nuevo("PROFESIONAL")}>
                Agregar {nombres.singular.toLowerCase()}
              </Boton>
            }
          />
        </div>
      ) : (
        <>
          {lista(nombres.plural, profesionales, "PROFESIONAL", `No hay ${nombres.plural.toLowerCase()} cargados.`)}
          {lista(
            "Espacios",
            espacios,
            "ESPACIO",
            "Cabinas, sillones o salas que se reservan aparte. Opcional.",
          )}
        </>
      )}

      {editando && (
        <FormRecurso
          recurso={editando === "nuevo" ? null : editando}
          tipoInicial={tipoNuevo}
          recursos={recursos}
          servicios={servicios}
          sucursales={sucursales}
          onClose={() => setEditando(null)}
          onGuardado={(r, citas, nota) => {
            setEditando(null);
            // Un profesional recién creado nace sin horario: sin avisarlo, no
            // aparece en la reserva ni en "Nueva cita" y nadie sabe por qué
            // (QA DIA-16).
            const base = sinHorario(r)
              ? `"${r.nombre}" quedó guardado. Todavía no tiene horario: cargalo en la pestaña Horarios para que se le puedan dar turnos.`
              : `"${r.nombre}" quedó guardado.`;
            setAviso(nota ? `${base} ${nota}` : base);
            setAfectadas(citas.length ? { nombre: r.nombre, citas } : null);
            onCambio();
          }}
        />
      )}
    </div>
  );
}

function FormRecurso({
  recurso,
  tipoInicial,
  recursos,
  servicios,
  sucursales,
  onClose,
  onGuardado,
}: {
  recurso: Recurso | null;
  tipoInicial: TipoRecurso;
  recursos: Recurso[];
  servicios: Servicio[];
  sucursales: Sucursal[];
  onClose: () => void;
  /** `nota`: lo que además se hizo (o no) al darlo de alta. */
  onGuardado: (r: Recurso, citasAfectadas: CitaAfectada[], nota?: string) => void;
}) {
  const nombres = useNombreProfesional();
  const usuarios = useApi(() => api.getUsuarios(), []);
  const roles = useApi(() => apiRoles.listar().catch(() => null), []);
  // El % de comisión es plata del profesional: lo cambia quien liquida (QA
  // N2-04, el backend lo exige). Quien no puede no ve el campo ni lo manda:
  // mandar el que no ve (null) se lo borraría.
  const { usuario } = useAuth();
  const cambiaComision = tienePermiso(usuario, "comisiones.liquidar");

  const [tipo, setTipo] = useState<TipoRecurso>(recurso?.tipo ?? tipoInicial);
  const [nombre, setNombre] = useState(recurso?.nombre ?? "");
  const [nombrePublico, setNombrePublico] = useState(recurso?.nombrePublico ?? "");
  const [color, setColor] = useState(
    // El color es dato del negocio (se ve en la agenda de todos), no del tema:
    // sale de la paleta única, rotando como el backend.
    recurso?.color ?? colorParaNuevo(recursos.length),
  );
  const [telefono, setTelefono] = useState(recurso?.telefono ?? "");
  const [comision, setComision] = useState(recurso?.comisionPct != null ? String(recurso.comisionPct) : "");
  // Un usuario al que "Sin usuario" le quitó el acceso sigue atado a la
  // persona (QA VER-03): se muestra como "Sin usuario", que es lo que es.
  const usuarioInicial =
    recurso?.usuarioId != null && recurso.usuario?.activo !== false ? String(recurso.usuarioId) : "";
  const [usuarioId, setUsuarioId] = useState(usuarioInicial);
  const [publicado, setPublicado] = useState(recurso?.publicadoOnline ?? false);
  const [activo, setActivo] = useState(recurso?.activo ?? true);
  // El que sigue al último, no la cantidad: con un orden movido a mano,
  // contar proponía uno que ya existía (QA PER-14).
  const [orden, setOrden] = useState(
    String(recurso?.orden ?? Math.max(0, ...recursos.map((r) => r.orden)) + 1),
  );
  // Con una sola sucursal no hay nada que elegir: va ahí.
  const [sucursalIds, setSucursalIds] = useState<number[]>(
    recurso?.sucursalIds ?? (sucursales.length === 1 ? [sucursales[0].id] : []),
  );
  // Quien entra a trabajar suele hacer de todo: vienen marcados y se destilda.
  const [servicioIds, setServicioIds] = useState<number[]>(
    () =>
      recurso?.servicioIds ??
      (tipoInicial === "PROFESIONAL" ? servicios.filter((s) => s.activo).map((s) => s.id) : []),
  );
  // Fase 2: duración y precio propios por servicio ("" = los del servicio).
  const [propios, setPropios] = useState<Record<number, { duracion: string; precio: string }>>(() =>
    Object.fromEntries(
      (recurso?.serviciosPropios ?? []).map((p) => [
        p.servicioId,
        { duracion: p.duracionMin == null ? "" : String(p.duracionMin), precio: p.precio == null ? "" : String(p.precio) },
      ]),
    ),
  );
  const [verPropios, setVerPropios] = useState(() =>
    (recurso?.serviciosPropios ?? []).some((p) => p.duracionMin != null || p.precio != null),
  );
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  // Fase 3 (`espacios`): de qué tipo es el espacio (Cabina, Camilla…).
  const spa = useSpa();
  const tiposEspacio = useApi(
    () => (spa.espacios ? apiSpa.tiposEspacio() : Promise.resolve([])),
    [spa.espacios],
  );
  const [tipoEspacioId, setTipoEspacioId] = useState(
    recurso?.tipoEspacioId != null ? String(recurso.tipoEspacioId) : "",
  );

  const esProfesional = tipo === "PROFESIONAL";

  // El alta en una sola pantalla: a la vista lo que hay que decidir, el resto
  // en "Más opciones". Al editar se ve todo, como siempre.
  const [mas, setMas] = useState(false);
  const verTodo = !!recurso || !esProfesional || mas;
  // El horario se copia de alguien que ya lo tiene: sin horario no se le ofrece
  // ningún turno y había que ir a cargarlo a otra pestaña.
  const conTurnos = recursos.filter((r) => r.tipo === "PROFESIONAL" && r.activo && r.conHorario !== false);
  const [horarioDe, setHorarioDe] = useState(() => String(conTurnos[0]?.id ?? ""));
  const [conAcceso, setConAcceso] = useState(false);
  const [username, setUsername] = useState("");
  const [clave, setClave] = useState("");

  // PLAN-ROLES §9: un profesional nuevo puede ser alguien que ya está en
  // Personal (con o sin login). Su comisión y sus propinas son de esa
  // persona, y el login, si tiene, es el suyo. Sólo en el alta.
  // Sin la ruta (un backend viejo) o sin permiso, el alta es la de siempre.
  const personas = useApi(async () => {
    if (recurso) return [] as Persona[];
    try {
      return await apiPersonal.listar({ sinProfesional: true });
    } catch {
      return [] as Persona[];
    }
  }, [recurso?.id]);
  const [personaId, setPersonaId] = useState("");
  const persona = (personas.datos ?? []).find((p) => String(p.id) === personaId) ?? null;
  const elegirPersona = (id: string) => {
    setPersonaId(id);
    const p = (personas.datos ?? []).find((x) => String(x.id) === id);
    if (!p) return;
    setNombre(p.nombre);
    if (p.color) setColor(p.color);
    if (p.telefono) setTelefono(p.telefono);
    if (p.comisionPct != null) setComision(String(p.comisionPct));
  };

  // Sólo cuentas cuyo rol ve sólo su agenda: son las que entran a "Mi
  // agenda". Sin la lista de roles (quien configura la agenda no siempre la
  // puede pedir) se ofrecen todas menos las del Administrador. Una cuenta ya
  // vinculada a otro recurso no se ofrece: dos columnas con el mismo usuario
  // le mostrarían a esa persona una agenda que no es sólo la suya.
  const vinculados = new Map(
    recursos.filter((r) => r.usuarioId != null && r.id !== recurso?.id).map((r) => [r.usuarioId!, r.nombre]),
  );
  const cuentas = (usuarios.datos ?? []).filter(
    (u) =>
      String(u.id) === usuarioId ||
      (u.activo &&
        (roles.datos
          ? veSoloSuAgendaRol(roles.datos.find((r) => r.id === u.rolId))
          : !u.esAdministrador)),
  );
  // Al editar, el profesional ya es una persona de Personal: atarle un login
  // une la ficha propia de ese login a la suya, y la otra desaparece (QA
  // PER-06). Se avisa antes, con lo que esa ficha tiene. En el alta sin
  // persona no hay nada que unir: el profesional pasa a ser la ficha del login.
  const fichas = useApi(async () => {
    if (!recurso) return [] as Persona[];
    try {
      return await apiPersonal.listar({ incluirInactivos: true });
    } catch {
      return [] as Persona[];
    }
  }, [recurso?.id]);
  const cambiaLogin = !!recurso && usuarioId !== "" && usuarioId !== String(recurso.usuarioId ?? "");
  // Lo que pasa con el usuario que tenía (ver `personal/vinculo.ts` del backend).
  const usuarioAntes = recurso && usuarioInicial !== "" ? recurso.usuario : null;
  const quitaAcceso = !!usuarioAntes && usuarioId === "";
  const cambiaDeUsuario = !!usuarioAntes && usuarioId !== "" && usuarioId !== usuarioInicial;
  const fichaDelLogin = cambiaLogin
    ? (fichas.datos ?? []).find((p) => String(p.usuarioId) === usuarioId && p.id !== recurso?.personalId)
    : undefined;

  const rolProfesional = (roles.datos ?? []).find((r) => veSoloSuAgendaRol(r));
  // Darle usuario acá mismo pide el permiso de Personal, como en esa pantalla.
  const puedeDarAcceso =
    !recurso && esProfesional && !persona && !usuarioId && !!rolProfesional && tienePermiso(usuario, "personal.gestionar");
  const darleAcceso = puedeDarAcceso && conAcceso;
  const marcarAcceso = (si: boolean) => {
    setConAcceso(si);
    // Se propone el primer nombre, sin acentos ni espacios.
    if (si && !username) {
      const propuesto = nombre
        .trim()
        .split(/\s+/)[0]
        .normalize("NFD")
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, "");
      setUsername(propuesto);
    }
  };

  /** Lo que se hace después de crearlo. Si algo falla, ya quedó guardado: se dice. */
  const completarAlta = async (creado: Recurso): Promise<[Recurso, string]> => {
    let final = creado;
    const notas: string[] = [];
    if (horarioDe) {
      try {
        const tramos = (await apiConfigAgenda.horarios(Number(horarioDe))).filter((t) =>
          sucursalIds.includes(t.sucursalId),
        );
        if (tramos.length) {
          await apiConfigAgenda.guardarHorarios(creado.id, tramos);
          final = { ...final, conHorario: true };
        }
      } catch (e) {
        notas.push(`No se pudo copiar el horario: ${mensajeDe(e)}`);
      }
    }
    if (darleAcceso) {
      const login = username.trim().toLowerCase();
      try {
        if (creado.personalId == null) throw new Error("dáselo desde Personal.");
        await apiPersonal.darAcceso(creado.personalId, {
          username: login,
          password: clave,
          rolId: rolProfesional!.id,
          sucursalId: sucursalIds[0],
        });
        notas.push(`Ya puede entrar como @${login}.`);
      } catch (e) {
        notas.push(`No se le pudo dar el usuario: ${mensajeDe(e)}`);
      }
    }
    return [final, notas.join(" ")];
  };

  const guardar = async () => {
    const com = comision.trim() === "" ? null : Number(comision);
    const ord = Number(orden);
    if (!nombre.trim()) return setError("Poné el nombre.");
    if (!sucursalIds.length) return setError("Elegí al menos una sucursal donde atiende.");
    if (com !== null && (!Number.isFinite(com) || com < 0 || com > 100)) {
      return setError("La comisión va de 0 a 100 %.");
    }
    if (!Number.isInteger(ord) || ord < 0) return setError("El orden es un número entero, cero o más.");
    // Antes de crear nada: un usuario mal puesto no deja el alta a medias.
    if (darleAcceso && !/^[a-z0-9._-]{3,30}$/.test(username.trim().toLowerCase())) {
      return setError("El usuario lleva 3 a 30 letras, números, punto o guion.");
    }
    if (darleAcceso && clave.length < 6) return setError("La contraseña necesita al menos 6 caracteres.");
    const lista = servicioIds.map((id) => {
      const p = propios[id];
      const d = p?.duracion.trim() ? Number(p.duracion) : null;
      const pr = p?.precio.trim() ? Number(p.precio) : null;
      return { servicioId: id, duracionMin: d, precio: pr };
    });
    const malo = lista.find(
      (l) =>
        (l.duracionMin != null && (!Number.isInteger(l.duracionMin) || l.duracionMin < 1)) ||
        (l.precio != null && (!Number.isFinite(l.precio) || l.precio < 0)),
    );
    if (esProfesional && malo) {
      const s = servicios.find((x) => x.id === malo.servicioId);
      return setError(`Revisá la duración o el precio propio de "${s?.nombre ?? "un servicio"}".`);
    }
    // Sólo se manda si hay algo propio (o había y se borró): un salón que no
    // usa precios por profesional guarda como siempre.
    const conPropios =
      esProfesional &&
      (lista.some((l) => l.duracionMin != null || l.precio != null) ||
        (recurso?.serviciosPropios ?? []).some((p) => p.duracionMin != null || p.precio != null));
    const input: RecursoInput = {
      tipo,
      nombre: nombre.trim(),
      nombrePublico: nombrePublico.trim() || null,
      color,
      telefono: telefono.trim() || null,
      ...(cambiaComision ? { comisionPct: esProfesional ? com : null } : {}),
      ...(esProfesional && persona
        ? { personalId: persona.id }
        : // Al editar, el usuario va sólo si se cambió: mandarlo igual volvía
          // a "quitarle el acceso" en cada guardado.
          recurso && usuarioId === usuarioInicial && (recurso.tipo === "PROFESIONAL") === esProfesional
          ? {}
          : { usuarioId: esProfesional && usuarioId ? Number(usuarioId) : null }),
      publicadoOnline: publicado,
      activo,
      orden: ord,
      sucursalIds,
      servicioIds,
      ...(spa.espacios && !esProfesional
        ? { tipoEspacioId: tipoEspacioId ? Number(tipoEspacioId) : null }
        : {}),
    };
    setGuardando(true);
    setError("");
    try {
      const r = recurso
        ? await apiConfigAgenda.actualizarRecurso(recurso.id, input)
        : await apiConfigAgenda.crearRecurso(input);
      let guardado = conPropios ? await apiConfigAgenda.guardarServiciosRecurso(r.id, lista) : r;
      let nota = "";
      if (!recurso && esProfesional) [guardado, nota] = await completarAlta(guardado);
      onGuardado(guardado, r.citasAfectadas ?? [], nota);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setGuardando(false);
    }
  };

  const titulo = recurso
    ? `Editar ${recurso.nombre}`
    : esProfesional
      ? `Agregar ${nombres.singular.toLowerCase()}`
      : "Nuevo espacio";

  return (
    <Modal
      abierto
      titulo={titulo}
      onClose={onClose}
      cerrarAlClicAfuera={false}
      ancho="max-w-2xl"
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose} disabled={guardando}>
            Cancelar
          </Boton>
          <Boton onClick={guardar} disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        {verTodo && (
          <Campo label="Tipo">
            <Select value={tipo} onChange={(e) => setTipo(e.target.value as TipoRecurso)}>
              <option value="PROFESIONAL">{nombres.singular}</option>
              <option value="ESPACIO">Espacio (cabina, sillón, sala)</option>
            </Select>
          </Campo>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Campo label="Nombre">
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={esProfesional ? "Ana" : "Cabina 1"} />
          </Campo>
          {verTodo && (
            <Campo label="Nombre público" hint="Cómo lo ve el cliente al reservar online.">
              <Input value={nombrePublico} onChange={(e) => setNombrePublico(e.target.value)} placeholder="Opcional" />
            </Campo>
          )}
        </div>

        {verTodo && (
          <SelectorColor
            etiqueta="Color en la agenda"
            valor={color}
            libre
            vistaPrevia={(hex) => <PreviaColorAgenda nombre={nombre} color={hex} />}
            onCambio={(hex) => hex && setColor(hex)}
          />
        )}

        {verTodo && esProfesional && !recurso && (personas.datos ?? []).length > 0 && (
          <Campo
            label="¿Quién es?"
            hint="Alguien que ya está en Personal (con o sin usuario), o una persona nueva sin usuario."
          >
            <Select value={personaId} onChange={(e) => elegirPersona(e.target.value)} aria-label="Persona de Personal">
              <option value="">Una persona nueva</option>
              {(personas.datos ?? [])
                .filter((p) => p.activo)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                    {p.cargo ? ` · ${p.cargo}` : ""}
                    {p.acceso ? ` (@${p.acceso.username})` : ""}
                  </option>
                ))}
            </Select>
          </Campo>
        )}
        {esProfesional && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {!verTodo ? null : persona ? (
              <Campo label="Usuario" hint="El de la persona. El acceso se da o se quita en Personal.">
                <p className="py-2 text-sm text-texto-2">
                  {persona.acceso ? `@${persona.acceso.username}` : "Sin usuario"}
                </p>
              </Campo>
            ) : (
              <Campo
                label="Usuario vinculado"
                hint={`Con usuario, entra a "Mi agenda" y ve sólo lo suyo. El acceso se da o se quita en Personal (rol ${nombres.singular}).`}
                error={usuarios.error ? "No se pudieron cargar los usuarios." : undefined}
              >
                <Select
                  value={usuarioId}
                  onChange={(e) => setUsuarioId(e.target.value)}
                  disabled={usuarios.cargando || !!usuarios.error}
                >
                  <option value="">Sin usuario</option>
                  {cuentas.map((u) => {
                    const otro = vinculados.get(u.id);
                    return (
                      <option key={u.id} value={u.id} disabled={!!otro}>
                        {u.nombre} (@{u.usuario}){otro ? ` · ya es ${otro}` : ""}
                      </option>
                    );
                  })}
                </Select>
                {quitaAcceso && usuarioAntes && (
                  <span
                    role="alert"
                    className="mt-1.5 block rounded-xl border border-warning/40 bg-warning-bg px-3 py-2 text-xs text-warning-text"
                  >
                    Al guardar, @{usuarioAntes.username} deja de entrar al sistema (también a la caja, si la usa) y
                    libera un lugar del cupo. Sigue siendo de {recurso?.nombre}: se le devuelve en Personal. Si sólo
                    tiene que salir de la agenda, desactivá la columna.
                  </span>
                )}
                {cambiaDeUsuario && usuarioAntes && (
                  <span
                    role="alert"
                    className="mt-1.5 block rounded-xl border border-warning/40 bg-warning-bg px-3 py-2 text-xs text-warning-text"
                  >
                    @{usuarioAntes.username} deja de entrar al sistema: un usuario no pasa de una persona a otra.
                  </span>
                )}
                {!usuarioInicial && recurso?.usuario?.activo === false && usuarioId === "" && (
                  <span className="mt-1.5 block text-xs text-texto-3">
                    @{recurso.usuario.username} está sin acceso: se le devuelve en Personal.
                  </span>
                )}
                {fichaDelLogin && (
                  <span
                    role="alert"
                    className="mt-1.5 block rounded-xl border border-warning/40 bg-warning-bg px-3 py-2 text-xs text-warning-text"
                  >
                    Ese usuario ya tiene su ficha en Personal (&quot;{fichaDelLogin.nombre}&quot;
                    {fichaDelLogin.cargo ? `, ${fichaDelLogin.cargo}` : ""}). Al guardar, se une a la de este
                    profesional: lo que le falte a éste lo toma de aquélla, y la otra ficha desaparece. El usuario
                    pasa a llamarse &quot;{recurso?.nombre}&quot;.
                  </span>
                )}
              </Campo>
            )}
            {verTodo && (
              <Campo label="Teléfono" hint="Opcional, para el equipo.">
                <Input type="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
              </Campo>
            )}
            {cambiaComision && (
              <Campo label="Comisión (%)" hint="Sobre sus servicios. El % por servicio y de productos, en Comisiones.">
                <Input type="number" value={comision} onChange={(e) => setComision(e.target.value)} placeholder="Opcional" />
              </Campo>
            )}
            {verTodo && (
              <Campo label="Orden en la agenda" hint="Las columnas van de menor a mayor.">
                <Input type="number" inputMode="numeric" value={orden} onChange={(e) => setOrden(e.target.value)} />
              </Campo>
            )}
          </div>
        )}
        {!esProfesional && (
          <Campo label="Orden en la agenda" hint="Las columnas van de menor a mayor.">
            <Input type="number" inputMode="numeric" value={orden} onChange={(e) => setOrden(e.target.value)} />
          </Campo>
        )}
        {!esProfesional && spa.espacios && (
          <Campo
            label="Tipo de espacio"
            hint="Los servicios que piden este tipo lo toman solo cuando está libre."
          >
            <Select
              value={tipoEspacioId}
              onChange={(e) => setTipoEspacioId(e.target.value)}
              aria-label="Tipo de espacio"
            >
              <option value="">Sin tipo (se agenda como columna propia)</option>
              {(tiposEspacio.datos ?? [])
                .filter((t) => t.activo || String(t.id) === tipoEspacioId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}
                  </option>
                ))}
            </Select>
          </Campo>
        )}

        {(verTodo || sucursales.length !== 1) && (
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-texto-2">Sucursales donde atiende</p>
            <SelectorVarios
              etiqueta="Sucursales donde atiende"
              opciones={sucursales}
              elegidos={sucursalIds}
              onChange={setSucursalIds}
              vacio="No hay sucursales activas."
            />
          </div>
        )}
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-texto-2">
            {esProfesional ? "Servicios que hace" : "Servicios que se hacen acá"}
          </p>
          <SelectorVarios
            etiqueta="Servicios"
            opciones={servicios
              .filter((s) => s.activo || servicioIds.includes(s.id))
              .map((s) => ({ id: s.id, nombre: s.nombre }))}
            elegidos={servicioIds}
            onChange={setServicioIds}
            vacio="Todavía no hay servicios: cargalos en la pestaña Servicios."
          />
        </div>
        {verTodo && esProfesional && servicioIds.length > 0 && (
          <div>
            <Casilla
              checked={verPropios}
              onChange={setVerPropios}
              ayuda="Si cobra distinto o tarda distinto que lo de lista. Vacío = lo del servicio."
            >
              Precio y duración propios
            </Casilla>
            {verPropios && (
              <ul className="mt-2 space-y-2" aria-label="Precio y duración propios">
                {servicioIds.map((id) => {
                  const s = servicios.find((x) => x.id === id);
                  if (!s) return null;
                  const p = propios[id] ?? { duracion: "", precio: "" };
                  const cambiar = (campo: "duracion" | "precio", v: string) =>
                    setPropios((prev) => ({ ...prev, [id]: { ...p, [campo]: v } }));
                  return (
                    <li key={id} className="flex flex-wrap items-center gap-2 text-[13px] text-texto-2">
                      <span className="min-w-0 flex-1 basis-40 truncate font-semibold">{s.nombre}</span>
                      <Input
                        type="number"
                        inputMode="numeric"
                        aria-label={`Minutos de ${s.nombre}`}
                        value={p.duracion}
                        onChange={(e) => cambiar("duracion", e.target.value)}
                        placeholder={s.duracionMin != null ? `${s.duracionMin} min` : "min"}
                        className="w-24"
                      />
                      <Input
                        type="number"
                        aria-label={`Precio de ${s.nombre}`}
                        value={p.precio}
                        onChange={(e) => cambiar("precio", e.target.value)}
                        placeholder={`Bs ${s.precio}`}
                        className="w-28"
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {!recurso && esProfesional && conTurnos.length > 0 && (
          <Campo label="Horario" hint="Después se puede cambiar en Horarios.">
            <Select value={horarioDe} onChange={(e) => setHorarioDe(e.target.value)} aria-label="Horario">
              {conTurnos.map((r) => (
                <option key={r.id} value={r.id}>
                  El mismo que {r.nombre}
                </option>
              ))}
              <option value="">Lo cargo después</option>
            </Select>
          </Campo>
        )}
        {puedeDarAcceso && (
          <div className="space-y-2">
            <Casilla checked={conAcceso} onChange={marcarAcceso} ayuda="Ve sólo su agenda y marca cuando empieza y termina.">
              Que entre desde su celular
            </Casilla>
            {conAcceso && (
              <div className="grid grid-cols-2 gap-3">
                <Campo label="Usuario">
                  <Input value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="off" />
                </Campo>
                <Campo label="Contraseña">
                  <Input value={clave} onChange={(e) => setClave(e.target.value)} autoCapitalize="none" autoComplete="off" />
                </Campo>
              </div>
            )}
          </div>
        )}

        {verTodo && (
          <div className="space-y-1">
            <Casilla checked={activo} onChange={setActivo} ayuda="Inactivo no aparece en la agenda; sus citas no se tocan.">
              Activo
            </Casilla>
            {/* Con `espacios` la cabina la asigna el sistema: no se elige al
                reservar (QA S2-15). */}
            {(esProfesional || !spa.espacios) && (
              <Casilla checked={publicado} onChange={setPublicado} ayuda="Aparece en tu página de reservas con su nombre público.">
                Se puede elegir al reservar online
              </Casilla>
            )}
          </div>
        )}
        {!recurso && esProfesional && !mas && (
          <button
            type="button"
            onClick={() => setMas(true)}
            className="text-[13px] font-semibold text-primary-700 hover:underline"
          >
            Más opciones
          </button>
        )}
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}
