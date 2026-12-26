import { useState, type ReactNode } from "react";
import { EncabezadoPagina } from "../../components/filtros";
import { Cargando, ErrorMsg, Input, Vacio } from "../../components/ui";
import { useSucursalAgenda } from "../../lib/agenda/useSucursalAgenda";
import { apiJaulas, type EstadiaDelHistorial } from "../../lib/jaulas/apiJaulas";
import { horaDe, hoyLocal, textoDuracion, textoTamanoMascota } from "../../lib/jaulas/jaulas";
import { useApi } from "../../lib/useApi";
import { ChipEstado, IconoMascota, PestanasJaulas, SelectorSucursal } from "./piezas";

/**
 * El historial de las jaulas: quién estuvo en qué jaula un día, cuándo entró,
 * cuándo la retiraron y quién hizo cada cosa. Sirve para responder «¿a qué
 * hora se fue el perro de la señora?» y para ver cuánto esperan las mascotas.
 * Lista las que ENTRARON ese día (por defecto, hoy).
 */
export default function HistorialJaulas() {
  const suc = useSucursalAgenda();
  if (!suc.listo) return <Cargando />;
  return (
    <ListaHistorial
      sucursalId={suc.sucursalId}
      selector={
        suc.elegir ? (
          <SelectorSucursal sucursales={suc.sucursales} valor={suc.sucursalId} onCambiar={suc.setSucursalId} />
        ) : null
      }
    />
  );
}

function ListaHistorial({ sucursalId, selector }: { sucursalId: number | null; selector: ReactNode }) {
  const [fecha, setFecha] = useState(hoyLocal);
  const historial = useApi(() => apiJaulas.historial(fecha, sucursalId), [fecha, sucursalId], {
    clave: `${fecha}:${sucursalId ?? ""}`,
  });
  const datos = historial.datos;
  const esHoy = fecha === hoyLocal();

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <EncabezadoPagina
        titulo="Historial de las jaulas"
        subtitulo={datos ? `${datos.sucursal.nombre} · las que entraron ${esHoy ? "hoy" : "ese día"}` : undefined}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PestanasJaulas />
        <div className="flex flex-wrap items-center gap-2">
          {selector}
          <div className="w-44">
            <Input
              type="date"
              value={fecha}
              max={hoyLocal()}
              onChange={(e) => e.target.value && setFecha(e.target.value)}
              aria-label="Fecha"
            />
          </div>
        </div>
      </div>

      <ErrorMsg onReintentar={historial.recargar}>{historial.error}</ErrorMsg>
      {!datos ? (
        historial.cargando && <Cargando />
      ) : datos.estadias.length === 0 ? (
        <div className="card">
          <Vacio icono="jaula" titulo={esHoy ? "Hoy no entró ninguna mascota" : "Ese día no entró ninguna mascota"} />
        </div>
      ) : (
        <ul className="divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-white">
          {datos.estadias.map((e) => (
            <FilaHistorial key={e.id} estadia={e} />
          ))}
        </ul>
      )}
    </div>
  );
}

function FilaHistorial({ estadia: e }: { estadia: EstadiaDelHistorial }) {
  const quien = [
    e.ingresadaPor ? `Ingresó: ${e.ingresadaPor}` : null,
    e.retiradaPor ? `Retiró: ${e.retiradaPor}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li data-estadia={e.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <IconoMascota especie={e.mascota.especie} chico />
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold text-texto">
            {e.mascota.nombre} <span className="font-normal text-texto-3">· {e.cliente.nombre}</span>
          </p>
          <p className="truncate text-[12px] text-texto-3">
            {e.jaula.nombre} · {textoTamanoMascota(e.mascota.tamano)}
            {quien ? ` · ${quien}` : ""}
          </p>
          {e.notas && <p className="truncate text-[12px] text-texto-2">Nota: {e.notas}</p>}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-texto-2 sm:justify-end">
        <span>
          Entró <strong className="text-texto">{horaDe(e.ingresoEn)}</strong>
        </span>
        <span>
          {e.retiradoEn != null ? (
            <>
              Salió <strong className="text-texto">{horaDe(e.retiradoEn)}</strong>
            </>
          ) : (
            "Sigue en la jaula"
          )}
        </span>
        <span className="text-texto-3">{textoDuracion(e.minutos)}</span>
        <ChipEstado estado={e.estado} />
      </div>
    </li>
  );
}
