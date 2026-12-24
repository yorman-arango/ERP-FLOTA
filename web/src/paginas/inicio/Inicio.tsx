import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import {
  diasDelMes,
  hoyEnOrganizacion,
  liquidacionDelMes,
  listarPendientes,
  listarSaldos,
  opcionesVehiculos,
  type DiaOperacion,
  type FilaLiquidacion,
  type OpcionVehiculo,
  type SaldoPorRecoger,
} from '../../lib/datos'
import { formatearFechaLarga, formatearPesos, nombreMes } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { Cifras } from '../../componentes/Cifras'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'
import { ESTADOS_DIA, LEYENDA_DIAS } from '../operacion/estado'
import { FilaPendiente } from '../pendientes/Pendientes'
import { describirDias } from './dias'

/** Cada tira de días es una consulta: se piden solo las de los buses a la vista. */
const BUSES_POR_PAGINA = 6
const PENDIENTES_VISIBLES = 5

/** Pantalla inicial: cómo va el mes, qué falta por registrar en cada bus y qué hay que atender. */
export function Inicio() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const inicio = useCarga(orgId && admin ? orgId : null, async () => {
    const [hoy, vehiculos] = await Promise.all([hoyEnOrganizacion(orgId!), opcionesVehiculos(orgId!)])
    return { hoy, buses: vehiculos.filter((v) => v.activo) }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (inicio.cargando) return <Cargando />
  if (inicio.error) return <ErrorConReintento mensaje={inicio.error} alReintentar={inicio.recargar} />
  const { hoy, buses } = inicio.datos!

  return (
    <section>
      <div className="titulo-seccion">
        <h1>{formatearFechaLarga(hoy)}</h1>
        {buses.length > 0 && (
          <Link className="boton" to="/operacion">
            Registrar recibo
          </Link>
        )}
      </div>
      {buses.length === 0 ? (
        <p className="vacio">
          Todavía no hay buses. <Link to="/vehiculos/nuevo">Crea el primero</Link>.
        </p>
      ) : (
        <Mes key={orgId} organizacionId={orgId!} hoy={hoy} buses={buses} />
      )}
      <PendientesPrincipales key={`p${orgId}`} organizacionId={orgId!} />
    </section>
  )
}

type PropsMes = { organizacionId: string; hoy: string; buses: OpcionVehiculo[] }

function Mes({ organizacionId, hoy, buses }: PropsMes) {
  const [pagina, setPagina] = useState(1)
  const mes = hoy.slice(0, 7)
  const liquidacion = useCarga(mes, () => liquidacionDelMes(organizacionId, mes))
  const saldos = useCarga('saldos', () => listarSaldos(organizacionId))
  const total = liquidacion.datos?.find((f) => f.tipo === 'total')
  const visibles = buses.slice((pagina - 1) * BUSES_POR_PAGINA, pagina * BUSES_POR_PAGINA)

  return (
    <>
      {liquidacion.error ? (
        <ErrorConReintento mensaje={liquidacion.error} alReintentar={liquidacion.recargar} />
      ) : (
        <Cifras
          cifras={[
            {
              nombre: `Dejó la flota en ${nombreMes(mes)}`,
              valor: total ? formatearPesos(total.utilidad) : '…',
              nota: total ? notaMes(total) : 'Calculando',
            },
            { nombre: 'Producido', valor: total ? formatearPesos(total.producido) : '…' },
            { nombre: 'Gastos', valor: total ? formatearPesos(total.gastos) : '…' },
          ]}
        />
      )}
      <section className="seccion">
        <div className="titulo-seccion">
          <h2>Recibos del mes por bus</h2>
          <ul className="leyenda" style={{ margin: 0 }}>
            {LEYENDA_DIAS.map((e) => (
              <li key={e}>
                <span className={`marca-dia ${e}`} aria-hidden="true" />
                {ESTADOS_DIA[e].texto}
              </li>
            ))}
            <li>
              <span className="marca-dia falta-acpm" aria-hidden="true" />
              Falta el ACPM
            </li>
          </ul>
        </div>
        {saldos.error && <ErrorConReintento mensaje={saldos.error} alReintentar={saldos.recargar} />}
        <ul className="buses">
          {visibles.map((b) => (
            <Bus
              key={b.id}
              bus={b}
              hoy={hoy}
              liquidacion={liquidacion.cargando ? undefined : (liquidacion.datos?.find((f) => f.vehiculo_id === b.id) ?? null)}
              saldo={saldos.cargando ? undefined : (saldos.datos?.find((s) => s.vehiculo_id === b.id) ?? null)}
            />
          ))}
        </ul>
        {buses.length > BUSES_POR_PAGINA && (
          <Paginador pagina={pagina} tamano={BUSES_POR_PAGINA} total={buses.length} alCambiar={setPagina} />
        )}
      </section>
    </>
  )
}

function notaMes(f: FilaLiquidacion): string {
  if (!f.provisional) return 'Mes completo'
  if (f.dias_sin_dato === 0) return 'Provisional'
  return `Provisional, ${f.dias_sin_dato === 1 ? 'falta 1 día' : `faltan ${f.dias_sin_dato} días`} por registrar`
}

type PropsBus = {
  bus: OpcionVehiculo
  hoy: string
  /** undefined = cargando; null = sin movimiento este mes o no se pudo cargar. */
  liquidacion: FilaLiquidacion | null | undefined
  saldo: SaldoPorRecoger | null | undefined
}

function Bus({ bus, hoy, liquidacion, saldo }: PropsBus) {
  const mes = hoy.slice(0, 7)
  const carga = useCarga(`${bus.id}:${mes}`, () => diasDelMes(bus.id, `${mes}-01`))
  const deHoy = carga.datos?.find((d) => d.fecha === hoy)
  return (
    <li className="bus">
      <div className="bus-nombre">
        <strong className="placa">{bus.placa}</strong>
        {bus.movil && <small>móvil {bus.movil}</small>}
      </div>
      {carga.error ? (
        <div className="tira" style={{ display: 'block' }}>
          <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
        </div>
      ) : (
        <Tira bus={bus} mes={mes} dias={carga.datos} />
      )}
      <div className="bus-hoy">{deHoy && <Hoy dia={deHoy} busId={bus.id} placa={bus.placa} />}</div>
      <div className="bus-dato bus-recoger">
        <small>Por recoger</small>
        {!saldo ? (
          <strong>{saldo === null ? '—' : '…'}</strong>
        ) : saldo.saldo === null ? (
          <Link to={`/recogidas/${bus.id}`} aria-label={`Indicar desde cuándo contar lo recogido de ${bus.placa}`}>
            Sin iniciar
          </Link>
        ) : (
          <strong>{formatearPesos(saldo.saldo)}</strong>
        )}
      </div>
      <div className="bus-dato bus-utilidad">
        <small>Dejó</small>
        <strong>{liquidacion === undefined ? '…' : formatearPesos(liquidacion?.utilidad ?? null)}</strong>
      </div>
    </li>
  )
}

function Hoy({ dia, busId, placa }: { dia: DiaOperacion; busId: string; placa: string }) {
  if (dia.estado === 'sin_dato')
    return (
      <Link to={`/operacion/${busId}/${dia.fecha}`} aria-label={`Registrar el recibo de hoy de ${placa}`}>
        Registrar hoy
      </Link>
    )
  return <>Hoy: {ESTADOS_DIA[dia.estado].texto.toLowerCase()}</>
}

/** Un cuadro por día. El texto alternativo dice qué falta, porque aquí el color va sin símbolo. */
function Tira({ bus, mes, dias }: { bus: OpcionVehiculo; mes: string; dias: DiaOperacion[] | undefined }) {
  if (!dias)
    return (
      <div className="tira cargando" aria-hidden="true">
        {Array.from({ length: 31 }, (_, i) => (
          <span key={i} />
        ))}
      </div>
    )
  return (
    <Link className="tira" to={`/operacion?bus=${bus.id}&mes=${mes}`} aria-label={`Ver el mes de ${bus.placa}. ${describirDias(dias)}`}>
      {dias.map((d) => (
        <span
          key={d.fecha}
          className={d.falta_acpm ? `${d.estado} falta-acpm` : d.estado}
          title={`${Number(d.fecha.slice(8))}: ${ESTADOS_DIA[d.estado].texto}${d.falta_acpm ? ', falta el ACPM' : ''}`}
        />
      ))}
    </Link>
  )
}

function PendientesPrincipales({ organizacionId }: { organizacionId: string }) {
  const carga = useCarga('pendientes', () => listarPendientes(organizacionId, 1))
  return (
    <section className="seccion">
      <div className="titulo-seccion">
        <h2>Pendientes</h2>
        {carga.datos && carga.datos.total > PENDIENTES_VISIBLES && <Link to="/pendientes">Ver los {carga.datos.total}</Link>}
      </div>
      {carga.cargando ? (
        <Cargando />
      ) : carga.error ? (
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
      ) : carga.datos!.total === 0 ? (
        <p className="vacio">No hay nada pendiente.</p>
      ) : (
        <ul className="lista">
          {carga.datos!.filas.slice(0, PENDIENTES_VISIBLES).map((p) => (
            <FilaPendiente key={p.clave} pendiente={p} />
          ))}
        </ul>
      )}
    </section>
  )
}
