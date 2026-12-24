import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ingresar, traducirError } from '../lib/datos'
import { useSesion } from '../sesion/ContextoSesion'
import { Cargando } from '../componentes/Cargando'
import { Marca } from '../componentes/Marca'

export function Ingresar() {
  const { usuario } = useSesion()
  const navegar = useNavigate()
  const desde = (useLocation().state as { desde?: string } | null)?.desde ?? '/'
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (usuario === undefined) return <Cargando />
  if (usuario) return <Navigate to={desde} replace />

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    try {
      await ingresar(correo, clave)
      navegar(desde, { replace: true })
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
        <h1>Ingresar</h1>
        <p className="ayuda">Ingresa con el correo y la contraseña que te dieron.</p>
        <label>
          Correo
          <input
            type="email"
            autoComplete="username"
            inputMode="email"
            required
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
          />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            autoComplete="current-password"
            required
            value={clave}
            onChange={(e) => setClave(e.target.value)}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={enviando}>
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
        <Link to="/recuperar-contrasena">¿Olvidaste tu contraseña?</Link>
      </form>
    </main>
  )
}
