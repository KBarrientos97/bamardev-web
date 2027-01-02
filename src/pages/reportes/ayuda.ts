import type { TextoAyuda } from "../../components/AyudaCalculo";
import { esBillar, esPasteleria } from "../../lib/rubro";
import { palabraProductos } from "./vistas/vocabularioProductos";

/**
 * "Cómo se calcula" de cada reporte de Reportes de ventas (L5, 28-oct): qué
 * muestra, de dónde salen los números y qué entra o no. Uno por ficha del
 * catálogo más el Resumen; un test controla que no falte ninguno, así un
 * reporte nuevo no nace sin su explicación.
 *
 * Las palabras cambian con el rubro donde hace falta: la academia cobra
 * cuotas de módulos, el billar tiempo de mesa, la farmacia vende
 * medicamentos. Lo que se dice tiene que ser lo que hace el backend
 * (`reportes.service.ts`): bruto en los rankings, neto (lo cobrado) en el
 * resto; lo anulado nunca suma.
 */

const ANULADAS = "Las ventas anuladas: no son plata que entró.";
const FECHA_COBRO = "Cada venta cuenta el día en que se hizo, en la hora del negocio.";

export function ayudaDeReporte(id: string, rubro: string | undefined): TextoAyuda | null {
  const academia = rubro === "ACADEMIA";
  const billar = esBillar(rubro);
  const p = palabraProductos(rubro);
  const ventaDe = academia ? "Las ventas: los productos y también las cuotas que se cobraron (cada cobro de cuotas es una venta)." : null;

  switch (id) {
    case "resumen":
      return {
        queMuestra: "Lo más importante del período: cuánto vendiste, cuánto te quedó después del costo, la tendencia día a día y avisos que salen de los números.",
        deDonde: `Suma las ventas aprobadas del período, ya descontadas las promociones. ${FECHA_COBRO} Las flechas comparan contra el período anterior que dice arriba.`,
        incluye: [academia ? "Las cuotas cobradas y lo vendido en productos." : "Lo vendido, aunque sea fiado: la venta ya se hizo."],
        noIncluye: [
          ANULADAS,
          "El envío y la propina: no son de la venta.",
          "Los pedidos que se cobran al entregar y todavía no se entregaron: van aparte, en Por cobrar.",
        ],
      };
    case "ventas":
      return {
        queMuestra: "El historial de lo vendido: una fila por venta (General), una por línea (Detallado) y los doce meses del año (Mensual).",
        deDonde: `General muestra todas las ventas, también las anuladas para que se vea qué pasó, pero los totales cuentan sólo las aprobadas. Detallado va en bruto, antes de las promociones. ${FECHA_COBRO}`,
        incluye: [ventaDe ?? "Todo lo vendido en el mostrador, las mesas y los pedidos."],
        noIncluye: ["Mensual no sigue el período de arriba: muestra el año que elijas."],
      };
    case "resultado":
      return academia
        ? {
            queMuestra: "Si el instituto gana o pierde: todo lo que entra (cuotas y productos) menos todo lo que sale (costo de lo vendido, gastos del local y sueldos docentes).",
            deDonde:
              "Cobrado por clases son las cuotas cobradas en el período, por curso y módulo. Ventas de productos es lo demás que se vendió. Los gastos del local salen de Gastos (cuentan aunque no estén pagados). Sueldos docentes es lo que se PAGÓ de la planilla en el período, por la fecha del pago.",
            incluye: [
              "Las cuotas de cualquier módulo, también los abonos y los pagos completos.",
              "Los gastos cargados en Gastos: alquiler, luz, la recepción, materiales.",
              "La planilla docente ya pagada.",
            ],
            noIncluye: [
              "La planilla cerrada o en curso que todavía no se pagó: se muestra aparte, como \"Planilla pendiente de pagar\", y no resta hasta que se paga.",
              "Las compras del período: el costo entra cuando se vende.",
              ANULADAS,
            ],
          }
        : {
            queMuestra: "Cuánto ganaste de verdad: lo vendido, menos lo que costó, menos los gastos del local, el banco y los impuestos.",
            deDonde: `Las ventas y su costo salen de lo vendido (el costo cargado en cada ${palabraProductos(rubro, false)} o, si salió de un lote, lo que costó ese lote). Los gastos salen de Gastos, del mismo período, y cuentan aunque todavía no estén pagados.${
              billar ? " En el billar, el tiempo de mesa va aparte de las bebidas, y las cenas, los sueldos y lo pagado de la caja restan cada uno en su propia línea." : ""
            }`,
            incluye: ["Lo fiado: ya es una venta, aunque la plata no haya entrado.", "Las mermas (lo vencido o dañado), al costo."],
            noIncluye: ["Las compras del período: comprar para tres meses no hunde este mes, el costo entra cuando se vende.", ANULADAS],
          };
    case "comparar-sucursales":
      return {
        queMuestra: "Cada local lado a lado: cuánto vendió, cuántas ventas fueron, lo que costó, lo que dejó y lo que quedó después de sus gastos. Abajo, el total del negocio.",
        deDonde:
          "Es la cuenta del Estado de resultado, partida por local: ventas y costo de lo vendido por el local donde se vendió; gastos y mermas por el local al que se cargaron. El total sale de las ventas de todo el negocio juntas, no de sumar las filas (puede apartarse unos centavos por redondeo).",
        incluye: [
          "General del negocio: los gastos que no se cargaron a ningún local (el alquiler de la oficina, el contador).",
          "Un local dado de baja que vendió en el período, para que el total cuadre.",
        ],
        noIncluye: [
          "Impuestos y gastos del banco: van aparte, debajo de la utilidad operativa.",
          "El filtro de sucursal de arriba: este reporte siempre compara todas.",
          ANULADAS,
        ],
      };
    case "resultado-academia":
      return {
        queMuestra: "Lo que dejó la academia sola en el período: lo cobrado por clases menos los gastos.",
        deDonde:
          "Suma las cuotas cobradas en el período y les resta los gastos cargados en Gastos con fecha del período, pagados o no, por categoría. Es el mismo cobrado por clases del Estado de resultado.",
        incluye: ["Los sueldos docentes pagados de la planilla: ya son un gasto de Sueldos."],
        noIncluye: [ANULADAS, "Lo que se vende en la tienda y su costo: eso está en el Estado de resultado."],
      };
    case "equilibrio":
      return {
        queMuestra: "Cuánto tenés que vender en el período para cubrir los gastos fijos y no perder.",
        deDonde:
          "Se toma lo que deja cada venta (lo vendido menos su costo y menos los gastos que suben con las ventas) y con eso se calcula cuánto hay que vender para pagar los gastos fijos, como el alquiler.",
        incluye: ["Los gastos cargados en Gastos del período, partidos en fijos y variables."],
        noIncluye: ["Los impuestos y el banco: el número responde cuánto vender para cubrir la operación."],
      };
    case "metodos-pago":
      return {
        queMuestra: "Cómo te pagaron: efectivo, QR, tarjeta y lo demás.",
        deDonde: `Suma lo cobrado con cada medio en las ventas del período. Una venta pagada con dos medios se parte entre los dos. ${FECHA_COBRO}`,
        incluye: ["Lo fiado del período, en su propia porción, si tenés fiado."],
        noIncluye: [ANULADAS],
      };
    case "creditos":
      return {
        queMuestra: "Quién te debe, cuánto y hace cuánto (el fiado).",
        deDonde: "Lo que se debe es de HOY, elijas el período que elijas. Lo fiado y lo cobrado sí son del período de arriba.",
        noIncluye: ["Los créditos ya cobrados por completo, en lo que se debe."],
      };
    case "descuentos":
      return {
        queMuestra: "La plata que se regaló con promociones y cupones, y las ventas que se anularon.",
        deDonde:
          "Las promociones y cupones son lo que bajaron las ventas del período (el precio de lista menos lo cobrado). Las anulaciones son las ventas del período que después se anularon: cuentan por el día de la venta, van a nombre de quien vendió y dicen quién autorizó la anulación.",
        noIncluye: academia ? ["Las becas y descuentos de la inscripción: bajan la cuota antes de cobrarla, no en la venta."] : ["Precios bajados a mano: el sistema no los permite."],
      };
    case "mesas":
      return {
        queMuestra: "Qué deja cada mesa y cada tipo de mesa, con las horas jugadas y los Bs por hora.",
        deDonde: "Suma lo cobrado al cerrar cada mesa en el período y las horas jugadas, sin las pausas. La jornada del billar termina a la hora del corte, no a la medianoche.",
        noIncluye: ["Las mesas anuladas.", "Las bebidas vendidas sin mesa (venta rápida)."],
      };
    case "ocupacion":
      return {
        queMuestra: "En qué días y horas se juega más: un mapa de calor de las mesas ocupadas.",
        deDonde:
          "Reparte el tiempo jugado de cada mesa cobrada en las horas del reloj y lo compara con todas las mesas que tenés, en todos los días del período (también los que no se jugó). Los días son jornadas del billar.",
      };
    case "tiempo-fijo":
      return {
        queMuestra: "Si los paquetes de tiempo fijo y las promociones están sirviendo.",
        deDonde:
          "Cuenta los paquetes de las mesas cobradas en el período, cuántas siguieron jugando después del tiempo contratado y cuánto se cobró por eso, y lo que descontó cada promoción.",
        noIncluye: ["La promo de un paquete de tiempo fijo: ya va dentro de su precio."],
      };
    case "pausas-ajustes":
      return {
        queMuestra: "Quién pausó, anuló, corrigió la hora o movió una cuenta, y por qué.",
        deDonde:
          "Sale del registro del billar en el período: cada cambio queda anotado con quién lo hizo. También salen las ventas anuladas y las mesas que se cobraron en pausa.",
      };
    case "cenas":
      return {
        queMuestra: "Lo que salió de la caja para la cena del personal, noche por noche.",
        deDonde: "Son las salidas de caja con el motivo Cena. Cada caja es una noche y cuenta en la jornada en que se abrió.",
        noIncluye: ["Las cenas anuladas."],
      };
    case "sueldos":
      return {
        queMuestra: "Lo que se le pagó al personal del billar de sueldo por día y de horas extra, persona por persona.",
        deDonde:
          "Son las salidas de caja con el motivo Sueldo que registró el administrador en Supervisión. Cada pago cuenta en la jornada en que se hizo, con el valor de la hora extra que tenía ese día.",
        noIncluye: ["Los sueldos anulados.", "Lo cargado en Gastos operativos → Sueldos: es otra carga y no se junta con esto."],
      };
    case "meseros":
      return {
        queMuestra: "Quién atendió el salón, cuánto vendió y qué anuló.",
        deDonde: "Son las ventas del salón del período, por el mesero de cada mesa. Lo anulado va a nombre de quien lo anuló.",
        noIncluye: ["Las ventas de mostrador y los pedidos: no tienen mesero."],
      };
    case "mermas":
      return {
        queMuestra: "Lo que se perdió por vencido, dañado o robado, y lo que está por vencer.",
        deDonde: "Las bajas del período, al costo del lote del que salieron. Lo que está por vencer es de hoy.",
        noIncluye: ["Lo devuelto al proveedor: vuelve, no se pierde."],
      };
    case "sugerencia-compra":
      return {
        queMuestra: `Qué ${p} pedir y cuánto, según lo que se vende.`,
        deDonde: "Es una foto de hoy: el stock de este momento contra lo vendido en los últimos días.",
      };
    case "profesionales":
      return {
        queMuestra: "Lo que cobró cada profesional: sus servicios y los productos que vendió.",
        deDonde: "Suma lo cobrado en el período en las líneas de cada profesional, después de los descuentos, por la fecha del cobro.",
        noIncluye: [ANULADAS, "Las propinas: son del profesional, no de la venta."],
      };
    case "servicios":
      return {
        queMuestra: "Qué servicios se piden más y cuánto deja cada uno.",
        deDonde:
          "Cuenta cuántas veces se pidió cada servicio en las citas del período (sin las canceladas), por la fecha de la cita, y lo que se cobró por cada uno, por la fecha del cobro. Muestra los 15 más pedidos.",
      };
    case "asistencia":
      return {
        queMuestra: "Cuántos clientes no vinieron o cancelaron su cita.",
        deDonde: "Cuenta las citas del período por su estado, por la fecha de la cita.",
      };
    case "ocupacion-agenda":
      return {
        queMuestra: "Qué parte del horario de trabajo estuvo reservada.",
        deDonde: "Las horas con cita divididas por las horas de horario de cada profesional en el período.",
      };
    case "retencion":
      return {
        queMuestra: "Cuántos clientes vuelven.",
        deDonde:
          "De los clientes con una cita atendida en el período, cuántos volvieron a otra cita atendida dentro de los días que elijas, contados desde su primera visita del período. También cuántos ya habían venido antes y cuántos vinieron por primera vez.",
      };
    case "margen-servicios":
      return {
        queMuestra: "Cuánto deja cada servicio después de los insumos que gasta (el tinte, el oxidante).",
        deDonde: "Lo cobrado por cada servicio en el período menos el costo de los insumos que se usaron, al costo del día en que se usaron.",
      };
    case "top-productos":
      return {
        queMuestra: `Los ${p} que más se vendieron y los que más dejaron.`,
        deDonde: `Suma cada línea vendida en el período, en bruto (antes de las promociones), y le resta su costo: el cargado en cada ${palabraProductos(rubro, false)} o, si salió de un lote, lo que costó ese lote.`,
        noIncluye: [ANULADAS, ...(academia ? ["Las cuotas de los cursos: lo cobrado por clases está en el Estado de resultado."] : [])],
      };
    case "ventas-ganancia":
      return {
        queMuestra: `Cuánto se vendió de cada uno de los ${p}, cuánto costó y cuánto dejó, por categoría y con el total. Se puede ver lo de un solo cajero.`,
        deDonde: "La misma cuenta que Top productos: cada línea vendida en el período, en bruto (antes de las promociones), menos su costo. El cajero es quien cobró la venta.",
        noIncluye: [
          ANULADAS,
          "Los gastos: el alquiler y los sueldos se restan en el Estado de resultado.",
          ...(academia ? ["Las cuotas de los cursos: lo cobrado por clases está en el Estado de resultado."] : []),
        ],
      };
    case "productos-lentos":
      return {
        queMuestra: `Los ${p} que casi no se venden y cuánta plata tienen parada en el estante.`,
        deDonde: "Las ventas son del período elegido; el stock y lo que vale, de hoy.",
      };
    case "categorias":
      return {
        queMuestra: "Cuánto se vendió y cuánto dejó cada categoría.",
        deDonde: "La misma cuenta que Top productos, sumada por categoría: en bruto, menos su costo.",
        noIncluye: [ANULADAS, ...(academia ? ["Las cuotas de los cursos: no son una categoría de productos."] : [])],
      };
    case "horas":
      return {
        queMuestra: "Cuándo vendés más: por hora y por día de la semana.",
        deDonde: `Suma lo vendido (después de las promociones) en la hora del negocio. Los días de la semana suman todos los lunes, todos los martes… del período: no son un promedio.`,
        incluye: [academia ? "También las cuotas: cada cobro de cuotas es una venta." : "Todas las ventas aprobadas."],
        noIncluye: [ANULADAS],
      };
    case "cierres":
      return {
        queMuestra: "Cada turno de caja con lo que tenía que haber, lo que se contó y la diferencia.",
        deDonde: "Sale del arqueo de cada cierre del período. Faltante en rojo, sobrante en azul.",
        noIncluye: ["Las cajas que siguen abiertas."],
      };
    case "comida-que-sobro":
      return {
        queMuestra: "Lo cocido que quedó sin vender: cuánto sobró de cada cosa en el período y en qué turno.",
        deDonde:
          "Suma lo que se anotó en cada cierre de caja del período, desde el cierre o desde Supervisión. Son cantidades: no cambia la plata, el stock ni la ganancia.",
        noIncluye: ["Las cajas que siguen abiertas.", "Los turnos que nadie anotó: salen como «Sin anotar»."],
      };
    case "pedidos-encargo":
      return {
        queMuestra: "La plata de los pedidos por encargo: los anticipos cobrados, lo que sigue sin entregar y lo retenido o devuelto de los cancelados.",
        deDonde:
          "Los anticipos cuentan el día en que se cobraron; los cancelados, el día en que se cancelaron. «Sin entregar» es lo de hoy y no cambia con el período.",
        noIncluye: ["El saldo cobrado al entregar: está en Ventas, con la venta entera, el día de la entrega."],
      };
    case "cajeros":
      return {
        queMuestra: "Quién atendió, cuánto vendió, cuántas de sus ventas se anularon y cómo le quedó la caja.",
        deDonde:
          "Junta las ventas y los turnos de caja de cada persona con sus descuentos y anulaciones del período. Las anulaciones y los descuentos van a nombre de quien vendió, no de quien anuló.",
      };
    case "caja":
      return {
        queMuestra: "El efectivo que entró o salió del cajón sin una venta: el sencillo, un retiro, un pago en efectivo.",
        deDonde: "Son los movimientos de caja del período, con quién los registró.",
        incluye: [
          "Lo que te pagaron de un fiado en efectivo: entra al cajón sin una venta.",
          ...(esPasteleria(rubro) ? ["Los anticipos de pedidos cobrados en efectivo, el día en que entraron."] : []),
        ],
        noIncluye: ["Las ventas: están en Ventas.", "Los movimientos anulados."],
      };
    case "pedidos-plataforma":
      return {
        queMuestra: "Los pedidos de Yango y PedidosYa que se tomaron en el punto de venta, por período de liquidación: cuántos y por cuánto, para cuadrar lo que paga cada app.",
        deDonde:
          "El período lo arma el sistema con el calendario de pago de cada app: PedidosYa paga los jueves (de jueves a miércoles) y Yango los lunes (viernes a domingo) y viernes (lunes a jueves). Con ← y → ves los anteriores. Cada pedido cuenta el día en que se tomó, en la hora del negocio, y el total es lo vendido por la app, ya con el descuento del local restado y sin la comisión de la app.",
        incluye: ["El N° de pedido de la app, si se anotó: sirve para cruzarlo a mano con su liquidación."],
        noIncluye: [
          "Los pedidos anulados: salen en la lista, marcados, pero no suman.",
          "Las ventas: estos pedidos no entran a la caja, al arqueo ni a los reportes de ventas.",
        ],
      };
    case "stock-critico":
      return {
        queMuestra: `Los ${p} que hay que reponer y cuánto pedir.`,
        deDonde: "Es una foto de hoy: el stock de este momento y el ritmo de venta de los últimos 30 días. No cambia con el período de arriba.",
      };
    case "vendido-sin-stock":
      return {
        queMuestra: "Lo que se vendió sin stock cargado que lo respaldara: por artículo y venta por venta, con quién la cobró.",
        deDonde:
          "Cada venta anota, al cobrarse, cuánto de cada línea dejó el stock en negativo. Cuenta sólo lo que faltó: si había 2 y se vendieron 5, son 3. Lo cobrado es lo de esa parte de la línea, ya con sus promociones.",
        incluye: [
          "Todo lo vendido mientras el local vende sin control de stock (Configuración › Inventario y stock).",
          "Con el control prendido, lo que una mesa o una venta sin internet vendió cuando ya no quedaba.",
          "Lo de antes de prender el control: prenderlo no borra nada.",
        ],
        noIncluye: [ANULADAS, "Los elaborados (el pollo, los platos): no llevan stock."],
      };
    case "compras":
      return {
        queMuestra: "Qué se compró y cuánto se gastó en el período.",
        deDonde: "Suma las compras cargadas en el período, artículo por artículo, comparadas con el período anterior.",
        noIncluye: ["El costo de lo vendido: comprar no es perder, lo comprado sigue en el stock."],
      };
    case "insumos":
      return {
        queMuestra: "Lo que gastaste en comprar materia prima y cuánto es de lo vendido.",
        deDonde: "Suma las compras de insumos del período y las compara con las ventas del mismo período.",
      };
    default:
      return null;
  }
}
