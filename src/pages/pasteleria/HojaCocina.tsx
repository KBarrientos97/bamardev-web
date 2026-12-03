import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Boton, ErrorMsg, Modal } from "../../components/ui";
import { fmtNum } from "../../lib/format";
import { apiPasteleria } from "../../lib/pasteleria/api";
import { fechaLarga } from "../../lib/pasteleria/fechas";
import { mensajeDe } from "../../lib/pasteleria/reglas";
import type { PedidoEncargo } from "../../lib/pasteleria/tipos";
import { Opcion } from "./piezas";

type Modo = "datos" | "foto";

/**
 * Lo que se imprime en hoja carta para pegar en la cocina (3-dic): la foto de
 * referencia entera, sin recortar, una por hoja, sola o con los datos de la
 * torta. Sin precios. Sólo en la web.
 */
export default function HojaCocina({ pedido, onCerrar }: { pedido: PedidoEncargo; onCerrar: () => void }) {
  const [modo, setModo] = useState<Modo>("datos");
  const [urls, setUrls] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const llave = pedido.fotos.map((f) => f.id).join(",");

  useEffect(() => {
    let vivo = true;
    const creadas: string[] = [];
    setUrls(null);
    setError("");
    Promise.all(
      pedido.fotos.map(async (f) => {
        const url = await apiPasteleria.fotoComoUrl(f.url);
        creadas.push(url);
        return url;
      }),
    )
      .then((listas) => vivo && setUrls(listas))
      .catch((e) => vivo && setError(mensajeDe(e, "No se pudieron cargar las fotos.")));
    return () => {
      vivo = false;
      for (const url of creadas) URL.revokeObjectURL?.(url);
    };
    // `fotos` cambia de identidad en cada lectura; la llave dice si cambiaron de verdad.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llave]);

  return (
    <>
      <Modal
        abierto
        titulo="Imprimir para cocina"
        subtitulo={`${pedido.codigo} · ${pedido.fotos.length === 1 ? "1 hoja" : `${pedido.fotos.length} hojas`} tamaño carta`}
        onClose={onCerrar}
        ancho="max-w-md"
        acciones={
          <>
            <Boton variante="ghost" onClick={onCerrar}>
              Cerrar
            </Boton>
            <Boton icono="printer" disabled={!urls} onClick={() => window.print()}>
              Imprimir
            </Boton>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Qué sale en la hoja">
            <Opcion activa={modo === "datos"} onClick={() => setModo("datos")}>
              Foto con datos
            </Opcion>
            <Opcion activa={modo === "foto"} onClick={() => setModo("foto")}>
              Sólo la foto
            </Opcion>
          </div>
          <ErrorMsg>{error}</ErrorMsg>
          {!urls && !error && <p className="text-[13px] text-texto-3">Cargando las fotos…</p>}
          <div className="flex flex-wrap justify-center gap-3">
            {urls?.map((url, i) => (
              <div key={url} className="flex h-56 w-44 flex-col gap-1 rounded-lg border border-borde bg-white p-2 shadow-sm">
                {modo === "datos" && (
                  <div className="text-[8px] leading-tight text-slate-900">
                    <Datos pedido={pedido} />
                  </div>
                )}
                <img src={url} alt={`Hoja ${i + 1}`} className="min-h-0 w-full flex-1 object-contain" />
              </div>
            ))}
          </div>
        </div>
      </Modal>
      {urls && createPortal(<Papel pedido={pedido} urls={urls} modo={modo} />, document.body)}
    </>
  );
}

/** Las hojas que van a la impresora; en pantalla no se ven. */
function Papel({ pedido, urls, modo }: { pedido: PedidoEncargo; urls: string[]; modo: Modo }) {
  return (
    <div id="hoja-cocina">
      <style>{ESTILOS}</style>
      {urls.map((url, i) => {
        const foto = pedido.fotos[i];
        return (
          <section key={url} className={foto && foto.ancho > foto.alto ? "hoja apaisada" : "hoja"}>
            {modo === "datos" && (
              <header>
                <Datos pedido={pedido} />
              </header>
            )}
            <img src={url} alt={`Foto de referencia ${i + 1}`} />
          </section>
        );
      })}
    </div>
  );
}

/** Quién, cuándo y qué torta. Los tamaños van en `em`: sirven para la hoja y para la miniatura. */
function Datos({ pedido: p }: { pedido: PedidoEncargo }) {
  return (
    <>
      <p style={{ fontSize: "1.35em", fontWeight: 800 }}>
        {p.codigo} · {fechaLarga(p.fechaEntrega)}, {p.horaEntrega}
      </p>
      <p>
        {p.clienteNombre} · {p.tipoEntrega === "ENVIO" ? "Envío" : "Recoge"}
      </p>
      {p.detalles.map((d) => (
        <p key={d.id} style={{ fontSize: "1.2em", fontWeight: 700 }}>
          {fmtNum(d.cantidad, Number.isInteger(d.cantidad) ? 0 : 2)} ×{" "}
          {d.precioLibre && d.nota ? d.nota : [d.producto, d.tamanoNombre].filter(Boolean).join(" · ")}
          {!d.precioLibre && d.nota ? ` (${d.nota})` : ""}
        </p>
      ))}
      {p.dedicatoria && <p style={{ fontSize: "1.2em" }}>Dedicatoria: «{p.dedicatoria}»</p>}
      {p.tema && <p style={{ whiteSpace: "pre-line" }}>Tema: {p.tema}</p>}
    </>
  );
}

/**
 * La hoja carta. Va en un `<style>` propio porque el `@page` del sistema es el
 * rollo de 80 mm; vive sólo mientras esta ventana está abierta. Se esconde todo
 * lo demás con `display` (y no sólo invisible) para que no salgan hojas vacías.
 */
const ESTILOS = `
@media screen { #hoja-cocina { display: none; } }
@page { size: letter portrait; margin: 8mm; }
@page apaisada { size: letter landscape; margin: 8mm; }
@media print {
  body > *:not(#hoja-cocina) { display: none !important; }
  #hoja-cocina, #hoja-cocina * { visibility: visible !important; }
  #hoja-cocina .hoja { display: flex; flex-direction: column; gap: 4mm; height: 255mm; overflow: hidden; break-after: page; color: #000; font-size: 15pt; line-height: 1.3; }
  #hoja-cocina .hoja:last-of-type { break-after: auto; }
  #hoja-cocina .hoja.apaisada { page: apaisada; height: 192mm; }
  #hoja-cocina img { flex: 1; min-height: 0; width: 100%; object-fit: contain; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;
