import { useRef, useState } from "react";
import { Badge, Boton, Campo, ErrorMsg, Input, Modal, Select } from "../../../components/ui";
import { parsearMonto } from "../../../lib/dinero";
import { fmtMoney } from "../../../lib/format";
import { enfocaSolo } from "../../../lib/nutricion/foco";
import { CampoBs } from "../diaADia/FormMeta";
import { apiSocios, type OrigenRetiro, type Retiro, type Socio } from "./apiSocios";
import { etiquetaMes, hoyIso } from "./socios.datos";

const ORIGENES: { valor: OrigenRetiro; etiqueta: string }[] = [
  { valor: "CAJA", etiqueta: "Caja" },
  { valor: "BANCO", etiqueta: "Banco" },
  { valor: "OTRO", etiqueta: "Otro" },
];

const ETIQUETA_ORIGEN: Record<OrigenRetiro, string> = { CAJA: "Caja", BANCO: "Banco", OTRO: "Otro" };

/** Lo que se precarga al abrir el formulario: una entrega de la ganancia de un mes cerrado. */
export interface PrecargaRetiro {
  socioId: number;
  monto: number;
  nota: string;
}

/**
 * Los retiros de los socios del mes: plata que cada uno sacó a cuenta de su
 * ganancia. NO es un gasto: no baja la ganancia, se descuenta de lo que le toca
 * (por eso vive en esta pantalla y no en Gastos operativos).
 *
 * Es una libreta: registrar un retiro acá NO mueve la caja. Un retiro que salió
 * del cajón se registra en la caja (Supervisión › Efectivo › Retiro, con el
 * socio) y llega solo, ya enlazado: se anula desde allá.
 */
export function RetirosSocio({
  mes,
  retiros,
  socios,
  cerrado,
  puedeRegistrar,
  precarga,
  onPrecargaUsada,
  onCambio,
}: {
  mes: string;
  retiros: Retiro[];
  /** Los socios activos. */
  socios: Socio[];
  /** El mes ya está repartido: sus retiros no se tocan. */
  cerrado: boolean;
  puedeRegistrar: boolean;
  precarga: PrecargaRetiro | null;
  onPrecargaUsada: () => void;
  onCambio: (aviso: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [anulando, setAnulando] = useState<Retiro | null>(null);
  const hayForm = abierto || precarga != null;

  return (
    <section aria-label="Retiros" className="rounded-2xl border border-borde bg-white">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div className="min-w-0 basis-48 flex-1">
          <h2 className="text-[15px] font-bold text-texto">Retiros de {etiquetaMes(mes)}</h2>
          <p className="text-xs text-texto-3">Plata que los socios sacaron a cuenta. No baja la ganancia: se descuenta de lo que les toca.</p>
        </div>
        {puedeRegistrar && !cerrado && (
          <Boton icono="plus" className="min-h-11" onClick={() => setAbierto(true)} disabled={socios.length === 0}>
            Registrar retiro
          </Boton>
        )}
      </header>

      {retiros.length === 0 ? (
        <p className="border-t border-borde px-4 py-4 text-sm text-texto-3">No hay retiros en este mes.</p>
      ) : (
        <ul className="divide-y divide-borde border-t border-borde">
          {retiros.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
              <div className="min-w-0 basis-40 flex-1">
                <p className={`truncate text-sm font-semibold ${r.anulado ? "text-texto-3 line-through" : "text-texto"}`}>{r.socio}</p>
                <p className="text-xs text-texto-3">
                  {r.fecha.split("-").reverse().join("/")} · {ETIQUETA_ORIGEN[r.origen]}
                  {r.nota ? ` · ${r.nota}` : ""}
                </p>
                {r.anulado && r.anuladoMotivo && <p className="text-xs text-danger-text">Anulado: {r.anuladoMotivo}</p>}
              </div>
              <span className={`text-sm font-bold tabular-nums ${r.anulado ? "text-texto-3 line-through" : "text-texto"}`}>{fmtMoney(r.monto)}</span>
              {r.anulado ? (
                <Badge tono="gris">Anulado</Badge>
              ) : r.deCaja ? (
                <Badge tono="azul">De la caja</Badge>
              ) : (
                puedeRegistrar &&
                !cerrado && (
                  <Boton variante="ghost" className="min-h-11" onClick={() => setAnulando(r)}>
                    Anular
                  </Boton>
                )
              )}
            </li>
          ))}
        </ul>
      )}

      {hayForm && (
        <FormRetiro
          socios={socios}
          precarga={precarga}
          onClose={() => {
            setAbierto(false);
            onPrecargaUsada();
          }}
          onGuardado={() => {
            setAbierto(false);
            onPrecargaUsada();
            onCambio("Retiro registrado.");
          }}
        />
      )}
      {anulando && (
        <AnularRetiro
          retiro={anulando}
          onClose={() => setAnulando(null)}
          onAnulado={() => {
            setAnulando(null);
            onCambio("Retiro anulado.");
          }}
        />
      )}
    </section>
  );
}

function FormRetiro({
  socios,
  precarga,
  onClose,
  onGuardado,
}: {
  socios: Socio[];
  precarga: PrecargaRetiro | null;
  onClose: () => void;
  onGuardado: () => void;
}) {
  const hoy = hoyIso();
  // Sólo una entrega precarga algo (lo propone el sistema y se ve a la vista);
  // un retiro común arranca con todo vacío menos el día.
  const [socioId, setSocioId] = useState(precarga ? String(precarga.socioId) : "");
  const [fecha, setFecha] = useState(hoy);
  const [monto, setMonto] = useState(precarga ? String(precarga.monto) : "");
  const [origen, setOrigen] = useState<OrigenRetiro | "">("");
  const [nota, setNota] = useState(precarga?.nota ?? "");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const enVuelo = useRef(false);

  async function guardar() {
    if (enVuelo.current) return;
    const valor = parsearMonto(monto);
    if (!socioId) return setError("Elegí qué socio retiró.");
    if (valor == null || valor <= 0) return setError("Poné cuánto retiró (más que 0).");
    if (!origen) return setError("Elegí de dónde salió la plata.");
    if (!fecha || fecha > hoy) return setError("Poné una fecha de hoy o de antes.");
    enVuelo.current = true;
    setGuardando(true);
    setError("");
    try {
      await apiSocios.registrarRetiro({ socioId: Number(socioId), fecha, monto: valor, origen, nota: nota.trim() || undefined });
      onGuardado();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo registrar el retiro.");
      enVuelo.current = false;
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo={precarga ? "Registrar la entrega" : "Registrar retiro"}
      ancho="max-w-md"
      cerrarAlClicAfuera={false}
      onClose={() => !guardando && onClose()}
      acciones={
        <>
          <Boton variante="ghost" className="min-h-11" onClick={onClose} disabled={guardando}>
            Cancelar
          </Boton>
          <Boton icono="save" className="min-h-11" onClick={() => void guardar()} disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <Campo label="¿Qué socio?">
          <Select value={socioId} onChange={(e) => setSocioId(e.target.value)}>
            <option value="">Elegí un socio</option>
            {socios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </Select>
        </Campo>
        <Campo label="¿Cuánto retiró?">
          <CampoBs value={monto} onChange={setMonto} autoFocus={enfocaSolo() && !precarga} />
        </Campo>
        <div>
          <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">¿De dónde salió?</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="De dónde salió">
            {ORIGENES.map((o) => (
              <button
                key={o.valor}
                type="button"
                aria-pressed={origen === o.valor}
                onClick={() => setOrigen(o.valor)}
                className={`min-h-11 rounded-xl border px-4 text-sm font-semibold ${origen === o.valor ? "border-primary bg-primary-50 text-primary-700" : "border-borde bg-white text-texto-2"}`}
              >
                {o.etiqueta}
              </button>
            ))}
          </div>
          {origen === "CAJA" && (
            <p className="mt-2 rounded-xl bg-warning-bg px-3 py-2 text-xs text-warning-text">
              Esto sólo anota el retiro: no saca plata de la caja. Si salió del cajón, registralo como Retiro en la caja (Supervisión) y elegí al socio ahí.
            </p>
          )}
        </div>
        <Campo label="¿Qué día?">
          <Input type="date" max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Campo>
        <Campo label="Nota (opcional)">
          <Input value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} />
        </Campo>
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}

function AnularRetiro({ retiro, onClose, onAnulado }: { retiro: Retiro; onClose: () => void; onAnulado: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [anulando, setAnulando] = useState(false);

  async function anular() {
    if (anulando) return;
    if (motivo.trim().length < 3) return setError("Poné el motivo (3 letras o más).");
    setAnulando(true);
    setError("");
    try {
      await apiSocios.anularRetiro(retiro.id, motivo.trim());
      onAnulado();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo anular el retiro.");
      setAnulando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo="Anular el retiro"
      subtitulo={`${retiro.socio} · ${fmtMoney(retiro.monto)}`}
      ancho="max-w-md"
      cerrarAlClicAfuera={false}
      onClose={() => !anulando && onClose()}
      acciones={
        <>
          <Boton variante="ghost" className="min-h-11" onClick={onClose} disabled={anulando}>
            Cancelar
          </Boton>
          <Boton variante="danger" className="min-h-11" onClick={() => void anular()} disabled={anulando}>
            {anulando ? "Anulando…" : "Anular retiro"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        <Campo label="¿Por qué se anula?">
          <Input value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} />
        </Campo>
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}

