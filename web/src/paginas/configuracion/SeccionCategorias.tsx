import { useState } from 'react'
import { cambiarEstadoCategoria, crearCategoria, listarCategorias, traducirError } from '../../lib/datos'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'

/** ACPM y Otros los usa el sistema: la base no deja inactivarlos. */
const BASICAS = ['acpm', 'otros']

type Props = { organizacionId: string; alCambiar: () => void }

export function SeccionCategorias({ organizacionId, alCambiar }: Props) {
  const carga = useCarga(organizacionId, () => listarCategorias(organizacionId))
  const [nombre, setNombre] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      carga.recargar()
      alCambiar()
    } catch (err) {
      setError(traducirError(err).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <section className="seccion">
      <h2>Categorías de gasto</h2>
      <p className="ayuda">Agrupan los gastos del mes. Si dejas de usar una, inactívala: los gastos viejos la conservan.</p>
      <form
        className="formulario formulario-seccion"
        onSubmit={(e) => {
          e.preventDefault()
          void ejecutar(async () => {
            await crearCategoria(organizacionId, nombre)
            setNombre('')
          })
        }}
      >
        <label>
          Categoría nueva *
          <input required value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="acciones">
          <button type="submit" disabled={ocupado}>
            Agregar
          </button>
        </div>
      </form>
      {carga.cargando ? (
        <Cargando />
      ) : carga.error ? (
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
      ) : (
        <ul className="lista">
          {carga.datos!.map((c) => (
            <li key={c.id} className={c.activo ? '' : 'inactivo'}>
              <div>
                <strong>{c.nombre}</strong> {!c.activo && <span className="etiqueta apagada">Inactiva</span>}
              </div>
              {!BASICAS.includes(c.codigo ?? '') && (
                <div className="acciones-fila">
                  <button
                    className="secundario"
                    disabled={ocupado}
                    aria-label={`${c.activo ? 'Inactivar' : 'Activar'} ${c.nombre}`}
                    onClick={() => void ejecutar(() => cambiarEstadoCategoria(c.id, !c.activo))}
                  >
                    {c.activo ? 'Inactivar' : 'Activar'}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
