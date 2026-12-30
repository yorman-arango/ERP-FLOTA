import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import {
  fijosPendientes,
  hoyEnOrganizacion,
  listarGastos,
  obtenerMes,
  opcionesVehiculos,
  TAMANO_PAGINA,
  totalesGastos,
  type AlcanceGastos,
  type GastoDetalle,
  type ResumenMes,
  type TotalGastos,
} from '../../lib/datos'
import { esMes, formatearFecha, formatearPesos, nombreMes } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { AvisoCierre } from '../../componentes/AvisoCierre'
import { Cargando } from '../../componentes/Cargando'
import { Cifras } from '../../componentes/Cifras'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { NavegarMes } from '../../componentes/NavegarMes'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'
import { nombreFactura } from '../facturas/estado'

/** Gastos del mes (/gastos?ver=todos|generales|<id del bus>&mes=2026-10). */
export function GastosMes() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [parametros, setParametros] = useSearchParams()
  const inicio = useCarga(orgId && admin ? orgId : null, async () => {
    const [vehiculos, hoy, fijos] = await Promise.all([opcionesVehiculos(orgId!), hoyEnOrganizacion(orgId!), fijosPendientes(orgId!)])
    return { vehiculos, hoy, fijos }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (inicio.cargando) return <Cargando />
  if (inicio.error) return <ErrorConReintento mensaje={inicio.error} alReintentar={inicio.recargar} />
  const { vehiculos, hoy, fijos } = inicio.datos!
  const mesActual = hoy.slice(0, 7)
  const pedido = parametros.get('mes')
  const mes = pedido && esMes(pedido) && pedido <= mesActual ? pedido : mesActual
  const ver = parametros.get('ver')
  const bus = vehiculos.find((v) => v.id === ver)
  const valorVer = bus ? bus.id : ver === 'generales' ? 'generales' : 'todos'
  const alcance: AlcanceGastos = bus ? { vehiculoId: bus.id } : valorVer === 'generales' ? 'generales' : 'todos'
  const faltan = fijos.filter((f) => f.mes.startsWith(mes)).length
  const ir = (nuevoVer: string, nuevoMes: string) => setParametros({ ver: nuevoVer, mes: nuevoMes })

  return (
    <section>
      <div className="titulo-seccion">
        <h1>Gastos</h1>
        <Link className="boton" to={bus ? `/gastos/nuevo?bus=${bus.id}` : '/gastos/nuevo'}>
          Registrar gasto
        </Link>
      </div>
      <div className="filtros">
        <label>
          Ver
          <select value={valorVer} onChange={(e) => ir(e.target.value, mes)}>
            <option value="todos">Todos los buses y generales</option>
            <option value="generales">Solo gastos generales</option>
            {vehiculos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.placa}
                {v.movil ? ` · móvil ${v.movil}` : ''}
                {v.activo ? '' : ' (inactivo)'}
              </option>
            ))}
          </select>
        </label>
        <NavegarMes mes={mes} mesActual={mesActual} alCambiar={(m) => ir(valorVer, m)} />
      </div>
      <p className="ayuda">
        {faltan > 0 && (
          <span className="etiqueta alerta">
            {faltan === 1 ? 'Falta 1 gasto fijo por confirmar' : `Faltan ${faltan} gastos fijos por confirmar`}
          </span>
        )}
        <Link to={`/gastos/fijos?mes=${mes}`}>Ver gastos fijos</Link>
      </p>
      <AvisoCierre organizacionId={orgId!} mes={mes}>
        No se pueden agregar ni quitar gastos. Lo que se debe sí se puede pagar.
      </AvisoCierre>
      <Contenido key={`${orgId}:${valorVer}:${mes}`} organizacionId={orgId!} alcance={alcance} mes={mes} alVer={(v) => ir(v, mes)} />
    </section>
  )
}

type PropsContenido = { organizacionId: string; alcance: AlcanceGastos; mes: string; alVer: (ver: string) => void }

function Contenido({ organizacionId, alcance, mes, alVer }: PropsContenido) {
  const [pagina, setPagina] = useState(1)
  const busId = typeof alcance === 'object' ? alcance.vehiculoId : null
  const totales = useCarga('totales', async () => {
    const [filas, operacion] = await Promise.all([
      totalesGastos(organizacionId, mes, alcance),
      busId ? obtenerMes(busId, `${mes}-01`) : null,
    ])
    return { filas, resumen: operacion?.resumen ?? null }
  })
  const lista = useCarga(String(pagina), () => listarGastos(organizacionId, mes, alcance, pagina))

  return (
    <>
      {totales.cargando ? (
        <Cargando />
      ) : totales.error ? (
        <ErrorConReintento mensaje={totales.error} alReintentar={totales.recargar} />
      ) : (
        <Totales filas={totales.datos!.filas} resumen={totales.datos!.resumen} mes={mes} porBus={alcance === 'todos'} alVer={alVer} />
      )}
      <section className="seccion">
        <h2>Detalle</h2>
        {lista.cargando ? (
          <Cargando />
        ) : lista.error ? (
          <ErrorConReintento mensaje={lista.error} alReintentar={lista.recargar} />
        ) : lista.datos!.total === 0 ? (
          <p className="vacio">No hay gastos en {nombreMes(mes)}.</p>
        ) : (
          <>
            <ul className="lista">
              {lista.datos!.filas.map((g) => (
                <Fila key={`${g.origen}:${g.id}`} gasto={g} conBus={busId === null} />
              ))}
            </ul>
            {lista.datos!.total > TAMANO_PAGINA && (
              <Paginador pagina={pagina} tamano={TAMANO_PAGINA} total={lista.datos!.total} alCambiar={setPagina} />
            )}
          </>
        )}
      </section>
    </>
  )
}

function Fila({ gasto: g, conBus }: { gasto: GastoDetalle; conBus: boolean }) {
  const titulo = g.origen === 'gasto' ? g.descripcion || g.categoria_nombre : g.origen === 'acpm' ? 'ACPM' : g.descripcion
  const detalle = [
    formatearFecha(g.fecha_servicio),
    conBus && (g.placa ?? 'General'),
    titulo !== g.categoria_nombre && g.categoria_nombre,
    g.proveedor_nombre,
    g.factura_id && nombreFactura({ numero: g.factura_numero }),
  ].filter(Boolean)
  // Lo del recibo y lo de la tarjeta se corrigen allá: ahí vive su valor.
  const deTarjeta = g.origen === 'tarjeta'
  const destino =
    g.origen === 'gasto' ? `/gastos/${g.id}` : deTarjeta ? `/tarjetas?mes=${g.mes.slice(0, 7)}` : `/operacion/${g.vehiculo_id}/${g.fecha_servicio}`
  return (
    <li>
      <div>
        <strong>{titulo}</strong> {g.origen !== 'gasto' && <span className="etiqueta">{deTarjeta ? 'Tarjeta integral' : 'Recibo'}</span>}
        {g.pendiente > 0 && (
          <span className="etiqueta alerta">{g.pendiente < g.valor ? `Se deben ${formatearPesos(g.pendiente)}` : 'Se debe'}</span>
        )}
      </div>
      <div className="valor">{formatearPesos(g.valor)}</div>
      <div className="detalle">{detalle.join(' · ')}</div>
      <Link className="enlace-editar" to={destino} aria-label={`Abrir ${titulo} del ${formatearFecha(g.fecha_servicio)}`}>
        {g.origen === 'gasto' ? 'Abrir' : deTarjeta ? 'Ver tarjeta' : 'Ver recibo'}
      </Link>
    </li>
  )
}

type PropsTotales = {
  filas: TotalGastos[]
  resumen: ResumenMes | null
  mes: string
  porBus: boolean
  alVer: (ver: string) => void
}

function Totales({ filas, resumen, mes, porBus, alVer }: PropsTotales) {
  const valorDe = (tipo: TotalGastos['tipo']) => filas.find((f) => f.tipo === tipo)?.valor ?? 0
  const buses = filas.filter((f) => f.tipo === 'vehiculo')
  const falta = resumen
    ? [
        resumen.dias_sin_dato > 0 && `${resumen.dias_sin_dato} días sin dato`,
        resumen.dias_sin_acpm > 0 && `${resumen.dias_sin_acpm} días sin ACPM`,
      ].filter(Boolean)
    : []
  const categorias = (
    <section className="seccion">
      <h2>Por categoría</h2>
      <dl className="totales">
        {filas
          .filter((f) => f.tipo === 'categoria')
          .map((f) => (
            <div key={f.id}>
              <dt>{f.nombre}</dt>
              <dd>{formatearPesos(f.valor)}</dd>
            </div>
          ))}
      </dl>
      {valorDe('reposicion') > 0 && (
        <p className="ayuda">Aparte, la empresa repuso {formatearPesos(valorDe('reposicion'))}: es un ingreso, no un gasto.</p>
      )}
      {falta.length > 0 && <p className="ayuda">El total puede subir: en el registro diario hay {falta.join(' y ')}.</p>}
    </section>
  )
  return (
    <>
      <Cifras
        cifras={[
          { nombre: `Total de ${nombreMes(mes)}`, valor: formatearPesos(valorDe('total')) },
          { nombre: 'Todavía se debe', valor: formatearPesos(valorDe('pendiente')) },
        ]}
      />
      {!porBus || buses.length === 0 ? (
        categorias
      ) : (
        <div className="en-columnas">
          {categorias}
          <section className="seccion">
            <h2>Por bus</h2>
            <ul className="lista">
              {buses.map((f) => (
                <li key={f.id ?? 'generales'}>
                  <strong>{f.nombre ?? 'Gastos generales'}</strong>
                  <div className="valor">{formatearPesos(f.valor)}</div>
                  <button
                    className="secundario enlace-editar"
                    onClick={() => alVer(f.id ?? 'generales')}
                    aria-label={`Ver ${f.nombre ?? 'gastos generales'}`}
                  >
                    Ver
                  </button>
                </li>
              ))}
            </ul>
            <p className="ayuda">Los gastos generales no se reparten entre los buses.</p>
          </section>
        </div>
      )}
    </>
  )
}
