import { useEffect, useMemo, useRef, useState } from "react";
import { prepararFoto } from "../lib/academia/fotos";
import { apiReserva, type CitaPublica } from "./apiReserva";
import { Aviso, BotonPrincipal } from "./piezas";
import { horaCorta } from "./util";

/** Con 100 % no es una seña: es el pago completo del servicio (dueño, 17-dic-2026). */
export const esPagoCompleto = (pct: number) => pct >= 100;

const bs = (n: number) => `Bs ${n.toLocaleString("es-BO", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/**
 * El anticipo por QR de la reserva (17-dic-2026, pedido de Espuma Pet): el QR
 * del negocio para pagar el monto exacto y la foto del comprobante. Con el
 * comprobante la reserva pasa a «por confirmar» y el negocio la revisa.
 *
 * Se usa recién reservada (Confirmada) y desde el enlace (Gestion): el cliente
 * que cerró la página vuelve con su enlace y sigue donde estaba.
 */
export default function PagarAnticipo({
  sub,
  token,
  cita,
  onCita,
}: {
  sub: string;
  token: string;
  cita: CitaPublica;
  onCita: (c: CitaPublica) => void;
}) {
  const anticipo = cita.anticipo!;
  const completo = esPagoCompleto(anticipo.pct);
  const [qr, setQr] = useState<string | null>(null);
  const [foto, setFoto] = useState<Blob | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const archivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let vigente = true;
    apiReserva
      .qrAnticipo(sub, token)
      .then((r) => vigente && setQr(r.imagen))
      .catch((e: unknown) => vigente && setError((e as Error).message));
    return () => {
      vigente = false;
    };
  }, [sub, token]);

  const vista = useMemo(() => (foto && typeof URL.createObjectURL === "function" ? URL.createObjectURL(foto) : null), [foto]);
  useEffect(
    () => () => {
      if (vista) URL.revokeObjectURL?.(vista);
    },
    [vista],
  );

  async function elegirFoto(f: File | undefined) {
    if (!f) return;
    setError("");
    setProcesando(true);
    try {
      setFoto(await prepararFoto(f));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer la foto");
    } finally {
      setProcesando(false);
    }
  }

  async function enviar() {
    if (!foto) {
      setError("Subí la foto o la captura de tu comprobante.");
      return;
    }
    setEnviando(true);
    setError("");
    try {
      onCita(await apiReserva.subirComprobante(sub, token, foto));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section aria-label={completo ? "Pagá tu reserva" : "Pagá el anticipo"} className="flex flex-col gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-4 lg:max-w-md">
      <div className="flex flex-col gap-1">
        <strong className="text-[15px] text-[#111827]">
          {completo ? `Pagá tu reserva: ${bs(anticipo.monto)}` : `Pagá el anticipo de ${bs(anticipo.monto)} (${anticipo.pct} %)`}
        </strong>
        <span className="text-[13px] text-[#4B5563]">
          {anticipo.pagarHasta
            ? `Tenés hasta las ${horaCorta(anticipo.pagarHasta)}: si no llega el comprobante, el horario se libera.`
            : "Con el comprobante, el negocio confirma tu reserva."}{" "}
          {completo ? "Ya no pagás nada en el local." : "El anticipo se descuenta del total el día de tu cita."}
        </span>
      </div>

      {qr ? (
        <div className="flex flex-col items-center gap-2">
          <img src={qr} alt={completo ? "QR para pagar tu reserva" : "QR para pagar el anticipo"} className="w-full max-w-[240px] rounded-xl border border-[#E5E7EB]" />
          <p className="text-center text-sm text-[#374151]">Escaneá el QR con la app de tu banco y pagá {bs(anticipo.monto)}.</p>
          <a
            href={qr}
            download="qr-anticipo.png"
            className="flex min-h-11 w-full items-center justify-center rounded-xl border border-[#E5E7EB] text-sm font-semibold text-[#374151]"
          >
            Descargar el QR
          </a>
        </div>
      ) : (
        !error && <p className="text-center text-sm text-[#6B7280]">Cargando el QR…</p>
      )}

      <div className="flex flex-col gap-2 border-t border-[#F1F5F9] pt-3">
        <p className="text-sm font-bold text-[#111827]">Después, subí tu comprobante</p>
        <input
          ref={archivo}
          type="file"
          accept="image/*"
          aria-label="Foto o captura del comprobante"
          className="sr-only"
          onChange={(e) => void elegirFoto(e.target.files?.[0])}
        />
        {vista && <img src={vista} alt="Tu comprobante" className="mx-auto max-h-64 rounded-xl border border-[#E5E7EB] object-contain" />}
        <button
          type="button"
          disabled={procesando || enviando}
          onClick={() => archivo.current?.click()}
          className="flex min-h-11 items-center justify-center rounded-xl border border-dashed border-[#9CA3AF] text-sm text-[#374151] disabled:opacity-60"
        >
          {procesando ? "Preparando la foto…" : foto ? "Elegir otra foto" : "Subir foto del comprobante"}
        </button>
        <Aviso>{error}</Aviso>
        <BotonPrincipal disabled={!foto || procesando || enviando} onClick={() => void enviar()}>
          {enviando ? "Enviando…" : "Enviar comprobante"}
        </BotonPrincipal>
      </div>
    </section>
  );
}

/** Qué pasa con el anticipo, en una línea para la tarjeta de la cita (o null). */
export function textoAnticipo(cita: CitaPublica): string | null {
  const a = cita.anticipo;
  if (!a) return null;
  const que = esPagoCompleto(a.pct) ? "el pago" : "el anticipo";
  switch (a.estado) {
    case "ESPERANDO_PAGO":
      return `Falta ${esPagoCompleto(a.pct) ? "pagar" : "pagar el anticipo de"} ${bs(a.monto)}.`;
    case "POR_REVISAR":
      // Con el comprobante enviado la reserva ya no vence sola (18-dic-2026):
      // decir «se libera si no responden» sería prometer lo que no pasa.
      return `Recibimos tu comprobante de ${bs(a.monto)}: tu horario queda guardado hasta que el negocio lo revise y confirme tu reserva.`;
    case "APROBADO":
    case "APLICADO":
      return esPagoCompleto(a.pct)
        ? `Pagado: ${bs(a.monto)}. Ya no pagás nada en el local.`
        : `Anticipo pagado: ${bs(a.monto)}. Se descuenta del total.`;
    case "RECHAZADO":
      return `El negocio no aprobó la reserva. Escribile por ${que} de ${bs(a.monto)}.`;
    case "VENCIDO":
      return "No llegó el comprobante a tiempo y el horario se liberó.";
    // La cita no se hizo: lo que pasa con la plata lo decide el negocio, y el
    // enlace no sabe cuánto devolvió (no viaja). Se manda a hablar con él.
    case "A_RESOLVER":
      return `El negocio todavía tiene que resolver tu ${que} de ${bs(a.monto)}. Comunicate con él.`;
    case "DEVUELTO":
    case "RETENIDO":
      return `El negocio ya resolvió tu ${que} de ${bs(a.monto)}. Si tenés dudas, comunicate con él.`;
  }
}
