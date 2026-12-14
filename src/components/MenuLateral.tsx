import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type HTMLAttributes,
} from "react";
import { Link } from "react-router-dom";
import {
  aplanar,
  contieneRuta,
  esActivo,
  TITULO_BLOQUE,
  type Menu,
  type NodoMenu,
} from "../lib/menu";
import { useSolicitudesPendientes } from "../lib/agenda/contadorSolicitudes";
import { useContadorBillar } from "../lib/billar/contador";
import { useContadorPreinscripciones } from "../lib/academia/contadorPreinscripciones";
import { useContadorPagos } from "../lib/nutricion/seguimiento/contadorPagos";
import { usePedidosNuevos } from "../lib/pedidosWeb/contador";
import { RUTA_PAGOS_PENDIENTES, revisaPagosEnLinea } from "../lib/permisos";
import { queCuentaElMenu } from "../lib/rotuloContador";
import { useAuth } from "../store/AuthContext";
import { Icon } from "./Icon";
import { textoInstalar } from "../lib/pwa/guia";
import { VERSION_APP, versionLegible } from "../lib/pwa/version";

/**
 * La navegación de la barra lateral: bloques con rótulo, grupos que se
 * despliegan y, en escritorio, la versión de sólo íconos.
 *
 * Cómo se maneja un grupo (Inventario, Movimientos):
 *   • El NOMBRE lleva a su pantalla y además lo despliega. Nunca lo cierra:
 *     quien entra a Inventario quiere ver qué hay adentro, y que el mismo clic
 *     a veces abra y a veces cierre obliga a mirar antes de tocar.
 *   • La FLECHA de la derecha es la que abre y cierra, sin navegar.
 *   • Con teclado: Enter sobre el nombre navega; Enter o Espacio sobre la
 *     flecha despliega; las flechas ↑ ↓ recorren el menú, → abre (o entra al
 *     primer hijo) y ← cierra (o vuelve al padre).
 *
 * Pueden quedar varios grupos abiertos a la vez (no es acordeón): en farmacia
 * se trabaja mucho entre Movimientos y Medicamentos, y que abrir uno cierre el
 * otro sólo agrega clics.
 *
 * En la barra de sólo íconos no hay grupos que desplegar: se ven todos los
 * íconos, como antes. Esconder pantallas detrás de una flecha que en 68 px no
 * entra dejaría lugares a los que no se puede llegar sin ensanchar la barra.
 */
/** De qué sección es el número del ítem: la suya, o la de la pestaña que lleva adentro. */
const seccionQueCuenta = (n: NodoMenu) => n.item.cuenta ?? n.item.seccion;

export default function MenuLateral({
  menu,
  compacta,
  onNavegar,
  onCambiarPassword,
  onAyuda,
  onInstalar,
  onCerrarSesion,
  cerrandoSesion = false,
}: {
  menu: Menu;
  compacta: boolean;
  /** Cierra el cajón del celular al elegir una pantalla. */
  onNavegar: () => void;
  /** "Cambiar mi contraseña": el formulario vive en el Layout (ver ahí). */
  onCambiarPassword?: () => void;
  /**
   * "Ayuda" (IDEAS/11): el panel vive en el Layout. Sin ella no se dibuja (el
   * negocio no tiene la feature `ayuda`). Es la entrada en el punto de venta,
   * donde no va el botón flotante.
   */
  onAyuda?: () => void;
  /**
   * "Instalar" (PLAN-IOS). Sin ella no
   * se dibuja: ya está instalada o el navegador no deja instalarla.
   */
  onInstalar?: () => void;
  /**
   * "Cerrar sesión" (CAJA-3): en el restaurante primero se mira si queda la
   * caja abierta, y el aviso vive en el Layout por lo mismo que la contraseña
   * (ver `useCerrarSesion`). Sin ella, se sale directo, como siempre.
   */
  onCerrarSesion?: () => void;
  /** Mientras se pregunta por la caja: el botón no admite otro toque. */
  cerrandoSesion?: boolean;
}) {
  const { logout, usuario, puede } = useAuth();
  const uid = useId();
  const navRef = useRef<HTMLElement>(null);
  const { bloques, pathname } = menu;
  // Con un solo bloque (el repartidor, que ve "Mis entregas" y nada más) el
  // rótulo no separa nada de nada.
  const conTitulos = bloques.length > 1;
  // Reservas online por aprobar (A9): el número va al lado de la agenda.
  const solicitudes = useSolicitudesPendientes(
    puede("solicitudes") && menu.planos.some((n) => n.item.seccion === "agenda"),
  );
  // Billar: las mesas abiertas, en ámbar si alguna está por vencer (§2).
  const billar = useContadorBillar(menu.planos.some((n) => n.item.seccion === "billar"));
  // Educación: las preinscripciones que llegaron por la página (E20).
  // Con `academia.pagos_en_linea` suma los comprobantes por revisar, que
  // esperan en la misma pantalla (08-nov).
  const preinscripciones = useContadorPreinscripciones(
    menu.planos.some((n) => seccionQueCuenta(n) === "academia_preinscripciones") && puede("academia_preinscripciones"),
    revisaPagosEnLinea(usuario),
  );
  // Pedidos de la página sin responder (13-nov): el mismo reloj que usa el aviso.
  const pedidosWeb = usePedidosNuevos(menu.planos.some((n) => n.item.seccion === "pedidos_web")).nuevos;
  // Nutrición (26-nov): los pacientes que deben un pago, en el atajo «Pagos pendientes».
  const pagos = useContadorPagos(menu.planos.some((n) => n.item.a === RUTA_PAGOS_PENDIENTES));
  // Con los avisos de pago apagados el atajo no se dibuja (mientras no responde, se ve).
  const oculto = (n: NodoMenu) => n.item.a === RUTA_PAGOS_PENDIENTES && pagos.avisar === false;
  const contadorDe = (n: NodoMenu) =>
    n.item.a === RUTA_PAGOS_PENDIENTES
      ? pagos.deben
      : n.item.seccion === "agenda"
      ? solicitudes
      : seccionQueCuenta(n) === "academia_preinscripciones"
        ? preinscripciones
        : n.item.seccion === "billar"
          ? billar.abiertas
          : n.item.seccion === "pedidos_web"
            ? pedidosWeb
            : 0;
  const queCuenta = (n: NodoMenu, cantidad: number) => queCuentaElMenu(seccionQueCuenta(n), cantidad);
  const enRojo = (n: NodoMenu) => n.item.a === RUTA_PAGOS_PENDIENTES;
  const enAlerta = (n: NodoMenu) => n.item.seccion === "billar" && billar.alerta;
  // Las solicitudes viven dentro del grupo Agenda: cerrado, el grupo muestra
  // las pendientes en vez de cuántas pantallas guarda, o nadie las vería.
  const pendientesEn = (n: NodoMenu): number =>
    contadorDe(n) + n.hijos.reduce((t, h) => t + pendientesEn(h), 0);

  // Tooltip propio para la barra de íconos: el `title` del navegador tarda un
  // segundo en salir y no aparece con el teclado. Va con posición fija porque
  // la navegación scrollea y recortaría cualquier cosa que se asome por el
  // costado.
  const [tip, setTip] = useState<{ texto: string; top: number; left: number } | null>(null);
  // "Más opciones" arranca plegado: el pie del menú es un solo renglón.
  const [masAbierto, setMasAbierto] = useState(false);
  const botonMas = useRef<HTMLButtonElement>(null);
  const mostrarTip = (texto: string) =>
    compacta
      ? {
          onMouseEnter: (e: MouseEvent<HTMLElement>) => ubicarTip(texto, e.currentTarget),
          onFocus: (e: FocusEvent<HTMLElement>) => ubicarTip(texto, e.currentTarget),
          onMouseLeave: () => setTip(null),
          onBlur: () => setTip(null),
        }
      : {};
  const ubicarTip = (texto: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setTip({ texto, top: r.top + r.height / 2, left: r.right + 10 });
  };

  // Al abrir el cajón del celular (o cargar una pantalla honda), la pantalla
  // actual puede quedar debajo del pliegue con Inventario desplegado: se la
  // trae a la vista para que el menú diga "estás acá" sin tener que buscarlo.
  // Sólo al montar: después, el scroll es del usuario.
  useEffect(() => {
    navRef.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView?.({ block: "nearest" });
  }, []);

  const navegar = (n: NodoMenu) => {
    // Al ir a un grupo, se despliega. En la barra de íconos también: así, al
    // ensancharla, el grupo en el que se está ya aparece abierto.
    if (n.hijos.length) menu.abrir(n.id);
    setTip(null);
    onNavegar();
  };

  /** Las filas recorribles con ↑ ↓, sin las de un grupo cerrado. */
  const filas = () =>
    Array.from(navRef.current?.querySelectorAll<HTMLElement>("[data-fila]") ?? []).filter(
      (f) => !f.closest("[inert]"),
    );

  const teclas = (e: KeyboardEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    const id = el.dataset.navId;
    if (!id) return;
    const lista = filas();
    const i = lista.findIndex((f) => f.dataset.navId === id);
    const enfocar = (f: HTMLElement | undefined) => {
      if (!f) return;
      e.preventDefault();
      f.focus();
    };

    switch (e.key) {
      case "ArrowDown":
        return enfocar(lista[i + 1]);
      case "ArrowUp":
        return enfocar(lista[i - 1]);
      case "Home":
        return enfocar(lista[0]);
      case "End":
        return enfocar(lista[lista.length - 1]);
    }
    if (compacta) return;

    const esGrupo = el.dataset.grupo === "1";
    if (e.key === "ArrowRight" && esGrupo) {
      e.preventDefault();
      if (!menu.estaAbierto(id)) menu.abrir(id);
      else enfocar(lista[i + 1]);
    } else if (e.key === "ArrowLeft") {
      if (esGrupo && menu.estaAbierto(id)) {
        e.preventDefault();
        menu.cerrar(id);
      } else if (el.dataset.padre) {
        enfocar(lista.find((f) => f.dataset.navId === el.dataset.padre));
      }
    }
  };

  // El anillo va por dentro (`ring-inset`): la navegación corta lo que se sale
  // de costado, y un foco a medio dibujar es casi lo mismo que no tenerlo.
  const foco =
    "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-barra-texto";

  /** Color del texto: el activo y el grupo que lo contiene van en blanco. */
  const tono = (encendido: boolean) =>
    encendido ? "text-barra-texto" : "text-barra-texto-2 hover:text-barra-texto";

  const icono = (n: NodoMenu, chico: boolean) => <Icon name={n.item.icono} size={chico ? 17 : 19} />;

  /** En la barra de íconos no se ve el grupo: va el nombre completo. */
  const nombre = (n: NodoMenu) => n.item.titulo ?? n.item.label;

  /** Barra de íconos: todo el árbol en una columna. */
  const nodoCompacto = (n: NodoMenu, padre: NodoMenu | null) => {
    if (oculto(n)) return null;
    const activo = !n.esTitulo && esActivo(n.item, pathname);
    const dentro = !activo && n.hijos.length > 0 && contieneRuta(n, pathname);
    return (
      <li key={n.id}>
        <Fila
          n={n}
          onClick={() => navegar(n)}
          // En la barra de íconos el número es sólo un punto: el lector de
          // pantalla igual tiene que oír cuántas hay (QA PER-09).
          aria-label={contadorDe(n) > 0 ? `${nombre(n)}, ${contadorDe(n)} ${queCuenta(n, contadorDe(n))}` : nombre(n)}
          aria-current={activo ? "page" : undefined}
          data-fila=""
          data-nav-id={n.id}
          {...mostrarTip(nombre(n))}
          className={[
            "flex items-center justify-center rounded-xl py-2.5 transition-colors",
            foco,
            activo ? "bg-barra-activo text-barra-texto" : `hover:bg-barra-activo ${tono(dentro)}`,
          ].join(" ")}
        >
          <span className="relative">
            {icono(n, !!padre)}
            {contadorDe(n) > 0 && (
              <span
                aria-hidden
                className={`absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full ring-2 ring-barra ${enAlerta(n) ? "bg-amber-400" : enRojo(n) ? "bg-danger" : "bg-white"}`}
              />
            )}
          </span>
        </Fila>
      </li>
    );
  };

  const nodo = (n: NodoMenu, padre: NodoMenu | null) => {
    if (oculto(n)) return null;
    const activo = !n.esTitulo && esActivo(n.item, pathname);
    const esHijo = padre !== null;

    if (n.hijos.length === 0) {
      return (
        <li key={n.id}>
          <Fila
            n={n}
            onClick={() => navegar(n)}
            aria-current={activo ? "page" : undefined}
            data-fila=""
            data-nav-id={n.id}
            data-padre={padre?.id}
            className={[
              "relative flex items-center rounded-xl font-semibold transition-colors",
              foco,
              esHijo ? "gap-2.5 px-2 py-2 text-[13px]" : "gap-3 px-3 py-2.5 text-sm",
              // Dentro de un grupo, el activo además enciende su tramo de la
              // guía vertical: se ve de un vistazo en qué rama se está.
              esHijo && activo
                ? "before:absolute before:-left-[6px] before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-full before:bg-barra-texto"
                : "",
              // Sobre la barra de color: el activo se marca con un bloque más
              // claro y blanco pleno; el resto va en el gris teñido, que
              // mantiene 4.5:1 contra el fondo.
              activo ? "bg-barra-activo text-barra-texto" : `hover:bg-barra-activo ${tono(false)}`,
            ].join(" ")}
          >
            {icono(n, esHijo)}
            {/* Sin `truncate`: un nombre que no entra baja de renglón. Cortado
                en "Ingreso de merca…" ya no se sabe qué pantalla es. */}
            <span className="min-w-0 leading-snug">{n.item.label}</span>
            {contadorDe(n) > 0 && (
              <span
                className={`ml-auto rounded-full px-1.5 text-[11px] font-bold leading-[18px] tabular-nums ${
                  enAlerta(n) ? "bg-amber-400 text-amber-950" : enRojo(n) ? "bg-danger text-white" : "bg-barra-texto text-barra"
                }`}
                aria-label={`${contadorDe(n)} ${queCuenta(n, contadorDe(n))}`}
              >
                {contadorDe(n)}
              </span>
            )}
          </Fila>
        </li>
      );
    }

    const abierto = menu.estaAbierto(n.id);
    const dentro = !activo && contieneRuta(n, pathname);
    const panel = `${uid}-grupo-${n.id}`;
    return (
      <li key={n.id}>
        <div
          className={[
            "group/fila flex items-center rounded-xl transition-colors",
            activo ? "bg-barra-activo" : "hover:bg-barra-activo",
          ].join(" ")}
        >
          <Link
            to={n.item.a}
            onClick={() => navegar(n)}
            aria-current={activo ? "page" : undefined}
            data-fila=""
            data-nav-id={n.id}
            data-grupo="1"
            data-padre={padre?.id}
            className={[
              "flex min-w-0 flex-1 items-center rounded-xl font-semibold transition-colors",
              foco,
              esHijo ? "gap-2.5 py-2 pl-2 text-[13px]" : "gap-3 py-2.5 pl-3 text-sm",
              activo || dentro ? "text-barra-texto" : "text-barra-texto-2 group-hover/fila:text-barra-texto",
            ].join(" ")}
          >
            {icono(n, esHijo)}
            <span className="min-w-0 leading-snug">{n.item.label}</span>
            {/* Cerrado, el grupo sólo dice cuántas cosas tiene POR ATENDER (la
                píldora blanca). Antes, sin nada pendiente, mostraba además
                cuántas pantallas guardaba ("Equipo 2"): un número suelto, sin
                rótulo a la vista, que nadie sabía qué contaba y que se leía
                como una alerta (video tutorial, 24-oct). La flecha de la
                derecha ya dice que el grupo se abre, así que ese dato no
                aportaba nada. */}
            {!abierto && pendientesEn(n) > 0 && (
              <span
                className="ml-auto rounded-full bg-barra-texto px-1.5 text-[11px] font-bold leading-[18px] text-barra tabular-nums"
                aria-label={`${pendientesEn(n)} por atender`}
              >
                {pendientesEn(n)}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => menu.alternar(n.id)}
            aria-expanded={abierto}
            aria-controls={panel}
            aria-label={`Submenú de ${n.item.label}`}
            data-nav-id={n.id}
            data-grupo="1"
            data-padre={padre?.id}
            className={[
              "mx-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-white/15",
              foco,
              activo || dentro ? "text-barra-texto" : "text-barra-texto-2 group-hover/fila:text-barra-texto",
            ].join(" ")}
          >
            <Icon
              name="chevronRight"
              size={16}
              className={[
                "transition-transform duration-200 motion-reduce:transition-none",
                abierto ? "rotate-90" : "",
              ].join(" ")}
            />
          </button>
        </div>
        {/* El alto se anima con la fila de la grilla (0fr ↔ 1fr): no hace
            falta medir el contenido, y sirve igual cuando el plan agrega o
            saca un hijo con el grupo abierto. Cerrado queda `inert`: sus
            enlaces no se alcanzan con Tab ni los lee el lector de pantalla. */}
        <div
          id={panel}
          inert={!abierto}
          aria-hidden={abierto ? undefined : true}
          className={[
            "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
            abierto ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          ].join(" ")}
        >
          <div className="min-h-0 overflow-hidden">
            <ul
              className={[
                "my-0.5 flex flex-col gap-0.5 border-l border-white/15 pl-1",
                // La guía nace debajo del ícono del padre. La sangría es la
                // justa: dos niveles adentro, "Ingreso de mercadería" tiene
                // que seguir entrando entero en los 256 px de la barra.
                esHijo ? "ml-[16px]" : "ml-[21px]",
              ].join(" ")}
            >
              {n.hijos.map((h) => nodo(h, n))}
            </ul>
          </div>
        </div>
      </li>
    );
  };

  /** En la barra de íconos, el árbol se aplana pero cada hijo sabe su padre. */
  const compactos = (nodos: NodoMenu[]) => {
    const padres = new Map<NodoMenu, NodoMenu>();
    for (const p of aplanar(nodos)) for (const h of p.hijos) padres.set(h, p);
    // Un grupo sin pantalla propia (Agenda, Equipo) lleva a la de su primer
    // hijo: en la columna de íconos sería el mismo destino dos veces.
    return aplanar(nodos)
      .filter((n) => n.item.seccion)
      .map((n) => nodoCompacto(n, padres.get(n) ?? null));
  };

  // "Más opciones" (el dueño, 07-nov): lo de la cuenta de quien está sentado
  // —instalar, avisos, tutoriales, ayuda, la clave y salir— va detrás de un
  // solo botón al pie. Sueltos debajo de los bloques eran hasta seis renglones
  // que se leían como pantallas del negocio y alargaban el menú.
  const panelMas = `${uid}-mas-opciones`;
  // «Mi punto de venta» (18-nov) va acá y no con Configuración: es cómo ve los
  // productos y cómo cobra quien está sentado, de su cuenta como los avisos.
  // Sólo el cajero del restaurante: el dueño lo cambia para todos en
  // Configuración › Punto de venta (ver `mi_pos` en permisos.ts).
  const conMiPos = puede("mi_pos");
  const enMas = pathname === "/notificaciones" || pathname === "/tutoriales" || pathname === "/mi-punto-de-venta";
  const elegir = (accion: () => void) => {
    setTip(null);
    setMasAbierto(false);
    accion();
  };
  const claseOpcion = (activa: boolean, peligrosa = false) =>
    [
      "flex w-full items-center gap-3 rounded-xl py-2.5 text-sm font-semibold transition-colors disabled:opacity-60",
      foco,
      compacta ? "justify-center px-0" : "px-3",
      activa
        ? "bg-barra-activo text-barra-texto"
        : peligrosa
          ? "text-barra-texto-2 hover:bg-danger hover:text-white"
          : "text-barra-texto-2 hover:bg-white/10 hover:text-barra-texto",
    ].join(" ");

  return (
    <nav
      ref={navRef}
      aria-label="Menú principal"
      onKeyDown={teclas}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div
        onScroll={() => setTip(null)}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-3"
      >
        {bloques.map((b, i) => {
          const rotulo = `${uid}-bloque-${b.bloque}`;
          return (
            <div
              key={b.bloque}
              className={
                i === 0 ? "" : compacta ? "mt-2 border-t border-white/15 pt-2" : "mt-4"
              }
            >
              {conTitulos && !compacta && (
                <p
                  id={rotulo}
                  className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-barra-texto-2"
                >
                  {TITULO_BLOQUE[b.bloque]}
                </p>
              )}
              <ul
                aria-labelledby={conTitulos && !compacta ? rotulo : undefined}
                className="flex flex-col gap-0.5"
              >
                {compacta ? compactos(b.nodos) : b.nodos.map((n) => nodo(n, null))}
              </ul>
            </div>
          );
        })}
      </div>

      {/* Fuera del scroll: el botón queda siempre a la vista al pie, aunque
          el menú sea largo (Inventario desplegado, el instituto), y lo que
          despliega se abre HACIA ARRIBA, achicando la lista de pantallas en
          vez de salirse por abajo de la pantalla del celular. */}
      <div
        onKeyDown={(e) => {
          // Escape pliega "Más opciones" y no cierra además el cajón del
          // celular: ese Escape lo escucha el Layout en el documento.
          if (e.key !== "Escape" || !masAbierto) return;
          e.stopPropagation();
          setMasAbierto(false);
          botonMas.current?.focus();
        }}
        className="shrink-0 border-t border-white/15 px-3 pb-3 pt-2"
      >
        {/* Cerrado queda `inert`, como los grupos: sus opciones no se
            alcanzan con Tab ni con las flechas, ni las lee el lector. */}
        <div
          id={panelMas}
          inert={!masAbierto}
          aria-hidden={masAbierto ? undefined : true}
          className={[
            "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
            masAbierto ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          ].join(" ")}
        >
          <div className="min-h-0 overflow-hidden">
            {/* Tope de alto: en un celular apaisado las opciones no entran. */}
            <div className="flex max-h-[45dvh] flex-col gap-0.5 overflow-y-auto pb-1">
              {onInstalar && (
                <button
                  type="button"
                  onClick={() => elegir(onInstalar)}
                  aria-label={compacta ? textoInstalar() : undefined}
                  data-fila=""
                  data-nav-id="instalar"
                  {...mostrarTip(textoInstalar())}
                  className={claseOpcion(false)}
                >
                  <Icon name="download" size={19} />
                  {!compacta && <span>{textoInstalar()}</span>}
                </button>
              )}

              {conMiPos && (
                <Link
                  to="/mi-punto-de-venta"
                  onClick={() => elegir(onNavegar)}
                  aria-label={compacta ? "Mi punto de venta" : undefined}
                  aria-current={pathname === "/mi-punto-de-venta" ? "page" : undefined}
                  data-fila=""
                  data-nav-id="mi-punto-de-venta"
                  {...mostrarTip("Mi punto de venta")}
                  className={claseOpcion(pathname === "/mi-punto-de-venta")}
                >
                  <Icon name="settings" size={19} />
                  {!compacta && <span>Mi punto de venta</span>}
                </Link>
              )}

              {/* Los avisos de cada uno (PLAN-PUSH §10.2): para cualquier rol.
                  Es un link y no un botón: es una pantalla. */}
              <Link
                to="/notificaciones"
                onClick={() => elegir(onNavegar)}
                aria-label={compacta ? "Notificaciones" : undefined}
                aria-current={pathname === "/notificaciones" ? "page" : undefined}
                data-fila=""
                data-nav-id="notificaciones"
                {...mostrarTip("Notificaciones")}
                className={claseOpcion(pathname === "/notificaciones")}
              >
                <Icon name="bell" size={19} />
                {!compacta && <span>Notificaciones</span>}
              </Link>

              <Link
                to="/tutoriales"
                onClick={() => elegir(onNavegar)}
                aria-label={compacta ? "Tutoriales" : undefined}
                aria-current={pathname === "/tutoriales" ? "page" : undefined}
                data-fila=""
                data-nav-id="tutoriales"
                {...mostrarTip("Tutoriales")}
                className={claseOpcion(pathname === "/tutoriales")}
              >
                <Icon name="video" size={19} />
                {!compacta && <span>Tutoriales</span>}
              </Link>

              {onAyuda && (
                <button
                  type="button"
                  onClick={() => elegir(onAyuda)}
                  aria-label={compacta ? "Ayuda" : undefined}
                  data-fila=""
                  data-nav-id="ayuda"
                  {...mostrarTip("Ayuda")}
                  className={claseOpcion(false)}
                >
                  <Icon name="pregunta" size={19} />
                  {!compacta && <span>Ayuda</span>}
                </button>
              )}

              {/* Cambiar la propia clave no depende de administrar usuarios
                  (API-12), salvo en el instituto (ver el Layout). */}
              {onCambiarPassword && (
                <button
                  type="button"
                  onClick={() => elegir(onCambiarPassword)}
                  aria-label={compacta ? "Cambiar mi contraseña" : undefined}
                  data-fila=""
                  data-nav-id="mi-password"
                  {...mostrarTip("Cambiar mi contraseña")}
                  className={claseOpcion(false)}
                >
                  <Icon name="lock" size={19} />
                  {!compacta && <span>Cambiar mi contraseña</span>}
                </button>
              )}

              {/* Qué versión tiene este equipo: para comparar con la publicada
                  cuando alguien dice "a mí no me aparece" (21-oct). */}
              {!compacta && (
                <p className="px-3 pt-1 text-[11px] text-barra-texto-2 opacity-70" title={VERSION_APP}>
                  Versión {versionLegible()}
                </p>
              )}
            </div>
          </div>
        </div>

        <button
          ref={botonMas}
          type="button"
          onClick={() => {
            setTip(null);
            setMasAbierto((v) => !v);
          }}
          aria-expanded={masAbierto}
          aria-controls={panelMas}
          aria-label={compacta ? "Más opciones" : undefined}
          data-fila=""
          data-nav-id="mas-opciones"
          {...mostrarTip("Más opciones")}
          className={[
            "flex w-full items-center gap-3 rounded-xl py-2.5 text-sm font-semibold transition-colors",
            foco,
            compacta ? "justify-center px-0" : "px-3",
            // Parado en Notificaciones o Tutoriales con el panel plegado, el
            // botón se enciende como el grupo que contiene la pantalla: si
            // no, el menú no diría dónde se está.
            masAbierto || enMas
              ? "bg-barra-activo text-barra-texto"
              : "text-barra-texto-2 hover:bg-white/10 hover:text-barra-texto",
          ].join(" ")}
        >
          <Icon name="masH" size={19} />
          {!compacta && (
            <>
              <span className="min-w-0 flex-1 text-left">Más opciones</span>
              {/* Abre hacia arriba: la flecha apunta para donde sale. */}
              <Icon
                name="chevronRight"
                size={16}
                className={[
                  "shrink-0 transition-transform duration-200 motion-reduce:transition-none",
                  masAbierto ? "rotate-90" : "-rotate-90",
                ].join(" ")}
              />
            </>
          )}
        </button>

        {/* "Cerrar sesión" suelto, debajo de "Más opciones" y siempre a la
            vista (el dueño, 08-nov): dentro del panel había que abrirlo para
            salir. */}
        <button
          type="button"
          onClick={() => {
            setTip(null);
            if (onCerrarSesion) onCerrarSesion();
            else logout();
          }}
          disabled={cerrandoSesion}
          aria-busy={cerrandoSesion || undefined}
          aria-label={compacta ? "Cerrar sesión" : undefined}
          data-fila=""
          data-nav-id="salir"
          {...mostrarTip("Cerrar sesión")}
          className={claseOpcion(false, true)}
        >
          <Icon name="logout" size={19} />
          {/* Mientras se pregunta por la caja lo dice: con el wifi lento
              son unos segundos, y un botón quieto se vuelve a tocar. */}
          {!compacta && <span>{cerrandoSesion ? "Revisando tu caja…" : "Cerrar sesión"}</span>}
        </button>
      </div>

      {compacta && tip && (
        <div
          role="tooltip"
          style={{ top: tip.top, left: tip.left }}
          className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-lg bg-texto px-2.5 py-1.5 text-xs font-semibold text-white shadow-lg"
        >
          {tip.texto}
        </div>
      )}
    </nav>
  );
}

/** Un ítem del menú: un link a su pantalla, con las teclas del árbol. */
function Fila({
  n,
  ...resto
}: { n: NodoMenu } & HTMLAttributes<HTMLElement>) {
  return <Link to={n.item.a} {...resto} />;
}
