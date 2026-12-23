import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { traducirError } from '../lib/datos'
import { puedeAdministrar, useSesion } from '../sesion/ContextoSesion'

const NOMBRE_ROL = { propietario: 'Propietario', administrador: 'Administrador', conductor: 'Conductor' } as const

/** Encabezado común de las pantallas con sesión. */
export function Marco() {
  const { usuario, organizaciones, organizacionActiva, elegirOrganizacion, salir } = useSesion()
  const navegar = useNavigate()
  const [error, setError] = useState<string | null>(null)

  async function alSalir() {
    try {
      await salir()
      navegar('/ingresar', { replace: true })
    } catch (e) {
      setError(traducirError(e).message)
    }
  }

  return (
    <>
      <header className="encabezado">
        <Link to="/" className="marca">
          Flota
        </Link>
        <div className="encabezado-org">
          {organizaciones && organizaciones.length > 1 ? (
            <select
              aria-label="Organización"
              value={organizacionActiva?.id}
              onChange={(e) => {
                elegirOrganizacion(e.target.value)
                navegar('/')
              }}
            >
              {organizaciones.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nombre}
                </option>
              ))}
            </select>
          ) : (
            <span className="org-nombre">{organizacionActiva?.nombre}</span>
          )}
          {organizacionActiva && <span className="rol">{NOMBRE_ROL[organizacionActiva.rol]}</span>}
        </div>
        <div className="encabezado-usuario">
          <span className="correo">{usuario?.correo}</span>
          <button className="secundario" onClick={() => void alSalir()}>
            Salir
          </button>
        </div>
      </header>
      {puedeAdministrar(organizacionActiva) && (
        <nav className="menu" aria-label="Secciones">
          <NavLink to="/pendientes">Pendientes</NavLink>
          <NavLink to="/resumen">Resumen</NavLink>
          <NavLink to="/operacion">Registro diario</NavLink>
          <NavLink to="/recogidas">Recogidas</NavLink>
          <NavLink to="/liquidacion">Liquidación</NavLink>
          <NavLink to="/gastos">Gastos</NavLink>
          <NavLink to="/facturas">Facturas</NavLink>
          <NavLink to="/prestamos">Préstamos</NavLink>
          <NavLink to="/taller">Taller</NavLink>
          <NavLink to="/documentos">Documentos</NavLink>
          <NavLink to="/vehiculos">Vehículos</NavLink>
          <NavLink to="/conductores">Conductores</NavLink>
          <NavLink to="/asignaciones">Asignaciones</NavLink>
          <NavLink to="/configuracion">Configuración</NavLink>
          <NavLink to="/miembros">Miembros</NavLink>
        </nav>
      )}
      {error && (
        <p className="error contenido" role="alert">
          {error}
        </p>
      )}
      <main className="contenido">
        <Outlet />
      </main>
    </>
  )
}
