import type { NombreIcono } from "../../../components/Icon";
import { usePalabras } from "../../../lib/academia/usePalabras";
import { useAuth } from "../../../store/AuthContext";

/** Los lugares de la barra de abajo del docente que su sesión puede ver (ver `NavDocente`). */
export function useItemsDocente() {
  const { puede } = useAuth();
  const p = usePalabras();
  const items: { a: string; label: string; icono: NombreIcono; visible: boolean }[] = [
    { a: "/academia/mis-clases", label: "Mis clases", icono: "calendar", visible: puede("academia_mis_clases") },
    // En la barra va sin el «Mis»: cuatro rótulos no entran enteros en el celular.
    { a: "/academia/mis-alumnos", label: p.Alumnos, icono: "users", visible: puede("academia_mis_alumnos") },
    { a: "/academia/notas", label: "Notas", icono: "edit", visible: puede("academia_notas") },
    { a: "/academia/mi-qr", label: "Mi QR", icono: "qr", visible: puede("academia_mi_qr") },
  ];
  return items.filter((i) => i.visible);
}

/** ¿Se dibuja la barra de abajo del docente? (con menos de dos lugares, no). */
export function useHayNavDocente() {
  return useItemsDocente().length >= 2;
}
