import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Cargando, ErrorMsg } from "../../components/ui";
import { api } from "../../lib/api";
import { useApi } from "../../lib/useApi";
import type { Caja } from "../../types";
import PantallaCierre, { CierreOk } from "../pos/PantallaCierre";
import { CajaCerradaAviso } from "./ModalesCaja";
import { recargar } from "./store";
import { Encabezado } from "./ui";
import { MOTIVOS_BILLAR, motivosParaQuien } from "../pos/motivosMovimiento";
import { tienePermiso } from "../../lib/permisos";
import { useAuth } from "../../store/AuthContext";
import ClubEnCierreCaja, { useClubDeCaja } from "./club/ClubEnCierreCaja";
import { useFondoFijo } from "../finanzas/plata/useFondoFijo";

/**
 * Cerrar caja (§7.13): el mismo cierre del POS, con su arqueo, sus
 * movimientos y los productos del turno. Es una sola caja: la del cajero, la
 * que cobró las mesas y las ventas rápidas.
 *
 * Lo del billar está adentro del cierre del POS: los adelantos de mesas que
 * siguen abiertas cuentan en el efectivo esperado, y con una mesa en juego la
 * caja NO se cierra (decisión de Kevin, 11-oct-2026, al revés de la captura
 * de la maqueta, que las pasaba al turno siguiente): el cierre dice cuáles son
 * y no deja confirmar hasta cobrarlas.
 */
export default function CerrarCaja() {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const caja = useApi(() => api.cajaActual(), []);
  const [cerrada, setCerrada] = useState<Caja | null>(null);
  const club = useClubDeCaja(caja.datos?.caja?.id);
  // Mi plata (20-dic): con fondo fijo, el cierre dice cuánto dejar y cuánto va al QR.
  const fondoFijo = useFondoFijo();
  const volver = () => {
    void recargar(true);
    navigate("/billar");
  };

  if (cerrada) return <CierreOk caja={cerrada} onSalir={volver} fondoFijo={fondoFijo} />;
  if (caja.cargando) return <Cargando />;
  if (caja.error) return <ErrorMsg onReintentar={caja.recargar}>{caja.error}</ErrorMsg>;
  if (!caja.datos?.caja) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <Encabezado titulo="Cerrar caja" />
        <CajaCerradaAviso />
      </div>
    );
  }
  // Lo del Club va al pie de la tarjeta de totales: de franja arriba de toda la
  // página (el probador, 12-dic) quedaba lejos de los números que explica. Sin
  // nada del Club no dibuja nada y el cierre queda como estaba.
  return (
    <PantallaCierre
      caja={caja.datos.caja}
      onAtras={volver}
      onCerrada={setCerrada}
      extraResumen={<ClubEnCierreCaja d={club.d} fallo={club.fallo} />}
      // Con los motivos del billar sale el selector de socio y no hay «Otro» preseleccionado.
      // El Sueldo sólo se ofrece al administrador (Kevin, 13-dic): a la cajera
      // el servidor se lo rechazaría con 403.
      motivosMovimiento={motivosParaQuien(MOTIVOS_BILLAR, tienePermiso(usuario, "billar.admin"))}
      fondoFijo={fondoFijo}
    />
  );
}
