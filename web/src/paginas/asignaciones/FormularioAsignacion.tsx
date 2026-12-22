import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  actualizarAsignacion,
  crearAsignacion,
  obtenerAsignacion,
  opcionesConductores,
  opcionesVehiculos,
  traducirError,
  type Asignacion,
  type DatosAsignacion,
  type OpcionConductor,
  type OpcionVehiculo,
} from '../../lib/datos'
import { formatearPesos, pesosDesdeTexto } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'

type Opciones = { vehiculos: OpcionVehiculo[]; conductores: OpcionConductor[] }

function aFormulario(a: Asignacion): DatosAsignacion {
  return {
    vehiculo_id: a.vehiculo_id,
    conductor_id: a.conductor_id,
    rol: a.rol,
    fecha_inicio: a.fecha_inicio,
    fecha_fin: a.fecha_fin ?? '',
    motivo_fin: a.motivo_fin ?? '',
    salario_mensual: a.salario_mensual === null ? '' : String(a.salario_mensual),
    comision_por_pasajero: a.comision_por_pasajero === null ? '' : String(a.comision_por_pasajero),
    valor_por_viaje: a.valor_por_viaje === null ? '' : String(a.valor_por_viaje),
    observaciones: a.observaciones ?? '',
  }
}

/** Solo rutas internas: evita que un enlace manipulado mande a otro sitio al guardar. */
function rutaSegura(ruta: string | null): string {
  return ruta && ruta.startsWith('/') && !ruta.startsWith('//') ? ruta : '/asignaciones'
}

/**
 * Crear (/asignaciones/nueva?vehiculo=…&conductor=…) o editar (/asignaciones/:id).
 * Terminar una asignación es ponerle fecha de fin (no se borra).
 */
export function FormularioAsignacion() {
  const { id } = useParams()
  const [parametros] = useSearchParams()
  const { organizacionActiva } = useSesion()
  const orgId = organizacionActiva?.id
  const admin = puedeAdministrar(organizacionActiva)
  const volver = rutaSegura(parametros.get('volver'))

  const carga = useCarga(orgId && admin ? `${orgId}:${id ?? 'nueva'}` : null, async () => {
    const [vehiculos, conductores, asignacion] = await Promise.all([
      opcionesVehiculos(orgId!),
      opcionesConductores(orgId!),
      id ? obtenerAsignacion(id) : Promise.resolve(null),
    ])
    return { opciones: { vehiculos, conductores }, asignacion }
  })

  if (!admin) return <Navigate to="/" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error)
    return (
      <section>
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
        <p>
          <Link to={volver}>Volver</Link>
        </p>
      </section>
    )

  const { opciones, asignacion } = carga.datos!
  const inicial: DatosAsignacion = asignacion
    ? aFormulario(asignacion)
    : {
        vehiculo_id: parametros.get('vehiculo') ?? '',
        conductor_id: parametros.get('conductor') ?? '',
        rol: 'principal',
        fecha_inicio: '',
        fecha_fin: '',
        motivo_fin: '',
        salario_mensual: '',
        comision_por_pasajero: '',
        valor_por_viaje: '',
        observaciones: '',
      }

  return (
    <Editor
      key={id ?? 'nueva'}
      id={id}
      organizacionId={orgId!}
      inicial={inicial}
      opciones={opciones}
      volver={volver}
    />
  )
}

type PropsEditor = {
  id?: string
  organizacionId: string
  inicial: DatosAsignacion
  opciones: Opciones
  volver: string
}

function Editor({ id, organizacionId, inicial, opciones, volver }: PropsEditor) {
  const navegar = useNavigate()
  const [datos, setDatos] = useState(inicial)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function cambiar<K extends keyof DatosAsignacion>(campo: K, valor: DatosAsignacion[K]) {
    setDatos((d) => ({ ...d, [campo]: valor }))
  }

  // Para una asignación nueva solo se ofrecen vehículos y conductores activos;
  // al editar se conserva el elegido aunque hoy esté inactivo.
  const vehiculos = opciones.vehiculos.filter((v) => v.activo || v.id === inicial.vehiculo_id)
  const conductores = opciones.conductores.filter((c) => c.activo || c.id === inicial.conductor_id)

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    try {
      if (id) await actualizarAsignacion(id, organizacionId, datos)
      else await crearAsignacion(organizacionId, datos)
      navegar(volver)
    } catch (err) {
      setError(traducirError(err).message)
      setEnviando(false)
    }
  }

  const salario = pesosDesdeTexto(datos.salario_mensual)
  const comision = pesosDesdeTexto(datos.comision_por_pasajero)
  const viaje = pesosDesdeTexto(datos.valor_por_viaje)

  return (
    <section>
      <h1>{id ? 'Editar asignación' : 'Nueva asignación'}</h1>
      <form className="formulario" onSubmit={(e) => void alEnviar(e)}>
        <label>
          Vehículo *
          <select required value={datos.vehiculo_id} onChange={(e) => cambiar('vehiculo_id', e.target.value)}>
            <option value="">Elige un vehículo…</option>
            {vehiculos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.placa}
                {v.movil ? ` · móvil ${v.movil}` : ''}
                {v.activo ? '' : ' (inactivo)'}
              </option>
            ))}
          </select>
          {vehiculos.length === 0 && (
            <small className="ayuda">
              No hay vehículos activos. <Link to="/vehiculos/nuevo">Crea uno primero</Link>.
            </small>
          )}
        </label>
        <label>
          Conductor *
          <select required value={datos.conductor_id} onChange={(e) => cambiar('conductor_id', e.target.value)}>
            <option value="">Elige un conductor…</option>
            {conductores.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} · C.C. {c.cedula}
                {c.activo ? '' : ' (inactivo)'}
              </option>
            ))}
          </select>
          {conductores.length === 0 && (
            <small className="ayuda">
              No hay conductores activos. <Link to="/conductores/nuevo">Crea uno primero</Link>.
            </small>
          )}
        </label>

        <fieldset className="opciones">
          <legend>Rol en el vehículo *</legend>
          <label className="casilla">
            <input
              type="radio"
              name="rol"
              checked={datos.rol === 'principal'}
              onChange={() => cambiar('rol', 'principal')}
            />
            Principal
          </label>
          <label className="casilla">
            <input
              type="radio"
              name="rol"
              checked={datos.rol === 'secundario'}
              onChange={() => cambiar('rol', 'secundario')}
            />
            Secundario (relevo)
          </label>
          <small className="ayuda">Un vehículo no puede tener dos conductores del mismo rol en las mismas fechas.</small>
        </fieldset>

        <label>
          Fecha de inicio *
          <input
            type="date"
            required
            value={datos.fecha_inicio}
            onChange={(e) => cambiar('fecha_inicio', e.target.value)}
          />
        </label>
        <label>
          Fecha de fin
          <input type="date" value={datos.fecha_fin} onChange={(e) => cambiar('fecha_fin', e.target.value)} />
          <small className="ayuda">Déjala vacía mientras siga manejando. Para terminar la asignación, pon la fecha de fin.</small>
        </label>
        {datos.fecha_fin && (
          <label>
            Motivo del fin
            <textarea rows={2} value={datos.motivo_fin} onChange={(e) => cambiar('motivo_fin', e.target.value)} />
          </label>
        )}

        <label>
          Valor por viaje
          <input
            inputMode="numeric"
            placeholder="0"
            value={datos.valor_por_viaje}
            onChange={(e) => cambiar('valor_por_viaje', e.target.value)}
          />
          {viaje !== null && <small className="ayuda">{formatearPesos(viaje)} por viaje</small>}
          <small className="ayuda">
            Si el valor cambia, termina esta asignación y crea otra con el valor nuevo: así no se alteran los días anteriores.
          </small>
        </label>
        <label>
          Salario mensual
          <input
            inputMode="numeric"
            placeholder="0"
            value={datos.salario_mensual}
            onChange={(e) => cambiar('salario_mensual', e.target.value)}
          />
          {salario !== null && <small className="ayuda">{formatearPesos(salario)}</small>}
        </label>
        <label>
          Comisión por pasajero
          <input
            inputMode="numeric"
            placeholder="0"
            value={datos.comision_por_pasajero}
            onChange={(e) => cambiar('comision_por_pasajero', e.target.value)}
          />
          {comision !== null && <small className="ayuda">{formatearPesos(comision)} por pasajero</small>}
        </label>
        <label>
          Observaciones
          <textarea rows={2} value={datos.observaciones} onChange={(e) => cambiar('observaciones', e.target.value)} />
        </label>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="acciones">
          <button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar'}
          </button>
          <Link to={volver} className="boton secundario">
            Cancelar
          </Link>
        </div>
      </form>
    </section>
  )
}
