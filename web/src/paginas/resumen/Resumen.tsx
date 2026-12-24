import type { ReactNode } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { categoriasDelResumen, hoyEnOrganizacion, liquidacionDelMes, mesesDelResumen, type MesResumen } from '../../lib/datos'
import { esMes, formatearPesos, nombreMes, sumarMeses } from '../../lib/formato'
import { barras, destacados, enMillones, mesCorto } from '../../lib/grafica'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Icono } from '../../componentes/Icono'
import { NavegarMes } from '../../componentes/NavegarMes'
import { useCarga } from '../../componentes/useCarga'

const BUSES_VISIBLES = 5

/** El mes de un vistazo (/resumen?mes=2026-10). Abre en el último mes terminado: el actual siempre está a medias. */
export function Resumen() {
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
  const mes = pedido && esMes(pedido) && pedido <= mesActual ? pedido : sumarMeses(mesActual, -1)
  const clave = `${orgId}:${mes}`

  return (
    <section>
      <h1>Resumen</h1>
      <div className="filtros">
        <NavegarMes mes={mes} mesActual={mesActual} alCambiar={(m) => setParametros({ mes: m })} />
      </div>
      <div className="graficas">
        <Resultado key={`r${clave}`} organizacionId={orgId!} mes={mes} />
        <PorBus key={`b${clave}`} organizacionId={orgId!} mes={mes} />
        <PorCategoria key={`c${clave}`} organizacionId={orgId!} mes={mes} />
      </div>
    </section>
  )
}

type Props = { organizacionId: string; mes: string }

const sinMovimiento = (m: MesResumen) => m.producido === 0 && m.reposiciones === 0 && m.gastos === 0

function Resultado({ organizacionId, mes }: Props) {
  const carga = useCarga('meses', () => mesesDelResumen(organizacionId, mes))
  if (carga.cargando) return <Tarjeta ancha><Cargando /></Tarjeta>
  if (carga.error) return <Tarjeta ancha><ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} /></Tarjeta>
  const meses = carga.datos!
  const este = meses[meses.length - 1]
  const previo = meses[meses.length - 2]
  if (!este) return null
  const { cero, barras: medidas } = barras(meses.map((m) => m.utilidad))
  const hayIncompletos = meses.some((m) => m.incompleto && !sinMovimiento(m))

  return (
    <Tarjeta ancha>
      <div className="resultado">
        <div>
          <h2>Dejó la flota</h2>
          <p className="cifra">{formatearPesos(este.utilidad)}</p>
          {sinMovimiento(este) && <p className="ayuda">No hubo movimiento en este mes.</p>}
          {este.incompleto && !sinMovimiento(este) && <span className="etiqueta alerta">Provisional</span>}
          {este.cerrado && (
            <span className="etiqueta exito">
              <Icono nombre="candado" tamano={15} /> Mes cerrado
            </span>
          )}
          {previo && !sinMovimiento(este) && !sinMovimiento(previo) && este.cambio !== null && (
            <p className="ayuda">
              {este.cambio === 0
                ? 'Lo mismo que en '
                : `${formatearPesos(Math.abs(este.cambio))} ${este.cambio > 0 ? 'más' : 'menos'} que en `}
              {nombreMes(previo.mes.slice(0, 7))}
              {previo.incompleto ? ' (provisional)' : ''}
            </p>
          )}
        </div>
        <div>
          <ol className="columnas" aria-label="Lo que dejó la flota en los últimos seis meses">
            {meses.map((m, i) => {
              const clave = m.mes.slice(0, 7)
              const texto = `${nombreMes(clave)}: ${sinMovimiento(m) ? 'sin movimiento' : formatearPesos(m.utilidad)}${m.incompleto && !sinMovimiento(m) ? ', provisional' : ''}`
              const clase = ['barra', m.utilidad < 0 && 'negativa', m.incompleto && 'incompleta', clave !== mes && 'contexto']
              return (
                <li key={clave}>
                  <Link to={`/liquidacion?mes=${clave}`} title={texto} aria-label={texto}>
                    <span className="columna">
                      <span className={clase.filter(Boolean).join(' ')} style={{ bottom: `${medidas[i].desde}%`, height: `${medidas[i].largo}%` }} />
                      <span className="cero" style={{ bottom: `${cero}%` }} />
                    </span>
                    <span aria-hidden="true">{mesCorto(m.mes)}</span>
                  </Link>
                </li>
              )
            })}
          </ol>
          {hayIncompletos && <p className="ayuda">Con rayas: faltan datos por completar.</p>}
        </div>
      </div>
    </Tarjeta>
  )
}

function PorBus({ organizacionId, mes }: Props) {
  const carga = useCarga('buses', () => liquidacionDelMes(organizacionId, mes))
  const titulo = 'Lo que dejó cada bus'
  if (carga.cargando) return <Tarjeta titulo={titulo}><Cargando /></Tarjeta>
  if (carga.error) return <Tarjeta titulo={titulo}><ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} /></Tarjeta>
  const buses = carga.datos!.filter((f) => f.tipo === 'vehiculo' && (f.producido !== 0 || f.reposiciones !== 0 || f.gastos !== 0))
  const generales = carga.datos!.find((f) => f.tipo === 'generales')
  const visibles = destacados(buses, BUSES_VISIBLES)

  return (
    <Tarjeta titulo={titulo}>
      <Renglones
        filas={visibles.map((f) => ({
          clave: f.vehiculo_id!,
          nombre: f.placa ?? '',
          valor: f.utilidad,
          a: `/liquidacion?bus=${f.vehiculo_id}&mes=${mes}`,
        }))}
        vacio="Ningún bus tuvo movimiento en este mes."
      />
      {generales && generales.gastos > 0 && <p className="ayuda">Aparte, gastos generales: {formatearPesos(generales.gastos)}</p>}
      {visibles.length < buses.length && (
        <p className="ayuda">
          {visibles.some((f) => f.utilidad < 0) ? 'Los que más dejaron y los que perdieron.' : 'Los que más dejaron.'}{' '}
          <Link to={`/liquidacion?mes=${mes}`}>Ver los {buses.length} buses</Link>
        </p>
      )}
    </Tarjeta>
  )
}

function PorCategoria({ organizacionId, mes }: Props) {
  const carga = useCarga('categorias', () => categoriasDelResumen(organizacionId, mes))
  const titulo = 'En qué se gastó'
  if (carga.cargando) return <Tarjeta titulo={titulo}><Cargando /></Tarjeta>
  if (carga.error) return <Tarjeta titulo={titulo}><ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} /></Tarjeta>
  return (
    <Tarjeta titulo={titulo}>
      <Renglones
        filas={carga.datos!.map((c) => ({
          clave: c.categoria_id ?? 'demas',
          nombre: c.nombre ?? 'Las demás',
          valor: c.valor,
          a: `/liquidacion?mes=${mes}`,
        }))}
        vacio="No hay gastos en este mes."
      />
    </Tarjeta>
  )
}

type Renglon = { clave: string; nombre: string; valor: number; a: string }

/** Una barra por renglón, todas en la misma escala. La cifra va en millones; la exacta, en el detalle que se abre. */
function Renglones({ filas, vacio }: { filas: Renglon[]; vacio: string }) {
  if (filas.length === 0) return <p className="vacio">{vacio}</p>
  const { cero, barras: medidas } = barras(filas.map((f) => f.valor))
  return (
    <ul className="renglones">
      {filas.map((f, i) => (
        <li key={f.clave}>
          <Link to={f.a} title={`${f.nombre}: ${formatearPesos(f.valor)}`} aria-label={`${f.nombre}: ${formatearPesos(f.valor)}`}>
            <span className="nombre">{f.nombre}</span>
            <span className="pista">
              <span className={f.valor < 0 ? 'barra negativa' : 'barra'} style={{ left: `${medidas[i].desde}%`, width: `${medidas[i].largo}%` }} />
              {cero > 0 && <span className="cero" style={{ left: `${cero}%` }} />}
            </span>
            <span className="valor">{enMillones(f.valor)}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Tarjeta({ titulo, ancha, children }: { titulo?: string; ancha?: boolean; children: ReactNode }) {
  return (
    <section className={ancha ? 'grafica ancha' : 'grafica'}>
      {titulo && (
        <h2>
          {titulo} <small>(millones)</small>
        </h2>
      )}
      {children}
    </section>
  )
}
