import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AvisoOk, Badge, Boton, Campo, Cargando, Confirmar, ErrorMsg, Input, Select, useAviso } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { api } from "../../lib/api";
import { useAuth } from "../../store/AuthContext";
import type { Almacen } from "../../types";
import {
  type AjustesMarcado,
  apiMarcado,
  type EquipoSucursal,
  equipoGuardado,
  hora,
  type PersonaQueMarca,
  type QueSeMarca,
} from "../../lib/marcado/apiMarcado";
import { rutaAsistenciaDe } from "../../lib/marcado/asistencia";
import AgregarEmpleado from "./AgregarEmpleado";
import EditorHorario from "./EditorHorario";

const OPCIONES: { valor: QueSeMarca; titulo: string; texto: string }[] = [
  {
    valor: "AMBAS",
    titulo: "Entrada y salida",
    texto: "Recomendado. Sirve también para el turno cortado: el sistema alterna entrada y salida y suma las horas de cada tramo.",
  },
  { valor: "ENTRADA", titulo: "Sólo la entrada", texto: "Una marca por día, al llegar." },
  { valor: "SALIDA", titulo: "Sólo la salida", texto: "Una marca por día, al irse." },
];

type Uso = "QR" | "MARCAR" | "LAS_DOS";

const USOS: { valor: Uso; titulo: string; texto: string }[] = [
  { valor: "QR", titulo: "Muestra el QR", texto: "La tablet de la entrada: queda mostrando el QR y nada más. Tu sesión se cierra en este equipo." },
  { valor: "MARCAR", titulo: "Se marca desde acá", texto: "La PC de la recepción: quien inicia sesión acá marca con un toque, sin escanear." },
  { valor: "LAS_DOS", titulo: "Las dos", texto: "Una PC con dos monitores: el QR en una ventana y el sistema en la otra." },
];

function haceCuanto(iso: string | null): string {
  if (!iso) return "nunca";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `hace ${Math.max(1, s)} s`;
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  return `desde las ${hora(iso)}`;
}

/** Los límites que acepta el backend (`AjustesMarcadoDto`). */
const RADIO = { min: 30, max: 5000 };
const TOLERANCIA = { min: 0, max: 120 };

/**
 * Configuración → Marcado de asistencia (PLAN-MARCADO-QR M6, M10 y §0.8): qué
 * se marca, el resumen del día y los equipos de cada sucursal. Un equipo se
 * registra desde ESE equipo, con la sesión del dueño: sin códigos (M2).
 *
 * Desde el 17-dic-2026, además: hasta dónde vale la ubicación del celular, la
 * tolerancia del atraso, el horario de cada persona y el alta de quien sólo
 * marca. `?horario=<id>` abre directo el horario de esa persona (el enlace de
 * «Sin horario cargado» en su asistencia).
 */
export default function ConfigMarcado() {
  const { logout } = useAuth();
  const [params, setParams] = useSearchParams();
  const [ajustes, setAjustes] = useState<AjustesMarcado | null>(null);
  const [personas, setPersonas] = useState<PersonaQueMarca[]>([]);
  const [conHorario, setConHorario] = useState<PersonaQueMarca | null>(null);
  const [agregando, setAgregando] = useState(false);
  // Ubicación y atrasos: se editan como texto y se guardan con el botón.
  const [radio, setRadio] = useState("");
  const [tolerancia, setTolerancia] = useState("");
  const [equipos, setEquipos] = useState<EquipoSucursal[] | null>(null);
  const [sucursales, setSucursales] = useState<Almacen[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, mostrarAviso] = useAviso();
  const [esteEquipo, setEsteEquipo] = useState(equipoGuardado.leer);
  const [quitar, setQuitar] = useState<EquipoSucursal | null>(null);
  // El alta de este equipo.
  const [almacenId, setAlmacenId] = useState("");
  const [nombre, setNombre] = useState("");
  const [uso, setUso] = useState<Uso>("QR");
  const [registrando, setRegistrando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [a, e, s, p] = await Promise.all([
        apiMarcado.ajustes(),
        apiMarcado.equipos(),
        api.getSucursales(),
        apiMarcado.personas(),
      ]);
      setAjustes(a);
      setRadio(String(a.radioMetros ?? 150));
      setTolerancia(String(a.toleranciaMin ?? 5));
      setPersonas(p);
      setEquipos(e);
      const activas = s.filter((x) => x.activo && x.tipo !== "DEPOSITO");
      setSucursales(activas);
      setAlmacenId((prev) => prev || String(activas.find((x) => x.esPrincipal)?.id ?? activas[0]?.id ?? ""));
      // La credencial guardada ya no figura (se quitó desde otro lado): se olvida.
      const guardado = equipoGuardado.leer();
      if (guardado && !e.some((x) => x.id === guardado.id)) {
        equipoGuardado.borrar();
        setEsteEquipo(null);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  // El enlace «Cargar su horario» de la asistencia: abre el editor de esa persona.
  const pedidoHorario = Number(params.get("horario")) || null;
  useEffect(() => {
    if (!pedidoHorario || !personas.length) return;
    const p = personas.find((x) => x.id === pedidoHorario);
    if (p) setConHorario(p);
    setParams({}, { replace: true });
  }, [pedidoHorario, personas, setParams]);

  const guardarUbicacionYAtrasos = async () => {
    const r = Number(radio);
    const t = Number(tolerancia);
    if (!Number.isInteger(r) || r < RADIO.min || r > RADIO.max) {
      setError(`El radio va en metros, de ${RADIO.min} a ${RADIO.max}.`);
      return;
    }
    if (!Number.isInteger(t) || t < TOLERANCIA.min || t > TOLERANCIA.max) {
      setError(`La tolerancia va en minutos, de ${TOLERANCIA.min} a ${TOLERANCIA.max}.`);
      return;
    }
    await guardarAjustes({ radioMetros: r, toleranciaMin: t });
  };

  const guardarAjustes = async (cambio: Partial<AjustesMarcado>) => {
    setError(null);
    try {
      setAjustes(await apiMarcado.guardarAjustes(cambio));
      mostrarAviso("Guardado.");
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const registrar = async () => {
    if (!almacenId) {
      setError("Elegí la sucursal de este equipo.");
      return;
    }
    setRegistrando(true);
    setError(null);
    try {
      const r = await apiMarcado.crearEquipo({
        almacenId: Number(almacenId),
        ...(nombre.trim() ? { nombre: nombre.trim() } : {}),
        muestraQr: uso !== "MARCAR",
        permiteMarcar: uso !== "QR",
      });
      const guardado = { credencial: r.credencial, ...r.equipo };
      equipoGuardado.guardar(guardado);
      setEsteEquipo(guardado);
      if (uso === "QR") {
        // La tablet queda mostrando el QR y nada más: sin la sesión del dueño,
        // nadie puede vender ni ver reportes desde ahí.
        logout();
        window.location.assign("/pantalla-marcado");
        return;
      }
      mostrarAviso(`Listo: «${r.equipo.nombre}» quedó registrado.`);
      await cargar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRegistrando(false);
    }
  };

  const confirmarQuitar = async () => {
    if (!quitar) return;
    try {
      await apiMarcado.quitarEquipo(quitar.id);
      if (esteEquipo?.id === quitar.id) {
        equipoGuardado.borrar();
        setEsteEquipo(null);
      }
      mostrarAviso(`«${quitar.nombre}» ya no sirve para marcar.`);
      setQuitar(null);
      await cargar();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  if (!ajustes || !equipos) {
    return (
      <div className="mx-auto max-w-3xl p-4 sm:p-6">
        <ErrorMsg onReintentar={() => void cargar()}>{error}</ErrorMsg>
        {!error && <Cargando />}
      </div>
    );
  }

  const tarjeta = "rounded-2xl border border-borde bg-white p-5";
  // Sin la ubicación de la sucursal no hay con qué comparar: el servidor no
  // señala nada. `null` explícito: un backend que no manda el dato no avisa.
  const sinUbicar = sucursales.filter((s) => s.latitud === null || s.longitud === null);
  const cambioUbicacion =
    radio !== String(ajustes.radioMetros ?? 150) || tolerancia !== String(ajustes.toleranciaMin ?? 5);
  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-bold text-texto">Marcado de asistencia</h1>
        <p className="mt-0.5 text-sm text-texto-3">
          Un QR que cambia cada 30 segundos en la sucursal: cada uno lo escanea con su celular para marcar.
        </p>
      </div>
      {aviso && <AvisoOk>{aviso}</AvisoOk>}
      <ErrorMsg>{error}</ErrorMsg>

      <section className={tarjeta}>
        <h2 className="text-[15px] font-bold text-texto">Qué se marca</h2>
        <div className="mt-3 space-y-2" role="radiogroup" aria-label="Qué se marca">
          {OPCIONES.map((o) => (
            <label
              key={o.valor}
              className={`flex cursor-pointer gap-3 rounded-xl border p-3.5 ${ajustes.marcas === o.valor ? "border-primary bg-primary-50" : "border-borde"}`}
            >
              <input
                type="radio"
                name="marcas"
                className="mt-1 accent-[var(--color-primary-boton)]"
                checked={ajustes.marcas === o.valor}
                onChange={() => void guardarAjustes({ marcas: o.valor })}
              />
              <span>
                <span className="block text-[14px] font-semibold text-texto">{o.titulo}</span>
                <span className="block text-[13px] text-texto-3">{o.texto}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className={tarjeta}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold text-texto">Resumen del día</h2>
            <p className="mt-0.5 text-[13px] text-texto-3">
              Una notificación a la hora que elijas: cuántos marcaron en cada sucursal, quién falta y lo que hay para revisar.
            </p>
          </div>
          <label className="flex shrink-0 items-center gap-2 text-[14px] font-semibold text-texto-2">
            <input
              type="checkbox"
              className="h-5 w-5 accent-[var(--color-primary-boton)]"
              checked={ajustes.resumenHora != null}
              onChange={(e) => void guardarAjustes({ resumenHora: e.target.checked ? 9 : null })}
            />
            Prendido
          </label>
        </div>
        {ajustes.resumenHora != null && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Campo label="A las">
              <Select
                value={String(ajustes.resumenHora)}
                onChange={(e) => void guardarAjustes({ resumenHora: Number(e.target.value) })}
                className="w-28"
              >
                {Array.from({ length: 10 }, (_, i) => i + 6).map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}:00
                  </option>
                ))}
              </Select>
            </Campo>
            <p className="max-w-sm rounded-xl bg-slate-50 px-3 py-2 text-[13px] text-texto-2">
              «Centro: marcaron 11 de 12. Falta Pedro Flores (suele llegar 08:00).» Quién falta se deduce solo: quien marcó
              ese día de la semana en las últimas semanas.
            </p>
          </div>
        )}
      </section>

      <section className={tarjeta}>
        <h2 className="text-[15px] font-bold text-texto">Ubicación y atrasos</h2>
        <p className="mt-0.5 text-[13px] text-texto-3">
          Al leer el QR, el celular manda dónde está. Lejos del local o sin ubicación, la marca entra igual y queda para revisar.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Campo label="Hasta cuántos metros del local vale la ubicación" hint={`De ${RADIO.min} a ${RADIO.max}. De fábrica, 150.`}>
            <Input type="number" inputMode="numeric" value={radio} onChange={(e) => setRadio(e.target.value)} aria-label="Radio en metros" />
          </Campo>
          <Campo label="Minutos de tolerancia antes de contar un atraso" hint={`De ${TOLERANCIA.min} a ${TOLERANCIA.max}. De fábrica, 5.`}>
            <Input
              type="number"
              inputMode="numeric"
              value={tolerancia}
              onChange={(e) => setTolerancia(e.target.value)}
              aria-label="Tolerancia en minutos"
            />
          </Campo>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Boton onClick={() => void guardarUbicacionYAtrasos()} disabled={!cambioUbicacion}>
            Guardar
          </Boton>
          <span className="text-[12px] text-texto-4">
            Pasada la tolerancia, el atraso cuenta entero: con 5 min, llegar 12 tarde son 12.
          </span>
        </div>
        {sinUbicar.length > 0 && (
          <p className="mt-3 rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] text-warning-text">
            {sinUbicar.length === 1 ? `«${sinUbicar[0].nombre}» no tiene` : `${sinUbicar.map((s) => `«${s.nombre}»`).join(", ")} no tienen`}{" "}
            la ubicación cargada: ahí no se compara dónde marcan.{" "}
            <Link to="/configuracion/sucursales" className="font-semibold underline">
              Cargala en el mapa
            </Link>
          </p>
        )}
      </section>

      <section className={tarjeta}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold text-texto">Empleados que marcan</h2>
            <p className="mt-0.5 text-[13px] text-texto-3">
              El horario de cada uno: con él se calculan los atrasos, las salidas antes de hora y las faltas.
            </p>
          </div>
          <Boton variante="soft" icono="plus" onClick={() => setAgregando(true)}>
            Agregar empleado
          </Boton>
        </div>
        {personas.length === 0 ? (
          <p className="mt-3 rounded-xl bg-slate-50 px-3.5 py-3 text-[14px] text-texto-3">
            Todavía no hay nadie. Agregá a quien sólo marca, o dale acceso desde Personal.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-borde">
            {personas.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold text-texto">{p.nombre}</p>
                  {p.cargo && <p className="truncate text-[13px] text-texto-3">{p.cargo}</p>}
                </div>
                <Link to={rutaAsistenciaDe(p.id)} className="text-[13px] font-semibold text-primary-700 hover:underline">
                  Asistencia
                </Link>
                <Boton variante="ghost" icono="clock" onClick={() => setConHorario(p)}>
                  Horario
                </Boton>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={tarjeta}>
        <h2 className="text-[15px] font-bold text-texto">Equipos de las sucursales</h2>
        <p className="mt-0.5 text-[13px] text-texto-3">La tablet que muestra el QR y la PC de la recepción.</p>
        {equipos.length === 0 ? (
          <p className="mt-3 rounded-xl bg-slate-50 px-3.5 py-3 text-[14px] text-texto-3">
            Todavía no hay ninguno. Registrá este equipo abajo, desde la tablet o la PC de la sucursal.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-borde">
            {equipos.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${e.enLinea ? "bg-emerald-500" : "bg-slate-300"}`} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold text-texto">
                    {e.nombre}
                    {esteEquipo?.id === e.id && <span className="ml-2 text-[12px] font-normal text-primary-700">(este equipo)</span>}
                  </p>
                  <p className="text-[13px] text-texto-3">
                    {e.sucursal} · {e.enLinea ? `En línea · ${haceCuanto(e.ultimaVez)}` : `Sin señal ${haceCuanto(e.ultimaVez)}`}
                  </p>
                  {e.otraConexionEn && (
                    <p className="mt-0.5 text-[13px] text-warning-text">
                      Se usó desde otra conexión a las {hora(e.otraConexionEn)}. Si no cambió el internet del local, quitalo y registralo de nuevo.
                    </p>
                  )}
                </div>
                <div className="flex gap-1.5">
                  {e.muestraQr && <Badge tono="marca">QR</Badge>}
                  {e.permiteMarcar && <Badge tono="verde">Marca acá</Badge>}
                </div>
                <Boton variante="ghost" onClick={() => setQuitar(e)}>
                  Quitar
                </Boton>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={tarjeta}>
        <h2 className="text-[15px] font-bold text-texto">Este equipo</h2>
        {esteEquipo ? (
          <div className="mt-3 space-y-3">
            <p className="text-[14px] text-texto-2">
              Está registrado como <strong>{esteEquipo.nombre}</strong> ({esteEquipo.sucursal}).
              {esteEquipo.permiteMarcar && " Quien inicie sesión acá marca con un toque."}
            </p>
            <div className="flex flex-wrap gap-2">
              {esteEquipo.muestraQr && (
                <Boton icono="pantalla" onClick={() => window.open("/pantalla-marcado", "_blank", "noopener")}>
                  Abrir la pantalla del QR
                </Boton>
              )}
              <Boton
                variante="ghost"
                onClick={() => {
                  equipoGuardado.borrar();
                  setEsteEquipo(null);
                }}
              >
                Olvidarlo en este navegador
              </Boton>
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-4">
            <p className="text-[13px] text-texto-3">Hacelo desde la tablet o la PC que va a quedar en la sucursal, con tu usuario.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Sucursal">
                <Select value={almacenId} onChange={(e) => setAlmacenId(e.target.value)}>
                  {sucursales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))}
                </Select>
              </Campo>
              <Campo label="Nombre" hint="Opcional: «Tablet de la entrada», «PC de recepción».">
                <Input value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} />
              </Campo>
            </div>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Qué hace este equipo">
              {USOS.map((u) => (
                <label
                  key={u.valor}
                  className={`flex cursor-pointer flex-col gap-1 rounded-xl border p-3.5 ${uso === u.valor ? "border-primary bg-primary-50" : "border-borde"}`}
                >
                  <span className="flex items-center gap-2 text-[14px] font-semibold text-texto">
                    <input type="radio" name="uso" className="accent-[var(--color-primary-boton)]" checked={uso === u.valor} onChange={() => setUso(u.valor)} />
                    {u.titulo}
                  </span>
                  <span className="text-[13px] text-texto-3">{u.texto}</span>
                </label>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <Boton onClick={() => void registrar()} disabled={registrando}>
                {registrando ? "Registrando…" : uso === "QR" ? "Usar este equipo como pantalla del QR" : "Registrar este equipo"}
              </Boton>
              <span className="flex items-center gap-1.5 text-[12px] text-texto-4">
                <Icon name="lock" size={14} />
                El equipo guarda su propia llave, no tu clave.
              </span>
            </div>
          </div>
        )}
      </section>

      <EditorHorario
        persona={conHorario}
        onClose={() => setConHorario(null)}
        onGuardado={(m) => {
          setConHorario(null);
          mostrarAviso(m);
        }}
      />
      <AgregarEmpleado
        abierto={agregando}
        sucursales={sucursales}
        onClose={() => setAgregando(false)}
        onCreado={(m) => {
          setAgregando(false);
          mostrarAviso(m);
          void cargar();
        }}
      />

      <Confirmar
        abierto={!!quitar}
        titulo={`¿Quitar «${quitar?.nombre ?? ""}»?`}
        texto="Deja de servir al instante: su QR y su llave ya no marcan. Las marcas hechas con él quedan."
        etiquetaOk="Quitar"
        peligroso
        onOk={() => void confirmarQuitar()}
        onCancel={() => setQuitar(null)}
      />
    </div>
  );
}
