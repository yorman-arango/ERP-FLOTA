import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { traducirError } from '../lib/datos'
import { puedeAdministrar, useSesion } from '../sesion/ContextoSesion'
import { Icono } from './Icono'
import { Marca } from './Marca'
import { GRUPOS, grupoDe, type Grupo } from './secciones'

const NOMBRE_ROL = { propietario: 'Propietario', administrador: 'Administrador', conductor: 'Conductor' } as const

/** Marco de las pantallas con sesión: menú lateral en computador; encabezado, pestañas y menú inferior en celular. */
export function Marco() {
  const { usuario, organizaciones, organizacionActiva, elegirOrganizacion, salir } = useSesion()
  const navegar = useNavigate()
  const { pathname } = useLocation()
  const [error, setError] = useState<string | null>(null)
  const conMenu = puedeAdministrar(organizacionActiva)
  const grupo = grupoDe(pathname)

  async function alSalir() {
    try {
      await salir()
      navegar('/ingresar', { replace: true })
    } catch (e) {
      setError(traducirError(e).message)
    }
  }

  return (
    <div className={conMenu ? 'marco con-menu' : 'marco'}>
      <header className="lateral">
        <Link to="/" className="marca">
          <Marca />
        </Link>
        <div className="lateral-org">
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
        </div>
        <div className="lateral-usuario">
          <span className="quien">
            <span className="correo">{usuario?.correo}</span>
            {organizacionActiva && <span>{NOMBRE_ROL[organizacionActiva.rol]}</span>}
          </span>
          <button onClick={() => void alSalir()}>
            <Icono nombre="salir" />
            Salir
          </button>
        </div>
      </header>
      {conMenu && <Menu activo={grupo} />}
      <div className="principal">
        {conMenu && grupo && <Pestanas grupo={grupo} ruta={pathname} />}
        <main className="contenido">
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function Menu({ activo }: { activo: Grupo | undefined }) {
  return (
    <nav className="menu" aria-label="Principal">
      <ul>
        {GRUPOS.map((g) => (
          <li key={g.nombre}>
            <Link className={g === activo ? 'grupo activo' : 'grupo'} to={g.secciones[0].ruta} aria-current={g === activo ? 'true' : undefined}>
              <Icono nombre={g.icono} />
              {g.nombre}
            </Link>
            {g === activo && (
              <ul>
                {g.secciones.map((s) => (
                  <li key={s.ruta}>
                    <NavLink to={s.ruta}>{s.nombre}</NavLink>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** Secciones del grupo activo, en celular. La actual siempre queda a la vista. */
function Pestanas({ grupo, ruta }: { grupo: Grupo; ruta: string }) {
  const barra = useRef<HTMLElement>(null)
  useEffect(() => {
    const actual = barra.current?.querySelector<HTMLElement>('.active')
    if (barra.current && actual) barra.current.scrollLeft = actual.offsetLeft - (barra.current.clientWidth - actual.offsetWidth) / 2
  }, [ruta])
  return (
    <nav className="pestanas" aria-label={`Secciones de ${grupo.nombre}`} ref={barra}>
      {grupo.secciones.map((s) => (
        <NavLink key={s.ruta} to={s.ruta}>
          {s.nombre}
        </NavLink>
      ))}
    </nav>
  )
}
