import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  actualizarVehiculo,
  crearVehiculo,
  obtenerVehiculo,
  traducirError,
  type DatosVehiculo,
  type Vehiculo,
} from '../../lib/datos'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { TablaAsignaciones } from '../asignaciones/TablaAsignaciones'

const VACIO: DatosVehiculo = {
  placa: '',
  movil: '',
  nombre: '',
  numero_ruta: '',
  color: '',
  activo: true,
  motivo_inactivacion: '',
}

function aFormulario(v: Vehiculo): DatosVehiculo {
  return {
    placa: v.placa,
    movil: v.movil ?? '',
    nombre: v.nombre ?? '',
    numero_ruta: v.numero_ruta ?? '',
    color: v.color ?? '',
    activo: v.activo,
    motivo_inactivacion: v.motivo_inactivacion ?? '',
  }
}

/** Crear (/vehiculos/nuevo) o editar (/vehiculos/:id). Las reglas las valida la base; aquí se muestran sus mensajes. */
export function FormularioVehiculo() {
  const { id } = useParams()
  const { organizacionActiva } = useSesion()
  const esNuevo = id === undefined

  if (!puedeAdministrar(organizacionActiva)) return <Navigate to="/vehiculos" replace />
  if (esNuevo) return <Editor organizacionId={organizacionActiva!.id} inicial={VACIO} />
  return <CargarYEditar id={id} organizacionId={organizacionActiva!.id} />
}

function CargarYEditar({ id, organizacionId }: { id: string; organizacionId: string }) {
  const [estado, setEstado] = useState<{ id: string; vehiculo?: Vehiculo; error?: string } | null>(null)

  useEffect(() => {
    let vigente = true
    obtenerVehiculo(id)
      .then((vehiculo) => vigente && setEstado({ id, vehiculo }))
      .catch((e) => vigente && setEstado({ id, error: traducirError(e).message }))
    return () => {
      vigente = false
    }
  }, [id])

  if (!estado || estado.id !== id) return <Cargando />
  if (estado.error)
    return (
      <section>
        <p className="error" role="alert">
          {estado.error}
        </p>
        <Link to="/vehiculos">Volver a vehículos</Link>
      </section>
    )
  return (
    <>
      <Editor key={id} id={id} organizacionId={organizacionId} inicial={aFormulario(estado.vehiculo!)} />
      <section className="seccion">
        <div className="titulo-seccion">
          <h2>Conductores</h2>
          <Link
            className="boton secundario"
            to={`/asignaciones/nueva?vehiculo=${id}&volver=${encodeURIComponent(`/vehiculos/${id}`)}`}
          >
            Asignar conductor
          </Link>
        </div>
        <TablaAsignaciones
          organizacionId={organizacionId}
          filtro={{ vehiculoId: id }}
          mostrar="conductor"
          volver={`/vehiculos/${id}`}
        />
      </section>
    </>
  )
}

function Editor({ id, organizacionId, inicial }: { id?: string; organizacionId: string; inicial: DatosVehiculo }) {
  const navegar = useNavigate()
  const [datos, setDatos] = useState(inicial)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function cambiar<K extends keyof DatosVehiculo>(campo: K, valor: DatosVehiculo[K]) {
    setDatos((d) => ({ ...d, [campo]: valor }))
  }

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    try {
      if (id) await actualizarVehiculo(id, datos)
      else await crearVehiculo(organizacionId, datos)
      navegar('/vehiculos')
    } catch (err) {
      setError(traducirError(err).message)
      setEnviando(false)
    }
  }

  return (
    <section>
      <h1>{id ? `Editar vehículo ${inicial.placa}` : 'Nuevo vehículo'}</h1>
      <form className="formulario" onSubmit={(e) => void alEnviar(e)}>
        <label>
          Placa *
          <input
            required
            autoCapitalize="characters"
            placeholder="ABC123"
            value={datos.placa}
            onChange={(e) => cambiar('placa', e.target.value)}
          />
          <small className="ayuda">Se guarda en mayúsculas y sin espacios ni guiones.</small>
        </label>
        <label>
          Móvil
          <input inputMode="numeric" value={datos.movil} onChange={(e) => cambiar('movil', e.target.value)} />
        </label>
        <label>
          Nombre
          <input value={datos.nombre} onChange={(e) => cambiar('nombre', e.target.value)} />
        </label>
        <label>
          Número de ruta
          <input value={datos.numero_ruta} onChange={(e) => cambiar('numero_ruta', e.target.value)} />
        </label>
        <label>
          Color
          <input value={datos.color} onChange={(e) => cambiar('color', e.target.value)} />
        </label>
        <label className="casilla">
          <input type="checkbox" checked={datos.activo} onChange={(e) => cambiar('activo', e.target.checked)} />
          Vehículo activo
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
          <Link to="/vehiculos" className="boton secundario">
            Cancelar
          </Link>
        </div>
      </form>
    </section>
  )
}
