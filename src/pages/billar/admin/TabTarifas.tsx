import { useState } from "react";
import { Input } from "../../../components/ui";
import { useSucursales } from "../../../lib/useSucursales";
import { useAuth } from "../../../store/AuthContext";
import { desbloquearAudio, hablar, zumbido } from "../alertas";
import type { PinesBillar } from "../tipos";
import { BotonB, Nota, Tarjeta } from "../ui";
import { MAX_TIPOS, predefinidosQueFaltan } from "./tiposPredefinidos";
import { MINUTOS_AVISO, type BorradorTarifas, type ErroresTipo } from "./borrador";
import { AyudaAvisos, AyudaPines } from "./ayudas";
import { Casilla, Etiqueta } from "./piezas";
import { TarjetaClub } from "../club/TarjetaClub";
import { TarjetaJornada } from "./TarjetaJornada";
import { TarjetaSalon } from "./TarjetaSalon";
import { TarjetaTipo } from "./TarjetaTipo";

/**
 * Mesas de billar → Tarifas y paquetes (§7.14): un tipo de mesa por tarjeta y,
 * abajo, los ajustes generales (avisos y PIN). En las capturas los avisos y el
 * PIN van acá y no en una tercera pestaña como decía la spec: se siguió la
 * captura.
 *
 * Todo es un borrador que vive en la pantalla (cambiar de pestaña no lo
 * pierde) y se guarda junto con "Guardar cambios".
 *
 * Las tarifas son del negocio entero, no de un local (decisión del dueño: por
 * sucursal queda para después): con 2 o más locales se avisa, porque el
 * selector de arriba hace pensar que lo de esta pestaña es del local elegido.
 */
export function TabTarifas({
  b,
  guardado,
  errores,
  mostrarErrores,
  onCambiar,
  onAgregarTipo,
  onQuitarTipo,
  onClubSucio,
  registrarGuardadoClub,
}: {
  b: BorradorTarifas;
  /** Lo que está guardado: un PIN guardado lo saca sólo el administrador. */
  guardado: BorradorTarifas;
  errores: Record<string, ErroresTipo>;
  mostrarErrores: boolean;
  onCambiar: (b: BorradorTarifas) => void;
  /** `nombre`: el de un predefinido, o el que escribió el dueño en «Otro…». */
  onAgregarTipo: (nombre: string) => void;
  /** Los guardados se borran en el servidor (puede fallar con 409); los nuevos sólo salen del borrador. */
  onQuitarTipo: (id: string) => Promise<void>;
  /** El Club guarda aparte: la página se entera de si tiene cambios y de cómo guardarlos. */
  onClubSucio?: (sucio: boolean) => void;
  registrarGuardadoClub?: (guardar: (() => Promise<string | null>) | null) => void;
}) {
  // La nota es de quien administra el negocio entero: el asignado a un local no
  // ve más que el suyo (PLAN-SUCURSAL-TOTAL §1).
  const { modo } = useSucursales();
  return (
    <div className="space-y-4">
      {modo === "organizacion" && <Nota icono="pin">Las tarifas, los avisos y el PIN valen para todos los locales.</Nota>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {b.tipos.map((t) => (
          <TarjetaTipo
            key={t.id}
            b={t}
            errores={errores[t.id] ?? {}}
            mostrarErrores={mostrarErrores}
            onCambiar={(nuevo) => onCambiar({ ...b, tipos: b.tipos.map((x) => (x.id === t.id ? nuevo : x)) })}
            nuevo={!guardado.tipos.some((x) => x.id === t.id)}
            onQuitar={b.tipos.length > 1 ? () => onQuitarTipo(t.id) : undefined}
          />
        ))}
      </div>
      <AgregarTipo existentes={b.tipos.map((t) => t.id)} onAgregar={onAgregarTipo} />
      <AjustesGenerales b={b} guardado={guardado} onCambiar={onCambiar} />
      <TarjetaJornada b={b} onCambiar={onCambiar} />
      <TarjetaSalon b={b} onCambiar={onCambiar} />
      <TarjetaClub onSucio={onClubSucio} registrarGuardado={registrarGuardadoClub} />
    </div>
  );
}

/**
 * «Agregar tipo de mesa»: los predefinidos que todavía no están y «Otro…»
 * con nombre libre. El tipo entra al borrador con la tarifa VACÍA (la pide el
 * guardado) y se crea en el servidor con «Guardar cambios».
 */
function AgregarTipo({ existentes, onAgregar }: { existentes: string[]; onAgregar: (nombre: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [otro, setOtro] = useState(false);
  const [nombre, setNombre] = useState("");
  if (existentes.length >= MAX_TIPOS) {
    return <Nota tono="gris">Llegaste al máximo de {MAX_TIPOS} tipos.</Nota>;
  }
  const cerrar = () => {
    setAbierto(false);
    setOtro(false);
    setNombre("");
  };
  if (!abierto) {
    return (
      <BotonB icono="plus" onClick={() => setAbierto(true)}>
        Agregar tipo de mesa
      </BotonB>
    );
  }
  const listo = nombre.trim().length >= 2;
  return (
    <Tarjeta icono="plus" titulo="Agregar tipo de mesa">
      <div className="flex flex-wrap gap-2">
        {predefinidosQueFaltan(existentes).map((t) => (
          <BotonB
            key={t.codigo}
            onClick={() => {
              onAgregar(t.nombre);
              cerrar();
            }}
          >
            {t.nombre}
          </BotonB>
        ))}
        <BotonB onClick={() => setOtro(true)} className={otro ? "ring-2 ring-primary" : ""}>
          Otro…
        </BotonB>
      </div>
      {otro && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (!listo) return;
            onAgregar(nombre.trim());
            cerrar();
          }}
        >
          <label className="block min-w-0 flex-1">
            <span className="mb-1 block text-[13px] font-semibold text-texto-2">Nombre del tipo</span>
            <Input
              autoFocus
              value={nombre}
              maxLength={40}
              onChange={(ev) => setNombre(ev.target.value)}
              placeholder="Ej. Tejo"
            />
          </label>
          <BotonB variante="verde" icono="check" type="submit" disabled={!listo}>
            Agregar
          </BotonB>
        </form>
      )}
      <div className="mt-3">
        <BotonB onClick={cerrar}>Cancelar</BotonB>
      </div>
    </Tarjeta>
  );
}

// "Anular una venta" y "Aplicar un descuento" estaban en la maqueta y no
// hacían nada: anular una venta pide PIN siempre en todo el sistema, y el
// billar no tiene descuentos. Un control que no hace nada es peor que no
// tenerlo.
const PIN_SIEMPRE =
  "Piden PIN siempre: anular una venta, corregir la hora de inicio, anular una mesa que ya cobró algo y corregir un pago que saca efectivo de la caja.";

const PINES: { clave: keyof PinesBillar; texto: string; ayuda?: string }[] = [
  {
    clave: "pausar",
    texto: "Pausar una mesa",
    ayuda: "Mientras está en pausa el tiempo no se cobra.",
  },
  { clave: "anularConsumo", texto: "Anular un consumo de una mesa" },
  { clave: "anularMesa", texto: "Anular una mesa abierta" },
];

function AjustesGenerales({
  b,
  guardado,
  onCambiar,
}: {
  b: BorradorTarifas;
  guardado: BorradorTarifas;
  onCambiar: (b: BorradorTarifas) => void;
}) {
  // Sacar un PIN lo hace sólo el administrador (el backend lo rechaza con
  // PIN_SOLO_ADMINISTRADOR desde el 17-oct): el encargado tiene este permiso
  // para las tarifas, y con eso dejaba al cajero anular o pausar sin firma.
  const { usuario } = useAuth();
  const esAdministrador = usuario?.esAdministrador === true;
  const alternar = (min: number) =>
    onCambiar({
      ...b,
      avisos: (b.avisos.includes(min) ? b.avisos.filter((x) => x !== min) : [...b.avisos, min]).sort((x, y) => y - x),
    });

  // Prueba lo que está marcado, aunque todavía no se haya guardado.
  const probar = async () => {
    await desbloquearAudio();
    const dura = b.sonido ? zumbido(5) : 0;
    if (b.voz) hablar("Mesa 5. Le quedan 5 minutos.", dura);
  };

  return (
    <Tarjeta icono="perillas" titulo="Ajustes generales">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          <div>
            <Etiqueta ayuda={<AyudaAvisos />}>Avisos antes del fin del tiempo fijo</Etiqueta>
            <div className="flex flex-wrap gap-2">
              {MINUTOS_AVISO.map((min) => {
                const activo = b.avisos.includes(min);
                return (
                  <button
                    key={min}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => alternar(min)}
                    className={`min-h-10 rounded-full px-4 text-[13px] font-semibold tabular-nums transition-colors ${
                      activo
                        ? "bg-primary-boton text-white"
                        : "bg-white text-texto-2 ring-1 ring-inset ring-borde hover:bg-muted"
                    }`}
                  >
                    {min} min
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-texto-4">
              {b.avisos.length === 0
                ? "Sin avisos antes: sólo avisa cuando se cumple el tiempo."
                : 'Con el primero la mesa pasa a "Por vencer". En cada uno suena un zumbido y una voz dice la mesa y el tiempo que queda.'}
            </p>
          </div>

          <div>
            <Etiqueta>Cómo avisa</Etiqueta>
            <Casilla marcada={b.sonido} onCambiar={(v) => onCambiar({ ...b, sonido: v })}>
              Zumbido
            </Casilla>
            <Casilla marcada={b.voz} onCambiar={(v) => onCambiar({ ...b, voz: v })}>
              Voz: "Mesa 5. Le quedan 5 minutos."
            </Casilla>
            <BotonB icono="bell" className="mt-1" onClick={probar} disabled={!b.sonido && !b.voz}>
              Probar aviso
            </BotonB>
          </div>

          <Nota tono="gris">
            El cajero abre, {b.pin.pausar ? "" : "pausa, "}reanuda, cambia y cierra mesas sin PIN. Lo marcado en
            "Acciones que piden PIN", y lo que lo pide siempre, necesita el de un encargado.
          </Nota>
        </div>

        <div>
          <Etiqueta ayuda={<AyudaPines siempre={PIN_SIEMPRE} />}>Acciones que piden PIN</Etiqueta>
          {PINES.map((p) => (
            <Casilla
              key={p.clave}
              marcada={b.pin[p.clave]}
              // Sólo lo que está GUARDADO: si el encargado lo marcó recién,
              // lo puede desmarcar antes de guardar.
              ayuda={guardado.pin[p.clave] && b.pin[p.clave] && !esAdministrador ? "Sólo el administrador lo saca." : p.ayuda}
              deshabilitada={guardado.pin[p.clave] && b.pin[p.clave] && !esAdministrador}
              onCambiar={(v) => onCambiar({ ...b, pin: { ...b.pin, [p.clave]: v } })}
            >
              {p.texto}
            </Casilla>
          ))}
          <p className="mt-2 text-[12px] text-texto-4">{PIN_SIEMPRE}</p>
        </div>
      </div>
    </Tarjeta>
  );
}
