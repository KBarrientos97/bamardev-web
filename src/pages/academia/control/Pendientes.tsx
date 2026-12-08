import { useState, type ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import { Cargando, ErrorMsg, Select } from "../../../components/ui";
import { apiAcademia } from "../../../lib/academia/apiAcademia";
import { mesDe, sumarMeses, tituloMes } from "../../../lib/academia/calendario";
import { fechaCorta, horarioGrupo, nombreDe } from "../../../lib/academia/formato";
import type { PanelControl } from "../../../lib/academia/tipos";
import { useControlaAsistencia } from "../../../lib/academia/useControlaAsistencia";
import { usePalabras } from "../../../lib/academia/usePalabras";
import { fmtFecha, fmtMoney } from "../../../lib/format";
import { useApi } from "../../../lib/useApi";
import { BotonFila, Chip, EstadoPagoTexto, GrillaKpi, KpiTarjeta, LISTA, TABLA, Tarjeta } from "../piezas";
import { YNMas } from "./YNMas";

type Mirar = "asistenSinPagar" | "pagaronNoVienen" | "descuentosConPin" | "ventasAnuladas";

/**
 * Supervisión → Control (7-dic): lo que conviene mirar en el mes para que nadie
 * infle los cursos ni se quede con plata. Venía del Panel de control: grupos
 * con sobrecupo o sin docente, quién viene sin pagar, quién pagó y no viene,
 * los descuentos con PIN, las ventas anuladas y las inscripciones por persona.
 */
export default function Pendientes({ sucursalId, variasSedes }: { sucursalId: number | null | undefined; variasSedes: boolean }) {
  const hoy = mesDe(new Date());
  const [mes, setMes] = useState(hoy);
  const [mirar, setMirar] = useState<Mirar>("asistenSinPagar");
  const datos = useApi(() => apiAcademia.control(mes, sucursalId), [mes, sucursalId]);
  const d = datos.datos;
  const meses = Array.from({ length: 6 }, (_, i) => sumarMeses(hoy, -i));

  return (
    <>
      <div className="w-44">
        <Select aria-label="Mes" value={mes} onChange={(e) => setMes(e.target.value)}>
          {meses.map((m) => (
            <option key={m} value={m}>
              {tituloMes(m)}
            </option>
          ))}
        </Select>
      </div>

      {datos.error && !d ? (
        <ErrorMsg onReintentar={datos.recargar}>{datos.error}</ErrorMsg>
      ) : !d ? (
        <Cargando />
      ) : (
        <>
          <Sobrecupos filas={d.sobrecupos ?? []} variasSedes={variasSedes} />

          <GruposSinDocente filas={d.gruposSinDocente ?? []} total={d.gruposSinDocenteTotal} />

          <ParaMirar d={d} mirar={mirar} onMirar={setMirar} />

          <Tarjeta id="t-personas" titulo="Inscripciones por persona" sinRelleno>
            {d.inscripcionesPorUsuario.length === 0 ? (
              <p className="p-4 text-sm text-texto-3 sm:p-5">Nadie inscribió este mes.</p>
            ) : (
              <PorPersona filas={d.inscripcionesPorUsuario} variasSedes={variasSedes} />
            )}
          </Tarjeta>
        </>
      )}
    </>
  );
}

/**
 * Grupos con más inscritos que su cupo (B-31): el sobrecupo confirmado y la
 * inscripción con el grupo cerrado son a propósito, pero el dueño tiene que
 * enterarse para conseguir aula o abrir otro grupo.
 */
function Sobrecupos({ filas, variasSedes }: { filas: NonNullable<PanelControl["sobrecupos"]>; variasSedes: boolean }) {
  if (!filas.length) return null;
  return (
    <Tarjeta id="t-sobrecupos" titulo="Grupos con sobrecupo" contador={filas.length} sinRelleno>
      <ul className={LISTA.lista}>
        {filas.map((g) => (
          <li
            key={g.grupoId}
            className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] ${LISTA.itemHover}`}
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-texto">{g.nombre}</span>
              <span className="block truncate text-[12px] text-texto-3">
                {[g.carrera ? nombreDe(g.carrera) : null, variasSedes && g.sede ? nombreDe(g.sede) : null].filter(Boolean).join(" · ")}
              </span>
            </span>
            <Chip tono="ambar" className="tabular-nums max-sm:col-start-1 max-sm:row-start-2 max-sm:justify-self-start">
              {g.inscritos}/{g.cupo} inscritos
            </Chip>
            <BotonFila variante="ghost" a={`/academia/grupos/${g.grupoId}`} aria-label={`Ver el grupo ${g.nombre}`} className="max-sm:row-span-2">
              Ver
              <Icon name="chevronRight" size={15} />
            </BotonFila>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}

/**
 * Grupos con módulos sin docente (D9, 26-oct): «Elegir después» al abrir un
 * grupo es válido, pero si nadie asigna al docente la planilla de ese módulo
 * queda sin dueño. El que empieza antes, primero; el botón abre el grupo, que
 * es donde se asigna. Sin ninguno, el bloque no se dibuja.
 */
function GruposSinDocente({ filas, total }: { filas: NonNullable<PanelControl["gruposSinDocente"]>; total?: number }) {
  const p = usePalabras();
  if (!filas.length) return null;
  return (
    <Tarjeta id="t-sin-docente" titulo="Grupos sin docente" contador={Math.max(total ?? 0, filas.length)} bajada={`Hay ${p.materias} que empiezan sin quién los dicte`} sinRelleno>
      <ul className={LISTA.lista}>
        {filas.map((g) => (
          <li
            key={g.grupoId}
            className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] ${LISTA.itemHover}`}
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-texto">{g.nombre}</span>
              <span className="block truncate text-[12px] text-texto-3">
                {[nombreDe(g.carrera), nombreDe(g.sede), horarioGrupo(g.horario)].filter(Boolean).join(" · ")}
              </span>
              <span className="block text-[13px] text-warning-text">
                Sin docente: {g.modulos.map((m) => `M${m.orden} ${m.nombre}`).join(", ")}
              </span>
            </span>
            {/* La fecha es la del primer módulo sin docente, no la del grupo: la lista
                habla de ese módulo (ronda 1, D11). Sin módulos, la del grupo. */}
            <Chip tono="ambar" className="max-sm:col-start-1 max-sm:row-start-2 max-sm:justify-self-start">
              {g.modulos.length ? `Empieza el M${g.modulos[0].orden} el ${fechaCorta(g.modulos[0].desde)}` : `Inicio ${fechaCorta(g.inicio)}`}
            </Chip>
            <BotonFila variante="ghost" a={`/academia/grupos/${g.grupoId}`} aria-label={`Abrir el grupo ${g.nombre} para asignar docente`} className="max-sm:row-span-2">
              Abrir grupo
              <Icon name="chevronRight" size={15} />
            </BotonFila>
          </li>
        ))}
      </ul>
      <YNMas mostradas={filas.length} total={total} />
    </Tarjeta>
  );
}

function ParaMirar({ d, mirar, onMirar }: { d: PanelControl; mirar: Mirar; onMirar: (m: Mirar) => void }) {
  const p = usePalabras();
  // Sin control de asistencia, las dos que salen de las listas no existen.
  const conAsistencia = useControlaAsistencia();
  const viendo: Mirar = !conAsistencia && (mirar === "asistenSinPagar" || mirar === "pagaronNoVienen") ? "descuentosConPin" : mirar;
  // El backend manda todas las becas y promociones del mes (cambio #28): acá,
  // las que autorizó otra persona con su PIN.
  const conPin = d.descuentosConPin.filter((x) => x.conPin !== false);
  const pestanas: { clave: Mirar; label: string; n: number; urgente?: boolean }[] = [
    ...(conAsistencia
      ? [
          { clave: "asistenSinPagar" as const, label: "Vienen a clase pero no pagaron", n: d.asistenSinPagar.length, urgente: true },
          { clave: "pagaronNoVienen" as const, label: "Pagaron pero nunca vinieron", n: d.pagaronNoVienen.length },
        ]
      : []),
    { clave: "descuentosConPin", label: "Descuentos con PIN", n: conPin.length },
    { clave: "ventasAnuladas", label: "Ventas anuladas", n: d.ventasAnuladas.length },
  ];
  type Fila = { clave: string; titulo: string; sub?: string; b: string; c: ReactNode; d: string; a?: string };
  const tablas: Record<Mirar, { cab: [string, string, string, string]; filas: Fila[] }> = {
    asistenSinPagar: {
      cab: [p.Alumno, "Asistencias del mes", "Estado de pago", "Lo inscribió"],
      filas: d.asistenSinPagar.map((x, i) => ({
        clave: `a${i}`,
        titulo: nombreDe(x.alumno),
        sub: nombreDe(x.grupo),
        b: String(x.asistencias),
        c: <EstadoPagoTexto estado={x.estadoPago} />,
        d: x.inscritoPor,
        a: typeof x.alumno === "string" ? undefined : `/academia/alumnos/${x.alumno.id}`,
      })),
    },
    pagaronNoVienen: {
      cab: [p.Alumno, "Asistencias del mes", "Clases del mes", "Lo inscribió"],
      filas: d.pagaronNoVienen.map((x, i) => ({
        clave: `p${i}`,
        titulo: nombreDe(x.alumno),
        sub: nombreDe(x.grupo),
        b: String(x.asistencias),
        c: String(x.clasesDelMes),
        d: x.inscritoPor,
        a: typeof x.alumno === "string" ? undefined : `/academia/alumnos/${x.alumno.id}`,
      })),
    },
    descuentosConPin: {
      cab: [p.Alumno, "Descuento", "Quién autorizó", "Lo pidió"],
      filas: conPin.map((x) => ({
        clave: `d${x.inscripcionId}`,
        titulo: nombreDe(x.alumno),
        sub: [x.grupo ? nombreDe(x.grupo) : null, fechaCorta(x.en), x.motivo].filter(Boolean).join(" · "),
        b: x.descuento,
        c: x.autorizadoPor ?? "—",
        d: x.pidio ?? "—",
        a: typeof x.alumno === "string" ? undefined : `/academia/alumnos/${x.alumno.id}`,
      })),
    },
    ventasAnuladas: {
      cab: ["Venta", "Monto", "Cuándo", "La anuló"],
      filas: d.ventasAnuladas.map((x) => ({
        clave: `v${x.ventaId}`,
        titulo: x.comprobante ? `Recibo ${x.comprobante}` : `Venta ${x.ventaId}`,
        sub: [x.sede ? nombreDe(x.sede) : null, x.vendio ? `vendió ${x.vendio}` : null, x.motivo].filter(Boolean).join(" · "),
        b: fmtMoney(x.total),
        c: fmtFecha(x.en),
        d: x.anuladaPor,
      })),
    },
  };
  const t = tablas[viendo];
  const elegida = pestanas.find((x) => x.clave === viendo);
  // Una sola estructura para escritorio y celular: en escritorio es una
  // grilla de columnas; en el celular los tres datos bajan a un renglón
  // (`md:contents` los devuelve a sus columnas desde md).
  const col = "md:grid-cols-[minmax(180px,2fr)_minmax(100px,1fr)_minmax(110px,1fr)_minmax(100px,1fr)_88px]";
  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Los indicadores SON las pestañas de "Para mirar": tocar uno cambia la tabla de abajo. */}
      <div role="group" aria-label="Qué mirar">
        <GrillaKpi>
          {pestanas.map((x) => (
            <KpiTarjeta
              key={x.clave}
              etiqueta={x.label}
              valor={x.n}
              tono={x.n > 0 ? (x.urgente ? "urgente" : "ambar") : "normal"}
              seleccionado={viendo === x.clave}
              onClick={() => onMirar(x.clave)}
            />
          ))}
        </GrillaKpi>
      </div>
      <Tarjeta id="t-mirar" titulo="Para mirar" contador={t.filas.length} bajada={elegida?.label} sinRelleno>
        {t.filas.length === 0 ? (
          <p className="p-4 text-sm text-texto-3 sm:p-5">Nada en esta {p.sede} este mes.</p>
        ) : (
          <>
            <div className={`hidden gap-3 px-4 py-2.5 sm:px-5 md:grid ${col} ${TABLA.encabezado}`}>
              {t.cab.map((c) => (
                <span key={c}>{c}</span>
              ))}
              <span />
            </div>
            <ul className={`${LISTA.lista} border-t border-borde-soft md:border-t-0`}>
              {t.filas.map((f) => (
                <li key={f.clave} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 ${col} ${LISTA.itemHover}`}>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-texto">{f.titulo}</span>
                    {f.sub && <span className="block truncate text-[12px] text-texto-3">{f.sub}</span>}
                  </span>
                  <span className="col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1 md:contents">
                    <span className="text-sm tabular-nums text-texto-2">
                      <span className="text-texto-4 md:hidden">{t.cab[1]}: </span>
                      {f.b}
                    </span>
                    <span className="text-sm text-texto-2">
                      <span className="text-texto-4 md:hidden">{t.cab[2]}: </span>
                      {f.c}
                    </span>
                    <span className="text-sm text-texto-3">
                      <span className="text-texto-4 md:hidden">{t.cab[3]}: </span>
                      {f.d}
                    </span>
                  </span>
                  <span className="max-md:col-start-2 max-md:row-start-1 md:text-right">
                    {f.a && (
                      <BotonFila variante="ghost" a={f.a}>
                        Ver
                      </BotonFila>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Tarjeta>
    </div>
  );
}

function PorPersona({ filas, variasSedes }: { filas: PanelControl["inscripcionesPorUsuario"]; variasSedes: boolean }) {
  const max = Math.max(1, ...filas.map((f) => f.cantidad));
  return (
    <>
      <ul className={LISTA.lista}>
        {filas.map((f) => (
          <li
            key={`${f.usuario}-${nombreDe(f.sede)}`}
            className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] ${LISTA.itemHover}`}
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-texto">{f.usuario}</span>
              {variasSedes && <span className="block truncate text-[12px] text-texto-3">{nombreDe(f.sede)}</span>}
            </span>
            <span className="flex items-center gap-2 max-sm:col-span-2 max-sm:row-start-2">
              <span aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-primary-100">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round((f.cantidad / max) * 100)}%` }} />
              </span>
              <span className="w-8 text-right text-sm font-semibold tabular-nums text-texto-2">{f.cantidad}</span>
            </span>
            <span className="w-28 text-right text-sm font-semibold tabular-nums text-texto max-sm:col-start-2 max-sm:row-start-1">
              {fmtMoney(f.cobrado)}
              {f.descuentos || f.anulaciones ? (
                <span className="block text-[12px] font-normal text-texto-3">
                  {[f.descuentos ? `${f.descuentos} desc.` : null, f.anulaciones ? `${f.anulaciones} anul.` : null].filter(Boolean).join(" · ")}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      <p className="flex justify-between border-t border-borde-soft bg-muted px-4 py-3 text-sm font-bold text-texto sm:px-5">
        <span>Total {filas.reduce((s, f) => s + f.cantidad, 0)} inscripciones</span>
        <span className="tabular-nums">{fmtMoney(filas.reduce((s, f) => s + f.cobrado, 0))}</span>
      </p>
    </>
  );
}
