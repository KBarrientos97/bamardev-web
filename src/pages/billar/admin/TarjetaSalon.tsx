import { Casilla, CampoSufijo, ErrorCampo, Etiqueta } from "./piezas";
import { Nota, Tarjeta } from "../ui";
import type { BorradorTarifas } from "./borrador";
import { horasDeAviso, HORAS_MAX, HORAS_MIN } from "./salon.datos";

/**
 * Mesas de billar → Tarifas: los dos ajustes del salón que no son tarifa.
 *
 * - Mantenimiento: cada cuántas horas de juego una mesa pide que le cambien el
 *   paño, las bolas o las puntas. Vacío = sin aviso (apagado de fábrica: un
 *   aviso que nadie pidió es ruido).
 * - «Mirá tu cuenta»: que el cliente vea su tiempo y su cuenta escaneando el
 *   QR de la mesa. Prendido de fábrica (Kevin, 17-dic): sólo se ve la mesa a la
 *   que se le generó el QR, y el que no lo quiera lo apaga acá.
 *
 * Van en el mismo borrador que el resto de Tarifas y se guardan con «Guardar
 * cambios».
 */
export function TarjetaSalon({ b, onCambiar }: { b: BorradorTarifas; onCambiar: (b: BorradorTarifas) => void }) {
  const validacion = horasDeAviso(b.mantenimientoHoras);
  const errorHoras = "error" in validacion ? validacion.error : undefined;
  return (
    <Tarjeta icono="perillas" titulo="Mantenimiento y «Mirá tu cuenta»">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <Etiqueta opcional>Avisar mantenimiento cada</Etiqueta>
          <CampoSufijo
            className="max-w-[12rem]"
            etiqueta="Horas de juego entre mantenimientos"
            sufijo="horas"
            valor={b.mantenimientoHoras}
            error={errorHoras}
            onCambiar={(t) => onCambiar({ ...b, mantenimientoHoras: t.replace(/\D/g, "").slice(0, 5) })}
          />
          <ErrorCampo>{errorHoras}</ErrorCampo>
          <p className="mt-1.5 text-xs text-texto-4">
            Cuando una mesa llega a esas horas de juego (de {HORAS_MIN} a {HORAS_MAX}), Mesas de billar la marca con
            «Le toca mantenimiento». Vacío: no avisa. Las horas se cuentan desde el último mantenimiento que registres.
          </p>
        </div>
        <div>
          <Etiqueta>Mirá tu cuenta</Etiqueta>
          <Casilla marcada={b.cuentaPublica} onCambiar={(v) => onCambiar({ ...b, cuentaPublica: v })}>
            Mirá tu cuenta: el cliente escanea el QR de la mesa y ve su tiempo y su cuenta
          </Casilla>
          <div className="mt-2">
            <Nota tono="gris">
              Muestra el tiempo, los consumos, lo pagado y lo que falta. <b>Nunca</b> el nombre del cliente, la
              garantía ni las notas. El QR de cada mesa se genera en la pestaña Mesas.
            </Nota>
          </div>
        </div>
      </div>
    </Tarjeta>
  );
}
