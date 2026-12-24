import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import {
  hoyEnOrganizacion,
  listarKm,
  listarProximos,
  listarServicios,
  registrarKm,
  TAMANO_PAGINA,
  traducirError,
  type KmVehiculo,
  type MantenimientoProximo,
  type ServicioDetalle,
} from '../../lib/datos'
import { formatearFecha, formatearNumero, formatearPesos, pesosDesdeTexto } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { CampoNumero } from '../../componentes/CampoNumero'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'

const ESTADOS: Record<MantenimientoProximo['estado'], { nombre: string; clase: string }> = {
  vencido: { nombre: 'Vencido', clase: 'etiqueta peligro' },
  cerca: { nombre: 'Ya casi toca', clase: 'etiqueta alerta' },
  falta_km: { nombre: 'Falta el kilometraje', clase: 'etiqueta apagada' },
  al_dia: { nombre: 'Al día', clase: 'etiqueta exito' },
}

/** Qué mantenimientos tocan, kilometraje de cada bus e historial (/taller?bus=…). */
export function Taller() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [parametros, setParametros] = useSearchParams()
  const carga = useCarga(orgId && admin ? orgId : null, async () => {
    const [proximos, buses, hoy] = await Promise.all([listarProximos(orgId!), listarKm(orgId!), hoyEnOrganizacion(orgId!)])
    return { proximos, buses, hoy }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { proximos, buses, hoy } = carga.datos!
  const bus = buses.find((b) => b.vehiculo_id === parametros.get('bus'))?.vehiculo_id ?? ''

  return (
    <section>
      <div className="titulo-seccion">
        <h1>Taller</h1>
        <Link className="boton" to={bus ? `/taller/nuevo?bus=${bus}` : '/taller/nuevo'}>
          Registrar servicio
        </Link>
      </div>

      <h2>Próximos mantenimientos</h2>
      {proximos.length === 0 ? (
        <p className="vacio">No hay mantenimientos programados. Al registrar un servicio, di cuándo toca el próximo.</p>
      ) : (
        <ul className="lista">
          {proximos.map((p) => (
            <li key={p.servicio_id}>
              <div>
                <span className={ESTADOS[p.estado].clase}>{ESTADOS[p.estado].nombre}</span> <strong>{p.tipo_nombre}</strong> · {p.placa}
              </div>
              <div className="detalle">
                Toca{' '}
                {[
                  p.proximo_km !== null && `a los ${formatearNumero(p.proximo_km)} km`,
                  p.proxima_fecha && `el ${formatearFecha(p.proxima_fecha)}`,
                ]
                  .filter(Boolean)
                  .join(' o ')}
                {p.proximo_km !== null && p.km_actual !== null && ` · va en ${formatearNumero(p.km_actual)} km`}
              </div>
              <Link className="enlace-editar" to={`/taller/${p.servicio_id}`} aria-label={`Ver último servicio de ${p.tipo_nombre} de ${p.placa}`}>
                Ver último
              </Link>
            </li>
          ))}
        </ul>
      )}

      <section className="seccion">
        <h2>Kilometraje</h2>
        <p className="ayuda">Actualízalo de vez en cuando: con él se sabe qué mantenimiento toca por kilómetros.</p>
        {buses.length === 0 ? (
          <p className="vacio">No hay buses activos.</p>
        ) : (
          <ul className="lista">
            {buses.map((b) => (
              <FilaKm key={b.vehiculo_id} bus={b} hoy={hoy} alGuardar={carga.recargar} />
            ))}
          </ul>
        )}
      </section>

      <section className="seccion">
        <h2>Servicios hechos</h2>
        <div className="filtros">
          <label>
            Bus
            <select value={bus} onChange={(e) => setParametros(e.target.value ? { bus: e.target.value } : {})}>
              <option value="">Todos</option>
              {buses.map((b) => (
                <option key={b.vehiculo_id} value={b.vehiculo_id}>
                  {b.placa}
                  {b.movil ? ` · móvil ${b.movil}` : ''}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Historial key={`${orgId}:${bus}`} organizacionId={orgId!} vehiculoId={bus || null} />
      </section>
    </section>
  )
}

function FilaKm({ bus, hoy, alGuardar }: { bus: KmVehiculo; hoy: string; alGuardar: () => void }) {
  const [km, setKm] = useState('')
  const [fecha, setFecha] = useState(hoy)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function guardar() {
    const numero = pesosDesdeTexto(km)
    if (numero === null) {
      setError('Escribe el kilometraje solo con números.')
      return
    }
    setOcupado(true)
    setError(null)
    try {
      await registrarKm(bus.vehiculo_id, fecha, numero)
      alGuardar()
    } catch (e) {
      setError(traducirError(e).message)
      setOcupado(false)
    }
  }

  return (
    <li>
      <div>
        <strong className="placa">{bus.placa}</strong>
        {bus.movil && `móvil ${bus.movil}`}
      </div>
      <div className="detalle">
        {bus.km === null ? 'Sin kilometraje' : `${formatearNumero(bus.km)} km · al ${formatearFecha(bus.fecha_km)}`}
      </div>
      <div className="acciones-fila">
        <details className="plegable">
          <summary aria-label={`Actualizar kilometraje de ${bus.placa}`}>Actualizar</summary>
          <form
            className="formulario"
            onSubmit={(e) => {
              e.preventDefault()
              void guardar()
            }}
          >
            <CampoNumero etiqueta="Kilometraje *" unidad="km" requerido valor={km} alCambiar={setKm} />
            <label>
              Fecha *
              <input type="date" required max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
              <small className="ayuda">Si ya escribiste uno ese día, este lo reemplaza.</small>
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="acciones">
              <button type="submit" disabled={ocupado}>
                {ocupado ? 'Guardando…' : 'Guardar kilometraje'}
              </button>
            </div>
          </form>
        </details>
      </div>
    </li>
  )
}

function Historial({ organizacionId, vehiculoId }: { organizacionId: string; vehiculoId: string | null }) {
  const [pagina, setPagina] = useState(1)
  const carga = useCarga(String(pagina), () => listarServicios(organizacionId, vehiculoId, pagina))
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { filas, total } = carga.datos!
  if (total === 0) return <p className="vacio">Todavía no hay servicios registrados.</p>
  return (
    <>
      <ul className="lista">
        {filas.map((s) => (
          <li key={s.id}>
            <div>
              <strong>{s.placa}</strong> · {s.tipo_nombre}
              {s.trabajo ? `: ${s.trabajo}` : ''}
            </div>
            <div className="valor">{s.costo === null ? 'Sin costo' : formatearPesos(s.costo)}</div>
            <div className="detalle">{detalle(s)}</div>
            <Link className="enlace-editar" to={`/taller/${s.id}`} aria-label={`Abrir ${s.tipo_nombre} de ${s.placa} del ${formatearFecha(s.fecha_servicio)}`}>
              Abrir
            </Link>
          </li>
        ))}
      </ul>
      {total > TAMANO_PAGINA && <Paginador pagina={pagina} tamano={TAMANO_PAGINA} total={total} alCambiar={setPagina} />}
    </>
  )
}

function detalle(s: ServicioDetalle): string {
  return [
    formatearFecha(s.fecha_servicio),
    s.km !== null && `${formatearNumero(s.km)} km`,
    s.proveedor_nombre,
    s.costo_origen === 'recibo' && 'del recibo',
    s.costo_compartido && 'mismo gasto que otro trabajo',
  ]
    .filter(Boolean)
    .join(' · ')
}
