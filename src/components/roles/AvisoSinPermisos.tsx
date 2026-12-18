import { Icon } from "../Icon";
import { AVISO_ROL_SIN_PERMISOS, AVISO_ROL_SOLO_MARCA } from "../../lib/roles";
import { useAuth } from "../../store/AuthContext";

/**
 * Un rol sin permisos (un cargo descriptivo, "Ayudante") deja entrar a la
 * persona a una pantalla vacía y le ocupa un lugar del cupo (QA R1 W-10). No
 * se prohíbe —puede ser a propósito—, pero se avisa antes de crear la cuenta
 * (Usuarios › Nuevo, Personal › Darle acceso).
 *
 * Con el marcado de asistencia prendido (17-dic-2026) no es una pantalla
 * vacía: entra directo a marcar. Es el rol «Empleado», a propósito.
 */
export default function AvisoSinPermisos() {
  const { puede } = useAuth();
  const soloMarca = puede("marcar");
  return (
    <p
      role="status"
      className="mt-2 flex items-start gap-2 rounded-xl bg-warning-bg px-3 py-2 text-xs text-warning-text"
    >
      <Icon name="alert" size={15} className="mt-px shrink-0" />
      <span>{soloMarca ? AVISO_ROL_SOLO_MARCA : AVISO_ROL_SIN_PERMISOS}</span>
    </p>
  );
}
