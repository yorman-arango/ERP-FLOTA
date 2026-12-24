import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { crearOrganizacion, traducirError } from '../lib/datos'
import { useSesion } from '../sesion/ContextoSesion'
import { Marca } from '../componentes/Marca'

/**
 * Primer ingreso de un dueño de flota: crea su organización y queda como propietario.
 * Los conductores y administradores no pasan por aquí: el propietario los agrega a su organización (Módulo 1).
 */
export function CrearOrganizacion() {
  const { recargarOrganizaciones, elegirOrganizacion, salir } = useSesion()
  const navegar = useNavigate()
  const [nombre, setNombre] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    try {
      const id = await crearOrganizacion(nombre)
      elegirOrganizacion(id)
      await recargarOrganizaciones()
      navegar('/vehiculos', { replace: true })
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
        <h1>Crea tu organización</h1>
        <p className="ayuda">
          Este paso es para <strong>dueños de flota</strong>. La organización es tu empresa o negocio: ahí quedan tus
          buses, conductores y cuentas, y tú quedas como propietario.
        </p>
        <p className="ayuda">
          Si eres <strong>conductor</strong> o administrador, no crees una: pídele al propietario que te agregue a la
          suya.
        </p>
        <label>
          Nombre de la organización
          <input
            required
            maxLength={120}
            placeholder="Ej.: Transportes Pérez"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={enviando}>
          {enviando ? 'Creando…' : 'Crear organización'}
        </button>
        <button type="button" className="secundario" onClick={() => void salir()}>
          Salir
        </button>
      </form>
    </main>
  )
}
