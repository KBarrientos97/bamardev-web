import { Link } from "react-router-dom";
import { AvisoVendeSinStock } from "../../components/AvisoVendeSinStock";
import { Icon } from "../../components/Icon";
import { Badge, Cargando, ErrorMsg, Kpi, Vacio } from "../../components/ui";
import { Chips } from "../../components/filtros";
import { api } from "../../lib/api";
import { fmtCantidad, fmtFecha, fmtMoney, fmtNum } from "../../lib/format";
import { recetasActivas } from "../../lib/recetas/donde";
import { useApi } from "../../lib/useApi";
import { useSucursales } from "../../lib/useSucursales";
import { useAuth } from "../../store/AuthContext";
import type { EstadoDocumento } from "../../types";
import { TableroRestaurante } from "./tablero/TableroRestaurante";

const TONO_ESTADO: Record<EstadoDocumento, "verde" | "amarillo" | "rojo"> = {
  APROBADO: "verde",
  PENDIENTE: "amarillo",
  ANULADO: "rojo",
};

export default function Dashboard() {
  const { rubro, puede, negocio } = useAuth();
  // El tablero del restaurante (2-dic): con «Día a día» o con las recetas,
  // arriba va cómo va el día y qué hay que reponer, y se llama «Tablero». Sin
  // ninguna de las dos (o en otro rubro) es el de siempre, letra por letra.
  const veHoy = rubro === "RESTAURANTE" && puede("dia_a_dia");
  const veReponer = rubro === "RESTAURANTE" && recetasActivas(negocio);
  const delRestaurante = veHoy || veReponer;
  // El subtítulo dice sólo lo que hay arriba: sin costos no se ve «Hoy»; sin recetas, «Para reponer».
  const queHayArriba =
    veHoy && veReponer ? "Cómo va el día y qué hay que reponer" : veHoy ? "Cómo va el día" : "Qué hay que reponer";
  // Con depósitos: la mercadería entra ahí antes de repartirse, así que su
  // stock es parte del inventario que este resumen valoriza.
  const suc = useSucursales({ incluirDepositos: true });
  const { datos, cargando, error } = useApi(
    () => api.getDashboard(suc.sucursalId),
    [suc.sucursalId],
  );

  if (cargando) return <Cargando />;
  if (error)
    return (
      <div className="p-5">
        <ErrorMsg>{error}</ErrorMsg>
      </div>
    );
  if (!datos) return null;
  // Vendiendo sin stock (Configuración › Inventario y stock, 09-nov) el valor
  // del inventario, el "bajo stock" y el stock crítico miden un número que el
  // local no está cargando: se cambian por el aviso. Sin el dato, como siempre.
  const sinControl = datos.controlaStock === false;

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-5">
      <header>
        <h1 className="text-xl font-bold text-texto">{delRestaurante ? "Tablero" : "Dashboard"}</h1>
        <p className="mt-0.5 text-[13px] text-texto-3">
          {/* `sedeVista`: la elegida (organización) o la propia (asignado, 2+ sucursales). */}
          {delRestaurante
            ? suc.sedeVista
              ? `${queHayArriba} en ${suc.sedeVista}`
              : queHayArriba
            : suc.sedeVista
              ? `Inventario de ${suc.sedeVista}`
              : "Vista general del sistema de inventario"}
        </p>
      </header>

      {suc.elegir && (
        // En el tablero del restaurante, de 44 px (se mira en el teléfono); en los demás, los de siempre.
        <Chips valor={suc.valorChip} opciones={suc.opciones} onChange={suc.alElegir} grande={delRestaurante} />
      )}

      {/* El restaurante (2-dic): «Hoy», «Para reponer» y «Últimos 7 días»
          arriba de lo de siempre, cada uno con su permiso o su ajuste. En los
          demás rubros no se dibuja nada y el tablero queda como estaba. */}
      {delRestaurante && <TableroRestaurante sucursalId={suc.sucursalId} />}

      {sinControl && <AvisoVendeSinStock />}

      <div className={`grid grid-cols-2 gap-3 ${sinControl ? "" : "lg:grid-cols-4"}`}>
        <Kpi
          etiqueta="Artículos"
          valor={fmtNum(datos.articulos)}
          icono="archive"
          tono="marca"
          pie="En catálogo"
        />
        <Kpi
          etiqueta="Almacenes"
          valor={fmtNum(datos.almacenes)}
          icono="warehouse"
          pie="Ubicaciones"
        />
        {!sinControl && (
          <>
            <Kpi
              etiqueta="Valor inventario"
              valor={fmtMoney(datos.totalInventario)}
              icono="dollar"
              pie="Total en stock"
            />
            <Kpi
              etiqueta="Bajo stock"
              valor={fmtNum(datos.bajoStock)}
              icono="alert"
              tono={datos.bajoStock > 0 ? "amarillo" : "verde"}
              pie={datos.bajoStock > 0 ? "Requiere atención" : "Todo en orden"}
            />
          </>
        )}
      </div>

      {!sinControl && (
        <section className="card p-5">
          <div className="mb-3">
            <h2 className="text-[15px] font-bold text-texto">Stock crítico</h2>
            <p className="mt-0.5 text-xs font-medium text-primary">
              Artículos con bajo inventario
            </p>
          </div>
          {datos.stockCritico.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-texto-3">
              Sin artículos en estado crítico
            </p>
          ) : (
            <ul className="divide-y divide-borde-soft">
              {datos.stockCritico.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-texto">{a.nombre}</p>
                    <p className="mt-0.5 text-xs text-texto-3">
                      Mínimo: {fmtCantidad(a.stockMinimo)}
                    </p>
                  </div>
                  <Badge tono={a.stock <= 0 ? "rojo" : "amarillo"}>
                    {/* Con fmtNum, 0,4 kg de un insumo salía "0 restantes": parecía agotado y no lo estaba. */}
                    {a.stock <= 0 ? "Sin stock" : `${fmtCantidad(a.stock)} restantes`}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-texto">Movimientos recientes</h2>
          <Link
            to="/inventario/movimientos"
            className="flex items-center gap-1 text-[13px] font-semibold text-primary hover:text-primary-700"
          >
            Ver todos <Icon name="chevronRight" size={15} />
          </Link>
        </div>

        {datos.movimientos.length === 0 ? (
          <div className="card">
            <Vacio icono="swap" titulo="Sin movimientos" texto="Todavía no hay entradas ni salidas registradas." />
          </div>
        ) : (
          <ul className="space-y-2.5">
            {datos.movimientos.slice(0, 5).map((m) => {
              const esEntrada = m.tipo === "ENTRADA";
              return (
                <li key={m.id} className="card flex items-center gap-3 p-4">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      esEntrada
                        ? "bg-primary-50 text-primary-700"
                        : "bg-danger-bg text-danger-text"
                    }`}
                  >
                    <Icon name={esEntrada ? "trendingUp" : "trendingDown"} size={19} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-bold text-texto">
                        {/* Sin comprobante (también uno vacío) quedaba sin título y sólo se leía «APROBADO»: «#id», como en Movimientos. */}
                        {m.comprobante?.trim() || `#${m.id}`}
                      </span>
                      <Badge tono={TONO_ESTADO[m.estado]}>{m.estado}</Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-texto-3">
                      <span className="flex items-center gap-1">
                        <Icon name="calendar" size={12} /> {fmtFecha(m.fecha)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Icon name="warehouse" size={12} /> {m.almacen}
                      </span>
                      <span>
                        {m.items} {m.items === 1 ? "artículo" : "artículos"}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-texto">{fmtMoney(m.monto)}</p>
                    <p
                      className={`text-xs font-semibold ${
                        esEntrada ? "text-primary-700" : "text-danger-text"
                      }`}
                    >
                      {esEntrada ? "Entrada" : m.tipo === "SALIDA" ? "Salida" : "Ajuste"}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
