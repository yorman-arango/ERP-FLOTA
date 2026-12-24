import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { categoriasDelMes, cierresDelMes, hoyEnOrganizacion, liquidacionDelMes, type FilaLiquidacion } from '../../lib/datos'
import { esMes, formatearPesos, nombreMes, sumarMeses } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { Cifras } from '../../componentes/Cifras'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Icono } from '../../componentes/Icono'
import { NavegarMes } from '../../componentes/NavegarMes'
import { useCarga } from '../../componentes/useCarga'
import { CierreDelMes } from './CierreDelMes'

/** Cuánto dejó la flota o un bus en el mes (/liquidacion?bus=<id>&mes=2026-10). */
export function Liquidacion() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [parametros, setParametros] = useSearchParams()
  const inicio = useCarga(orgId && admin ? orgId : null, () => hoyEnOrganizacion(orgId!))

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (inicio.cargando) return <Cargando />
  if (inicio.error) return <ErrorConReintento mensaje={inicio.error} alReintentar={inicio.recargar} />
  const mesActual = inicio.datos!.slice(0, 7)
  const pedido = parametros.get('mes')
  const mes = pedido && esMes(pedido) && pedido <= mesActual ? pedido : mesActual
  const bus = parametros.get('bus')

  return (
    <section>
      {bus && (
        <p>
          <Link to={`/liquidacion?mes=${mes}`}>‹ Volver a toda la flota</Link>
        </p>
      )}
      <h1>Liquidación</h1>
      <div className="filtros">
        <NavegarMes mes={mes} mesActual={mesActual} alCambiar={(m) => setParametros(bus ? { bus, mes: m } : { mes: m })} />
      </div>
      <DelMes
        key={`${orgId}:${bus}:${mes}`}
        organizacionId={orgId!}
        busId={bus}
        mes={mes}
        terminado={mes < mesActual}
        propietario={organizacionActiva?.rol === 'propietario'}
      />
    </section>
  )
}

type PropsMes = { organizacionId: string; busId: string | null; mes: string; terminado: boolean; propietario: boolean }

function DelMes({ organizacionId, busId, mes, terminado, propietario }: PropsMes) {
  const anterior = sumarMeses(mes, -1)
  const carga = useCarga('mes', async () => {
    const [filas, antes, categorias, cierres, cierresAntes] = await Promise.all([
      liquidacionDelMes(organizacionId, mes),
      liquidacionDelMes(organizacionId, anterior),
      categoriasDelMes(organizacionId, mes, busId),
      cierresDelMes(organizacionId, mes),
      cierresDelMes(organizacionId, anterior),
    ])
    return { filas, antes, categorias, cierres, anteriorCerrado: cierresAntes.vigente !== null }
  })
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { filas, antes, categorias, cierres, anteriorCerrado } = carga.datos!
  const cerrado = cierres.vigente !== null
  const buscar = (lista: FilaLiquidacion[]) => lista.find((f) => (busId ? f.vehiculo_id === busId : f.tipo === 'total'))
  const fila = buscar(filas)
  const previa = buscar(antes)
  if (!fila) return <p className="vacio">Este bus no tuvo movimiento en {nombreMes(mes)}.</p>
  const verGastos = `/gastos?ver=${busId ?? 'todos'}&mes=${mes}`

  return (
    <>
      <p>
        <strong>{busId ? `${fila.placa}${fila.movil ? ` · móvil ${fila.movil}` : ''}` : 'Toda la flota'}</strong>{' '}
        {cerrado ? (
          <span className="etiqueta exito">
            <Icono nombre="candado" tamano={15} /> Mes cerrado
          </span>
        ) : (
          <span className={fila.provisional ? 'etiqueta alerta' : 'etiqueta exito'}>
            {fila.provisional ? 'Provisional' : 'Mes completo'}
          </span>
        )}
      </p>
      {!cerrado && <Faltantes fila={fila} mes={mes} />}
      <Cifras
        cifras={[
          {
            nombre: busId ? 'Dejó el bus' : 'Dejó la flota',
            valor: formatearPesos(fila.utilidad),
            nota:
              previa &&
              `En ${nombreMes(anterior)}: ${formatearPesos(previa.utilidad)}${previa.provisional && !anteriorCerrado ? ' (provisional)' : ''}`,
          },
          { nombre: 'Producido', valor: formatearPesos(fila.producido) },
          ...(fila.reposiciones > 0 ? [{ nombre: 'Reposiciones de la empresa', valor: formatearPesos(fila.reposiciones) }] : []),
          { nombre: 'Gastos', valor: formatearPesos(fila.gastos) },
        ]}
      />
      {fila.diferencia_neto !== 0 && (
        <p className="ayuda">
          Aparte: los netos escritos en los recibos suman {formatearPesos(Math.abs(fila.diferencia_neto))}{' '}
          {fila.diferencia_neto > 0 ? 'menos' : 'más'} de lo que da la cuenta. No cambia este resultado.
        </p>
      )}
      {busId && (
        <p>
          <Link to={`/operacion?bus=${busId}&mes=${mes}`}>Ver los recibos</Link>
        </p>
      )}
      <div className={busId ? undefined : 'en-columnas'}>
        {!busId && <PorBus filas={filas} mes={mes} cerrado={cerrado} />}
        {categorias.length > 0 && (
          <section className="seccion">
            <h2>En qué se gastó</h2>
            <dl className="totales">
              {categorias.map((c) => (
                <div key={c.categoria_id}>
                  <dt>{c.nombre}</dt>
                  <dd>{formatearPesos(c.valor)}</dd>
                </div>
              ))}
            </dl>
            <p className="ayuda">
              <Link to={verGastos}>Ver los gastos uno por uno</Link>
            </p>
          </section>
        )}
      </div>
      {!busId && (
        <CierreDelMes
          organizacionId={organizacionId}
          mes={mes}
          terminado={terminado}
          incompleto={fila.provisional}
          propietario={propietario}
          vigente={cierres.vigente}
          reabiertos={cierres.reabiertos}
          alCambiar={carga.recargar}
        />
      )}
    </>
  )
}

function PorBus({ filas, mes, cerrado }: { filas: FilaLiquidacion[]; mes: string; cerrado: boolean }) {
  return (
    <section className="seccion">
      <h2>Por bus</h2>
      <ul className="lista">
        {filas
          .filter((f) => f.tipo === 'vehiculo' || (f.tipo === 'generales' && f.gastos > 0))
          .map((f) => (
            <Fila key={f.vehiculo_id ?? 'generales'} fila={f} mes={mes} cerrado={cerrado} />
          ))}
      </ul>
      <p className="ayuda">
        Los gastos generales no se reparten entre los buses. Lo fiado resta en el mes en que se hizo, aunque se pague después.
      </p>
    </section>
  )
}

function Fila({ fila: f, mes, cerrado }: { fila: FilaLiquidacion; mes: string; cerrado: boolean }) {
  const general = f.tipo === 'generales'
  return (
    <li>
      <div>
        <strong className={general ? undefined : 'placa'}>{general ? 'Gastos generales' : f.placa}</strong>
        {!general && f.provisional && !cerrado && <span className="etiqueta alerta">Provisional</span>}
      </div>
      <div className="valor">{formatearPesos(f.utilidad)}</div>
      <div className="detalle">
        {general ? 'No son de ningún bus' : `Producido ${formatearPesos(f.producido)} · gastos ${formatearPesos(f.gastos)}`}
      </div>
      <Link
        className="enlace-editar"
        to={general ? `/gastos?ver=generales&mes=${mes}` : `/liquidacion?bus=${f.vehiculo_id}&mes=${mes}`}
        aria-label={`Ver ${general ? 'gastos generales' : f.placa}`}
      >
        Ver
      </Link>
    </li>
  )
}

const cuantos = (n: number, uno: string, varios: string) => n > 0 && `${n} ${n === 1 ? uno : varios}`

function Faltantes({ fila: f, mes }: { fila: FilaLiquidacion; mes: string }) {
  const recibos = [
    cuantos(f.dias_sin_dato, 'día sin dato', 'días sin dato'),
    cuantos(f.dias_por_revisar, 'recibo por revisar', 'recibos por revisar'),
    cuantos(f.dias_sin_acpm, 'día sin ACPM', 'días sin ACPM'),
  ].filter(Boolean)
  const fijos = cuantos(f.fijos_por_confirmar, 'gasto fijo por confirmar', 'gastos fijos por confirmar')
  if (!f.provisional) return null
  return (
    <div className="cuadre mal" role="status">
      <strong>! Este resultado puede cambiar</strong>
      <p>
        {recibos.length > 0 || fijos ? (
          <>
            {recibos.join(' · ')}
            {recibos.length > 0 && fijos && ' · '}
            {fijos && <Link to={`/gastos/fijos?mes=${mes}`}>{fijos}</Link>}
          </>
        ) : (
          'El mes todavía no termina.'
        )}
      </p>
    </div>
  )
}
