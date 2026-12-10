import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { TablaAsignaciones } from './TablaAsignaciones'

export function ListaAsignaciones() {
  const { organizacionActiva } = useSesion()
  const [parametros, setParametros] = useSearchParams()
  const pagina = Math.max(1, Number(parametros.get('pagina')) || 1)

  if (!puedeAdministrar(organizacionActiva)) return <Navigate to="/" replace />

  return (
    <section>
      <div className="titulo-seccion">
        <h1>Asignaciones</h1>
        <Link className="boton" to="/asignaciones/nueva">
          Nueva asignación
        </Link>
      </div>
      <p className="ayuda">Quién maneja cada bus, desde cuándo y con qué salario o comisión.</p>
      <TablaAsignaciones
        organizacionId={organizacionActiva!.id}
        filtro={{}}
        mostrar="ambos"
        volver="/asignaciones"
        pagina={pagina}
        alCambiarPagina={(p) => setParametros({ pagina: String(p) })}
      />
    </section>
  )
}
