import { useState } from "react";
import { Boton } from "../../../components/ui";
import { apiAcademia } from "../../../lib/academia/apiAcademia";
import { documentoInforme, nombreInforme } from "../../../lib/academia/informeCierre";
import type { PlanillaDocente } from "../../../lib/academia/tipos";
import { enviarPdfPorWhatsapp } from "../../../lib/nutricion/pdfComun";
import { armarPdf, entregarPdf } from "../../../lib/pdf/tablaPdf";
import { useApi } from "../../../lib/useApi";
import { useAuth } from "../../../store/AuthContext";

/**
 * «Informe del mes» de una planilla cerrada o pagada (3-dic): un PDF con el
 * nombre del docente y el mes, para descargarlo o mandárselo por WhatsApp. Se
 * arma en el momento y no se guarda.
 */
export default function InformeCierre({
  personalId,
  mes,
  planilla,
  className = "",
}: {
  personalId: number;
  mes: string;
  /** Si quien lo muestra ya tiene la planilla cargada, no se vuelve a pedir. */
  planilla?: PlanillaDocente | null;
  className?: string;
}) {
  const { negocio } = useAuth();
  const carga = useApi(
    async () => planilla ?? apiAcademia.planillaDocente(personalId, mes),
    [personalId, mes, planilla],
  );
  const d = carga.datos;
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");

  if (!d || d.estado === "EN_CURSO") return null;
  const nombre = nombreInforme(d.docente.nombre, d.mes);
  const armar = () => armarPdf(documentoInforme(d, negocio?.nombre));

  async function hacer(tarea: () => Promise<string>) {
    setAviso("");
    setOcupado(true);
    try {
      setAviso(await tarea());
    } catch {
      setAviso("No se pudo armar el informe. Probá de nuevo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <Boton
        variante="ghost"
        icono="fileText"
        className="min-h-11"
        disabled={ocupado}
        onClick={() => void hacer(async () => ((await entregarPdf(await armar(), nombre)) === "descargado" ? "El informe se descargó." : ""))}
      >
        Descargar informe
      </Boton>
      <Boton
        variante="soft"
        icono="whatsapp"
        className="min-h-11"
        disabled={ocupado}
        onClick={() =>
          void hacer(async () =>
            (await enviarPdfPorWhatsapp({ telefono: d.docente.telefono ?? null, nombreArchivo: nombre, armar })) === "descargado"
              ? "El informe se descargó: arrastralo al chat de WhatsApp."
              : "",
          )
        }
      >
        Informe por WhatsApp
      </Boton>
      {aviso && (
        <p role="status" className="w-full text-[13px] font-semibold text-texto-2">
          {aviso}
        </p>
      )}
    </div>
  );
}
