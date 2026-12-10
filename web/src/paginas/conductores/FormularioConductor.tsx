import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  actualizarConductor,
  crearConductor,
  obtenerConductor,
  traducirError,
  type Conductor,
  type DatosConductor,
} from '../../lib/datos'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'
import { TablaAsignaciones } from '../asignaciones/TablaAsignaciones'

const VACIO: DatosConductor = {
  nombre: '',
  cedula: '',
  telefono: '',
  fecha_ingreso: '',
  eps: '',
  arl: '',
  caja_compensacion: '',
  activo: true,
  motivo_inactivacion: '',
}

function aFormulario(c: Conductor): DatosConductor {
  return {
    nombre: c.nombre,
    cedula: c.cedula,
    telefono: c.telefono ?? '',
    fecha_ingreso: c.fecha_ingreso ?? '',
    eps: c.eps ?? '',
    arl: c.arl ?? '',
    caja_compensacion: c.caja_compensacion ?? '',
    activo: c.activo,
    motivo_inactivacion: c.motivo_inactivacion ?? '',
  }
}

/** Crear (/conductores/nuevo) o ver y editar (/conductores/:id), con sus asignaciones. */
export function FormularioConductor() {
  const { id } = useParams()
  const { organizacionActiva } = useSesion()

  if (!puedeAdministrar(organizacionActiva)) return <Navigate to="/" replace />
  if (id === undefined) return <Editor organizacionId={organizacionActiva!.id} inicial={VACIO} />
  return <CargarYEditar id={id} organizacionId={organizacionActiva!.id} />
}

function CargarYEditar({ id, organizacionId }: { id: string; organizacionId: string }) {
  const carga = useCarga(id, () => obtenerConductor(id))

  if (carga.cargando) return <Cargando />
  if (carga.error)
    return (
      <section>
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
        <p>
          <Link to="/conductores">Volver a conductores</Link>
        </p>
      </section>
    )
  return (
    <>
      <Editor key={id} id={id} organizacionId={organizacionId} inicial={aFormulario(carga.datos!)} />
      <section className="seccion">
        <div className="titulo-seccion">
          <h2>Asignaciones</h2>
          <Link
            className="boton secundario"
            to={`/asignaciones/nueva?conductor=${id}&volver=${encodeURIComponent(`/conductores/${id}`)}`}
          >
            Asignar a un vehículo
          </Link>
        </div>
        <TablaAsignaciones
          organizacionId={organizacionId}
          filtro={{ conductorId: id }}
          mostrar="vehiculo"
          volver={`/conductores/${id}`}
        />
      </section>
    </>
  )
}

function Editor({ id, organizacionId, inicial }: { id?: string; organizacionId: string; inicial: DatosConductor }) {
  const navegar = useNavigate()
  const [datos, setDatos] = useState(inicial)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function cambiar<K extends keyof DatosConductor>(campo: K, valor: DatosConductor[K]) {
    setDatos((d) => ({ ...d, [campo]: valor }))
  }

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    try {
      if (id) {
        await actualizarConductor(id, datos)
        navegar('/conductores')
      } else {
        const creado = await crearConductor(organizacionId, datos)
        // Al crear, se queda en la ficha para poder asignarlo de una vez a un vehículo.
        navegar(`/conductores/${creado.id}`, { replace: true })
      }
    } catch (err) {
      setError(traducirError(err).message)
      setEnviando(false)
    }
  }

  return (
    <section>
      <h1>{id ? inicial.nombre : 'Nuevo conductor'}</h1>
      <form className="formulario" onSubmit={(e) => void alEnviar(e)}>
        <label>
          Nombre completo *
          <input required autoComplete="off" value={datos.nombre} onChange={(e) => cambiar('nombre', e.target.value)} />
        </label>
        <label>
          Cédula *
          <input
            required
            inputMode="numeric"
            autoComplete="off"
            value={datos.cedula}
            onChange={(e) => cambiar('cedula', e.target.value)}
          />
          <small className="ayuda">Se guarda sin puntos ni espacios.</small>
        </label>
        <label>
          Teléfono
          <input type="tel" autoComplete="off" value={datos.telefono} onChange={(e) => cambiar('telefono', e.target.value)} />
        </label>
        <label>
          Fecha de ingreso
          <input type="date" value={datos.fecha_ingreso} onChange={(e) => cambiar('fecha_ingreso', e.target.value)} />
        </label>
        <label>
          EPS
          <input value={datos.eps} onChange={(e) => cambiar('eps', e.target.value)} />
        </label>
        <label>
          ARL
          <input value={datos.arl} onChange={(e) => cambiar('arl', e.target.value)} />
        </label>
        <label>
          Caja de compensación
          <input value={datos.caja_compensacion} onChange={(e) => cambiar('caja_compensacion', e.target.value)} />
        </label>
        <label className="casilla">
          <input type="checkbox" checked={datos.activo} onChange={(e) => cambiar('activo', e.target.checked)} />
          Conductor activo
        </label>
        {!datos.activo && (
          <label>
            Motivo de inactivación *
            <textarea
              rows={2}
              value={datos.motivo_inactivacion}
              onChange={(e) => cambiar('motivo_inactivacion', e.target.value)}
            />
          </label>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="acciones">
          <button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar'}
          </button>
          <Link to="/conductores" className="boton secundario">
            {id ? 'Volver' : 'Cancelar'}
          </Link>
        </div>
      </form>
    </section>
  )
}
