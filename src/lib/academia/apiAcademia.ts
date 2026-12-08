import { ApiError, qs, request, tokenStore } from "../api";
import { CAMPO_FOTO, formularioConFotos, hayFotos, nombreArchivo } from "./fotos";
import type {
  AgruparReporte,
  AjustesAcademia,
  AlumnoDelGrupo,
  AlumnoDetalle,
  AlumnoFila,
  AlumnoPorCobrar,
  Aula,
  AulaInput,
  Calendario,
  ClaseDelGrupo,
  ClasesDelGrupo,
  Carrera,
  CarreraInput,
  CarreraSimpleInput,
  CarritoInscripcion,
  CompletoMostrador,
  DescuentoInput,
  Docente,
  EditarAlumnoInput,
  EstudiantesAcademia,
  EstadoAsistencia,
  FiltroAlumnos,
  FiltroAlumnosGrupo,
  FiltroCobranza,
  ConsultaChoques,
  FiltroGrupos,
  FotosInscripcion,
  FranjasDeSede,
  GrupoDetalle,
  GrupoInput,
  CambioDeHorario,
  HorarioModuloInput,
  GrupoResumen,
  HistorialPagosDocente,
  HorarioDocente,
  QrDeDocente,
  HoyAcademia,
  InscripcionDetalle,
  InscripcionInput,
  LlegadaRegistrada,
  ListaDeClase,
  Materia,
  MateriaGrupoInput,
  MateriaInput,
  MetodoPagoPlanilla,
  MisClases,
  OpcionesModulos,
  Supervision,
  MotivoNoPago,
  NotasDelGrupo,
  Paginado,
  PagoEnLinea,
  PanelControl,
  PedidoPagina,
  PlanillaDocente,
  PlanillaMes,
  PlanInput,
  PlanPago,
  Preinscripcion,
  Recordatorio,
  ReportesAcademia,
  RespuestaChoques,
  RespuestaCobranza,
  TipoFoto,
  Tutor,
  TutorInput,
  ResultadoTipicas,
  Sede,
  SedeInput,
} from "./tipos";

/**
 * Cliente de la vertical Educación (rondas 1 y 2). Pasa por el mismo
 * `request` que el resto de la app (401, licencia, reporte de 5xx); acá sólo
 * se arman las rutas y los cuerpos. Toda la regla —cupos, calendario de
 * cuotas, cercos de sede, topes de beca, lo que cobra el docente— vive en el
 * backend: estas funciones piden, no calculan.
 */

const json = (cuerpo: unknown) => JSON.stringify(cuerpo);

const BASE_API = import.meta.env.VITE_API_URL || "/api";

export const apiAcademia = {
  // ── Ajustes ────────────────────────────────────────────────────────────────
  ajustes: () => request<AjustesAcademia>("/academia/ajustes"),
  guardarAjustes: (cambios: Partial<AjustesAcademia>) =>
    request<AjustesAcademia>("/academia/ajustes", { method: "PATCH", body: json(cambios) }),

  // ── Sedes del instituto (C4) y sus franjas (C5) ────────────────────────────
  sedes: () => request<Sede[]>("/academia/sedes"),
  crearSede: (input: SedeInput) => request<Sede>("/academia/sedes", { method: "POST", body: json(input) }),
  editarSede: (id: number, cambios: SedeInput) =>
    request<Sede>(`/academia/sedes/${id}`, { method: "PATCH", body: json(cambios) }),
  franjasSede: (id: number) => request<FranjasDeSede>(`/academia/sedes/${id}/franjas`),
  /** Reemplaza la lista completa de la sede (`[]` la deja sin franjas). */
  guardarFranjasSede: (id: number, franjas: { inicio: string; fin: string; finDeSemana?: boolean }[]) =>
    request<FranjasDeSede>(`/academia/sedes/${id}/franjas`, { method: "PUT", body: json({ franjas }) }),
  /** 08–10, 10–12, 14–16, 16–18 y 19–21, sin duplicar ni pisar lo que la sede ya tiene. */
  franjasTipicas: (id: number) => request<ResultadoTipicas>(`/academia/sedes/${id}/franjas/tipicas`, { method: "POST" }),

  // ── Aulas por sede ─────────────────────────────────────────────────────────
  aulas: (f: { sede?: number | null; soloActivas?: boolean } = {}) =>
    request<Aula[]>(`/academia/aulas${qs({ sede: f.sede, soloActivas: f.soloActivas || undefined })}`),
  crearAula: (input: AulaInput) => request<Aula>("/academia/aulas", { method: "POST", body: json(input) }),
  editarAula: (id: number, cambios: { nombre?: string; capacidad?: number | null; activa?: boolean }) =>
    request<Aula>(`/academia/aulas/${id}`, { method: "PATCH", body: json(cambios) }),
  /** 409 AULA_EN_USO si la usan grupos vigentes: la pantalla ofrece darla de baja. */
  borrarAula: (id: number) =>
    request<{ id: number; borrada: true; gruposDesvinculados: number }>(`/academia/aulas/${id}`, { method: "DELETE" }),

  // ── Carreras, materias y planes ────────────────────────────────────────────
  carreras: (incluirInactivas = false) =>
    request<Carrera[]>(`/academia/carreras${qs({ incluirInactivas: incluirInactivas || undefined })}`),
  carrera: (id: number) => request<Carrera>(`/academia/carreras/${id}`),
  crearCarrera: (input: CarreraInput) =>
    request<Carrera>("/academia/carreras", { method: "POST", body: json(input) }),
  editarCarrera: (id: number, cambios: Partial<CarreraInput> & { activa?: boolean }) =>
    request<Carrera>(`/academia/carreras/${id}`, { method: "PATCH", body: json(cambios) }),
  crearMateria: (carreraId: number, input: MateriaInput) =>
    request<Materia>(`/academia/carreras/${carreraId}/materias`, { method: "POST", body: json(input) }),
  editarMateria: (id: number, cambios: Partial<MateriaInput> & { activa?: boolean }) =>
    request<Materia>(`/academia/materias/${id}`, { method: "PATCH", body: json(cambios) }),
  /** Todos los ids de materia de la carrera, en el orden nuevo. */
  ordenarMaterias: (carreraId: number, ids: number[]) =>
    request<Materia[] | void>(`/academia/carreras/${carreraId}/materias/orden`, {
      method: "PUT",
      body: json({ ids }),
    }),
  crearPlan: (carreraId: number, input: PlanInput) =>
    request<PlanPago>(`/academia/carreras/${carreraId}/planes`, { method: "POST", body: json(input) }),
  editarPlan: (id: number, cambios: Partial<PlanInput> & { activo?: boolean; orden?: number }) =>
    request<PlanPago>(`/academia/planes/${id}`, { method: "PATCH", body: json(cambios) }),
  /** Modo simple (D4): el servidor arma los planes "Mes a mes" y "Pago completo". */
  crearCarreraSimple: (input: CarreraSimpleInput) =>
    request<Carrera>("/academia/carreras/simple", { method: "POST", body: json(input) }),
  editarCarreraSimple: (id: number, input: CarreraSimpleInput) =>
    request<Carrera>(`/academia/carreras/${id}/simple`, { method: "PUT", body: json(input) }),

  // ── Calendario (N1) ────────────────────────────────────────────────────────
  calendario: (f: { sede?: number | null; desde?: string; meses?: number } = {}) =>
    request<Calendario>(`/academia/calendario${qs(f)}`),

  // ── Grupos ─────────────────────────────────────────────────────────────────
  grupos: (f: FiltroGrupos = {}) => request<Paginado<GrupoResumen>>(`/academia/grupos${qs(f)}`),
  grupo: (id: number) => request<GrupoDetalle>(`/academia/grupos/${id}`),
  alumnosDelGrupo: (id: number, filtro: FiltroAlumnosGrupo = "todos", p: PedidoPagina = {}) =>
    request<Paginado<AlumnoDelGrupo>>(`/academia/grupos/${id}/alumnos${qs({ filtro, ...p })}`),
  crearGrupo: (input: GrupoInput) =>
    request<GrupoDetalle>("/academia/grupos", { method: "POST", body: json(input) }),
  editarGrupo: (id: number, cambios: Partial<GrupoInput>) =>
    request<GrupoDetalle>(`/academia/grupos/${id}`, { method: "PATCH", body: json(cambios) }),
  /** C10: un AVISO, no un bloqueo. Crear y editar no lo verifican: la pantalla lo pide antes de guardar. */
  choques: (consulta: ConsultaChoques) =>
    request<RespuestaChoques>("/academia/grupos/choques", { method: "POST", body: json(consulta) }),
  editarMateriaDelGrupo: (grupoId: number, materiaId: number, cambios: Omit<MateriaGrupoInput, "materiaId">) =>
    request<GrupoDetalle>(`/academia/grupos/${grupoId}/materias/${materiaId}`, {
      method: "PATCH",
      body: json(cambios),
    }),
  /** Otro horario para un módulo: primero se mira, con `confirmar` se hace. */
  horarioDelModulo: (grupoId: number, materiaId: number, cambio: HorarioModuloInput) =>
    request<CambioDeHorario>(`/academia/grupos/${grupoId}/materias/${materiaId}/horario`, {
      method: "POST",
      body: json(cambio),
    }),
  docentes: () => request<Docente[]>("/academia/docentes"),

  // ── Alumnos ────────────────────────────────────────────────────────────────
  alumnos: (f: FiltroAlumnos = {}) => request<Paginado<AlumnoFila>>(`/academia/alumnos${qs(f)}`),
  alumno: (id: number) => request<AlumnoDetalle>(`/academia/alumnos/${id}`),
  editarAlumno: (id: number, cambios: EditarAlumnoInput) =>
    request<AlumnoDetalle>(`/academia/alumnos/${id}`, { method: "PATCH", body: json(cambios) }),
  agregarTutor: (id: number, input: TutorInput) =>
    request<Tutor>(`/academia/alumnos/${id}/tutores`, { method: "POST", body: json(input) }),
  quitarTutor: (id: number, tutorId: number) =>
    request<void>(`/academia/alumnos/${id}/tutores/${tutorId}`, { method: "DELETE" }),

  // ── Fotos (D7) ─────────────────────────────────────────────────────────────
  /** Reemplaza una foto y le quita la marca de revisada. */
  subirFoto: (alumnoId: number, tipo: TipoFoto, archivo: Blob) => {
    const f = new FormData();
    f.append("archivo", archivo, nombreArchivo(CAMPO_FOTO[tipo], archivo));
    return request<unknown>(`/academia/alumnos/${alumnoId}/fotos/${tipo}`, { method: "PUT", body: f });
  },
  /**
   * La foto como URL de objeto para un `<img>`: es dato sensible, sin ruta
   * pública, y se baja con la sesión. Quien la pide la libera al desmontar.
   */
  async fotoComoUrl(alumnoId: number, tipo: TipoFoto): Promise<string> {
    const token = tokenStore.get();
    const res = await fetch(`${BASE_API}/academia/alumnos/${alumnoId}/fotos/${tipo}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new ApiError("No se pudo cargar la foto", res.status);
    return URL.createObjectURL(await res.blob());
  },
  /** Con `ok: false` y `tipos`, la observación va sólo a esas fotos (contrato #33); sin `tipos`, a todas. */
  revisarFotos: (alumnoId: number, input: { ok: boolean; observacion?: string; tipos?: TipoFoto[] }) =>
    request<unknown>(`/academia/alumnos/${alumnoId}/fotos/revisar`, { method: "POST", body: json(input) }),

  // ── Pagos en línea (M5) ─────────────────────────────────────────────────────
  /** La bandeja de comprobantes (`academia.pagos_en_linea`): por defecto los que esperan revisión. */
  pagosEnLinea: (f: { estado?: "POR_REVISAR" | "APROBADO" | "RECHAZADO"; sede?: number | null } & PedidoPagina = {}) =>
    request<Paginado<PagoEnLinea>>(`/academia/pagos-en-linea${qs(f)}`),
  /** Cuántos comprobantes esperan revisión (el número del menú), de las sedes que ve. */
  pagosPorRevisar: () => request<{ total: number }>("/academia/pagos-en-linea/por-revisar"),
  /** El comprobante como URL de objeto (dato del estudiante: con la sesión). El que la pide la libera. */
  async comprobanteComoUrl(pagoId: number): Promise<string> {
    const token = tokenStore.get();
    const res = await fetch(`${BASE_API}/academia/pagos-en-linea/${pagoId}/comprobante`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new ApiError("No se pudo cargar el comprobante", res.status);
    return URL.createObjectURL(await res.blob());
  },
  /** Aprueba y registra el cobro. El cupo es un aviso que se confirma: 409 `GRUPO_LLENO` y se repite con `confirmarSobreCupo`. */
  aprobarPagoEnLinea: (id: number, input: { confirmarSobreCupo?: boolean } = {}) =>
    request<PagoEnLinea>(`/academia/pagos-en-linea/${id}/aprobar`, { method: "POST", body: json(input) }),
  rechazarPagoEnLinea: (id: number, motivo: string) =>
    request<PagoEnLinea>(`/academia/pagos-en-linea/${id}/rechazar`, { method: "POST", body: json({ motivo }) }),

  // ── Inscripciones ──────────────────────────────────────────────────────────
  /** Con fotos va en multipart (`datos` + `foto`, `ciAnverso`, `ciReverso`). */
  inscribir: (input: InscripcionInput, fotos?: FotosInscripcion) =>
    request<InscripcionDetalle>("/academia/inscripciones", {
      method: "POST",
      body: hayFotos(fotos) ? formularioConFotos(input, fotos) : json(input),
    }),
  enlacePago: (inscripcionId: number) =>
    request<{ enlacePago: string }>(`/academia/inscripciones/${inscripcionId}/enlace-pago`),
  /** La bandeja: por defecto lo que espera respuesta; también las descartadas. */
  preinscripciones: (f: { sede?: number | null; estado?: "PREINSCRITA" | "DESCARTADA" } & PedidoPagina = {}) =>
    request<Paginado<Preinscripcion>>(`/academia/inscripciones${qs({ estado: "PREINSCRITA", ...f })}`),
  convertir: (
    id: number,
    input: {
      planPagoId: number;
      descuento?: DescuentoInput;
      tutor?: { nombre: string; telefono: string; parentesco: string; ci?: string };
      confirmarSobreCupo?: boolean;
      /** D3: convertir aunque falten las fotos obligatorias. */
      fotosPendientes?: boolean;
    },
    fotos?: FotosInscripcion,
  ) =>
    request<InscripcionDetalle>(`/academia/inscripciones/${id}/convertir`, {
      method: "POST",
      body: hayFotos(fotos) ? formularioConFotos(input, fotos) : json(input),
    }),
  descartar: (id: number, motivo: string) =>
    request<void>(`/academia/inscripciones/${id}/descartar`, { method: "POST", body: json({ motivo }) }),
  retirar: (id: number, motivo: string, cerrarVencidas = false) =>
    request<InscripcionDetalle | void>(`/academia/inscripciones/${id}/retirar`, {
      method: "POST",
      body: json({ motivo, ...(cerrarVencidas ? { cerrarVencidas: true } : {}) }),
    }),
  /** Congelar: la deuda se detiene hasta que vuelve. */
  congelar: (id: number, motivo: string) =>
    request<InscripcionDetalle>(`/academia/inscripciones/${id}/congelar`, { method: "POST", body: json({ motivo }) }),
  descongelar: (id: number, input: { grupoId: number; confirmarSobreCupo?: boolean }) =>
    request<InscripcionDetalle>(`/academia/inscripciones/${id}/descongelar`, { method: "POST", body: json(input) }),
  cambiarGrupo: (id: number, grupoId: number, confirmarSobreCupo = false) =>
    request<InscripcionDetalle | void>(`/academia/inscripciones/${id}/cambiar-grupo`, {
      method: "POST",
      body: json(confirmarSobreCupo ? { grupoId, confirmarSobreCupo } : { grupoId }),
    }),
  cambiarPlan: (id: number, planPagoId: number) =>
    request<InscripcionDetalle | void>(`/academia/inscripciones/${id}/cambiar-plan`, {
      method: "POST",
      body: json({ planPagoId }),
    }),
  carrito: (inscripcionId: number) =>
    request<CarritoInscripcion>(`/academia/inscripciones/${inscripcionId}/carrito`),
  /**
   * ¿Le corresponde pasar al pago completo con descuento? (Derick, 04-nov) La
   * misma regla que la página: sólo pagó un adelanto y el grupo no empezó.
   */
  completoMostrador: (inscripcionId: number) =>
    request<{ completo: CompletoMostrador | null }>(`/academia/pagos-en-linea/completo/${inscripcionId}`),
  cuotasPorCobrar: (q: string, sede?: number | null) =>
    request<{ alumnos: AlumnoPorCobrar[] }>(`/academia/cuotas-por-cobrar${qs({ q: q.trim(), sede })}`),

  // ── Cobranza ───────────────────────────────────────────────────────────────
  cobranza: (f: FiltroCobranza) => request<RespuestaCobranza>(`/academia/cobranza${qs(f)}`),
  /** Registra el recordatorio y devuelve el `wa.me` armado. */
  recordatorio: (cuotaId: number) =>
    request<Recordatorio>(`/academia/cuotas/${cuotaId}/recordatorio`, { method: "POST" }),

  // ── Hoy ────────────────────────────────────────────────────────────────────
  hoy: (sede?: number | null) => request<HoyAcademia>(`/academia/hoy${qs({ sede })}`),

  // ── Asistencia (F1b) ───────────────────────────────────────────────────────
  misClases: (fecha?: string) => request<MisClases>(`/academia/mis-clases${qs({ fecha })}`),
  lista: (grupoId: number, fecha?: string) => request<ListaDeClase>(`/academia/grupos/${grupoId}/lista${qs({ fecha })}`),
  guardarLista: (grupoId: number, fecha: string, items: { inscripcionId: number; estado: EstadoAsistencia }[]) =>
    request<ListaDeClase | void>(`/academia/grupos/${grupoId}/lista`, { method: "PUT", body: json({ fecha, items }) }),
  /**
   * La hora la pone el servidor: el atraso no se puede dibujar desde el celular.
   * Al docente, si falta mucho para la clase, el backend responde 409
   * LLEGADA_MUY_TEMPRANO sin registrar nada: se pregunta y se reenvía con
   * `confirmarTemprano` (D7).
   */
  llegada: (sesionId: number, confirmarTemprano = false) =>
    request<LlegadaRegistrada>(`/academia/sesiones/${sesionId}/llegada`, {
      method: "POST",
      ...(confirmarTemprano ? { body: json({ confirmarTemprano: true }) } : {}),
    }),
  /**
   * Borra una llegada mal marcada para volver a marcarla (ronda 1, P4). Pide
   * `asistencia.llegadas` general: al docente (PROPIO) el backend le responde
   * 403 LLEGADA_LA_CORRIGE_RECEPCION.
   */
  borrarLlegada: (sesionId: number) =>
    request<LlegadaRegistrada>(`/academia/sesiones/${sesionId}/llegada`, { method: "DELETE" }),

  // ── Una clase puntual (tanda 2 de la revisión del 08-nov) ─────────────────
  /** Ítem 14: todas las clases del grupo, con quién la da, la llegada y la lista. */
  clasesDelGrupo: (grupoId: number) => request<ClasesDelGrupo>(`/academia/grupos/${grupoId}/clases`),
  /** «No vino → Suspender» (academia.grupos). 409 CLASE_CON_LISTA / CLASE_CON_LLEGADA si ya se dio. */
  suspenderClase: (sesionId: number, motivo: string) =>
    request<ClaseDelGrupo>(`/academia/sesiones/${sesionId}/suspender`, { method: "POST", body: json({ motivo }) }),
  quitarSuspension: (sesionId: number) =>
    request<ClaseDelGrupo>(`/academia/sesiones/${sesionId}/suspension`, { method: "DELETE" }),
  /** «No vino → Poner reemplazo» por ese día (D7: no cambia el pago). Elegir al titular lo quita. */
  ponerReemplazo: (sesionId: number, personalId: number) =>
    request<ClaseDelGrupo>(`/academia/sesiones/${sesionId}/reemplazo`, { method: "PUT", body: json({ personalId }) }),
  quitarReemplazo: (sesionId: number) =>
    request<ClaseDelGrupo>(`/academia/sesiones/${sesionId}/reemplazo`, { method: "DELETE" }),
  /** Justificar el atraso del docente (asistencia.justificar). 400 SIN_ATRASO si llegó a horario. */
  justificarAtraso: (sesionId: number, justificacion: string) =>
    request<ClaseDelGrupo>(`/academia/sesiones/${sesionId}/justificar`, { method: "POST", body: json({ justificacion }) }),
  quitarJustificacion: (sesionId: number) =>
    request<ClaseDelGrupo>(`/academia/sesiones/${sesionId}/justificacion`, { method: "DELETE" }),
  /** «Ver su horario»: sus clases de hoy y de las dos semanas que vienen. */
  horarioDocente: (personalId: number) => request<HorarioDocente>(`/academia/docentes/${personalId}/horario`),
  /** El QR de la cuenta del docente, para pagarle (3-dic). */
  qrDocente: (personalId: number) => request<QrDeDocente>(`/academia/docentes/${personalId}/qr`),
  guardarQrDocente: (personalId: number, imagen: string) =>
    request<QrDeDocente>(`/academia/docentes/${personalId}/qr`, { method: "PUT", body: json({ imagen }) }),
  borrarQrDocente: (personalId: number) => request<QrDeDocente>(`/academia/docentes/${personalId}/qr`, { method: "DELETE" }),
  /** El docente con el suyo («Mi QR»). */
  miQr: () => request<QrDeDocente>("/academia/mi-qr"),
  guardarMiQr: (imagen: string) => request<QrDeDocente>("/academia/mi-qr", { method: "PUT", body: json({ imagen }) }),
  borrarMiQr: () => request<QrDeDocente>("/academia/mi-qr", { method: "DELETE" }),
  /** El estado de hoy de cada grupo, para la administración. */
  supervision: (sede?: number | null) => request<Supervision>(`/academia/supervision${qs({ sede })}`),
  /** Mover de grupo por módulo: lo que se puede elegir y el movimiento. */
  opcionesModulos: (inscripcionIds: number[]) =>
    request<OpcionesModulos>("/academia/modulos/opciones", { method: "POST", body: json({ inscripcionIds }) }),
  moverModulos: (input: { inscripcionIds: number[]; materiaIds: number[]; grupoId: number; confirmarSobreCupo?: boolean }) =>
    request<{ movidos: number }>("/academia/modulos/mover", { method: "POST", body: json(input) }),
  /** El uniforme es de la persona: lo marca quien pasa lista o quien inscribe. */
  marcarUniforme: (alumnoId: number, tiene: boolean) =>
    request<{ tiene: boolean; desde: string | null }>(`/academia/alumnos/${alumnoId}/uniforme`, { method: "PUT", body: json({ tiene }) }),
  /** D9: ¿quien entra dicta clases? (el dueño que también enseña tiene «Mis clases»). */
  soyDocente: () => request<{ dicta: boolean; personalId: number | null }>("/academia/soy-docente"),

  // ── Notas (F1b) ────────────────────────────────────────────────────────────
  notas: (grupoId: number, materiaId?: number) =>
    request<NotasDelGrupo>(`/academia/grupos/${grupoId}/notas${qs({ materiaId })}`),
  guardarNotas: (grupoId: number, materiaId: number, items: { inscripcionId: number; nota: number | null }[]) =>
    request<NotasDelGrupo | void>(`/academia/grupos/${grupoId}/notas`, { method: "PUT", body: json({ materiaId, items }) }),
  cerrarNotas: (grupoId: number, materiaId: number) =>
    request<unknown>(`/academia/grupos/${grupoId}/notas/cerrar`, { method: "POST", body: json({ materiaId }) }),
  reabrirNotas: (grupoId: number, materiaId: number, motivo: string) =>
    request<unknown>(`/academia/grupos/${grupoId}/notas/reabrir`, { method: "POST", body: json({ materiaId, motivo }) }),

  // ── Planilla del docente (F1b) ─────────────────────────────────────────────
  planilla: (mes: string, sede?: number | null) => request<PlanillaMes>(`/academia/planilla${qs({ mes, sede })}`),
  planillaDocente: (personalId: number, mes: string) =>
    request<PlanillaDocente>(`/academia/planilla/${personalId}${qs({ mes })}`),
  /** Ítem 17: el historial de pagos de un docente, para mandarle el comprobante. */
  pagosDocente: (personalId: number) => request<HistorialPagosDocente>(`/academia/planilla/${personalId}/pagos`),
  cerrarPlanilla: (personalId: number, mes: string, forzar = false) =>
    request<unknown>(`/academia/planilla/${personalId}/cerrar`, {
      method: "POST",
      body: json(forzar ? { mes, forzar } : { mes }),
    }),
  /** A6: el motivo por el que una línea no le suma al docente (pide `planilla.liquidar`). */
  guardarMotivoNoPago: (input: { inscripcionId: number; materiaId: number; motivo: MotivoNoPago; detalle?: string }) =>
    request<unknown>("/academia/planilla/motivos", { method: "PUT", body: json(input) }),
  quitarMotivoNoPago: (inscripcionId: number, materiaId: number) =>
    request<unknown>(`/academia/planilla/motivos/${inscripcionId}/${materiaId}`, { method: "DELETE" }),
  /** `metodoPago`: EFECTIVO (por defecto en el backend), TRANSFERENCIA, QR o TARJETA. */
  pagarPlanilla: (personalId: number, mes: string, metodoPago?: MetodoPagoPlanilla) =>
    request<unknown>(`/academia/planilla/${personalId}/pagar`, {
      method: "POST",
      body: json(metodoPago ? { mes, metodoPago } : { mes }),
    }),

  // ── Control y reportes ─────────────────────────────────────────────────────
  control: (mes: string, sede?: number | null) => request<PanelControl>(`/academia/control${qs({ mes, sede })}`),
  /** Por mes (`mes`) o por días (`desde`/`hasta`, `AAAA-MM-DD`, los dos incluidos). */
  reportes: (p: { mes?: string; desde?: string; hasta?: string; sede?: number | null }) =>
    request<ReportesAcademia>(`/academia/reportes${qs(p)}`),
  /** L5: ingresaron, cobrado en clases, al día y en mora, por día, semana o mes. */
  reportesEstudiantes: (p: { desde: string; hasta: string; agrupar: AgruparReporte; sede?: number | null }) =>
    request<EstudiantesAcademia>(`/academia/reportes/estudiantes${qs(p)}`),
};

/**
 * Los códigos con que el backend explica un rechazo de la ronda 1, para
 * reaccionar a cada uno (pedir el PIN, confirmar el sobrecupo…).
 */
export const CODIGOS_ACADEMIA = {
  TUTOR_REQUERIDO: "TUTOR_REQUERIDO",
  GRUPO_LLENO: "GRUPO_LLENO",
  DESCUENTO_REQUIERE_AUTORIZACION: "DESCUENTO_REQUIERE_AUTORIZACION",
  YA_INSCRIPTO: "YA_INSCRIPTO",
  PLAN_INVALIDO: "PLAN_INVALIDO",
  CI_DUPLICADO: "CI_DUPLICADO",
  TELEFONO_DUPLICADO: "TELEFONO_DUPLICADO",
  GRUPO_CANCELADO: "GRUPO_CANCELADO",
  CAMBIO_DE_SEDE: "CAMBIO_DE_SEDE",
  SIN_TELEFONO: "SIN_TELEFONO",
  CUOTA_SALDO: "CUOTA_SALDO",
  CUOTA_NO_EXISTE: "CUOTA_NO_EXISTE",
  CUOTA_CON_FIADO: "CUOTA_CON_FIADO",
  CUOTA_CON_DESCUENTO: "CUOTA_CON_DESCUENTO",
  // ── Ronda 2 ──
  FOTOS_REQUERIDAS: "FOTOS_REQUERIDAS",
  SIN_CLASE: "SIN_CLASE",
  LISTA_CERRADA: "LISTA_CERRADA",
  NOTA_INVALIDA: "NOTA_INVALIDA",
  NOTAS_CERRADAS: "NOTAS_CERRADAS",
  NOTAS_INCOMPLETAS: "NOTAS_INCOMPLETAS",
  /** 409 (L7): fuera del plazo del módulo (del inicio a 5 días después del fin). Trae `plazo`. */
  NOTAS_FUERA_DE_PLAZO: "NOTAS_FUERA_DE_PLAZO",
  PLANILLA_CERRADA: "PLANILLA_CERRADA",
  MES_EN_CURSO: "MES_EN_CURSO",
  // ── QA de la ronda 2 ──
  FECHA_PASADA: "FECHA_PASADA",
  OTRA_SEDE: "OTRA_SEDE",
  // ── Auditoría de octubre ──
  /** 409: entró o se anuló un pago mientras se cambiaba el plan o se retiraba (reintentable). */
  CUOTAS_CAMBIARON: "CUOTAS_CAMBIARON",
  /** 403: la lista de esa clase la pasa quien la dicta. */
  CLASE_DE_OTRO_DOCENTE: "CLASE_DE_OTRO_DOCENTE",
  /** 409: un grupo con estudiantes inscritos no se cancela. */
  GRUPO_CON_INSCRITOS: "GRUPO_CON_INSCRITOS",
  /** 409: el inicio del grupo ya no se mueve (hay clases dictadas o módulos liquidados). */
  INICIO_NO_MOVIBLE: "INICIO_NO_MOVIBLE",
  /** 400: la cuota ya no tiene saldo, no se manda recordatorio. */
  CUOTA_SIN_SALDO: "CUOTA_SIN_SALDO",
  /** 409: el aula la usan grupos vigentes; se ofrece darla de baja en vez de borrarla. */
  AULA_EN_USO: "AULA_EN_USO",
  /** 409 (D7): el docente marca su llegada mucho antes de la clase; se confirma y se reenvía. */
  LLEGADA_MUY_TEMPRANO: "LLEGADA_MUY_TEMPRANO",
  /** 400 (ronda 1, P4): la llegada propia sólo se marca desde 3 horas antes y hasta que termina la clase. */
  LLEGADA_FUERA_DE_HORARIO: "LLEGADA_FUERA_DE_HORARIO",
  // ── Tanda 2 del 08-nov ──
  /** 409: la clase está suspendida (no se pasa lista ni lleva reemplazo). */
  CLASE_SUSPENDIDA: "CLASE_SUSPENDIDA",
  /** 409: la clase ya tiene lista o llegada: se dio, no se suspende. */
  CLASE_CON_LISTA: "CLASE_CON_LISTA",
  CLASE_CON_LLEGADA: "CLASE_CON_LLEGADA",
  /** 400: la llegada fue a horario (o no está): no hay atraso que justificar. */
  SIN_ATRASO: "SIN_ATRASO",
  // ── Sedes y franjas (BACK-6) ──
  /** 409: el plan no incluye más sedes; el mensaje ya dice cómo ampliarlo. */
  CUPO_SEDES: "CUPO_SEDES",
  /** 409: ya hay una sede con ese nombre. */
  SEDE_REPETIDA: "SEDE_REPETIDA",
  /** 403: abrir una sede nueva es de quien administra todas, no de quien está atado a una. */
  SEDE_SOLO_ORGANIZACION: "SEDE_SOLO_ORGANIZACION",
  SEDE_NO_EXISTE: "SEDE_NO_EXISTE",
  /** 400: una franja al revés o que se pisa; trae `detalles`. */
  FRANJAS_INVALIDAS: "FRANJAS_INVALIDAS",
  /** 409: otro guardó las franjas a la vez; se reintenta. */
  FRANJAS_CAMBIARON: "FRANJAS_CAMBIARON",
} as const;
