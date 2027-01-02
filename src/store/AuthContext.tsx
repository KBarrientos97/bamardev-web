import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  CUPO_KEY,
  LICENCIA_KEY,
  NEGOCIO_KEY,
  USER_KEY,
  api,
  limpiarSesion,
  tokenStore,
} from "../lib/api";
import { apiMonedero } from "../lib/apiMonedero";
import { apiAcademia } from "../lib/academia/apiAcademia";
import { identificar, olvidarUsuario } from "../lib/telemetria";
import { olvidarCarta } from "../pages/salon/cartaGuardada";
import { olvidarDispositivoPush, sincronizarPushSilencioso } from "../lib/push/registroPush";
import { fijarMoneda } from "../lib/format";
import { reiniciarContador } from "../lib/pedidosWeb/contador";
import type { EntregaPedidosWeb } from "../lib/pedidosWeb/tipos";
import { aplicarTema } from "../lib/temas";
import { debeRenovar } from "../lib/sesion";
import {
  puede as puedeCapacidad,
  puedeVer,
  type Capacidad,
  type ContextoPermisos,
  type Seccion,
} from "../lib/permisos";
import { conPerfilDelEstado } from "../lib/perfilNegocio";
import { alTocarDeLaSesion, mismaConfigPos, normalizarConfigPos, type ConfigPos } from "../lib/configPos";
import { mismoConteo, normalizarConfigConteo } from "../lib/conteo";
import { mismasRecetas, produccionPrendida, recetasActivas, sesionRecetas } from "../lib/recetas/donde";
import type { Vocabulario } from "../lib/rubro";
import type { ConfigConteo, CupoEstado, EstadoLicencia, SesionNegocio, SesionRecetas, SesionUsuario } from "../types";

/** Alias del negocio: se recuerda para no re-tipearlo en cada login. */
const ALIAS_KEY = "bamardev_web_alias";

interface AuthValue {
  token: string | null;
  usuario: SesionUsuario | null;
  negocio: SesionNegocio | null;
  licencia: EstadoLicencia | null;
  /** Último alias usado, para prellenar el login. */
  aliasRecordado: string;
  /**
   * Rubro del negocio (`FARMACIA`, `RESTAURANTE`…). Decide qué secciones
   * existen y cómo se llaman las cosas; ver `lib/rubro.ts`.
   */
  rubro: string | undefined;
  /**
   * Las palabras propias del negocio (`perfil.vocabulario`), para pasarle a
   * `termino()`. `undefined` con un backend que no manda perfil: ahí `termino`
   * usa lo de `rubro.ts`.
   */
  vocabulario: Vocabulario | undefined;
  login: (username: string, password: string, negocio: string) => Promise<void>;
  logout: () => void;
  /** ¿Se muestra esta sección? Permisos ∩ plan ∩ rubro. */
  puede: (seccion: Seccion) => boolean;
  /**
   * false mientras una sesión guardada sin permisos los está pidiendo a
   * `/auth/me`: las rutas esperan en vez de mandar a "sin acceso" a alguien
   * que en un segundo va a tener su menú.
   */
  permisosListos: boolean;
  /**
   * false hasta que llegó (o falló) el primer `/licencia/estado` de esta
   * sesión. Una sesión vieja guardó `negocio.pedidosWeb` de cuando se abrió; un
   * enlace directo a «Pedidos web» no tiene que rebotar al inicio antes de que
   * llegue el dato fresco.
   */
  estadoListo: boolean;
  /** ¿El plan incluye esta capacidad? Para botones dentro de una pantalla. */
  incluye: (capacidad: Capacidad) => boolean;
  /**
   * Plan Emprendedor: el último contador del día y saldo conocidos (el
   * "snapshot" de §5.1). null = el backend no lo mandó; con `ilimitado` es un
   * plan sin cupo. En los dos casos nadie muestra ni bloquea nada.
   */
  cupo: CupoEstado | null;
  /** Pisa el snapshot con uno más nuevo (el de una venta, una cita o un 403). */
  actualizarCupo: (cupo: CupoEstado | null | undefined) => void;
  /** Lo pide de nuevo a `GET /monedero`. Sólo tiene sentido con cupo. */
  refrescarCupo: () => Promise<void>;
  /**
   * Pisa `negocio.usaDespacho` con lo recién guardado en Configuración ›
   * Tickets y despacho: "Despacho" se va (o vuelve) del menú de quien lo
   * cambió sin esperar al próximo ingreso.
   */
  fijarUsaDespacho: (usa: boolean) => void;
  /**
   * Pisa `negocio.usaAgregados` con lo recién guardado en Configuración ›
   * Inventario y stock: «Agregados» entra (o sale) del menú y el POS dibuja (o
   * deja de dibujar) la hoja de toppings sin esperar al próximo ingreso. Con
   * `dondeSeUsa` también pisa `agregadosEnPos` y `agregadosEnPagina` (§8.1); se
   * guardan ya efectivos: con el interruptor apagado quedan en `false`.
   */
  fijarUsaAgregados: (usa: boolean, dondeSeUsa?: { enPos?: boolean; enPagina?: boolean }) => void;
  /**
   * Pisa `negocio.pos` con lo recién guardado en Configuración › Punto de
   * venta: el POS de quien lo cambió se ve (y cobra) distinto sin volver a
   * entrar. Recibe la configuración ya completa (la respuesta del PATCH).
   */
  fijarConfigPos: (pos: ConfigPos) => void;
  /**
   * Pisa `negocio.conteo` con lo recién guardado en Configuración › Inventario
   * y stock › Conteo por categoría: la apertura, el cierre y la Supervisión de
   * quien lo cambió lo muestran (o dejan de mostrarlo) sin volver a entrar.
   */
  fijarConteo: (conteo: ConfigConteo) => void;
  /** El día de cierre del mes recién guardado (Configuración › Cierre del mes). */
  fijarDiaCierreMes: (dia: number) => void;
  /** Si se anota la comida que sobró, recién guardado (Configuración › Caja): con eso se ve su reporte. */
  fijarUsaSobras: (usa: boolean) => void;
  /**
   * Pisa `negocio.recetas` con lo recién guardado en Configuración › Inventario
   * y stock › Recetas y costo por plato (27-nov): Insumos, Movimientos,
   * Artículos y el punto de venta de quien lo cambió lo muestran (o dejan de
   * mostrarlo) sin volver a entrar.
   */
  fijarRecetas: (recetas: SesionRecetas) => void;
  /** La lista de features tras un ajuste del dueño que la cambia (insumos por servicio). */
  refrescarFeatures: (features: string[]) => void;
  /**
   * Pisa `negocio.pedidosWeb` con lo que acaba de publicar Mi página («Recibir
   * pedidos en el sistema»): «Pedidos web» sale (o se va) del menú sin esperar
   * al próximo chequeo de la licencia.
   */
  fijarPedidosWeb: (recibe: boolean) => void;
  /**
   * Vuelve a pedir a `/auth/me` cuántas sucursales activas tiene el negocio y lo
   * guarda en la sesión. Para después de crear, desactivar o pasar a depósito un
   * local: los papeles (recibo, comanda, cierre, WhatsApp) deciden con ese número
   * si llevan el nombre del local, y esperar al próximo chequeo (hasta 15 min)
   * los dejaría con el número viejo. Falla en silencio.
   */
  refrescarSucursalesActivas: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

function leer<T>(clave: string): T | null {
  const raw = localStorage.getItem(clave);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(tokenStore.get());
  const [estadoListo, setEstadoListo] = useState(false);
  const [usuario, setUsuario] = useState<SesionUsuario | null>(() =>
    leer<SesionUsuario>(USER_KEY),
  );
  const [negocio, setNegocio] = useState<SesionNegocio | null>(() =>
    leer<SesionNegocio>(NEGOCIO_KEY),
  );
  // Se rehidrata igual que el usuario: sin esto, un F5 borraba la licencia y
  // la barra de aviso desaparecía hasta el siguiente login — justo el día que
  // más hay que verla, el del vencimiento.
  const [licencia, setLicencia] = useState<EstadoLicencia | null>(() =>
    leer<EstadoLicencia>(LICENCIA_KEY),
  );
  const [aliasRecordado, setAlias] = useState(() => localStorage.getItem(ALIAS_KEY) ?? "");
  // Se rehidrata por lo mismo que la licencia: tras un F5 el POS tiene que
  // poder decidir si deja cobrar antes de que vuelva el primer chequeo.
  const [cupo, setCupo] = useState<CupoEstado | null>(() => leer<CupoEstado>(CUPO_KEY));
  /** D9: el dueño (u otro rol que no es docente) que también da clases. */
  const [dictaClases, setDictaClases] = useState(false);

  /**
   * Guarda el snapshot del cupo. Llega de cinco lados (login, estado de la
   * licencia, `/monedero`, la respuesta de cada venta o cita y el cuerpo del
   * 403) y todos lo pasan por acá, así que se guarda igual venga de donde venga.
   */
  const guardarCupo = useCallback((nuevo: CupoEstado | null | undefined) => {
    const valor = nuevo ?? null;
    try {
      if (valor) localStorage.setItem(CUPO_KEY, JSON.stringify(valor));
      else localStorage.removeItem(CUPO_KEY);
    } catch {
      /* sin almacenamiento: vale para esta pestaña y listo */
    }
    setCupo(valor);
  }, []);

  /**
   * Orden de los snapshots. Las consultas (`/monedero`, `/licencia/estado`)
   * pueden volver DESPUÉS de algo más nuevo: el POS pide el contador al
   * montarse, la cajera vende antes de que vuelva, y la respuesta vieja
   * (40/50) pisaba la de la venta (41/50). Peor: después de comprar créditos
   * un chequeo en vuelo podía devolver el saldo 0 y volver a bloquear, y tras
   * salir y entrar a otro negocio, el `/monedero` de la sesión anterior se
   * metía en la nueva. Cada consulta anota su turno al SALIR y sólo se aplica
   * si nada más nuevo se escribió mientras tanto.
   */
  const turnoCupo = useRef(0);
  const turnoAplicado = useRef(0);
  const pedirTurnoCupo = useCallback(() => ++turnoCupo.current, []);
  const aplicarConsulta = useCallback(
    (turno: number, nuevo: CupoEstado | null | undefined) => {
      if (turno < turnoAplicado.current) return;
      turnoAplicado.current = turno;
      guardarCupo(nuevo);
    },
    [guardarCupo],
  );

  /** Lo que ya es un hecho (una venta, una cita, un 403, el login): va siempre. */
  const actualizarCupo = useCallback(
    (nuevo: CupoEstado | null | undefined) => {
      turnoAplicado.current = ++turnoCupo.current;
      guardarCupo(nuevo);
    },
    [guardarCupo],
  );

  const refrescarCupo = useCallback(async () => {
    const turno = pedirTurnoCupo();
    aplicarConsulta(turno, await apiMonedero.monedero());
  }, [pedirTurnoCupo, aplicarConsulta]);

  // La moneda del negocio vale para todo el formateo; se fija al rehidratar.
  if (negocio?.moneda) fijarMoneda(negocio.moneda);
  // Igual que la moneda: el tema se aplica también al rehidratar, o un F5
  // devolvería la app al verde por defecto hasta el siguiente login. Va con el
  // negocio entero y no sólo el rubro: la paleta es la que eligió el panel
  // (`negocio.tema`), y el rubro es el respaldo. Como corre en cada render,
  // también repinta cuando `refrescarNegocio` trae un perfil nuevo.
  aplicarTema(negocio);

  const login = useCallback(async (username: string, password: string, alias: string) => {
    const res = await api.login(username, password, alias);
    // La carta del salón guardada es de la sesión anterior (otro usuario, otro local).
    olvidarCarta();
    // `perfilVersion` viaja en el estado de la licencia y no en el negocio:
    // si el login trae la licencia, se toma de ahí, y así el primer chequeo
    // del poller no repinta lo mismo que se acaba de pintar.
    const sesion =
      res.negocio && res.licencia ? conPerfilDelEstado(res.negocio, res.licencia) : res.negocio;
    tokenStore.set(res.accessToken);
    localStorage.setItem(USER_KEY, JSON.stringify(res.usuario));
    localStorage.setItem(NEGOCIO_KEY, JSON.stringify(sesion));
    localStorage.setItem(ALIAS_KEY, alias);
    if (res.licencia) localStorage.setItem(LICENCIA_KEY, JSON.stringify(res.licencia));
    // El contrato lo manda en la raíz; si un backend lo mandara sólo dentro de
    // la licencia, también sirve.
    actualizarCupo(res.cupo ?? res.licencia?.cupo);
    fijarMoneda(res.negocio?.moneda);
    aplicarTema(sesion);
    setToken(res.accessToken);
    setUsuario(res.usuario);
    setNegocio(sesion);
    setLicencia(res.licencia ?? null);
    setAlias(alias);
    identificar(alias, res.usuario.username, res.usuario.rol);
    // Push: si este navegador ya dio el permiso, registra su token con el
    // usuario nuevo (sin permiso no hace nada ni baja Firebase).
    void sincronizarPushSilencioso();
  }, [actualizarCupo]);

  const logout = useCallback(() => {
    // Antes de limpiar: con el JWT todavía a mano, el backend borra este
    // dispositivo para que no le lleguen avisos del usuario que se fue.
    olvidarDispositivoPush(tokenStore.get());
    // El conteo de pedidos web es de la sesión que se va: el siguiente negocio
    // de esta pestaña no tiene que ver el número del anterior (PW-21).
    reiniciarContador();
    limpiarSesion();
    olvidarUsuario();
    // La carta del salón es de este usuario y de su local: no se la sirve al próximo.
    olvidarCarta();
    // Vuelve al verde: el login no es de ningún negocio todavía, y quedarse
    // con el color del anterior confundiría a quien comparte la máquina.
    aplicarTema(null);
    setToken(null);
    setUsuario(null);
    setNegocio(null);
    setLicencia(null);
    setEstadoListo(false);
    // Lo que todavía esté en vuelo es de esta sesión: no tiene que volver.
    actualizarCupo(null);
  }, [actualizarCupo]);

  /**
   * Repinta el menú cuando el panel prende o apaga una sección.
   *
   * Hasta acá las features se leían una sola vez, en el login, y el token dura
   * 7 días: apagarle `gastos` a un cliente no le sacaba nada de la pantalla
   * hasta que cerrara sesión. El backend sí obedecía al instante —entraba a la
   * sección y comía un 403—, así que lo único desincronizado era lo que él
   * veía.
   *
   * **Una lista vacía no se aplica.** `permisos.ts` falla abierto sin features
   * (protege al negocio cuyos códigos todavía no se migraron): pisar la lista
   * buena con una vacía no apagaría el menú, lo encendería entero. Un backend
   * viejo que no manda el campo llega acá como `undefined` y tiene que dejar
   * todo como está, no abrir las puertas.
   */
  const refrescarFeatures = useCallback((features: string[] | undefined) => {
    if (!features || features.length === 0) return;
    setNegocio((previo) => {
      if (!previo) return previo;
      const antes = previo.features ?? [];
      // Comparación por contenido: sin esto, cada tick del poller crearía un
      // objeto nuevo y `contexto` se recalcularía cada 15 min para nada.
      const igual =
        antes.length === features.length && antes.every((f) => features.includes(f));
      if (igual) return previo;
      const actualizado = { ...previo, features };
      localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, []);

  /**
   * Lo mismo que `refrescarFeatures`, para la paleta y el perfil: si el panel
   * le cambia el color a un negocio, la pestaña abierta se repinta en el
   * próximo chequeo en vez de esperar al siguiente login. El repintado en sí
   * lo hace el `aplicarTema(negocio)` del render.
   */
  const refrescarPerfil = useCallback((estado: EstadoLicencia) => {
    setNegocio((previo) => {
      if (!previo) return previo;
      const actualizado = conPerfilDelEstado(previo, estado);
      if (actualizado !== previo) {
        localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      }
      return actualizado;
    });
  }, []);

  const fijarUsaDespacho = useCallback((usa: boolean) => {
    setNegocio((previo) => {
      if (!previo || previo.usaDespacho === usa) return previo;
      const actualizado = { ...previo, usaDespacho: usa };
      localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, []);

  const fijarUsaAgregados = useCallback((usa: boolean, dondeSeUsa?: { enPos?: boolean; enPagina?: boolean }) => {
    setNegocio((previo) => {
      if (!previo) return previo;
      // Efectivos: apagado el general, ninguno de los dos aplica. Sin el dato
      // (backend anterior) se conserva lo que había.
      const enPos = !usa ? false : (dondeSeUsa?.enPos ?? previo.agregadosEnPos);
      const enPagina = !usa ? false : (dondeSeUsa?.enPagina ?? previo.agregadosEnPagina);
      if ((previo.usaAgregados ?? false) === usa && previo.agregadosEnPos === enPos && previo.agregadosEnPagina === enPagina) return previo;
      const actualizado = {
        ...previo,
        usaAgregados: usa,
        ...(enPos !== undefined ? { agregadosEnPos: enPos } : {}),
        ...(enPagina !== undefined ? { agregadosEnPagina: enPagina } : {}),
      };
      localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, []);

  /**
   * Comparado por contenido y no por objeto: el chequeo de la licencia trae uno
   * nuevo cada 15 min y, si dice lo mismo, la sesión no cambia (el POS no se
   * redibuja para nada). Se guarda ya completo, así una sesión rehidratada
   * después de un F5 lee lo mismo que la que lo recibió.
   */
  const fijarConfigPos = useCallback((pos: unknown) => {
    setNegocio((previo) => {
      if (!previo) return previo;
      // Un backend que todavía no manda «Al tocar un plato» (9-dic) no debe
      // dejarlo en «directo» al guardar: se queda con lo que dice la sesión.
      const sinDato = alTocarDeLaSesion(previo.recetas);
      const nueva = normalizarConfigPos(pos, sinDato);
      if (previo.pos && mismaConfigPos(normalizarConfigPos(previo.pos, sinDato), nueva)) return previo;
      const actualizado = { ...previo, pos: nueva };
      localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, []);

  /** Igual que `fijarConfigPos`: por contenido, para que el chequeo de la licencia no redibuje la caja si dice lo mismo. */
  const fijarConteo = useCallback((conteo: unknown) => {
    const nuevo = normalizarConfigConteo(conteo);
    setNegocio((previo) => {
      if (!previo) return previo;
      if (previo.conteo && mismoConteo(normalizarConfigConteo(previo.conteo), nuevo)) return previo;
      const actualizado = { ...previo, conteo: nuevo };
      localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, []);

  /** Igual que `fijarConteo`: por contenido, para que el chequeo de la licencia no redibuje nada si dice lo mismo. */
  const fijarRecetas = useCallback((recetas: unknown) => {
    const nuevas = sesionRecetas(recetas);
    setNegocio((previo) => {
      if (!previo) return previo;
      if (previo.recetas && mismasRecetas(sesionRecetas(previo.recetas), nuevas)) return previo;
      const actualizado = { ...previo, recetas: nuevas };
      localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, []);

  /**
   * Cómo se entregan los pedidos de la página (`negocio.entregaPedidosWeb` y
   * `servicioDeliveryExterno`, PLAN-DELIVERY-EXTERNO §2.6): sigue a `/licencia/estado`
   * para que un cambio hecho en el panel llegue a la sesión abierta.
   */
  const fijarEntregaPedidos = useCallback((entrega: EntregaPedidosWeb, servicio: string | null) => {
    setNegocio((previo) => {
      if (!previo) return previo;
      if ((previo.entregaPedidosWeb ?? "PROPIO") === entrega && (previo.servicioDeliveryExterno ?? null) === servicio) return previo;
      const actualizado = { ...previo, entregaPedidosWeb: entrega, servicioDeliveryExterno: servicio };
      localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, []);

  /** La variante del rubro (`negocio.variante`): sigue a `/licencia/estado` como `pedidosWeb`. */
  const fijarVariante = useCallback((variante: string | null) => {
    setNegocio((previo) => {
      if (!previo || (previo.variante ?? null) === variante) return previo;
      const actualizado = { ...previo, variante };
      localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, []);

  /** Qué día cierra el mes (`negocio.diaCierreMes`): sigue a `/licencia/estado` como la variante. */
  const fijarDiaCierreMes = useCallback((dia: number) => {
    setNegocio((previo) => {
      if (!previo || (previo.diaCierreMes ?? 0) === dia) return previo;
      const actualizado = { ...previo, diaCierreMes: dia };
      localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, []);

  /** `negocio.usaSobras`: sigue a `/licencia/estado` como el cierre del mes. */
  const fijarUsaSobras = useCallback((usa: boolean) => {
    setNegocio((previo) => {
      if (!previo || (previo.usaSobras ?? false) === usa) return previo;
      const actualizado = { ...previo, usaSobras: usa };
      localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, []);

  const fijarPedidosWeb = useCallback((recibe: boolean) => {
    setNegocio((previo) => {
      if (!previo || previo.pedidosWeb === recibe) return previo;
      const actualizado = { ...previo, pedidosWeb: recibe };
      localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, []);

  /**
   * Cuántas sucursales activas tiene el negocio (`/auth/me` y el login). Lo
   * necesitan el usuario ASIGNADO a un local, que no puede listarlas, y los
   * papeles de todos (recibo, comanda, cierre), que deciden con él si llevan el
   * nombre del local. Sólo se guarda un número: otra cosa (un backend viejo) no
   * pisa lo que hay.
   */
  const fijarSucursalesActivas = useCallback((cantidad: number | undefined) => {
    if (typeof cantidad !== "number") return;
    setNegocio((previo) => {
      if (!previo || previo.sucursalesActivas === cantidad) return previo;
      const actualizado = { ...previo, sucursalesActivas: cantidad };
      localStorage.setItem(NEGOCIO_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, []);

  const refrescarSucursalesActivas = useCallback(async () => {
    try {
      const me = await api.me();
      fijarSucursalesActivas(me?.sucursalesActivas);
    } catch {
      // Dato accesorio: falla cerrado, se queda el número que había.
    }
  }, [fijarSucursalesActivas]);

  /**
   * Trae de `/auth/me` los permisos y el rol (PLAN-ROLES-NEGOCIO §8) y los
   * guarda en la sesión. El rol viaja junto con los permisos: si el dueño le
   * renombra el rol a alguien o se lo cambia, la etiqueta de la cabecera
   * cambia con el menú y no recién en el próximo login.
   */
  const traerPermisos = useCallback(async (version?: string) => {
    const me = await api.me();
    fijarSucursalesActivas(me.sucursalesActivas);
    if (!me.permisos) return;
    setUsuario((previo) => {
      if (!previo) return previo;
      const actualizado: SesionUsuario = {
        ...previo,
        rol: me.rol ?? previo.rol,
        rolId: me.rolId ?? previo.rolId,
        rolNombre: me.rolNombre ?? previo.rolNombre,
        esAdministrador: me.esAdministrador ?? previo.esAdministrador,
        permisos: me.permisos,
        permisosPropios: me.permisosPropios ?? [],
        permisosVersion: me.permisosVersion ?? version ?? previo.permisosVersion,
      };
      localStorage.setItem(USER_KEY, JSON.stringify(actualizado));
      return actualizado;
    });
  }, [fijarSucursalesActivas]);

  /**
   * Una sesión guardada antes de que el backend mandara permisos no tiene con
   * qué decidir nada: se piden una vez, al montar. Si no vienen (o falla), la
   * sesión queda sin acceso — no hay respaldo por nombre de rol.
   */
  const sinPermisos = !!usuario && !usuario.permisos;
  const [pidiendoPermisos, setPidiendoPermisos] = useState(sinPermisos);
  useEffect(() => {
    if (!token || !sinPermisos) return;
    let vivo = true;
    setPidiendoPermisos(true);
    traerPermisos()
      .catch(() => undefined)
      .finally(() => {
        if (vivo) setPidiendoPermisos(false);
      });
    return () => {
      vivo = false;
    };
  }, [token, sinPermisos, traerPermisos]);
  const permisosListos = !sinPermisos || !pidiendoPermisos;

  /**
   * Lo mismo cuando cambian (PLAN-ROLES §8.1): si la huella que manda
   * `/licencia/estado` no es la de la sesión —el dueño editó el rol, se lo
   * cambió, el plan sumó una feature—, se vuelven a pedir a `/auth/me` sin
   * cerrar la sesión. Sin huella no se hace nada.
   */
  const versionPermisos = usuario?.permisosVersion;
  const refrescarPermisos = useCallback(
    (version: string | undefined) => {
      if (!version || version === versionPermisos) return;
      traerPermisos(version).catch(() => undefined);
    },
    [versionPermisos, traerPermisos],
  );

  /**
   * Revalida la licencia contra el backend: al abrir la pestaña y cada 15 min.
   * Es el equivalente al `LicenciaGuard.chequear()` del onResume de Android.
   *
   * El corte duro por licencia vencida ya lo hace el interceptor en cualquier
   * request (`jwt.strategy` responde 403 en todos), así que esto NO es lo que
   * bloquea: es lo que mantiene fresca la barra de aviso en una pestaña que
   * quedó abierta desde ayer, y lo que echa a quien no toca nada en horas.
   */
  // El número de sucursales de la sesión lo usan el asignado (que no puede
  // listarlas) y los papeles de todos. Una sesión anterior al deploy no lo tiene
  // y puede quedar viejo si se abre o se cierra un local, así que se renueva con
  // este mismo chequeo, para quien sea. (El único pedido de más a `/auth/me`.)
  useEffect(() => {
    if (!token) return;
    let vivo = true;

    const revisar = () => {
      // `Promise.resolve().then` para que un `api.me` ausente o roto no
      // reviente el chequeo: es un dato accesorio y falla cerrado.
      Promise.resolve()
        .then(() => api.me())
        .then((me) => vivo && fijarSucursalesActivas(me.sucursalesActivas))
        .catch(() => undefined);
      // La sesión no vence mientras se usa (PLAN-MARCADO-QR §0.7 F5): con un
      // token de más de un día se pide uno nuevo. Si falla (un backend sin la
      // ruta, la red), se sigue con el de siempre.
      const actual = tokenStore.get();
      if (debeRenovar(actual)) {
        api
          .renovarSesion()
          .then((r) => {
            if (!vivo || tokenStore.get() !== actual) return;
            tokenStore.set(r.accessToken);
            setToken(r.accessToken);
          })
          .catch(() => undefined);
      }
      const turno = pedirTurnoCupo();
      api
        .licencia()
        .then((estado) => {
          if (!vivo) return;
          localStorage.setItem(LICENCIA_KEY, JSON.stringify(estado));
          setLicencia(estado);
          refrescarFeatures(estado.features);
          refrescarPerfil(estado);
          // Un backend viejo no manda el campo: ahí se queda con lo que hay.
          if (typeof estado.pedidosWeb === "boolean") fijarPedidosWeb(estado.pedidosWeb);
          // Igual: la sesión abierta se entera si el ajuste se cambió desde otro equipo.
          if (typeof estado.usaAgregados === "boolean") {
            fijarUsaAgregados(estado.usaAgregados, { enPos: estado.agregadosEnPos, enPagina: estado.agregadosEnPagina });
          }
          // Lo mismo con el punto de venta: si el dueño lo cambió en otro equipo,
          // la caja abierta lo toma en el próximo chequeo. Sin el campo (backend
          // viejo) se queda con lo que trajo el login.
          if (estado.pos && typeof estado.pos === "object") fijarConfigPos(estado.pos);
          // Y el conteo por categoría, igual: sin el campo (backend viejo) queda lo del login.
          if (estado.conteo && typeof estado.conteo === "object") fijarConteo(estado.conteo);
          // Las recetas del plato, igual (sólo viajan en el restaurante): sin el campo queda lo del login.
          if (estado.recetas && typeof estado.recetas === "object") fijarRecetas(estado.recetas);
          // Ausente (un backend viejo) = repartidores propios, como siempre.
          if (estado.entregaPedidosWeb !== undefined || estado.servicioDeliveryExterno !== undefined) {
            fijarEntregaPedidos(estado.entregaPedidosWeb ?? "PROPIO", estado.servicioDeliveryExterno ?? null);
          }
          if (estado.variante !== undefined) fijarVariante(estado.variante);
          if (typeof estado.diaCierreMes === "number") fijarDiaCierreMes(estado.diaCierreMes);
          if (typeof estado.usaSobras === "boolean") fijarUsaSobras(estado.usaSobras);
          refrescarPermisos(estado.permisosVersion);
          // El contador viaja en este mismo estado: cada 15 min y al volver a
          // la pestaña llega el del día, aunque nadie haya vendido acá.
          aplicarConsulta(turno, estado.cupo);
          setEstadoListo(true);
        })
        // Falla abierto, igual que Android: un error de red no puede dejar al
        // cajero trabado. Si la licencia de verdad venció, el próximo request
        // que haga responde 403 y ahí sí se corta.
        .catch(() => {
          if (vivo) setEstadoListo(true);
        });
    };

    revisar();
    const id = setInterval(revisar, 15 * 60 * 1000);
    // Volver a la pestaña después de un rato es cuando más probable es que la
    // licencia haya cambiado (la reactivaron, o venció mientras no miraba).
    const alVolver = () => {
      if (document.visibilityState === "visible") revisar();
    };
    document.addEventListener("visibilitychange", alVolver);

    return () => {
      vivo = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [
    token,
    fijarSucursalesActivas,
    refrescarFeatures,
    refrescarPerfil,
    fijarPedidosWeb,
    fijarUsaAgregados,
    fijarConfigPos,
    fijarConteo,
    fijarRecetas,
    fijarEntregaPedidos,
    fijarVariante,
    fijarDiaCierreMes,
    fijarUsaSobras,
    refrescarPermisos,
    pedirTurnoCupo,
    aplicarConsulta,
  ]);

  // Reidentifica en PostHog tras un F5: el usuario se rehidrata de
  // localStorage sin pasar por `login`, y sin esto los errores de esa sesión
  // quedarían anónimos.
  // Al abrir la app con sesión: el token de push puede haber cambiado (FCM lo
  // rota). Sólo llama al API si cambió algo; sin permiso, ni eso.
  useEffect(() => {
    if (usuario) void sincronizarPushSilencioso();
    // Una vez por usuario: cambiar de usuario es otro login.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario?.id]);

  useEffect(() => {
    if (usuario && aliasRecordado) {
      identificar(aliasRecordado, usuario.username, usuario.rol);
    }
    // Sólo al montar: `login` ya identifica por su cuenta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // D9 (revisión del 08-nov): en un instituto, quien pasa lista sobre todo el
  // instituto (el dueño, la coordinación) pregunta si además dicta clases: si
  // tiene módulos asignados, ve «Mis clases». El docente (PROPIO) ya la ve, y
  // los demás rubros ni preguntan. Si falla, sigue sin la entrada.
  const preguntaSiDicta =
    negocio?.tipoNegocio === "ACADEMIA" &&
    !!usuario?.permisos?.includes("asistencia.registrar") &&
    !usuario?.permisosPropios?.includes("asistencia.registrar");
  useEffect(() => {
    if (!token || !preguntaSiDicta) {
      setDictaClases(false);
      return;
    }
    let vivo = true;
    apiAcademia
      .soyDocente()
      .then((r) => vivo && setDictaClases(r.dicta === true))
      .catch(() => vivo && setDictaClases(false));
    return () => {
      vivo = false;
    };
  }, [token, preguntaSiDicta, usuario?.id]);

  const contexto = useMemo<ContextoPermisos | null>(
    () =>
      usuario
        ? {
            features: negocio?.features,
            rubro: negocio?.tipoNegocio,
            // Lo único que decide qué ve cada quien (PLAN-ROLES-NEGOCIO).
            permisos: usuario.permisos,
            permisosPropios: usuario.permisosPropios,
            dictaClases,
            pedidosWeb: negocio?.pedidosWeb === true,
            usaAgregados: negocio?.usaAgregados === true,
            // «Costos de platos» se ve sólo con las recetas prendidas (27-nov).
            recetas: recetasActivas(negocio),
            // «Producción», además, con «Preparaciones y producción» (29-nov).
            produccion: produccionPrendida(negocio),
            // «Traspasos» se ve sólo si hay otra sucursal a dónde mandar (27-dic).
            sucursalesActivas: negocio?.sucursalesActivas,
          }
        : null,
    [usuario, negocio, dictaClases],
  );

  const puede = useCallback(
    (seccion: Seccion) => (contexto ? puedeVer(contexto, seccion) : false),
    [contexto],
  );

  const incluye = useCallback(
    (capacidad: Capacidad) => (contexto ? puedeCapacidad(contexto, capacidad) : false),
    [contexto],
  );

  const value = useMemo(
    () => ({
      token,
      usuario,
      negocio,
      licencia,
      aliasRecordado,
      rubro: negocio?.tipoNegocio,
      vocabulario: negocio?.perfil?.vocabulario,
      login,
      logout,
      puede,
      incluye,
      permisosListos,
      estadoListo,
      cupo,
      actualizarCupo,
      refrescarCupo,
      fijarUsaDespacho,
      fijarUsaAgregados,
      fijarConfigPos,
      fijarConteo,
      fijarDiaCierreMes,
      fijarUsaSobras,
      fijarRecetas,
      refrescarFeatures,
      fijarPedidosWeb,
      refrescarSucursalesActivas,
    }),
    [
      token,
      usuario,
      negocio,
      licencia,
      aliasRecordado,
      login,
      logout,
      puede,
      incluye,
      permisosListos,
      estadoListo,
      cupo,
      actualizarCupo,
      refrescarCupo,
      fijarUsaDespacho,
      fijarUsaAgregados,
      fijarConfigPos,
      fijarConteo,
      fijarDiaCierreMes,
      fijarUsaSobras,
      fijarRecetas,
      refrescarFeatures,
      fijarPedidosWeb,
      refrescarSucursalesActivas,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
/**
 * La sesión si hay un `AuthProvider` arriba, o null. La usan las piezas de la
 * fase 4 de belleza que se enchufan dentro de pantallas que también se montan
 * sueltas (en sus tests, por ejemplo): sin sesión, simplemente no se dibujan.
 */
export function useAuthOpcional(): AuthValue | null {
  return useContext(AuthContext);
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  return ctx;
}
