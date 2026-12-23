import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { listarPrestamos, resumenPrestamos, TAMANO_PAGINA, type FiltroPrestamos } from '../../lib/datos'
import { formatearFecha, formatearPesos } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'
import { ESTADOS_PRESTAMO } from './estado'

const VISTAS: Record<FiltroPrestamos, { nombre: string; vacio: string }> = {
  debe: { nombre: 'Los que se deben', vacio: 'Nadie debe nada.' },
  pagado: { nombre: 'Los pagados', vacio: 'Todavía no hay préstamos pagados.' },
  todos: { nombre: 'Todos', vacio: 'Todavía no hay préstamos.' },
}

/** Quién debe y cuánto (/prestamos?ver=debe|pagado|todos). */
export function Prestamos() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [parametros, setParametros] = useSearchParams()
  const resumen = useCarga(orgId && admin ? orgId : null, () => resumenPrestamos(orgId!))
  const pedida = parametros.get('ver')
  const vista: FiltroPrestamos = pedida && pedida in VISTAS ? (pedida as FiltroPrestamos) : 'debe'

  if (!admin) return <Navigate to="/vehiculos" replace />

  return (
    <section>
      <div className="titulo-seccion">
        <h1>Préstamos</h1>
        <Link className="boton" to="/prestamos/nuevo">
          Registrar préstamo
        </Link>
      </div>
      {resumen.cargando ? (
        <Cargando />
      ) : resumen.error ? (
        <ErrorConReintento mensaje={resumen.error} alReintentar={resumen.recargar} />
      ) : (
        <dl className="totales">
          <div className="total-final">
            <dt>Total por cobrar</dt>
            <dd>{formatearPesos(resumen.datos!.total)}</dd>
          </div>
        </dl>
      )}
      <p className="ayuda">
        Un préstamo no es un gasto: no baja lo que dejó el bus. Si se anotó en un recibo, márcalo desde ese recibo.
      </p>
      <div className="filtros seccion">
        <label>
          Ver
          <select value={vista} onChange={(e) => setParametros({ ver: e.target.value })}>
            {Object.entries(VISTAS).map(([clave, v]) => (
              <option key={clave} value={clave}>
                {v.nombre}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Listado key={`${orgId}:${vista}`} organizacionId={orgId!} vista={vista} />
    </section>
  )
}

function Listado({ organizacionId, vista }: { organizacionId: string; vista: FiltroPrestamos }) {
  const [pagina, setPagina] = useState(1)
  const carga = useCarga(String(pagina), () => listarPrestamos(organizacionId, vista, pagina))
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { filas, total } = carga.datos!
  if (total === 0) return <p className="vacio">{VISTAS[vista].vacio}</p>
  return (
    <>
      <ul className="lista">
        {filas.map((p) => (
          <li key={p.id}>
            <div>
              <strong>{p.deudor}</strong> · {formatearPesos(p.estado === 'debe' ? p.saldo : p.entregado)}{' '}
              <span className={ESTADOS_PRESTAMO[p.estado].clase}>{ESTADOS_PRESTAMO[p.estado].nombre}</span>
            </div>
            <div className="detalle">
              {[
                p.detalle,
                p.abonado > 0 && p.saldo > 0 && `de ${formatearPesos(p.entregado)}`,
                p.ultimo && `último movimiento ${formatearFecha(p.ultimo)}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
            <Link className="enlace-editar" to={`/prestamos/${p.id}`} aria-label={`Abrir préstamo de ${p.deudor}`}>
              Abrir
            </Link>
          </li>
        ))}
      </ul>
      {total > TAMANO_PAGINA && <Paginador pagina={pagina} tamano={TAMANO_PAGINA} total={total} alCambiar={setPagina} />}
    </>
  )
}
