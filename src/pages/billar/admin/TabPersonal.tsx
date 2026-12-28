import { useEffect, useState } from "react";
import InputMonto from "../../../components/InputMonto";
import { Input, Select } from "../../../components/ui";
import { useApi } from "../../../lib/useApi";
import { BotonB, ErrorAccion, Nota, Tarjeta } from "../ui";
import { apiSueldos, type CadaCuanto, type FormaSueldo, type PersonaSueldo } from "../sueldos/apiSueldos";
import { CADAS, DIAS_LARGOS, FORMAS, unidadDe } from "../sueldos/pagoPersonal.datos";
import {
  borradorDe,
  cambioDeFila,
  conForma,
  conFormaDeDia,
  errorDeAlta,
  hayCambio,
  nombreLimpio,
  ordenarPersonal,
  PAGO_VACIO,
  type BorradorDia,
  type BorradorPago,
} from "../sueldos/Personal.datos";
import { Etiqueta } from "./piezas";

/**
 * Mesas de billar → Personal (Kevin, 13-dic): lo que se le paga a cada
 * persona, y quién es esa persona. El pago NO se registra acá: acá se carga cómo
 * gana (por hora, día, semana o mes, o según el día), lo que vale su hora extra y
 * cada cuánto se le paga (Kevin, 27-dic), y después el pago lo propone. Cambiarlo no toca los
 * pagos ya hechos: cada uno guarda el suyo.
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
        Elegí cómo gana cada uno (por hora, por día, por semana o por mes), cuánto, y a cuánto es su hora extra. Si unos días
        gana por hora y otros por día, elegí «Según el día». Se le paga en
        Gastos operativos, con «Pagar al personal»; o en el día con la plata de la caja, en Supervisión, con «Sueldo». Lo que
        cambies acá no toca los pagos ya hechos.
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

/** Cómo gana, cuánto, su hora extra y cada cuánto cobra. La misma pieza en la fila y en el alta. */
function CamposDePago({
  pago,
  guardado,
  onCambiar,
  de = "",
  deshabilitado,
}: {
  pago: BorradorPago;
  /** Lo que tiene cargado: al volver a su forma, vuelve su monto. */
  guardado: BorradorPago;
  onCambiar: (p: BorradorPago) => void;
  /** « de Rosa», para que cada campo se nombre solo en la lista. */
  de?: string;
  deshabilitado: boolean;
}) {
  const fijo = pago.forma === "SEMANA" || pago.forma === "MES";
  const segunDia = pago.forma === "SEGUN_DIA";
  const monto = `Sueldo por ${unidadDe(pago.forma)}`;
  return (
    <div className={`grid grid-cols-2 gap-3 ${segunDia ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
      <div className={segunDia ? "col-span-2 min-w-0 lg:col-span-1" : "min-w-0"}>
        <Etiqueta>Gana</Etiqueta>
        <Select
          aria-label={`Cómo gana${de}`}
          value={pago.forma}
          disabled={deshabilitado}
          onChange={(e) => onCambiar(conForma(pago, e.target.value as FormaSueldo, guardado))}
        >
          {FORMAS.map((f) => (
            <option key={f.valor} value={f.valor}>
              {f.texto}
            </option>
          ))}
        </Select>
      </div>
      {segunDia ? (
        <div className="order-last col-span-full">
          <DiasDeLaSemana dias={pago.porDia} onCambiar={(porDia) => onCambiar({ ...pago, porDia })} de={de} deshabilitado={deshabilitado} />
        </div>
      ) : (
        <div className="min-w-0">
          <Etiqueta>{monto}</Etiqueta>
          <InputMonto
            aria-label={`${monto}${de}`}
            value={pago.monto}
            onChange={(t) => onCambiar({ ...pago, monto: t })}
            placeholder="Sin cargar"
            disabled={deshabilitado}
          />
        </div>
      )}
      <div className="min-w-0">
        <Etiqueta>Hora extra</Etiqueta>
        <InputMonto
          aria-label={`Valor de la hora extra${de}`}
          value={pago.hora}
          onChange={(t) => onCambiar({ ...pago, hora: t })}
          placeholder="Sin cargar"
          disabled={deshabilitado}
        />
      </div>
      <div className="min-w-0">
        <Etiqueta>Se le paga</Etiqueta>
        <Select
          aria-label={`Cada cuánto se le paga${de}`}
          value={pago.cada}
          // El monto fijo por semana o por mes va con su ritmo.
          disabled={deshabilitado || fijo}
          onChange={(e) => onCambiar({ ...pago, cada: e.target.value as CadaCuanto })}
        >
          {CADAS.map((c) => (
            <option key={c.valor} value={c.valor}>
              {c.texto}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}

/** Lo que gana cada día de la semana: por hora, por día, o no trabaja. */
function DiasDeLaSemana({
  dias,
  onCambiar,
  de,
  deshabilitado,
}: {
  dias: BorradorDia[];
  onCambiar: (dias: BorradorDia[]) => void;
  de: string;
  deshabilitado: boolean;
}) {
  return (
    <ul className="max-w-xl space-y-2">
      {dias.map((d, i) => {
        const nombre = DIAS_LARGOS[i];
        return (
          <li key={nombre} className="grid grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,1fr)]">
            <span className="text-[13px] font-semibold text-texto-2">
              {nombre.slice(0, 3)}
              <span className="hidden sm:inline">{nombre.slice(3)}</span>
            </span>
            <Select
              aria-label={`${nombre}: cómo gana${de}`}
              value={d.forma}
              disabled={deshabilitado}
              onChange={(e) => onCambiar(conFormaDeDia(dias, i, e.target.value as BorradorDia["forma"]))}
            >
              <option value="">No trabaja</option>
              <option value="HORA">Por hora</option>
              <option value="DIA">Por día</option>
            </Select>
            {d.forma !== "" && (
              <InputMonto
                aria-label={`${nombre}: ${d.forma === "HORA" ? "Bs por hora" : "Bs por el día"}${de}`}
                value={d.monto}
                onChange={(t) => onCambiar(dias.map((x, j) => (j === i ? { ...x, monto: t } : x)))}
                placeholder={d.forma === "HORA" ? "Bs la hora" : "Bs el día"}
                disabled={deshabilitado}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Una persona: quién es y lo que se le paga, con su propio «Guardar» que aparece al cambiar algo. */
function FilaPersona({ persona, onGuardada }: { persona: PersonaSueldo; onGuardada: (mensaje: string) => void }) {
  const [pago, setPago] = useState(() => borradorDe(persona));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  // Lo guardado manda: tras recargar la lista, la fila vuelve a lo que tiene el servidor.
  useEffect(() => {
    const { forma, montoBs, porDia, cada, horaExtraBs } = persona;
    setPago(borradorDe({ forma, montoBs, porDia, cada, horaExtraBs }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona.forma, persona.montoBs, JSON.stringify(persona.porDia), persona.cada, persona.horaExtraBs]);

  const cambio = hayCambio(persona, pago);

  const guardar = async () => {
    if (guardando) return;
    const c = cambioDeFila(pago);
    if (c.error) return setError(c.error);
    setGuardando(true);
    setError("");
    try {
      await apiSueldos.cambiarPersona(persona.id, c.cambio);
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

      <div className="mt-3">
        <CamposDePago pago={pago} guardado={borradorDe(persona)} onCambiar={setPago} de={` de ${persona.nombre}`} deshabilitado={guardando} />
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
              setPago(borradorDe(persona));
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
  const [pago, setPago] = useState(PAGO_VACIO);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const crear = async () => {
    if (guardando) return;
    const falta = errorDeAlta(nombre, pago);
    if (falta) return setError(falta);
    setGuardando(true);
    setError("");
    try {
      await apiSueldos.altaPersona({
        nombre: nombreLimpio(nombre),
        ...(celular.trim() ? { telefono: celular.trim() } : {}),
        ...cambioDeFila(pago).cambio,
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
        </div>
        <CamposDePago pago={pago} guardado={PAGO_VACIO} onCambiar={setPago} deshabilitado={guardando} />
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
