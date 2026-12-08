import { useApi } from "../useApi";
import { apiAcademia } from "./apiAcademia";

/**
 * ¿El negocio controla la asistencia de los estudiantes? (dueño, 7-dic). Apagada,
 * no se ofrece pasar lista ni se muestran porcentajes. Mientras no se sabe, como
 * siempre.
 */
export function useControlaAsistencia(): boolean {
  const ajustes = useApi(async () => (await apiAcademia.ajustes()).marcaAsistenciaAlumnos, []);
  return ajustes.datos !== false;
}
