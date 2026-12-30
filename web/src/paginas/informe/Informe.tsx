import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { categoriasDelInforme, cierresDelAnio, hoyEnOrganizacion, informeAnual, type FilaInforme } from '../../lib/datos'
import { formatearNumero, formatearPesos, nombreMes, sumarMeses } from '../../lib/formato'
import { barras, enMillones, mesCorto } from '../../lib/grafica'
import { mejorYPeor, mesSolo, nombrarMeses } from '../../lib/informe'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { Cifras } from '../../componentes/Cifras'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Renglones, Tarjeta } from '../../componentes/Graficas'
import { Icono } from '../../componentes/Icono'
import { useCarga } from '../../componentes/useCarga'
import { CierreDelAnio } from './CierreDelAnio'

/** El año de la flota o de un bus (/informe?anio=2026&bus=<id>&mes=2026-10). Abre en el año del último mes terminado. */
export function Informe() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [parametros] = useSearchParams()
  const inicio = useCarga(orgId && admin ? orgId : null, () => hoyEnOrganizacion(orgId!))

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (inicio.cargando) return <Cargando />
  if (inicio.error) return <ErrorConReintento mensaje={inicio.error} alReintentar={inicio.recargar} />
  const mesActual = inicio.datos!.slice(0, 7)
  const anioActual = Number(mesActual.slice(0, 4))
  const pedido = Number(parametros.get('anio'))
  const anio = Number.isInteger(pedido) && pedido >= 2000 && pedido <= anioActual ? pedido : Number(sumarMeses(mesActual, -1).slice(0, 4))

  return (
    <DelAnio
      key={`${orgId}:${anio}`}
      organizacionId={orgId!}
      nombre={organizacionActiva!.nombre}
      anio={anio}
      anioActual={anioActual}
      propietario={organizacionActiva!.rol === 'propietario'}
    />
  )
}

type Props = { organizacionId: string; nombre: string; anio: number; anioActual: number; propietario: boolean }

function DelAnio({ organizacionId, nombre, anio, anioActual, propietario }: Props) {
  const [parametros, setParametros] = useSearchParams()
  const carga = useCarga('informe', async () => {
    const [informe, cierres] = await Promise.all([informeAnual(organizacionId, anio), cierresDelAnio(organizacionId, anio)])
    return { ...informe, cierres }
  })

  /** La misma pantalla con otro año, bus o mes. */
  function ruta(cambios: Record<string, string | null>): string {
    const p = new URLSearchParams(parametros)
    for (const [k, v] of Object.entries(cambios)) {
      if (v === null) p.delete(k)
      else p.set(k, v)
    }
    return `?${p.toString()}`
  }
  const irA = (cambios: Record<string, string | null>) => setParametros(new URLSearchParams(ruta(cambios)), { replace: true })

  const filas = carga.datos?.filas ?? []
  const anuales = filas.filter((f) => f.mes === null)
  const buses = anuales.filter((f) => f.tipo === 'vehiculo')
  const bus = buses.find((f) => f.vehiculo_id === parametros.get('bus'))
  const busId = bus?.vehiculo_id ?? null
  const delAnio = bus ?? anuales.find((f) => f.tipo === 'total')
  const meses = filas.filter((f) => f.mes !== null && (busId ? f.vehiculo_id === busId : f.tipo === 'total'))
  const mes = meses.find((m) => m.mes!.slice(0, 7) === parametros.get('mes') && m.estado !== 'futuro')
  const periodo = mes ? nombreMes(mes.mes!.slice(0, 7)) : `todo ${anio}`
  const primero = Math.min(carga.datos?.primer_anio ?? anio, anio)

  return (
    <section className="informe">
      <h1>Informe anual</h1>
      <p className="solo-imprimir">
        <strong>{nombre}</strong> · {bus ? `Bus ${bus.placa}` : 'Toda la flota'} · {periodo}
      </p>
      <div className="filtros no-imprimir">
        <div className="navegar-mes navegar-anio">
          <button
            className="secundario"
            aria-label="Año anterior"
            disabled={carga.cargando || anio <= primero}
            onClick={() => irA({ anio: String(anio - 1), mes: null })}
          >
            ‹
          </button>
          <strong aria-live="polite">{anio}</strong>
          <button
            className="secundario"
            aria-label="Año siguiente"
            disabled={anio >= anioActual}
            onClick={() => irA({ anio: String(anio + 1), mes: null })}
          >
            ›
          </button>
        </div>
        <label>
          Ver
          <select value={busId ?? ''} onChange={(e) => irA({ bus: e.target.value || null })}>
            <option value="">Toda la flota</option>
            {buses.map((b) => (
              <option key={b.vehiculo_id} value={b.vehiculo_id!}>
                {b.placa}
                {b.movil ? ` · móvil ${b.movil}` : ''}
              </option>
            ))}
          </select>
        </label>
        <button className="secundario" disabled={!carga.datos} onClick={() => window.print()}>
          Guardar en PDF
        </button>
      </div>
      {carga.cargando ? (
        <Cargando />
      ) : carga.error ? (
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
      ) : !delAnio || meses.every((m) => m.estado === 'sin_datos' || m.estado === 'futuro') ? (
        <p className="vacio">No hay datos en {anio}.</p>
      ) : (
        <>
          {carga.datos?.cierres.vigente && (
            <p>
              <span className="etiqueta exito">
                <Icono nombre="candado" tamano={15} /> Año cerrado
              </span>
            </p>
          )}
          <Faltantes meses={meses} />
          <p className="no-imprimir" aria-live="polite">
            <strong>{bus ? bus.placa : 'Toda la flota'}</strong> · {periodo}{' '}
            {mes && (
              <Link to={ruta({ mes: null })} replace>
                Ver todo el año
              </Link>
            )}
          </p>
          <Principales fila={mes ?? delAnio} anio={anio} />
          <div className="graficas">
            <MesAMes meses={meses} elegido={mes ?? null} delAnio={delAnio} ruta={ruta} />
            {!busId && <PorBus filas={filas} mes={mes?.mes ?? null} ruta={ruta} />}
            <PorCategoria
              key={`${busId}:${mes?.mes}`}
              organizacionId={organizacionId}
              anio={anio}
              mes={mes?.mes?.slice(0, 7) ?? null}
              busId={busId}
              ultimoMes={ultimoConDatos(meses)}
            />
            <Aparte fila={mes ?? delAnio} />
            <Numeros meses={meses} delAnio={delAnio} busId={busId} />
          </div>
          {!busId && (
            <CierreDelAnio
              organizacionId={organizacionId}
              anio={anio}
              terminado={anio < anioActual}
              meses={meses}
              propietario={propietario}
              vigente={carga.datos!.cierres.vigente}
              reabiertos={carga.datos!.cierres.reabiertos}
              alCambiar={carga.recargar}
            />
          )}
        </>
      )}
    </section>
  )
}

const ultimoConDatos = (meses: FilaInforme[]) =>
  [...meses].reverse().find((m) => m.estado !== 'futuro' && m.estado !== 'sin_datos')?.mes?.slice(0, 7) ?? null

/** RN-LIQ-15: un informe con meses por completar lo dice. */
function Faltantes({ meses }: { meses: FilaInforme[] }) {
  const de = (estado: FilaInforme['estado']) => meses.filter((m) => m.estado === estado).map((m) => m.mes!)
  const sinDatos = de('sin_datos')
  const incompletos = de('incompleto')
  const enCurso = de('en_curso')
  if (sinDatos.length + incompletos.length + enCurso.length === 0) return null
  return (
    <div className="cuadre mal" role="status">
      <strong>! Informe parcial</strong>
      {sinDatos.length > 0 && <p>Sin datos: {nombrarMeses(sinDatos)}. No cuentan como meses en cero.</p>}
      {incompletos.length > 0 && <p>Con datos por completar: {nombrarMeses(incompletos)}.</p>}
      {enCurso.length > 0 && <p>El año todavía no termina: {mesSolo(enCurso[0])} va en curso.</p>}
    </div>
  )
}

function Principales({ fila: f, anio }: { fila: FilaInforme; anio: number }) {
  const meses = f.meses_comparables
  const comparacion =
    f.cambio !== null &&
    `${f.cambio === 0 ? 'Lo mismo' : `${formatearPesos(Math.abs(f.cambio))} ${f.cambio > 0 ? 'más' : 'menos'}`} que en ${
      f.mes ? nombreMes(`${anio - 1}-${f.mes.slice(5, 7)}`) : `${anio - 1}${meses === 12 ? '' : `, en ${meses === 1 ? 'el mes' : `los ${meses} meses`} con datos en los dos años`}`
    }`
  return (
    <Cifras
      cifras={[
        { nombre: f.tipo === 'total' ? 'Dejó la flota' : 'Dejó el bus', valor: formatearPesos(f.utilidad), nota: comparacion || undefined },
        {
          nombre: 'Ingresos',
          valor: formatearPesos(f.ingresos),
          nota: f.reposiciones > 0 && `Producido ${formatearPesos(f.producido)} y reposiciones ${formatearPesos(f.reposiciones)}`,
        },
        { nombre: 'Gastos', valor: formatearPesos(f.gastos) },
        {
          nombre: 'De cada $ 100 quedaron',
          valor: f.de_cada_100 === null ? '—' : formatearPesos(f.de_cada_100),
          nota: f.dias_trabajados > 0 && `${f.dias_trabajados} ${f.dias_trabajados === 1 ? 'día trabajado' : 'días trabajados'}`,
        },
      ]}
    />
  )
}

const MEDIDAS = [
  { campo: 'utilidad', nombre: 'Lo que dejó' },
  { campo: 'ingresos', nombre: 'Ingresos' },
  { campo: 'gastos', nombre: 'Gastos' },
] as const

type PropsMeses = { meses: FilaInforme[]; elegido: FilaInforme | null; delAnio: FilaInforme; ruta: (c: Record<string, string | null>) => string }

function MesAMes({ meses, elegido, delAnio, ruta }: PropsMeses) {
  const [campo, setCampo] = useState<(typeof MEDIDAS)[number]['campo']>('utilidad')
  const { cero, barras: medidas } = barras(meses.map((m) => m[campo]))
  const extremos = mejorYPeor(meses)
  const nombre = MEDIDAS.find((m) => m.campo === campo)!.nombre

  return (
    <Tarjeta titulo="Mes a mes" ancha>
      <div className="medidas no-imprimir" role="group" aria-label="Qué mostrar">
        {MEDIDAS.map((m) => (
          <button key={m.campo} className="secundario" aria-pressed={m.campo === campo} onClick={() => setCampo(m.campo)}>
            {m.nombre}
          </button>
        ))}
      </div>
      <p className="solo-imprimir">{nombre}</p>
      <ol className="columnas anual" aria-label={`${nombre} en cada mes del año`}>
        {meses.map((m, i) => {
          const vacio = m.estado === 'futuro' || m.estado === 'sin_datos'
          const falta = m.estado === 'incompleto' || m.estado === 'en_curso'
          const es = m === elegido
          const texto = `${mesSolo(m.mes!)}: ${vacio ? (m.estado === 'futuro' ? 'no ha llegado' : 'sin datos') : formatearPesos(m[campo])}${falta ? ', provisional' : ''}`
          const clase = ['barra', m[campo] < 0 && 'negativa', falta && 'incompleta', elegido && !es && 'contexto']
          const dentro = (
            <>
              <span className="columna">
                <span className={clase.filter(Boolean).join(' ')} style={{ bottom: `${medidas[i].desde}%`, height: `${medidas[i].largo}%` }} />
                <span className="cero" style={{ bottom: `${cero}%` }} />
              </span>
              <span aria-hidden="true">{mesCorto(m.mes!)}</span>
              <span className="monto" aria-hidden="true">
                {vacio ? '–' : enMillones(m[campo])}
              </span>
            </>
          )
          return (
            <li key={m.mes}>
              {vacio ? (
                <span className="mes" title={texto} role="img" aria-label={texto}>
                  {dentro}
                </span>
              ) : (
                <Link
                  className="mes"
                  to={ruta({ mes: es ? null : m.mes!.slice(0, 7) })}
                  replace
                  title={texto}
                  aria-label={texto}
                  aria-current={es ? 'true' : undefined}
                >
                  {dentro}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
      <p className="ayuda no-imprimir">Toca un mes para ver todo el informe de ese mes.</p>
      {meses.some((m) => m.estado === 'incompleto' || m.estado === 'en_curso') && <p className="ayuda">Con rayas: faltan datos por completar.</p>}
      {extremos && (
        <p>
          Mejor mes: <strong>{mesSolo(extremos.mejor.mes!)}</strong>, {formatearPesos(extremos.mejor.utilidad)}. El más bajo:{' '}
          <strong>{mesSolo(extremos.peor.mes!)}</strong>, {formatearPesos(extremos.peor.utilidad)}.
          {delAnio.promedio !== null && (
            <>
              {' '}
              En promedio dejó {formatearPesos(delAnio.promedio)} por mes, en {delAnio.meses_con_datos} meses con datos.
            </>
          )}
        </p>
      )}
    </Tarjeta>
  )
}

function PorBus({ filas, mes, ruta }: { filas: FilaInforme[]; mes: string | null; ruta: PropsMeses['ruta'] }) {
  const delPeriodo = filas.filter((f) => f.mes === mes)
  const buses = delPeriodo
    .filter((f) => f.tipo === 'vehiculo' && (f.ingresos !== 0 || f.gastos !== 0))
    .sort((a, b) => b.utilidad - a.utilidad)
  const generales = delPeriodo.find((f) => f.tipo === 'generales')
  return (
    <Tarjeta titulo="Lo que dejó cada bus">
      <Renglones
        filas={buses.map((f) => ({ clave: f.vehiculo_id!, nombre: f.placa ?? '', valor: f.utilidad, a: ruta({ bus: f.vehiculo_id }) }))}
        vacio="Ningún bus tuvo movimiento."
      />
      {generales && generales.gastos > 0 && <p className="ayuda">Aparte, gastos generales: {formatearPesos(generales.gastos)}</p>}
      {buses.length > 0 && <p className="ayuda no-imprimir">Toca un bus para ver su informe.</p>}
    </Tarjeta>
  )
}

type PropsCategoria = { organizacionId: string; anio: number; mes: string | null; busId: string | null; ultimoMes: string | null }

function PorCategoria({ organizacionId, anio, mes, busId, ultimoMes }: PropsCategoria) {
  const carga = useCarga('categorias', () => categoriasDelInforme(organizacionId, anio, mes, busId))
  const titulo = 'En qué se gastó'
  if (carga.cargando) return <Tarjeta titulo={titulo}><Cargando /></Tarjeta>
  if (carga.error) return <Tarjeta titulo={titulo}><ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} /></Tarjeta>
  // Los gastos se ven uno por uno en su mes; desde el año se abre el último con datos.
  const a = `/gastos?ver=${busId ?? 'todos'}&mes=${mes ?? ultimoMes}`
  return (
    <Tarjeta titulo={titulo}>
      <Renglones filas={carga.datos!.map((c) => ({ clave: c.categoria_id, nombre: c.nombre, valor: c.valor, a }))} vacio="No hay gastos." />
    </Tarjeta>
  )
}

function Aparte({ fila: f }: { fila: FilaInforme }) {
  const datos = [
    { nombre: 'Tarjetas integrales', valor: f.tarjetas },
    { nombre: 'Pagado con el fondo de emergencias', valor: f.fondo_usado },
    { nombre: 'Anticipos apartados en los recibos', valor: f.anticipos },
    { nombre: 'Aportes al fondo', valor: f.fondo_aportes },
  ]
  if (datos.every((d) => d.valor === 0)) return null
  return (
    <section className="grafica ancha">
      <h2>Tarjeta integral y fondo</h2>
      <dl className="totales">
        {datos.map((d) => (
          <div key={d.nombre}>
            <dt>{d.nombre}</dt>
            <dd>{formatearPesos(d.valor)}</dd>
          </div>
        ))}
      </dl>
      <p className="ayuda">Es para consultar, no se suma otra vez: las tarjetas y lo pagado con el fondo ya están en los gastos, y lo apartado no es un gasto.</p>
    </section>
  )
}

/** Las mismas cifras de la gráfica, en pesos exactos. */
function Numeros({ meses, delAnio, busId }: { meses: FilaInforme[]; delAnio: FilaInforme; busId: string | null }) {
  return (
    <section className="grafica ancha">
      <h2>
        Los números del año <small>(pesos)</small>
      </h2>
      <div className="ancho-libre">
        <table className="numeros">
          <thead>
            <tr>
              <th scope="col">Mes</th>
              <th scope="col">Ingresos</th>
              <th scope="col">Gastos</th>
              <th scope="col">Dejó</th>
            </tr>
          </thead>
          <tbody>
            {meses
              .filter((m) => m.estado !== 'futuro')
              .map((m) => (
                <tr key={m.mes}>
                  <th scope="row">
                    <Link to={`/liquidacion?${busId ? `bus=${busId}&` : ''}mes=${m.mes!.slice(0, 7)}`} aria-label={mesSolo(m.mes!)}>
                      {mesCorto(m.mes!)}
                    </Link>
                  </th>
                  {m.estado === 'sin_datos' ? (
                    <td colSpan={3}>Sin datos</td>
                  ) : (
                    <>
                      <td>{formatearNumero(m.ingresos)}</td>
                      <td>{formatearNumero(m.gastos)}</td>
                      <td>{formatearNumero(m.utilidad)}</td>
                    </>
                  )}
                </tr>
              ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Año</th>
              <td>{formatearNumero(delAnio.ingresos)}</td>
              <td>{formatearNumero(delAnio.gastos)}</td>
              <td>{formatearNumero(delAnio.utilidad)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="ayuda no-imprimir">Toca un mes para abrir su liquidación.</p>
    </section>
  )
}
