import { useState } from 'react'
import { guardarTipo, listarTipos, traducirError, type TipoMantenimiento } from '../../lib/datos'
import { formatearNumero, pesosDesdeTexto } from '../../lib/formato'
import { CampoNumero } from '../../componentes/CampoNumero'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'

export function SeccionTipos({ organizacionId }: { organizacionId: string }) {
  const [abierto, setAbierto] = useState<TipoMantenimiento | 'nuevo' | null>(null)
  const carga = useCarga(organizacionId, () => listarTipos(organizacionId))

  return (
    <section className="seccion">
      <div className="titulo-seccion">
        <h2>Tipos de mantenimiento</h2>
        {!abierto && (
          <button className="secundario" onClick={() => setAbierto('nuevo')}>
            Agregar tipo
          </button>
        )}
      </div>
      <p className="ayuda">Di cada cuánto toca cada uno y la app propone el próximo al registrar un servicio.</p>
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
              <div className="detalle">{frecuencia(t)}</div>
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

function frecuencia(t: TipoMantenimiento): string {
  const partes = [t.cada_km && `${formatearNumero(t.cada_km)} km`, t.cada_dias && `${formatearNumero(t.cada_dias)} días`].filter(Boolean)
  return partes.length ? `Cada ${partes.join(' o ')}` : 'Sin frecuencia'
}

type PropsFormulario = { organizacionId: string; tipo: TipoMantenimiento | null; alCerrar: () => void; alTerminar: () => void }

function Formulario({ organizacionId, tipo, alCerrar, alTerminar }: PropsFormulario) {
  const [nombre, setNombre] = useState(tipo?.nombre ?? '')
  const [km, setKm] = useState(tipo?.cada_km ? String(tipo.cada_km) : '')
  const [dias, setDias] = useState(tipo?.cada_dias ? String(tipo.cada_dias) : '')
  const [activo, setActivo] = useState(tipo?.activo ?? true)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function guardar() {
    const cadaKm = km.trim() ? pesosDesdeTexto(km) : null
    const cadaDias = dias.trim() ? pesosDesdeTexto(dias) : null
    if ((km.trim() && cadaKm === null) || (dias.trim() && cadaDias === null)) {
      setError('Escribe la frecuencia solo con números.')
      return
    }
    setOcupado(true)
    setError(null)
    try {
      await guardarTipo(organizacionId, { nombre, cada_km: cadaKm, cada_dias: cadaDias, activo }, tipo?.id)
      alTerminar()
    } catch (err) {
      setError(traducirError(err).message)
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
        <input required value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </label>
      <CampoNumero etiqueta="Cada cuántos kilómetros" unidad="km" valor={km} alCambiar={setKm} ayuda="Vacío si no va por kilómetros." />
      <CampoNumero etiqueta="Cada cuántos días" unidad="días" valor={dias} alCambiar={setDias} ayuda="Vacío si no va por tiempo." />
      {tipo && (
        <label className="casilla">
          <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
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
