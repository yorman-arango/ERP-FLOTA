import { useState } from 'react'
import { Link } from 'react-router-dom'
import { listarAsignaciones, TAMANO_PAGINA, type EstadoAsignacion, type FiltroAsignaciones } from '../../lib/datos'
import { formatearFecha, formatearPesos } from '../../lib/formato'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'

const ETIQUETA_ESTADO: Record<EstadoAsignacion, { texto: string; clase: string }> = {
  vigente: { texto: 'Vigente', clase: 'exito' },
  programada: { texto: 'Programada', clase: '' },
  terminada: { texto: 'Terminada', clase: 'apagada' },
}

type Props = {
  organizacionId: string
  filtro: FiltroAsignaciones
  /** Qué mostrar como título de cada fila: el vehículo, el conductor o ambos. */
  mostrar: 'vehiculo' | 'conductor' | 'ambos'
  /** Ruta a la que vuelve el formulario al guardar. */
  volver: string
  /** Página controlada desde fuera (p. ej. por la URL). Si no se da, la tabla la maneja sola. */
  pagina?: number
  alCambiarPagina?: (pagina: number) => void
}

/** Lista paginada de asignaciones. El estado (vigente/programada/terminada) lo calcula la base. */
export function TablaAsignaciones({ organizacionId, filtro, mostrar, volver, pagina, alCambiarPagina }: Props) {
  const [paginaPropia, setPaginaPropia] = useState(1)
  const paginaActual = pagina ?? paginaPropia
  const cambiarPagina = alCambiarPagina ?? setPaginaPropia
  const clave = `${organizacionId}:${filtro.vehiculoId ?? ''}:${filtro.conductorId ?? ''}:${paginaActual}`
  const carga = useCarga(clave, () => listarAsignaciones(organizacionId, filtro, paginaActual))

  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const datos = carga.datos!

  if (datos.total === 0) return <p className="vacio">Sin asignaciones.</p>

  return (
    <>
      <ul className="lista">
        {datos.filas.map((a) => {
          const estado = ETIQUETA_ESTADO[a.estado]
          const vehiculo = `${a.placa}${a.movil ? ` (móvil ${a.movil})` : ''}`
          const titulo =
            mostrar === 'vehiculo' ? vehiculo : mostrar === 'conductor' ? a.conductor_nombre : `${vehiculo} · ${a.conductor_nombre}`
          const dinero = [
            a.valor_por_viaje !== null && `${formatearPesos(a.valor_por_viaje)} por viaje`,
            a.salario_mensual !== null && `Salario ${formatearPesos(a.salario_mensual)}`,
            a.comision_por_pasajero !== null && `Comisión ${formatearPesos(a.comision_por_pasajero)} por pasajero`,
          ].filter(Boolean)
          return (
            <li key={a.id} className={a.estado === 'terminada' ? 'inactivo' : ''}>
              <div>
                <strong>{titulo}</strong>
                <span className={`etiqueta ${estado.clase}`}>{estado.texto}</span>
                <span className="etiqueta">{a.rol === 'principal' ? 'Principal' : 'Secundario'}</span>
              </div>
              <div className="detalle">
                {formatearFecha(a.fecha_inicio)} – {a.fecha_fin ? formatearFecha(a.fecha_fin) : 'sin fecha de fin'}
                {dinero.length > 0 && <> · {dinero.join(' · ')}</>}
              </div>
              <Link to={`/asignaciones/${a.id}?volver=${encodeURIComponent(volver)}`} className="enlace-editar">
                Editar
              </Link>
            </li>
          )
        })}
      </ul>
      {datos.total > TAMANO_PAGINA && (
        <Paginador pagina={paginaActual} tamano={TAMANO_PAGINA} total={datos.total} alCambiar={cambiarPagina} />
      )}
    </>
  )
}
