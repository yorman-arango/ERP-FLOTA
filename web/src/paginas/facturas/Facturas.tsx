import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import {
  deudasSinFactura,
  listarFacturas,
  resumenDeudas,
  TAMANO_PAGINA,
  type FacturaDetalle,
  type FiltroFacturas,
  type GastoDetalle,
} from '../../lib/datos'
import { formatearFecha, formatearPesos } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'
import { ESTADOS, nombreFactura } from './estado'

type Vista = FiltroFacturas | 'sin_factura'
const VISTAS: Record<Vista, { nombre: string; vacio: string }> = {
  por_pagar: { nombre: 'Facturas por pagar', vacio: 'No hay facturas por pagar.' },
  sin_factura: { nombre: 'Gastos que se deben sin factura', vacio: 'No se debe ningún gasto sin factura.' },
  pagadas: { nombre: 'Facturas pagadas', vacio: 'Todavía no hay facturas pagadas.' },
  todas: { nombre: 'Todas las facturas', vacio: 'Todavía no hay facturas.' },
}

/** Qué se debe y a quién (/facturas?ver=por_pagar|sin_factura|pagadas|todas). */
export function Facturas() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [parametros, setParametros] = useSearchParams()
  const resumen = useCarga(orgId && admin ? orgId : null, () => resumenDeudas(orgId!))
  const pedida = parametros.get('ver')
  const vista: Vista = pedida && pedida in VISTAS ? (pedida as Vista) : 'por_pagar'

  if (!admin) return <Navigate to="/vehiculos" replace />

  return (
    <section>
      <div className="titulo-seccion">
        <h1>Facturas</h1>
        <Link className="boton" to="/facturas/nueva">
          Registrar factura
        </Link>
      </div>
      {resumen.cargando ? (
        <Cargando />
      ) : resumen.error ? (
        <ErrorConReintento mensaje={resumen.error} alReintentar={resumen.recargar} />
      ) : (
        <>
          <dl className="totales">
            <div>
              <dt>En facturas</dt>
              <dd>{formatearPesos(resumen.datos!.en_facturas)}</dd>
            </div>
            <div>
              <dt>Gastos sin factura</dt>
              <dd>{formatearPesos(resumen.datos!.sin_factura)}</dd>
            </div>
            <div className="total-final">
              <dt>Total que se debe</dt>
              <dd>{formatearPesos(resumen.datos!.total)}</dd>
            </div>
          </dl>
          {resumen.datos!.vencido > 0 && <p className="ayuda">De las facturas, {formatearPesos(resumen.datos!.vencido)} ya están vencidos.</p>}
        </>
      )}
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

function Listado({ organizacionId, vista }: { organizacionId: string; vista: Vista }) {
  const [pagina, setPagina] = useState(1)
  const carga = useCarga(String(pagina), async () => {
    if (vista === 'sin_factura') {
      const { filas, total } = await deudasSinFactura(organizacionId, pagina)
      return { total, filas: filas.map((g) => <FilaGasto key={g.id} gasto={g} />) }
    }
    const { filas, total } = await listarFacturas(organizacionId, vista, pagina)
    return { total, filas: filas.map((f) => <FilaFactura key={f.id} factura={f} />) }
  })

  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { filas, total } = carga.datos!
  if (total === 0) return <p className="vacio">{VISTAS[vista].vacio}</p>
  return (
    <>
      <ul className="lista">{filas}</ul>
      {total > TAMANO_PAGINA && <Paginador pagina={pagina} tamano={TAMANO_PAGINA} total={total} alCambiar={setPagina} />}
    </>
  )
}

function FilaFactura({ factura: f }: { factura: FacturaDetalle }) {
  const { nombre, clase } = ESTADOS[f.estado]
  const detalle = [
    nombreFactura(f),
    f.fecha_vencimiento && f.saldo > 0 ? `vence ${formatearFecha(f.fecha_vencimiento)}` : formatearFecha(f.fecha_emision),
    f.pagado > 0 && f.saldo > 0 && `de ${formatearPesos(f.total)}`,
  ].filter(Boolean)
  return (
    <li>
      <div>
        <strong>{f.proveedor_nombre}</strong> · {f.saldo > 0 ? `Se deben ${formatearPesos(f.saldo)}` : formatearPesos(f.total)}{' '}
        <span className={clase}>{nombre}</span>
      </div>
      <div className="detalle">{detalle.join(' · ')}</div>
      <Link className="enlace-editar" to={`/facturas/${f.id}`} aria-label={`Abrir ${nombreFactura(f)} de ${f.proveedor_nombre}`}>
        Abrir
      </Link>
    </li>
  )
}

function FilaGasto({ gasto: g }: { gasto: GastoDetalle }) {
  const detalle = [formatearFecha(g.fecha_servicio), g.placa ?? 'General', g.descripcion || g.categoria_nombre]
  return (
    <li>
      <div>
        <strong>{g.proveedor_nombre}</strong> · Se deben {formatearPesos(g.pendiente)}
      </div>
      <div className="detalle">{detalle.join(' · ')}</div>
      <Link className="enlace-editar" to={`/gastos/${g.id}`} aria-label={`Abrir gasto de ${g.proveedor_nombre} del ${detalle[0]}`}>
        Abrir
      </Link>
    </li>
  )
}
