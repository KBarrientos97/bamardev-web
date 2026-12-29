import { useRef, useState } from "react";
import InputMonto from "../../../components/InputMonto";
import { Boton, Campo, ErrorMsg, Input, Modal } from "../../../components/ui";
import { fmtMoney } from "../../../lib/format";
import { leerMonto, montoParaEditar } from "../../../lib/montoTecleado";
import { useAuth } from "../../../store/AuthContext";
import { apiPlata, type Bolsillo, type CompraPorAnotar, type Deuda, type EstadoPlata } from "./apiPlata";
import { NOMBRE_BOLSILLO, OPCIONES_MOVIMIENTO, textoDiferencia } from "./plata.datos";
import { Chip } from "./Chip";
import { FormGastoPagado } from "./FormGastoPagado";
import { FormNoPagada } from "./FormNoPagada";
import { PistasDelCuadre } from "./PistasDelCuadre";
import { QrDelTurno } from "./QrDelTurno";

/** Lo que se manda una sola vez aunque se toque dos veces el botón. */
function useEnvio(onListo: (e: EstadoPlata) => void) {
  const enVuelo = useRef(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  async function enviar(accion: () => Promise<EstadoPlata>) {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setEnviando(true);
    setError("");
    try {
      onListo(await accion());
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
      enVuelo.current = false;
    } finally {
      setEnviando(false);
    }
  }
  return { enviando, error, setError, enviar };
}

// ───────────────────────── Anotar un movimiento ─────────────────────────

export interface PrecargaMovimiento {
  clave: string;
  monto?: number;
}

/** El formulario de las dos opciones que tienen el suyo: lo manda «Guardar», al pie. */
const FORM = "plata-anotar";

/**
 * «Anotar»: la plata que se movió y el sistema no ve solo (lo que puse de mi
 * bolsillo, un gasto, el pase al QR). Con una precarga llega desde «Ya lo
 * pasé»: el pase al QR con lo sugerido, que se puede corregir.
 */
export function DialogoMovimiento({
  precarga,
  onClose,
  onListo,
}: {
  precarga?: PrecargaMovimiento | null;
  onClose: () => void;
  onListo: (e: EstadoPlata) => void;
}) {
  // Sin precarga no viene nada elegido: un pase o un retiro no se anota sin querer.
  const [clave, setClave] = useState<string | null>(precarga?.clave ?? null);
  const [bolsilloElegido, setBolsillo] = useState<Bolsillo | null>(null);
  const [monto, setMonto] = useState(precarga?.monto ? montoParaEditar(precarga.monto) : "");
  const [nota, setNota] = useState("");
  const { enviando, error, setError, enviar } = useEnvio(onListo);
  const { puede } = useAuth();

  // El gasto es de Gastos operativos: sin esa pantalla, no se ofrece.
  const opciones = OPCIONES_MOVIMIENTO.filter((o) => o.tipo !== "GASTO" || puede("gastos"));
  const opcion = opciones.find((o) => o.clave === clave) ?? null;
  const conFormulario = opcion?.tipo === "GASTO" || opcion?.tipo === "NO_PAGADA";
  const bolsillo = opcion?.bolsillo ?? bolsilloElegido;
  const montoNum = leerMonto(monto);
  const valido = opcion != null && bolsillo != null && montoNum != null && montoNum > 0;

  function guardar() {
    if (!opcion) return setError("Elegí qué pasó.");
    const { tipo } = opcion;
    if (tipo === "GASTO" || tipo === "NO_PAGADA") return; // Los manda su formulario.
    if (!bolsillo) return setError("Elegí el bolsillo.");
    if (!valido) return setError("Poné cuánto fue.");
    void enviar(() =>
      apiPlata.anotar({
        tipo,
        bolsillo,
        monto: montoNum!,
        ...(nota.trim() ? { nota: nota.trim() } : {}),
      }),
    );
  }

  return (
    <Modal
      abierto
      titulo="Anotar un movimiento"
      subtitulo="Plata que se movió y el sistema no ve solo"
      ancho="max-w-lg"
      cerrarAlClicAfuera={false}
      onClose={() => !enviando && onClose()}
      acciones={
        <>
          <Boton variante="ghost" className="min-h-11" onClick={onClose} disabled={enviando}>
            Cancelar
          </Boton>
          {conFormulario ? (
            <Boton icono="save" className="min-h-11" type="submit" form={FORM} disabled={enviando}>
              {enviando ? "Guardando…" : "Guardar"}
            </Boton>
          ) : (
            <Boton icono="save" className="min-h-11" onClick={guardar} disabled={enviando || !valido}>
              {enviando ? "Guardando…" : "Guardar"}
            </Boton>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div role="group" aria-label="Qué pasó" className="grid grid-cols-2 gap-2">
          {opciones.map((o) => (
            <Chip
              key={o.clave}
              activo={o.clave === clave}
              onClick={() => {
                setClave(o.clave);
                setError("");
              }}
            >
              {o.etiqueta}
            </Chip>
          ))}
        </div>
        <p className="rounded-xl bg-slate-100 px-3.5 py-2.5 text-[13px] text-texto-2">
          {opcion?.ayuda ?? "Elegí qué pasó con la plata."}
        </p>

        {opcion?.tipo === "GASTO" && <FormGastoPagado id={FORM} enviar={enviar} onError={setError} />}
        {opcion?.tipo === "NO_PAGADA" && <FormNoPagada id={FORM} enviar={enviar} onError={setError} />}

        {opcion && !conFormulario && opcion.bolsillo == null && (
          // Sin <label> (Campo): un label con botones adentro hace que tocar la
          // pregunta elija el primero (QR) y le da su texto como nombre.
          <div>
            <p id="plata-bolsillo" className="mb-1.5 block text-[13px] font-semibold text-texto-2">
              {opcion.tipo === "APORTE" || opcion.tipo === "OTRA_ENTRADA" ? "¿Adónde entró?" : "¿De dónde salió?"}
            </p>
            <div role="group" aria-labelledby="plata-bolsillo" className="flex gap-2">
              {(["QR", "EFECTIVO"] as const).map((b) => (
                <Chip key={b} activo={bolsillo === b} onClick={() => setBolsillo(b)}>
                  {NOMBRE_BOLSILLO[b]}
                </Chip>
              ))}
            </div>
          </div>
        )}

        {!conFormulario && (
          <>
            <Campo label="Monto">
              <InputMonto value={monto} onChange={setMonto} placeholder="0,00" autoFocus={precarga != null} className="text-lg font-bold" />
            </Campo>
            {/* En la compra, qué se compró: «para que al final no me olvide» (Kevin, 20-dic). */}
            <Campo label={opcion?.tipo === "PROVEEDOR" ? "¿Qué compraste? (opcional)" : "Nota (opcional)"}>
              <Input
                value={nota}
                maxLength={200}
                onChange={(e) => setNota(e.target.value)}
                placeholder={opcion?.tipo === "PROVEEDOR" ? "Ej. reponer cerveza, 2 cajas" : "Para acordarte qué fue"}
              />
            </Campo>
          </>
        )}
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}

// ───────────────────────── Cuadrar un bolsillo ─────────────────────────

/**
 * Cuadrar: lo que dice la app del banco (el QR) o lo que se contó (el
 * efectivo guardado). Se ve al toque si cuadra con el sistema; al guardar,
 * desde ahí se vuelve a sumar.
 *
 * Con la caja abierta, los QR del turno no están en «El sistema dice»: entran
 * al cerrar. Si ya se los pasaron, se dice acá y no se cuentan dos veces.
 *
 * Si no da, antes de guardar la diferencia se dice qué mirar, y se anota ahí
 * mismo (`PistasDelCuadre`).
 */
export function DialogoCuadre({
  bolsillo,
  sistema: sinTurno,
  hayCajaAbierta,
  qrDelTurno = 0,
  compras = [],
  deudas = [],
  realInicial = "",
  onClose,
  onListo,
  onAnotado,
  onAnotar,
}: {
  bolsillo: Bolsillo;
  /** Lo que dice el sistema ahora (del efectivo, lo guardado). */
  sistema: number;
  hayCajaAbierta: boolean;
  /** Lo cobrado por QR en el turno abierto, que todavía no suma. */
  qrDelTurno?: number;
  /** Lo que puede explicar que no dé. */
  compras?: CompraPorAnotar[];
  deudas?: Deuda[];
  /** Lo ya escrito, al volver de «Anotarlo». */
  realInicial?: string;
  onClose: () => void;
  onListo: (e: EstadoPlata) => void;
  /** Se anotó algo desde una pista: el diálogo sigue abierto con el saldo nuevo. */
  onAnotado: (e: EstadoPlata, texto: string) => void;
  /** «Anotarlo»: abre «Anotar un movimiento» y después vuelve con lo escrito. */
  onAnotar: (real: string) => void;
}) {
  const [real, setReal] = useState(realInicial);
  const [yaEnElBanco, setYaEnElBanco] = useState(false);
  const [nota, setNota] = useState("");
  const { enviando, error, setError, enviar } = useEnvio(onListo);
  const realNum = leerMonto(real);
  const valido = realNum != null && realNum >= 0;
  const esQr = bolsillo === "QR";
  const conTurno = esQr && qrDelTurno > 0;
  const sistema = conTurno && yaEnElBanco ? sinTurno + qrDelTurno : sinTurno;

  function guardar() {
    if (!valido) return setError(esQr ? "Poné lo que dice tu banco." : "Poné lo que contaste.");
    void enviar(() => apiPlata.cuadrar(
        [{ bolsillo, saldoReal: realNum!, ...(conTurno && yaEnElBanco ? { turnoIncluido: true } : {}) }],
        nota.trim() || undefined,
      ));
  }

  const dif = valido ? realNum! - sistema : null;
  return (
    <Modal
      abierto
      titulo={esQr ? "Cuadrar con el banco" : "Contar el efectivo"}
      ancho="max-w-md"
      cerrarAlClicAfuera={false}
      onClose={() => !enviando && onClose()}
      acciones={
        <>
          <Boton variante="ghost" className="min-h-11" onClick={onClose} disabled={enviando}>
            Cancelar
          </Boton>
          <Boton icono="check" className="min-h-11" onClick={guardar} disabled={enviando || !valido}>
            {enviando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl bg-slate-100 px-3.5 py-3 text-sm">
          <span className="text-texto-2">El sistema dice</span>
          <span className="font-bold text-texto">{fmtMoney(sistema)}</span>
        </div>
        {conTurno && <QrDelTurno monto={qrDelTurno} yaEstan={yaEnElBanco} onCambio={setYaEnElBanco} />}
        <Campo
          label={esQr ? "¿Cuánto dice la app de tu banco?" : "¿Cuánto efectivo contaste?"}
          hint={
            esQr
              ? undefined
              : hayCajaAbierta
                ? "Lo guardado, sin lo que está en la caja abierta: eso lo cuenta su cierre."
                : "Lo guardado y el fondo que espera en la caja para el próximo turno."
          }
        >
          <InputMonto value={real} onChange={setReal} placeholder="0,00" autoFocus className="text-lg font-bold" />
        </Campo>
        {dif != null && conTurno && !yaEnElBanco && Math.abs(dif - qrDelTurno) < 0.005 && (
          <p className="rounded-xl bg-slate-100 px-3.5 py-2.5 text-[13px] text-texto-2">
            Es justo lo del turno abierto: si ya te lo pasaron, tocá «Sí, ya están».
          </p>
        )}
        {dif != null && (
          <p
            role="status"
            className={`rounded-xl px-3.5 py-2.5 text-center text-sm font-semibold ${
              Math.abs(dif) < 0.005
                ? "bg-primary-50 text-primary-700"
                : dif > 0
                  ? "bg-info-bg text-info-text"
                  : "bg-danger-bg text-danger-text"
            }`}
          >
            {textoDiferencia(dif)}
          </p>
        )}
        {dif != null && Math.abs(dif) >= 0.005 && (
          <PistasDelCuadre
            dif={dif}
            bolsillo={bolsillo}
            compras={compras}
            deudas={deudas}
            onAnotado={onAnotado}
            onAnotar={() => onAnotar(real)}
          />
        )}
        <Campo label="Nota (opcional)">
          <Input value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder="Ej. faltó anotar el pago de la luz" />
        </Campo>
        <p className="text-xs text-texto-3">Al guardar, desde este número se vuelve a sumar.</p>
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}

// ───────────────────────── Fondo fijo ─────────────────────────

/** El efectivo que queda siempre en la caja. Vacío = sin fondo fijo. */
export function DialogoFondo({
  actual,
  onClose,
  onListo,
}: {
  actual: number | null;
  onClose: () => void;
  onListo: (e: EstadoPlata) => void;
}) {
  const [monto, setMonto] = useState(actual != null ? montoParaEditar(actual) : "");
  const { enviando, error, enviar } = useEnvio(onListo);
  const vacio = monto.trim() === "";
  const montoNum = leerMonto(monto);
  const valido = vacio || (montoNum != null && montoNum >= 0);

  return (
    <Modal
      abierto
      titulo="Fondo fijo de la caja"
      ancho="max-w-md"
      cerrarAlClicAfuera={false}
      onClose={() => !enviando && onClose()}
      acciones={
        <>
          <Boton variante="ghost" className="min-h-11" onClick={onClose} disabled={enviando}>
            Cancelar
          </Boton>
          <Boton
            icono="save"
            className="min-h-11"
            disabled={enviando || !valido}
            onClick={() => void enviar(() => apiPlata.guardarFondo(vacio ? null : montoNum))}
          >
            {enviando ? "Guardando…" : "Guardar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <Campo label="Fondo fijo" hint="Vacío: sin fondo fijo.">
          <InputMonto value={monto} onChange={setMonto} placeholder="Ej. 55" autoFocus className="text-lg font-bold" />
        </Campo>
        <ul className="space-y-1.5 text-[13px] text-texto-2">
          <li>Al abrir la caja se propone este monto.</li>
          <li>Al cerrar se dice cuánto dejar en la caja y cuánto pasar al QR.</li>
          <li>Acá se sugiere pasar al QR todo el efectivo guardado menos el fondo.</li>
        </ul>
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    </Modal>
  );
}
