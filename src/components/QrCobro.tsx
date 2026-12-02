import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  borrarQr,
  guardarQr,
  leerQr,
  quitarQrDelNegocio,
  sincronizarQr,
  subirQr,
} from "../lib/qrPago";
import { tienePermiso, tieneFeature } from "../lib/permisos";
import { useSedeDeCobro } from "../lib/useSedeDeCobro";
import type { CobroBanco } from "../lib/cobroQrBanco";
import { esBelleza, esBillar, esPasteleria } from "../lib/rubro";
import { useAuth } from "../store/AuthContext";
import type { SesionUsuario } from "../types";
import { Icon } from "./Icon";
import { Confirmar, ErrorMsg, Modal } from "./ui";

/**
 * Quién puede cambiar el QR: el mismo permiso que pide el backend. Desde el
 * 16-oct, de fábrica sólo el Administrador: el QR es la cuenta a la que entra
 * la plata, y un cajero que lo cambia desvía los cobros sin que nadie lo note.
 */
function puedeCambiarQr(usuario: SesionUsuario | null): boolean {
  return tienePermiso(usuario, "qr.configurar");
}

/**
 * Carga del QR de cobro del negocio. Va en la apertura de caja, igual que en la
 * app: es el momento en que alguien está configurando el turno.
 *
 * Se sube al backend y lo reciben todos los equipos del negocio (ver
 * `qrPago.ts`). Antes quedaba sólo en este equipo y el mesero nunca lo tenía.
 *
 * También es la pantalla "QR de cobro" del administrador (`grande`, 18-oct):
 * cambiarlo desde la apertura de una caja no era el lugar (el dueño). Avisa
 * con `onCambio` para que esa pantalla vuelva a decir quién lo cambió.
 *
 * `sucursalId` (13-nov-2026, "Un QR para cada sucursal"): el QR de ESA sede en
 * vez del general. Sólo lo manda la pantalla "QR de cobro" cuando la
 * administración eligió uno por sucursal; en la apertura de caja y en todo lo
 * demás no viene y se trabaja con el general, como siempre. `puedeQuitar`
 * oculta «Quitar» cuando lo que se ve es el general prestado a una sede que
 * todavía no subió el suyo (no hay nada propio que quitar). `soloLectura`: se
 * ve el QR pero no se toca (quien es de un local cuando el QR es el de todas
 * las sucursales: lo cambia la administración).
 */
export function CargarQrCobro({
  grande = false,
  onCambio,
  sucursalId,
  puedeQuitar = true,
  soloLectura = false,
}: {
  grande?: boolean;
  onCambio?: () => void;
  sucursalId?: number | null;
  puedeQuitar?: boolean;
  soloLectura?: boolean;
} = {}) {
  const { negocio, usuario, rubro } = useAuth();
  /**
   * A quién más le llega el QR. En un salón de belleza no hay meseros ni, casi
   * nunca, reparto (QA B-21), y en un billar tampoco (18-oct: decía "lo
   * reciben también los meseros y el reparto"): se nombra sólo lo que el
   * negocio tiene. En los demás rubros, el texto de siempre.
   */
  const conSalon = tieneFeature(negocio?.features, "salon");
  const conReparto = tieneFeature(negocio?.features, "delivery");
  // Un instituto tampoco tiene meseros, ni una pastelería: como en belleza y el
  // billar, se nombra lo que hay.
  const segunFeatures = esBelleza(rubro) || esBillar(rubro) || esPasteleria(rubro) || rubro === "ACADEMIA";
  const quienesMas = !segunFeatures
    ? "los meseros y el reparto"
    : conSalon && conReparto
      ? "los meseros y el reparto"
      : conSalon
        ? "los meseros"
        : conReparto
          ? "el reparto"
          : null;
  const alias = negocio?.alias;
  const sede = sucursalId ?? null;
  const [qr, setQr] = useState<string | null>(() => (sede != null ? leerQr(alias, sede) : leerQr(alias)));
  const [error, setError] = useState("");
  // Quitarlo lo borra en todos los equipos: un toque suelto dejaba a las
  // cajas sin QR para cobrar. Se confirma antes (18-oct).
  const [confirmarQuitar, setConfirmarQuitar] = useState(false);
  const [quitando, setQuitando] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Sin el permiso se ve cuál es (para saber que está), pero no se toca: el
  // backend rechaza el cambio y antes el botón estaba igual, y lo elegido
  // quedaba sólo en este equipo con un error de "no se pudo compartir".
  const puedeCambiar = puedeCambiarQr(usuario) && !soloLectura;

  // Si otro equipo ya lo subió, se muestra ése: no hay que volver a elegirlo.
  useEffect(() => {
    let vivo = true;
    const puede = puedeCambiarQr(usuario);
    void (sede != null ? sincronizarQr(alias, puede, sede) : sincronizarQr(alias, puede)).then((q) => {
      if (vivo) setQr(q);
    });
    return () => {
      vivo = false;
    };
  }, [alias, usuario, sede]);

  async function elegir(archivo: File | undefined) {
    if (!archivo) return;
    setError("");
    const res = sede != null ? await guardarQr(alias, archivo, sede) : await guardarQr(alias, archivo);
    if (res.ok) {
      setQr(sede != null ? leerQr(alias, sede) : leerQr(alias));
      // Si no sube (sin señal), en este equipo igual queda y se cobra; se
      // avisa para que se sepa que los meseros todavía no lo tienen.
      const subida = sede != null ? await subirQr(alias, sede) : await subirQr(alias);
      if (!subida.ok) {
        setError(
          `El QR quedó en este equipo, pero no se pudo compartir con ${
            segunFeatures ? "los demás equipos" : "los meseros"
          }: ${subida.error}`,
        );
      }
      onCambio?.();
    } else {
      setError(res.error);
    }
    // Permite volver a elegir el MISMO archivo si el primer intento falló.
    if (input.current) input.current.value = "";
  }

  async function quitar() {
    setQuitando(true);
    if (sede != null) borrarQr(alias, sede);
    else borrarQr(alias);
    setQr(null);
    // Quitarlo acá y dejarlo en los celulares de los meseros sería seguir
    // cobrando a una cuenta dada de baja.
    const res = sede != null ? await quitarQrDelNegocio(sede) : await quitarQrDelNegocio();
    setQuitando(false);
    setConfirmarQuitar(false);
    if (!res.ok) setError(res.error);
    onCambio?.();
  }

  const lado = grande ? "h-40 w-40" : "h-16 w-16";
  return (
    <div className="rounded-xl border border-borde p-3.5">
      <div className={`flex gap-3 ${grande ? "flex-col items-center text-center sm:flex-row sm:items-start sm:text-left" : "items-start"}`}>
        {qr ? (
          <img
            src={qr}
            alt="QR de cobro del negocio"
            className={`${lado} shrink-0 rounded-lg border border-borde object-contain`}
          />
        ) : (
          <span className={`flex ${lado} shrink-0 items-center justify-center rounded-lg bg-muted text-texto-4`}>
            <Icon name="qr" size={grande ? 44 : 26} />
          </span>
        )}

        <div className="min-w-0 flex-1">
          <h4 className="text-[13px] font-bold text-texto">QR de cobro</h4>
          <p className="mt-0.5 text-xs text-texto-3">
            {qr
              ? "Se le muestra al cliente cuando paga por QR."
              : puedeCambiar
                ? "Subí la imagen de tu QR para mostrársela al cliente al cobrar."
                : "Todavía no hay QR del negocio. Lo carga el administrador."}
          </p>
          {quienesMas && (
            <p className="mt-1 text-xs text-texto-4">Lo reciben también {quienesMas}.</p>
          )}

          {puedeCambiar && (
            <div className={`mt-2 flex flex-wrap gap-2 ${grande ? "justify-center sm:justify-start" : ""}`}>
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="rounded-lg border border-borde bg-white px-3 py-1.5 text-xs font-semibold text-texto-2 hover:bg-muted"
              >
                {qr ? "Cambiar" : "Subir QR"}
              </button>
              {qr && puedeQuitar && (
                <button
                  type="button"
                  onClick={() => setConfirmarQuitar(true)}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold text-danger-text hover:bg-danger-bg"
                >
                  Quitar
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => elegir(e.target.files?.[0])}
      />

      <ErrorMsg>{error}</ErrorMsg>

      <Confirmar
        abierto={confirmarQuitar}
        titulo="Quitar el QR de cobro"
        texto={
          sede != null
            ? "Se borra el QR de esta sucursal: hasta que subas otro, sus cajas van a mostrar el QR general del negocio."
            : "Se borra en todos los equipos del negocio: hasta que subas otro, ninguna caja va a poder mostrarle un QR al cliente."
        }
        etiquetaOk="Quitar QR"
        peligroso
        procesando={quitando}
        onCancel={() => setConfirmarQuitar(false)}
        onOk={quitar}
      />
    </div>
  );
}

/**
 * El QR que ve el cliente al pagar, con su confirmación manual.
 *
 * La confirmación es el punto: nadie verifica la transferencia por nosotros, y
 * sin este paso la venta se registraba como cobrada por el solo hecho de haber
 * elegido "QR". El cajero mira su banco y recién ahí confirma; hasta entonces
 * el botón de cobrar queda bloqueado, igual que en la app.
 */
export function QrParaCobrar({
  confirmado,
  onConfirmar,
  /** Monto a cobrar, para que el cajero contraste contra lo que le entró. */
  monto,
  sinBoton = false,
  compacto = false,
  leyenda,
  banco,
}: {
  confirmado: boolean;
  onConfirmar: () => void;
  monto?: string;
  /**
   * El QR del banco con monto exacto (PLAN-QR-AUTOMATICO): cuando está
   * (`banco.manda`), se muestra ESE QR y el pago se confirma solo, en lugar de
   * la foto fija y el botón «Confirmar pago recibido». Sin esto, o sin cuenta
   * del banco, es el QR de siempre.
   */
  banco?: CobroBanco;
  /**
   * Sin el botón «Confirmar pago recibido»: quien la usa confirma al cobrar
   * con un solo botón («Llegó el QR · Confirmar cobro», Cobrar a estudiante).
   * Queda el aviso de revisar el banco antes.
   */
  sinBoton?: boolean;
  /**
   * En el cobro dentro del carrito del punto de venta (16-nov): el QR más chico
   * y al lado, con «Confirmar pago recibido» a su derecha. Uno debajo del otro
   * no entraba en una pantalla de 1366×768 y la cajera tenía que buscar el
   * botón scrolleando. Tocar el QR lo sigue agrandando para el cliente. Sin QR
   * cargado se ve como siempre. Sin esto, el de siempre.
   */
  compacto?: boolean;
  /** Con `compacto`: lo que va arriba del botón («Cobrá Bs 25,00 por QR»). */
  leyenda?: ReactNode;
}) {
  const { negocio, usuario, rubro } = useAuth();
  const alias = negocio?.alias;
  // La sede de la caja, para la organización con un QR por sucursal; para los
  // demás, nada (`listo` de entrada) y todo como siempre.
  const { sedeId: sede, listo } = useSedeDeCobro();
  const [qr, setQr] = useState<string | null>(() => (sede != null ? leerQr(alias, sede) : leerQr(alias)));
  const [ampliado, setAmpliado] = useState(false);
  const puedeCargar = puedeCambiarQr(usuario);
  const input = useRef<HTMLInputElement>(null);
  const [cargando, setCargando] = useState(false);
  const [errorCarga, setErrorCarga] = useState("");

  async function cargar(archivo: File | undefined) {
    if (!archivo) return;
    setErrorCarga("");
    setCargando(true);
    // Desde acá se sube el QR general, que es el de respaldo de toda sede
    // (el propio de cada sede se sube en «QR de cobro»).
    const res = await guardarQr(alias, archivo);
    if (res.ok) {
      setQr(leerQr(alias));
      const subida = await subirQr(alias);
      if (!subida.ok) {
        setErrorCarga(
          `El QR quedó en este equipo, pero no se pudo compartir con ${
            esPasteleria(rubro) ? "los demás equipos" : "los meseros"
          }: ${subida.error}`,
        );
      }
    } else {
      setErrorCarga(res.error);
    }
    setCargando(false);
    if (input.current) input.current.value = "";
  }

  // Se muestra la copia del equipo al instante y se trae la del backend por
  // si la caja la cambió (o, en el equipo del mesero, porque nunca la tuvo).
  useEffect(() => {
    if (!listo) return;
    let vivo = true;
    const puede = puedeCambiarQr(usuario);
    void (sede != null ? sincronizarQr(alias, puede, sede) : sincronizarQr(alias, puede)).then((q) => {
      if (vivo) setQr(q);
    });
    return () => {
      vivo = false;
    };
  }, [alias, usuario, sede, listo]);

  if (banco?.manda) {
    return <QrDelBanco banco={banco} monto={monto} compacto={compacto} leyenda={leyenda} />;
  }

  const botonConfirmar = !sinBoton && (
    <button
      type="button"
      onClick={onConfirmar}
      disabled={confirmado}
      className={[
        "flex w-full items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-bold transition-colors",
        confirmado
          ? "border-primary bg-primary-50 text-primary-700"
          : "border-borde bg-white text-texto hover:bg-muted",
      ].join(" ")}
    >
      {confirmado && <Icon name="check" size={17} />}
      {confirmado ? "Pago confirmado" : "Confirmar pago recibido"}
    </button>
  );
  const ventanaAmpliada = ampliado && qr && (
    <Modal abierto titulo="QR de cobro" onClose={() => setAmpliado(false)} ancho="max-w-sm">
      <div className="p-4">
        <img src={qr} alt="QR de cobro" className="mx-auto w-full max-w-xs object-contain" />
      </div>
    </Modal>
  );

  if (compacto && qr) {
    return (
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setAmpliado(true)}
          className="shrink-0 rounded-xl border border-borde bg-white p-1.5"
          title="Ampliar"
        >
          <img src={qr} alt="QR de cobro" className="h-28 w-28 object-contain" />
        </button>
        <div className="min-w-0 flex-1 space-y-2">
          {leyenda}
          {botonConfirmar}
          {!confirmado && (
            <p className="text-xs leading-snug text-texto-3">
              Revisá que el pago{monto ? ` de ${monto}` : ""} haya llegado antes de confirmar.
            </p>
          )}
        </div>
        {ventanaAmpliada}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {compacto && leyenda}
      {qr ? (
        <button
          type="button"
          onClick={() => setAmpliado(true)}
          className="mx-auto block rounded-xl border border-borde bg-white p-2"
          title="Ampliar"
        >
          <img src={qr} alt="QR de cobro" className="h-44 w-44 object-contain" />
        </button>
      ) : (
        <div className="mx-auto flex h-44 w-44 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-borde bg-muted px-3 text-center">
          <Icon name="qr" size={30} />
          <span className="text-xs text-texto-3">
            {puedeCargar
              ? "Todavía no hay QR del negocio."
              : "Todavía no hay QR del negocio. Lo carga el administrador."}
          </span>
          {/* Cargarlo acá mismo. Antes el único lugar era la apertura de caja,
              y con la caja ya abierta no había dónde: en QA llevaba una semana
              abierta y el QR no se podía subir. Sólo quien tiene
              `qr.configurar` (de fábrica, el Administrador) lo ve. */}
          {puedeCargar && (
            <>
              <button
                type="button"
                onClick={() => input.current?.click()}
                disabled={cargando}
                className="rounded-lg border border-borde bg-white px-3 py-1.5 text-xs font-semibold text-texto-2 hover:bg-white/70"
              >
                {cargando ? "Cargando…" : "Cargar el QR"}
              </button>
              <input
                ref={input}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => cargar(e.target.files?.[0])}
              />
            </>
          )}
        </div>
      )}
      {errorCarga && <ErrorMsg>{errorCarga}</ErrorMsg>}

      {botonConfirmar}

      {!confirmado && (
        <p className="text-center text-xs text-texto-3">
          Revisá que el pago{monto ? ` de ${monto}` : ""} haya llegado antes de confirmar.
        </p>
      )}

      {ventanaAmpliada}
    </div>
  );
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Cuánto se espera antes de ofrecer «Verificar manualmente»: el aviso del banco casi siempre llega antes. */
const ESPERA_VERIFICAR_MS = 30_000;
/** Con el pago ya recibido, cuánto se deja la ventana grande a la vista antes de cerrarla sola. */
const CIERRE_PAGADO_MS = 2500;

/**
 * El QR del banco en la caja: la imagen que el banco generó para ESTE monto,
 * el estado de la espera y, cuando entra el pago, el aviso de que ya está. No
 * hay botón de «confirmar»: confirma el banco (`useCobroQrBanco`).
 *
 * Apenas hay QR se abre una ventana GRANDE (dueño, 24-nov): el cliente tiene
 * que poder escanearlo desde el otro lado del mostrador y la cajera no tiene
 * nada más que hacer que esperar. La ventana sólo muestra el QR y el estado del
 * pago; «Verificar manualmente» aparece recién a los 30 s, como salida de
 * emergencia si el aviso del banco no llega. Cerrar la ventana no anula el QR.
 */
function QrDelBanco({
  banco,
  monto,
  compacto,
  leyenda,
}: {
  banco: CobroBanco;
  monto?: string;
  compacto: boolean;
  leyenda?: ReactNode;
}) {
  const [grande, setGrande] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  const [puedeVerificar, setPuedeVerificar] = useState(false);
  const [verificando, setVerificando] = useState(false);
  useEffect(() => {
    if (banco.estado !== "esperando") return;
    const id = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [banco.estado]);
  const restante = banco.venceEn ? new Date(banco.venceEn).getTime() - ahora : 0;

  // Cada QR nuevo abre la ventana grande y vuelve a esconder la verificación manual.
  useEffect(() => {
    setPuedeVerificar(false);
    if (banco.id != null) setGrande(true);
  }, [banco.id]);

  // La salida de emergencia aparece a los 30 s de estar esperando este QR.
  useEffect(() => {
    if (banco.estado !== "esperando" || banco.id == null) return;
    const t = setTimeout(() => setPuedeVerificar(true), ESPERA_VERIFICAR_MS);
    return () => clearTimeout(t);
  }, [banco.estado, banco.id]);

  // Ya pagado: se alcanza a ver el «Pago recibido» y la ventana se cierra sola.
  useEffect(() => {
    if (banco.estado !== "pagado") return;
    const t = setTimeout(() => setGrande(false), CIERRE_PAGADO_MS);
    return () => clearTimeout(t);
  }, [banco.estado]);

  async function verificarAhora() {
    setVerificando(true);
    try {
      await banco.verificar();
    } finally {
      setVerificando(false);
    }
  }

  const ventanaAbierta = grande && !!banco.imagen;

  const imagen = banco.imagen ? (
    <button
      type="button"
      onClick={() => setGrande(true)}
      className={`rounded-xl border border-borde bg-white ${compacto ? "shrink-0 p-1.5" : "mx-auto block p-2"} ${banco.estado === "pagado" ? "opacity-40" : ""}`}
      title="Ver el QR en grande"
    >
      <img src={banco.imagen} alt="QR del banco para cobrar" className={compacto ? "h-28 w-28 object-contain" : "h-44 w-44 object-contain"} />
    </button>
  ) : (
    <div
      className={`flex items-center justify-center rounded-xl border border-dashed border-borde bg-muted text-center text-xs text-texto-3 ${compacto ? "h-28 w-28 shrink-0" : "mx-auto h-44 w-44"}`}
    >
      {banco.estado === "vencido" ? "El QR venció" : "Abriendo el QR del banco…"}
    </div>
  );

  /** El estado de la espera. Va en la ventana grande o, si se cerró, debajo del QR chico. */
  const estado = (grandeVista: boolean) => (
    <div className="space-y-2">
      {banco.estado === "esperando" && (
        <>
          <p
            role="status"
            className={`flex items-center justify-center gap-2 font-semibold text-texto-2 ${grandeVista ? "text-base" : "text-sm"}`}
          >
            <Icon name="clock" size={grandeVista ? 18 : 15} />
            Esperando el pago{restante > 0 ? ` · vence en ${mmss(restante)}` : ""}
          </p>
          {puedeVerificar && (
            <button
              type="button"
              onClick={() => void verificarAhora()}
              disabled={verificando}
              className="flex w-full items-center justify-center rounded-xl border border-borde bg-white py-2 text-sm font-semibold text-texto hover:bg-muted disabled:opacity-60"
            >
              {verificando ? "Verificando…" : "Verificar manualmente"}
            </button>
          )}
          <p className="text-center text-xs leading-snug text-texto-3">
            {puedeVerificar
              ? "Si ya pagó y no se confirma solo, verificalo con el banco."
              : `Se confirma solo apenas el banco avisa${monto ? `. Tiene que entrar ${monto}` : ""}.`}
          </p>
        </>
      )}
      {banco.estado === "pagado" && (
        <p
          role="status"
          className={`flex items-center justify-center gap-2 rounded-xl border border-primary bg-primary-50 font-bold text-primary-700 ${grandeVista ? "py-4 text-lg" : "py-2.5 text-sm"}`}
        >
          <Icon name="check" size={grandeVista ? 22 : 17} />
          Pago recibido{monto ? ` · ${monto}` : ""}
        </p>
      )}
      {banco.estado === "vencido" && (
        <button
          type="button"
          onClick={banco.reintentar}
          className="flex w-full items-center justify-center rounded-xl border border-borde bg-white py-2.5 text-sm font-bold text-texto hover:bg-muted"
        >
          Abrir otro QR
        </button>
      )}
      {banco.error && <ErrorMsg>{banco.error}</ErrorMsg>}
    </div>
  );

  return (
    <>
      {compacto ? (
        <div className="flex items-center gap-3">
          {imagen}
          <div className="min-w-0 flex-1 space-y-2">
            {leyenda}
            {!ventanaAbierta && estado(false)}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {imagen}
          {!ventanaAbierta && estado(false)}
        </div>
      )}
      {ventanaAbierta && (
        <Modal abierto titulo="Cobro por QR" onClose={() => setGrande(false)} ancho="max-w-xl">
          <div className="space-y-4 p-5">
            {monto && <p className="text-center text-3xl font-extrabold text-texto">{monto}</p>}
            <img
              src={banco.imagen!}
              alt="QR del banco para cobrar"
              className={`mx-auto w-full max-w-md object-contain ${banco.estado === "pagado" ? "opacity-30" : ""}`}
            />
            {estado(true)}
          </div>
        </Modal>
      )}
    </>
  );
}
