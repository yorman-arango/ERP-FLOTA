import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import { rangoDePagina, TAMANO_PAGINA, type Pagina } from './comun'
import type { FilaInvitacion, RolMembresia } from './tipos-bd'

// Miembros de la organización e invitaciones (RN-ACC-03, RN-ACC-06).
// Solo el propietario invita y cambia miembros; el administrador solo los ve. La base lo impone con RLS.

export type Miembro = {
  membresiaId: string
  usuarioId: string
  nombre: string | null
  correo: string
  rol: RolMembresia
  activa: boolean
  desde: string
}

export type InvitacionPendiente = Pick<FilaInvitacion, 'id' | 'correo' | 'rol' | 'vence_en' | 'created_at'>

/** Roles con los que se puede invitar hoy. Los conductores son solo datos (decisión 2026-12-09). */
export type RolInvitable = Extract<RolMembresia, 'propietario' | 'administrador'>

/** Resultado del envío del correo de invitación. */
export type EnvioInvitacion =
  | { estado: 'enviada' }
  /** La persona ya tiene cuenta: no se envía correo; verá la organización la próxima vez que ingrese. */
  | { estado: 'ya_tiene_cuenta' }
  /** La invitación quedó guardada pero el correo no salió; se puede reenviar. */
  | { estado: 'no_enviada'; mensaje: string }

export async function listarMiembros(
  organizacionId: string,
  pagina: number,
  tamano: number = TAMANO_PAGINA,
): Promise<Pagina<Miembro>> {
  const [desde] = rangoDePagina(pagina, tamano)
  const { data, error } = await supabase.rpc('miembros_organizacion', {
    p_org: organizacionId,
    p_desde: desde,
    p_limite: tamano,
  })
  if (error) throw traducirError(error)
  return {
    filas: data.map((m) => ({
      membresiaId: m.membresia_id,
      usuarioId: m.usuario_id,
      nombre: m.nombre,
      correo: m.correo,
      rol: m.rol,
      activa: m.activa,
      desde: m.desde,
    })),
    total: data[0]?.total ?? 0,
    pagina,
    tamano,
  }
}

export async function cambiarRolMiembro(membresiaId: string, rol: RolMembresia): Promise<void> {
  const { data, error } = await supabase.from('membresia').update({ rol }).eq('id', membresiaId).select('id').maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No tienes permiso para cambiar miembros.', '42501')
}

/** Desactivar (no borrar) o reactivar a un miembro. */
export async function cambiarEstadoMiembro(membresiaId: string, activa: boolean): Promise<void> {
  const { data, error } = await supabase.from('membresia').update({ activa }).eq('id', membresiaId).select('id').maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No tienes permiso para cambiar miembros.', '42501')
}

export async function listarInvitacionesPendientes(
  organizacionId: string,
  pagina: number,
  tamano: number = TAMANO_PAGINA,
): Promise<Pagina<InvitacionPendiente>> {
  const [desde, hasta] = rangoDePagina(pagina, tamano)
  const { data, error, count } = await supabase
    .from('invitacion')
    .select('id, correo, rol, vence_en, created_at', { count: 'exact' })
    .eq('organizacion_id', organizacionId)
    .is('aceptada_en', null)
    .is('anulada_en', null)
    .order('created_at', { ascending: false })
    .range(desde, hasta)
  if (error?.code === 'PGRST103') return { filas: [], total: count ?? 0, pagina, tamano }
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano }
}

/** Guarda la invitación y envía el correo. Si el correo falla, la invitación queda pendiente para reenviar. */
export async function invitar(organizacionId: string, correo: string, rol: RolInvitable): Promise<EnvioInvitacion> {
  const { data, error } = await supabase
    .from('invitacion')
    .insert({ organizacion_id: organizacionId, correo: correo.trim(), rol })
    .select('id')
    .single()
  if (error) throw traducirError(error)
  return enviarCorreo(data.id)
}

/** Renueva el vencimiento y vuelve a enviar el correo. */
export async function reenviarInvitacion(id: string): Promise<EnvioInvitacion> {
  const { data, error } = await supabase.rpc('renovar_invitacion', { p_id: id })
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se pudo reenviar: la invitación no existe o no tienes permiso.', '42501')
  return enviarCorreo(id)
}

export async function anularInvitacion(id: string): Promise<void> {
  // La base reemplaza el valor por la hora del servidor.
  const { data, error } = await supabase
    .from('invitacion')
    .update({ anulada_en: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se pudo anular: la invitación no existe o no tienes permiso.', '42501')
}

/** Acepta las invitaciones pendientes del usuario actual. Se llama al iniciar sesión. */
export async function aceptarInvitaciones(): Promise<void> {
  const { error } = await supabase.rpc('aceptar_invitaciones')
  if (error) throw traducirError(error)
}

// El correo lo envía la Edge Function `invitar-usuario` (supabase/functions/): necesita la service_role.
async function enviarCorreo(invitacionId: string): Promise<EnvioInvitacion> {
  const { data, error } = await supabase.functions.invoke<{ estado: 'enviada' | 'ya_tiene_cuenta' }>('invitar-usuario', {
    body: { invitacion_id: invitacionId, redirigir_a: `${window.location.origin}/definir-contrasena` },
  })
  if (error || !data) {
    const guardada = 'La invitación quedó guardada: usa «Reenviar».'
    const respuesta = (error as { context?: unknown } | null)?.context
    if (!(respuesta instanceof Response)) {
      // Sin respuesta HTTP: la función no existe en ese proyecto, la bloqueó CORS o no hay conexión.
      return {
        estado: 'no_enviada',
        mensaje: `No se pudo contactar la función «invitar-usuario» (¿está publicada en Supabase?). ${guardada}`,
      }
    }
    const cuerpo = (await respuesta.json().catch(() => null)) as { mensaje?: string; msg?: string; message?: string } | null
    if (cuerpo?.mensaje) return { estado: 'no_enviada', mensaje: `${cuerpo.mensaje} ${guardada}` }
    const detalle =
      respuesta.status === 404
        ? 'La función «invitar-usuario» no está publicada en Supabase.'
        : respuesta.status === 401
          ? 'Supabase rechazó la sesión al llamar la función (revisa «Verify JWT»).'
          : `La función respondió con un error (código ${respuesta.status}${cuerpo?.msg ?? cuerpo?.message ? `: ${cuerpo.msg ?? cuerpo.message}` : ''}).`
    return { estado: 'no_enviada', mensaje: `${detalle} ${guardada}` }
  }
  return data
}
