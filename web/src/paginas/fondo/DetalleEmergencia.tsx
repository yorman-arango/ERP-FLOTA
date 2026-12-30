import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { anularEmergencia, obtenerEmergencia, traducirError } from '../../lib/datos'
import { formatearFecha, formatearPesos } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ConMotivo } from '../../componentes/ConMotivo'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'

/** Una emergencia: quién la pagó y anularla (/fondo/:id). */
export function DetalleEmergencia() {
  const { id = '' } = useParams()
  const navegar = useNavigate()
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const carga = useCarga(orgId && admin ? `${orgId}:${id}` : null, () => obtenerEmergencia(orgId!, id))

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const e = carga.datos!

  async function anular(motivo: string) {
    setOcupado(true)
    setError(null)
    try {
      await anularEmergencia(id, motivo)
      navegar('/fondo')
    } catch (err) {
      setError(traducirError(err).message)
      setOcupado(false)
    }
  }

  return (
    <section>
      <p>
        <Link to="/fondo">‹ Volver al fondo</Link>
      </p>
      <h1>{e.detalle}</h1>
      <p className="ayuda">{[formatearFecha(e.fecha), e.placa, e.categoria_nombre, e.proveedor_nombre].filter(Boolean).join(' · ')}</p>
      <dl className="totales">
        <div>
          <dt>Puso el fondo</dt>
          <dd>{formatearPesos(e.valor_fondo)}</dd>
        </div>
        <div>
          <dt>Pusiste tú</dt>
          <dd>{formatearPesos(e.valor_propietario)}</dd>
        </div>
        <div>
          <dt>Puso la empresa</dt>
          <dd>{formatearPesos(e.valor_empresa)}</dd>
        </div>
        <div className="total-final">
          <dt>Costó en total</dt>
          <dd>{formatearPesos(e.costo_total)}</dd>
        </div>
      </dl>
      <p>
        <Link to={`/gastos/${e.gasto_id}`}>Ver el gasto del bus</Link>
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <ConMotivo
        titulo="Anular esta emergencia"
        ayuda="La plata vuelve al fondo y el gasto del bus se anula. Si solo hay que corregirla, anúlala y regístrala otra vez."
        boton="Anular emergencia"
        ocupado={ocupado}
        alConfirmar={(motivo) => void anular(motivo)}
      />
    </section>
  )
}
