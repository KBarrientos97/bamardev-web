import { useLocation, useNavigate } from "react-router-dom";
import { Boton } from "../../components/ui";
import { useAuth } from "../../store/AuthContext";

const RUTA_PRECIOS = "/inventario/precios-por-tamano";

/**
 * La franja de arriba en las pantallas de Inventario de la pastelería: volver a
 * vender y llegar a los precios sin abrir el menú, que en el celular está
 * escondido. Cada botón sale sólo a quien puede entrar a esa pantalla.
 */
export default function AccesosInventario() {
  const { puede } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const vender = puede("pos");
  const precios = puede("precios_tamano") && pathname !== RUTA_PRECIOS;
  if (!vender && !precios) return null;
  return (
    <nav
      aria-label="Accesos rápidos"
      className="flex flex-wrap items-center gap-2 border-b border-borde bg-white px-4 py-2 print:hidden"
    >
      {vender && (
        <Boton icono="cart" onClick={() => navigate("/pos")}>
          Vender
        </Boton>
      )}
      {precios && (
        <Boton variante="ghost" icono="tag" onClick={() => navigate(RUTA_PRECIOS)}>
          Precios por tamaño
        </Boton>
      )}
    </nav>
  );
}
