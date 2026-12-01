import { useState } from "react";
import { Boton } from "../../components/ui";
import { fmtMoney, fmtPlata } from "../../lib/format";
import type { OpcionTamano } from "../../lib/pasteleria/tipos";
import { tablaDe } from "../../lib/pasteleria/catalogo";
import type { Producto } from "../../types";
import { Contador, Opcion } from "./piezas";

/**
 * «¿Para cuántas personas?»: el tamaño y cuántas. En la compu vive arriba del
 * carrito; en el celular, en una hoja. Quien lo usa lo monta con
 * `key={producto.id}` para que la elección no pase de una torta a otra.
 */
export default function SelectorTamano({
  producto,
  disponibles,
  onAgregar,
}: {
  producto: Producto;
  /** Cuántas unidades más entran; null = sin tope (una torta no controla stock). */
  disponibles: number | null;
  onAgregar: (opcion: OpcionTamano, cantidad: number) => void;
}) {
  const [elegido, setElegido] = useState<number | null>(null);
  const [cantidad, setCantidad] = useState(1);
  const opciones = tablaDe(producto)?.opciones ?? [];
  // Del catálogo de ahora: si la lista cambió, la elección vieja se cae sola.
  const opcion = opciones.find((o) => o.id === elegido) ?? null;
  const sinLugar = disponibles != null && disponibles <= 0;
  const final = disponibles == null ? cantidad : Math.min(cantidad, disponibles);

  return (
    <div className="space-y-3">
      {producto.descripcion && <p className="text-[13px] text-texto-3">{producto.descripcion}</p>}
      <p className="text-[13px] font-bold text-texto">¿Para cuántas personas?</p>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Tamaños">
        {opciones.map((o) => (
          <Opcion
            key={o.id}
            activa={o.id === elegido}
            onClick={() => setElegido(o.id)}
            className="flex min-h-14 flex-col items-center justify-center px-1.5"
          >
            <span className="text-xs font-medium">{o.etiqueta}</span>
            <span className="text-base font-extrabold">{o.precio == null ? "—" : fmtPlata(o.precio)}</span>
          </Opcion>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-texto-2">Cantidad</span>
        <Contador valor={final} minimo={1} maximo={disponibles} onCambiar={setCantidad} etiqueta={producto.nombre} />
      </div>
      <Boton
        variante="soft"
        className="w-full py-3"
        disabled={!opcion || sinLugar}
        onClick={() => {
          if (!opcion) return;
          onAgregar(opcion, Math.max(final, 1));
          setElegido(null);
          setCantidad(1);
        }}
      >
        {sinLugar
          ? "No queda más"
          : !opcion
            ? "Elegí un tamaño"
            : `Agregar al carrito${opcion.precio == null ? "" : ` · ${fmtMoney(opcion.precio * Math.max(final, 1))}`}`}
      </Boton>
    </div>
  );
}
