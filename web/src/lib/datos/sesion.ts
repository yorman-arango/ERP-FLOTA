import { supabase } from '../supabase'
import { traducirError } from './errores'

export type Usuario = { id: string; correo: string | null }

function aUsuario(u: { id: string; email?: string | null } | null | undefined): Usuario | null {
  return u ? { id: u.id, correo: u.email ?? null } : null
}

export async function usuarioActual(): Promise<Usuario | null> {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw traducirError(error)
  return aUsuario(data.session?.user)
}

export async function ingresar(correo: string, clave: string): Promise<Usuario> {
  const { data, error } = await supabase.auth.signInWithPassword({ email: correo.trim(), password: clave })
  if (error) throw traducirError(error)
  return aUsuario(data.user)!
}

export async function salir(): Promise<void> {
  const { error } = await supabase.auth.signOut()
  if (error) throw traducirError(error)
}

/** Envía el correo para elegir una contraseña nueva. El enlace lleva a /definir-contrasena. */
export async function pedirRecuperacion(correo: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(correo.trim(), {
    redirectTo: `${window.location.origin}/definir-contrasena`,
  })
  if (error) throw traducirError(error)
}

/** Cambia la contraseña del usuario con sesión (la abre el enlace de invitación o de recuperación). */
export async function definirContrasena(clave: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: clave })
  if (error) throw traducirError(error)
}

/** Avisa cada vez que cambia la sesión (ingreso, salida, sesión vencida). Devuelve la función para dejar de escuchar. */
export function escucharSesion(alCambiar: (usuario: Usuario | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((_evento, sesion) => alCambiar(aUsuario(sesion?.user)))
  return () => data.subscription.unsubscribe()
}
