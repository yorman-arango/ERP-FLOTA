import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  aceptarInvitaciones,
  escucharSesion,
  misOrganizaciones,
  organizacionRecordada,
  recordarOrganizacion,
  salir as salirDeSupabase,
  traducirError,
  type MiOrganizacion,
  type Usuario,
} from '../lib/datos'

type ValorSesion = {
  /** undefined mientras se revisa si hay sesión guardada. */
  usuario: Usuario | null | undefined
  /** null mientras se cargan. */
  organizaciones: MiOrganizacion[] | null
  errorOrganizaciones: string | null
  organizacionActiva: MiOrganizacion | null
  elegirOrganizacion: (id: string) => void
  recargarOrganizaciones: () => Promise<void>
  salir: () => Promise<void>
}

const Contexto = createContext<ValorSesion | null>(null)

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null | undefined>(undefined)
  const [orgs, setOrgs] = useState<{ usuarioId: string; lista: MiOrganizacion[] } | null>(null)
  const [errorOrganizaciones, setErrorOrganizaciones] = useState<string | null>(null)
  const [elegida, setElegida] = useState<string | null>(() => organizacionRecordada())

  // Supabase avisa la sesión inicial al suscribirse y luego cada cambio.
  // Se conserva el mismo objeto si el usuario no cambió (p. ej. al renovar el token).
  useEffect(
    () =>
      escucharSesion((nuevo) =>
        setUsuario((anterior) => (anterior !== undefined && anterior?.id === nuevo?.id ? anterior : nuevo)),
      ),
    [],
  )

  // Antes de leer las organizaciones se aceptan las invitaciones pendientes del usuario:
  // así quien llega por invitación entra directo a su organización.
  const cargarOrganizaciones = useCallback(
    (usuarioId: string) =>
      aceptarInvitaciones()
        .then(() => misOrganizaciones(usuarioId))
        .then(
        (lista) => {
          setOrgs({ usuarioId, lista })
          setErrorOrganizaciones(null)
        },
        (e) => setErrorOrganizaciones(traducirError(e).message),
      ),
    [],
  )

  useEffect(() => {
    if (usuario) void cargarOrganizaciones(usuario.id)
  }, [usuario, cargarOrganizaciones])

  const organizaciones = usuario && orgs?.usuarioId === usuario.id ? orgs.lista : null
  const organizacionActiva = organizaciones?.find((o) => o.id === elegida) ?? organizaciones?.[0] ?? null

  const valor = useMemo<ValorSesion>(
    () => ({
      usuario,
      organizaciones,
      errorOrganizaciones,
      organizacionActiva,
      elegirOrganizacion: (id) => {
        recordarOrganizacion(id)
        setElegida(id)
      },
      recargarOrganizaciones: async () => {
        if (usuario) await cargarOrganizaciones(usuario.id)
      },
      salir: async () => {
        await salirDeSupabase()
        // En un celular compartido no debe quedar la organización del usuario anterior.
        recordarOrganizacion(null)
        setElegida(null)
        setOrgs(null)
      },
    }),
    [usuario, organizaciones, errorOrganizaciones, organizacionActiva, cargarOrganizaciones],
  )

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

export function useSesion(): ValorSesion {
  const valor = useContext(Contexto)
  if (!valor) throw new Error('useSesion debe usarse dentro de <ProveedorSesion>')
  return valor
}

export function puedeAdministrar(org: MiOrganizacion | null): boolean {
  return org?.rol === 'propietario' || org?.rol === 'administrador'
}
