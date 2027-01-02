import { lazy, Suspense, useEffect, useRef } from "react";
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import AtajaErrores from "./components/AtajaErrores";
import Layout from "./components/Layout";
import { RUTA_CAJA, RUTA_COBRAR, RUTA_CONFIG_RAPIDA, RUTA_SEDES } from "./lib/academia/vista";
import { ConPestanasConfig, InicioConfig } from "./pages/academia/config/ConfigAcademia";
import { ConPestanasDocentes, ConPestanasEstudiantes } from "./pages/academia/Pestanas";
import { RUTA_AGENDA_PRONTO, rutaInicial, veReportes, veSoloSuAgenda, type Seccion } from "./lib/permisos";
import { RUTA_CONFIGURACION, veConfiguracion } from "./lib/configuracion";
import { esBelleza, esFarmacia, esPasteleria } from "./lib/rubro";
import AgendaPronto from "./pages/AgendaPronto";
import Creditos from "./pages/Creditos";
import Gastos from "./pages/Gastos";
import GastosFijos from "./pages/GastosFijos";
import Login from "./pages/Login";
import PagarLicencia from "./pages/PagarLicencia";
import Usuarios from "./pages/Usuarios";
import Roles from "./pages/roles/Roles";
import Personal from "./pages/Personal";
import Agenda from "./pages/agenda/Agenda";
import Clientes from "./pages/agenda/Clientes";
import MiAgenda from "./pages/agenda/MiAgenda";
import Reservas from "./pages/agenda/Reservas";
import Solicitudes from "./pages/agenda/Solicitudes";
import Comisiones from "./pages/agenda/comisiones/Comisiones";
import Almacenes from "./pages/inventario/Almacenes";
import Categorias from "./pages/inventario/Categorias";
import Dashboard from "./pages/inventario/Dashboard";
import Insumos from "./pages/inventario/Insumos";
import Mesas from "./pages/inventario/Mesas";
import Movimientos from "./pages/inventario/Movimientos";
import Productos from "./pages/inventario/Productos";
import Pos from "./pages/pos/Pos";
import BuscarMedicamento from "./pages/farmacia/BuscarMedicamento";
import DashboardFarmacia from "./pages/farmacia/DashboardFarmacia";
import GastosFarmacia from "./pages/farmacia/GastosFarmacia";
import Encargos from "./pages/farmacia/Encargos";
import FormMercaderia from "./pages/farmacia/FormMercaderia";
import FormTransferencia from "./pages/farmacia/FormTransferencia";
import ImportarMedicamentos from "./pages/farmacia/ImportarMedicamentos";
import MovimientosFarmacia from "./pages/farmacia/MovimientosFarmacia";
import Vencimientos from "./pages/farmacia/Vencimientos";
import LibroControlados from "./pages/farmacia/LibroControlados";
import Proveedores from "./pages/farmacia/Proveedores";
import VentaFarmaciaProvider from "./pages/farmacia/VentaFarmaciaProvider";
import Repartidor from "./pages/repartidor/Repartidor";
import PedidosWeb from "./pages/pedidos-web/PedidosWeb";
import PanelMesero from "./pages/salon/PanelMesero";
import ConfigAgenda from "./pages/agenda/config/ConfigAgenda";
import ConfigNegocio from "./pages/agenda/config/ConfigNegocio";
import FichasSucursales from "./pages/sucursales/FichasSucursales";
import { AuthProvider, useAuth } from "./store/AuthContext";
import { SucursalesProvider } from "./lib/SucursalesProvider";
import { useNavegarDesdePush } from "./lib/push/useNavegarDesdePush";
import { ActualizarAlNavegar, useRecargarSiQuedoVieja } from "./lib/pwa/actualizarAlNavegar";

/*
 * La app del negocio: sesión, login, menú y todas sus pantallas. Se baja
 * aparte, sólo cuando se entra a ella (ver App.tsx): las páginas públicas
 * —la del negocio, la reserva, las promos— no la cargan nunca.
 */

// Página del negocio: el editor y los enlaces cortos se bajan sólo si se usan.
const QrDeCobro = lazy(() => import("./pages/QrDeCobro"));
// De la cuenta, para cualquiera: trae Firebase sólo cuando se activa.
const Notificaciones = lazy(() => import("./pages/Notificaciones"));
const Tutoriales = lazy(() => import("./pages/Tutoriales"));
const MiPagina = lazy(() => import("./pages/pagina/MiPagina"));
const MisEnlaces = lazy(() => import("./pages/pagina/MisEnlaces"));
const MiAsistente = lazy(() => import("./pages/pagina/MiAsistente"));
const Promociones = lazy(() => import("./pages/promociones/Promociones"));
const Retencion = lazy(() => import("./pages/clientes/Retencion"));
// Belleza fase 4: sólo se bajan en un salón que las tiene prendidas.
const GiftCards = lazy(() => import("./pages/belleza/GiftCards"));
const Propinas = lazy(() => import("./pages/belleza/Propinas"));
const RecetasServicio = lazy(() => import("./pages/belleza/RecetasServicio"));
// Billar: sólo se baja en un negocio con el extra.
const RutasBillar = lazy(() => import("./pages/billar/RutasBillar"));
const SupervisionBillar = lazy(() => import("./pages/billar/supervision/Supervision"));
const ClubBillar = lazy(() => import("./pages/billar/club/Club"));
// Farmacia (11-nov): la Supervisión del administrador y la Toma de inventario.
const SupervisionFarmacia = lazy(() => import("./pages/farmacia/supervision/Supervision"));
const TomaInventario = lazy(() => import("./pages/farmacia/toma/TomaInventario"));
// Supervisión del local (12-nov): la del restaurante y los negocios de mostrador.
const SupervisionLocal = lazy(() => import("./pages/supervision/Supervision"));
const PantallaSalonBillar = lazy(() => import("./pages/billar/PantallaSalon"));
const MesasBillar = lazy(() => import("./pages/billar/admin/MesasBillar"));
// Tickets y despacho (extra `tickets_pedido`): sólo se bajan en un restaurante que lo tiene.
const TicketsPedidos = lazy(() => import("./pages/tickets/TicketsPedidos"));
const Despacho = lazy(() => import("./pages/tickets/Despacho"));
const MenuDigital = lazy(() => import("./pages/menu-digital/MenuDigital"));
const ConfigRecibo = lazy(() => import("./pages/menu-digital/ConfigRecibo"));
// «Configuración» del restaurante (15-nov): la lista de sus opciones.
const Configuracion = lazy(() => import("./pages/configuracion/Configuracion"));
const ConfigPuntoDeVenta = lazy(() => import("./pages/configuracion/ConfigPuntoDeVenta"));
const ConfigCaja = lazy(() => import("./pages/configuracion/ConfigCaja"));
const CierreDelMes = lazy(() => import("./pages/configuracion/CierreDelMes"));
const ConfigInventario = lazy(() => import("./pages/inventario/ConfigInventario"));
const Agregados = lazy(() => import("./pages/inventario/Agregados"));
// «Costos de platos» (recetas del plato, 27-nov): sólo con las recetas prendidas.
const CostosPlatos = lazy(() => import("./pages/inventario/CostosPlatos"));
// «Producción» (preparados, 29-nov): además con «Preparaciones y producción».
const Produccion = lazy(() => import("./pages/inventario/Produccion"));
// «Mermas» del restaurante (29-nov): con las recetas prendidas. No es la de la farmacia.
const MermasInventario = lazy(() => import("./pages/inventario/Mermas"));
// Finanzas › «Día a día» y las metas de ahorro (2-dic): sólo en el restaurante.
const DiaADia = lazy(() => import("./pages/finanzas/DiaADia"));
const Socios = lazy(() => import("./pages/finanzas/socios/Socios"));
const MiPlata = lazy(() => import("./pages/finanzas/plata/MiPlata"));
const ConfigTickets = lazy(() => import("./pages/tickets/ConfigTickets"));
// Marcado de asistencia (extra `marcado_qr`): el lector trae la cámara y jsqr.
const Marcar = lazy(() => import("./pages/marcado/Marcar"));
const AsistenciaHoy = lazy(() => import("./pages/marcado/Asistencia"));
const AsistenciaPersona = lazy(() => import("./pages/marcado/AsistenciaPersona"));
const ConfigMarcado = lazy(() => import("./pages/marcado/ConfigMarcado"));
// Jaulas de espera (rubro Mascotas, feature `jaulas`): sólo se bajan en una peluquería de mascotas.
const Jaulas = lazy(() => import("./pages/jaulas/Jaulas"));
const HistorialJaulas = lazy(() => import("./pages/jaulas/HistorialJaulas"));
const ConfigJaulas = lazy(() => import("./pages/jaulas/ConfigJaulas"));
// Traspaso de productos entre sucursales (27-dic-2026): rubros con agenda.
const Traspasos = lazy(() => import("./pages/inventario/Traspasos"));
// Reportes: veintipico de pantallas con sus gráficos; se bajan al entrar.
const Reportes = lazy(() => import("./pages/reportes/Reportes"));
// Educación (PLAN-ACADEMIAS-TECNICO §8): sólo se bajan en un instituto.
const GruposAcademia = lazy(() => import("./pages/academia/Grupos"));
const CalendarioAcademia = lazy(() => import("./pages/academia/Calendario"));
const SupervisionAcademia = lazy(() => import("./pages/academia/Supervision"));
const MisClases = lazy(() => import("./pages/academia/docente/MisClases"));
const MisAlumnosDocente = lazy(() => import("./pages/academia/docente/MisAlumnos"));
const MiQrDocente = lazy(() => import("./pages/academia/docente/MiQr"));
const PasarLista = lazy(() => import("./pages/academia/docente/PasarLista"));
const NotasAcademia = lazy(() => import("./pages/academia/Notas"));
const PlanillaMes = lazy(() => import("./pages/academia/planilla/PlanillaMes"));
const PlanillaDocente = lazy(() => import("./pages/academia/planilla/PlanillaDocente"));
const DocentesAcademia = lazy(() => import("./pages/academia/Docentes"));
const FotosAcademia = lazy(() => import("./pages/academia/control/Fotos"));
const ReportesAcademia = lazy(() => import("./pages/academia/control/Reportes"));
const GrupoAcademia = lazy(() => import("./pages/academia/Grupo"));
const AlumnosAcademia = lazy(() => import("./pages/academia/Alumnos"));
const FichaAlumno = lazy(() => import("./pages/academia/FichaAlumno"));
const Preinscripciones = lazy(() => import("./pages/academia/Preinscripciones"));
const CobranzaAcademia = lazy(() => import("./pages/academia/Cobranza"));
const CobrarAcademia = lazy(() => import("./pages/academia/Cobrar"));
const CarrerasAcademia = lazy(() => import("./pages/academia/config/Carreras"));
const AjustesAcademia = lazy(() => import("./pages/academia/config/AjustesAcademia"));
const ConfiguracionRapida = lazy(() => import("./pages/academia/PrimerosPasos"));
const SedesAcademia = lazy(() => import("./pages/academia/config/Sedes").then((m) => ({ default: m.SedesConfig })));
// Nutrición (22-nov): la evaluación de pacientes, sólo se baja en un consultorio.
const RutasNutricion = lazy(() => import("./pages/nutricion/RutasNutricion"));
// El seguimiento del tratamiento (23-nov), en su propio paquete: el Médico no baja la evaluación.
const RutasSeguimiento = lazy(() => import("./pages/nutricion/seguimiento/RutasSeguimiento"));
const ReportesNutricion = lazy(() => import("./pages/nutricion/reportes/ReportesNutricion"));

// Pastelería (PLAN-TORTAS, fase 4): su punto de venta, los pedidos por encargo
// y las listas por tamaño. Sólo se bajan en una pastelería.
const PosPasteleria = lazy(() => import("./pages/pasteleria/PosPasteleria"));
const PedidosEncargo = lazy(() => import("./pages/pasteleria/Pedidos"));
const DetallePedido = lazy(() => import("./pages/pasteleria/DetallePedido"));
const EditarPedido = lazy(() => import("./pages/pasteleria/EditarPedido"));
const AjustesPedidos = lazy(() => import("./pages/pasteleria/AjustesPedidos"));
const PreciosPorTamano = lazy(() => import("./pages/pasteleria/PreciosPorTamano"));
const CargarProduccion = lazy(() => import("./pages/pasteleria/Produccion"));

/** Una pantalla de la pastelería: con su sección y bajada aparte. */
function Pasteleria({ seccion, children }: { seccion: Seccion; children: React.ReactNode }) {
  return (
    <Protegida seccion={seccion}>
      <Suspense fallback={null}>{children}</Suspense>
    </Protegida>
  );
}

/**
 * El punto de venta. La pastelería vende desde el suyo (por tamaños, extras y
 * pedidos, y sólo con internet); los demás rubros, el POS de siempre. Se elige
 * acá y no adentro, como Movimientos: el POS común no se entera de que existe.
 */
function PosSegunRubro() {
  const { rubro } = useAuth();
  if (!esPasteleria(rubro)) return <Pos />;
  return (
    <Suspense fallback={null}>
      <PosPasteleria />
    </Suspense>
  );
}

/** Una pantalla de la academia: con su sección y bajada aparte. */
/** Supervisión se abre con cualquiera de sus dos permisos; cada pestaña pide el suyo. */
function SupervisionDelInstituto() {
  const { puede } = useAuth();
  return (
    <Academia seccion={puede("academia_supervision") ? "academia_supervision" : "academia_control"}>
      <SupervisionAcademia />
    </Academia>
  );
}

function Academia({ seccion, children }: { seccion: Seccion; children: React.ReactNode }) {
  return (
    <Protegida seccion={seccion}>
      <Suspense fallback={null}>{children}</Suspense>
    </Protegida>
  );
}

/**
 * Almacenes es la pantalla de stock de los demás rubros. En el instituto las
 * sedes tienen la suya, en Configuración: un enlace viejo a Almacenes lleva ahí.
 */
function AlmacenesORedirige() {
  const { rubro } = useAuth();
  if (rubro === "ACADEMIA") return <Navigate to={RUTA_SEDES} replace />;
  return (
    <Protegida seccion="almacenes">
      <Almacenes />
    </Protegida>
  );
}

/** Una ruta que se mudó: lleva a la nueva con lo que traía (`?inscripcion=…`). */
function RedirigeConBusqueda({ a }: { a: string }) {
  const { search } = useLocation();
  return <Navigate to={`${a}${search}`} replace />;
}

/**
 * Reportes es la única pantalla de reportes (13-oct-2026) y entra quien ve al
 * menos uno (`veReportes`): también la recepción, que tiene los de la agenda
 * sin el permiso general. Adentro, cada reporte pide lo suyo.
 */
function ProtegidaReportes({ children }: { children: React.ReactNode }) {
  const { puede } = useAuth();
  if (!veReportes(puede)) return <Inicio />;
  return <>{children}</>;
}

/**
 * La lista de Configuración (15-nov) se abre con al menos una opción que esa
 * persona vea, y sólo en el restaurante: si no, al inicio, como cualquier ruta
 * que no existe.
 */
function ProtegidaConfiguracion({ children }: { children: React.ReactNode }) {
  const { puede, rubro } = useAuth();
  if (!veConfiguracion(puede, rubro)) return <Inicio />;
  return <>{children}</>;
}

/** Manda a cada quien a su pantalla, según sus permisos (ver `rutaInicial`). */
function Inicio() {
  const { usuario, negocio } = useAuth();
  if (!usuario) return <Navigate to="/" replace />;
  const destino = rutaInicial({
    features: negocio?.features,
    rubro: negocio?.tipoNegocio,
    permisos: usuario.permisos,
    permisosPropios: usuario.permisosPropios,
  });
  return <Navigate to={destino} replace />;
}

/**
 * Ni los permisos ni el plan habilitan una sola sección. Pasa con un rol sin
 * permisos (un "Ayudante" al que le dieron acceso) o una cuenta mal
 * configurada; sin esta pantalla el usuario vería un blanco y no sabría a
 * quién reclamarle.
 */
function SinAcceso() {
  const { usuario, negocio, logout } = useAuth();
  // Una sección nueva que la app guardada todavía no conoce también termina
  // acá (el acceso de despacho con la app del 27-oct): con otra versión
  // publicada, se recarga sola antes de que alguien lo tome por un error.
  useRecargarSiQuedoVieja();
  const rol = usuario?.rolNombre?.trim();
  // Si mientras tanto llegaron los permisos (una sesión vieja que los pidió a
  // /auth/me, o el dueño le dio un rol con algo), se va a su inicio solo.
  const destino = usuario
    ? rutaInicial({
        features: negocio?.features,
        rubro: negocio?.tipoNegocio,
        permisos: usuario.permisos,
        permisosPropios: usuario.permisosPropios,
      })
    : "/";
  if (destino !== "/sin-acceso") return <Navigate to={destino} replace />;
  // En un salón que todavía no tiene la agenda, quien no ve nada es casi
  // siempre el profesional: el backend no le manda los permisos de una agenda
  // que el plan no incluye. Para él no es una cuenta mal configurada, es la
  // agenda que llega pronto.
  if (esBelleza(negocio?.tipoNegocio) && !negocio?.features?.includes("agenda")) return <AgendaPronto />;
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="max-w-sm text-center">
        <h1 className="text-lg font-bold text-texto">Tu cuenta no tiene secciones</h1>
        <p className="mt-2 text-[13px] text-texto-3">
          {rol ? `El rol "${rol}"` : "Tu rol"} no tiene permisos para ninguna sección de este
          negocio. Pedile al administrador que revise los permisos del rol o el plan contratado.
        </p>
        <button
          onClick={logout}
          className="mt-5 rounded-xl border border-borde bg-white px-4 py-2.5 text-sm font-semibold text-texto-2 hover:bg-muted"
        >
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}

/**
 * Una sección que los permisos o el plan no habilitan no se renderiza: el
 * backend igual respondería 403, y es mejor devolver a la pantalla de inicio
 * que mostrar un error después de cargar.
 */
function Protegida({ seccion, children }: { seccion: Seccion; children: React.ReactNode }) {
  const { puede, estadoListo } = useAuth();
  if (!puede(seccion)) {
    // «Pedidos web» depende de un dato que una sesión vieja trae desactualizado
    // (`negocio.pedidosWeb`): se espera el primer estado de la licencia antes de
    // rebotar a quien abrió el enlace directo. `=== false`: sin el campo
    // (un contexto de prueba) no se espera.
    if (seccion === "pedidos_web" && estadoListo === false) {
      return <div className="min-h-dvh bg-fondo" role="status" aria-busy="true" aria-label="Cargando" />;
    }
    return <Inicio />;
  }
  return <>{children}</>;
}

/**
 * "/mi-agenda" es una sola ruta para quien ve sólo su agenda: la suya si el
 * negocio tiene la feature `agenda` (la sección `mi_agenda`), y si no el aviso
 * de que llega pronto. Así prender la agenda desde el panel le cambia la
 * pantalla sin cambiarle a dónde entra. Quien no ve sólo su agenda —se llame
 * como se llame su rol— vuelve a su inicio.
 */
function MiAgendaOPronto() {
  const { puede, usuario } = useAuth();
  if (puede("mi_agenda")) return <MiAgenda />;
  if (veSoloSuAgenda(usuario)) return <AgendaPronto />;
  return <Inicio />;
}

/**
 * Movimientos tiene dos pantallas para el mismo motor.
 *
 * La de Inventario cubre los cuatro tipos (entrada, salida, ajuste y
 * transferencia) y es la que usan todos los rubros desde siempre. La de
 * farmacia cuenta lo mismo como lo cuenta un mostrador —lo que se recibe de la
 * droguería y lo que se da de baja— y manda a los dos formularios guiados.
 *
 * Se elige acá y no adentro de la pantalla para que el archivo de siempre no se
 * entere de que existe un rubro: así un cambio de farmacia no puede romperle
 * los movimientos a un restaurante que ya está trabajando.
 */
function MovimientosSegunRubro() {
  const { rubro } = useAuth();
  return esFarmacia(rubro) ? <MovimientosFarmacia /> : <Movimientos />;
}

/**
 * La primera pantalla de Inventario. Mismo criterio que Movimientos: la
 * farmacia tiene la suya —con el semáforo de vencimientos y lo más vendido del
 * día— y el Dashboard de siempre no se entera de que existe un rubro.
 */
function DashboardSegunRubro() {
  const { rubro } = useAuth();
  return esFarmacia(rubro) ? <DashboardFarmacia /> : <Dashboard />;
}

/**
 * Gastos operativos. La farmacia tiene la suya, armada como la maqueta: cada
 * gasto se toca y el detalle va en un popup, filtra por categoría y deja
 * administrar las categorías. Usa el mismo formulario y el mismo panel de pago
 * que la de siempre, que sigue igual para los demás rubros.
 */
function GastosSegunRubro() {
  const { rubro } = useAuth();
  return esFarmacia(rubro) ? <GastosFarmacia /> : <Gastos />;
}

/**
 * La app con su barra lateral. En una farmacia, además, con la venta en curso
 * por encima de todas las pantallas (ver `VentaFarmaciaProvider.tsx`): el carrito
 * sobrevive a ir a Buscar medicamento y volver, y el botón "Ver venta" sigue a
 * quien atiende. Los demás rubros reciben el Layout de siempre, sin nada más.
 */
function LayoutSegunRubro() {
  const { rubro } = useAuth();
  if (!esFarmacia(rubro)) return <Layout />;
  return (
    <VentaFarmaciaProvider>
      <Layout />
    </VentaFarmaciaProvider>
  );
}

/**
 * Pago de la licencia estando la sesión abierta (durante la gracia, antes del
 * bloqueo). Es la misma pantalla que se ve deslogueado, con el alias escrito a
 * mano también acá (no se toma el de la sesión); sólo cambia a dónde vuelve.
 */
function PagarConSesion() {
  return <PagarLicencia onSalir={() => window.history.back()} />;
}

/**
 * La app del acceso de despacho (la tablet de la cocina, Kevin 29-oct): sólo
 * Despacho, a pantalla completa y sin la barra lateral, como el panel del
 * mesero. Cualquier dirección la trae acá; el servidor igual le cierra todo
 * lo demás. Si al negocio le apagaron el extra, lo dice en vez de mostrar
 * errores.
 */
function SoloDespacho() {
  const { puede, logout } = useAuth();
  return (
    <Routes>
      <Route
        path="/despacho"
        element={
          puede("despacho") ? (
            <div className="h-dvh">
              <Suspense fallback={null}>
                <Despacho onSalir={logout} />
              </Suspense>
            </div>
          ) : (
            <div className="flex min-h-dvh items-center justify-center p-6">
              <div className="max-w-sm text-center">
                <h1 className="text-lg font-bold text-texto">El despacho no está habilitado</h1>
                <p className="mt-2 text-[13px] text-texto-3">
                  Este negocio no tiene prendido Tickets y despacho. Pedile al administrador que lo revise.
                </p>
                <button
                  onClick={logout}
                  className="mt-5 rounded-xl border border-borde bg-white px-4 py-2.5 text-sm font-semibold text-texto-2 hover:bg-muted"
                >
                  Cerrar sesión
                </button>
              </div>
            </div>
          )
        }
      />
      <Route path="*" element={<Navigate to="/despacho" replace />} />
    </Routes>
  );
}

function Rutas() {
  const { token, permisosListos, usuario } = useAuth();
  const navigate = useNavigate();
  const teniaSesion = useRef(token !== null);
  // Tocar una notificación con la app abierta la lleva a la pantalla del aviso.
  useNavegarDesdePush();

  // Al cerrar sesión la dirección vuelve a "/". Antes quedaba la del que
  // salió: el mesero cerraba sesión en /salon, entraba el administrador y
  // caía en el panel del mesero, sin la barra lateral para volver a lo suyo,
  // y se leía como "me entró como mesero otra vez". Desde "/" cada uno va a su
  // pantalla (ver Inicio), igual que cuando la sesión vence. Un link abierto
  // sin sesión no pasa por acá: después del login sigue yendo a donde apuntaba.
  useEffect(() => {
    if (teniaSesion.current && !token) navigate("/", { replace: true });
    teniaSesion.current = token !== null;
  }, [token, navigate]);

  // La página pública del negocio (`/p/…`) no llega acá: la atiende App.tsx
  // antes de cargar la app, sin sesión y sin login.
  if (!token) return <Login />;
  // Una sesión vieja sin permisos los está trayendo de /auth/me: sin esperar,
  // el inicio la mandaría a "sin acceso" un segundo antes de tener su menú.
  if (!permisosListos) return <div className="min-h-dvh bg-fondo" aria-busy="true" />;
  if (usuario?.esDespacho) return <SoloDespacho />;

  return (
    <Routes>
      {/* Fuera del Layout a propósito: el panel del mesero no tiene barra
          lateral ni cabecera de la app, tiene sus tres pestañas y nada más.
          Igual que MeserosActivity en Android, que es una activity aparte. */}
      <Route
        path="/salon"
        element={
          <Protegida seccion="salon">
            <PanelMesero />
          </Protegida>
        }
      />

      {/* Fuera del Layout: trae su propio fondo y no necesita la barra
          lateral. Acá el negocio todavía puede operar (está en gracia), así
          que el código de activación sale de la sesión y no del bloqueo. */}
      <Route path="/pagar" element={<PagarConSesion />} />

      {/* Fuera del Layout, como el salón: "Mi agenda" es la única pantalla
          del profesional y una barra lateral con un solo ítem sobra. */}
      <Route path={RUTA_AGENDA_PRONTO} element={<MiAgendaOPronto />} />

      {/* Fuera del Layout: la pantalla del salón del billar es para una TV,
          a pantalla completa y sin montos (BILLAR_MODULO_SPEC §7.11). */}
      <Route
        path="/billar/salon"
        element={
          <Protegida seccion="billar">
            <Suspense fallback={<div className="min-h-dvh bg-[#06281D]" />}>
              <PantallaSalonBillar />
            </Suspense>
          </Protegida>
        }
      />

      {/* Fuera del Layout: en la puerta, con el celular, el lector va a
          pantalla completa (PLAN-MARCADO-QR M4). */}
      <Route
        path="/marcar"
        element={
          <Protegida seccion="marcar">
            <Suspense fallback={<div className="min-h-dvh bg-fondo" />}>
              <Marcar />
            </Suspense>
          </Protegida>
        }
      />

      <Route element={<LayoutSegunRubro />}>
        <Route path="/" element={<Inicio />} />
        <Route
          path="/asistencia"
          element={
            <Protegida seccion="marcado_hoy">
              <Suspense fallback={null}>
                <AsistenciaHoy />
              </Suspense>
            </Protegida>
          }
        />
        {/* La asistencia de una persona, día por día (17-dic-2026): lo mismo que
            pide la del día. */}
        <Route
          path="/asistencia/por-persona"
          element={
            <Protegida seccion="marcado_hoy">
              <Suspense fallback={null}>
                <AsistenciaPersona />
              </Suspense>
            </Protegida>
          }
        />
        <Route
          path="/configuracion/marcado"
          element={
            <Protegida seccion="marcado_config">
              <Suspense fallback={null}>
                <ConfigMarcado />
              </Suspense>
            </Protegida>
          }
        />
        <Route
          path="/jaulas"
          element={
            <Protegida seccion="jaulas">
              <Suspense fallback={null}>
                <Jaulas />
              </Suspense>
            </Protegida>
          }
        />
        <Route
          path="/jaulas/historial"
          element={
            <Protegida seccion="jaulas">
              <Suspense fallback={null}>
                <HistorialJaulas />
              </Suspense>
            </Protegida>
          }
        />
        <Route
          path="/configuracion/jaulas"
          element={
            <Protegida seccion="jaulas_config">
              <Suspense fallback={null}>
                <ConfigJaulas />
              </Suspense>
            </Protegida>
          }
        />
        <Route
          path="/inventario/traspasos"
          element={
            <Protegida seccion="traspasos">
              <Suspense fallback={null}>
                <Traspasos />
              </Suspense>
            </Protegida>
          }
        />
        <Route path="/sin-acceso" element={<SinAcceso />} />
        {/* Sin `Protegida`: son los avisos de quien está sentado, y la lista
            ya viene filtrada por el backend según su rol (PLAN-PUSH §10.2). */}
        <Route
          path="/notificaciones"
          element={
            <Suspense fallback={null}>
              <Notificaciones />
            </Suspense>
          }
        />
        {/* Sin `Protegida`, como los avisos: aprender a usar el sistema no
            depende de un permiso. Qué videos ve, lo decide el rubro. */}
        <Route
          path="/tutoriales"
          element={
            <Suspense fallback={null}>
              <Tutoriales />
            </Suspense>
          }
        />

        <Route
          path="/pos"
          element={
            <Protegida seccion="pos">
              <PosSegunRubro />
            </Protegida>
          }
        />
        {/* "Caja" del instituto: el mismo POS en la pantalla del turno. Mismo
            árbol que /pos, así React no lo vuelve a montar al pasar de una a
            otra y el carrito sigue ahí. */}
        <Route
          path={RUTA_CAJA}
          element={
            <Protegida seccion="pos">
              <Pos />
            </Protegida>
          }
        />

        {/* Agenda de belleza: sólo con la feature `agenda` y en un rubro de
            belleza (ver permisos.ts). */}
        <Route
          path="/agenda"
          element={
            <Protegida seccion="agenda">
              <Agenda />
            </Protegida>
          }
        />
        {/* Todas las reservas juntas, por día (26-dic). */}
        <Route
          path="/reservas"
          element={
            <Protegida seccion="agenda">
              <Reservas />
            </Protegida>
          }
        />
        {/* «Hoy» se unió con la agenda (13-dic): los accesos guardados siguen. */}
        <Route path="/hoy" element={<Navigate to="/agenda" replace />} />
        <Route
          path="/clientes"
          element={
            <Protegida seccion="clientes">
              <Clientes />
            </Protegida>
          }
        />
        {/* A9: lo que entró por la reserva online (fase 2). */}
        <Route
          path="/solicitudes"
          element={
            <Protegida seccion="solicitudes">
              <Solicitudes />
            </Protegida>
          }
        />
        {/* Personal (PLAN-ROLES §9): la gente del negocio, con o sin login. */}
        <Route
          path="/personal"
          element={
            <Protegida seccion="personal">
              <Personal />
            </Protegida>
          }
        />
        {/* Fase 2: comisiones y liquidación, y los reportes de la agenda. */}
        <Route
          path="/comisiones"
          element={
            <Protegida seccion="comisiones">
              <Comisiones />
            </Protegida>
          }
        />
        {/* Los reportes de la agenda viven en Reportes, en su grupo: la
            dirección de antes (un favorito, un link viejo) lleva ahí. */}
        <Route
          path="/reportes-agenda"
          element={
            <Protegida seccion="reportes_agenda">
              <Navigate to="/reportes/profesionales" replace />
            </Protegida>
          }
        />

        {/* Billar: el tablero de las mesas y lo que cuelga de él (consumo,
            cierre, ventas del turno, venta rápida, cerrar caja). Ver pages/billar. */}
        <Route
          path="/billar/*"
          element={
            <Protegida seccion="billar">
              <Suspense fallback={null}>
                <RutasBillar />
              </Suspense>
            </Protegida>
          }
        />

        <Route
          path="/reparto"
          element={
            <Protegida seccion="reparto">
              <Repartidor />
            </Protegida>
          }
        />

        {/* La bandeja de lo que los clientes piden desde la página (13-nov). */}
        <Route
          path="/pedidos-web"
          element={
            <Protegida seccion="pedidos_web">
              <PedidosWeb />
            </Protegida>
          }
        />

        {/* Sólo farmacia: ver `SOLO_EN_RUBRO` en permisos.ts. */}
        <Route
          path="/buscar"
          element={
            <Protegida seccion="busqueda">
              <BuscarMedicamento />
            </Protegida>
          }
        />

        <Route
          path="/encargos"
          element={
            <Protegida seccion="encargos">
              <Encargos />
            </Protegida>
          }
        />

        <Route
          path="/vencimientos"
          element={
            <Protegida seccion="vencimientos">
              <Vencimientos />
            </Protegida>
          }
        />

        <Route
          path="/controlados"
          element={
            <Protegida seccion="controlados">
              <LibroControlados />
            </Protegida>
          }
        />

        <Route
          path="/inventario"
          element={
            <Protegida seccion="inventario">
              <DashboardSegunRubro />
            </Protegida>
          }
        />
        <Route
          path="/inventario/productos"
          element={
            <Protegida seccion="productos">
              <Productos />
            </Protegida>
          }
        />
        {/* Carga desde Excel: crea catálogo Y mueve stock, así que pide lo
            mismo que el ingreso de mercadería. Esa sección sólo existe en
            farmacia: fuera del rubro, entrar por URL devuelve al inicio. */}
        <Route
          path="/inventario/productos/importar"
          element={
            <Protegida seccion="ingreso_mercaderia">
              <ImportarMedicamentos />
            </Protegida>
          }
        />
        {/* El guard la cierra con las recetas apagadas (`negocio.recetas`) y a
            quien no ve los costos. */}
        <Route
          path="/inventario/costos-platos"
          element={
            <Protegida seccion="costos_platos">
              <Suspense fallback={null}>
                <CostosPlatos />
              </Suspense>
            </Protegida>
          }
        />
        <Route
          path="/inventario/categorias"
          element={
            <Protegida seccion="productos">
              <Categorias />
            </Protegida>
          }
        />
        {/* Toppings y extras: el guard cierra la ruta si el ajuste de
            Configuración está apagado (`negocio.usaAgregados`). */}
        <Route
          path="/inventario/agregados"
          element={
            <Protegida seccion="agregados">
              <Suspense fallback={null}>
                <Agregados />
              </Suspense>
            </Protegida>
          }
        />
        <Route
          path="/inventario/insumos"
          element={
            <Protegida seccion="insumos">
              <Insumos />
            </Protegida>
          }
        />
        {/* El guard la cierra sin las recetas o sin «Preparaciones y producción»
            (`negocio.recetas`), y a quien no maneja los insumos. */}
        <Route
          path="/inventario/produccion"
          element={
            <Protegida seccion="produccion">
              <Suspense fallback={null}>
                <Produccion />
              </Suspense>
            </Protegida>
          }
        />
        <Route path="/inventario/almacenes" element={<AlmacenesORedirige />} />
        <Route
          path="/inventario/proveedores"
          element={
            <Protegida seccion="proveedores">
              <Proveedores />
            </Protegida>
          }
        />
        <Route
          path="/inventario/movimientos"
          element={
            <Protegida seccion="movimientos">
              <MovimientosSegunRubro />
            </Protegida>
          }
        />
        {/* Las dos pantallas guiadas del rubro. El guard es el que las apaga
            fuera de farmacia: entrar por URL devuelve al inicio, igual que
            cualquier otra sección que el negocio no tiene. */}
        {/* Las `key` no sobran: las dos rutas dibujan el MISMO componente, así
            que al ir de una a la otra React lo reaprovecha y `tipoInicial`
            —que sólo alimenta el estado inicial— no se vuelve a mirar. Sin
            esto, entrar por "Salida de mercadería" desde "Ingreso" cambiaba la
            URL y dejaba el formulario en Entrada: se guardaba una entrada
            creyendo estar cargando una baja. */}
        <Route
          path="/inventario/movimientos/ingreso"
          element={
            <Protegida seccion="ingreso_mercaderia">
              <FormMercaderia key="ingreso" tipoInicial="ENTRADA" />
            </Protegida>
          }
        />
        <Route
          path="/inventario/movimientos/salida"
          element={
            <Protegida seccion="salida_mercaderia">
              <FormMercaderia key="salida" tipoInicial="SALIDA" />
            </Protegida>
          }
        />
        <Route
          path="/inventario/movimientos/:id/editar"
          element={
            <Protegida seccion="ingreso_mercaderia">
              <FormMercaderia />
            </Protegida>
          }
        />
        {/* Mandar mercadería de una sucursal a otra. Las `key` por lo mismo que
            arriba: si se guarda pero no se puede aprobar, el alta pasa a la
            edición de lo guardado, y tiene que arrancar de nuevo. */}
        <Route
          path="/inventario/movimientos/transferencia"
          element={
            <Protegida seccion="transferencia_mercaderia">
              <FormTransferencia key="nueva" />
            </Protegida>
          }
        />
        <Route
          path="/inventario/movimientos/transferencia/:id/editar"
          element={
            <Protegida seccion="transferencia_mercaderia">
              <FormTransferencia key="editar" />
            </Protegida>
          }
        />
        {/* Mermas con motivo (29-nov): el guard la cierra sin las recetas
            (`negocio.recetas`) y a quien no maneja los insumos. No es la de la
            farmacia, que vive en Reportes. */}
        <Route
          path="/inventario/mermas"
          element={
            <Protegida seccion="mermas">
              <Suspense fallback={null}>
                <MermasInventario />
              </Suspense>
            </Protegida>
          }
        />

        <Route
          path="/mesas"
          element={
            <Protegida seccion="mesas">
              <Mesas />
            </Protegida>
          }
        />

        {/* Los pedidos con número: la TV, su diseño y la numeración (del encargado). */}
        <Route
          path="/tickets"
          element={
            <Protegida seccion="tickets">
              <Suspense fallback={null}>
                <TicketsPedidos />
              </Suspense>
            </Protegida>
          }
        />

        {/* Menú digital: las TVs del menú y la ficha de cada plato (del encargado). */}
        <Route
          path="/menu-digital"
          element={
            <Protegida seccion="menu_digital">
              <Suspense fallback={null}>
                <MenuDigital />
              </Suspense>
            </Protegida>
          }
        />

        {/* «Configuración» del restaurante (15-nov): la lista con sus opciones.
            En los demás rubros no existe y vuelve al inicio, como antes. */}
        <Route
          path={RUTA_CONFIGURACION}
          element={
            <ProtegidaConfiguracion>
              <Suspense fallback={null}>
                <Configuracion />
              </Suspense>
            </ProtegidaConfiguracion>
          }
        />

        {/* Configuración › Ticket y recibo: el recibo, el logo y los datos del
            negocio. De base en el restaurante desde el 15-nov. */}
        <Route
          path="/configuracion/recibo"
          element={
            <Protegida seccion="config_recibo">
              <Suspense fallback={null}>
                <ConfigRecibo />
              </Suspense>
            </Protegida>
          }
        />

        {/* Cómo se ven los productos en el POS y si se cobra en la misma pantalla (16-nov). */}
        <Route
          path="/configuracion/punto-de-venta"
          element={
            <Protegida seccion="config_pos">
              <Suspense fallback={null}>
                <ConfigPuntoDeVenta />
              </Suspense>
            </Protegida>
          }
        />

        {/* «Mi punto de venta» (18-nov): la misma pantalla, para el cajero, que
            cambia sólo lo suyo. El dueño no entra: lo suyo es lo del negocio. */}
        <Route
          path="/mi-punto-de-venta"
          element={
            <Protegida seccion="mi_pos">
              <Suspense fallback={null}>
                <ConfigPuntoDeVenta />
              </Suspense>
            </Protegida>
          }
        />

        {/* Si se cuentan los billetes al abrir y al cerrar el turno (17-nov). Mismo permiso que Punto de venta. */}
        <Route
          path="/configuracion/caja"
          element={
            <Protegida seccion="config_pos">
              <Suspense fallback={null}>
                <ConfigCaja />
              </Suspense>
            </Protegida>
          }
        />

        {/* Si el stock frena la venta, y el conteo para volver a controlarlo (09-nov). */}
        <Route
          path="/configuracion/inventario"
          element={
            <Protegida seccion="config_inventario">
              <Suspense fallback={null}>
                <ConfigInventario />
              </Suspense>
            </Protegida>
          }
        />

        {/* Si se usa Despacho y cuándo vuelve a 001 el número del ticket (10-nov). */}
        <Route
          path="/configuracion/tickets"
          element={
            <Protegida seccion="config_tickets">
              <Suspense fallback={null}>
                <ConfigTickets />
              </Suspense>
            </Protegida>
          }
        />

        {/* Despacho: marcar listo, llamar en la TV y entregar. */}
        <Route
          path="/despacho"
          element={
            <Protegida seccion="despacho">
              <Suspense fallback={null}>
                <Despacho />
              </Suspense>
            </Protegida>
          }
        />

        {/* Farmacia: lo que hace la auxiliar, en vivo y sólo para mirar (del dueño o el encargado). */}
        <Route
          path="/supervision"
          element={
            <Protegida seccion="supervision_farmacia">
              <Suspense fallback={null}>
                <SupervisionFarmacia />
              </Suspense>
            </Protegida>
          }
        />
        {/* El local (restaurante y mostrador): lo que hacen los cajeros, en vivo, y anular con PIN. Otra
            ruta y no /supervision: la farmacia ya la usa, y un enlace guardado no tiene que cambiar de pantalla. */}
        <Route
          path="/supervision-local"
          element={
            <Protegida seccion="supervision_restaurante">
              <Suspense fallback={null}>
                <SupervisionLocal />
              </Suspense>
            </Protegida>
          }
        />
        {/* Farmacia: contar el estante lote por lote y ajustar lo que no cuadra. */}
        <Route
          path="/inventario/movimientos/toma"
          element={
            <Protegida seccion="toma_inventario">
              <Suspense fallback={null}>
                <TomaInventario />
              </Suspense>
            </Protegida>
          }
        />

        {/* Billar: lo que hace la cajera, en vivo y sólo para mirar (del administrador). */}
        <Route
          path="/supervision-billar"
          element={
            <Protegida seccion="supervision_billar">
              <Suspense fallback={null}>
                <SupervisionBillar />
              </Suspense>
            </Protegida>
          }
        />

        {/* Billar: el Club de jugadores frecuentes. */}
        <Route
          path="/club-billar"
          element={
            <Protegida seccion="club_billar">
              <Suspense fallback={null}>
                <ClubBillar />
              </Suspense>
            </Protegida>
          }
        />

        {/* Billar: las mesas, las tarifas y los avisos (del administrador). */}
        <Route
          path="/mesas-billar"
          element={
            <Protegida seccion="mesas_billar">
              <Suspense fallback={null}>
                <MesasBillar />
              </Suspense>
            </Protegida>
          }
        />

        <Route
          path="/creditos"
          element={
            <Protegida seccion="creditos">
              <Creditos />
            </Protegida>
          }
        />
        <Route
          path="/gastos"
          element={
            <Protegida seccion="gastos">
              <GastosSegunRubro />
            </Protegida>
          }
        />
        <Route
          path="/configuracion/qr-cobro"
          element={
            <Protegida seccion="qr_cobro">
              <Suspense fallback={null}>
                <QrDeCobro />
              </Suspense>
            </Protegida>
          }
        />
        {/* Qué día termina el mes: sólo el dueño, en el billar y el restaurante (`cierre_mes`). */}
        <Route
          path="/configuracion/cierre-mes"
          element={
            <Protegida seccion="cierre_mes">
              <Suspense fallback={null}>
                <CierreDelMes />
              </Suspense>
            </Protegida>
          }
        />
        <Route
          path="/gastos/automaticos"
          element={
            <Protegida seccion="gastos">
              <GastosFijos />
            </Protegida>
          }
        />
        {/* El guard la cierra fuera del restaurante y a quien no gestiona los
            gastos o no ve los costos (`dia_a_dia`). */}
        <Route
          path="/dia-a-dia"
          element={
            <Protegida seccion="dia_a_dia">
              <Suspense fallback={null}>
                <DiaADia />
              </Suspense>
            </Protegida>
          }
        />
        {/* El reparto de la ganancia entre socios: sólo el dueño (`socios`). */}
        <Route
          path="/socios"
          element={
            <Protegida seccion="socios">
              <Suspense fallback={null}>
                <Socios />
              </Suspense>
            </Protegida>
          }
        />
        {/* Cuánto hay en el QR y en efectivo: sólo el dueño, sólo el billar (`mi_plata`). */}
        <Route
          path="/mi-plata"
          element={
            <Protegida seccion="mi_plata">
              <Suspense fallback={null}>
                <MiPlata />
              </Suspense>
            </Protegida>
          }
        />
        {/* Reportes (rediseño de oct-2026): una pantalla con su menú y cada
            reporte en su dirección (`/reportes/top-productos`). La sugerencia
            de compra y las mermas de la farmacia viven adentro, en su grupo. */}
        <Route
          path="/reportes/*"
          element={
            <ProtegidaReportes>
              <Suspense fallback={null}>
                <Reportes />
              </Suspense>
            </ProtegidaReportes>
          }
        />
        <Route
          path="/usuarios"
          element={
            <Protegida seccion="usuarios">
              <Usuarios />
            </Protegida>
          }
        />
        {/* Los roles del negocio (PLAN-ROLES-NEGOCIO): todas las verticales. */}
        <Route
          path="/roles"
          element={
            <Protegida seccion="roles">
              <Roles />
            </Protegida>
          }
        />

        {/* Agenda de belleza: configuración (A8) y reglas del negocio (A11). */}
        <Route
          path="/configuracion/agenda"
          element={
            <Protegida seccion="agenda_config">
              <ConfigAgenda />
            </Protegida>
          }
        />
        <Route
          path="/configuracion/negocio"
          element={
            <Protegida seccion="config_negocio">
              <ConfigNegocio />
            </Protegida>
          }
        />
        <Route
          path="/configuracion/sucursales"
          element={
            <Protegida seccion="config_sucursales">
              <FichasSucursales />
            </Protegida>
          }
        />

        {/* Página del negocio (PLAN-PAGINA-NEGOCIO): el editor y los
            enlaces cortos. La página pública vive fuera de la sesión. */}
        <Route
          path="/mi-pagina"
          element={
            <Protegida seccion="mi_pagina">
              <Suspense fallback={null}>
                <MiPagina />
              </Suspense>
            </Protegida>
          }
        />
        <Route
          path="/mis-enlaces"
          element={
            <Protegida seccion="mis_enlaces">
              <Suspense fallback={null}>
                <MisEnlaces />
              </Suspense>
            </Protegida>
          }
        />
        {/* El asistente de la página (extra `asistente_pagina`, IDEAS/3b). */}
        <Route
          path="/mi-asistente"
          element={
            <Protegida seccion="mi_asistente">
              <Suspense fallback={null}>
                <MiAsistente />
              </Suspense>
            </Protegida>
          }
        />

        {/* CRM y promociones (PLAN-CRM-Y-PROMOCIONES). */}
        <Route
          path="/promociones"
          element={
            <Protegida seccion="promociones">
              <Suspense fallback={null}>
                <Promociones />
              </Suspense>
            </Protegida>
          }
        />
        {/* Belleza fase 4: gift cards, propinas e insumos por servicio. */}
        <Route
          path="/gift-cards"
          element={
            <Protegida seccion="gift_cards">
              <Suspense fallback={null}>
                <GiftCards />
              </Suspense>
            </Protegida>
          }
        />
        <Route
          path="/clientes-que-no-vuelven"
          element={
            <Protegida seccion="retencion">
              <Suspense fallback={null}>
                <Retencion />
              </Suspense>
            </Protegida>
          }
        />
        <Route
          path="/propinas"
          element={
            <Protegida seccion="propinas">
              <Suspense fallback={null}>
                <Propinas />
              </Suspense>
            </Protegida>
          }
        />
        <Route
          path="/configuracion/insumos-servicio"
          element={
            <Protegida seccion="recetas_servicio">
              <Suspense fallback={null}>
                <RecetasServicio />
              </Suspense>
            </Protegida>
          }
        />

        {/* Educación, ronda 1 (PLAN-ACADEMIAS-TECNICO §8): sólo con la
            feature `academia` (y `preinscripcion_online` para la bandeja). */}
        {/* "Hoy" salió (26-oct): sus clases del día viven arriba del Calendario. */}
        <Route path="/academia/hoy" element={<Navigate to="/academia/calendario" replace />} />
        {/* Ronda 2: el calendario reemplaza a la lista de grupos (que queda
            como "Ver como lista"); la ruta vieja lleva al calendario. */}
        <Route path="/academia/calendario" element={<Academia seccion="academia_calendario"><CalendarioAcademia /></Academia>} />
        <Route path="/academia/calendario/lista" element={<Academia seccion="academia_calendario"><GruposAcademia /></Academia>} />
        <Route path="/academia/grupos" element={<Navigate to="/academia/calendario" replace />} />
        <Route path="/academia/grupos/:id" element={<Academia seccion="academia_grupos"><GrupoAcademia /></Academia>} />
        {/* La lista y las notas desde el grupo (administración y recepción). */}
        <Route path="/academia/grupos/:id/lista" element={<Academia seccion="academia_grupos"><PasarLista /></Academia>} />
        <Route path="/academia/grupos/:id/notas" element={<Academia seccion="academia_grupos"><NotasAcademia /></Academia>} />
        {/* Lo del docente (alcance PROPIO). */}
        <Route path="/academia/mis-clases" element={<Academia seccion="academia_mis_clases"><MisClases /></Academia>} />
        <Route path="/academia/mis-alumnos" element={<Academia seccion="academia_mis_alumnos"><MisAlumnosDocente /></Academia>} />
        <Route path="/academia/mi-qr" element={<Academia seccion="academia_mi_qr"><MiQrDocente /></Academia>} />
        <Route path="/academia/lista" element={<Academia seccion="academia_lista"><PasarLista /></Academia>} />
        <Route path="/academia/notas" element={<Academia seccion="academia_notas"><NotasAcademia /></Academia>} />
        {/* Control (el dueño). */}
        <Route path="/academia/planilla" element={<Academia seccion="academia_planilla"><ConPestanasDocentes><PlanillaMes /></ConPestanasDocentes></Academia>} />
        <Route path="/academia/docentes" element={<Academia seccion="personal"><ConPestanasDocentes><DocentesAcademia /></ConPestanasDocentes></Academia>} />
        <Route path="/academia/planilla/:id" element={<Academia seccion="academia_planilla"><PlanillaDocente /></Academia>} />
        {/* El Panel de control se repartió el 7-dic: los enlaces viejos siguen andando. */}
        <Route path="/academia/control" element={<Navigate to="/academia/supervision?ver=control" replace />} />
        <Route path="/academia/fotos" element={<Academia seccion="academia_control"><ConPestanasEstudiantes><FotosAcademia /></ConPestanasEstudiantes></Academia>} />
        <Route path="/academia/supervision" element={<SupervisionDelInstituto />} />
        <Route path="/academia/reportes" element={<Academia seccion="academia_reportes"><ReportesAcademia /></Academia>} />
        <Route path="/academia/alumnos" element={<Academia seccion="academia_alumnos"><ConPestanasEstudiantes><AlumnosAcademia /></ConPestanasEstudiantes></Academia>} />
        <Route path="/academia/alumnos/:id" element={<Academia seccion="academia_alumnos"><FichaAlumno /></Academia>} />
        <Route
          path="/academia/preinscripciones"
          element={<Academia seccion="academia_preinscripciones"><ConPestanasEstudiantes><Preinscripciones /></ConPestanasEstudiantes></Academia>}
        />
        <Route path="/academia/cobranza" element={<Academia seccion="academia_cobranza"><CobranzaAcademia /></Academia>} />
        <Route path={RUTA_COBRAR} element={<Academia seccion="academia_cobrar"><CobrarAcademia /></Academia>} />
        {/* La ruta de antes de unir Cobrar con Cobranza (26-oct): un enlace guardado sigue andando. */}
        <Route path="/academia/cobrar" element={<RedirigeConBusqueda a={RUTA_COBRAR} />} />
        <Route path="/configuracion/carreras" element={<Academia seccion="academia_carreras"><ConPestanasConfig><CarrerasAcademia /></ConPestanasConfig></Academia>} />
        <Route path="/configuracion/academia" element={<Academia seccion="academia_ajustes"><ConPestanasConfig><AjustesAcademia /></ConPestanasConfig></Academia>} />
        <Route path={RUTA_SEDES} element={<Academia seccion="academia_ajustes"><ConPestanasConfig><SedesAcademia /></ConPestanasConfig></Academia>} />
        <Route path={RUTA_CONFIG_RAPIDA} element={<Academia seccion="academia_ajustes"><ConPestanasConfig><ConfiguracionRapida /></ConPestanasConfig></Academia>} />
        {/* Las aulas dejaron de ser una pestaña (viven en cada sede): el enlace ya compartido sigue andando. */}
        <Route path="/configuracion/aulas" element={<RedirigeConBusqueda a={RUTA_SEDES} />} />
        {/* Configuración (26-oct): una entrada en el menú, con una pestaña por pantalla. */}
        <Route path="/academia/configuracion" element={<InicioConfig />} />

        {/* Nutrición (CONTRATO-nutricion-evaluacion-22nov): la lista, la
            evaluación en 4 etapas y la planilla de cada paciente. Sólo con la
            feature `nutricion` y en el rubro (ver permisos.ts). */}
        <Route
          path="/evaluacion/*"
          element={
            <Protegida seccion="nutricion">
              <Suspense fallback={null}>
                <RutasNutricion />
              </Suspense>
            </Protegida>
          }
        />
        {/* El seguimiento del tratamiento (CONTRATO-nutricion-seguimiento-23nov):
            la lista, los pagos pendientes y la hoja de cada paciente. Mismo
            encierro: la feature `nutricion` y el rubro. */}
        <Route
          path="/seguimiento/*"
          element={
            <Protegida seccion="seguimiento">
              <Suspense fallback={null}>
                <RutasSeguimiento />
              </Suspense>
            </Protegida>
          }
        />
        {/* Los reportes del consultorio (25-nov): con su permiso propio. */}
        <Route
          path="/nutricion/reportes"
          element={
            <Protegida seccion="nutricion_reportes">
              <Suspense fallback={null}>
                <ReportesNutricion />
              </Suspense>
            </Protegida>
          }
        />

        {/* Pastelería: sólo en ese rubro y con sus funciones (ver permisos.ts). */}
        <Route path="/pedidos-encargo" element={<Pasteleria seccion="pedidos_encargo"><PedidosEncargo /></Pasteleria>} />
        <Route path="/pedidos-encargo/:id" element={<Pasteleria seccion="pedidos_encargo"><DetallePedido /></Pasteleria>} />
        <Route path="/pedidos-encargo/:id/editar" element={<Pasteleria seccion="pedidos_encargo"><EditarPedido /></Pasteleria>} />
        <Route path="/configuracion/pedidos" element={<Pasteleria seccion="ajustes_pedidos"><AjustesPedidos /></Pasteleria>} />
        <Route path="/inventario/precios-por-tamano" element={<Pasteleria seccion="precios_tamano"><PreciosPorTamano /></Pasteleria>} />
        <Route path="/inventario/cargar-produccion" element={<Pasteleria seccion="cargar_produccion"><CargarProduccion /></Pasteleria>} />

        {/* Cualquier ruta desconocida vuelve al inicio del rol. */}
        <Route path="*" element={<Inicio />} />
      </Route>
    </Routes>
  );
}

/**
 * Ninguna pantalla deja la página en blanco: si una revienta, se ve un aviso
 * con salida (ver `AtajaErrores`), que se rearma al cambiar de dirección.
 */
function SinPantallaEnBlanco({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return <AtajaErrores reiniciarCon={pathname}>{children}</AtajaErrores>;
}

/** Ya dentro del `BrowserRouter` de App.tsx. */
export default function AppConSesion() {
  return (
    <AuthProvider>
      {/* La lista de locales se pide una vez por sesión y la comparten todos
          los `useSucursales` (antes cada pantalla hacía la suya). */}
      <SucursalesProvider>
        {/* La versión nueva de un deploy, al pasar a otra pantalla (todas:
            también las que no tienen el menú, como el salón del mesero). */}
        <ActualizarAlNavegar />
        <SinPantallaEnBlanco>
          <Rutas />
        </SinPantallaEnBlanco>
      </SucursalesProvider>
    </AuthProvider>
  );
}
