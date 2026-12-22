import { useEffect, useState } from "react";
import { configPosDe } from "../../lib/configPos";
import { conteoEnUso, normalizarConfigConteo } from "../../lib/conteo";
import ConteoDeApertura from "./ConteoDeApertura";
import InputMonto from "../../components/InputMonto";
import CorteDeCaja from "../../components/CorteDeCaja";
import { CargarQrCobro } from "../../components/QrCobro";
import { Icon } from "../../components/Icon";
import { Boton, Campo, ErrorMsg, Input, Select } from "../../components/ui";
import { api } from "../../lib/api";
import { fmtMoney } from "../../lib/format";
import { leerMonto, montoParaEditar } from "../../lib/montoTecleado";
import { useAuth } from "../../store/AuthContext";
import { useSucursales } from "../../lib/useSucursales";
import { conMayuscula, termino } from "../../lib/rubro";
import type { Caja } from "../../types";

/** Montos típicos de fondo de caja: ahorran teclear lo de siempre. Billetes que existen (no hay uno de 500). */
const SUGERENCIAS = [50, 100, 200];

export default function AperturaCaja({
  onAbierta,
  sucursalInicial = null,
  fondoFijo = null,
}: {
  /** Recibe la caja recién abierta (con su sucursal). */
  onAbierta: (caja: Caja) => void;
  /**
   * La sucursal que se propone, si la pantalla de atrás ya mira una: el
   * tablero del billar con el local que eligió el dueño (13-oct). Sin esto,
   * la principal, como siempre.
   */
  sucursalInicial?: number | null;
  /**
   * Billar (Mi plata, 20-dic): el fondo fijo del negocio. Se propone como monto
   * (sin pisar lo que ya se escribió) y va primero en los atajos. Sin él, la
   * apertura es la de siempre.
   */
  fondoFijo?: number | null;
}) {
  const { usuario, rubro, vocabulario, negocio } = useAuth();
  // Lo que se cuenta al abrir es un ajuste del dueño (Configuración › Caja y
  // › Inventario y stock): de fábrica los billetes sí y el conteo no.
  const contarBilletes = configPosDe(negocio).billetesAlAbrir;
  const conteo = normalizarConfigConteo(negocio?.conteo);
  const conContar = conteoEnUso(conteo);
  const [lineasConteo, setLineasConteo] = useState<{ categoriaId: number; cantidad: number }[]>([]);
  // "Sucursal" o como la llame el rubro (en un instituto, "Sede").
  const palabraSucursal = conMayuscula(termino(rubro, "sucursal", vocabulario));
  const [monto, setMonto] = useState("");
  // El fondo fijo llega después de pintar: se pone sólo si el campo sigue vacío.
  useEffect(() => {
    if (fondoFijo != null) setMonto((m) => (m.trim() === "" ? montoParaEditar(fondoFijo) : m));
  }, [fondoFijo]);
  const sugerencias = fondoFijo != null && !SUGERENCIAS.includes(fondoFijo) ? [fondoFijo, ...SUGERENCIAS] : SUGERENCIAS;
  const [descripcion, setDescripcion] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [almacenId, setAlmacenId] = useState<number | null>(sucursalInicial);

  /**
   * En qué sucursal se abre la caja.
   *
   * La caja fija el local de TODO el turno: de ahí sale el stock que se
   * descuenta y los precios que se cobran. Por eso se elige acá y no por venta
   * — una caja con ventas de dos locales no cierra contra ninguno.
   *
   * Sólo lo elige un usuario de organización (el dueño, que atiende en
   * cualquier local). El cajero trabaja donde le asignaron: el backend le
   * rechaza el campo, así que ni se le muestra.
   */
  // Las tres reglas (2+ sucursales, solo usuario de organización, sin
  // depósitos) viven en `useSucursales`; acá estaban copiadas a mano.
  //
  // El `almacenId` propio NO se reemplaza por el `sucursalId` del hook: son
  // cosas distintas. El del hook arranca en null = "todas" y sirve para
  // FILTRAR; acá hay que ELEGIR una sí o sí, porque la caja abre en un local
  // concreto. Por eso se usa `sugerida` como valor inicial.
  const suc = useSucursales();
  const { sucursales, elegir: elegirSucursal } = suc;
  // La propuesta de afuera vale si es una de la lista: una sucursal que se
  // desactivó después de elegirla no se ofrece (el desplegable no la tiene).
  const propia = almacenId != null && sucursales.some((a) => a.id === almacenId) ? almacenId : null;
  const elegida = propia ?? suc.sugerida?.id ?? null;

  // "1.500" son mil quinientos, como en el cierre (26-oct).
  const montoNum = leerMonto(monto) ?? NaN;
  const valido = Number.isFinite(montoNum) && montoNum >= 0;

  async function abrir() {
    if (!valido) return setError("Poné el monto con el que arranca la caja.");
    setError("");
    setEnviando(true);
    try {
      const caja = await api.abrirCaja({
        montoApertura: montoNum,
        ...(descripcion.trim() ? { descripcion: descripcion.trim() } : {}),
        ...(elegirSucursal && elegida != null ? { almacenId: elegida } : {}),
        // Sin cambios no va la clave: la apertura queda como siempre.
        ...(conContar && lineasConteo.length > 0 ? { conteoCategorias: lineasConteo } : {}),
      });
      onAbierta(caja);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo abrir la caja");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center p-5">
      <div className="w-full max-w-md">
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-marca text-white shadow-lg shadow-primary/25">
            <Icon name="lock" size={30} />
          </div>
          <h1 className="mt-4 text-xl font-bold text-texto">Abrir caja</h1>
          <p className="mt-1 text-[13px] text-texto-3">
            Contá el efectivo con el que arrancás el turno
          </p>
        </div>

        <div className="card space-y-4 p-5">
          {/* Primero la sucursal y después el monto: decide de qué stock se vende
              todo el turno, así que se elige antes de contar la plata. */}
          {elegirSucursal && (
            <Campo
              label={palabraSucursal}
              hint="Acá vendés este turno: se descuenta de su stock y se cobran sus precios"
            >
              <Select
                value={elegida ?? ""}
                onChange={(e) => setAlmacenId(Number(e.target.value))}
              >
                {sucursales.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                    {a.esPrincipal ? " (principal)" : ""}
                  </option>
                ))}
              </Select>
            </Campo>
          )}

          <Campo
            label="Monto de apertura"
            hint={
              fondoFijo != null
                ? `El fondo fijo es ${fmtMoney(fondoFijo)}: se descuenta del arqueo al cerrar`
                : "Es el fondo con el que empezás: se descuenta del arqueo al cerrar"
            }
          >
            <InputMonto
              value={monto}
              onChange={setMonto}
              placeholder="0,00"
              autoFocus
              className="text-lg font-bold"
            />
          </Campo>

          <div className="flex flex-wrap gap-2">
            {sugerencias.map((s) => (
              <button
                key={s}
                onClick={() => setMonto(montoParaEditar(s))}
                className="rounded-xl border border-borde bg-white px-3.5 py-2 text-[13px] font-semibold text-texto-2 transition-colors hover:border-primary hover:bg-primary-50 hover:text-primary-700"
              >
                {fmtMoney(s)}
              </button>
            ))}
          </div>

          <Campo label="Nota (opcional)">
            <Input
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Ej. turno mañana"
            />
          </Campo>

          {/* Contar por denominación y que el total se copie al monto: es lo
              que hace el cajero al abrir, y tecleando el total de cabeza es
              donde se cuelan los errores. Con lo que dice el campo: si se
              corrige a mano (o con un atajo), el conteo se descarta. */}
          {contarBilletes && (
            <CorteDeCaja
              monto={leerMonto(monto)}
              onTotal={(t) => setMonto(t > 0 ? montoParaEditar(t) : "")}
            />
          )}

          {/* Los vasos de cada tamaño: lo que quedó, y lo que se repuso. */}
          {conContar && (
            <ConteoDeApertura
              nombre={conteo.nombre}
              categorias={conteo.categorias}
              sucursalId={elegirSucursal ? elegida : null}
              onCambio={setLineasConteo}
            />
          )}

          <CargarQrCobro />

          <ErrorMsg>{error}</ErrorMsg>

          <Boton onClick={abrir} disabled={enviando || !valido} className="w-full">
            {enviando ? "Abriendo…" : "Abrir caja y empezar a vender"}
          </Boton>

          <p className="text-center text-xs text-texto-4">
            Abrís como {usuario?.nombre ?? usuario?.username}
            {/* Al cajero no se le pregunta, pero SÍ se le dice: es cómo nota que
                le asignaron el local equivocado. Si nunca lo ve, el error se
                descubre en el inventario físico, semanas después. */}
            {!elegirSucursal && usuario?.sucursal ? ` en ${usuario.sucursal}` : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
