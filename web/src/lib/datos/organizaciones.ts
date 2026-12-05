import { supabase } from '../supabase'
import { traducirError } from './errores'
import type { RolMembresia } from './tipos-bd'

export type MiOrganizacion = { id: string; nombre: string; rol: RolMembresia }

/**
 * Organizaciones a las que pertenece el usuario actual (membresía activa), con su rol.
 * RLS ya limita lo que se ve; el filtro por usuario es porque propietario/administrador
 * también ven las membresías de los demás miembros.
 */
export async function misOrganizaciones(usuarioId: string): Promise<MiOrganizacion[]> {
  const [membresias, organizaciones] = await Promise.all([
    supabase.from('membresia').select('organizacion_id, rol').eq('usuario_id', usuarioId).eq('activa', true),
    supabase.from('organizacion').select('id, nombre').eq('activa', true).order('nombre'),
  ])
  if (membresias.error) throw traducirError(membresias.error)
  if (organizaciones.error) throw traducirError(organizaciones.error)

  const rolPorOrg = new Map(membresias.data.map((m) => [m.organizacion_id, m.rol]))
  return organizaciones.data
    .filter((o) => rolPorOrg.has(o.id))
    .map((o) => ({ id: o.id, nombre: o.nombre, rol: rolPorOrg.get(o.id)! }))
}

/** Crea la organización y deja al usuario actual como propietario. Devuelve su id. */
export async function crearOrganizacion(nombre: string): Promise<string> {
  const { data, error } = await supabase.rpc('crear_organizacion', { p_nombre: nombre.trim() })
  if (error) throw traducirError(error)
  return data
}

// Organización activa recordada en este dispositivo (solo preferencia de pantalla, no un permiso).
const CLAVE_ORG_ACTIVA = 'flota.organizacion_activa'

export function organizacionRecordada(): string | null {
  return localStorage.getItem(CLAVE_ORG_ACTIVA)
}

export function recordarOrganizacion(id: string | null): void {
  if (id) localStorage.setItem(CLAVE_ORG_ACTIVA, id)
  else localStorage.removeItem(CLAVE_ORG_ACTIVA)
}
