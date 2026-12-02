import { useNavigate } from "react-router-dom";
import { Boton } from "../../components/ui";
import type { TamanosDeProducto } from "../../lib/pasteleria/tipos";
import { useAuth } from "../../store/AuthContext";

/**
 * En la ficha de un artículo que se vende por tamaños: ocupa el lugar del campo
 * precio, que ahí no cambia nada, y lleva a la lista que sí lo manda.
 */
export default function PrecioPorTamano({ tabla }: { tabla: TamanosDeProducto }) {
  const { puede } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="space-y-2 rounded-xl bg-primary-50 px-3.5 py-3 text-[13px] text-texto-2 sm:col-span-2">
      <p className="font-bold text-texto">Se vende por tamaños</p>
      <p>
        El precio de cada tamaño sale de la lista «{tabla.nombre}», por eso aquí no se escribe.
      </p>
      {puede("precios_tamano") && (
        <>
          <Boton
            type="button"
            variante="ghost"
            icono="tag"
            className="w-full"
            onClick={() => navigate("/inventario/precios-por-tamano", { state: { tablaId: tabla.tablaId } })}
          >
            Ir a Precios por tamaño
          </Boton>
          <p className="text-xs text-texto-3">Si cambiaste algo en esta ficha, guárdalo antes.</p>
        </>
      )}
    </div>
  );
}
