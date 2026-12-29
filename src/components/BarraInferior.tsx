import { NavLink } from "react-router-dom";
import { Icon } from "./Icon";

/**
 * La barra de abajo del celular en los salones (12-dic): lo de todo el día a un
 * toque del pulgar. «Más» abre el menú de siempre. No sale en el punto de
 * venta, que ya tiene su propia barra con el carrito.
 */
export default function BarraInferior({
  puede,
  onMas,
}: {
  puede: (seccion: "agenda" | "pos" | "clientes") => boolean;
  onMas: () => void;
}) {
  const clases = "flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[11px]";
  const destino = (a: string, texto: string, icono: string) => (
    <NavLink
      to={a}
      className={({ isActive }) => `${clases} ${isActive ? "font-bold text-primary-700" : "text-texto-3"}`}
    >
      <Icon name={icono} size={21} />
      {texto}
    </NavLink>
  );
  return (
    <nav aria-label="Accesos rápidos" className="flex shrink-0 border-t border-borde bg-white sm:hidden print:hidden">
      {puede("agenda") && destino("/agenda", "Agenda", "calendar")}
      {puede("agenda") && destino("/reservas", "Reservas", "lista")}
      {puede("pos") && destino("/pos", "Cobrar", "cart")}
      {puede("clientes") && destino("/clientes", "Clientes", "userHeart")}
      <button type="button" onClick={onMas} className={`${clases} text-texto-3`}>
        <Icon name="menu" size={21} />
        Más
      </button>
    </nav>
  );
}
