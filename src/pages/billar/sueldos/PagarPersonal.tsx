import { useRef, useState } from "react";
import { Icon } from "../../../components/Icon";
import InputMonto from "../../../components/InputMonto";
import { CampoSucursalGasto } from "../../../components/SucursalGasto";
import { AvisoOk, Boton, Campo, Cargando, ErrorMsg, Input, Modal, useAviso } from "../../../components/ui";
import { cierreMesDe } from "../../../lib/cierreMes";
import { fmtFecha, fmtMoney } from "../../../lib/format";
import { leerMonto, montoParaEditar } from "../../../lib/montoTecleado";
import { useApi } from "../../../lib/useApi";
import { useSucursalDelGasto } from "../../../lib/useSucursalGasto";
import { useAuth } from "../../../store/AuthContext";
import { Chip } from "../../finanzas/plata/Chip";
import { Casilla } from "../admin/piezas";
import { apiSueldos, type PagosDePersona, type PersonaSueldo } from "./apiSueldos";
import {
  avisoDeMes,
  baseDe,
  diaDeSemana,
  faltaEnDias,
  filaDeDia,
  horasExtraBien,
  leerHoras,
  montoDeDia,
  renglonesDe,
  rotuloDeDia,
  textoComoGana,
  textoPagoHecho,
  TIPOS_DE_DIA,
  totalDe,
  unidadDe,
  type AjusteDeDia,
  type CuentaPago,
  type FilaDeDia,
} from "./pagoPersonal.datos";

/**
 * «Pagar al personal» del billar (Kevin, 27-dic): quién, qué período, lo que
 * trabajó según cómo gana (horas, días, o nada si es un monto fijo), las horas
 * extra a su precio y con qué se le pagó. Queda como UN gasto operativo de
 * Sueldos, así que baja de Mi plata y de la ganancia sin cargar nada más.
 *
 * Cómo gana y cada cuánto cobra se configura en Mesas de billar → Personal. Los
 * precios vienen de ahí y se pueden cambiar sólo para este pago.
 *
 * No todos los días valen lo mismo (Kevin, 28-dic): a quien gana según el día
 * cada uno le sale con lo suyo, y a quien gana por día se le puede cambiar uno
 * suelto (medio día, por horas, otro monto).
 *
 * El pago en el día con la plata de la caja sigue en Supervisión › Sueldo: lo
 * que ya se pagó ahí se avisa, para no pagarlo dos veces.
 *
 * Al guardar no se cierra: se elige a la otra persona y se sigue.
 */
export default function PagarPersonal({
  onClose,
  onPagado,
}: {
  onClose: () => void;
  /** Se guardó un pago: la pantalla de atrás vuelve a pedir lo suyo. */
  onPagado: () => void;
}) {
  const lista = useApi(() => apiSueldos.personal(), []);
  const [personaId, setPersonaId] = useState<number | null>(null);
  const [aviso, setAviso] = useAviso();
  const personas = lista.datos;
  const persona = personas?.find((p) => p.id === personaId) ?? null;

  return (
    <Modal
      abierto
      titulo="Pagar al personal"
      subtitulo="Con la plata guardada. Queda en Gastos operativos, en Sueldos."
      ancho="max-w-lg"
      cerrarAlClicAfuera={false}
      onClose={onClose}
      acciones={
        <Boton variante="ghost" className="min-h-11" onClick={onClose}>
          Cerrar
        </Boton>
      }
    >
      <div className="space-y-4">
        <AvisoOk>{aviso}</AvisoOk>
        {lista.error && !personas ? (
          <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>
        ) : !personas ? (
          <Cargando />
        ) : personas.length === 0 ? (
          <p className="rounded-xl border border-dashed border-borde px-3.5 py-3 text-[13px] text-texto-3">
            No hay nadie en el personal. Cargá a la gente en Mesas de billar → Personal.
          </p>
        ) : (
          <div>
            <p id="pago-quien" className="mb-1.5 text-[13px] font-semibold text-texto-2">
              ¿A quién?
            </p>
            <div role="group" aria-labelledby="pago-quien" className="flex flex-wrap gap-2">
              {personas.map((p) => (
                <Chip key={p.id} activo={p.id === personaId} onClick={() => setPersonaId(p.id)}>
                  {p.nombre}
                </Chip>
              ))}
            </div>
          </div>
        )}
        {persona && (
          <DePersona
            key={persona.id}
            persona={persona}
            onPagado={(texto) => {
              setPersonaId(null);
              setAviso(texto);
              onPagado();
            }}
          />
        )}
      </div>
    </Modal>
  );
}

/** El período de esa persona (con el anterior y el que sigue) y su pago. */
function DePersona({ persona, onPagado }: { persona: PersonaSueldo; onPagado: (texto: string) => void }) {
  const { negocio } = useAuth();
  const [dia, setDia] = useState<string | undefined>(undefined);
  const datos = useApi(() => apiSueldos.pagos(persona.id, dia), [persona.id, dia]);
  const d = datos.datos;
  if (datos.error && !d) return <ErrorMsg onReintentar={datos.recargar}>{datos.error}</ErrorMsg>;
  if (!d) return <Cargando />;
  const { periodo } = d;
  const mes = avisoDeMes(periodo, cierreMesDe(negocio));
  const boton =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-borde bg-white text-texto-2 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="space-y-4 border-t border-borde pt-4">
      <p className="text-[13px] text-texto-3">{textoComoGana(persona)} Se cambia en Mesas de billar → Personal.</p>
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Anterior" className={boton} onClick={() => setDia(periodo.anterior)}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <p className="min-w-0 flex-1 text-center text-base font-bold text-texto" aria-live="polite">
            {periodo.titulo}
          </p>
          <button
            type="button"
            aria-label="Siguiente"
            className={boton}
            disabled={periodo.siguiente == null}
            onClick={() => periodo.siguiente && setDia(periodo.siguiente)}
          >
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
        {mes && <p className="text-center text-xs text-texto-3">{mes}</p>}
      </div>
      <Pago key={periodo.desde} persona={persona} datos={d} onPagado={onPagado} />
    </div>
  );
}

type Como = "EFECTIVO" | "QR" | "PENDIENTE";
const COMO: [Como, string][] = [
  ["EFECTIVO", "Efectivo"],
  ["QR", "QR"],
  ["PENDIENTE", "Todavía no le pagué"],
];

function Pago({ persona: p, datos, onPagado }: { persona: PersonaSueldo; datos: PagosDePersona; onPagado: (texto: string) => void }) {
  const { periodo } = datos;
  const { forma } = p;
  const segunDia = forma === "SEGUN_DIA";
  // El día suelto ya dice qué día es: no hay nada que elegir.
  const eligeDias = (forma === "DIA" || segunDia) && periodo.cada !== "DIA";
  const [dias, setDias] = useState<string[]>([]);
  /** Lo que se cambió de algún día, sólo para este pago. */
  const [ajustes, setAjustes] = useState<Record<string, AjusteDeDia>>({});
  const [detallando, setDetallando] = useState(false);
  const [horas, setHoras] = useState("");
  const [tarifa, setTarifa] = useState(p.montoBs != null ? montoParaEditar(p.montoBs) : "");
  const [horasExtra, setHorasExtra] = useState("");
  const [valorExtra, setValorExtra] = useState(p.horaExtraBs != null ? montoParaEditar(p.horaExtraBs) : "");
  /** El total escrito a mano; null = el de la cuenta. */
  const [corregido, setCorregido] = useState<string | null>(null);
  const [como, setComo] = useState<Como | null>(null);
  const [aparte, setAparte] = useState(false);
  const sucursal = useSucursalDelGasto({ actual: null, sugerida: null });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const enVuelo = useRef(false);

  const horasNum = leerHoras(horas);
  const extraNum = leerHoras(horasExtra);
  const diasDelPago = eligeDias ? [...dias].sort() : segunDia ? [periodo.desde] : [];
  const precios = { tarifa: segunDia ? null : leerMonto(tarifa), patron: p.porDia, horaExtraBs: p.horaExtraBs };
  const filas = diasDelPago.map((d) => filaDeDia(d, ajustes[d], precios));
  const porDia = segunDia || (detallando && diasDelPago.some((d) => ajustes[d]));
  // Cobra cada día y hoy sólo hizo horas extra: ese día no se paga.
  const soloExtra = segunDia && !eligeDias && (extraNum ?? 0) > 0 && filas.every((f) => montoDeDia(f.pago) === 0 && f.horas.trim() === "");
  const cuenta: CuentaPago = {
    forma,
    tarifa: leerMonto(tarifa) ?? 0,
    cantidad: forma === "HORA" ? (horasNum ?? 0) : eligeDias ? dias.length : 1,
    porDia: porDia ? (soloExtra ? [] : filas.map((f) => f.pago)) : null,
    horasExtra: extraNum ?? 0,
    valorExtra: leerMonto(valorExtra) ?? 0,
  };
  const deLaCuenta = totalDe(cuenta);
  const total = corregido == null ? deLaCuenta : (leerMonto(corregido) ?? 0);
  const renglones = renglonesDe(cuenta);

  const pagados = new Set(datos.pagos.flatMap((x) => x.dias));
  // Quien gana por día elige los días: tocar uno ya pagado es a propósito. En
  // los demás el pago cubre el período entero, y se confirma aparte.
  const repetidos = dias.some((d) => pagados.has(d));
  const pisa = !eligeDias && pagados.size > 0 && baseDe(cuenta) > 0;

  function falta(): string | null {
    if (horasNum == null) return "Las horas trabajadas no se entienden.";
    if (extraNum == null || !horasExtraBien(extraNum)) return "Las horas extra van de media en media: 2 o 2,5.";
    if (extraNum > 0 && cuenta.valorExtra <= 0) return "Poné a cuánto es cada hora extra.";
    if (eligeDias && dias.length === 0 && extraNum === 0) return "Elegí los días que trabajó.";
    if (forma === "HORA" && horasNum === 0 && extraNum === 0) return "Poné cuántas horas trabajó.";
    const enDias = porDia && !soloExtra ? faltaEnDias(filas) : null;
    if (enDias) return enDias;
    if (!porDia && cuenta.cantidad > 0 && cuenta.tarifa <= 0 && (eligeDias || forma === "HORA" || extraNum === 0)) {
      return `Poné cuánto se le paga por ${unidadDe(forma)}.`;
    }
    if (total <= 0) return "El total tiene que ser mayor a cero.";
    if (pisa && !aparte) return "En esas fechas ya hay un pago anotado. Si éste es aparte, marcalo.";
    if (!como) return "Elegí cómo le pagaste.";
    return sucursal.validar();
  }

  async function guardar() {
    if (enVuelo.current) return;
    const f = falta();
    if (f) return setError(f);
    enVuelo.current = true;
    setEnviando(true);
    setError("");
    try {
      await apiSueldos.pagar({
        personalId: p.id,
        cada: periodo.cada,
        desde: periodo.desde,
        forma,
        tarifaBs: segunDia ? 0 : cuenta.tarifa,
        ...(cuenta.porDia ? { porDia: cuenta.porDia } : eligeDias ? { dias: diasDelPago } : {}),
        ...(forma === "HORA" ? { horas: cuenta.cantidad } : {}),
        horasExtra: cuenta.horasExtra,
        valorHoraExtraBs: cuenta.horasExtra > 0 ? cuenta.valorExtra : null,
        monto: total,
        ...(total !== deLaCuenta ? { corregido: true } : {}),
        metodoPago: como === "PENDIENTE" ? null : como,
        sucursalId: sucursal.paraEnviar(),
        ...(repetidos || pisa ? { confirmarRepetido: true } : {}),
      });
      onPagado(
        como === "PENDIENTE"
          ? `Anotado: a ${p.nombre} le debés ${fmtMoney(total)}. Cuando le pagues, tocá «Registrar pago» en Gastos operativos.`
          : `Listo: ${p.nombre}, ${fmtMoney(total)} ${como === "QR" ? "por QR" : "en efectivo"}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      enVuelo.current = false;
      setEnviando(false);
    }
  }

  const rotuloTarifa =
    forma === "HORA" ? "Bs por hora" : forma === "DIA" ? "Sueldo por día" : forma === "SEMANA" ? "Sueldo de la semana" : "Sueldo del mes";

  return (
    <div className="space-y-4">
      {datos.pagos.length > 0 && (
        <Ojo>
          En estas fechas ya hay anotado:
          {datos.pagos.map((x, i) => (
            <span key={i} className="block font-semibold">
              {textoPagoHecho(x)}
            </span>
          ))}
        </Ojo>
      )}
      {datos.sueltos.map((g) => (
        <Ojo key={g.id}>
          En Gastos operativos ya hay «{g.concepto}» de {fmtMoney(g.monto)} ({fmtFecha(`${g.dia}T12:00:00`)}). Fijate que no sea
          este mismo pago.
        </Ojo>
      ))}

      {eligeDias && (
        <Dias
          dias={periodo.dias}
          hoy={periodo.hoy}
          // Quien gana según el día: de un toque, sólo los que trabaja.
          suyos={p.porDia.map((d) => d.dia)}
          elegidos={dias}
          pagados={pagados}
          porMes={periodo.cada === "MES"}
          onCambiar={setDias}
        />
      )}
      {repetidos && (
        <p className="text-xs font-semibold text-danger-text">Elegiste un día que ya está anotado: se le va a pagar otra vez.</p>
      )}

      <div className="grid grid-cols-2 gap-3">
        {forma === "HORA" && (
          <Campo label="Horas trabajadas">
            <Input inputMode="decimal" autoComplete="off" placeholder="0" className="font-bold" value={horas} onChange={(e) => setHoras(e.target.value)} />
          </Campo>
        )}
        {!segunDia && (
          <div className={forma === "HORA" ? "min-w-0" : "col-span-2"}>
            <Campo label={rotuloTarifa} hint={p.montoBs == null ? "Cargalo en Personal y la próxima viene puesto" : undefined}>
              <InputMonto value={tarifa} onChange={setTarifa} placeholder="0,00" className="font-bold" />
            </Campo>
          </div>
        )}
        {forma === "DIA" && dias.length > 0 && !detallando && (
          <button
            type="button"
            className="col-span-2 min-h-8 justify-self-start text-left text-[13px] font-semibold text-primary-700 underline underline-offset-2"
            onClick={() => setDetallando(true)}
          >
            ¿Algún día fue distinto? Medio día, por horas u otro monto
          </button>
        )}
        {filas.length > 0 && (segunDia || detallando) && (
          <div className="col-span-2">
            <LoDeCadaDia
              filas={filas}
              onAjustar={(dia, a) => setAjustes((antes) => ({ ...antes, [dia]: a }))}
              ajustes={ajustes}
              onTodosIguales={
                segunDia
                  ? undefined
                  : () => {
                      setAjustes({});
                      setDetallando(false);
                    }
              }
            />
          </div>
        )}
        <Campo label="Horas extra">
          <Input
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            className="font-bold"
            value={horasExtra}
            onChange={(e) => setHorasExtra(e.target.value)}
          />
        </Campo>
        <Campo label="Bs por hora extra">
          <InputMonto value={valorExtra} onChange={setValorExtra} placeholder="0,00" className="font-bold" />
        </Campo>
      </div>

      <CampoSucursalGasto control={sucursal} />

      <div>
        <p id="pago-como" className="mb-1.5 text-[13px] font-semibold text-texto-2">
          ¿Cómo le pagaste?
        </p>
        <div role="group" aria-labelledby="pago-como" className="flex flex-wrap gap-2">
          {COMO.map(([c, etiqueta]) => (
            <Chip key={c} activo={como === c} onClick={() => setComo(c)}>
              {etiqueta}
            </Chip>
          ))}
        </div>
      </div>

      <div className="space-y-2 rounded-xl bg-slate-100 px-3.5 py-3">
        {renglones.map((r) => (
          <p key={r} className="text-[13px] tabular-nums text-texto-2">
            {r}
          </p>
        ))}
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-semibold text-texto-2">Total</span>
          {corregido == null ? (
            <span className="text-xl font-extrabold tabular-nums text-texto" data-testid="total-pago">
              {fmtMoney(total)}
            </span>
          ) : (
            <div className="w-36">
              <InputMonto aria-label="Total a mano" value={corregido} onChange={setCorregido} className="text-right font-bold" />
            </div>
          )}
        </div>
        {deLaCuenta > 0 && (
          <button
            type="button"
            className="min-h-8 text-[13px] font-semibold text-primary-700 underline underline-offset-2"
            onClick={() => setCorregido(corregido == null ? montoParaEditar(deLaCuenta) : null)}
          >
            {corregido == null ? "Corregir el total a mano" : `Volver a la cuenta (${fmtMoney(deLaCuenta)})`}
          </button>
        )}
      </div>
      {pisa && (
        <Casilla marcada={aparte} onCambiar={setAparte}>
          Es un pago aparte del que ya está anotado
        </Casilla>
      )}
      <ErrorMsg>{error}</ErrorMsg>
      <Boton icono="check" className="min-h-11 w-full" onClick={() => void guardar()} disabled={enviando}>
        {enviando ? "Guardando…" : como === "PENDIENTE" ? "Anotar lo que le debo" : `Pagar a ${p.nombre}`}
      </Boton>
    </div>
  );
}

/**
 * Lo de cada día elegido, en un renglón: a quien gana por hora ese día se le
 * escriben las horas ahí mismo. El lápiz cambia ese día sólo en este pago.
 */
function LoDeCadaDia({
  filas,
  ajustes,
  onAjustar,
  onTodosIguales,
}: {
  filas: FilaDeDia[];
  ajustes: Record<string, AjusteDeDia>;
  onAjustar: (dia: string, a: AjusteDeDia) => void;
  /** Volver a pagar todos los días igual; sin esto no se ofrece. */
  onTodosIguales?: () => void;
}) {
  const [abierto, setAbierto] = useState<string | null>(null);
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-semibold text-texto-2">Lo de cada día</p>
        {onTodosIguales && (
          <button
            type="button"
            className="min-h-8 text-[13px] font-semibold text-primary-700 underline underline-offset-2"
            onClick={onTodosIguales}
          >
            Todos iguales
          </button>
        )}
      </div>
      <p className="mb-1.5 text-xs text-texto-4">Con el lápiz cambiás un día: medio día, por hora u otro monto.</p>
      <ul className="divide-y divide-borde rounded-xl border border-borde px-3">
        {filas.map((f) => {
          const { nombre, numero } = rotuloDeDia(f.dia);
          const cual = `${nombre} ${numero}`;
          const ajustar = (a: Partial<AjusteDeDia>) =>
            onAjustar(f.dia, { tipo: f.tipo, horas: f.horas, monto: ajustes[f.dia]?.monto ?? null, ...a });
          const abre = abierto === f.dia;
          return (
            <li key={f.dia} className="py-1">
              <div className="flex min-h-11 items-center gap-1.5 text-[13px] tabular-nums text-texto-2">
                <span className="w-14 shrink-0 font-bold text-texto">{cual}</span>
                {f.tipo === "HORA" ? (
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className="w-14 shrink-0">
                      <Input
                        aria-label={`Horas del ${cual}`}
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="0"
                        className="px-2 text-center font-bold"
                        value={f.horas}
                        onChange={(e) => ajustar({ horas: e.target.value })}
                      />
                    </span>
                    <span className="min-w-0 truncate">h × {fmtMoney(f.pago.tarifaBs)}</span>
                  </span>
                ) : (
                  <span className="min-w-0 flex-1 truncate">{f.tipo === "MEDIO" ? "Medio día" : "Día entero"}</span>
                )}
                <span className="shrink-0 font-bold text-texto" data-testid={`monto-${f.dia}`}>
                  {fmtMoney(montoDeDia(f.pago))}
                </span>
                <button
                  type="button"
                  aria-label={`Cambiar el ${cual}`}
                  aria-expanded={abre}
                  className="-mr-2 flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-texto-3 hover:bg-muted"
                  onClick={() => setAbierto(abre ? null : f.dia)}
                >
                  <Icon name={abre ? "check" : "edit"} size={16} />
                </button>
              </div>
              {abre && (
                <div className="space-y-2 pb-2">
                  <div role="group" aria-label={`Cómo se paga el ${cual}`} className="flex flex-wrap gap-2">
                    {TIPOS_DE_DIA.map(([tipo, texto]) => (
                      <Chip key={tipo} activo={f.tipo === tipo} onClick={() => ajustar({ tipo, monto: null })}>
                        {texto}
                      </Chip>
                    ))}
                  </div>
                  <Campo label={f.tipo === "HORA" ? "Bs por hora ese día" : "Bs por ese día"}>
                    <InputMonto value={f.monto} onChange={(monto) => ajustar({ monto })} placeholder="0,00" className="font-bold" />
                  </Campo>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Los días que trabajó: los siete de la semana, o el mes como en el almanaque. */
function Dias({
  dias,
  hoy,
  suyos,
  elegidos,
  pagados,
  porMes,
  onCambiar,
}: {
  dias: string[];
  hoy: string;
  /** Los días de la semana que trabaja (lunes = 0); vacío = cualquiera. */
  suyos: number[];
  elegidos: string[];
  pagados: Set<string>;
  porMes: boolean;
  onCambiar: (dias: string[]) => void;
}) {
  // De un toque, sólo los que ya pasaron: el que viene se marca a propósito.
  const deTrabajo = suyos.length ? dias.filter((d) => suyos.includes(diaDeSemana(d))) : dias;
  const pasados = deTrabajo.filter((d) => d <= hoy);
  const libres = pasados.filter((d) => !pagados.has(d));
  const todos = libres.length > 0 && libres.every((d) => elegidos.includes(d));
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <p id="pago-dias" className="text-[13px] font-semibold text-texto-2">
          ¿Qué días trabajó?
        </p>
        {libres.length > 1 && (
          <button
            type="button"
            className="min-h-8 text-[13px] font-semibold text-primary-700 underline underline-offset-2"
            onClick={() => onCambiar(todos ? [] : libres)}
          >
            {todos ? "Ninguno" : libres.length < pasados.length ? "Los que faltan" : pasados.length < deTrabajo.length ? "Hasta hoy" : "Todos"}
          </button>
        )}
      </div>
      <div role="group" aria-labelledby="pago-dias" className="grid grid-cols-7 gap-1.5">
        {dias.map((d, i) => {
          const { nombre, numero } = rotuloDeDia(d);
          const activo = elegidos.includes(d);
          const pagado = pagados.has(d);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={activo}
              aria-label={`${nombre} ${numero}${pagado ? ", ya pagado" : ""}`}
              onClick={() => onCambiar(activo ? elegidos.filter((x) => x !== d) : [...elegidos, d])}
              // En el mes, el 1 va en la columna de su día.
              style={porMes && i === 0 ? { gridColumnStart: diaDeSemana(d) + 1 } : undefined}
              className={`flex min-w-0 flex-col items-center justify-center rounded-xl border px-0.5 py-1 text-center transition-colors ${
                porMes ? "min-h-11" : "min-h-14"
              } ${
                activo
                  ? "border-primary bg-primary-boton text-white"
                  : pagado
                    ? "border-dashed border-borde bg-slate-100 text-texto-4"
                    : "border-borde bg-white text-texto-2 hover:border-primary hover:bg-primary-50"
              }`}
            >
              <span className={porMes ? "text-[10px] font-semibold leading-tight" : "text-xs font-semibold"}>{nombre}</span>
              <span className={`font-bold leading-tight ${porMes ? "text-sm" : "text-base"}`}>{numero}</span>
              {pagado && !porMes && <span className="text-[10px] font-semibold leading-tight">Pagado</span>}
            </button>
          );
        })}
      </div>
      {porMes && pagados.size > 0 && <p className="mt-1.5 text-xs text-texto-4">Los días en gris ya están anotados.</p>}
    </div>
  );
}

function Ojo({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] leading-snug text-warning-text">
      <Icon name="info" size={15} className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
