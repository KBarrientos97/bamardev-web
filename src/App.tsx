import { Component, lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { capturarEntradaDeSoporte } from "./lib/armado";
import { enHostLink, esRutaDePaginaPublica } from "./lib/pagina/rutas";
import { reportarError } from "./lib/telemetria";
import RutasPaginaPublica from "./pages/pagina/RutasPagina";

/*
 * La entrada de la SPA: decide qué se baja según la dirección, y nada más.
 *
 * Una misma SPA atiende la app del negocio (POS, agenda, reportes…) y lo
 * público: la página del negocio (`/p/<sub>`), la reserva online (`/r/<sub>…`)
 * y todo `link(-qa).bamardev.com`. Lo público lo abren clientes finales desde
 * Instagram o WhatsApp, con celulares baratos y datos móviles; si este archivo
 * importara la app, cada uno bajaría ≈ 1,5 MB de JS que nunca usa antes de
 * ver la página. Por eso acá sólo hay imports livianos, y la app entera
 * (sesión, login, menú, pantallas) vive en AppNegocio.tsx, que se baja recién
 * cuando se entra a ella. Lo cuida `separacion.test.ts`: nada pesado puede
 * colarse por un import estático de este archivo.
 */

const AppNegocio = lazy(() => import("./AppNegocio"));
const SoporteNegocio = lazy(() => import("./pages/pagina/SoporteNegocio"));
/** La reserva online del cliente final (`/r/<subdominio>…`). */
const ReservaPublica = lazy(() => import("./publico/ReservaPublica"));
/** Todo `link(-qa).bamardev.com`: la página y la reserva, sin la app. */
const RutasLink = lazy(() => import("./pages/pagina/RutasLink"));
/** La TV del salón del billar con su llave (`/tv/billar/<llave>`), sin sesión. */
const RutasTv = lazy(() => import("./publico/tv/TvBillar"));
/** «Mirá tu cuenta» (`/mesa/<llave>`): la cuenta de una mesa del billar para quien escanea su QR, sin sesión. */
const CuentaMesa = lazy(() => import("./publico/cuenta/CuentaMesa"));
/** «Sumate al club» (`/club/<llave>`): el cliente del billar se anota solo en el club, sin sesión. */
const RegistroClub = lazy(() => import("./publico/club/RegistroClub"));
/** La pantalla del QR de marcado de la sucursal, con la credencial de su equipo. */
const PantallaMarcado = lazy(() => import("./publico/marcado/PantallaMarcado"));

/** El gris de la página pública mientras llega su pantalla. */
const ESPERA_PAGINA = <div style={{ minHeight: "100dvh", background: "#F6F7F9" }} />;

// El panel abre `app…/#soporte=<token>&armado=1` (lib/armado.ts): antes del
// primer render, el token pasa a la pestaña y la barra queda en /soporte.
capturarEntradaDeSoporte();

export default function App() {
  // En el host link no existe la app: ni login, ni sesión, ni sus pantallas.
  if (enHostLink()) {
    return (
      <BrowserRouter>
        <FalloDeCarga>
          <Suspense fallback={ESPERA_PAGINA}>
            <RutasLink />
          </Suspense>
        </FalloDeCarga>
      </BrowserRouter>
    );
  }
  return (
    <BrowserRouter>
      <FalloDeCarga>
        <Routes>
          {/* Fuera del AuthProvider a propósito: la reserva pública no tiene
              sesión, y así ni el login ni el cierre por licencia o por 401
              pueden alcanzarla (PLAN-AGENDA-BELLEZA §8.6). */}
          <Route
            path="/r/*"
            element={
              <Suspense fallback={<div className="min-h-dvh bg-white" />}>
                <ReservaPublica />
              </Suspense>
            }
          />
          {/* También fuera del AuthProvider: el televisor del salón no tiene
              sesión, y si esa compu tiene una guardada, la TV no la lee (ni
              su tema, ni su negocio) ni la puede cerrar con un 401. */}
          <Route
            path="/tv/*"
            element={
              <Suspense fallback={<div className="min-h-dvh bg-[#06281D]" />}>
                <RutasTv />
              </Suspense>
            }
          />
          {/* «Mirá tu cuenta»: lo abre un jugador desde el QR de la mesa. Fuera
              del AuthProvider como la TV: no lee ni toca la sesión que ese
              celular tenga guardada. */}
          <Route
            path="/mesa/:llave"
            element={
              <Suspense fallback={<div className="min-h-dvh bg-fondo" aria-busy="true" />}>
                <CuentaMesa />
              </Suspense>
            }
          />
          {/* «Sumate al club»: lo abre un cliente desde el QR del club del
              billar. Fuera del AuthProvider por lo mismo que la cuenta de la
              mesa. */}
          <Route
            path="/club/:llave"
            element={
              <Suspense fallback={<div className="min-h-dvh bg-fondo" aria-busy="true" />}>
                <RegistroClub />
              </Suspense>
            }
          />
          {/* El soporte de BamarDev (y "Te la armamos"): fuera del AuthProvider,
              con el token de esa pestaña. Un 401 de acá no cierra la sesión
              que el navegador tenga guardada. */}
          <Route
            path="/soporte"
            element={
              <Suspense fallback={<div className="min-h-dvh bg-fondo" aria-busy="true" />}>
                <SoporteNegocio />
              </Suspense>
            }
          />
          {/* Fuera del AuthProvider, como la TV: la pantalla del QR de
              marcado no tiene sesión (sólo la credencial de su equipo), y si
              esa compu tiene una sesión abierta en otra ventana, la pantalla
              no la lee ni la cierra con un 401 (PLAN-MARCADO-QR §0.8). */}
          <Route
            path="/pantalla-marcado"
            element={
              <Suspense fallback={<div className="min-h-dvh bg-[#111]" />}>
                <PantallaMarcado />
              </Suspense>
            }
          />
          <Route path="*" element={<PaginaOApp />} />
        </Routes>
      </FalloDeCarga>
    </BrowserRouter>
  );
}

/**
 * `/p/<subdominio>` (y su privacidad y sus promos) es la página PÚBLICA del
 * negocio: se atiende antes de cargar la app, así no pasa por la sesión —una
 * sesión vencida en ese navegador no la manda al login— ni baja sus pantallas.
 * Todo lo demás es la app.
 */
function PaginaOApp() {
  const { pathname } = useLocation();
  if (esRutaDePaginaPublica(pathname)) return <RutasPaginaPublica />;
  return (
    // El mismo fondo que pinta la app mientras espera sus permisos: entrar no
    // parpadea en blanco.
    <Suspense fallback={<div className="min-h-dvh bg-fondo" aria-busy="true" />}>
      <AppNegocio />
    </Suspense>
  );
}

interface EstadoFallo {
  error: boolean;
  ruta: string;
}

/**
 * Si un pedazo no llega (datos móviles que se cortan a mitad de la carga, o un
 * despliegue que reemplazó los archivos mientras la pestaña estaba abierta),
 * `lazy` revienta y React desmontaría todo: una página en blanco. Esto deja un
 * aviso con un botón para reintentar. Va con estilos en línea porque puede
 * verse antes de que llegue nada más; y en lo público no reporta (ver
 * `esRutaPublica` en telemetria.ts). Los errores de las pantallas de la app
 * los ataja antes `AtajaErrores`, adentro de AppNegocio.
 */
function FalloDeCarga({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <AtajaFallo ruta={pathname}>{children}</AtajaFallo>;
}

class AtajaFallo extends Component<{ ruta: string; children: ReactNode }, EstadoFallo> {
  state: EstadoFallo = { error: false, ruta: this.props.ruta };

  static getDerivedStateFromError() {
    return { error: true };
  }

  // Cambiar de dirección (el botón Atrás) vuelve a intentar.
  static getDerivedStateFromProps(props: { ruta: string }, estado: EstadoFallo) {
    return props.ruta === estado.ruta ? null : { error: false, ruta: props.ruta };
  }

  componentDidCatch(error: Error) {
    reportarError("carga", error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        style={{
          minHeight: "100dvh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          padding: 24,
          textAlign: "center",
          background: "#F6F7F9",
          color: "#1F2937",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <p style={{ margin: 0, maxWidth: 320, fontSize: 15 }}>
          No se pudo abrir esta página. Revisá tu conexión y probá de nuevo.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            minHeight: 44,
            padding: "0 20px",
            border: 0,
            borderRadius: 12,
            background: "var(--color-primary-boton, #047857)",
            color: "#fff",
            fontSize: 15,
            fontWeight: 600,
          }}
        >
          Reintentar
        </button>
      </div>
    );
  }
}
