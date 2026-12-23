import { useState } from 'react'
import { guardarTipoDocumento, listarTiposDocumento, traducirError, type DatosTipoDocumento, type TipoDocumento } from '../../lib/datos'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'

export function SeccionTiposDocumento({ organizacionId }: { organizacionId: string }) {
  const [abierto, setAbierto] = useState<TipoDocumento | 'nuevo' | null>(null)
  const carga = useCarga(organizacionId, () => listarTiposDocumento(organizacionId))

  return (
    <section className="seccion">
      <div className="titulo-seccion">
        <h2>Tipos de documento</h2>
        {!abierto && (
          <button className="secundario" onClick={() => setAbierto('nuevo')}>
            Agregar documento
          </button>
        )}
      </div>
      <p className="ayuda">Los obligatorios aparecen como «Falta» en cada bus o conductor hasta que los registres.</p>
      {abierto && (
        <Formulario
          key={abierto === 'nuevo' ? 'nuevo' : abierto.id}
          organizacionId={organizacionId}
          tipo={abierto === 'nuevo' ? null : abierto}
          alCerrar={() => setAbierto(null)}
          alTerminar={() => {
            setAbierto(null)
            carga.recargar()
          }}
        />
      )}
      {carga.cargando ? (
        <Cargando />
      ) : carga.error ? (
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
      ) : (
        <ul className="lista">
          {carga.datos!.map((t) => (
            <li key={t.id} className={t.activo ? '' : 'inactivo'}>
              <div>
                <strong>{t.nombre}</strong> {!t.activo && <span className="etiqueta apagada">Inactivo</span>}
              </div>
              <div className="detalle">
                {t.aplica_a === 'vehiculo' ? 'De cada bus' : 'De cada conductor'} · {t.obligatorio ? 'obligatorio' : 'opcional'}
              </div>
              <div className="acciones-fila">
                <button className="secundario" aria-label={`Editar ${t.nombre}`} onClick={() => setAbierto(t)}>
                  Editar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

type PropsFormulario = { organizacionId: string; tipo: TipoDocumento | null; alCerrar: () => void; alTerminar: () => void }

function Formulario({ organizacionId, tipo, alCerrar, alTerminar }: PropsFormulario) {
  const [f, setF] = useState<DatosTipoDocumento>({
    nombre: tipo?.nombre ?? '',
    aplica_a: tipo?.aplica_a ?? 'vehiculo',
    obligatorio: tipo?.obligatorio ?? true,
    activo: tipo?.activo ?? true,
  })
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function guardar() {
    setOcupado(true)
    setError(null)
    try {
      await guardarTipoDocumento(organizacionId, f, tipo?.id)
      alTerminar()
    } catch (e) {
      setError(traducirError(e).message)
      setOcupado(false)
    }
  }

  return (
    <form
      className="formulario formulario-seccion"
      onSubmit={(e) => {
        e.preventDefault()
        void guardar()
      }}
    >
      <label>
        Nombre *
        <input required value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
      </label>
      <label>
        De quién es *
        <select
          disabled={tipo !== null}
          value={f.aplica_a}
          onChange={(e) => setF({ ...f, aplica_a: e.target.value === 'conductor' ? 'conductor' : 'vehiculo' })}
        >
          <option value="vehiculo">De cada bus</option>
          <option value="conductor">De cada conductor</option>
        </select>
      </label>
      <label className="casilla">
        <input type="checkbox" checked={f.obligatorio} onChange={(e) => setF({ ...f, obligatorio: e.target.checked })} />
        Obligatorio
      </label>
      {tipo && (
        <label className="casilla">
          <input type="checkbox" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} />
          Activo
        </label>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="acciones">
        <button type="submit" disabled={ocupado}>
          {ocupado ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" className="secundario" onClick={alCerrar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
