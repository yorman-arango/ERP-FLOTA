import { useState } from 'react'
import { Link } from 'react-router-dom'
import { listarServicios, TAMANO_PAGINA, type ServicioDetalle } from '../../lib/datos'
import { formatearFecha, formatearNumero, formatearPesos } from '../../lib/formato'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'

type Props = { organizacionId: string; filtro: { vehiculoId?: string; tallerId?: string } }

/** Servicios hechos a un bus, por un taller o todos. Para cambiar de filtro, darle otra `key`. */
export function HistorialServicios({ organizacionId, filtro }: Props) {
  const [pagina, setPagina] = useState(1)
  const carga = useCarga(String(pagina), () => listarServicios(organizacionId, filtro, pagina))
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
