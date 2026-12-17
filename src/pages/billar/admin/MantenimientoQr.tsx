import { useEffect, useState } from "react";
import { Modal, Input } from "../../../components/ui";
import { Icon } from "../../../components/Icon";
import { billar, type EstadoBillar } from "../store";
import type { Mesa } from "../tipos";
import { BotonB, ErrorAccion, Nota } from "../ui";
import {
  htmlHojaQr,
  leTocaMantenimiento,
  MOTIVOS_MANTENIMIENTO,
  NOTA_MAX,
  notaDeMantenimiento,
  renglonMantenimiento,
  urlCuenta,
} from "./salon.datos";

/**
 * Lo que cada mesa de Mesas de billar suma debajo de su tarjeta: el desgaste
 * (mantenimiento por horas de uso, G) y el QR de «Mirá tu cuenta» (H).
 *
 * Va fuera del botón de la tarjeta (que abre el formulario de la mesa): dos
 * botones anidados no son HTML válido y un toque en «QR» abriría además la
 * edición.
 */
export function PieSalonMesa({ m, e }: { m: Mesa; e: EstadoBillar }) {
  const [dialogo, setDialogo] = useState<"mantenimiento" | "qr" | null>(null);
  const toca = leTocaMantenimiento(m.horasDeJuego, e.ajustesNegocio.mantenimientoHoras);
  return (
    <div className="space-y-2 border-t border-borde-soft px-4 py-3">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-texto-3">
        <span className="min-w-0 break-words">{renglonMantenimiento(m)}</span>
        {toca && (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
            <Icon name="alert" size={12} strokeWidth={2.5} />
            Le toca mantenimiento
          </span>
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <BotonB className="min-h-9 px-3 text-[13px]" icono="llave" onClick={() => setDialogo("mantenimiento")}>
          Registrar mantenimiento
        </BotonB>
        <BotonB className="min-h-9 px-3 text-[13px]" icono="qr" onClick={() => setDialogo("qr")}>
          QR de la cuenta
        </BotonB>
      </div>
      {dialogo === "mantenimiento" && <ModalMantenimiento m={m} onClose={() => setDialogo(null)} />}
      {dialogo === "qr" && <ModalQrCuenta mesaId={m.id} e={e} onClose={() => setDialogo(null)} />}
    </div>
  );
}

/** Qué se le hizo a la mesa: un motivo de siempre o «Otro» con texto libre. */
function ModalMantenimiento({ m, onClose }: { m: Mesa; onClose: () => void }) {
  const [motivo, setMotivo] = useState<string | null>(null);
  const [libre, setLibre] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const nota = notaDeMantenimiento(motivo, libre);

  const guardar = async () => {
    if (!nota || enviando) return;
    setEnviando(true);
    setError("");
    const malo = await billar.registrarMantenimiento(m.idInterno, nota);
    setEnviando(false);
    if (malo) return setError(malo);
    onClose();
  };

  return (
    <Modal
      abierto
      titulo={`Mantenimiento · Mesa ${m.id}`}
      subtitulo="Las horas de juego de la mesa vuelven a cero desde ahora."
      onClose={onClose}
      cerrarAlClicAfuera={false}
      acciones={
        <>
          <BotonB onClick={onClose}>Cancelar</BotonB>
          <BotonB variante="verde" icono="check" disabled={!nota || enviando} onClick={() => void guardar()}>
            {enviando ? "Guardando…" : "Registrar"}
          </BotonB>
        </>
      }
    >
      <p className="mb-2 text-[13px] font-semibold text-texto-2">¿Qué se le hizo?</p>
      <div role="radiogroup" aria-label="Qué se le hizo a la mesa" className="flex flex-wrap gap-2">
        {MOTIVOS_MANTENIMIENTO.map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={motivo === t}
            onClick={() => setMotivo(t)}
            className={`min-h-10 rounded-full px-4 text-[13px] font-semibold ring-1 ring-inset ${
              motivo === t ? "bg-primary-50 text-primary-700 ring-primary-200" : "bg-white text-texto-2 ring-borde hover:bg-muted"
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      {motivo === "Otro" && (
        <label className="mt-3 block">
          <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">Contá qué fue</span>
          <Input value={libre} maxLength={NOTA_MAX} onChange={(ev) => setLibre(ev.target.value)} placeholder="Qué se le hizo" />
        </label>
      )}
      <ErrorAccion texto={error} />
    </Modal>
  );
}

/**
 * El QR de «Mirá tu cuenta» de una mesa. Generarlo y cambiarlo son acciones
 * del servidor: cambiarlo deja de andar al impreso, así que se confirma.
 */
function ModalQrCuenta({ mesaId, e, onClose }: { mesaId: number; e: EstadoBillar; onClose: () => void }) {
  // La mesa se vuelve a buscar en el estado: al generar la llave, la lista del
  // admin se recarga y la de este diálogo tiene que ser la nueva.
  const m = e.admin.mesas.find((x) => x.id === mesaId);
  const token = m?.tokenCuenta ?? null;
  const url = token ? urlCuenta(window.location.origin, token) : "";
  const [svg, setSvg] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!url) {
      setSvg("");
      return;
    }
    let vigente = true;
    // `qrcode` se baja recién acá: no viaja con el resto de Mesas de billar.
    import("../../../lib/pagina/qr")
      .then(({ svgDeQr }) => svgDeQr(url))
      .then((s) => vigente && setSvg(s))
      .catch(() => vigente && setSvg(""));
    return () => {
      vigente = false;
    };
  }, [url]);

  if (!m) return null;

  const generar = async () => {
    if (trabajando) return;
    setTrabajando(true);
    setError("");
    const malo = await billar.nuevoQrCuenta(m.idInterno);
    setTrabajando(false);
    setConfirmando(false);
    if (malo) setError(malo);
  };

  const imprimir = () => {
    const w = window.open("", "_blank", "width=720,height=900");
    if (!w) {
      setError("El navegador bloqueó la ventana de impresión. Permitila para este sitio e intentá de nuevo.");
      return;
    }
    w.document.write(htmlHojaQr({ numero: m.id, svg, url }));
    w.document.close();
    w.focus();
    w.print();
  };

  return (
    <Modal
      abierto
      titulo={`QR de la cuenta · Mesa ${m.id}`}
      subtitulo="Pegalo en la mesa: el cliente lo escanea y ve su tiempo y su cuenta."
      onClose={onClose}
      acciones={<BotonB onClick={onClose}>Cerrar</BotonB>}
    >
      <div className="space-y-4">
        {!e.ajustesNegocio.cuentaPublica && (
          <Nota tono="ambar" icono="alert">
            El QR está apagado y el cliente no ve su cuenta. Prendelo en Tarifas y paquetes → “Mirá tu cuenta”.
          </Nota>
        )}
        {!token ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-[13px] text-texto-2">Esta mesa todavía no tiene QR.</p>
            <BotonB variante="verde" icono="qr" disabled={trabajando} onClick={() => void generar()}>
              {trabajando ? "Generando…" : "Generar el QR"}
            </BotonB>
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center gap-3">
              {svg ? (
                <div
                  role="img"
                  aria-label={`Código QR de la cuenta de la Mesa ${m.id}`}
                  className="h-52 w-52 rounded-xl border border-borde bg-white p-3"
                  dangerouslySetInnerHTML={{ __html: svg }}
                />
              ) : (
                <div className="flex h-52 w-52 items-center justify-center rounded-xl border border-borde text-[13px] text-texto-3">
                  Armando el QR…
                </div>
              )}
              <p className="w-full break-all text-center font-mono text-[11px] text-texto-4">{url}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <BotonB variante="verde" icono="printer" disabled={!svg} onClick={imprimir}>
                Imprimir
              </BotonB>
              <BotonB variante="rosa" icono="key" disabled={trabajando} onClick={() => setConfirmando(true)}>
                Cambiar el QR
              </BotonB>
            </div>
            {confirmando && (
              <Nota tono="ambar" icono="alert">
                <p className="font-semibold">El QR impreso va a dejar de andar.</p>
                <p className="mt-0.5">Vas a tener que imprimir y pegar el nuevo. Usalo si el enlace se filtró o si cambiaste la mesa de lugar.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <BotonB variante="rosa" className="min-h-9 px-3 text-[13px]" disabled={trabajando} onClick={() => void generar()}>
                    {trabajando ? "Cambiando…" : "Sí, cambiarlo"}
                  </BotonB>
                  <BotonB className="min-h-9 px-3 text-[13px]" onClick={() => setConfirmando(false)}>
                    No
                  </BotonB>
                </div>
              </Nota>
            )}
          </>
        )}
        <ErrorAccion texto={error} />
      </div>
    </Modal>
  );
}
