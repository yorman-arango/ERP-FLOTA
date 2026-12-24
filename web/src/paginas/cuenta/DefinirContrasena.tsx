import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { definirContrasena, traducirError } from '../../lib/datos'
import { useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { Marca } from '../../componentes/Marca'

const LARGO_MINIMO = 8

/**
 * Destino de los enlaces de invitación y de recuperación de contraseña.
 * El enlace abre la sesión (Supabase lo lee de la URL); aquí la persona elige su contraseña.
 */
export function DefinirContrasena() {
  const { usuario, recargarOrganizaciones } = useSesion()
  const navegar = useNavigate()
  // Si el enlace venció, Supabase devuelve el error en la URL (#error=...). Se lee una sola vez al abrir.
  const [enlaceConError] = useState(() => /error=/.test(window.location.hash))
  const [clave, setClave] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (usuario === undefined) return <Cargando />

  if (usuario === null) {
    return (
      <main className="centrado">
        <div className="marca">
          <Marca />
        </div>
        <div className="tarjeta">
          <h1>Enlace no válido</h1>
          <p>
            {enlaceConError
              ? 'El enlace venció o ya se usó.'
              : 'Abre el enlace que te llegó al correo para elegir tu contraseña.'}{' '}
            Puedes pedir uno nuevo en «¿Olvidaste tu contraseña?».
          </p>
          <Link className="boton" to="/recuperar-contrasena">
            Pedir un enlace nuevo
          </Link>
          <Link to="/ingresar">Volver a ingresar</Link>
        </div>
      </main>
    )
  }

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    if (clave.length < LARGO_MINIMO) {
      setError(`La contraseña debe tener al menos ${LARGO_MINIMO} caracteres.`)
      return
    }
    if (clave !== confirmacion) {
      setError('Las dos contraseñas no coinciden.')
      return
    }
    setEnviando(true)
    setError(null)
    try {
      await definirContrasena(clave)
      // Con la sesión ya abierta se aceptan las invitaciones pendientes y se cargan sus organizaciones.
      await recargarOrganizaciones()
      navegar('/', { replace: true })
    } catch (err) {
      setError(traducirError(err).message)
      setEnviando(false)
    }
  }

  return (
    <main className="centrado">
      <div className="marca">
        <Marca />
      </div>
      <form className="tarjeta" onSubmit={(e) => void alEnviar(e)}>
        <h1>Elige tu contraseña</h1>
        <p className="ayuda">
          Cuenta: <strong>{usuario.correo}</strong>
        </p>
        {/* Campo oculto para que el gestor de contraseñas del celular la guarde con el correo correcto. */}
        <input type="email" autoComplete="username" value={usuario.correo ?? ''} readOnly hidden />
        <label>
          Contraseña nueva
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={LARGO_MINIMO}
            value={clave}
            onChange={(e) => setClave(e.target.value)}
          />
          <small className="ayuda">Al menos {LARGO_MINIMO} caracteres.</small>
        </label>
        <label>
          Repite la contraseña
          <input
            type="password"
            autoComplete="new-password"
            required
            value={confirmacion}
            onChange={(e) => setConfirmacion(e.target.value)}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar contraseña'}
        </button>
      </form>
    </main>
  )
}
