import { useState, type KeyboardEvent } from "react";
import { Icon } from "../../../components/Icon";
import { Confirmar, Input } from "../../../components/ui";
import { fmtMoney } from "../../../lib/format";
import { iconoDeTipo } from "./tiposPredefinidos";
import { fmtCobrado, fmtTiempoFijo, parsearDuracion, simularLibre } from "../calculo";
import { CampoBs } from "../Cobro";
import type { TipoMesa } from "../tipos";
import { BotonB, Tarjeta } from "../ui";
import {
  FRACCIONES,
  decimal,
  ejemploPromo,
  cuandoValePromo,
  entero,
  errorPaquete,
  leerTiempoPaquete,
  nombrePromo,
  nuevaPromo,
  paquetesQueNoConvienen,
  tipoDeBorrador,
  type BorradorPromo,
  type BorradorTipo,
  type ErroresTipo,
} from "./borrador";
import {
  AyudaFraccion,
  AyudaMinimo,
  AyudaPaquetes,
  AyudaPrecio,
  AyudaPromos,
  AyudaSimulador,
  AyudaTolerancia,
} from "./ayudas";
import { minimoEfectivo } from "./ayudas.datos";
import { CampoSufijo, Casilla, ErrorCampo, Etiqueta } from "./piezas";

/**
 * Un tipo de mesa en Tarifas y paquetes (§7.14): precio por hora, fracción,
 * mínimo y tolerancia, paquetes de tiempo fijo, promociones por tiempo y el
 * simulador. Edita un borrador: nada se guarda hasta "Guardar cambios".
 */
export function TarjetaTipo({
  b,
  errores,
  mostrarErrores,
  onCambiar,
  nuevo = false,
  onQuitar,
}: {
  b: BorradorTipo;
  errores: ErroresTipo;
  /** Los errores se muestran después del primer intento de guardar. */
  mostrarErrores: boolean;
  onCambiar: (b: BorradorTipo) => void;
  /** Todavía no se guardó: quitarlo sólo lo saca del borrador, sin tocar el servidor. */
  nuevo?: boolean;
  /** Sin él no se ofrece quitar (es el único tipo: tiene que quedar uno). */
  onQuitar?: () => Promise<void> | void;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [quitando, setQuitando] = useState(false);
  const err = (clave: string) => (mostrarErrores ? errores[clave] : undefined);
  const poner = (cambio: Partial<BorradorTipo>) => onCambiar({ ...b, ...cambio });
  const tarifa = decimal(b.tarifa);
  const valida = tarifa !== null && tarifa > 0 ? tarifa : null;
  // null mientras el borrador tenga errores: las ayudas usan entonces una tarifa típica.
  const tipo = tipoDeBorrador(b);
  const minimo = entero(b.minimo);
  const minimoReal = minimo !== null ? minimoEfectivo({ minimo, fraccion: b.fraccion }) : null;

  return (
    <Tarjeta icono={iconoDeTipo(b.id)} titulo={b.nombre}>
      <div className="space-y-5">
        <div>
          <Etiqueta ayuda={<AyudaPrecio tipo={tipo} nombre={b.nombre} />}>Precio por hora</Etiqueta>
          <div className="max-w-[13rem]">
            <CampoBs etiqueta={`Precio por hora de ${b.nombre}`} valor={b.tarifa} onCambiar={(t) => poner({ tarifa: t })} />
          </div>
          <ErrorCampo>{err("tarifa")}</ErrorCampo>
        </div>

        <div>
          <Etiqueta ayuda={<AyudaFraccion tipo={tipo} />}>Cobro por fracción</Etiqueta>
          <Fracciones
            etiqueta={`Cobro por fracción de ${b.nombre}`}
            valor={b.fraccion}
            onCambiar={(v) => poner({ fraccion: v, tolerancia: v === 1 ? "0" : b.tolerancia })}
          />
          <p className="mt-1.5 text-xs text-texto-4">Se redondea hacia arriba pasada la tolerancia.</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Etiqueta ayuda={<AyudaMinimo tipo={tipo} />}>Mínimo</Etiqueta>
            <CampoSufijo
              etiqueta={`Mínimo de ${b.nombre}`}
              sufijo="min"
              valor={b.minimo}
              error={err("minimo")}
              onCambiar={(t) => poner({ minimo: t.replace(/\D/g, "") })}
            />
            <ErrorCampo>{err("minimo")}</ErrorCampo>
            {/* Un mínimo de 20 con fracción de 15 se cobra 30 (se completa el bloque): sin
                esto, el dueño ponía 20 y la mesa cobraba media hora sin explicación. */}
            {!err("minimo") && minimo !== null && minimoReal !== minimo && (
              <p className="mt-1 text-xs text-amber-700">
                De a {b.fraccion} min se cobra como {minimoReal} min.
              </p>
            )}
          </div>
          <div>
            <Etiqueta ayuda={<AyudaTolerancia tipo={tipo} />}>Tolerancia</Etiqueta>
            <CampoSufijo
              etiqueta={`Tolerancia de ${b.nombre}`}
              sufijo="min"
              valor={b.tolerancia}
              error={err("tolerancia")}
              disabled={b.fraccion === 1}
              onCambiar={(t) => poner({ tolerancia: t.replace(/\D/g, "") })}
            />
            <ErrorCampo>{err("tolerancia")}</ErrorCampo>
          </div>
        </div>

        <Paquetes b={b} tipo={tipo} tarifa={valida} onCambiar={(paquetes) => poner({ paquetes })} />

        <Promociones
          b={b}
          tipo={tipo}
          tarifa={valida}
          err={err}
          onCambiar={(promos) => poner({ promos })}
        />

        <Simulador tipo={tipo} />

        {onQuitar && (
          <div className="border-t border-borde-soft pt-3">
            <BotonB variante="rosa" icono="trash" onClick={() => setConfirmando(true)}>
              Quitar este tipo
            </BotonB>
          </div>
        )}
      </div>
      <Confirmar
        abierto={confirmando}
        titulo={`¿Quitar ${b.nombre}?`}
        texto={
          nuevo
            ? "Todavía no se guardó: se saca del borrador."
            : "Se borra el tipo y su tarifa. Si hay mesas de este tipo no se puede: cambiales el tipo o borralas antes. Las ventas hechas siguen en el historial."
        }
        etiquetaOk="Quitar"
        peligroso
        procesando={quitando}
        onCancel={() => setConfirmando(false)}
        onOk={async () => {
          if (quitando) return;
          setQuitando(true);
          try {
            await onQuitar?.();
          } finally {
            setQuitando(false);
            setConfirmando(false);
          }
        }}
      />
    </Tarjeta>
  );
}

/**
 * Por minuto, 5, 10, 15 o 30 min. Como el `Segmentado` pero cada opción del
 * ancho de su texto: "Por minuto" no se parte en dos renglones. Si no entran,
 * pasan a dos renglones en vez de correr de costado: con el scroll, "30 min"
 * quedaba cortado a 375 px y en el celular la barra no se ve (prueba
 * profunda, 18-oct).
 */
function Fracciones({
  etiqueta,
  valor,
  onCambiar,
}: {
  etiqueta: string;
  valor: number;
  onCambiar: (v: number) => void;
}) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className="flex flex-wrap rounded-3xl bg-slate-100 p-1">
      {FRACCIONES.map((f) => (
        <button
          key={f}
          type="button"
          role="radio"
          aria-checked={valor === f}
          onClick={() => onCambiar(f)}
          className={`min-h-9 flex-auto whitespace-nowrap rounded-full px-2 text-[13px] font-semibold transition-colors ${
            valor === f ? "bg-white text-texto shadow-sm" : "text-texto-3 hover:text-texto"
          }`}
        >
          {f === 1 ? "Por minuto" : `${f} min`}
        </button>
      ))}
    </div>
  );
}

function Paquetes({
  b,
  tipo,
  tarifa,
  onCambiar,
}: {
  b: BorradorTipo;
  tipo: TipoMesa | null;
  tarifa: number | null;
  onCambiar: (p: BorradorTipo["paquetes"]) => void;
}) {
  const [tiempo, setTiempo] = useState("");
  const [precio, setPrecio] = useState("");
  const [error, setError] = useState("");
  const noConvienen = tarifa ? paquetesQueNoConvienen(tarifa, b.paquetes) : [];
  // Cómo se entiende lo escrito, mientras se escribe: "30" son minutos y "2"
  // son horas, y el campo lo dice antes de agregar (27-oct).
  const leido = leerTiempoPaquete(tiempo);
  const entendido = leido && !("error" in leido) ? leido : null;

  const agregar = () => {
    const e = errorPaquete(tiempo, precio, b.paquetes);
    if (e || !entendido) return setError(e ?? "Poné cuánto tiempo es.");
    onCambiar([...b.paquetes, { min: entendido.min, precio: decimal(precio)! }].sort((x, y) => x.min - y.min));
    setTiempo("");
    setPrecio("");
    setError("");
  };
  const alEnter = (ev: KeyboardEvent) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      agregar();
    }
  };

  return (
    <div>
      <Etiqueta ayuda={<AyudaPaquetes tipo={tipo} />}>Paquetes de tiempo fijo</Etiqueta>
      {b.paquetes.length === 0 ? (
        <p className="text-[13px] text-texto-3">Sin paquetes: el tiempo fijo se cobra a la tarifa por hora.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {b.paquetes.map((p) => (
            <li
              key={p.min}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white pl-3.5 pr-1 text-[13px] font-semibold text-texto ring-1 ring-inset ring-borde"
            >
              <span className="tabular-nums">
                {fmtTiempoFijo(p.min)} · {fmtMoney(p.precio)}
              </span>
              <button
                type="button"
                onClick={() => onCambiar(b.paquetes.filter((x) => x !== p))}
                aria-label={`Quitar el paquete de ${fmtTiempoFijo(p.min)}`}
                className="flex h-8 w-8 items-center justify-center rounded-full text-texto-4 hover:bg-muted hover:text-texto"
              >
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {noConvienen.map((n) => (
        <p key={n.min} className="mt-1.5 text-xs text-amber-700">
          El de {fmtTiempoFijo(n.min)} nunca se usa: se cobra la combinación más barata, y{" "}
          {fmtTiempoFijo(n.min)} salen {fmtMoney(n.mejor)}.
        </p>
      ))}
      <div className="mt-3 flex flex-wrap items-start gap-2" onKeyDown={alEnter}>
        <div className="w-28">
          <CampoSufijo
            etiqueta={`Tiempo del paquete nuevo de ${b.nombre}`}
            // La unidad que se entendió: "30" → min, "2" → h.
            sufijo={entendido ? (entendido.unidad === "min" ? "min" : entendido.unidad === "h" ? "h" : "") : "h/min"}
            inputMode="decimal"
            valor={tiempo}
            onCambiar={(t) => {
              setError("");
              setTiempo(t.slice(0, 12));
            }}
          />
        </div>
        <div className="w-32">
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm font-semibold text-texto-4">
              Bs
            </span>
            <Input
              type="number"
              aria-label={`Precio del paquete nuevo de ${b.nombre}`}
              placeholder="Precio"
              value={precio}
              onChange={(ev) => {
                setError("");
                setPrecio(ev.target.value);
              }}
              className="pl-10 tabular-nums"
            />
          </div>
        </div>
        <BotonB icono="plus" onClick={agregar} disabled={!tiempo || !precio}>
          Agregar
        </BotonB>
      </div>
      {error ? (
        <ErrorCampo>{error}</ErrorCampo>
      ) : (
        <p className="mt-1.5 text-xs text-texto-3" aria-live="polite">
          {entendido
            ? `Paquete de ${fmtTiempoFijo(entendido.min)}.`
            : "Escribí 30 para media hora, 1 para una hora o 1,5 para una hora y media."}
        </p>
      )}
    </div>
  );
}

let secuenciaPromo = 0;

const DIAS = [
  { numero: 1, corto: "L", largo: "Lunes" },
  { numero: 2, corto: "M", largo: "Martes" },
  { numero: 3, corto: "M", largo: "Miércoles" },
  { numero: 4, corto: "J", largo: "Jueves" },
  { numero: 5, corto: "V", largo: "Viernes" },
  { numero: 6, corto: "S", largo: "Sábado" },
  { numero: 7, corto: "D", largo: "Domingo" },
];

/** La hora de una promo de horario (HH:MM). Arranca vacía: el dueño la elige. */
function CampoHora({
  etiqueta,
  aria,
  valor,
  onCambiar,
}: {
  etiqueta: string;
  aria: string;
  valor: string;
  onCambiar: (v: string) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[12px] font-semibold text-texto-2">{etiqueta}</span>
      <input
        type="time"
        aria-label={aria}
        value={valor}
        onChange={(ev) => onCambiar(ev.target.value)}
        className="h-11 w-full min-w-0 rounded-xl border border-borde bg-white px-3 text-sm font-semibold tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary-100"
      />
    </label>
  );
}

function Promociones({
  b,
  tipo,
  tarifa,
  err,
  onCambiar,
}: {
  b: BorradorTipo;
  tipo: TipoMesa | null;
  tarifa: number | null;
  err: (clave: string) => string | undefined;
  onCambiar: (p: BorradorPromo[]) => void;
}) {
  const cambiar = (id: string, cambio: Partial<BorradorPromo>) =>
    onCambiar(b.promos.map((p) => (p.id === id ? { ...p, ...cambio } : p)));

  return (
    <div>
      <Etiqueta ayuda={<AyudaPromos tipo={tipo} />}>Promociones por tiempo</Etiqueta>
      <p className="-mt-1 mb-2 text-xs text-texto-4">
        Descuento en el tiempo de mesa cuando juegan muchas horas, o en ciertos días y horas (con «Desde 0 h» rige desde el
        primer minuto). No toca los consumos. Si alcanzan dos, va la de mayor descuento.
      </p>
      {b.promos.length === 0 && <p className="mb-2 text-[13px] text-texto-3">Sin promociones.</p>}
      <div className="space-y-3">
        {b.promos.map((p) => {
          const ej = ejemploPromo(tarifa, p);
          return (
            <div
              key={p.id}
              className={`rounded-2xl border p-3.5 ${p.activa ? "border-primary-200 bg-primary-50/50" : "border-borde bg-slate-50"}`}
            >
              {/* En el celular el nombre va en su propia fila: junto a «Activa» y la papelera quedaba en ~100 px y se leía "Hora feliz entre s". */}
              <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <Input
                  aria-label="Nombre de la promoción"
                  value={p.nombre}
                  maxLength={40}
                  onChange={(ev) => cambiar(p.id, { nombre: ev.target.value })}
                  className="min-w-0 basis-full font-semibold sm:flex-1 sm:basis-0"
                />
                <label className="flex min-h-10 shrink-0 max-sm:ml-auto cursor-pointer items-center gap-2 px-1 text-[13px] font-semibold text-texto">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-primary"
                    checked={p.activa}
                    onChange={(ev) => cambiar(p.id, { activa: ev.target.checked })}
                  />
                  Activa
                </label>
                <button
                  type="button"
                  onClick={() => onCambiar(b.promos.filter((x) => x.id !== p.id))}
                  aria-label={`Quitar ${p.nombre || "la promoción"}`}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-texto-3 hover:bg-white hover:text-rose-700"
                >
                  <Icon name="trash" size={17} />
                </button>
              </div>
              <ErrorCampo>{err(`promo:${p.id}:nombre`)}</ErrorCampo>
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-[13px] text-texto-2">
                <span className="font-semibold text-texto">Desde</span>
                <CampoSufijo
                  className="w-24"
                  etiqueta="Desde cuántas horas"
                  sufijo="h"
                  inputMode="decimal"
                  valor={p.desde}
                  error={err(`promo:${p.id}:desde`)}
                  onCambiar={(t) => {
                    const desde = t.replace(/[^\d,.]/g, "").slice(0, 4);
                    // El nombre sugerido sigue a las horas mientras no lo hayan cambiado.
                    const auto = p.nombre === nombrePromo(p.desde);
                    cambiar(p.id, { desde, ...(auto ? { nombre: nombrePromo(desde) } : {}) });
                  }}
                />
                <span>jugadas →</span>
                <CampoSufijo
                  className="w-24"
                  etiqueta="Porcentaje de descuento"
                  sufijo="%"
                  inputMode="decimal"
                  valor={p.pct}
                  error={err(`promo:${p.id}:pct`)}
                  onCambiar={(t) => cambiar(p.id, { pct: t.replace(/[^\d,.]/g, "").slice(0, 4) })}
                />
                <span>de descuento</span>
              </div>
              <ErrorCampo>{err(`promo:${p.id}:desde`) ?? err(`promo:${p.id}:pct`)}</ErrorCampo>
              <div className="mt-1">
                <Casilla marcada={p.fijo} onCambiar={(v) => cambiar(p.id, { fijo: v })}>
                  <span className="text-[13px]">También en tiempo fijo (paquetes y otra cantidad)</span>
                </Casilla>
                <Casilla marcada={p.conHorario} onCambiar={(v) => cambiar(p.id, { conHorario: v })}>
                  <span className="text-[13px]">Sólo algunos días y horas</span>
                </Casilla>
              </div>
              {p.conHorario && (
                <div className="mt-1 space-y-3">
                  <div>
                    <div role="group" aria-label="Días en que rige" className="grid grid-cols-7 gap-1.5 sm:flex sm:flex-wrap">
                      {/* Siete columnas en el celular: con botones de 40 px el domingo caía solo a una segunda fila. */}
                      {DIAS.map((d) => {
                        const activo = p.dias.includes(d.numero);
                        return (
                          <button
                            key={d.numero}
                            type="button"
                            aria-pressed={activo}
                            aria-label={d.largo}
                            title={d.largo}
                            onClick={() =>
                              cambiar(p.id, {
                                dias: activo ? p.dias.filter((x) => x !== d.numero) : [...p.dias, d.numero].sort((x, y) => x - y),
                              })
                            }
                            className={`h-10 w-full min-w-0 shrink-0 rounded-xl text-[13px] sm:w-10 sm:rounded-full font-semibold transition-colors ${
                              activo ? "bg-primary-boton text-white" : "bg-white text-texto-2 ring-1 ring-inset ring-borde hover:bg-muted"
                            }`}
                          >
                            {d.corto}
                          </button>
                        );
                      })}
                    </div>
                    <ErrorCampo>{err(`promo:${p.id}:dias`)}</ErrorCampo>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <CampoHora
                      etiqueta="Desde las"
                      aria={`Hora de inicio de ${p.nombre || "la promoción"}`}
                      valor={p.horaDesde}
                      onCambiar={(v) => cambiar(p.id, { horaDesde: v })}
                    />
                    <CampoHora
                      etiqueta="Hasta las"
                      aria={`Hora de fin de ${p.nombre || "la promoción"}`}
                      valor={p.horaHasta}
                      onCambiar={(v) => cambiar(p.id, { horaHasta: v })}
                    />
                  </div>
                  <ErrorCampo>{err(`promo:${p.id}:horas`)}</ErrorCampo>
                  <p className="text-xs text-texto-4">Vale para las mesas que se abren dentro del horario, y para todo su tiempo.</p>
                </div>
              )}
              {ej && (
                <p className="text-xs text-texto-3">
                  {ej.cuenta} <b className="text-primary-700">{ej.total}</b>
                  {ej.horario && <span className="mt-0.5 block">{ej.horario}</span>}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <BotonB
        icono="plus"
        className="mt-3"
        onClick={() => onCambiar([...b.promos, nuevaPromo(b.promos, `nueva-${Date.now().toString(36)}-${secuenciaPromo++}`)])}
      >
        Agregar promoción
      </BotonB>
    </div>
  );
}

/**
 * "Si juegan 1:32 → se cobra 1:30 → Bs 30,00" (§7.14). Usa el borrador sin
 * guardar: el administrador prueba la tarifa antes de guardarla.
 */
function Simulador({ tipo }: { tipo: TipoMesa | null }) {
  const [texto, setTexto] = useState("1:32");
  const secs = parsearDuracion(texto);
  const r = tipo && secs !== null ? simularLibre(tipo, secs) : null;
  // La promo que ganó, con su horario: una «Hora feliz» de lun–mié 14–18 no vale siempre.
  const promoGanada = r?.promo ? tipo?.promos.find((p) => p.nombre === r.promo?.nombre) : undefined;
  const cuando = promoGanada ? cuandoValePromo(promoGanada) : null;

  return (
    <div className="rounded-2xl border border-primary-200 bg-primary-50/60 p-4">
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary-700">
        <Icon name="cronometro" size={14} />
        Simulador
        <AyudaSimulador />
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-texto">
        <span className="font-semibold">Si juegan</span>
        <input
          value={texto}
          onChange={(ev) => setTexto(ev.target.value.replace(/[^\d:]/g, "").slice(0, 5))}
          aria-label="Tiempo jugado (horas:minutos)"
          inputMode="numeric"
          className="h-10 w-20 rounded-full border border-borde bg-white text-center text-sm font-semibold tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary-100"
        />
        {r ? (
          <span className="flex flex-wrap items-center gap-x-2">
            <span>
              → se cobra <b className="tabular-nums">{fmtCobrado(r.min)}</b> →
            </span>
            {r.promo && <s className="tabular-nums text-texto-4">{fmtMoney(r.bruto)}</s>}
            <b className="tabular-nums text-primary-700">{fmtMoney(r.total)}</b>
            {r.promo && (
              <span className="rounded-md bg-primary-100 px-1.5 py-0.5 text-[11px] font-bold text-primary-700">
                −{String(r.promo.pct).replace(".", ",")} %
              </span>
            )}
            {cuando && <span className="w-full text-[12px] text-texto-3">«{r.promo?.nombre}»: {cuando}. El simulador no mira la hora de hoy.</span>}
          </span>
        ) : (
          <span className="text-[13px] text-texto-3">
            {tipo ? "Escribilo como 1:32 (horas:minutos)." : "Completá la tarifa para simular."}
          </span>
        )}
      </div>
    </div>
  );
}
