import { useState } from "react";
import { Buscador } from "../../../components/filtros";
import { Boton } from "../../../components/ui";
import type { InsumoReceta } from "../../../lib/recetas/tipos";
import { contiene } from "../../../lib/texto";
import { textoEnSuUnidad } from "./textos";

/**
 * Sumar un insumo: los que todavía no están en la receta. Uno con su rinde
 * completo entra por porciones; uno sin rinde entra igual, medido en su unidad
 * exacta, con la pastilla gris que lo dice («En gramos», «En ml», «En
 * unidades»; 29-nov). Donde sólo valen porciones (las presas de la planilla),
 * `soloConRinde`: el que no tiene rinde aparece apagado, para que se sepa por
 * qué no está. Si falta uno que no existe, «Cargar un insumo nuevo» lleva a
 * Insumos. Un preparado (lo que la cocina deja listo, con «Preparaciones y
 * producción» prendido) lleva la pastilla «Preparado».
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
  soloConRinde = false,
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
  /** Sólo entran los que tienen su rinde completo (lo que va siempre en porciones, como las presas). */
  soloConRinde?: boolean;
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
            i.configurado || !soloConRinde ? (
              <button
                key={i.id}
                type="button"
                onClick={() => onElegir(i)}
                className="flex min-h-11 max-w-full items-center gap-1.5 rounded-full bg-primary-50 px-4 text-left text-[13px] font-semibold text-primary-700 hover:bg-primary-100"
              >
                <span className="min-w-0 break-words">+ {i.nombre}</span>
                {i.sePrepara === true && (
                  <>
                    {" "}
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-primary-100 px-1.5 py-px text-[11px] font-semibold text-primary-700">
                      Preparado
                    </span>
                  </>
                )}
                {!i.configurado && (
                  <>
                    {/* El espacio es para el lector de pantalla («+ Comino En gramos»): en la fila flexible no se ve. */}{" "}
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-px text-[11px] font-semibold text-texto-3">
                      {textoEnSuUnidad(i)}
                    </span>
                  </>
                )}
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
