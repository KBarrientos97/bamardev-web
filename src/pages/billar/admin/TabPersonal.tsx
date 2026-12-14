import { useEffect, useState } from "react";
import InputMonto from "../../../components/InputMonto";
import { Input } from "../../../components/ui";
import { useApi } from "../../../lib/useApi";
import { BotonB, ErrorAccion, Nota, Tarjeta } from "../ui";
import { apiSueldos, type PersonaSueldo } from "../sueldos/apiSueldos";
import { cambioDeFila, errorDeAlta, hayCambioMontos, montoDeTexto, nombreLimpio, ordenarPersonal, textoDeMonto } from "../sueldos/Personal.datos";
import { Etiqueta } from "./piezas";

/**
 * Mesas de billar → Personal (Kevin, 13-dic): lo que se le paga a cada
 * persona, y quién es esa persona. El pago del día NO se registra acá sino en
 * Supervisión (como la cena): acá sólo se carga el sueldo por día y lo que vale
 * la hora extra, que después el pago propone.
 *
 * Guarda POR FILA y no con el «Guardar cambios» de Tarifas: son rutas
 * distintas, y mezclarlas haría que tocar el sueldo de una persona dejara
 * pendiente (o guardara) una tarifa.
 *
 * Los campos vacíos son «sin cargar», no cero. Activar y desactivar sólo es
 * para la gente sin usuario: a quien tiene login se lo cambia desde Usuarios,
 * porque renombrarlo acá rompería el espejo usuario ↔ persona.
 */
export function TabPersonal() {
  const lista = useApi(() => apiSueldos.personal(true), []);
  const [agregando, setAgregando] = useState(false);
  const [aviso, setAviso] = useState("");

  const personas = lista.datos ? ordenarPersonal(lista.datos) : null;

  return (
    <div className="space-y-4">
      <Nota tono="gris">
        Cargá lo que se le paga a cada uno por día y lo que vale su hora extra. El pago se registra en Supervisión, con el botón
        «Sueldo»: ahí se propone el monto de acá y lo podés cambiar.
      </Nota>

      {aviso && (
        <p role="status" className="rounded-xl bg-primary-50 px-3.5 py-2.5 text-[13px] font-semibold text-primary-700">
          {aviso}
        </p>
      )}

      <Tarjeta
        icono="users"
        titulo="Personal"
        extra={personas ? `${personas.filter((p) => p.activo).length} activos` : undefined}
        cuerpo="p-0"
      >
        {lista.error ? (
          <div className="px-4 py-4 sm:px-5">
            <ErrorAccion texto={lista.error} />
            <BotonB className="mt-3" onClick={lista.recargar}>
              Reintentar
            </BotonB>
          </div>
        ) : personas == null ? (
          <p className="px-4 py-5 text-sm text-texto-3 sm:px-5">Cargando…</p>
        ) : personas.length === 0 ? (
          <p className="px-4 py-5 text-sm text-texto-3 sm:px-5">Todavía no hay nadie. Agregá a la primera persona abajo.</p>
        ) : (
          <ul className="divide-y divide-borde-soft">
            {personas.map((p) => (
              <FilaPersona
                key={p.id}
                persona={p}
                onGuardada={(msg) => {
                  setAviso(msg);
                  lista.recargar();
                }}
              />
            ))}
          </ul>
        )}
      </Tarjeta>

      {agregando ? (
        <FormAlta
          onCerrar={() => setAgregando(false)}
          onCreada={(nombre) => {
            setAgregando(false);
            setAviso(`${nombre} quedó en el personal.`);
            lista.recargar();
          }}
        />
      ) : (
        <BotonB icono="plus" onClick={() => setAgregando(true)}>
          Agregar persona sin usuario
        </BotonB>
      )}
    </div>
  );
}

/** Una persona: quién es y sus dos montos, con su propio «Guardar» que aparece al cambiar algo. */
function FilaPersona({ persona, onGuardada }: { persona: PersonaSueldo; onGuardada: (mensaje: string) => void }) {
  const [sueldo, setSueldo] = useState(textoDeMonto(persona.sueldoDiaBs));
  const [hora, setHora] = useState(textoDeMonto(persona.horaExtraBs));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  // Lo guardado manda: tras recargar la lista, la fila vuelve a lo que tiene el servidor.
  useEffect(() => {
    setSueldo(textoDeMonto(persona.sueldoDiaBs));
    setHora(textoDeMonto(persona.horaExtraBs));
  }, [persona.sueldoDiaBs, persona.horaExtraBs]);

  const cambio = hayCambioMontos(persona, sueldo, hora);

  const guardar = async () => {
    if (guardando) return;
    const c = cambioDeFila(sueldo, hora);
    if (!c.ok) return setError(c.error);
    setGuardando(true);
    setError("");
    try {
      await apiSueldos.cambiarPersona(persona.id, { sueldoDiaBs: c.sueldoDiaBs, horaExtraBs: c.horaExtraBs });
      onGuardada(`Guardado lo de ${persona.nombre}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  };

  const alternarActivo = async () => {
    if (guardando) return;
    setGuardando(true);
    setError("");
    try {
      await apiSueldos.cambiarPersona(persona.id, { activo: !persona.activo });
      onGuardada(persona.activo ? `${persona.nombre} quedó inactivo: ya no se le paga desde Supervisión.` : `${persona.nombre} volvió al personal.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cambiar.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <li className={`px-4 py-4 sm:px-5 ${persona.activo ? "" : "bg-slate-50/70"}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={`min-w-0 truncate text-[15px] font-bold ${persona.activo ? "text-texto" : "text-texto-3"}`}>{persona.nombre}</span>
        <span
          className={`shrink-0 rounded-md px-1.5 py-px text-[11px] font-bold ${
            persona.conUsuario ? "bg-primary-50 text-primary-700" : "bg-slate-100 text-texto-2"
          }`}
        >
          {persona.conUsuario ? "Usa el sistema" : "Sin usuario"}
        </span>
        {!persona.activo && <span className="shrink-0 rounded-md bg-slate-200 px-1.5 py-px text-[11px] font-bold text-texto-2">Inactivo</span>}
        {persona.cargo && <span className="min-w-0 truncate text-[12px] text-texto-3">{persona.cargo}</span>}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <Etiqueta>Sueldo por día</Etiqueta>
          <InputMonto
            aria-label={`Sueldo por día de ${persona.nombre}`}
            value={sueldo}
            onChange={setSueldo}
            placeholder="Sin cargar"
            disabled={guardando}
          />
        </div>
        <div className="min-w-0">
          <Etiqueta>Hora extra</Etiqueta>
          <InputMonto
            aria-label={`Valor de la hora extra de ${persona.nombre}`}
            value={hora}
            onChange={setHora}
            placeholder="Sin cargar"
            disabled={guardando}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {cambio && (
          <BotonB variante="verde" icono="check" disabled={guardando} onClick={() => void guardar()}>
            {guardando ? "Guardando…" : "Guardar"}
          </BotonB>
        )}
        {cambio && (
          <BotonB
            disabled={guardando}
            onClick={() => {
              setSueldo(textoDeMonto(persona.sueldoDiaBs));
              setHora(textoDeMonto(persona.horaExtraBs));
              setError("");
            }}
          >
            Descartar
          </BotonB>
        )}
        {!persona.conUsuario && (
          <BotonB className="ml-auto" variante={persona.activo ? "rosa" : "menta"} disabled={guardando} onClick={() => void alternarActivo()}>
            {persona.activo ? "Desactivar" : "Activar"}
          </BotonB>
        )}
      </div>
      {persona.conUsuario && <p className="mt-2 text-[12px] text-texto-3">Su nombre y si está activo se cambian desde Usuarios.</p>}
      <ErrorAccion texto={error} />
    </li>
  );
}

/** El alta de alguien sin usuario (quien limpia, por ejemplo). Todo vacío: nada se rellena solo. */
function FormAlta({ onCerrar, onCreada }: { onCerrar: () => void; onCreada: (nombre: string) => void }) {
  const [nombre, setNombre] = useState("");
  const [celular, setCelular] = useState("");
  const [sueldo, setSueldo] = useState("");
  const [hora, setHora] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const crear = async () => {
    if (guardando) return;
    const falta = errorDeAlta(nombre, sueldo, hora);
    if (falta) return setError(falta);
    setGuardando(true);
    setError("");
    try {
      const s = montoDeTexto(sueldo);
      const h = montoDeTexto(hora);
      await apiSueldos.altaPersona({
        nombre: nombreLimpio(nombre),
        ...(celular.trim() ? { telefono: celular.trim() } : {}),
        ...(s != null ? { sueldoDiaBs: s } : {}),
        ...(h != null ? { horaExtraBs: h } : {}),
      });
      onCreada(nombreLimpio(nombre));
    } catch (e) {
      // Un nombre repetido vuelve como 409 con su mensaje: se muestra tal cual.
      setError(e instanceof Error ? e.message : "No se pudo agregar.");
      setGuardando(false);
    }
  };

  return (
    <Tarjeta icono="plus" titulo="Persona sin usuario">
      <div className="space-y-3">
        <p className="text-[13px] text-texto-3">Alguien que cobra pero no entra al sistema, como quien limpia.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <Etiqueta>Nombre</Etiqueta>
            <Input aria-label="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} />
          </div>
          <div className="min-w-0">
            <Etiqueta opcional>Celular</Etiqueta>
            <Input aria-label="Celular" inputMode="tel" value={celular} onChange={(e) => setCelular(e.target.value)} maxLength={20} />
          </div>
          <div className="min-w-0">
            <Etiqueta opcional>Sueldo por día</Etiqueta>
            <InputMonto aria-label="Sueldo por día" value={sueldo} onChange={setSueldo} placeholder="Sin cargar" />
          </div>
          <div className="min-w-0">
            <Etiqueta opcional>Hora extra</Etiqueta>
            <InputMonto aria-label="Valor de la hora extra" value={hora} onChange={setHora} placeholder="Sin cargar" />
          </div>
        </div>
        <ErrorAccion texto={error} />
        <div className="flex flex-wrap justify-end gap-2">
          <BotonB disabled={guardando} onClick={onCerrar}>
            Cancelar
          </BotonB>
          <BotonB variante="verde" icono="check" disabled={guardando} onClick={() => void crear()}>
            {guardando ? "Agregando…" : "Agregar"}
          </BotonB>
        </div>
      </div>
    </Tarjeta>
  );
}
