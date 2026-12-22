import { useState, type FormEvent } from 'react'
import {
  cambiarCategoriaConcepto,
  cambiarEstadoConcepto,
  crearConcepto,
  listarCategorias,
  listarConceptos,
  traducirError,
  type SentidoConcepto,
} from '../../lib/datos'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'

/** Sueldo y alistada los usa siempre el recibo: la base no deja inactivarlos. */
const BASICOS = ['sueldo', 'alistada']

/** `version` cambia cuando se editan las categorías, para volver a leerlas. */
export function SeccionConceptos({ organizacionId, version }: { organizacionId: string; version: number }) {
  const carga = useCarga(`${organizacionId}:${version}`, async () => {
    const [conceptos, categorias] = await Promise.all([listarConceptos(organizacionId), listarCategorias(organizacionId)])
    return { conceptos, categorias }
  })
  const [nombre, setNombre] = useState('')
  const [sentido, setSentido] = useState<SentidoConcepto>('descuento')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      carga.recargar()
    } catch (err) {
      setError(traducirError(err).message)
    } finally {
      setOcupado(false)
    }
  }

  function alEnviar(e: FormEvent) {
    e.preventDefault()
    void ejecutar(async () => {
      await crearConcepto(organizacionId, nombre, sentido)
      setNombre('')
      setSentido('descuento')
    })
  }

  return (
    <section className="seccion">
      <h2>Conceptos de los recibos</h2>
      <p className="ayuda">Lo que puede traer un recibo además del ACPM, que se registra aparte. La categoría dice dónde se suman en los gastos del mes.</p>
      <form className="formulario formulario-seccion" onSubmit={alEnviar}>
        <label>
          Concepto nuevo *
          <input required value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label>
          Efecto en el neto
          <select value={sentido} onChange={(e) => setSentido(e.target.value as SentidoConcepto)}>
            <option value="descuento">Resta</option>
            <option value="adicion">Suma</option>
          </select>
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
          {carga.datos!.conceptos.map((c) => (
            <li key={c.id} className={c.activo ? '' : 'inactivo'}>
              <div>
                <strong>{c.nombre}</strong>{' '}
                <span className="etiqueta">{c.sentido === 'descuento' ? 'Resta' : 'Suma'}</span>
                {!c.activo && <span className="etiqueta apagada">Inactivo</span>}
              </div>
              <div className="acciones-fila">
                {c.sentido === 'descuento' && (
                  <select
                    aria-label={`Categoría de ${c.nombre}`}
                    disabled={ocupado}
                    value={c.categoria_id}
                    onChange={(e) => void ejecutar(() => cambiarCategoriaConcepto(c.id, e.target.value))}
                  >
                    {carga
                      .datos!.categorias.filter((k) => k.id === c.categoria_id || (k.activo && k.codigo !== 'acpm'))
                      .map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.nombre}
                        </option>
                      ))}
                  </select>
                )}
                {!BASICOS.includes(c.codigo ?? '') && (
                  <button
                    className="secundario"
                    disabled={ocupado}
                    aria-label={`${c.activo ? 'Inactivar' : 'Activar'} ${c.nombre}`}
                    onClick={() => void ejecutar(() => cambiarEstadoConcepto(c.id, !c.activo))}
                  >
                    {c.activo ? 'Inactivar' : 'Activar'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
