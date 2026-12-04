import { useState } from "react";
import { Boton, Cargando, Confirmar, ErrorMsg } from "../../components/ui";
import { apiAcademia } from "../../lib/academia/apiAcademia";
import { fmtFechaHora } from "../../lib/format";
import { reescalar } from "../../lib/qrPago";
import { useApi } from "../../lib/useApi";

/** De quién es el QR: el de un docente (la administración) o el de quien entró. */
type DeQuien = { mio?: false; personalId: number; nombre: string } | { mio: true };

/**
 * El QR de la cuenta de un docente (3-dic): se sube en su ficha, o lo sube él
 * en «Mi QR», y aparece al pagarle con QR. Con `soloVer` (el diálogo de pago)
 * no se cambia desde ahí salvo que todavía no tenga ninguno.
 */
export default function QrDocente(props: DeQuien & { soloVer?: boolean }) {
  const { soloVer = false } = props;
  const personalId = "personalId" in props ? props.personalId : null;
  const nombre = "nombre" in props ? props.nombre : "";
  const mio = personalId == null;
  const qr = useApi(() => (personalId == null ? apiAcademia.miQr() : apiAcademia.qrDocente(personalId)), [personalId]);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [quitando, setQuitando] = useState(false);

  async function cambiar(tarea: () => Promise<unknown>) {
    setError("");
    setOcupado(true);
    try {
      await tarea();
      qr.recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el QR");
    } finally {
      setOcupado(false);
    }
  }

  const subir = (archivo: File | undefined) => {
    if (!archivo) return;
    void cambiar(async () => {
      const imagen = await reescalar(archivo).catch(() => {
        throw new Error(`No se pudo leer la imagen. Subí una captura del QR solo (PNG o JPG).`);
      });
      await (personalId == null ? apiAcademia.guardarMiQr(imagen) : apiAcademia.guardarQrDocente(personalId, imagen));
    });
  };

  if (qr.error && !qr.datos) return <ErrorMsg onReintentar={qr.recargar}>{qr.error}</ErrorMsg>;
  if (!qr.datos) return <Cargando texto={mio ? "Cargando tu QR…" : "Cargando su QR…"} />;
  const { imagen, actualizadoEn, actualizadoPor } = qr.datos;

  return (
    <div className="space-y-2">
      {imagen ? (
        <>
          <img src={imagen} alt={mio ? "Tu QR de pago" : `QR de pago de ${nombre}`} className="mx-auto w-full max-w-[220px] rounded-xl border border-borde bg-white p-2" />
          {actualizadoEn && (
            <p className="text-center text-[12px] text-texto-3">
              Subido {actualizadoPor ? `por ${actualizadoPor} ` : ""}el {fmtFechaHora(actualizadoEn)}
            </p>
          )}
        </>
      ) : (
        <p className="text-center text-[13px] text-texto-3">{mio ? "Todavía no subiste tu QR." : `${nombre} todavía no tiene un QR cargado.`}</p>
      )}
      {(!soloVer || !imagen) && (
        <div className="flex flex-wrap justify-center gap-2">
          {/* `relative`: sin esto el input `sr-only` estira la pantalla (ver FotosPedido). */}
          <label
            className={`relative inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-borde bg-white px-4 text-sm font-semibold text-texto-2 focus-within:border-primary hover:bg-muted ${ocupado ? "pointer-events-none opacity-50" : ""}`}
          >
            {ocupado ? "Un momento…" : imagen ? "Cambiar QR" : mio ? "Subir mi QR" : "Subir su QR"}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label={mio ? "Subir mi QR" : `Subir el QR de ${nombre}`}
              disabled={ocupado}
              onChange={(e) => {
                const archivo = e.target.files?.[0];
                e.target.value = "";
                subir(archivo);
              }}
            />
          </label>
          {imagen && (
            <Boton
              variante="ghost"
              className="min-h-11"
              disabled={ocupado}
              onClick={() => setQuitando(true)}
            >
              Quitar
            </Boton>
          )}
        </div>
      )}
      <ErrorMsg>{error}</ErrorMsg>
      <Confirmar
        abierto={quitando}
        titulo={mio ? "¿Quitar tu QR?" : "¿Quitar su QR?"}
        texto="Para volver a usarlo hay que subir la imagen de nuevo."
        etiquetaOk="Quitar"
        onCancel={() => setQuitando(false)}
        onOk={() => {
          setQuitando(false);
          void cambiar(() => (personalId == null ? apiAcademia.borrarMiQr() : apiAcademia.borrarQrDocente(personalId)));
        }}
      />
    </div>
  );
}
