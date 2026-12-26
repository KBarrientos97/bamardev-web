import { NavLink } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Campo, Input, Select } from "../../components/ui";
import type { Especie, EstadoEstadia, Tamano } from "../../lib/jaulas/apiJaulas";
import {
  claseChipEstado,
  entraEn,
  ESPECIES,
  iconoEspecie,
  TAMANOS,
  textoEspecie,
  textoEstado,
  textoTamanoJaula,
  textoTamanoMascota,
  type FormMascota,
} from "../../lib/jaulas/jaulas";

/** Las piezas que comparten el tablero, el historial, el ingreso y la ficha. */

/** El perro o el gato, en un círculo: se distingue de un vistazo quién es quién. */
export function IconoMascota({ especie, chico = false }: { especie: Especie | string; chico?: boolean }) {
  return (
    <span
      title={textoEspecie(especie)}
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-700 ${
        chico ? "h-7 w-7" : "h-9 w-9"
      }`}
    >
      <Icon name={iconoEspecie(especie)} size={chico ? 16 : 20} />
      <span className="sr-only">{textoEspecie(especie)}</span>
    </span>
  );
}

export function ChipEstado({ estado }: { estado: EstadoEstadia | string }) {
  return (
    <span className={`inline-flex rounded-lg px-2 py-0.5 text-[12px] font-semibold ${claseChipEstado(estado)}`}>
      {textoEstado(estado)}
    </span>
  );
}

/** «Tablero» y «Historial»: las dos miradas de las jaulas, con el mismo permiso. */
export function PestanasJaulas() {
  const clase = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
      isActive ? "bg-white text-texto shadow-sm" : "text-texto-3 hover:text-texto"
    }`;
  return (
    <nav aria-label="Jaulas" className="inline-flex gap-1 rounded-xl bg-slate-100 p-1">
      <NavLink to="/jaulas" end className={clase}>
        Ahora
      </NavLink>
      <NavLink to="/jaulas/historial" className={clase}>
        Historial
      </NavLink>
    </nav>
  );
}

/** El selector de sucursal de las jaulas: sólo para quien es de toda la organización y hay más de una. */
export function SelectorSucursal({
  sucursales,
  valor,
  onCambiar,
}: {
  sucursales: { id: number; nombre: string }[];
  valor: number | null;
  onCambiar: (id: number) => void;
}) {
  return (
    <div className="w-52">
      <Select
        aria-label="Sucursal"
        value={valor == null ? "" : String(valor)}
        onChange={(e) => onCambiar(Number(e.target.value))}
      >
        {sucursales.map((s) => (
          <option key={s.id} value={s.id}>
            {s.nombre}
          </option>
        ))}
      </Select>
    </div>
  );
}

/**
 * Elegir una jaula libre: una grilla de botones del tamaño de un dedo. La
 * sugerida va marcada; las que le quedan chicas se pueden elegir igual (el
 * backend avisa y ofrece «Meter igual»), pero lo dicen antes de tocarlas.
 */
export function SelectorJaula({
  jaulas,
  elegida,
  onElegir,
  tamanoMascota,
  sugerida,
}: {
  jaulas: { id: number; nombre: string; tamano: Tamano }[];
  elegida: number | null;
  onElegir: (id: number) => void;
  tamanoMascota?: Tamano;
  sugerida?: number | null;
}) {
  if (jaulas.length === 0) {
    return (
      <p className="rounded-xl bg-warning-bg px-3.5 py-2.5 text-[13px] text-warning-text">
        No hay jaulas libres en este momento.
      </p>
    );
  }
  return (
    <div role="radiogroup" aria-label="Jaula" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {jaulas.map((j) => {
        const activa = elegida === j.id;
        const chica = tamanoMascota ? !entraEn(tamanoMascota, j.tamano) : false;
        return (
          <button
            key={j.id}
            type="button"
            role="radio"
            aria-checked={activa}
            onClick={() => onElegir(j.id)}
            className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
              activa ? "border-primary bg-primary-50" : "border-borde bg-white hover:bg-muted"
            }`}
          >
            <span className={`block text-[14px] font-semibold ${activa ? "text-primary-700" : "text-texto"}`}>{j.nombre}</span>
            <span className="block text-[12px] text-texto-3">{textoTamanoJaula(j.tamano)}</span>
            {sugerida === j.id && <span className="mt-0.5 block text-[11px] font-bold uppercase text-primary-700">Sugerida</span>}
            {chica && <span className="mt-0.5 block text-[11px] font-semibold text-warning-text">Le queda chica</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Los datos de una mascota: nombre, perro o gato, tamaño, raza y notas. */
export function CamposMascota({ form, onCambio }: { form: FormMascota; onCambio: (f: FormMascota) => void }) {
  const poner = <K extends keyof FormMascota>(k: K, v: FormMascota[K]) => onCambio({ ...form, [k]: v });
  return (
    <div className="space-y-3">
      <Campo label="Nombre de la mascota">
        <Input value={form.nombre} maxLength={60} onChange={(e) => poner("nombre", e.target.value)} autoFocus />
      </Campo>
      <div>
        <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">¿Perro o gato?</span>
        <div role="radiogroup" aria-label="¿Perro o gato?" className="flex gap-2">
          {ESPECIES.map((e) => (
            <button
              key={e}
              type="button"
              role="radio"
              aria-checked={form.especie === e}
              onClick={() => poner("especie", e)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                form.especie === e ? "border-primary bg-primary-50 text-primary-700" : "border-borde bg-white text-texto-2 hover:bg-muted"
              }`}
            >
              <Icon name={iconoEspecie(e)} size={18} />
              {textoEspecie(e)}
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className="mb-1.5 block text-[13px] font-semibold text-texto-2">Tamaño</span>
        <div role="radiogroup" aria-label="Tamaño" className="flex gap-2">
          {TAMANOS.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={form.tamano === t}
              onClick={() => poner("tamano", t)}
              className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                form.tamano === t ? "border-primary bg-primary-50 text-primary-700" : "border-borde bg-white text-texto-2 hover:bg-muted"
              }`}
            >
              {textoTamanoMascota(t)}
            </button>
          ))}
        </div>
      </div>
      <Campo label="Raza (opcional)">
        <Input value={form.raza} maxLength={60} onChange={(e) => poner("raza", e.target.value)} placeholder="Caniche, mestizo, siamés…" />
      </Campo>
      <Campo label="Notas (opcional)" hint="Lo que hay que saber al atenderla: «muerde», «le tiene miedo al secador».">
        <Input value={form.notas} maxLength={300} onChange={(e) => poner("notas", e.target.value)} />
      </Campo>
    </div>
  );
}
