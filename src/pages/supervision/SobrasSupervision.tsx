import { useState } from "react";
import DialogoSobras from "../../components/sobras/DialogoSobras";
import { ListaSobras } from "../../components/sobras/Sobras";
import { AvisoOk, useAviso } from "../../components/ui";
import type { SobrasDeCaja } from "../../lib/sobras";
import { BotonB, Tarjeta } from "../billar/ui";
import { cuando } from "./Supervision.datos";

/**
 * «Comida que sobró» en Supervisión: lo que anotó el cajero de la caja que se
 * mira, y el botón para anotarla o corregirla. El encargado puede también con la
 * caja ya cerrada: es lo que hace cuando el cajero se olvidó.
 */
export default function SobrasSupervision({
  sobras,
  cajaId,
  cajero,
  ahora,
  onCambio,
}: {
  sobras: SobrasDeCaja;
  cajaId: number;
  cajero: string;
  /** La hora del servidor. */
  ahora: number;
  /** Después de guardar: que la Supervisión vuelva a pedir lo suyo. */
  onCambio: () => void;
}) {
  // De qué caja es la ventana abierta: si el turno cambia detrás, no se guarda en otra.
  const [anotando, setAnotando] = useState<{ cajaId: number; cajero: string; sobras: SobrasDeCaja } | null>(null);
  const [aviso, setAviso] = useAviso(6000);
  const anotado = sobras.anotado;
  return (
    <Tarjeta
      icono="cubiertos"
      titulo="Comida que sobró"
      extra={
        <BotonB icono={anotado ? "edit" : "plus"} onClick={() => setAnotando({ cajaId, cajero, sobras })}>
          {anotado ? "Corregir" : "Anotar"}
        </BotonB>
      }
      cuerpo="px-4 py-3 sm:px-5"
    >
      {aviso && (
        <div className="mb-3">
          <AvisoOk>{aviso}</AvisoOk>
        </div>
      )}
      {anotado ? (
        <>
          <ListaSobras anotado={anotado} />
          <p className="mt-2 text-[12px] text-texto-3">
            Caja de {cajero} · {anotado.por ? `la anotó ${anotado.por}` : "anotada"}, {cuando(anotado.en, ahora)}
          </p>
        </>
      ) : (
        <p className="text-[13px] text-texto-3">
          Todavía no se anotó en la caja de {cajero}. El cajero la anota al cerrar su caja, o la podés anotar vos.
        </p>
      )}
      {anotando && (
        <DialogoSobras
          cajaId={anotando.cajaId}
          sobras={anotando.sobras}
          subtitulo={`Caja de ${anotando.cajero}`}
          onClose={() => setAnotando(null)}
          onGuardado={() => {
            setAnotando(null);
            setAviso("Guardado");
            onCambio();
          }}
        />
      )}
    </Tarjeta>
  );
}
