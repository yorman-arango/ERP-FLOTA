import { Link, Navigate } from 'react-router-dom'
import { listarSaldos, type SaldoPorRecoger } from '../../lib/datos'
import { formatearFecha, formatearPesos } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'

/** Cuánto queda por recoger de cada bus (/recogidas). */
export function Recogidas() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const carga = useCarga(orgId && admin ? orgId : null, () => listarSaldos(orgId!))

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const saldos = carga.datos!

  return (
    <section>
      <h1>Recogidas</h1>
      <p className="ayuda">El neto de los recibos, menos lo que separaste para anticipos y fondo y lo que ya recogiste.</p>
      {saldos.length === 0 ? (
        <p className="vacio">
          Todavía no hay buses. <Link to="/vehiculos/nuevo">Crea el primero</Link>.
        </p>
      ) : (
        <ul className="lista">
          {saldos.map((s) => (
            <li key={s.vehiculo_id} className={s.activo ? '' : 'inactivo'}>
              <div>
                <strong className="placa">{s.placa}</strong>
                {s.movil && `móvil ${s.movil}`}
              </div>
              {s.saldo !== null && <div className="valor">{formatearPesos(s.saldo)}</div>}
              <div className="detalle">{detalle(s)}</div>
              <Link className="enlace-editar" to={`/recogidas/${s.vehiculo_id}`} aria-label={`Abrir recogidas de ${s.placa}`}>
                Abrir
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function detalle(s: SaldoPorRecoger): string {
  if (s.saldo === null) return 'Falta indicar desde cuándo contar'
  return s.ultima_recogida ? `Por recoger · última recogida ${formatearFecha(s.ultima_recogida)}` : 'Por recoger · sin recogidas'
}
