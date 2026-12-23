import { useState, type ReactNode } from 'react'

type PropsMotivo = {
  titulo: string
  ayuda: string
  boton: string
  ocupado: boolean
  alConfirmar: (motivo: string) => void
  /** Otros campos que pide la acción. */
  children?: ReactNode
}

/** Acción que exige escribir un motivo (anular, aceptar una diferencia). */
export function ConMotivo({ titulo, ayuda, boton, ocupado, alConfirmar, children }: PropsMotivo) {
  const [motivo, setMotivo] = useState('')
  return (
    <details className="plegable">
      <summary>{titulo}</summary>
      <form
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault()
          alConfirmar(motivo)
        }}
      >
        <p className="ayuda">{ayuda}</p>
        {children}
        <label>
          Motivo *
          <input required value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </label>
        <div className="acciones">
          <button type="submit" className="secundario" disabled={ocupado}>
            {boton}
          </button>
        </div>
      </form>
    </details>
  )
}
