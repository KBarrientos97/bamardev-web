import { useApi } from "../useApi";
import { apiAcademia } from "./apiAcademia";

/**
 * ¿La academia pide fotos? (Ajustes › Inscripción). Apagado, tampoco hay nada
 * que revisar: ni la cola del panel, ni la pestaña de estudiantes, ni los
 * avisos en la inscripción online (3-dic). Mientras no se sabe, como siempre.
 */
export function usePideFotos(): boolean {
  const ajustes = useApi(
    async () => (await apiAcademia.ajustes()).fotosObligatorias,
    [],
  );
  return ajustes.datos !== false;
}
