import { useEffect, useState } from "react";
import { Boton, Campo, ErrorMsg, Input, InputPassword, Modal, Select } from "../../components/ui";
import { apiMarcado } from "../../lib/marcado/apiMarcado";
import type { Almacen } from "../../types";

/**
 * «Agregar empleado» (17-dic-2026): alguien que sólo marca. Nace con el rol
 * «Empleado» del negocio, sin ningún permiso, y su ficha de Personal: al
 * entrar va directo a marcar. Pasa por el alta de siempre (usuario libre,
 * sucursal y cupo del plan): los errores vienen del servidor y se muestran tal
 * cual.
 */
export default function AgregarEmpleado({
  abierto,
  sucursales,
  onClose,
  onCreado,
}: {
  abierto: boolean;
  sucursales: Almacen[];
  onClose: () => void;
  onCreado: (mensaje: string) => void;
}) {
  const [nombre, setNombre] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [sucursalId, setSucursalId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    setNombre("");
    setUsername("");
    setPassword("");
    setError(null);
    setSucursalId(String(sucursales.find((s) => s.esPrincipal)?.id ?? sucursales[0]?.id ?? ""));
  }, [abierto, sucursales]);

  const guardar = async () => {
    const usuario = username.trim().toLowerCase();
    if (nombre.trim().length < 3) return setError("El nombre debe tener al menos 3 caracteres.");
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) {
      return setError("El usuario debe tener al menos 3 caracteres y sólo letras, números, punto, guion o guion bajo.");
    }
    if (password.length < 6) return setError("La contraseña debe tener al menos 6 caracteres.");
    setGuardando(true);
    setError(null);
    try {
      const r = await apiMarcado.agregarEmpleado({
        nombre: nombre.trim(),
        username: usuario,
        password,
        // Con una sola sucursal no se pregunta: el backend la pone en la principal.
        ...(sucursales.length > 1 && sucursalId ? { sucursalId: Number(sucursalId) } : {}),
      });
      onCreado(`Listo: ${r.nombre} ya puede entrar con el usuario «${r.username}» y marcar.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto={abierto}
      titulo="Agregar empleado"
      subtitulo="Sólo podrá marcar su entrada y salida y ver su asistencia."
      onClose={onClose}
      cerrarAlClicAfuera={false}
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose}>
            Cancelar
          </Boton>
          <Boton onClick={() => void guardar()} disabled={guardando}>
            {guardando ? "Agregando…" : "Agregar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3.5">
        <ErrorMsg>{error}</ErrorMsg>
        <Campo label="Nombre">
          <Input value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Pedro Flores" />
        </Campo>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Campo label="Usuario" hint="Con este entra al sistema, junto con el alias del negocio.">
            <Input
              value={username}
              maxLength={30}
              autoCapitalize="none"
              autoComplete="off"
              onChange={(e) => setUsername(e.target.value)}
              placeholder="pedro"
            />
          </Campo>
          <Campo label="Contraseña" hint="Al menos 6 caracteres.">
            <InputPassword value={password} maxLength={72} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} />
          </Campo>
        </div>
        {sucursales.length > 1 && (
          <Campo label="Sucursal">
            <Select value={sucursalId} onChange={(e) => setSucursalId(e.target.value)}>
              {sucursales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </Select>
          </Campo>
        )}
        <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-[13px] text-texto-2">
          Entra con su celular, lee el QR de la pantalla y queda marcado. No ve ventas, caja ni reportes.
        </p>
      </div>
    </Modal>
  );
}
