import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useSesion } from '../sesion/ContextoSesion'
import { Cargando } from './Cargando'

/**
 * Deja pasar solo a usuarios con sesión y al menos una organización.
 * La seguridad real está en la base (RLS); esto solo decide qué pantalla mostrar.
 */
export function RutaProtegida({ exigirOrganizacion = true }: { exigirOrganizacion?: boolean }) {
  const { usuario, organizaciones, errorOrganizaciones, recargarOrganizaciones } = useSesion()
  const ubicacion = useLocation()

  if (usuario === undefined) return <Cargando />
  if (usuario === null) return <Navigate to="/ingresar" replace state={{ desde: ubicacion.pathname }} />

  if (errorOrganizaciones && organizaciones === null) {
    return (
      <main className="centrado">
        <div className="tarjeta">
          <p className="error" role="alert">{errorOrganizaciones}</p>
          <button onClick={() => void recargarOrganizaciones()}>Reintentar</button>
        </div>
      </main>
    )
  }
  if (organizaciones === null) return <Cargando />

  if (exigirOrganizacion && organizaciones.length === 0) return <Navigate to="/crear-organizacion" replace />
  if (!exigirOrganizacion && organizaciones.length > 0) return <Navigate to="/" replace />

  return <Outlet />
}
