import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Navigate, useLocation, useParams } from "react-router-dom";
import Verificacion from "../../publico/Verificacion";
import { useVerificacion } from "../../publico/useVerificacion";
import { apiAcademiaPublica, ErrorPublico } from "../../lib/academia/apiPublica";
import { fotosQueFaltan, listaDeFotos, textoFaltanFotos } from "../../lib/academia/fotos";
import {
  conBarrasDeFecha,
  diasCortos,
  edadDe,
  EXPEDIDOS,
  fechaCorta,
  isoDeFechaEscrita,
  MAYORIA_DE_EDAD,
  problemaFechaNacimiento,
} from "../../lib/academia/formato";
import type {
  CursoPublico,
  EstadoCuentaPublico,
  FotosInscripcion,
  GrupoPublico,
  OpcionPagoClave,
  PreinscripcionEnviada,
  TipoFoto,
} from "../../lib/academia/tipos";
import { paleta } from "../../lib/pagina/aspecto";
import { enlaceWhatsapp, urlWhatsappConTexto } from "../../lib/pagina/catalogo";
import { urlInscribirmeDe, urlMiCuentaDe, urlPaginaDe, urlPrivacidadDe } from "../../lib/pagina/rutas";
import { usePaginaPublica } from "../../lib/pagina/usePaginaPublica";
import { faltaTexto } from "../../lib/texto";
import { Icon } from "../../components/Icon";
import CapturaFotos from "../academia/CapturaFotos";
import ElegirHorario from "./ElegirHorario";
import ElegirPago from "./ElegirPago";
import { BotonInfo, InfoDelCurso, InfoDelPago } from "./InfoInscripcion";
import { bs, tinte } from "./piezasInscripcion";
import { ordenDePago, pagosDelPlan, restoDespuesDeReservar } from "./restos";
import { NoDisponible } from "./PaginaPublica";
import PagoEnLineaPublico from "./PagoEnLineaPublico";
import PagoParaInscribir, { guardarCobro, leerCobro, type CobroAbierto } from "./PagoParaInscribir";
import { MarcaBamarDev } from "./VistaPagina";

type Paso = 1 | 2 | 3 | 4;

/** Lo que la pantalla final necesita saber de lo que se mandó. */
interface EnvioHecho {
  nombre: string;
  r: PreinscripcionEnviada;
  curso: CursoPublico;
  grupo: GrupoPublico | null;
  forma: string | null;
  primerPago: number | null;
  /** Las fotos que no subió: se piden en el instituto o por WhatsApp. */
  sinFotos: TipoFoto[];
}
const ESQUINAS = { "--radius-xl": "12px" } as CSSProperties;
const TITULOS: Record<Paso, string> = { 1: "Curso y horario", 2: "Tus datos", 3: "Fotos", 4: "Pago" };
const DATOS_VACIOS = { ci: "", ciExpedido: "SC", apellidos: "", nombres: "", fechaTexto: "", telefono: "" };

/**
 * Lo escrito hasta ahora (28-nov): en el celular, ir a la cámara o a WhatsApp
 * puede recargar la pestaña y se empezaba de cero. Se guarda en la pestaña
 * (`sessionStorage`: no queda en un equipo compartido al cerrarla), sin las
 * fotos, y se borra al enviar.
 */
interface Borrador {
  /** El grupo que pedía la dirección: con otro enlace no se arrastra la elección. */
  pedido: number | null;
  paso: Paso;
  cursoId: number;
  grupoId: number | null;
  datos: typeof DATOS_VACIOS;
  tutor: { nombre: string; telefono: string };
  planId: number | null;
  mensaje: string;
  carnetVisto: string | null;
  conocido: string | null;
  /** El horario con el que se revisó el carnet de un estudiante. */
  grupoRevisado?: number | null;
  pideTutor: boolean;
}

const claveBorrador = (sub: string) => `bamar:inscribirme:${sub}`;

function leerBorrador(sub: string): Borrador | null {
  try {
    const b = JSON.parse(sessionStorage.getItem(claveBorrador(sub)) ?? "null") as Borrador | null;
    return b && typeof b === "object" && b.datos && b.tutor ? b : null;
  } catch {
    return null;
  }
}

function guardarBorrador(sub: string, b: Borrador | null) {
  try {
    if (b) sessionStorage.setItem(claveBorrador(sub), JSON.stringify(b));
    else sessionStorage.removeItem(claveBorrador(sub));
  } catch {
    // Modo privado o sin espacio: el formulario sigue igual, sin memoria.
  }
}

/** El círculo de una opción: lleno con el color de la marca si está elegida. */
function Marca({ on, color }: { on: boolean; color: string }) {
  return (
    <span
      aria-hidden="true"
      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 bg-white"
      style={{ borderColor: on ? color : "#D1D5DB" }}
    >
      {on && <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />}
    </span>
  );
}

/**
 * P2 · Inscribirme y P3 · Enviada (ronda 2), en `/p/<sub>/inscribirme/<grupo>`
 * (y `link…/<sub>/inscribirme/<grupo>`). En 4 pasos, pensado para el celular:
 * el curso y el horario; los datos como figuran en el carnet (y el tutor si
 * es menor); las 3 fotos (opcionales acá, M4), con la cámara del celular; y cómo
 * quiere pagar (mes a mes o pago completo, con lo que ahorra).
 *
 * Queda preinscrito, y el pago es lo que asegura el lugar (M5). Desde el
 * 04-nov (Derick) se paga en la misma pantalla final, con el QR de cobro del
 * instituto; sin QR, en el instituto o después con «Pagar mi inscripción». Un
 * grupo lleno ya no recibe preinscripciones: no se puede elegir.
 *
 * El grupo de la dirección es opcional (28-nov): sin él llega elegido el
 * primero con lugar, y con uno que ya no se publica (o que no existe) se pasa
 * a `/inscribirme` y se avisa, para que nadie crea que quedó en el que buscaba.
 *
 * El carnet va primero: si ya es de un estudiante, pasa directo al pago con un
 * saludo (y «No soy yo»), sin pedirle los datos ni las fotos (la ficha que ya
 * existe no se toca desde acá, así que escribirlos era para nada). Si además ya
 * está inscrito en ese horario, se lo lleva a sus cuotas.
 */
export default function InscribirmePagina() {
  const { subdominio = "", grupoId } = useParams();
  const sub = subdominio.toLowerCase();
  const { pagina, error: errorPagina } = usePaginaPublica(sub);
  const [cursos, setCursos] = useState<CursoPublico[] | null>(null);
  const [errorCursos, setErrorCursos] = useState("");

  useEffect(() => {
    let vivo = true;
    apiAcademiaPublica
      .cursos(sub)
      .then((c) => vivo && setCursos(c))
      .catch((e: unknown) => vivo && setErrorCursos(e instanceof Error ? e.message : "No se pudo cargar"));
    return () => {
      vivo = false;
    };
  }, [sub]);

  const pedido = grupoId === undefined ? null : Number(grupoId);
  // Si se llegó rebotado de un grupo que no está, para decirlo.
  const cambiado = !!(useLocation().state as { grupoNoDisponible?: boolean } | null)?.grupoNoDisponible;
  // El pedido en la dirección; sin pedido, el primero con lugar (o el primero).
  const id = useMemo(() => {
    if (pedido != null) return pedido;
    const grupos = cursos?.flatMap((c) => c.grupos) ?? [];
    return (grupos.find((g) => g.cuposLibres !== 0) ?? grupos[0])?.id ?? null;
  }, [cursos, pedido]);
  const curso = useMemo(() => cursos?.find((c) => c.grupos.some((g) => g.id === id)) ?? null, [cursos, id]);
  const [enviada, setEnviada] = useState<EnvioHecho | null>(null);
  // El QR de una inscripción que todavía no existe (pago obligatorio). Manda
  // sobre todo lo demás: si la pestaña se recarga, se vuelve a él.
  const [cobro, setCobro] = useState<CobroAbierto | null>(() => leerCobro(sub));
  const [pagado, setPagado] = useState(false);
  // Las fotos viven acá: al volver del QR («Elegir otra cosa») el formulario se
  // arma de nuevo y se perdían sin avisar.
  const [fotos, setFotos] = useState<FotosInscripcion>({});
  /** El backend dijo que el grupo ya no se publica o que la inscripción se apagó. */
  const [cerrada, setCerrada] = useState(false);

  useEffect(() => {
    if (curso && pagina) document.title = `Inscribirme · ${curso.nombre} · ${pagina.nombre}`;
  }, [curso, pagina]);

  // Con la página sin publicar (404) los cursos igual cargan: sin esto la
  // pantalla quedaba en blanco esperando una página que no iba a llegar. Se
  // dice lo mismo que en `/p/<sub>` (QA 23-oct).
  if (errorPagina) return <NoDisponible mensaje={errorPagina} />;
  if (errorCursos) return <NoDisponible mensaje="Esta inscripción no está disponible" />;
  if (!cursos || !pagina) return <div style={{ minHeight: "100dvh", background: "#F6F7F9" }} aria-busy="true" />;
  if (cerrada) return <NoDisponible mensaje="Este grupo ya no recibe inscripciones" />;
  if (!cobro && (!curso || id == null)) {
    // El de la dirección no está: a la inscripción sin grupo, que elige otro.
    if (pedido != null) return <Navigate to={urlInscribirmeDe(sub)} replace state={{ grupoNoDisponible: true }} />;
    return <NoDisponible mensaje="Por ahora no hay grupos con la inscripción abierta" />;
  }

  const c = paleta(pagina.color.hex);
  return (
    // Esquinas poco redondeadas en toda la inscripción (boceto elegido, 29-nov):
    // los 20 px de la app dejaban los botones casi ovalados.
    <div style={{ minHeight: "100dvh", background: "#F6F7F9", fontFamily: "Roboto, system-ui, sans-serif", ...ESQUINAS }}>
      <div className="mx-auto w-full max-w-[480px] px-4 py-6">
        <header className="mb-4 flex items-center gap-3">
          <a
            href={urlPaginaDe(sub)}
            aria-label="Volver a los cursos"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3.5 text-[13px] font-semibold text-[#374151] shadow-sm hover:bg-[#F9FAFB]"
          >
            ← {pagina.nombre}
          </a>
        </header>
        <main className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-sm">
          {cobro ? (
            <PagoParaInscribir
              sub={sub}
              cobro={cobro}
              color={c.oscuro}
              urlEstado={(token) => `${urlPaginaDe(sub)}/pagar/${encodeURIComponent(token)}`}
              urlPagina={urlPaginaDe(sub)}
              whatsapp={enlaceWhatsapp(pagina)?.url ?? null}
              onPagado={() => {
                guardarCobro(sub, null);
                guardarBorrador(sub, null);
                setPagado(true);
              }}
              onSalir={() => {
                guardarCobro(sub, null);
                // Pagado, no se vuelve al formulario.
                if (!pagado) setCobro(null);
              }}
            />
          ) : enviada ? (
            <Enviada
              {...enviada}
              sub={sub}
              color={c.oscuro}
              whatsapp={enlaceWhatsapp(pagina)?.url ?? null}
              urlPagina={urlPaginaDe(sub)}
              urlMiCuenta={urlMiCuentaDe(sub)}
            />
          ) : curso && id != null ? (
            <Formulario
              sub={sub}
              negocio={pagina.nombre}
              cursos={cursos.filter((x) => x.grupos.length > 0)}
              cursoInicial={curso}
              grupoInicial={id}
              fotos={fotos}
              setFotos={setFotos}
              pedido={pedido}
              cambiado={cambiado}
              color={c.oscuro}
              onEnviada={setEnviada}
              onCerrada={() => setCerrada(true)}
              whatsapp={enlaceWhatsapp(pagina)?.url ?? null}
              onCobrar={(x) => {
                guardarCobro(sub, x);
                setCobro(x);
              }}
            />
          ) : null}
        </main>
        <a href="https://bamardev.com" className="mt-6 flex items-center justify-center gap-1.5 text-xs text-[#6B7280]">
          <MarcaBamarDev />
          Powered by BamarDev
        </a>
      </div>
    </div>
  );
}

function Formulario({
  sub,
  negocio,
  cursos,
  cursoInicial,
  grupoInicial,
  fotos,
  setFotos,
  pedido,
  cambiado,
  color,
  onEnviada,
  onCerrada,
  whatsapp,
  onCobrar,
}: {
  sub: string;
  negocio: string;
  cursos: CursoPublico[];
  cursoInicial: CursoPublico;
  grupoInicial: number;
  fotos: FotosInscripcion;
  setFotos: (f: FotosInscripcion) => void;
  /** El grupo que pedía la dirección, o null. */
  pedido: number | null;
  /** El grupo del enlace ya no se publica: se eligió otro por la persona. */
  cambiado: boolean;
  color: string;
  onEnviada: (e: EnvioHecho) => void;
  onCerrada: () => void;
  whatsapp: string | null;
  /** Hay que pagar el QR antes de quedar inscrito. */
  onCobrar: (c: CobroAbierto) => void;
}) {
  const [borrador] = useState(() => leerBorrador(sub));
  // La elección y el paso sólo vuelven con el mismo enlace y si el grupo sigue.
  const [retoma] = useState(
    () =>
      !!borrador &&
      borrador.pedido === pedido &&
      cursos.some((x) => x.id === borrador.cursoId && x.grupos.some((g) => g.id === borrador.grupoId)),
  );
  const [paso, setPaso] = useState<Paso>(() => {
    if (!retoma) return 1;
    const sinFotos = cursos.find((x) => x.id === borrador!.cursoId)?.pideFotos === false;
    return borrador!.paso === 3 && sinFotos ? 4 : borrador!.paso;
  });
  const [cursoId, setCursoId] = useState(retoma ? borrador!.cursoId : cursoInicial.id);
  const [grupoId, setGrupoId] = useState<number | null>(retoma ? borrador!.grupoId : grupoInicial);
  const [datos, setDatos] = useState({ ...DATOS_VACIOS, ...borrador?.datos });
  const [tutor, setTutor] = useState({ nombre: "", telefono: "", ...borrador?.tutor });
  const [marcadas, setMarcadas] = useState<TipoFoto[]>([]);
  const [planId, setPlanId] = useState<number | null>(retoma ? borrador!.planId : null);
  const [mensaje, setMensaje] = useState(borrador?.mensaje ?? "");
  const [pideTutor, setPideTutor] = useState(borrador?.pideTutor ?? false);
  const [pagoElegido, setPagoElegido] = useState<OpcionPagoClave | null>(null);
  // El banco no generó el QR: se ofrece WhatsApp.
  const [sinQr, setSinQr] = useState(false);
  const [telefonoMal, setTelefonoMal] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  // El carnet ya revisado (para no preguntar de nuevo) y, si es de un
  // estudiante, su nombre de pila.
  const [carnetVisto, setCarnetVisto] = useState<string | null>(borrador?.carnetVisto ?? null);
  const [conocido, setConocido] = useState<string | null>(borrador?.conocido ?? null);
  const [grupoRevisado, setGrupoRevisado] = useState<number | null>(borrador?.grupoRevisado ?? borrador?.grupoId ?? null);
  // Ya está inscrito en el horario elegido: en vez de seguir, va a sus cuotas.
  const [inscrito, setInscrito] = useState<{ nombre: string; token: string } | null>(null);
  // Tocó «Siguiente» faltando algo: se marca qué (y se lo lleva ahí).
  const [intento, setIntento] = useState(0);
  const [marcar, setMarcar] = useState(false);
  const formulario = useRef<HTMLDivElement>(null);

  useEffect(() => {
    guardarBorrador(sub, { pedido, paso, cursoId, grupoId, datos, tutor, planId, mensaje, carnetVisto, conocido, grupoRevisado, pideTutor });
  }, [sub, pedido, paso, cursoId, grupoId, datos, tutor, planId, mensaje, carnetVisto, conocido, grupoRevisado, pideTutor]);

  useEffect(() => setMarcar(false), [paso]);

  useEffect(() => {
    if (!intento) return;
    const mal = formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    mal?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    mal?.focus({ preventScroll: true });
  }, [intento]);
  const [buscando, setBuscando] = useState(false);

  const curso = cursos.find((x) => x.id === cursoId) ?? cursoInicial;
  const grupo = curso.grupos.find((g) => g.id === grupoId) ?? null;
  // Con una sola sede no se la nombra: está en «El curso», con su dirección.
  const variasSedes = new Set(cursos.flatMap((x) => x.grupos.map((g) => g.sede.id))).size > 1;
  const variasFechas = new Set(curso.grupos.map((g) => `${g.fechaInicio}:${g.dias.join("")}`)).size > 1;
  const adelanto = grupo?.adelantoDesde ?? null;
  const modulos = curso.modulos?.length ? curso.modulos : curso.materias;
  const planes = curso.planes ?? [];
  const mesAMes = planes.find((x) => x.generado === "MES_A_MES");
  const plan = planes.find((x) => x.id === planId) ?? mesAMes ?? planes[0] ?? null;
  const pideFotos = curso.pideFotos !== false;
  const pasos: Paso[] = pideFotos ? [1, 2, 3, 4] : [1, 2, 4];
  // L4: una fecha imposible (futura, o de más de 100 años) se dice en el campo
  // y no deja seguir. Antes pasaba, y el backend contestaba «Sos menor de edad».
  const nacimiento = isoDeFechaEscrita(datos.fechaTexto);
  const fechaMal =
    datos.fechaTexto.length === 10 && !nacimiento ? "Esa fecha no existe: revisala" : problemaFechaNacimiento(nacimiento);
  const edad = fechaMal ? null : edadDe(nacimiento);
  const esMenor = pideTutor || (edad != null && edad < MAYORIA_DE_EDAD);
  const faltanFotos = fotosQueFaltan(fotos);
  const opciones = [...(grupo?.opciones ?? [])].sort((a, b) => ordenDePago(a.clave) - ordenDePago(b.clave));
  const pagaAhora = curso.pagoObligatorio === true && opciones.length > 0;
  const pago = pagaAhora ? (opciones.find((o) => o.clave === pagoElegido) ?? opciones[0]) : null;
  // Con la reserva en venta, la pantalla habla de reservar.
  const reserva = pagaAhora ? (opciones.find((o) => o.clave === "ADELANTO") ?? null) : null;
  // A un estudiante se lo vuelve a revisar si cambia de horario: puede que en
  // ese ya esté inscrito.
  const visto = carnetVisto != null && carnetVisto === datos.ci.trim() && (conocido == null || grupoRevisado === grupoId);
  const esConocido = visto && conocido != null;

  // El carnet y el envío se verifican por separado: el token de Turnstile se
  // gasta en un pedido.
  const verCarnet = useVerificacion(() => void revisarCarnet(), paso === 2 && !visto);
  const verEnvio = useVerificacion(() => void enviar(), paso === 4);

  /** Lo que no deja seguir en cada paso, dicho en una línea. */
  function motivo(p: Paso): string {
    if (p === 1) {
      if (!grupo) return "Elegí un horario para seguir";
      // M5: sólo el pago cubre el cupo, y con el grupo lleno ya no se recibe.
      return grupo.cuposLibres === 0 ? "Ese grupo está lleno, comunicate con la academia o elegí otro horario" : "";
    }
    if (p === 2) {
      if (!visto) {
        return datos.ci.trim() ? "" : "Falta tu carnet";
      }
      if (esConocido) return "";
      const f: string[] = [];
      if (!datos.ci.trim()) f.push("tu carnet");
      if (!datos.apellidos.trim() || !datos.nombres.trim()) f.push("tu nombre y apellidos");
      // Obligatoria otra vez (Drick, 08-nov): la academia la necesita en la
      // ficha y dice si hay que pedir tutor. El backend también la exige.
      if (!nacimiento && !fechaMal) f.push("tu fecha de nacimiento");
      if (datos.telefono.replace(/\D/g, "").length < 7) f.push("tu WhatsApp");
      if (esMenor && (!tutor.nombre.trim() || tutor.telefono.replace(/\D/g, "").length < 7)) f.push("los datos de tu tutor");
      return f.length ? faltaTexto(f) : fechaMal;
    }
    // M4: las fotos no bloquean (el instituto las pide en persona si no llegan);
    // y el pago no pide nada más.
    return "";
  }
  const bloqueo = motivo(paso);
  /** El aviso bajo un campo: sólo después de querer seguir sin completarlo. */
  const falta = (vacio: boolean, texto: string) => (marcar && vacio ? texto : "");
  const telefonoCorto = (t: string) => t.replace(/\D/g, "").length < 7;
  function marcarFaltantes() {
    setMarcar(true);
    setIntento((n) => n + 1);
  }
  // Las fotos no son obligatorias (M4) y la página lo tiene que decir así: «Faltan 3 fotos» sonaba a
  // que no se podía seguir (Drick, 08-nov).
  const notaFotos =
    paso === 3 && faltanFotos.length
      ? faltanFotos.length === 3
        ? "Las fotos son opcionales: podés seguir sin ellas."
        : `Te ${faltanFotos.length === 1 ? "falta 1 foto" : `faltan ${faltanFotos.length} fotos`}, pero son opcionales: podés seguir.`
      : "";

  /** ¿El carnet ya es de un estudiante? Si falla, sigue como alguien nuevo. */
  async function revisarCarnet() {
    const ci = datos.ci.trim();
    setError("");
    setBuscando(true);
    try {
      const r = await apiAcademiaPublica.carnet(sub, {
        ci,
        ...(grupoId != null ? { grupoId } : {}),
        ...(verCarnet.token ? { captcha: verCarnet.token } : {}),
      });
      if (r.nombre && r.tokenInscrito) {
        // No se da por revisado: si vuelve, se pregunta de nuevo.
        setInscrito({ nombre: r.nombre, token: r.tokenInscrito });
        setConocido(null);
        setCarnetVisto(null);
      } else {
        setConocido(r.nombre);
        setGrupoRevisado(grupoId);
        setCarnetVisto(ci);
        // A quien ya conocemos no le queda nada que escribir: directo al pago.
        if (r.nombre) setPaso(4);
      }
    } catch {
      setConocido(null);
      setCarnetVisto(ci);
    } finally {
      setBuscando(false);
      verCarnet.reiniciar();
    }
  }

  async function enviar() {
    if (bloqueo) return marcarFaltantes();
    setError("");
    setSinQr(false);
    setEnviando(true);
    // Con el pago obligatorio el plan sale de lo que paga.
    const planEnviado = pago ? pago.planPagoId : (plan?.id ?? null);
    // La reserva se paga por su mínimo: el servidor lo pone si no va un monto.
    const loQuePaga = pago ? { opcion: pago.clave } : {};
    try {
      const base = {
        grupoId: grupoId!,
        ci: datos.ci.trim(),
        ciExpedido: datos.ciExpedido,
        ...(planEnviado != null ? { planPagoId: planEnviado } : {}),
        ...loQuePaga,
        ...(mensaje.trim() ? { mensaje: mensaje.trim() } : {}),
        privacidad: true as const,
        ...(verEnvio.token ? { captcha: verEnvio.token } : {}),
      };
      const r = esConocido
        ? await apiAcademiaPublica.preinscribir(sub, { ...base, conocido: true })
        : await apiAcademiaPublica.preinscribir(
        sub,
        {
          grupoId: grupoId!,
          nombres: datos.nombres.trim(),
          apellidos: datos.apellidos.trim(),
          telefono: datos.telefono.trim(),
          ...(nacimiento ? { fechaNacimiento: nacimiento } : {}),
          ...(edad != null ? { edad } : {}),
          ci: datos.ci.trim(),
          ciExpedido: datos.ciExpedido,
          ...(esMenor ? { tutor: { nombre: tutor.nombre.trim(), telefono: tutor.telefono.trim() } } : {}),
          ...(planEnviado != null ? { planPagoId: planEnviado } : {}),
          ...loQuePaga,
          ...(mensaje.trim() ? { mensaje: mensaje.trim() } : {}),
          privacidad: true,
          ...(verEnvio.token ? { captcha: verEnvio.token } : {}),
        },
        pideFotos ? fotos : {},
      );
      const seSigue = r.solicitud ? { solicitud: r.solicitud } : r.token ? { token: r.token } : null;
      if (r.requierePago && r.qr && seSigue && grupo) {
        // El borrador se queda: si no paga y vuelve, no escribe todo de nuevo.
        onCobrar({
          ...seSigue,
          qr: r.qr,
          nombre: esConocido ? conocido! : datos.nombres.trim().split(" ")[0],
          resumen: `${curso.nombre} · ${diasCortos(grupo.dias)} · ${grupo.horaInicio} a ${grupo.horaFin}`,
          ...(pago?.clave === "ADELANTO" ? { restos: restoDespuesDeReservar(grupo, r.qr.monto) } : {}),
        });
        return;
      }
      guardarBorrador(sub, null);
      const primerPago = plan?.generado === "COMPLETO" ? (curso.precioCompleto ?? null) : (curso.precioModulo ?? null);
      onEnviada({
        nombre: esConocido ? conocido! : datos.nombres.trim().split(" ")[0],
        r,
        curso,
        grupo,
        forma: plan ? (plan.generado === "MES_A_MES" ? "Mes a mes" : plan.generado === "COMPLETO" ? "Pago completo" : plan.nombre) : null,
        primerPago,
        // Las fotos de un estudiante que ya existe las tiene la recepción.
        sinFotos: esConocido || !pideFotos ? [] : faltanFotos,
      });
    } catch (e) {
      const codigo = e instanceof ErrorPublico ? e.codigo : undefined;
      if (codigo === "CARNET_NO_REGISTRADO") {
        // Lo dieron de baja mientras completaba: que escriba sus datos.
        setConocido(null);
        setPaso(2);
        setError(e instanceof Error ? e.message : "Completá tus datos.");
      } else if (codigo === "TUTOR_REQUERIDO") {
        setPideTutor(true);
        setPaso(2);
        setError("Sos menor de edad: completá los datos de tu madre, padre o tutor.");
      } else if (codigo === "FOTOS_REQUERIDAS" && e instanceof ErrorPublico) {
        const faltan = Array.isArray(e.detalle.faltan) ? (e.detalle.faltan as TipoFoto[]) : [];
        setMarcadas(faltan);
        setPaso(3);
        setError(faltan.length ? `${textoFaltanFotos(faltan.length)}: sacalas de nuevo.` : e.message);
      } else if (codigo === "GRUPO_LLENO") {
        // Se llenó mientras completaba el formulario: vuelve a elegir horario.
        setPaso(1);
        setError("El grupo está lleno, comunicate con la academia o elegí otro horario.");
      } else if (codigo === "GRUPO_NO_DISPONIBLE" || codigo === "PREINSCRIPCION_NO_DISPONIBLE") {
        onCerrada();
        return;
      } else if (codigo === "QR_NO_GENERADO") {
        setSinQr(true);
        setError(e instanceof Error ? e.message : "No pudimos generar el QR.");
      } else if (codigo === "TELEFONO_INVALIDO") {
        setTelefonoMal(true);
        setPaso(2);
        setError(e instanceof Error ? e.message : "Revisá el número de WhatsApp.");
      } else {
        setError(e instanceof Error ? e.message : "No se pudo enviar. Probá de nuevo.");
      }
      // El token de Turnstile es de un solo uso: el backend ya lo gastó.
      verEnvio.reiniciar();
    } finally {
      setEnviando(false);
    }
  }

  const boton = { background: color, boxShadow: "0 2px 6px rgba(15, 23, 42, 0.18)" };
  if (inscrito && grupo) {
    return (
      <div className="space-y-5 p-5">
        <div className="text-center">
          <Palomita color={color} />
          <h1 className="text-xl font-bold text-[#111827]">Ya estás inscrito, {inscrito.nombre}</h1>
          <p className="mt-1 text-sm text-[#4B5563]">Tu lugar en este horario ya está asegurado. Para pagar, entrá a tus cuotas.</p>
        </div>
        <dl aria-label="Tu inscripción" className="divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-1 text-sm">
          <Fila etiqueta="Curso">{curso.nombre}</Fila>
          <Fila etiqueta="Horario">
            {diasCortos(grupo.dias)} · {grupo.horaInicio} a {grupo.horaFin}
          </Fila>
          <Fila etiqueta="Empieza">
            {fechaCorta(grupo.fechaInicio)}
            {variasSedes ? ` · Sede ${grupo.sede.nombre}` : ""}
          </Fila>
        </dl>
        <div className="flex flex-col gap-2">
          <a href={`${urlPaginaDe(sub)}/pagar/${encodeURIComponent(inscrito.token)}`} className="rounded-xl py-3.5 text-center text-[15px] font-semibold text-white" style={boton}>
            Ir a mis cuotas
          </a>
          <button
            type="button"
            onClick={() => {
              setInscrito(null);
              setPaso(1);
            }}
            className="rounded-xl border border-[#D1D5DB] bg-white py-3.5 text-[15px] font-semibold text-[#374151] hover:bg-[#F9FAFB]"
          >
            Elegir otro horario
          </button>
          <button
            type="button"
            onClick={() => {
              setInscrito(null);
              setDatos({ ...datos, ci: "" });
            }}
            className="mx-auto min-h-10 text-[13px] font-semibold underline"
            style={{ color }}
          >
            Usar otro carnet
          </button>
        </div>
      </div>
    );
  }
  return (
    <div ref={formulario}>
      {/* Dónde está y cuánto falta: el título de cada paso dice el resto. */}
      <div
        role="progressbar"
        aria-label={`Paso ${pasos.indexOf(paso) + 1} de ${pasos.length}: ${TITULOS[paso]}`}
        aria-valuemin={1}
        aria-valuemax={pasos.length}
        aria-valuenow={pasos.indexOf(paso) + 1}
        className="flex gap-1 px-5 pt-4"
      >
        {pasos.map((i) => (
          <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: i <= paso ? color : "#E5E7EB" }} />
        ))}
      </div>

      <div className="space-y-5 p-5">

        {paso === 1 && (
          <div className="space-y-4">
            {cursos.length > 1 && <h1 className="text-xl font-bold text-[#111827]">¿Qué querés estudiar?</h1>}
            {cambiado && (
              <p role="status" className="rounded-xl bg-[#FFFBEB] px-3.5 py-2.5 text-[13px] text-[#92400E]">
                El horario de ese enlace ya no recibe inscripciones. Revisá cuál querés antes de seguir.
              </p>
            )}
            {cursos.length > 1 && (
              <div role="radiogroup" aria-label="Curso" className="flex flex-wrap gap-2">
                {cursos.map((x) => {
                  const on = x.id === cursoId;
                  return (
                    <button
                      key={x.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        setCursoId(x.id);
                        setGrupoId((x.grupos.find((g) => g.cuposLibres !== 0) ?? x.grupos[0])?.id ?? null);
                        setPlanId(null);
                      }}
                      className="min-h-10 rounded-full border px-3.5 py-1.5 text-sm"
                      style={on ? { borderColor: color, color, fontWeight: 600, background: tinte(color) } : { borderColor: "#E5E7EB", color: "#374151", background: "#ffffff" }}
                    >
                      {x.nombre}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex items-center justify-between gap-3 border-b border-[#EEF0F3] pb-3">
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-[#111827]">{curso.nombre}</p>
                <p className="text-[13px] text-[#6B7280]">
                  {modulos.length > 0 &&
                    (curso.precioModulo != null
                      ? `${modulos.length} ${modulos.length === 1 ? "mes" : "meses"}`
                      : `${modulos.length} ${modulos.length === 1 ? "módulo" : "módulos"}`)}
                  {modulos.length > 0 && (reserva || curso.precioModulo != null) && " · "}
                  {reserva ? (
                    <>
                      reservás con <strong style={{ color }}>{bs(reserva.monto)}</strong>
                    </>
                  ) : (
                    curso.precioModulo != null && `${bs(curso.precioModulo)} por mes`
                  )}
                </p>
              </div>
              <BotonInfo texto="Info" titulo={curso.nombre} color={color}>
                <InfoDelCurso curso={curso} color={color} />
                <h3 className="mb-3 mt-5 border-t border-[#EEF0F3] pt-4 text-base font-bold text-[#111827]">Cómo se paga</h3>
                <InfoDelPago curso={curso} grupo={grupo} color={color} />
              </BotonInfo>
            </div>
            {cursos.length === 1 && <h1 className="text-xl font-bold text-[#111827]">{variasFechas ? "¿Cuándo empezás?" : "¿A qué hora venís?"}</h1>}
            <ElegirHorario grupos={curso.grupos} elegido={grupoId} onElegir={setGrupoId} color={color} conSede={variasSedes} />
          </div>
        )}

        {paso === 2 && (
          <div className="space-y-4">
            <div>
              <h1 className="text-xl font-bold text-[#111827]">Tus datos</h1>
              <p className="text-[13px] text-[#6B7280]">
                {visto ? "Como figuran en tu carnet." : "Empezá por tu carnet."}
              </p>
            </div>
            <div className="grid grid-cols-[1fr_90px] gap-3">
              <CampoP etiqueta="Carnet de identidad" error={falta(!datos.ci.trim(), "Escribí tu carnet")}>
                <input value={datos.ci} onChange={(e) => setDatos({ ...datos, ci: e.target.value })} inputMode="numeric" {...marcado(marcar && !datos.ci.trim())} />
              </CampoP>
              <CampoP etiqueta="Expedido">
                <select value={datos.ciExpedido} onChange={(e) => setDatos({ ...datos, ciExpedido: e.target.value })} className={INPUT}>
                  {EXPEDIDOS.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </CampoP>
            </div>
            {!visto && <Verificacion v={verCarnet} color={color} />}
            {esConocido && (
              <div role="status" className="flex items-start gap-3 rounded-xl border p-4" style={{ borderColor: color, background: tinte(color) }}>
                <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white" style={{ background: color }}>
                  <Icon name="check" size={18} />
                </span>
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-sm font-bold text-[#111827]">Hola, {conocido}: ya tenemos tus datos</span>
                  <span className="block text-[13px] text-[#4B5563]">No hace falta que los escribas de nuevo. Si cambió algo, avisanos cuando vengas.</span>
                </span>
              </div>
            )}
            {visto && !esConocido && (
              <>
            <CampoP etiqueta="Apellidos" error={falta(!datos.apellidos.trim(), "Escribí tus apellidos")}>
              <input value={datos.apellidos} onChange={(e) => setDatos({ ...datos, apellidos: e.target.value })} autoComplete="family-name" {...marcado(marcar && !datos.apellidos.trim())} />
            </CampoP>
            <CampoP etiqueta="Nombres" error={falta(!datos.nombres.trim(), "Escribí tus nombres")}>
              <input value={datos.nombres} onChange={(e) => setDatos({ ...datos, nombres: e.target.value })} autoComplete="given-name" {...marcado(marcar && !datos.nombres.trim())} />
            </CampoP>
            <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              {/* Escrita y no con el calendario (28-nov): en el celular costaba retroceder años. */}
              <CampoP etiqueta="Fecha de nacimiento" error={fechaMal || falta(!nacimiento, "Escribí tu fecha: día, mes y año")}>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="bday"
                  placeholder="DD/MM/AAAA"
                  value={datos.fechaTexto}
                  onChange={(e) => setDatos({ ...datos, fechaTexto: conBarrasDeFecha(e.target.value) })}
                  {...marcado(!!fechaMal || (marcar && !nacimiento))}
                />
              </CampoP>
              <CampoP etiqueta="WhatsApp" error={falta(telefonoCorto(datos.telefono), "Escribí tu número de WhatsApp")}>
                <input
                  value={datos.telefono}
                  onChange={(e) => {
                    setDatos({ ...datos, telefono: e.target.value });
                    setTelefonoMal(false);
                  }}
                  inputMode="tel"
                  autoComplete="tel"
                  {...marcado(telefonoMal || (marcar && telefonoCorto(datos.telefono)))}
                />
              </CampoP>
            </div>
            {esMenor && (
              <fieldset className="space-y-3 rounded-xl bg-[#FFFBEB] p-3.5">
                <legend className="sr-only">Datos del tutor</legend>
                <p className="text-sm font-semibold text-[#92400E]">
                  {edad != null ? `Tenés ${edad} años: ` : "Sos menor de edad: "}datos de tu madre, padre o tutor
                </p>
                <CampoP etiqueta="Nombre del tutor" error={falta(!tutor.nombre.trim(), "Escribí el nombre del tutor")}>
                  <input value={tutor.nombre} onChange={(e) => setTutor({ ...tutor, nombre: e.target.value })} {...marcado(marcar && !tutor.nombre.trim())} />
                </CampoP>
                <CampoP etiqueta="Su WhatsApp" error={falta(telefonoCorto(tutor.telefono), "Escribí su número de WhatsApp")}>
                  <input value={tutor.telefono} onChange={(e) => setTutor({ ...tutor, telefono: e.target.value })} inputMode="tel" {...marcado(marcar && telefonoCorto(tutor.telefono))} />
                </CampoP>
              </fieldset>
            )}
              </>
            )}
          </div>
        )}

        {paso === 3 && (
          <div className="space-y-4">
            <div>
              <h1 className="text-xl font-bold text-[#111827]">Tus fotos</h1>
              <p className="text-[13px] text-[#6B7280]">
                <strong className="font-semibold text-[#374151]">Son opcionales.</strong> Se usan para tu certificado y sólo las ve la dirección.
              </p>
            </div>
            <CapturaFotos
              fotos={fotos}
              onCambiar={(f) => {
                setFotos(f);
                setMarcadas((m) => m.filter((t) => !f[t]));
              }}
              marcadas={marcadas}
              compacto
              color={color}
            />
          </div>
        )}

        {paso === 4 && (
          <div className="space-y-4">
            {esConocido && (
              <div role="status" className="flex items-center gap-3 rounded-xl border px-3.5 py-2.5" style={{ borderColor: color, background: tinte(color) }}>
                <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white" style={{ background: color }}>
                  <Icon name="check" size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-[#111827]">Hola, {conocido}</span>
                  <span className="block text-[13px] text-[#4B5563]">Ya tenemos tus datos.</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    // Otra persona: se borra el carnet.
                    setConocido(null);
                    setCarnetVisto(null);
                    setDatos({ ...datos, ci: "" });
                    setError("");
                    setPaso(2);
                  }}
                  className="min-h-10 shrink-0 text-[13px] font-semibold underline"
                  style={{ color }}
                >
                  No soy yo
                </button>
              </div>
            )}
            <div>
              <h1 className="text-xl font-bold text-[#111827]">{reserva ? "Reservá tu cupo" : pagaAhora ? "Pagá para inscribirte" : "¿Cómo querés pagar?"}</h1>
              <p className="text-[13px] text-[#6B7280]">
                {grupo
                  ? `${diasCortos(grupo.dias)} · ${grupo.horaInicio} a ${grupo.horaFin} · ${fechaCorta(grupo.fechaInicio).replace("-", " ")}${variasSedes ? ` · Sede ${grupo.sede.nombre}` : ""}`
                  : curso.nombre}
              </p>
            </div>
            {pago && grupo && (
              <ElegirPago curso={curso} grupo={grupo} opciones={opciones} elegida={pago.clave} onElegir={setPagoElegido} color={color} />
            )}
            {!pagaAhora && planes.length > 0 && (
              <div role="radiogroup" aria-label="Forma de pago" className="space-y-2">
                {planes.map((pl) => {
                  const on = plan?.id === pl.id;
                  const n = modulos.length;
                  const [titulo, monto, linea, detalle] =
                    pl.generado === "MES_A_MES" && curso.precioModulo != null
                      ? ["Mes a mes", bs(curso.precioModulo), `${bs(curso.precioModulo)} por módulo (${n} ${n === 1 ? "cuota" : "cuotas"})`, "El primero al empezar; los demás vencen al empezar cada módulo"]
                      : pl.generado === "COMPLETO" && curso.precioCompleto != null
                        ? ["Pago completo", bs(curso.precioCompleto), curso.ahorro ? `Ahorrás ${bs(curso.ahorro)}` : "", `Un solo pago que cubre ${n === 1 ? "el módulo" : `los ${n} módulos`}`]
                        : (() => {
                            // Un plan a medida (el Modular): sus pagos y su total, como en la hoja de precios.
                            const det = (grupo?.opciones ?? []).find((o) => o.planPagoId === pl.id && o.plan)?.plan;
                            return det ? [pl.nombre, bs(det.total), pagosDelPlan(det), ""] : [pl.nombre, "", "", ""];
                          })();
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setPlanId(pl.id)}
                      className="flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left"
                      style={{ borderColor: on ? color : "#E5E7EB", borderWidth: on ? 2 : 1, background: on ? tinte(color) : "#ffffff" }}
                    >
                      <Marca on={on} color={color} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-bold text-[#111827]">{titulo}</span>
                          <span className="text-base font-bold text-[#111827]">{monto}</span>
                        </span>
                        {linea &&
                          (pl.generado === "COMPLETO" ? (
                            <span className="mt-1 inline-block rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[12px] font-semibold text-[#047857]">{linea}</span>
                          ) : (
                            <span className="block text-[13px] text-[#4B5563]">{linea}</span>
                          ))}
                        {detalle && <span className="block text-[13px] text-[#6B7280]">{detalle}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {!pagaAhora && adelanto != null && (
              <p role="note" className="rounded-xl bg-[#F9FAFB] px-3.5 py-2.5 text-[13px] text-[#374151]">
                ¿No podés pagar todo ahora? Asegurás tu cupo pagando una parte, desde <strong className="text-[#111827]">{bs(adelanto)}</strong>.
              </p>
            )}
            {/* Pagando ahora, la pantalla es sólo para pagar: las preguntas van por WhatsApp. */}
            {!pagaAhora && (
              <CampoP etiqueta="¿Algo que quieras preguntar? (opcional)">
                <textarea value={mensaje} onChange={(e) => setMensaje(e.target.value.slice(0, 500))} rows={2} className={`${INPUT} resize-y`} />
              </CampoP>
            )}
            <Verificacion v={verEnvio} color={color} />
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-[#FEE2E2] px-3.5 py-2.5 text-sm text-[#B91C1C]">
            {error}
          </p>
        )}

        {sinQr && whatsapp && (
          <a
            href={urlWhatsappConTexto(
              whatsapp,
              `Hola, quiero inscribirme en ${curso.nombre}${grupo ? ` (${diasCortos(grupo.dias)}, ${grupo.horaInicio} a ${grupo.horaFin}, empieza el ${fechaCorta(grupo.fechaInicio)})` : ""}. No me salió el QR para pagar.${esConocido ? "" : ` Soy ${datos.nombres.trim()} ${datos.apellidos.trim()}.`}`,
            )}
            target="_blank"
            rel="noreferrer"
            className="block rounded-xl bg-[#047857] py-3.5 text-center text-[15px] font-semibold text-white"
          >
            Escribirnos por WhatsApp
          </a>
        )}

        <div className="space-y-2">
          <div className="flex gap-2">
            {paso > 1 && (
              <button
                type="button"
                onClick={() => {
                  setError("");
                  // Un estudiante conocido, o una academia sin fotos, no pasó por ellas.
                  setPaso((paso === 4 && (esConocido || !pideFotos) ? 2 : paso - 1) as Paso);
                }}
                className="rounded-xl border border-[#D1D5DB] bg-white px-4 py-3.5 text-[15px] font-semibold text-[#374151] hover:bg-[#F9FAFB]"
              >
                Atrás
              </button>
            )}
            {paso < 4 ? (
              <button
                type="button"
                disabled={buscando || verCarnet.esperando}
                aria-describedby="motivo-paso"
                onClick={() => {
                  // El botón no se apaga (28-nov): si falta algo, dice qué.
                  if (bloqueo) return marcarFaltantes();
                  setError("");
                  if (paso === 2 && !visto) return verCarnet.correr();
                  setPaso(paso === 2 && (esConocido || !pideFotos) ? 4 : ((paso + 1) as Paso));
                }}
                className="flex-1 rounded-xl py-3.5 text-[15px] font-semibold text-white disabled:opacity-50"
                style={boton}
              >
                {verCarnet.esperando ? "Verificando…" : buscando ? "Buscando…" : paso === 3 && faltanFotos.length === 3 ? "Seguir sin fotos" : "Siguiente"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (bloqueo) return marcarFaltantes();
                  verEnvio.correr();
                }}
                disabled={enviando || verEnvio.esperando}
                className="flex-1 rounded-xl py-3.5 text-[15px] font-semibold text-white disabled:opacity-60"
                style={boton}
              >
                {verEnvio.esperando
                  ? "Verificando…"
                  : pago
                    ? enviando
                      ? "Generando el QR…"
                      : `Pagar con QR · ${bs(pago.monto)}`
                    : enviando
                      ? "Enviando…"
                      : "Enviar inscripción"}
              </button>
            )}
          </div>
          <p
            id="motivo-paso"
            role={marcar && bloqueo ? "alert" : undefined}
            className={`text-center text-[13px] ${marcar && bloqueo ? "font-semibold text-[#B91C1C]" : "text-[#6B7280]"}`}
          >
            {paso < 4 ? (
              bloqueo || notaFotos
            ) : (
              <>
                {!pagaAhora &&
                  (adelanto != null
                    ? "Después de enviar podés pagar desde esta página, todo o una parte, o en el instituto. "
                    : "Después de enviar podés pagar desde esta página o en el instituto. ")}
                {/* Sin casilla (pedido del dueño, 29-nov): se acepta al mandar, y se dice. */}
                Al continuar aceptás la{" "}
                <a href={urlPrivacidadDe(sub)} target="_blank" rel="noreferrer" className="underline">
                  política de privacidad
                </a>{" "}
                de {negocio} y que te escriban por WhatsApp.
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Derick, 04-nov: el estado de cuenta de la inscripción recién enviada, para
 * cobrarla en la misma pantalla. null mientras carga, o si no se pudo (un
 * backend anterior sin `token`, o la red): entonces queda lo de siempre.
 */
function useEstadoDeLaInscripcion(sub: string, token: string | null | undefined) {
  const [d, setD] = useState<EstadoCuentaPublico | null>(null);
  const [listo, setListo] = useState(!token);
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    if (!token) return;
    let vivo = true;
    apiAcademiaPublica
      .estadoCuenta(sub, token)
      .then((r) => vivo && setD(r))
      .catch(() => vivo && setD(null))
      .finally(() => vivo && setListo(true));
    return () => {
      vivo = false;
    };
  }, [sub, token, vuelta]);
  return { d, listo, recargar: () => setVuelta((v) => v + 1) };
}

function Enviada({
  sub,
  nombre,
  r,
  curso,
  grupo,
  forma,
  primerPago,
  sinFotos,
  color,
  whatsapp,
  urlPagina,
  urlMiCuenta,
}: {
  sub: string;
  nombre: string;
  r: PreinscripcionEnviada;
  curso: CursoPublico;
  grupo: GrupoPublico | null;
  forma: string | null;
  primerPago: number | null;
  sinFotos: TipoFoto[];
  color: string;
  whatsapp: string | null;
  urlPagina: string;
  urlMiCuenta: string;
}) {
  const n = (curso.modulos?.length ? curso.modulos : curso.materias).length;
  const variasSedes = new Set(curso.grupos.map((g) => g.sede.id)).size > 1;
  const estado = useEstadoDeLaInscripcion(sub, r.token);
  const d = estado.d;
  // Con el QR de cobro del instituto se paga acá mismo; si no, como siempre
  // (en la sede, o después con «Pagar mi inscripción»).
  const pagaAca =
    !!d &&
    (!!d.pago.enRevision ||
      (d.pago.modo === "FIJO" && !!d.qr && d.pago.opciones.length > 0) ||
      // El QR del banco no lleva imagen fija: la pantalla pide el suyo.
      (d.pago.modo === "AUTOMATIZADO" && d.pago.opciones.length > 0));
  // El carnet ya estaba inscrito en este horario: no se le habla de preinscripción.
  const congelado = d?.pago.estado === "CONGELADA";
  const yaInscrito = !!d && !congelado && d.pago.estado !== "PREINSCRITA";
  // Un «¡Listo!» sobre un pago que falta o que todavía se revisa hacía creer que
  // ya estaba inscrito (29-nov).
  const enRevision = !yaInscrito && !congelado && !!d?.pago.enRevision;
  const faltaPagar = !!d && !yaInscrito && !congelado && !enRevision && curso.pagoObligatorio === true;
  const titulo = !estado.listo
    ? `Un momento, ${nombre}…`
    : congelado
    ? `Tu curso está congelado, ${nombre}`
    : yaInscrito
    ? `Ya estás inscrito, ${nombre}`
    : enRevision
      ? `Estamos revisando tu pago, ${nombre}`
      : faltaPagar
        ? `Falta tu pago, ${nombre}`
        : `¡Listo, ${nombre}!`;
  return (
    <div className="space-y-5 p-5">
      <div className="text-center">
        {!enRevision && !faltaPagar && !congelado && <Palomita color={color} />}
        <h1 className="text-xl font-bold text-[#111827]">{titulo}</h1>
        {congelado ? (
          <p className="mt-1 text-sm text-[#4B5563]">Para volver a clases escribile al instituto: ahí eligen en qué grupo seguís. No tenés que inscribirte de nuevo.</p>
        ) : yaInscrito ? (
          <p className="mt-1 text-sm text-[#4B5563]">Tu lugar en este horario ya está asegurado: no hace falta inscribirte de nuevo.</p>
        ) : enRevision ? (
          <p className="mt-1 text-sm text-[#4B5563]">Todavía no estás inscrito: el instituto te avisa por WhatsApp cuando lo confirme.</p>
        ) : faltaPagar ? (
          <p className="mt-1 text-sm text-[#4B5563]">Todavía no estás inscrito: tu cupo se asegura recién cuando pagás.</p>
        ) : (
          estado.listo && (
            <>
              <p className="mt-1 text-sm font-semibold text-[#111827]">Quedaste preinscrito. Para asegurar tu cupo, pagá lo que corresponde.</p>
              <p className="mt-1 text-sm text-[#4B5563]">Podés pagar ahora desde esta página o acercarte al instituto. Sólo el pago asegura tu lugar.</p>
            </>
          )
        )}
      </div>
      <dl aria-label="Tu inscripción" className="divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-1 text-sm">
        <Fila etiqueta="Curso">
          {curso.nombre}
          {n ? ` · ${n} ${n === 1 ? "módulo" : "módulos"}` : ""}
        </Fila>
        {grupo && (
          <Fila etiqueta="Horario">
            {diasCortos(grupo.dias)} · {grupo.horaInicio} a {grupo.horaFin}
          </Fila>
        )}
        <Fila etiqueta="Empieza">
          {fechaCorta(r.grupo.fechaInicio)}
          {variasSedes ? ` · Sede ${r.grupo.sede}` : ""}
        </Fila>
        {forma && !yaInscrito && !congelado && <Fila etiqueta="Forma de pago">{forma}</Fila>}
      </dl>
      {!estado.listo ? (
        <div aria-busy="true" className="h-24 rounded-xl bg-[#F9FAFB]" />
      ) : pagaAca && d && r.token ? (
        <PagoEnLineaPublico d={d} sub={sub} token={r.token} color={color} whatsapp={whatsapp} onCambio={estado.recargar} />
      ) : primerPago != null && !yaInscrito && !congelado && (
        <section
          aria-label="Tu primer pago"
          className="space-y-1.5 rounded-xl border-2 p-4 text-sm"
          style={{ borderColor: color, background: tinte(color) }}
        >
          <p className="flex items-baseline justify-between gap-3">
            <span className="font-semibold text-[#111827]">Tu primer pago</span>
            <span className="text-xl font-bold text-[#111827]">{bs(primerPago)}</span>
          </p>
          <p className="text-[13px] text-[#4B5563]">
            Pagalo en {variasSedes ? `la sede ${r.grupo.sede}` : "el instituto"}
            {r.grupo.direccion ? `, ${r.grupo.direccion}` : ""}. Llevá tu carnet (y el de tu tutor, si sos menor).
          </p>
          <a href={urlMiCuenta} className="block text-[13px] font-semibold underline" style={{ color }}>
            O pagalo desde acá con tu carnet
          </a>
        </section>
      )}
      {sinFotos.length > 0 && (
        <p role="note" className="rounded-xl bg-[#FFFBEB] px-3.5 py-2.5 text-[13px] text-[#92400E]">
          No subiste {listaDeFotos(sinFotos)}. Cuando puedas, traé {sinFotos.length === 1 ? "esa foto" : "esas fotos"} al venir a pagar
          {whatsapp ? ` o ${sinFotos.length === 1 ? "mandala" : "mandalas"} por WhatsApp` : ""}: el instituto las usa para tu certificado.
        </p>
      )}
      {!yaInscrito && !congelado && (
        <p className="text-[13px] text-[#4B5563]">Cuando estés inscrito te mandamos por WhatsApp el enlace a tu estado de cuenta: ahí ves siempre lo que pagaste y lo que falta.</p>
      )}
      <div className="flex flex-col gap-2">
        {!pagaAca && (
          <a
            href={urlMiCuenta}
            className="rounded-xl py-3.5 text-center text-[15px] font-semibold text-white"
            style={{ background: color, boxShadow: "0 2px 6px rgba(15, 23, 42, 0.18)" }}
          >
            {yaInscrito || congelado ? "Ver mi cuenta" : "Pagar mi inscripción"}
          </a>
        )}
        {whatsapp && (
          <a
            href={whatsapp}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl border border-[#D1D5DB] bg-white py-3.5 text-center text-[15px] font-semibold text-[#374151] hover:bg-[#F9FAFB]"
          >
            Escribirnos por WhatsApp
          </a>
        )}
        <a href={urlPagina} className="rounded-xl border border-[#D1D5DB] bg-white py-3.5 text-center text-[15px] font-semibold text-[#374151] hover:bg-[#F9FAFB]">
          Ver otros cursos
        </a>
      </div>
    </div>
  );
}

/** El círculo con el visto bueno que encabeza las pantallas finales. */
function Palomita({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full text-white"
      style={{ background: color, boxShadow: `0 0 0 6px ${tinte(color)}` }}
    >
      <Icon name="check" size={28} />
    </span>
  );
}

const INPUT =
  "w-full rounded-xl border border-[#D1D5DB] bg-white px-3.5 py-2.5 text-base text-[#111827] outline-none focus:border-[#6B7280]";

/** Un campo, en rojo y anunciado como inválido si `mal`. */
const marcado = (mal: boolean) => ({
  "aria-invalid": mal || undefined,
  className: mal ? `${INPUT} !border-[#B91C1C] bg-[#FEF2F2]` : INPUT,
});

function CampoP({ etiqueta, error, children }: { etiqueta: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-semibold text-[#374151]">{etiqueta}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-[#B91C1C]">{error}.</span>}
    </label>
  );
}

function Fila({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-2.5">
      <dt className="shrink-0 text-[#6B7280]">{etiqueta}</dt>
      <dd className="text-right font-semibold text-[#111827]">{children}</dd>
    </div>
  );
}
