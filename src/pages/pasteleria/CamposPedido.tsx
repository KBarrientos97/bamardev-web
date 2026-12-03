import { useId, type ReactNode } from "react";
import { Campo, Input } from "../../components/ui";
import { diaYNumero, fechaLarga, mesYAnio, tiraDeDias } from "../../lib/pasteleria/fechas";
import { esOtraFecha, type BorradorPedido } from "../../lib/pasteleria/reglas";
import { Aviso, Opcion } from "./piezas";

/**
 * Los datos del pedido: los mismos campos al tomarlo y al editarlo. Los días
 * son los de Bolivia que manda el servidor (`hoy`, `primeraFecha`); antes de la
 * primera fecha sólo se entrega con «Otra fecha».
 */
export default function CamposPedido({
  datos,
  onCambiar,
  hoy,
  primeraFecha,
  children,
}: {
  datos: BorradorPedido;
  onCambiar: (cambios: Partial<BorradorPedido>) => void;
  hoy: string;
  primeraFecha: string;
  /** Lo que sigue al tema: las fotos al tomarlo, los productos al editarlo. */
  children?: ReactNode;
}) {
  const idFecha = useId();
  const dias = tiraDeDias(hoy, primeraFecha, datos.fecha || null);
  const urgente = esOtraFecha(datos.fecha, primeraFecha);

  // En la compu, dos columnas: a la izquierda quién y cuándo, a la derecha qué
  // lleva la torta. En una sola, como en el celular, había que scrollear mucho
  // en una laptop (3-dic).
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-8">
      <div className="min-w-0 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Cliente">
          <Input
            value={datos.cliente}
            onChange={(e) => onCambiar({ cliente: e.target.value })}
            maxLength={80}
            autoComplete="off"
          />
        </Campo>
        <Campo label="Celular">
          <Input
            value={datos.telefono}
            onChange={(e) => onCambiar({ telefono: e.target.value })}
            inputMode="tel"
            maxLength={30}
            placeholder="7XXXXXXX"
            autoComplete="off"
          />
        </Campo>
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-[13px] font-semibold text-texto-2">Fecha de entrega</legend>
        <p className="text-xs font-semibold text-texto-3">{mesYAnio(datos.fecha || primeraFecha)}</p>
        <div className="grid grid-cols-6 gap-1.5">
          {dias.map((d) => (
            <Opcion
              key={d.iso}
              activa={d.elegido}
              disabled={!d.elegible}
              onClick={() => onCambiar({ fecha: d.iso })}
              className="flex flex-col items-center px-1"
            >
              <span className="text-[11px] font-medium">{d.nombre}</span>
              <span className="text-base font-extrabold">{d.numero}</span>
            </Opcion>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Sin días de anticipación la primera fecha es hoy: no hay nada que avisar. */}
          <span className="text-xs text-texto-3">
            {primeraFecha > hoy && `Primera fecha posible: ${diaYNumero(primeraFecha)}`}
          </span>
          <label htmlFor={idFecha} className="flex items-center gap-2 text-[13px] font-semibold text-texto-2">
            Otra fecha
            <input
              id={idFecha}
              type="date"
              min={hoy}
              value={datos.fecha}
              onChange={(e) => onCambiar({ fecha: e.target.value })}
              className="rounded-xl border border-borde bg-white px-3 py-2 text-sm text-texto outline-none focus:border-primary focus:ring-2 focus:ring-primary-100"
            />
          </label>
        </div>
        {datos.fecha &&
          (urgente ? (
            <Aviso>Entrega el {fechaLarga(datos.fecha)}: antes de los días de anticipación.</Aviso>
          ) : (
            <p className="text-[13px] font-semibold text-primary-700">Entrega el {fechaLarga(datos.fecha)}.</p>
          ))}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Hora">
          <Input type="time" value={datos.hora} onChange={(e) => onCambiar({ hora: e.target.value })} />
        </Campo>
        <div>
          <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">Entrega</span>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Entrega">
            <Opcion activa={datos.tipoEntrega === "RECOGE"} onClick={() => onCambiar({ tipoEntrega: "RECOGE" })}>
              Recoge
            </Opcion>
            <Opcion activa={datos.tipoEntrega === "ENVIO"} onClick={() => onCambiar({ tipoEntrega: "ENVIO" })}>
              Envío
            </Opcion>
          </div>
        </div>
      </div>

      {datos.tipoEntrega === "ENVIO" && (
        <Campo label="Dirección de envío" hint="Si el envío se cobra, agregalo como extra.">
          <Input value={datos.direccion} onChange={(e) => onCambiar({ direccion: e.target.value })} maxLength={200} />
        </Campo>
      )}
      </div>

      <div className="min-w-0 space-y-4">
      <Campo label="Nombre o dedicatoria en la torta">
        <Input
          value={datos.dedicatoria}
          onChange={(e) => onCambiar({ dedicatoria: e.target.value })}
          maxLength={120}
          placeholder="Felicidades Sofía"
        />
      </Campo>
      <Campo label="Tema y detalles">
        <textarea
          value={datos.tema}
          onChange={(e) => onCambiar({ tema: e.target.value })}
          maxLength={500}
          rows={3}
          placeholder="Abejitas, colores amarillo y rosa"
          className="w-full rounded-xl border border-borde bg-white px-3.5 py-2.5 text-sm text-texto outline-none transition-colors placeholder:text-texto-4 focus:border-primary focus:ring-2 focus:ring-primary-100"
        />
      </Campo>
      {children}
      </div>
    </div>
  );
}
