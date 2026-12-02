import { ApiError, qs, request, tokenStore } from "../api";
import { rangoParaApi } from "../rangoApi";
import type { Producto, RangoReporte, Venta } from "../../types";
import type {
  AgendaPedidos,
  AjustesPedidos,
  AnticipoInput,
  CambioDeAjustes,
  CrearPedidoInput,
  EditarPedidoInput,
  PedidoEncargo,
  ReportePedidos,
  SugerenciaExtra,
  TablaTamanos,
  TablaTamanosInput,
  VistaAgenda,
} from "./tipos";

/**
 * El cliente de la pastelería (PASTELERIA-CONTRATO.md). Nada de acá pasa por
 * la cola sin conexión ni por las copias del equipo: la pastelería vende y
 * toma pedidos SÓLO con internet (una venta encolada perdería el tamaño y el
 * precio de la línea, que los pone el servidor).
 */

const BASE_API = import.meta.env.VITE_API_URL || "/api";

const json = (cuerpo: unknown) => JSON.stringify(cuerpo);

const base = "/pedidos-encargo";

export const apiPasteleria = {
  // ── Catálogo ───────────────────────────────────────────────────────────────
  sugerencias: () => request<SugerenciaExtra[]>("/precio-libre/sugerencias"),
  /** Crea (una sola vez) el «Extra personalizado» y lo devuelve. Idempotente. */
  crearExtra: () => request<Producto>("/precio-libre/extra", { method: "POST" }),

  // ── Tablas de tamaños ──────────────────────────────────────────────────────
  tablas: () => request<TablaTamanos[]>("/tablas-tamanos"),
  crearTabla: (t: TablaTamanosInput) => request<TablaTamanos>("/tablas-tamanos", { method: "POST", body: json(t) }),
  editarTabla: (id: number, t: TablaTamanosInput) =>
    request<TablaTamanos>(`/tablas-tamanos/${id}`, { method: "PATCH", body: json(t) }),
  eliminarTabla: (id: number) => request<{ id: number }>(`/tablas-tamanos/${id}`, { method: "DELETE" }),

  // ── Pedidos ────────────────────────────────────────────────────────────────
  ajustes: () => request<AjustesPedidos>(`${base}/ajustes`),
  guardarAjustes: (c: CambioDeAjustes) =>
    request<AjustesPedidos>(`${base}/ajustes`, { method: "PUT", body: json(c) }),
  agenda: (f: { vista?: VistaAgenda; sucursalId?: number | null; limite?: number } = {}) =>
    request<AgendaPedidos>(`${base}${qs(f)}`),
  pedido: (id: number) => request<PedidoEncargo>(`${base}/${id}`),
  crear: (p: CrearPedidoInput) => request<PedidoEncargo>(base, { method: "POST", body: json(p) }),
  editar: (id: number, cambios: EditarPedidoInput) =>
    request<PedidoEncargo>(`${base}/${id}`, { method: "PATCH", body: json(cambios) }),
  marcar: (id: number, destino: "listo" | "pendiente") =>
    request<PedidoEncargo>(`${base}/${id}/${destino}`, { method: "POST" }),
  /** Otro anticipo sobre un pedido tomado. Un solo medio por vez. */
  cobrar: (id: number, pago: AnticipoInput & { clienteRequestId: string }) =>
    request<PedidoEncargo>(`${base}/${id}/pagos`, { method: "POST", body: json(pago) }),
  /** Entrega cobrando el saldo: ahí nace la venta. */
  entregar: (
    id: number,
    cuerpo: { clienteRequestId: string; saldoEsperado: number; pagos: (AnticipoInput & { pagoQrId?: number })[] },
  ) =>
    request<{ pedido: PedidoEncargo; venta: Venta; yaExistia?: boolean }>(`${base}/${id}/entregar`, {
      method: "POST",
      body: json(cuerpo),
    }),
  cancelar: (id: number, cuerpo: { motivo: string; devolverAnticipo: boolean }) =>
    request<PedidoEncargo>(`${base}/${id}/cancelar`, { method: "POST", body: json(cuerpo) }),

  /** Anticipos recibidos, sin entregar, retenidos y devueltos (§13). */
  reporte: (p: RangoReporte) => request<ReportePedidos>(`${base}/reportes${qs(rangoParaApi(p))}`),

  // ── Fotos ──────────────────────────────────────────────────────────────────
  subirFoto: (id: number, foto: Blob, clienteRequestId: string) => {
    const f = new FormData();
    f.append("clienteRequestId", clienteRequestId);
    f.append("foto", foto, foto.type === "image/jpeg" ? "foto.jpg" : foto.type === "image/png" ? "foto.png" : "foto.webp");
    return request<PedidoEncargo>(`${base}/${id}/fotos`, { method: "POST", body: f });
  },
  quitarFoto: (id: number, fotoId: number) =>
    request<PedidoEncargo>(`${base}/${id}/fotos/${fotoId}`, { method: "DELETE" }),
  /** La foto como URL de objeto (se baja con la sesión). Quien la pide la libera. */
  async fotoComoUrl(ruta: string): Promise<string> {
    const token = tokenStore.get();
    const res = await fetch(`${BASE_API}${ruta}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new ApiError("No se pudo cargar la foto", res.status);
    return URL.createObjectURL(await res.blob());
  },
};
