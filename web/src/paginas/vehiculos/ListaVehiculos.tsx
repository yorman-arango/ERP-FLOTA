import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { listarVehiculos, traducirError, TAMANO_PAGINA, type Pagina, type Vehiculo } from '../../lib/datos'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { Paginador } from '../../componentes/Paginador'

type Resultado = { clave: string } & ({ pagina: Pagina<Vehiculo> } | { error: string })

export function ListaVehiculos() {
  const { organizacionActiva } = useSesion()
  const [parametros, setParametros] = useSearchParams()
  const pagina = Math.max(1, Number(parametros.get('pagina')) || 1)
  const orgId = organizacionActiva?.id
  const clave = `${orgId}:${pagina}`
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    if (!orgId) return
    let vigente = true
    listarVehiculos(orgId, pagina)
      .then((p) => vigente && setResultado({ clave, pagina: p }))
      .catch((e) => vigente && setResultado({ clave, error: traducirError(e).message }))
    return () => {
      vigente = false
    }
  }, [orgId, pagina, clave, intento])

  const editable = puedeAdministrar(organizacionActiva)
  const actual = resultado?.clave === clave ? resultado : null

  return (
    <section>
      <div className="titulo-seccion">
        <h1>Vehículos</h1>
        {editable && (
          <Link className="boton" to="/vehiculos/nuevo">
            Nuevo vehículo
          </Link>
        )}
      </div>

      {!actual && <Cargando />}

      {actual && 'error' in actual && (
        <div>
          <p className="error" role="alert">
            {actual.error}
          </p>
          <button onClick={() => setIntento((n) => n + 1)}>Reintentar</button>
        </div>
      )}

      {actual && 'pagina' in actual && (
        <>
          {actual.pagina.total === 0 ? (
            <p className="vacio">
              {editable ? 'Todavía no hay vehículos. Crea el primero con «Nuevo vehículo».' : 'No tienes vehículos asignados.'}
            </p>
          ) : (
            <>
              <ul className="lista">
                {actual.pagina.filas.map((v) => (
                  <li key={v.id} className={v.activo ? '' : 'inactivo'}>
                    <div>
                      <strong className="placa">{v.placa}</strong>
                      {v.movil && <span className="etiqueta">Móvil {v.movil}</span>}
                      {!v.activo && <span className="etiqueta alerta">Inactivo</span>}
                    </div>
                    <div className="detalle">
                      {[v.nombre, v.numero_ruta && `Ruta ${v.numero_ruta}`, v.color].filter(Boolean).join(' · ') || '—'}
                    </div>
                    {editable && (
                      <Link to={`/vehiculos/${v.id}`} className="enlace-editar">
                        Editar
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
              <Paginador
                pagina={pagina}
                tamano={TAMANO_PAGINA}
                total={actual.pagina.total}
                alCambiar={(p) => setParametros({ pagina: String(p) })}
              />
            </>
          )}
        </>
      )}
    </section>
  )
}
