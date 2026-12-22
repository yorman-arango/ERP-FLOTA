import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { listarConductores, TAMANO_PAGINA } from '../../lib/datos'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'

export function ListaConductores() {
  const { organizacionActiva } = useSesion()
  const [parametros, setParametros] = useSearchParams()
  const pagina = Math.max(1, Number(parametros.get('pagina')) || 1)
  const orgId = organizacionActiva?.id
  const admin = puedeAdministrar(organizacionActiva)
  const carga = useCarga(orgId && admin ? `${orgId}:${pagina}` : null, () => listarConductores(orgId!, pagina))

  if (!admin) return <Navigate to="/" replace />

  return (
    <section>
      <div className="titulo-seccion">
        <h1>Conductores</h1>
        <Link className="boton" to="/conductores/nuevo">
          Nuevo conductor
        </Link>
      </div>

      {carga.cargando && <Cargando />}
      {carga.error && <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />}

      {carga.datos &&
        (carga.datos.total === 0 ? (
          <p className="vacio">Todavía no hay conductores. Crea el primero con «Nuevo conductor».</p>
        ) : (
          <>
            <ul className="lista">
              {carga.datos.filas.map((c) => (
                <li key={c.id} className={c.activo ? '' : 'inactivo'}>
                  <div>
                    <strong>{c.nombre}</strong>
                    {!c.activo && <span className="etiqueta alerta">Inactivo</span>}
                  </div>
                  <div className="detalle">
                    C.C. {c.cedula}
                    {c.telefono && ` · Tel. ${c.telefono}`}
                  </div>
                  <Link to={`/conductores/${c.id}`} className="enlace-editar">
                    Ver
                  </Link>
                </li>
              ))}
            </ul>
            <Paginador
              pagina={pagina}
              tamano={TAMANO_PAGINA}
              total={carga.datos.total}
              alCambiar={(p) => setParametros({ pagina: String(p) })}
            />
          </>
        ))}
    </section>
  )
}
