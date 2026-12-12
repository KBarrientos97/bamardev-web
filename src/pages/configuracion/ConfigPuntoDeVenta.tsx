import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { EncabezadoPagina } from "../../components/filtros";
import { Icon } from "../../components/Icon";
import { Boton, Cargando, Confirmar, ErrorMsg, Input, useAviso } from "../../components/ui";
import { api } from "../../lib/api";
import { configuracionEnLista, VOLVER_A_CONFIGURACION } from "../../lib/configuracion";
import {
  alTocarDeLaSesion,
  CAMPOS_PROPIOS,
  configuraElNegocio,
  limpiarNotasRapidas,
  MAX_LARGO_NOTA_RAPIDA,
  MAX_NOTAS_RAPIDAS,
  normalizarConfigPos,
  normalizarMiConfigPos,
  NOTAS_RAPIDAS_SUGERIDAS,
  ordenarCategorias,
  yaEstaLaNota,
  type CambiosMiConfigPos,
  type AlTocarPlato,
  type CampoPropio,
  type CobroPos,
  type ConfigPos,
  type MiConfigPos,
  type VistaPos,
} from "../../lib/configPos";
import { recetasActivas } from "../../lib/recetas/donde";
import { plataformasPrendidas } from "../../lib/pedidosPlataforma/acceso";
import { tieneFeature } from "../../lib/permisos";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";
import { SiNo, Tarjeta } from "../tickets/piezas";

/**
 * Configuración › Punto de venta (pedido del 16-nov).
 *
 * El dueño vio otra caja que deja elegir cómo se ve el punto de venta y lo
 * quiso todo elegible, sin perder lo de hoy: cada opción de fábrica es el POS
 * de siempre, así que quien no entra acá no nota nada. Se elige:
 *
 *  - **La vista**: las tarjetas de siempre o una columna por categoría, en
 *    lista (la comida a un lado, las bebidas al otro). En el celular, desde el
 *    2-dic, una sola lista con las categorías una debajo de otra (antes eran
 *    las tarjetas, y el dueño creía que el ajuste no andaba).
 *  - **Dónde se cobra**: en la pantalla de cobro de siempre o al lado de los
 *    productos, sin cambiar de pantalla; en el celular y la tablet vertical,
 *    adentro del carrito (2-dic).
 *  - **Íconos y filtros**, y **el orden de las categorías**, que vale para los
 *    filtros y para las columnas.
 *  - (Delivery full, 18-nov) **Imprimir el pedido de Yango/PedidosYa** al
 *    registrarlo, sólo con alguna de esas features, y **controlar la plata de
 *    los repartidores**, sólo con `delivery`. Los dos apagados de fábrica.
 *  - (Punto de venta rápido, 1-dic) **Las notas rápidas del pedido**: frases
 *    cortas que el cajero toca en vez de escribir la nota de una línea. Vacía
 *    de fábrica, y sólo del dueño: es una lista del negocio, no de cada cajero.
 *
 * Mesa o para llevar no está acá a propósito: el dueño lo quiere como se
 * trabaja hoy (cada línea nace en mesa y el carrito lo cambia).
 *
 * Desde el 18-nov la misma pantalla es también «Mi punto de venta», la del
 * cajero (CONTRATO-pos-por-cajero §3.2). Qué modo se dibuja lo decide el
 * permiso, con la misma regla que decide dónde se guarda (`configuraElNegocio`):
 *  - el dueño (`negocio.configurar`) cambia lo del negocio, como siempre;
 *  - el cajero cambia sólo lo suyo (`/pos/config/mia`) y lo que no toca sigue
 *    como lo eligió el negocio. No ve «Delivery propio»: controlar la plata de
 *    los repartidores es un control sobre la caja, no una comodidad suya.
 *
 * Se guarda al tocar, como Tickets y despacho. Lo tocado se ve al instante y
 * viaja de a un pedido por vez: si se tocan dos cosas seguidas, la segunda sale
 * cuando vuelve la primera (dos PATCH a la vez podían llegar al revés y dejar
 * lo de antes). Si el servidor no lo guarda, la pantalla vuelve a lo último que
 * sí guardó y lo dice al lado de lo que se tocó.
 */

/** Dónde se dice que algo no se guardó: al lado de lo que se tocó, no arriba de todo. */
type Seccion = "vista" | "cobro" | "plato" | "mostrar" | "notas" | "orden" | "plataformas" | "impresion" | "repartidores" | "todo";

/** Lo que muestra la pantalla: la configuración y, la del cajero, qué parte es suya. */
interface Estado {
  config: ConfigPos;
  /** Lo que el cajero cambió para él. El dueño no tiene capa propia: siempre vacío. */
  propios: CampoPropio[];
  /** El servidor conoce «Imprimir al cobrar» (un backend viejo no lo manda y daría 400 al guardarlo). */
  conImpresion: boolean;
}

/** Un cambio por campo; `null` (sólo en lo del cajero) lo vuelve a lo del negocio. */
type Cambios = { [K in keyof ConfigPos]?: ConfigPos[K] | null };

/** De «Mi punto de venta» se vuelve al punto de venta: es de donde se llega (el botón de ajustes de su cabecera). */
const VOLVER_AL_POS = { a: "/pos", etiqueta: "Volver al punto de venta" } as const;

const esCampoPropio = (campo: string): campo is CampoPropio => (CAMPOS_PROPIOS as readonly string[]).includes(campo);

/**
 * Lo tocado, a la vista mientras viaja. Un `null` (volver a lo del negocio) no
 * cambia lo que se ve hasta que contesta el servidor: acá no se sabe qué eligió
 * el negocio. Lo que pasa a ser (o deja de ser) del cajero, sí se ve ya.
 */
function aplicar(e: Estado, cambios: Cambios, conPropios: boolean): Estado {
  const config: ConfigPos = { ...e.config };
  const propios = new Set(e.propios);
  for (const campo of Object.keys(cambios) as (keyof ConfigPos)[]) {
    const valor = cambios[campo];
    if (valor === undefined) continue;
    if (valor !== null) Object.assign(config, { [campo]: valor });
    if (conPropios && esCampoPropio(campo)) {
      if (valor === null) propios.delete(campo);
      else propios.add(campo);
    }
  }
  return { ...e, config, propios: CAMPOS_PROPIOS.filter((c) => propios.has(c)) };
}

/** Lo de `/pos/config/mia` como lo muestra la pantalla. */
const estadoDeMia = (m: MiConfigPos): Estado => ({ config: m.config, propios: m.propios, conImpresion: m.conImprimirAlCobrar });

export default function ConfigPuntoDeVenta() {
  const { rubro, fijarConfigPos, negocio, usuario } = useAuth();
  /** El dueño cambia lo de todos; los demás, lo suyo (R2). La misma regla que el arrastre del POS. */
  const delNegocio = configuraElNegocio(usuario);
  // Delivery full (18-nov): cada sección, sólo a quien tiene con qué usarla.
  // Yango y PedidosYa son extras explícitos (no fallan abiertos, como sus botones del POS).
  const conPlataformas = plataformasPrendidas(negocio?.features).length > 0;
  const conDelivery = tieneFeature(negocio?.features, "delivery");
  // «Al tocar un plato» (9-dic) sólo existe con las recetas en uso.
  const conRecetas = recetasActivas(negocio);
  // Un backend que todavía no manda «Al tocar un plato» (9-dic): lo que ya tenía el negocio (preguntar la presa o no).
  const alTocarSinDato = alTocarDeLaSesion(negocio?.recetas);
  const estado = useApi<Estado>(
    () =>
      delNegocio
        ? api.configPos().then((c) => ({ config: normalizarConfigPos(c, alTocarSinDato), propios: [], conImpresion: false }))
        : api.miConfigPos().then((c) => estadoDeMia(normalizarMiConfigPos(c, alTocarSinDato))),
    [delNegocio],
  );
  const categorias = useApi(() => api.getCategorias(false), []);

  /** Lo tocado que todavía no confirmó el servidor (se ve mientras viaja). */
  const [enPantalla, setEnPantalla] = useState<Estado | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<{ en: Seccion; texto: string } | null>(null);
  const [guardado, setGuardado] = useAviso(4000);
  /** «Volver a lo que eligió el negocio»: primero se pregunta. */
  const [confirmandoBorrar, setConfirmandoBorrar] = useState(false);
  const [borrando, setBorrando] = useState(false);

  /** Lo último que el servidor dijo que tiene: a esto se vuelve si un cambio falla. */
  const confirmada = useRef<Estado | null>(null);
  useEffect(() => {
    if (estado.datos) confirmada.current = estado.datos;
  }, [estado.datos]);
  /** Lo tocado mientras otro pedido viajaba: sale todo junto cuando vuelve. */
  const pendiente = useRef<Cambios | null>(null);
  const enVuelo = useRef(false);
  /** Lo último que se tocó: ahí se dice si no se guardó. */
  const ultimoTocado = useRef<Seccion>("vista");

  const actual = enPantalla ?? estado.datos;

  /** Lo manda a donde le toca a este usuario y devuelve lo que quedó guardado. */
  const enviar = async (cambios: Cambios): Promise<Estado> => {
    if (delNegocio) {
      // El dueño nunca manda `null`: «volver al orden de siempre» es la lista vacía.
      const delTodo = Object.fromEntries(Object.entries(cambios).filter(([, v]) => v !== null)) as Partial<ConfigPos>;
      return { config: normalizarConfigPos(await api.guardarConfigPos(delTodo), alTocarSinDato), propios: [], conImpresion: false };
    }
    // El cajero, sólo lo que puede ser suyo (R3): la plata de los repartidores
    // y los billetes quedan del negocio, y esta pantalla no los muestra.
    const suyos = Object.fromEntries(Object.entries(cambios).filter(([k]) => esCampoPropio(k))) as CambiosMiConfigPos;
    return estadoDeMia(normalizarMiConfigPos(await api.guardarMiConfigPos(suyos), alTocarSinDato));
  };

  const mensajeDe = (e: unknown) => (e instanceof Error && e.message ? e.message : "No se pudo guardar el cambio");

  const mandar = async () => {
    enVuelo.current = true;
    setGuardando(true);
    try {
      while (pendiente.current) {
        const cambios = pendiente.current;
        pendiente.current = null;
        const r = await enviar(cambios);
        confirmada.current = r;
        // La sesión se entera ahora: el POS de este equipo cambia sin volver a entrar.
        fijarConfigPos?.(r.config);
        if (!pendiente.current) {
          setEnPantalla(null);
          estado.setDatos(r);
        }
      }
      setGuardado("Guardado");
    } catch (e) {
      // Lo que esperaba detrás tampoco sale: se partió de algo que no quedó.
      pendiente.current = null;
      setEnPantalla(null);
      if (confirmada.current) estado.setDatos(confirmada.current);
      setGuardado("");
      setError({ en: ultimoTocado.current, texto: mensajeDe(e) });
    } finally {
      enVuelo.current = false;
      setGuardando(false);
    }
  };

  const guardar = (cambios: Cambios, donde: Seccion) => {
    if (!actual) return;
    setEnPantalla(aplicar(actual, cambios, !delNegocio));
    setError(null);
    ultimoTocado.current = donde;
    pendiente.current = { ...pendiente.current, ...cambios };
    if (!enVuelo.current) void mandar();
  };

  /** El cajero borra todo lo suyo y vuelve a ver lo que eligió el negocio. */
  const borrar = async () => {
    // El botón no se ofrece mientras algo viaja; esto lo asegura.
    if (enVuelo.current) return;
    enVuelo.current = true;
    setBorrando(true);
    setGuardando(true);
    setError(null);
    try {
      const r = estadoDeMia(normalizarMiConfigPos(await api.borrarMiConfigPos(), alTocarSinDato));
      confirmada.current = r;
      fijarConfigPos?.(r.config);
      setEnPantalla(null);
      estado.setDatos(r);
      setGuardado("Guardado");
    } catch (e) {
      setGuardado("");
      setError({ en: "todo", texto: mensajeDe(e) });
    } finally {
      enVuelo.current = false;
      setBorrando(false);
      setGuardando(false);
      setConfirmandoBorrar(false);
    }
  };

  const errorDe = (donde: Seccion) => (error?.en === donde ? <ErrorMsg>{error.texto}</ErrorMsg> : null);

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-5">
      <EncabezadoPagina
        titulo={delNegocio ? "Punto de venta" : "Mi punto de venta"}
        subtitulo={
          delNegocio ? (
            <>
              Cómo se ven los productos y cómo se cobra.
              <span className="mt-1 block">
                Vale para todo el negocio. Cada cajero puede ajustar lo suyo en «Mi punto de venta».
              </span>
            </>
          ) : (
            "Cómo ves los productos y cómo cobrás vos."
          )
        }
        // El dueño llega desde la lista de Configuración: la flecha vuelve ahí.
        volver={delNegocio ? (configuracionEnLista(rubro) ? VOLVER_A_CONFIGURACION : undefined) : VOLVER_AL_POS}
        accion={<EstadoGuardado guardando={guardando} guardado={!!guardado} />}
      />
      {!delNegocio && (
        <p className="flex items-start gap-2 rounded-xl bg-info-bg px-3.5 py-2.5 text-[13px] text-info-text">
          <Icon name="info" size={16} className="mt-0.5 shrink-0" />
          <span>Estos ajustes son sólo tuyos. Lo que no cambies sigue como lo eligió el negocio.</span>
        </p>
      )}
      {estado.error ? (
        <ErrorMsg onReintentar={estado.recargar}>{estado.error}</ErrorMsg>
      ) : !actual ? (
        <Cargando />
      ) : (
        <>
          <Tarjeta titulo="Vista de productos">
            <Opciones<VistaPos>
              etiqueta="Vista de productos"
              valor={actual.config.vista}
              onElegir={(vista) => vista !== actual.config.vista && guardar({ vista }, "vista")}
              opciones={[
                {
                  valor: "TARJETAS",
                  titulo: "Tarjetas",
                  texto: "Los productos en tarjetas, con su ícono. La de siempre.",
                  dibujo: <DibujoTarjetas />,
                },
                {
                  valor: "COLUMNAS",
                  titulo: "Columnas por categoría",
                  texto:
                    "Una columna por categoría, en lista. Entra más a la vista. En el celular, una sola lista con las categorías una debajo de otra.",
                  dibujo: <DibujoColumnas />,
                },
              ]}
            />
            {errorDe("vista")}
          </Tarjeta>

          <Tarjeta titulo="Cobro">
            <Opciones<CobroPos>
              etiqueta="Cobro"
              valor={actual.config.cobro}
              onElegir={(cobro) => cobro !== actual.config.cobro && guardar({ cobro }, "cobro")}
              opciones={[
                {
                  valor: "APARTE",
                  titulo: "En pantalla aparte",
                  texto: "Cobrar abre la pantalla de cobro. La de siempre.",
                  dibujo: <DibujoCobroAparte />,
                },
                {
                  valor: "EN_VENTA",
                  titulo: "En la misma pantalla",
                  texto:
                    "El medio de pago, el efectivo y Confirmar quedan al lado de los productos. En el celular y la tablet vertical, adentro del carrito.",
                  dibujo: <DibujoCobroEnVenta />,
                },
              ]}
            />
            {errorDe("cobro")}
          </Tarjeta>

          {/* Sólo con las recetas en uso: sin ellas no hay plato que pregunte nada. */}
          {conRecetas && (
            <Tarjeta titulo="Platos con receta">
              <p className="mb-3 text-sm font-semibold text-texto">Al tocar un plato</p>
              <Opciones<AlTocarPlato>
                etiqueta="Al tocar un plato"
                columnas={3}
                valor={actual.config.alTocarPlato}
                onElegir={(alTocarPlato) =>
                  alTocarPlato !== actual.config.alTocarPlato && guardar({ alTocarPlato }, "plato")
                }
                opciones={[
                  {
                    valor: "DIRECTO",
                    titulo: "Entra directo",
                    texto:
                      "Lo más rápido: un toque y el plato entra. La presa y la guarnición se marcan después en el pedido, plato por plato.",
                  },
                  {
                    valor: "PRESA",
                    titulo: "Pregunta la presa",
                    texto:
                      "Los platos de 1 o 2 presas abren su hoja: tocás la presa y entra. Los demás entran directo.",
                  },
                  {
                    valor: "HOJA",
                    titulo: "Pregunta presa y guarnición",
                    texto:
                      "Todo plato con presa o guarnición abre su hoja antes de entrar. Un toque más por plato.",
                  },
                ]}
              />
              {/* Como el orden de las categorías: el cajero que lo cambió puede volver a lo del negocio. */}
              {!delNegocio && actual.propios.includes("alTocarPlato") && (
                <Boton
                  variante="ghost"
                  className="mt-3"
                  disabled={guardando}
                  onClick={() => guardar({ alTocarPlato: null }, "plato")}
                >
                  Volver a lo del negocio
                </Boton>
              )}
              {errorDe("plato")}
            </Tarjeta>
          )}

          <Tarjeta titulo="Qué se muestra">
            <div className="divide-y divide-borde-soft">
              <SiNo
                activo={actual.config.iconos}
                onCambiar={(iconos) => guardar({ iconos }, "mostrar")}
                etiqueta="Mostrar íconos de los productos"
                detalle={
                  actual.config.iconos
                    ? "Cada producto lleva su ícono o su foto."
                    : "Sólo el nombre y el precio: entran más productos a la vista."
                }
              />
              <SiNo
                activo={actual.config.filtros}
                onCambiar={(filtros) => guardar({ filtros }, "mostrar")}
                etiqueta="Mostrar filtros de categoría"
                detalle={
                  actual.config.filtros
                    ? "Los botones de cada categoría, arriba de los productos."
                    : "Sin los botones de categoría: se ven todos los productos y se busca con el buscador."
                }
              />
            </div>
            {errorDe("mostrar")}
          </Tarjeta>

          {/* Sólo el dueño: las frases son del local, la misma lista en todas las cajas. */}
          {delNegocio && (
            <Tarjeta titulo="Notas rápidas del pedido">
              <EditorNotasRapidas
                notas={actual.config.notasRapidas}
                onCambiar={(notasRapidas) => guardar({ notasRapidas }, "notas")}
              />
              <div className="mt-3 empty:hidden">{errorDe("notas")}</div>
            </Tarjeta>
          )}

          <Tarjeta titulo="Orden de las categorías">
            <p className="text-[13px] text-texto-2">
              El orden vale para los filtros y para las columnas del punto de venta. Las categorías nuevas aparecen al
              final. También podés acomodarlas desde el punto de venta: mantené apretada una categoría y arrastrala.
            </p>
            <div className="mt-3">
              {categorias.error ? (
                <ErrorMsg onReintentar={categorias.recargar}>{categorias.error}</ErrorMsg>
              ) : !categorias.datos ? (
                <Cargando texto="Cargando las categorías…" />
              ) : categorias.datos.length === 0 ? (
                <p className="rounded-xl bg-muted px-3.5 py-3 text-[13px] text-texto-3">
                  Todavía no hay categorías. Se crean en Inventario, al cargar los productos.
                </p>
              ) : (
                <OrdenCategorias
                  categorias={ordenarCategorias(categorias.datos, actual.config.ordenCategorias)}
                  onOrdenar={(ordenCategorias) => guardar({ ordenCategorias }, "orden")}
                  // El dueño vuelve al orden en que llegan (la lista vacía); el
                  // cajero, al que eligió el negocio (`null`), y sólo si tiene uno suyo.
                  volver={
                    delNegocio
                      ? actual.config.ordenCategorias.length > 0 && {
                          etiqueta: "Volver al orden de siempre",
                          onVolver: () => guardar({ ordenCategorias: [] }, "orden"),
                        }
                      : actual.propios.includes("ordenCategorias") && {
                          etiqueta: "Volver al orden del negocio",
                          onVolver: () => guardar({ ordenCategorias: null }, "orden"),
                        }
                  }
                />
              )}
            </div>
            {errorDe("orden")}
          </Tarjeta>

          {conPlataformas && (
            <Tarjeta titulo="Pedidos de Yango y PedidosYa">
              <SiNo
                activo={actual.config.imprimirPlataformas}
                onCambiar={(imprimirPlataformas) => guardar({ imprimirPlataformas }, "plataformas")}
                etiqueta="Imprimir el pedido al registrarlo"
                detalle="Al registrar un pedido de Yango o PedidosYa se abre su ticket para imprimirlo. Apagado, se registra y listo, como siempre."
              />
              {errorDe("plataformas")}
            </Tarjeta>
          )}

          {/* Kevin, 11-dic: sólo en «Mi punto de venta». El negocio decide qué sale en «Ticket y recibo»; acá el cajero decide si a él le sale solo. Un backend viejo no manda la clave y guardarla daría 400. */}
          {!delNegocio && actual.conImpresion && (
            <Tarjeta titulo="Impresión">
              <SiNo
                activo={actual.config.imprimirAlCobrar}
                // Prender no escribe `true`: vuelve a lo del negocio (`null`), como el resto de lo propio.
                onCambiar={(prendido) => guardar({ imprimirAlCobrar: prendido ? null : false }, "impresion")}
                etiqueta="Imprimir al cobrar"
                detalle={
                  actual.config.imprimirAlCobrar
                    ? "Al cobrar, el papel sale automáticamente, como lo eligió el negocio en «Ticket y recibo»."
                    : "Al cobrar no sale ningún papel. Si el cliente lo pide, imprimilo desde el recibo."
                }
              />
              {errorDe("impresion")}
            </Tarjeta>
          )}

          {/* Sólo el dueño (R3): si cada cajero pudiera apagarlo, no controlaría nada. */}
          {delNegocio && conDelivery && (
            <Tarjeta titulo="Delivery propio">
              <SiNo
                activo={actual.config.rendirRepartidores}
                onCambiar={(rendirRepartidores) => guardar({ rendirRepartidores }, "repartidores")}
                etiqueta="Controlar la plata de los repartidores"
                detalle="Lo que el repartidor cobra en efectivo figura como plata en su poder hasta que la caja la recibe. La caja no se cierra con plata sin recibir."
              />
              {errorDe("repartidores")}
            </Tarjeta>
          )}

          {/* Al pie, sólo si el cajero cambió algo: si no, ya ve lo del negocio. */}
          {!delNegocio && actual.propios.length > 0 && (
            <div className="space-y-3">
              <Boton variante="ghost" disabled={guardando} onClick={() => setConfirmandoBorrar(true)}>
                Volver a lo que eligió el negocio
              </Boton>
              {errorDe("todo")}
            </div>
          )}
        </>
      )}
      <Confirmar
        abierto={confirmandoBorrar}
        titulo="¿Volver a lo del negocio?"
        texto="Se borran tus ajustes del punto de venta y lo ves como lo eligió el negocio."
        etiquetaOk="Sí, volver"
        procesando={borrando}
        onCancel={() => setConfirmandoBorrar(false)}
        onOk={() => void borrar()}
      />
    </div>
  );
}

/** «Guardando…» mientras viaja y «Guardado» un rato después: los cambios se guardan solos. */
function EstadoGuardado({ guardando, guardado }: { guardando: boolean; guardado: boolean }) {
  return (
    <p role="status" aria-live="polite" className="flex min-h-9 items-center text-[13px] font-semibold">
      {guardando ? (
        <span className="flex items-center gap-2 text-texto-3">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary-200 border-t-primary" />
          Guardando…
        </span>
      ) : guardado ? (
        <span className="flex items-center gap-1.5 text-primary-700">
          <Icon name="check" size={16} />
          Guardado
        </span>
      ) : null}
    </p>
  );
}

interface Opcion<T extends string> {
  valor: T;
  titulo: string;
  texto: string;
  /** Un dibujito de cómo queda; sin él, la opción es sólo texto. */
  dibujo?: ReactNode;
}

/**
 * Dos opciones grandes, cada una con un dibujito de cómo queda: «columnas» o
 * «en la misma pantalla» dicho en palabras no se entiende hasta verlo.
 */
function Opciones<T extends string>({
  etiqueta,
  opciones,
  valor,
  onElegir,
  columnas = 2,
}: {
  etiqueta: string;
  opciones: Opcion<T>[];
  valor: T;
  onElegir: (v: T) => void;
  /** En pantalla grande: 2 (las de siempre) o 3 (las tres de «Al tocar un plato»). */
  columnas?: 2 | 3;
}) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className={`grid gap-3 ${columnas === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
      {opciones.map((o) => {
        const elegida = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={elegida}
            onClick={() => onElegir(o.valor)}
            className={`flex min-h-24 items-start gap-3 rounded-2xl border p-3.5 text-left transition-colors ${
              elegida ? "border-primary bg-primary-50" : "border-borde bg-white hover:border-primary-200 hover:bg-muted"
            }`}
          >
            {o.dibujo && (
              <span aria-hidden="true" className="shrink-0">
                {o.dibujo}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="flex items-start justify-between gap-2">
                <span className="text-sm font-bold leading-snug text-texto">{o.titulo}</span>
                {/* El punto del radio: la elegida se nota también sin el color. */}
                <span
                  className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${
                    elegida ? "border-primary-boton" : "border-borde"
                  }`}
                >
                  {elegida && <span className="h-2 w-2 rounded-full bg-primary-boton" />}
                </span>
              </span>
              <span className="mt-1 block text-[13px] leading-snug text-texto-3">{o.texto}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Las categorías con ↑ ↓, como el orden de las categorías de Mi página. */
function OrdenCategorias({
  categorias,
  volver,
  onOrdenar,
}: {
  categorias: { id: number; nombre: string }[];
  /**
   * El orden al que se puede volver, si hay uno: el de siempre (el dueño ya
   * eligió uno) o el del negocio (el cajero tiene uno suyo). Sin esto, no hay botón.
   */
  volver?: { etiqueta: string; onVolver: () => void } | false;
  onOrdenar: (ids: number[]) => void;
}) {
  const ids = categorias.map((c) => c.id);
  const mover = (i: number, paso: -1 | 1) => {
    const nuevo = [...ids];
    [nuevo[i], nuevo[i + paso]] = [nuevo[i + paso], nuevo[i]];
    onOrdenar(nuevo);
  };
  return (
    <>
      <ol aria-label="Orden de las categorías" className="divide-y divide-borde overflow-hidden rounded-xl border border-borde">
        {categorias.map((c, i) => (
          <li key={c.id} className="flex items-center gap-2 px-3 py-1.5">
            <span className="w-5 shrink-0 text-right text-xs font-semibold text-texto-4">{i + 1}</span>
            <span className="min-w-0 flex-1 break-words text-sm font-semibold text-texto">{c.nombre}</span>
            <span className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label={`Subir la categoría ${c.nombre}`}
                title="Antes"
                disabled={i === 0}
                onClick={() => mover(i, -1)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-texto-2 hover:bg-muted disabled:opacity-30"
              >
                <Icon name="arrowUp" size={17} />
              </button>
              <button
                type="button"
                aria-label={`Bajar la categoría ${c.nombre}`}
                title="Después"
                disabled={i === categorias.length - 1}
                onClick={() => mover(i, 1)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-texto-2 hover:bg-muted disabled:opacity-30"
              >
                <Icon name="arrowDown" size={17} />
              </button>
            </span>
          </li>
        ))}
      </ol>
      {volver && (
        <Boton variante="ghost" className="mt-3" onClick={volver.onVolver}>
          {volver.etiqueta}
        </Boton>
      )}
    </>
  );
}

/**
 * Las notas rápidas del negocio (1-dic). Cada alta o baja manda la lista
 * entera, como los demás ajustes de esta pantalla: no hay un «Guardar» que
 * olvidarse de tocar. Lo que se suma pasa antes por la misma limpieza que hace
 * el backend, así lo que se ve es lo que queda guardado.
 */
function EditorNotasRapidas({ notas, onCambiar }: { notas: string[]; onCambiar: (notas: string[]) => void }) {
  // Arranca vacío y sin el foco: el dueño entra a mirar, no siempre a escribir,
  // y en la tablet el teclado le taparía media pantalla sin haberlo pedido.
  const [texto, setTexto] = useState("");
  const [repetida, setRepetida] = useState(false);
  const idLetras = useId();
  const lleno = notas.length >= MAX_NOTAS_RAPIDAS;
  // Una sugerida que ya se cargó (aunque sea con otras mayúsculas o sin tilde) no se vuelve a ofrecer.
  const sugeridas = NOTAS_RAPIDAS_SUGERIDAS.filter((s) => !yaEstaLaNota(notas, s));

  const agregar = (frase: string) => {
    const [limpia] = limpiarNotasRapidas([frase]);
    // Vacía (o puros espacios) no hace nada; llena, el campo ya está apagado.
    if (!limpia || lleno) return;
    if (yaEstaLaNota(notas, limpia)) {
      setRepetida(true);
      return;
    }
    setTexto("");
    setRepetida(false);
    onCambiar([...notas, limpia]);
  };

  const quitar = (frase: string) => {
    setRepetida(false);
    onCambiar(notas.filter((n) => n !== frase));
  };

  return (
    <>
      {/* Con comanda, el recibo del cliente no lleva la nota (es a propósito):
          decía «en la comanda y en el recibo» (2-dic). */}
      <p className="text-[13px] text-texto-2">
        Atajos para la nota de cada producto: en el punto de venta se tocan en vez de escribir («Extra ají»). Salen con
        la nota del producto: en la comanda de cocina o, si no usás comanda, en el recibo.
      </p>
      {notas.length === 0 ? (
        <p className="mt-3 rounded-xl bg-muted px-3.5 py-3 text-[13px] text-texto-3">Todavía no cargaste ninguna.</p>
      ) : (
        // Las pastillas bajan de renglón: en el teléfono no hay una fila que se salga de la pantalla.
        <ul aria-label="Notas rápidas" className="mt-3 flex flex-wrap gap-2">
          {notas.map((n) => (
            <li
              key={n}
              className="inline-flex min-h-10 max-w-full items-center gap-1 rounded-full bg-white pl-3.5 pr-0.5 text-[13px] font-semibold text-texto ring-1 ring-inset ring-borde"
            >
              <span className="min-w-0 break-words">{n}</span>
              <button
                type="button"
                aria-label={`Quitar «${n}»`}
                title="Quitar"
                onClick={() => quitar(n)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-texto-4 hover:bg-muted hover:text-texto"
              >
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Input
            aria-label="Nota rápida nueva"
            aria-describedby={idLetras}
            placeholder="Ej. Extra ají"
            maxLength={MAX_LARGO_NOTA_RAPIDA}
            autoComplete="off"
            value={texto}
            disabled={lleno}
            onChange={(e) => {
              setTexto(e.target.value);
              setRepetida(false);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              agregar(texto);
            }}
          />
          {/* Cuántas letras lleva (2-dic): el campo corta en 30 y no se notaba;
              en el tope, el contador en ámbar. */}
          <p
            id={idLetras}
            className={`mt-1 text-right text-xs tabular-nums ${
              texto.length >= MAX_LARGO_NOTA_RAPIDA ? "font-semibold text-warning-text" : "text-texto-4"
            }`}
          >
            {`${texto.length}/${MAX_LARGO_NOTA_RAPIDA}`}
          </p>
        </div>
        <Boton variante="soft" icono="plus" disabled={lleno} onClick={() => agregar(texto)} className="shrink-0">
          Agregar
        </Boton>
      </div>
      <div aria-live="polite">
        {lleno ? (
          <p className="mt-1.5 text-xs text-warning-text">{`Llegaste a ${MAX_NOTAS_RAPIDAS}, el máximo.`}</p>
        ) : repetida ? (
          <p className="mt-1.5 text-xs text-warning-text">Esa nota ya está.</p>
        ) : null}
      </div>
      {sugeridas.length > 0 && (
        <div className="mt-4">
          <p className="text-[13px] font-semibold text-texto-2">Sugeridas:</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {sugeridas.map((s) => (
              <button
                key={s}
                type="button"
                aria-label={`Agregar «${s}»`}
                disabled={lleno}
                onClick={() => agregar(s)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-dashed border-primary-200 px-3.5 text-[13px] font-semibold text-primary-700 transition-colors hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
              >
                <Icon name="plus" size={14} />
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// ── Los dibujitos ─────────────────────────────────────────────────────────
// Esquemas, no capturas: con los colores del negocio y sin texto, para que se
// lean igual en cualquier rubro y con cualquier paleta.

function Pantallita({ children }: { children: ReactNode }) {
  return <span className="flex h-14 w-20 gap-1 rounded-lg border border-borde bg-white p-1.5">{children}</span>;
}

function DibujoTarjetas() {
  return (
    <Pantallita>
      <span className="grid flex-1 grid-cols-3 gap-1">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="flex items-start rounded-[3px] bg-primary-100 p-0.5">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
          </span>
        ))}
      </span>
    </Pantallita>
  );
}

function DibujoColumnas() {
  return (
    <Pantallita>
      {[4, 3, 2].map((filas, i) => (
        <span key={i} className="flex flex-1 flex-col gap-[3px]">
          <span className="h-1.5 rounded-sm bg-primary" />
          {Array.from({ length: filas }, (_, j) => (
            <span key={j} className="h-1 rounded-full bg-primary-200" />
          ))}
        </span>
      ))}
    </Pantallita>
  );
}

/** Los productos y el carrito; al lado, la pantalla de cobro a la que se pasa. */
function DibujoCobroAparte() {
  return (
    <span className="flex h-14 w-20 items-center gap-0.5">
      <span className="flex h-full flex-1 gap-0.5 rounded-md border border-borde bg-white p-1">
        <span className="grid flex-1 grid-cols-2 gap-0.5">
          {Array.from({ length: 4 }, (_, i) => (
            <span key={i} className="rounded-[2px] bg-primary-100" />
          ))}
        </span>
        <span className="w-1.5 rounded-[2px] bg-borde" />
      </span>
      <Icon name="arrowRight" size={10} className="shrink-0 text-texto-4" />
      <span className="flex h-full flex-1 flex-col justify-end gap-0.5 rounded-md border border-borde bg-white p-1">
        <span className="h-2 rounded-[2px] bg-primary-200" />
        <span className="h-1.5 rounded-[2px] bg-primary-boton" />
      </span>
    </span>
  );
}

/** Los productos y, al costado, el carrito con el cobro y su botón al pie. */
function DibujoCobroEnVenta() {
  return (
    <Pantallita>
      <span className="grid flex-[2] grid-cols-2 gap-1">
        {Array.from({ length: 4 }, (_, i) => (
          <span key={i} className="rounded-[3px] bg-primary-100" />
        ))}
      </span>
      <span className="flex flex-1 flex-col gap-[3px] rounded-[3px] border border-borde p-0.5">
        <span className="h-1 rounded-full bg-borde" />
        <span className="h-1 rounded-full bg-borde" />
        <span className="mt-auto h-1.5 rounded-[2px] bg-primary-200" />
        <span className="h-2 rounded-[2px] bg-primary-boton" />
      </span>
    </Pantallita>
  );
}
