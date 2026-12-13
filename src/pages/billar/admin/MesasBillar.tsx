import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AvisoOk, Cargando, ErrorMsg, useAviso } from "../../../components/ui";
import { useCoincideMedia } from "../../../lib/useCoincideMedia";
import { useSucursales } from "../../../lib/useSucursales";
import { useAuth } from "../../../store/AuthContext";
import { billar, leerBillar, usarNegocio, useBillar } from "../store";
import type { TipoMesa } from "../tipos";
import { BotonB, Nota, SelectorSucursal } from "../ui";
import { borradorTarifas, erroresTipo, tipoDeBorrador, type BorradorTarifas, type BorradorTipo } from "./borrador";
import { codigoDeNombre } from "./tiposPredefinidos";
import { horasDeAviso } from "./salon.datos";
import { FormMesa } from "./FormMesa";
import { Pestanas, type Pestana } from "./piezas";
import { TabMesas } from "./TabMesas";
import { TabPersonal } from "./TabPersonal";
import { TabTarifas } from "./TabTarifas";
import { TarjetaPantallaSalon } from "./TarjetaPantallaSalon";

/**
 * Mesas de billar (§7.14), del administrador: las mesas y sus tarifas,
 * paquetes, promociones, avisos y PIN. Todo es del backend
 * (`/billar/admin/...`): las mesas, también las guardadas sin usar, se traen
 * al entrar; las tarifas y los ajustes son los del negocio, no los que este
 * equipo haya tocado en la campana del tablero.
 */
export default function MesasBillar() {
  const e = useBillar();
  const { negocio } = useAuth();
  // Quien sólo administra no sondea el tablero: sin esto no se enteraba de la
  // sucursal que este equipo tenía elegida.
  usarNegocio(negocio?.alias);
  useEffect(() => {
    void billar.cargarAdmin();
  }, []);
  if (!e.admin.cargado) {
    return e.admin.error ? (
      <div className="p-6">
        <ErrorMsg onReintentar={() => void billar.cargarAdmin()}>{e.admin.error}</ErrorMsg>
      </div>
    ) : (
      <Cargando texto="Cargando las mesas…" />
    );
  }
  return <MesasBillarCargadas />;
}

/** La pantalla, con las mesas y las tarifas ya traídas: el borrador arranca de lo guardado. */
function MesasBillarCargadas() {
  const e = useBillar();
  const { usuario } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab");
  const pestana: Pestana = tab === "tarifas" ? "tarifas" : tab === "personal" ? "personal" : "mesas";
  const ancha = useCoincideMedia("(min-width: 1024px)");
  const [aviso, setAviso] = useAviso();

  // El formulario de la mesa: null = cerrado; "nueva" o el número que se edita.
  const [form, setForm] = useState<"nueva" | number | null>(null);
  // Cambia con cada apertura: el formulario arranca de cero aunque sea la misma mesa.
  const [vez, setVez] = useState(0);
  const abrirForm = (f: "nueva" | number) => {
    setForm(f);
    setVez((v) => v + 1);
  };

  // Tarifas: el borrador y la última versión guardada, para saber si hay cambios.
  const [guardado, setGuardado] = useState(() => borradorTarifas(e.tipos, e.ajustesNegocio));
  const [guardando, setGuardando] = useState(false);
  const [errorTarifas, setErrorTarifas] = useState("");
  const [borrador, setBorrador] = useState<BorradorTarifas>(guardado);
  const [intento, setIntento] = useState(false);
  const sinGuardar = JSON.stringify(borrador) !== JSON.stringify(guardado);
  // El Club guarda aparte (su propia tarjeta), pero «Guardar cambios» también lo
  // guarda: el probador (12-dic) prendió el club, tocó «Guardar cambios» y lo
  // perdió sin aviso. La tarjeta avisa si tiene cambios y entrega su guardado.
  const [clubSucio, setClubSucio] = useState(false);
  const guardarClub = useRef<(() => Promise<string | null>) | null>(null);
  const registrarGuardadoClub = useCallback((fn: (() => Promise<string | null>) | null) => {
    guardarClub.current = fn;
    // Sin tarjeta (se cambió de pestaña) no queda nada del club por guardar.
    if (!fn) setClubSucio(false);
  }, []);
  const hayCambios = sinGuardar || clubSucio;
  const errores = useMemo(
    () => Object.fromEntries(borrador.tipos.map((t) => [t.id, erroresTipo(t)])),
    [borrador],
  );
  const hayErrores =
    Object.values(errores).some((x) => Object.keys(x).length > 0) || !horasDeAviso(borrador.mantenimientoHoras).ok;

  // Si se va de la página con cambios sin guardar, el navegador pregunta.
  useEffect(() => {
    if (!hayCambios) return;
    const avisar = (ev: BeforeUnloadEvent) => ev.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [hayCambios]);

  const irA = (p: Pestana) =>
    setParams(
      (x) => {
        const n = new URLSearchParams(x);
        if (p === "mesas") n.delete("tab");
        else n.set("tab", p);
        return n;
      },
      { replace: true },
    );

  // Un tipo nuevo entra al borrador con la tarifa vacía: es lo único que el dueño
  // tiene que poner, y `erroresTipo` no deja guardar sin ella.
  const agregarTipo = (nombre: string) => {
    const nuevo: BorradorTipo = {
      id: codigoDeNombre(nombre, borrador.tipos.map((t) => t.id)),
      nombre,
      tarifa: "",
      fraccion: 15,
      minimo: "30",
      tolerancia: "3",
      paquetes: [],
      promos: [],
    };
    setBorrador({ ...borrador, tipos: [...borrador.tipos, nuevo] });
  };

  const quitarTipo = async (id: string) => {
    setErrorTarifas("");
    // Uno que todavía no se guardó no existe en el servidor: sólo sale del borrador.
    if (guardado.tipos.some((t) => t.id === id)) {
      const error = await billar.eliminarTipo(id);
      if (error) return setErrorTarifas(error);
      // Sale también de lo guardado, así lo demás que se venía editando no se pierde.
      setGuardado((g) => ({ ...g, tipos: g.tipos.filter((t) => t.id !== id) }));
    }
    setBorrador((b) => ({ ...b, tipos: b.tipos.filter((t) => t.id !== id) }));
  };

  const guardar = async () => {
    if (guardando) return;
    if (sinGuardar) {
      setIntento(true);
      if (hayErrores) return;
      const tipos: Record<string, TipoMesa> = {};
      for (const t of borrador.tipos) tipos[t.id] = tipoDeBorrador(t)!;
      const avisoHoras = horasDeAviso(borrador.mantenimientoHoras);
      const ajustes = {
        avisos: borrador.avisos,
        sonido: borrador.sonido,
        voz: borrador.voz,
        pin: borrador.pin,
        horaCorteMin: borrador.horaCorteMin,
        mantenimientoHoras: avisoHoras.ok ? avisoHoras.horas : null,
        cuentaPublica: borrador.cuentaPublica,
      };
      setGuardando(true);
      setErrorTarifas("");
      const error = await billar.guardarTarifas(tipos, ajustes);
      if (error) {
        setGuardando(false);
        return setErrorTarifas(error);
      }
      // Lo que quedó guardado de verdad (el backend ordena los avisos y los paquetes).
      const ahora = leerBillar();
      const nuevo = borradorTarifas(ahora.tipos, ahora.ajustesNegocio);
      setGuardado(nuevo);
      setBorrador(nuevo);
      setIntento(false);
    }
    // Después de las tarifas, lo del Club. Si falla, las tarifas ya quedaron
    // guardadas: el error dice que lo que falta es el club.
    if (clubSucio && guardarClub.current) {
      setGuardando(true);
      setErrorTarifas("");
      const errorClub = await guardarClub.current();
      if (errorClub) {
        setGuardando(false);
        return setErrorTarifas(sinGuardar ? `Las tarifas se guardaron, pero el club no: ${errorClub}` : errorClub);
      }
    }
    setGuardando(false);
    setAviso(
      sinGuardar
        ? "Cambios guardados. Las mesas en juego siguen con la tarifa con que se abrieron."
        : "Cambios del club guardados.",
    );
  };

  // Las mesas son de un local; las tarifas, del negocio entero. El dueño con
  // varios locales elige de cuál son las mesas que ve y crea (la misma
  // elección que el tablero: si administra Norte, el tablero le muestra Norte).
  // Sin elegir, la principal, que es lo que trae el backend.
  const suc = useSucursales();
  const elegida = billar.sucursalElegida() ?? suc.sugerida?.id ?? null;
  const sucursal = suc.elegir
    ? (suc.sucursales.find((s) => s.id === elegida)?.nombre ?? "")
    : (usuario?.sucursal ?? "Principal");
  const panel =
    form !== null ? (
      <FormMesa
        key={vez}
        mesaId={form === "nueva" ? null : form}
        sucursal={suc.hayVarias ? sucursal : undefined}
        onCerrar={() => setForm(null)}
        onListo={(m) => {
          setForm(null);
          setAviso(m);
        }}
      />
    ) : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 border-b border-borde bg-white px-4 py-3 sm:px-6">
        <div className="min-w-[12rem] flex-1">
          <h1 className="flex items-center gap-2 text-xl font-bold leading-tight text-texto">
            Mesas de billar
            {suc.elegir && (
              <SelectorSucursal
                valor={elegida}
                sucursales={suc.sucursales}
                onElegir={(id) => {
                  // El formulario abierto es de una mesa del local de antes.
                  setForm(null);
                  billar.elegirSucursal(id);
                  void billar.cargarAdmin();
                }}
              />
            )}
          </h1>
          <p className="mt-0.5 text-[13px] text-texto-3">
            {e.admin.mesas.length} {e.admin.mesas.length === 1 ? "mesa" : "mesas"} en {sucursal}
          </p>
        </div>
        <BotonB variante="verde" icono="plus" onClick={() => abrirForm("nueva")}>
          Nueva mesa
        </BotonB>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-5xl space-y-4 px-4 py-4 sm:px-6 sm:py-5">
            <Pestanas valor={pestana} onCambiar={irA} sinGuardar={hayCambios} />
            <AvisoOk>{aviso}</AvisoOk>
            {pestana === "mesas" ? (
              <>
                <TabMesas e={e} editando={typeof form === "number" ? form : null} onEditar={abrirForm} />
                {/* Acá y no en Tarifas: la TV muestra las mesas de ESTE local, y
                    generar el enlace corre al momento; en Tarifas quedaba
                    mezclado con lo que espera "Guardar cambios". */}
                <TarjetaPantallaSalon
                  sucursalId={suc.elegir ? elegida : (usuario?.sucursalId ?? null)}
                  sucursal={suc.elegir ? sucursal : undefined}
                />
              </>
            ) : pestana === "personal" ? (
              // Guarda por fila, aparte del «Guardar cambios» de las tarifas (Kevin, 13-dic).
              <TabPersonal />
            ) : (
              <TabTarifas
                b={borrador}
                guardado={guardado}
                errores={errores}
                mostrarErrores={intento}
                onCambiar={setBorrador}
                onAgregarTipo={agregarTipo}
                onQuitarTipo={quitarTipo}
                onClubSucio={setClubSucio}
                registrarGuardadoClub={registrarGuardadoClub}
              />
            )}
          </div>

          {pestana === "tarifas" && (
            <div
              className={`bottom-0 z-10 border-t border-borde px-4 py-3 sm:px-6 ${
                hayCambios ? "sticky bg-white/95 backdrop-blur" : ""
              }`}
            >
              <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-end gap-2">
                {intento && hayErrores ? (
                  <div className="mr-auto">
                    <Nota tono="rosa" icono="alert">
                      Revisá los campos marcados en rojo.
                    </Nota>
                  </div>
                ) : errorTarifas ? (
                  <div className="mr-auto" role="alert">
                    <Nota tono="rosa" icono="alert">
                      {errorTarifas}
                    </Nota>
                  </div>
                ) : (
                  <p className="mr-auto text-[13px] text-texto-3">
                    {hayCambios
                      ? "Tenés cambios sin guardar."
                      : "Los cambios corren para las mesas que se abran desde que se guardan."}
                  </p>
                )}
                {sinGuardar && (
                  <BotonB
                    onClick={() => {
                      setBorrador(guardado);
                      setIntento(false);
                    }}
                  >
                    Descartar
                  </BotonB>
                )}
                <BotonB variante="verde" icono="check" disabled={!hayCambios || guardando} onClick={() => void guardar()}>
                  {guardando ? "Guardando…" : "Guardar cambios"}
                </BotonB>
              </div>
            </div>
          )}
        </div>

        {/* En pantalla ancha el formulario va al costado; si no, tapa la pantalla.
            Es el MISMO elemento en los dos casos (sólo cambian las clases): una
            tablet que se gira de parado a acostado no pierde lo escrito. */}
        {panel && (
          <div className={ancha ? "flex shrink-0" : "fixed inset-0 z-40"}>
            {!ancha && <div className="absolute inset-0 bg-slate-900/40" aria-hidden />}
            <aside
              aria-label="Mesa"
              className={
                ancha
                  ? "flex w-[440px] flex-col border-l border-borde bg-white"
                  : "absolute inset-y-0 right-0 flex w-full max-w-[460px] flex-col bg-white shadow-2xl"
              }
            >
              {panel}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
