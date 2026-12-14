import { useState } from "react";
import { ErrorMsg } from "../../../components/ui";
import { apiExtras } from "../../../lib/belleza/apiExtras";
import { useApi } from "../../../lib/useApi";
import { useAuth } from "../../../store/AuthContext";
import { SiNo } from "../../tickets/piezas";

/**
 * Configuración del negocio › «Insumos por servicio» (12-dic): si el salón
 * lleva lo que gasta cada servicio. Apagado de fábrica; con él apagado no hay
 * menú, ni «Insumos usados» en la cita, ni reporte de margen, y cobrar no
 * descuenta insumos. Las recetas cargadas no se borran.
 *
 * Si el plan no lo incluye (403) o el backend es anterior (404), no se dibuja.
 */
export default function TarjetaInsumos() {
  const { negocio, refrescarFeatures } = useAuth();
  const estado = useApi(() => apiExtras.ajusteConsumo(), []);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");

  const datos = estado.datos;
  if (!datos) return null;

  const cambiar = async (activos: boolean) => {
    setProcesando(true);
    setError("");
    try {
      const nuevo = await apiExtras.cambiarAjusteConsumo(activos);
      estado.setDatos(nuevo);
      // El menú y la cita cambian en el acto, sin volver a entrar.
      const resto = (negocio?.features ?? []).filter((f) => f !== "consumo_servicio");
      refrescarFeatures(nuevo.activos ? [...resto, "consumo_servicio"] : resto);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cambiar el ajuste");
    } finally {
      setProcesando(false);
    }
  };

  return (
    <section className="card p-4 sm:p-5">
      <ErrorMsg>{error}</ErrorMsg>
      <div className={procesando ? "pointer-events-none opacity-60" : undefined}>
        <SiNo
          activo={datos.activos}
          onCambiar={(v) => void cambiar(v)}
          etiqueta="Insumos por servicio"
          detalle="Anotá qué gasta cada servicio (cera, tinte, oxidante): se ve en la cita y se descuenta del stock al cobrar. Si no llevás insumos, dejalo apagado."
        />
      </div>
    </section>
  );
}
