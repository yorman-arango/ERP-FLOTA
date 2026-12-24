import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { pedirRecuperacion, traducirError } from '../../lib/datos'
import { Marca } from '../../componentes/Marca'

export function RecuperarContrasena() {
  const [correo, setCorreo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    try {
      await pedirRecuperacion(correo)
      setEnviado(true)
    } catch (err) {
      setError(traducirError(err).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="centrado">
      <div className="marca">
        <Marca />
      </div>
      <form className="tarjeta" onSubmit={(e) => void alEnviar(e)}>
        <h1>Recuperar contraseña</h1>
        {enviado ? (
          // No se dice si el correo existe o no: así nadie puede averiguar quién tiene cuenta.
          <p role="status">
            Si <strong>{correo.trim()}</strong> tiene cuenta, en unos minutos le llegará un correo con un enlace para
            elegir una contraseña nueva. Revisa también la carpeta de spam.
          </p>
        ) : (
          <>
            <p className="ayuda">Escribe tu correo y te enviaremos un enlace para elegir una contraseña nueva.</p>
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
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" disabled={enviando}>
              {enviando ? 'Enviando…' : 'Enviar enlace'}
            </button>
          </>
        )}
        <Link to="/ingresar">Volver a ingresar</Link>
      </form>
    </main>
  )
}
