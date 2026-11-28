import { useState } from "react";
import { Buscador } from "../../../components/filtros";
import { Boton } from "../../../components/ui";
import type { InsumoReceta } from "../../../lib/recetas/tipos";
import { contiene } from "../../../lib/texto";

/**
 * Sumar un insumo: los que tienen su rinde completo y todavía no están en la
 * receta. Uno sin completar aparece apagado, para que se sepa por qué no está.
 * Si falta uno que no existe, «Cargar un insumo nuevo» lleva a Insumos.
 *
 * Lo usan el editor de la receta de un plato y la «Planilla de recetas» (vive
 * aparte para que las dos ofrezcan lo mismo, de la misma forma).
 */
export function Agregar({
  abierto,
  etiqueta,
  opciones,
  cargando,
  onAbrir,
  onCerrar,
  onElegir,
  onCargarNuevo,
}: {
  abierto: boolean;
  etiqueta: string;
  opciones: InsumoReceta[];
  cargando: boolean;
  onAbrir: () => void;
  onCerrar: () => void;
  onElegir: (i: InsumoReceta) => void;
  /** Sin él (no puede abrir Insumos), no se ofrece. */
  onCargarNuevo?: () => void;
}) {
  const [q, setQ] = useState("");
  if (!abierto) {
    return (
      <Boton variante="soft" icono="plus" className="min-h-11" onClick={onAbrir}>
        {etiqueta}
      </Boton>
    );
  }
  const visibles = q.trim() ? opciones.filter((i) => contiene(i.nombre, q)) : opciones;
  return (
    <div className="space-y-2.5 rounded-xl bg-muted p-3">
      <p className="text-[13px] font-semibold text-texto-2">{etiqueta}</p>
      {opciones.length > 8 && <Buscador valor={q} onChange={setQ} placeholder="Buscar un insumo" etiqueta="Buscar un insumo" />}
      {cargando ? (
        <p className="text-[13px] text-texto-3">Trayendo tus insumos…</p>
      ) : visibles.length === 0 ? (
        <p className="text-[13px] text-texto-3">
          {opciones.length === 0
            ? "No queda ningún insumo para sumar. Los nuevos se cargan en Insumos."
            : "Ningún insumo se llama así."}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {visibles.map((i) =>
            i.configurado ? (
              <button
                key={i.id}
                type="button"
                onClick={() => onElegir(i)}
                className="min-h-11 rounded-full bg-primary-50 px-4 text-[13px] font-semibold text-primary-700 hover:bg-primary-100"
              >
                + {i.nombre}
              </button>
            ) : (
              <button
                key={i.id}
                type="button"
                disabled
                className="flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-borde bg-white px-4 text-[13px] text-texto-3"
              >
                {i.nombre}
                <span className="text-[11px] font-semibold text-warning-text">Falta completar</span>
              </button>
            ),
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {onCargarNuevo && (
          <button
            type="button"
            onClick={onCargarNuevo}
            className="min-h-11 rounded-lg px-1 text-[13px] font-semibold text-primary-700 underline-offset-2 hover:underline"
          >
            Cargar un insumo nuevo
          </button>
        )}
        <Boton variante="ghost" className="ml-auto min-h-11" onClick={onCerrar}>
          Listo
        </Boton>
      </div>
    </div>
  );
}
