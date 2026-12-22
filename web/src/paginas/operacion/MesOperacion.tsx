import { Link, Navigate, useSearchParams } from 'react-router-dom'
import {
  hoyEnOrganizacion,
  obtenerMes,
  opcionesVehiculos,
  type DiaOperacion,
  type EstadoDia,
  type OpcionVehiculo,
  type ResumenMes,
} from '../../lib/datos'
import { diaDeLaSemana, formatearFecha, formatearPesos, nombreMes, sumarMeses } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'

// El símbolo acompaña siempre al color: no todos distinguen los colores.
const ESTADOS: Record<EstadoDia, { texto: string; simbolo: string }> = {
  cuadra: { texto: 'Cuadra', simbolo: '✓' },
  aceptado: { texto: 'Diferencia aceptada', simbolo: '≈' },
  por_revisar: { texto: 'Por revisar', simbolo: '!' },
  no_trabajo: { texto: 'No trabajó', simbolo: '–' },
  sin_dato: { texto: 'Sin dato', simbolo: '?' },
  futuro: { texto: 'Por venir', simbolo: '' },
}
const LEYENDA: EstadoDia[] = ['cuadra', 'aceptado', 'por_revisar', 'no_trabajo', 'sin_dato']
const SEMANA = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

/** Mes de un bus (/operacion?bus=…&mes=2026-10): estado de cada día y totales. */
export function MesOperacion() {
  const { organizacionActiva } = useSesion()
  const orgId = organizacionActiva?.id
  const admin = puedeAdministrar(organizacionActiva)
  const [parametros, setParametros] = useSearchParams()
  const inicio = useCarga(orgId && admin ? orgId : null, async () => {
    const [vehiculos, hoy] = await Promise.all([opcionesVehiculos(orgId!), hoyEnOrganizacion(orgId!)])
    return { vehiculos, hoy }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (inicio.cargando) return <Cargando />
  if (inicio.error) return <ErrorConReintento mensaje={inicio.error} alReintentar={inicio.recargar} />
  const { vehiculos, hoy } = inicio.datos!
  const bus = vehiculos.find((v) => v.id === parametros.get('bus')) ?? vehiculos.find((v) => v.activo) ?? vehiculos[0]
  const pedido = parametros.get('mes')
  const mes = pedido && /^\d{4}-(0[1-9]|1[0-2])$/.test(pedido) ? pedido : hoy.slice(0, 7)

  if (!bus)
    return (
      <section>
        <h1>Registro diario</h1>
        <p className="vacio">
          Todavía no hay buses. <Link to="/vehiculos/nuevo">Crea el primero</Link>.
        </p>
      </section>
    )

  const ir = (busId: string, nuevoMes: string) => setParametros({ bus: busId, mes: nuevoMes })

  return (
    <section>
      <h1>Registro diario</h1>
      <div className="filtros">
        <label>
          Bus
          <select value={bus.id} onChange={(e) => ir(e.target.value, mes)}>
            {vehiculos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.placa}
                {v.movil ? ` · móvil ${v.movil}` : ''}
                {v.activo ? '' : ' (inactivo)'}
              </option>
            ))}
          </select>
        </label>
        <div className="navegar-mes">
          <button className="secundario" aria-label="Mes anterior" onClick={() => ir(bus.id, sumarMeses(mes, -1))}>
            ‹
          </button>
          <strong aria-live="polite">{nombreMes(mes)}</strong>
          <button
            className="secundario"
            aria-label="Mes siguiente"
            disabled={mes >= hoy.slice(0, 7)}
            onClick={() => ir(bus.id, sumarMeses(mes, 1))}
          >
            ›
          </button>
        </div>
      </div>
      <Mes key={`${bus.id}:${mes}`} bus={bus} mes={mes} hoy={hoy} />
    </section>
  )
}

function Mes({ bus, mes, hoy }: { bus: OpcionVehiculo; mes: string; hoy: string }) {
  const carga = useCarga(`${bus.id}:${mes}`, () => obtenerMes(bus.id, `${mes}-01`))
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { dias, resumen } = carga.datos!
  const pendientes = dias.filter((d) => d.estado === 'por_revisar' || d.falta_acpm)

  return (
    <>
      <div className="calendario" aria-label={`Días de ${nombreMes(mes)}`}>
        {SEMANA.map((d, i) => (
          <span key={i} className="calendario-titulo" aria-hidden="true">
            {d}
          </span>
        ))}
        {dias.map((d, i) => (
          <Dia key={d.fecha} dia={d} busId={bus.id} esHoy={d.fecha === hoy} columna={i === 0 ? diaDeLaSemana(d.fecha) : undefined} />
        ))}
      </div>
      <ul className="leyenda">
        {LEYENDA.map((e) => (
          <li key={e}>
            <span className={`marca-dia ${e}`} aria-hidden="true">
              {ESTADOS[e].simbolo}
            </span>
            {ESTADOS[e].texto}
          </li>
        ))}
        <li>
          <span className="marca-dia" aria-hidden="true">
            ⛽
          </span>
          Falta el ACPM
        </li>
      </ul>

      {pendientes.length > 0 && (
        <section className="seccion">
          <h2>Para revisar</h2>
          <ul className="lista">
            {pendientes.map((d) => (
              <li key={d.fecha}>
                <strong>{formatearFecha(d.fecha)}</strong>
                <div className="detalle">{motivos(d)}</div>
                <Link className="enlace-editar" to={`/operacion/${bus.id}/${d.fecha}`} aria-label={`Abrir ${formatearFecha(d.fecha)}`}>
                  Abrir
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Resumen resumen={resumen} />
    </>
  )
}

function motivos(d: DiaOperacion): string {
  const partes: string[] = []
  if (d.estado === 'por_revisar') {
    const dif = d.diferencia_neto ?? 0
    // Puede fallar también el total o el sueldo: la causa completa se explica dentro del recibo.
    partes.push('No cuadra')
    if (dif !== 0) partes.push(`En el neto ${dif > 0 ? 'faltan' : 'sobran'} ${formatearPesos(Math.abs(dif))}`)
  }
  if (d.falta_acpm) partes.push('Falta el ACPM')
  return partes.join(' · ')
}

type PropsDia = { dia: DiaOperacion; busId: string; esHoy: boolean; columna?: number }

function Dia({ dia, busId, esHoy, columna }: PropsDia) {
  const estado = ESTADOS[dia.estado]
  const numero = Number(dia.fecha.slice(8))
  const estilo = columna ? { gridColumnStart: columna } : undefined
  if (dia.estado === 'futuro')
    return (
      <span className="dia futuro" style={estilo}>
        {numero}
      </span>
    )
  return (
    <Link
      to={`/operacion/${busId}/${dia.fecha}`}
      className={`dia ${dia.estado}${esHoy ? ' hoy' : ''}`}
      style={estilo}
      aria-label={`${formatearFecha(dia.fecha)}: ${estado.texto}${dia.falta_acpm ? ', falta el ACPM' : ''}`}
    >
      <span>{numero}</span>
      <span className="dia-simbolo" aria-hidden="true">
        {estado.simbolo}
        {dia.falta_acpm && '⛽'}
      </span>
    </Link>
  )
}

function Resumen({ resumen: r }: { resumen: ResumenMes }) {
  const falta = [
    r.dias_sin_dato > 0 && `${r.dias_sin_dato} sin dato`,
    r.dias_por_revisar > 0 && `${r.dias_por_revisar} por revisar`,
    r.dias_sin_acpm > 0 && `${r.dias_sin_acpm} sin ACPM`,
  ].filter(Boolean)
  const filas: [string, string][] = [
    ['Pasajeros', r.pasajeros.toLocaleString('es-CO')],
    ['Viajes', r.viajes.toLocaleString('es-CO')],
    ['Recogido', formatearPesos(r.total_recibo)],
    ['Sueldo del conductor', formatearPesos(r.sueldo)],
    ['Otros descuentos', formatearPesos(r.otros_descuentos)],
    ['ACPM pagado con el producido', formatearPesos(r.acpm_producido)],
  ]
  if (r.adiciones > 0) filas.push(['Reposiciones y otras sumas', formatearPesos(r.adiciones)])
  filas.push(['Neto que da la cuenta', formatearPesos(r.neto_calculado)], ['Neto según los recibos', formatearPesos(r.neto_recibo)])
  if (r.acpm_otro > 0) filas.push(['ACPM pagado por otro medio (no baja el neto)', formatearPesos(r.acpm_otro)])

  return (
    <section className="seccion">
      <div className="titulo-seccion">
        <h2>Totales del mes</h2>
        {r.provisional && <span className="etiqueta alerta">Provisional</span>}
      </div>
      <p className="ayuda">
        {r.dias_trabajados} días trabajados y {r.dias_no_trabajados} sin trabajar.
        {falta.length > 0 && ` Pendientes: ${falta.join(', ')}.`}
      </p>
      <dl className="totales">
        {filas.map(([nombre, valor]) => (
          <div key={nombre}>
            <dt>{nombre}</dt>
            <dd>{valor}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
