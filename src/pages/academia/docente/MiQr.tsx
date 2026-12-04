import { useAuth } from "../../../store/AuthContext";
import { soloLoSuyo } from "../../../lib/permisos";
import { EncabezadoPagina, PaginaAcademia, Tarjeta } from "../piezas";
import QrDocente from "../QrDocente";
import NavDocente from "./NavDocente";

/**
 * «Mi QR» (3-dic): el docente sube el QR de su cuenta y la administración le
 * paga escaneándolo. Antes sólo lo podía cargar el administrador, pidiéndole
 * la captura por WhatsApp.
 */
export default function MiQr() {
  const { usuario } = useAuth();
  const docente = soloLoSuyo(usuario, "asistencia.registrar");
  return (
    <PaginaAcademia ancho="max-w-md" conBarraAbajo={docente}>
      <EncabezadoPagina titulo="Mi QR" bajada="El QR de tu cuenta: con él te pagan." />
      <Tarjeta etiqueta="Mi QR">
        <QrDocente mio />
      </Tarjeta>
      <p className="text-[13px] text-texto-3">
        Subí una captura del QR de tu banco, sólo el código. Si cambiás de cuenta, cambialo acá antes del cierre del mes.
      </p>
      {docente && <NavDocente />}
    </PaginaAcademia>
  );
}
