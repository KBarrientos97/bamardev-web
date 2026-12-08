import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import PanelLateral from "../../../components/PanelLateral";
import { Chips } from "../../../components/filtros";
import { AvisoOk, Boton, Campo, Cargando, Confirmar, ErrorMsg, Input, Modal, Select, Vacio, useAviso } from "../../../components/ui";
import { apiAcademia, CODIGOS_ACADEMIA } from "../../../lib/academia/apiAcademia";
import { mesDe, sumarMeses, tituloMes } from "../../../lib/academia/calendario";
import { fechaCorta, nombreDe } from "../../../lib/academia/formato";
import {
  aPagarDe,
  avisoOtrasSedes,
  datosClases,
  puedeCerrarYPagar,
  textoAtrasos,
  textoPagado,
  textoRepartoPorSede,
} from "../../../lib/academia/pagosDocente";
import type { EstadoPlanilla, LineaPlanilla, MetodoPagoPlanilla, MotivoNoPago, MotivoNoPagoLinea } from "../../../lib/academia/tipos";
import { usePalabras } from "../../../lib/academia/usePalabras";
import {
  cursosDePlanilla,
  METODOS_PAGO_DOCENTE as METODOS,
  montoConSigno,
  MOTIVOS_NO_PAGO,
  pieBrutoPlanilla,
  textoCobroPlanilla,
  TEXTO_ESTADO_PLANILLA as TEXTO_ESTADO,
  textoFormaPago,
  textoMotivoAjuste,
  textoMotivoNoPago,
  textoPagoLinea,
  textoPagoLineaLargo,
} from "../../../lib/academia/vista";
import { ApiError } from "../../../lib/api";
import { fmtMoney } from "../../../lib/format";
import { tienePermiso } from "../../../lib/permisos";
import { useApi } from "../../../lib/useApi";
import { hayVariasEntre } from "../../../lib/useSucursales";
import { useAuth } from "../../../store/AuthContext";
import {
  BotonFila,
  Chip,
  EncabezadoPagina,
  FiltrosConteo,
  KpiTarjeta,
  LISTA,
  PaginaAcademia,
  ResumenPanel,
  SeccionPanel,
  TABLA,
  Tarjeta,
  type TonoChip,
} from "../piezas";
import ComprobantePago from "./ComprobantePago";
import InformeCierre from "./InformeCierre";
import QrDocente from "../QrDocente";

type Lista = "cuentan" | "postergados" | "atrasados" | "sinPagar" | "fueraDePlazo" | "ajustes";

/** En curso en gris, cerrada (falta pagarla) en ámbar, pagada en verde. */
const CHIP_ESTADO: Record<EstadoPlanilla, TonoChip> = {
  EN_CURSO: "gris",
  CERRADA: "ambar",
  PAGADA: "verde",
};

/** Cada grupo muestra hasta acá; más, con "Ver los N restantes" (PLAN-ACADEMIAS §5). */
const LIMITE = 20;

/**
 * Las columnas de la tabla de un grupo en escritorio. Caben con el panel
 * lateral abierto (la página se angosta 380 px).
 */
const COLUMNAS = "lg:grid-cols-[minmax(140px,2fr)_minmax(100px,1fr)_104px_140px_84px_104px]";

/**
 * N8 · Planilla de un docente (ronda 2, D2): el mes de un docente, con lo que
 * cuenta (estudiantes que pagaron el módulo completo: lo cobrado del módulo ×
 * su %), lo postergado (abonaron a medias: se paga el mes en que completen),
 * lo atrasado de meses anteriores y lo sin pagar. Cada línea dice de dónde
 * sale el monto ("Pagó Bs 1.350 · 1.350 ÷ 3 = 450 · 20 % = Bs 90").
 *
 * "Cerrar planilla" la deja inmutable (un mes en curso pide confirmar) y
 * "Registrar pago" la vuelve un gasto de sueldos. A los docentes no se les
 * retiene (dueño, 08-nov): sin retención el líquido es el bruto, así que va un
 * solo monto. Los atrasos siguen por confirmar (D9).
 *
 * A6 (reunión con Derick, 22-oct): es sólo del admin, abre en "Cuentan", y en
 * las líneas que no le suman al docente (postergados y sin pagar) quien
 * liquida anota por qué: no pagó, se retiró, beca, un acuerdo u otro motivo.
 *
 * Tanda 2 de la revisión del 08-nov: la tarjeta de los atrasos dice cuántos
 * hubo en el mes (D2: no descuentan solos, decide el admin) y, pagada, la
 * planilla dice con qué y quién pagó (ítem 3) y ofrece «Mandar el
 * comprobante» (ítem 17).
 *
 * Con 2+ sedes (PLAN-SUCURSAL-TOTAL §8.6): cerrar y pagar son del MES ENTERO
 * del docente (todas sus sedes), así que el botón y la confirmación dicen
 * `aPagar`; si quien mira ve una sola sede (un usuario atado) se avisa «además
 * dicta en otra sede» y se le quita cerrar y pagar (403 `OTRA_SEDE`), y una
 * tarjeta dice cómo cae el pago en cada sede. Las líneas y los grupos llevan su
 * sede cuando hay de 2+.
 */
export default function PlanillaDocente() {
  const p = usePalabras();
  const { id } = useParams();
  const personalId = Number(id);
  const [params, setParams] = useSearchParams();
  const { usuario } = useAuth();
  const hoy = mesDe(new Date());
  const mes = params.get("mes") ?? hoy;
  const liquida = tienePermiso(usuario, "planilla.liquidar");
  const carga = useApi(() => apiAcademia.planillaDocente(personalId, mes), [personalId, mes]);
  // Un backend que no dice cómo se paga cada curso: se mira en las carreras
  // (para el monto fijo, A5). El de hoy lo manda y no se pide nada más.
  const sinModo = !!carga.datos && !carga.datos.carreras && !carga.datos.pct.porCurso.some((x) => x.modo);
  const carreras = useApi(async () => (sinModo ? apiAcademia.carreras().catch(() => null) : null), [sinModo]);
  const [lista, setLista] = useState<Lista>("cuentan");
  const [elegida, setElegida] = useState<LineaPlanilla | null>(null);
  const [verTodos, setVerTodos] = useState<Record<string, boolean>>({});
  const [ocupado, setOcupado] = useState(false);
  const [forzar, setForzar] = useState(false);
  /** El diálogo de "Registrar pago": el pago no se deshace, así que se confirma con el monto (QA ronda 2, B-12). */
  const [pagando, setPagando] = useState(false);
  const [metodo, setMetodo] = useState<MetodoPagoPlanilla>("EFECTIVO");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useAviso(6000);
  /**
   * Si en el panel de la línea se está anotando el motivo (A6). Va dentro del
   * mismo panel y no en un diálogo encima: en el celular el panel ya es una
   * hoja, y una hoja sobre otra tapaba de qué línea era el motivo.
   */
  const [editandoMotivo, setEditandoMotivo] = useState(false);
  const [comprobante, setComprobante] = useState(false);

  /** Abre el panel de una línea; con `motivo`, ya con el motivo para anotar. */
  function elegir(l: LineaPlanilla | null, motivo = false) {
    setElegida(l);
    setEditandoMotivo(motivo);
  }

  const volver = { a: "/academia/planilla", texto: `Pagos a ${p.docente}s` };
  const d = carga.datos;
  if (carga.error && !d) {
    return (
      <PaginaAcademia>
        <EncabezadoPagina titulo={`Pagos a ${p.docente}s`} volver={volver} />
        <ErrorMsg onReintentar={carga.recargar}>{carga.error}</ErrorMsg>
      </PaginaAcademia>
    );
  }
  if (!d) return <Cargando />;

  async function cerrar(conForzar = false) {
    setOcupado(true);
    setError("");
    try {
      await apiAcademia.cerrarPlanilla(personalId, mes, conForzar);
      setAviso("Planilla cerrada: ya no cambia.");
      carga.recargar();
    } catch (e) {
      if (e instanceof ApiError && e.codigo === CODIGOS_ACADEMIA.MES_EN_CURSO) setForzar(true);
      else if (e instanceof ApiError && e.codigo === CODIGOS_ACADEMIA.PLANILLA_CERRADA) {
        setAviso("La planilla ya estaba cerrada.");
        carga.recargar();
      } else setError(e instanceof Error ? e.message : "No se pudo cerrar la planilla");
    } finally {
      setOcupado(false);
    }
  }

  async function pagar() {
    setOcupado(true);
    setError("");
    try {
      await apiAcademia.pagarPlanilla(personalId, mes, metodo);
      setAviso(
        d && aPagarDe({ liquido: d.resumen.liquido, aPagar: d.aPagar }) <= 0
          ? "Planilla resuelta sin pago: no salió dinero ni se registró ningún gasto."
          : "Pago registrado como gasto de sueldos.",
      );
      setPagando(false);
      // Ítem 17: recién pagado, el comprobante para mandárselo.
      if (d && aPagarDe({ liquido: d.resumen.liquido, aPagar: d.aPagar }) > 0) setComprobante(true);
      carga.recargar();
    } catch (e) {
      setPagando(false);
      setError(e instanceof Error ? e.message : "No se pudo registrar el pago");
    } finally {
      setOcupado(false);
    }
  }

  const r = d.resumen;
  // Lo que sale de verdad: el mes de todas sus sedes (el `liquido` de la sede que se mira es sólo un subtotal).
  const monto = aPagarDe({ liquido: r.liquido, aPagar: d.aPagar });
  const otras = d.otrasSedes ?? [];
  const avisoSedes = avisoOtrasSedes(otras);
  const reparto = textoRepartoPorSede(d.porSede);
  const sePuedePagar = puedeCerrarYPagar(usuario?.sucursalId != null, otras);
  const clases = datosClases(d.clases);
  // Con líquido en 0 o negativo no sale dinero: no hay nada que pagar ni gasto de
  // sueldos que registrar. Lo que quedó en contra se resuelve en la planilla del
  // mes siguiente (ronda 1, D2). Se dice así sin importar cómo la cierre el backend.
  const sinPago = monto <= 0;
  // Bug 4: los ajustes (cobros anulados o repuestos de módulos ya liquidados) son una lista más, sólo si los hay.
  const ajustes = d.ajustes ?? [];
  // 23-nov (Derick): lo que no se le paga por la fecha tope, en su propia lista.
  const fuera = d.fueraDePlazo ?? [];
  const listas: Record<Lista, LineaPlanilla[]> = { cuentan: d.cuentan, postergados: d.postergados, atrasados: d.atrasados, sinPagar: d.sinPagar, fueraDePlazo: fuera, ajustes };
  const elegidas = listas[lista];
  const porGrupo = agrupar(elegidas);
  // También el mes que viene (QA 23-oct): sus líneas sólo se veían escribiendo `?mes=`.
  const meses = [
    ...new Set([sumarMeses(hoy, 1), hoy, mes, ...d.meses.map((x) => x.mes), ...Array.from({ length: 5 }, (_, i) => sumarMeses(hoy, -(i + 1)))]),
  ]
    .sort()
    .reverse();
  const cobro = textoCobroPlanilla(d.pct.defecto, cursosDePlanilla(d, carreras.datos ?? null));
  // La sede en cada grupo, sólo si las líneas del mes son de 2+ sedes.
  const variasSedes = hayVariasEntre([...d.cuentan, ...d.postergados, ...d.atrasados, ...d.sinPagar, ...fuera, ...ajustes], (l) => l.sede?.id);
  const sedeDeGrupo = (lineas: LineaPlanilla[]) => (variasSedes ? (lineas[0]?.sede?.nombre ?? "") : "");
  const columnaCobrado = lista === "postergados" ? "Abonó" : lista === "sinPagar" ? "Precio" : lista === "fueraDePlazo" ? "Pagó del módulo" : "Cobrado del módulo";
  const cuenta = lista === "cuentan" || lista === "atrasados" || lista === "ajustes";
  const esAjustes = lista === "ajustes";
  /** Las listas que no le suman al docente llevan el motivo (A6). */
  const conMotivo = lista === "postergados" || lista === "sinPagar";

  /** El motivo nuevo (o null) en la línea de la lista y en el panel, sin recargar todo. */
  function ponerMotivo(l: LineaPlanilla, motivo: MotivoNoPagoLinea | null) {
    const igual = (x: LineaPlanilla) => x.inscripcionId === l.inscripcionId && materiaDe(x) === materiaDe(l);
    const cambiar = (xs: LineaPlanilla[]) => xs.map((x) => (igual(x) ? { ...x, motivoNoPago: motivo } : x));
    if (d) carga.setDatos({ ...d, postergados: cambiar(d.postergados), sinPagar: cambiar(d.sinPagar) });
    if (elegida && igual(elegida)) setElegida({ ...elegida, motivoNoPago: motivo });
  }

  return (
    // Con el panel abierto la página se corre a la izquierda; `w-auto` porque
    // PaginaAcademia trae `w-full` y con el margen se saldría de la pantalla.
    <PaginaAcademia className={elegida ? "md:mr-[380px] md:w-auto" : ""}>
      <EncabezadoPagina
        volver={volver}
        titulo={`Prof. ${d.docente.nombre} · ${tituloMes(d.mes)}`}
        bajada={
          <>
            {d.grupos?.length
              ? `${[...new Set(d.grupos.map((g) => g.carrera.nombre))].join(", ")} · ${d.grupos.length} ${d.grupos.length === 1 ? "grupo" : "grupos"} · `
              : ""}
            {cobro}
          </>
        }
        acciones={
          <>
            <label className="flex items-center gap-2 text-[13px] text-texto-3">
              Mes
              <Select
                value={mes}
                onChange={(e) => {
                  // Otro mes es otra planilla: la lista y la línea abierta eran del anterior (ronda 1, D10).
                  setLista("cuentan");
                  elegir(null);
                  setParams({ mes: e.target.value });
                }}
              >
                {meses.map((m) => (
                  <option key={m} value={m}>
                    {tituloMes(m)}
                  </option>
                ))}
              </Select>
            </label>
            {/* Cerrar y pagar cierran el panel de la línea: en escritorio el
                panel no tiene velo y la confirmación quedaba encima de él. */}
            {liquida && d.estado === "EN_CURSO" && sePuedePagar && (
              <Boton
                icono="lock"
                disabled={ocupado}
                onClick={() => {
                  elegir(null);
                  void cerrar();
                }}
              >
                Cerrar planilla
              </Boton>
            )}
            {liquida && d.estado === "CERRADA" && sePuedePagar && (
              <Boton
                icono="billetera"
                disabled={ocupado}
                onClick={() => {
                  elegir(null);
                  setPagando(true);
                }}
              >
                {sinPago ? "Cerrar sin pago" : `Registrar pago ${fmtMoney(monto)}`}
              </Boton>
            )}
          </>
        }
      >
        <div className="pt-1">
          <Chip tono={CHIP_ESTADO[d.estado]}>{TEXTO_ESTADO[d.estado]}</Chip>
        </div>
      </EncabezadoPagina>

      <AvisoOk>{aviso}</AvisoOk>
      <ErrorMsg>{error}</ErrorMsg>
      {avisoSedes && d.estado !== "PAGADA" && (
        // Antes de cerrar o pagar: el pago es del mes entero, no de la sede que se mira.
        <p role="note" className="card bg-warning-bg px-4 py-3 text-sm font-semibold text-warning-text">
          {avisoSedes}
          {liquida && !sePuedePagar && " Lo cierra y lo paga la organización."}
        </p>
      )}
      {clases && (
        // Ítem 15: si dio sus clases del mes, arriba de la plata.
        <p role="status" aria-label="Clases del mes" className="card flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-3 text-[13px] text-texto-3">
          <b className="text-texto-2">{clases.titulo}</b>
          {clases.datos.map((x) =>
            x.tono === "aviso" ? (
              <Chip key={x.texto} tono="ambar">
                {x.texto}
              </Chip>
            ) : (
              <span key={x.texto}>· {x.texto}</span>
            ),
          )}
        </p>
      )}
      {d.estado !== "EN_CURSO" && (
        <p role="status" className="card flex flex-wrap items-center gap-2 px-4 py-3 text-sm text-texto-2">
          <Chip tono={CHIP_ESTADO[d.estado]}>Planilla {TEXTO_ESTADO[d.estado]}</Chip>
          <span>
            líquido <b className="tabular-nums text-texto">{fmtMoney(monto)}</b>
            {/* Ítem 3: con qué se pagó y quién lo registró. */}
            {d.estado === "PAGADA" && monto > 0 ? ` · ${[textoPagado(d.pago, d.pagadaEn), d.pago?.pagadoPor ? `pagó ${d.pago.pagadoPor}` : null].filter(Boolean).join(" · ")}` : ""}
          </span>
          {d.estado === "PAGADA" && monto > 0 && (
            <BotonFila icono="phone" className="min-h-11 sm:ml-auto sm:min-h-0" onClick={() => setComprobante(true)}>
              Mandar el comprobante
            </BotonFila>
          )}
        </p>
      )}
      {/* El informe de cómo cerró: para descargarlo o pasárselo (3-dic). */}
      <InformeCierre personalId={personalId} mes={d.mes} planilla={d} />
      {comprobante && <ComprobantePago personalId={personalId} mes={d.mes} porSede={d.porSede} onClose={() => setComprobante(false)} />}

      {/* Sin retención (dueño, 08-nov) el bruto y el líquido eran el mismo número: queda uno. */}
      <section aria-label="Resumen de la planilla" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <KpiTarjeta
          icono="users"
          etiqueta="Cuentan"
          valor={`${r.cuentan} ${r.cuentan === 1 ? p.alumno : p.alumnos}`}
          pie={r.atrasados ? `+ ${r.atrasados} de meses anteriores` : undefined}
        />
        {/* D2 (dueño, 08-nov): los atrasos no descuentan solos; se cuentan para que decida el admin. */}
        {/* Sin marcar la llegada del docente (Drick) no hay atrasos: la tarjeta no se muestra. */}
        {d.clases?.marcaLlegada !== false && (
          <KpiTarjeta
            icono="clock"
            etiqueta="Atrasos"
            valor={r.atrasos != null ? `− ${fmtMoney(r.atrasos)}` : d.clases ? String(d.clases.atrasos.cantidad) : "—"}
            pie={r.atrasos != null ? undefined : d.clases ? `${textoAtrasos(d.clases.atrasos)} · no se descuentan solos` : undefined}
          />
        )}
        <div className="col-span-2 grid lg:col-span-1">
          <KpiTarjeta
            icono="coins"
            tono={r.liquido < 0 ? "urgente" : "ok"}
            etiqueta={d.estado === "EN_CURSO" ? "Líquido provisorio" : "Líquido"}
            valor={fmtMoney(r.liquido)}
            // Sólo se dice el hecho: qué se hace con un líquido negativo lo decide el instituto.
            // Si no, de dónde sale (lo que era el pie del bruto).
            pie={
              r.liquido < 0
                ? "El líquido es negativo por ajustes de cobros anulados"
                : otras.length > 0
                  ? `Es lo de esta sede. El pago del mes completo es ${fmtMoney(monto)}`
                  : pieBrutoPlanilla(r)
            }
          />
        </div>
      </section>
      {fuera.length > 0 && (
        // 23-nov (Derick): queda escrito lo que no se le paga por la fecha tope.
        <p role="note" aria-label="Fuera de plazo" className="card flex flex-wrap items-center gap-x-2 gap-y-1 bg-warning-bg px-4 py-3 text-[13px] text-warning-text">
          <b>
            {fuera.length} {fuera.length === 1 ? p.alumno : p.alumnos} fuera de plazo · {fmtMoney(r.noSePaga ?? fuera.reduce((s, l) => s + (l.montoPotencial ?? 0), 0))} que no se le pagan
          </b>
          <span>
            Pagaron después de la fecha tope o no pagaron a tiempo.
            {d.estado === "EN_CURSO" ? " Al cerrar la planilla queda guardado." : " Quedó guardado al cerrar la planilla."}
          </span>
          {lista !== "fueraDePlazo" && (
            <BotonFila
              variante="ghost"
              onClick={() => {
                setLista("fueraDePlazo");
                elegir(null);
              }}
            >
              Ver la lista
            </BotonFila>
          )}
        </p>
      )}
      {reparto && (
        // Cómo cae el pago en cada sede: son los gastos de sueldos que se crean al pagar.
        <section aria-label="El pago por sede" className="card px-4 py-3 text-[13px] text-texto-2">
          <p className="font-semibold text-texto">Cómo cae el pago en cada sede</p>
          <ul className="mt-1.5 space-y-0.5">
            {(d.porSede ?? []).map((x) => (
              <li key={x.sede.id} className="flex items-baseline justify-between gap-3">
                <span>{x.sede.nombre}</span>
                <b className="tabular-nums text-texto">{fmtMoney(x.liquido)}</b>
              </li>
            ))}
            <li className="flex items-baseline justify-between gap-3 border-t border-borde-soft pt-1 font-semibold text-texto">
              <span>Total del mes</span>
              <b className="tabular-nums">{fmtMoney(monto)}</b>
            </li>
          </ul>
          <p className="mt-1.5 text-[12px] text-texto-3">Al pagar se registra un gasto de sueldos en cada sede, en esa proporción.</p>
        </section>
      )}

      <Tarjeta
        etiqueta={`${p.Alumnos} de la planilla`}
        sinRelleno
        barra={
          <FiltrosConteo<Lista>
            enTarjeta
            etiqueta="Secciones de la planilla"
            valor={lista}
            onChange={(k) => {
              setLista(k);
              elegir(null);
            }}
            opciones={[
              { clave: "cuentan", label: "Cuentan", n: r.cuentan },
              { clave: "postergados", label: "Postergados", n: r.postergados },
              { clave: "atrasados", label: "Atrasados", n: r.atrasados },
              { clave: "sinPagar", label: "Sin pagar", n: r.sinPagar },
              ...(fuera.length ? [{ clave: "fueraDePlazo" as const, label: "Fuera de plazo", n: fuera.length }] : []),
              ...(ajustes.length ? [{ clave: "ajustes" as const, label: "Ajustes", n: ajustes.length }] : []),
            ]}
          />
        }
      >
        {elegidas.length === 0 ? (
          <Vacio icono="fileText" titulo="Nada en esta lista" />
        ) : (
          porGrupo.map(([grupo, lineas]) => {
            const todos = verTodos[grupo] ?? false;
            const visibles = todos ? lineas : lineas.slice(0, LIMITE);
            // Lo que no cuenta suma 0, como dice su detalle; lo que sumaría va
            // aparte en gris (QA 23-oct: el subtotal decía Bs 180 en "Sin pagar").
            const total = cuenta ? lineas.reduce((s, l) => s + l.monto, 0) : 0;
            return (
              <section key={grupo} aria-label={grupo || "Sin grupo"} className="border-t border-borde-soft first:border-t-0">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3 sm:px-5">
                  <h2 className="text-sm font-bold text-texto">
                    {grupo || "Sin grupo"}
                    {sedeDeGrupo(lineas) && <span className="ml-2 text-[12px] font-semibold text-texto-3">{sedeDeGrupo(lineas)}</span>}
                  </h2>
                  <span className="text-[13px] font-semibold tabular-nums text-texto-2">
                    {lineas.length} {lineas.length === 1 ? p.alumno : p.alumnos} · {esAjustes ? montoConSigno(total) : fmtMoney(total)}
                  </span>
                </div>
                <div className={`hidden gap-3 px-4 py-2.5 sm:px-5 lg:grid ${TABLA.encabezado} ${COLUMNAS}`}>
                  <span>{p.Alumno}</span>
                  <span>{p.Materia}</span>
                  <span>Forma de pago</span>
                  <span className="text-right">{columnaCobrado}</span>
                  <span className="text-right">{esAjustes ? "Pago" : "% o fijo"}</span>
                  <span className="text-right">Para el {p.docente}</span>
                </div>
                <ul className={`${LISTA.lista} border-t border-borde-soft`}>
                  {visibles.map((l) => (
                    <li key={`${l.inscripcionId}-${l.materia.orden}`}>
                      <button
                        type="button"
                        onClick={() => elegir(l)}
                        aria-label={`Ver el detalle de ${l.alumno.nombre}`}
                        // UX 8: de dónde sale el monto, también al pasar el mouse.
                        title={l.explicacion}
                        className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-4 py-3 text-left transition-colors sm:px-5 ${COLUMNAS} ${
                          elegida === l ? "bg-primary-50" : "hover:bg-muted"
                        }`}
                      >
                        <span className="min-w-0 max-lg:order-1">
                          <span className="block truncate text-sm font-medium text-texto">{l.alumno.nombre}</span>
                          {esAjustes && <span className="block truncate text-[12px] text-texto-3">{textoMotivoAjuste(l)}</span>}
                          {/* 23-nov (Derick): pagó después de la fecha tope, o no pagó a tiempo: ya no se le paga al docente. */}
                          {l.fueraDePlazo && (
                            <span className="block truncate text-[12px] font-semibold text-warning-text">Fuera de plazo · tope {fechaCorta(l.fueraDePlazo)}</span>
                          )}
                        </span>
                        <span className="hidden truncate text-sm text-texto-2 lg:block">
                          M{l.materia.orden} {l.materia.nombre}
                        </span>
                        <span className="truncate text-sm text-texto-2 max-lg:order-3 max-lg:text-[12px] max-lg:text-texto-3">{textoFormaPago(l.formaPago)}</span>
                        <span className="hidden text-right text-sm tabular-nums text-texto-2 lg:block">
                          {fmtMoney(lista === "postergados" ? l.abonado : lista === "sinPagar" ? l.montoModulo : l.cobradoModulo)}
                        </span>
                        <span className="hidden text-right text-sm tabular-nums text-texto-3 lg:block">{textoPagoLinea(l)}</span>
                        <span
                          className={`text-right text-sm font-semibold tabular-nums max-lg:order-2 ${
                            esAjustes && l.monto < 0 ? "text-danger-text" : cuenta ? "text-texto" : "text-texto-3"
                          }`}
                        >
                          {esAjustes ? montoConSigno(l.monto) : fmtMoney(cuenta ? l.monto : 0)}
                          {!cuenta && (l.montoPotencial ?? 0) > 0 && (
                            <span className="block text-[11px] font-normal text-texto-4">
                              {fmtMoney(l.montoPotencial ?? 0)} {lista === "postergados" ? "si completa" : lista === "fueraDePlazo" ? "no se le paga" : "si paga"}
                            </span>
                          )}
                        </span>
                      </button>
                      {conMotivo && (l.motivoNoPago || (liquida && materiaDe(l) != null)) && (
                        <div className="-mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-3 sm:px-5">
                          {l.motivoNoPago && (
                            <span className="min-w-0 text-[12px] text-texto-2">
                              <span className="font-semibold">Motivo:</span> {textoMotivoNoPago(l.motivoNoPago)}
                            </span>
                          )}
                          {liquida && materiaDe(l) != null && (
                            <BotonFila
                              variante="ghost"
                              icono="edit"
                              // Abre el panel de la línea con el motivo a la vista:
                              // un solo lugar para anotarlo, sin diálogo aparte.
                              onClick={() => elegir(l, true)}
                              aria-label={`${l.motivoNoPago ? "Cambiar el motivo" : "Agregar motivo"} de ${l.alumno.nombre}`}
                            >
                              {l.motivoNoPago ? "Cambiar motivo" : "Agregar motivo"}
                            </BotonFila>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {lineas.length > LIMITE && (
                  <div className="border-t border-borde-soft bg-muted px-4 py-2.5 sm:px-5">
                    <BotonFila variante="ghost" onClick={() => setVerTodos({ ...verTodos, [grupo]: !todos })}>
                      {todos ? "Ver menos" : `Ver los ${lineas.length - LIMITE} ${p.alumnos} restantes`}
                    </BotonFila>
                  </div>
                )}
              </section>
            );
          })
        )}
      </Tarjeta>

      {elegida && (
        <PanelLateral
          abierto
          titulo={elegida.alumno.nombre}
          subtitulo={`${elegida.grupo.nombre} · M${elegida.materia.orden} ${elegida.materia.nombre} · ${textoFormaPago(elegida.formaPago)}`}
          onClose={() => elegir(null)}
          acciones={
            <Link
              to={`/academia/alumnos/${elegida.alumno.id}`}
              className="inline-flex w-full items-center justify-center rounded-xl border border-borde bg-white px-4 py-2.5 text-sm font-semibold text-texto-2 hover:bg-muted"
            >
              Ficha del {p.alumno}
            </Link>
          }
        >
          <SeccionPanel titulo={`Para el ${p.docente} este mes`}>
            <ResumenPanel>
              <span
                className={`block text-2xl font-bold tabular-nums ${
                  esAjustes && elegida.monto < 0 ? "text-danger-text" : cuenta ? "text-primary-700" : "text-texto-3"
                }`}
              >
                {esAjustes ? montoConSigno(elegida.monto) : fmtMoney(cuenta ? elegida.monto : 0)}
              </span>
              <span className="mt-0.5 block text-[13px] text-texto-3">
                {lista === "ajustes"
                  ? textoMotivoAjuste(elegida)
                  : lista === "cuentan"
                  ? "Pagó el módulo completo"
                  : lista === "atrasados"
                    ? "Completó un módulo de un mes anterior"
                    : lista === "postergados"
                      ? `Abonó ${fmtMoney(elegida.abonado)} de ${fmtMoney(elegida.montoModulo)}: suma ${fmtMoney(elegida.montoPotencial ?? 0)} cuando complete`
                      : "No pagó el módulo: no suma"}
              </span>
            </ResumenPanel>
          </SeccionPanel>
          <SeccionPanel titulo="De dónde sale el monto">
            <p className="rounded-xl border border-borde-soft bg-white p-3 text-[13px] text-texto-2">{elegida.explicacion}</p>
            {/* Bug 17: con monto fijo no hay % que contar; se dice cómo se le paga. */}
            {!esAjustes && (
              <p className="mt-2 text-[12px] text-texto-3">
                {textoPagoLineaLargo(elegida, p.alumno)}
              </p>
            )}
          </SeccionPanel>
          {conMotivo && (elegida.motivoNoPago || (liquida && materiaDe(elegida) != null)) && (
            <SeccionPanel titulo={`Por qué no se le paga al ${p.docente}`}>
              {editandoMotivo && liquida && materiaDe(elegida) != null ? (
                <EditorMotivo
                  key={`${elegida.inscripcionId}-${materiaDe(elegida)}`}
                  linea={elegida}
                  onCerrar={() => setEditandoMotivo(false)}
                  onGuardado={(m) => {
                    ponerMotivo(elegida, m);
                    setEditandoMotivo(false);
                    setAviso(m ? "Motivo anotado." : "Motivo quitado.");
                  }}
                />
              ) : elegida.motivoNoPago ? (
                <p className="text-[13px] text-texto-2">
                  {textoMotivoNoPago(elegida.motivoNoPago)}
                  <span className="block text-[12px] text-texto-3">
                    {[nombreDe(elegida.motivoNoPago.usuario ?? ""), fechaCorta(elegida.motivoNoPago.fecha)].filter(Boolean).join(" · ")}
                  </span>
                </p>
              ) : (
                <p className="text-[13px] text-texto-3">Sin motivo anotado.</p>
              )}
              {!editandoMotivo && liquida && materiaDe(elegida) != null && (
                <BotonFila variante="ghost" icono="edit" className="mt-2" onClick={() => setEditandoMotivo(true)}>
                  {elegida.motivoNoPago ? "Cambiar motivo" : "Agregar motivo"}
                </BotonFila>
              )}
            </SeccionPanel>
          )}
        </PanelLateral>
      )}

      <Modal
        abierto={pagando}
        titulo={sinPago ? "Cerrar sin pago" : "Registrar el pago"}
        onClose={() => !ocupado && setPagando(false)}
        ancho="max-w-sm"
        acciones={
          <>
            <Boton variante="ghost" onClick={() => setPagando(false)} disabled={ocupado}>
              Cancelar
            </Boton>
            <Boton onClick={() => void pagar()} disabled={ocupado}>
              {ocupado ? "Un momento…" : sinPago ? "Cerrar sin pago" : `Pagar ${fmtMoney(monto)}`}
            </Boton>
          </>
        }
      >
        <div className="space-y-4">
          {sinPago ? (
            <p className="text-sm text-texto-2">
              El líquido de {d.docente.nombre} por {tituloMes(d.mes).toLowerCase()} es <b className="tabular-nums">{fmtMoney(monto)}</b>: este mes no sale dinero
              y no se registra ningún gasto de sueldos. Lo que quedó en contra se resuelve en la planilla del mes siguiente. Se da por resuelta esta planilla
              y no se deshace.
            </p>
          ) : (
            <>
              <p className="text-sm text-texto-2">
                ¿Pagar <b className="tabular-nums">{fmtMoney(monto)}</b> a {d.docente.nombre} por {tituloMes(d.mes).toLowerCase()}? Queda como gasto de
                sueldos y la planilla pasa a pagada: no se deshace.
              </p>
              {avisoSedes && <p className="text-[13px] font-semibold text-warning-text">{avisoSedes}</p>}
              {reparto && <p className="text-[13px] text-texto-2">Se reparte en Gastos por sede: {reparto}.</p>}
              <div className="space-y-2">
                <span className="block text-[13px] font-semibold text-texto-2">Cómo se le paga</span>
                <Chips titulo="Método" valor={metodo} opciones={METODOS} onChange={setMetodo} />
              </div>
              {metodo === "QR" && <QrDocente personalId={personalId} nombre={d.docente.nombre} soloVer />}
            </>
          )}
        </div>
      </Modal>

      <Confirmar
        abierto={forzar}
        titulo="El mes no terminó"
        texto="Si la cerrás ahora, lo que se pague después entra en la planilla del mes siguiente. ¿Cerrarla igual?"
        etiquetaOk="Cerrar igual"
        onCancel={() => setForzar(false)}
        onOk={() => {
          setForzar(false);
          void cerrar(true);
        }}
      />
    </PaginaAcademia>
  );
}

/** El módulo de la línea, como lo pide el endpoint del motivo; un backend anterior no lo manda. */
function materiaDe(l: LineaPlanilla): number | undefined {
  return l.materiaId ?? l.materia.id;
}

/**
 * A6: anotar por qué una línea no le suma al docente. Cinco opciones y, con
 * "Otro", el texto es obligatorio. Si ya tenía uno, se cambia o se quita.
 * Vive dentro del panel de la línea (como el motivo de Control): sin un
 * diálogo encima del panel.
 */
function EditorMotivo({
  linea,
  onCerrar,
  onGuardado,
}: {
  linea: LineaPlanilla;
  onCerrar: () => void;
  onGuardado: (m: MotivoNoPagoLinea | null) => void;
}) {
  const { usuario } = useAuth();
  const actual = linea.motivoNoPago ?? null;
  const [motivo, setMotivo] = useState<MotivoNoPago>(actual?.motivo ?? "NO_PAGO");
  const [detalle, setDetalle] = useState(actual?.detalle ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const materiaId = materiaDe(linea)!;
  const falta = motivo === "OTRO" && detalle.trim().length < 3;

  async function guardar() {
    if (falta) return setError("Contá cuál es el motivo.");
    setOcupado(true);
    setError("");
    try {
      const det = detalle.trim();
      await apiAcademia.guardarMotivoNoPago({ inscripcionId: linea.inscripcionId, materiaId, motivo, ...(det ? { detalle: det } : {}) });
      onGuardado({ motivo, detalle: det || null, usuario: usuario?.nombre ?? usuario?.username ?? null, fecha: new Date().toISOString() });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el motivo");
    } finally {
      setOcupado(false);
    }
  }

  async function quitar() {
    setOcupado(true);
    setError("");
    try {
      await apiAcademia.quitarMotivoNoPago(linea.inscripcionId, materiaId);
      onGuardado(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo quitar el motivo");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div role="group" aria-label="Motivo de no pago" className="space-y-3">
      <div role="radiogroup" aria-label="Motivo" className="space-y-1.5">
        {MOTIVOS_NO_PAGO.map(([k, label]) => (
          <label
            key={k}
            className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-sm transition-colors sm:min-h-10 ${
              motivo === k ? "border-primary bg-primary-50 font-semibold text-primary-700" : "border-borde bg-white text-texto-2 hover:bg-muted"
            }`}
          >
            <input
              type="radio"
              name="motivo-no-pago"
              checked={motivo === k}
              onChange={() => setMotivo(k)}
              className="h-4 w-4 accent-[var(--color-primary-boton)]"
            />
            {label}
          </label>
        ))}
      </div>
      <Campo label={motivo === "OTRO" ? "¿Cuál?" : "Detalle (opcional)"}>
        <Input value={detalle} onChange={(e) => setDetalle(e.target.value)} placeholder={motivo === "OTRO" ? "Contá el motivo" : ""} />
      </Campo>
      <ErrorMsg>{error}</ErrorMsg>
      <div className="flex flex-wrap gap-2">
        <Boton className="min-h-11 flex-1 sm:min-h-0" onClick={() => void guardar()} disabled={ocupado}>
          {ocupado ? "Guardando…" : "Guardar motivo"}
        </Boton>
        <Boton variante="ghost" className="min-h-11 sm:min-h-0" onClick={onCerrar} disabled={ocupado}>
          Cancelar
        </Boton>
        {actual && (
          <Boton variante="ghost" className="min-h-11 w-full sm:min-h-0" onClick={() => void quitar()} disabled={ocupado}>
            Quitar motivo
          </Boton>
        )}
      </div>
    </div>
  );
}

/** Las líneas por grupo, en el orden en que llegan. */
function agrupar(lineas: LineaPlanilla[]): [string, LineaPlanilla[]][] {
  const m = new Map<string, LineaPlanilla[]>();
  for (const l of lineas) m.set(l.grupo.nombre, [...(m.get(l.grupo.nombre) ?? []), l]);
  return [...m.entries()];
}
