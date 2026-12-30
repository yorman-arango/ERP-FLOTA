import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { apartadosDelMes, hoyEnOrganizacion, type FilaApartado } from '../../lib/datos'
import { esMes, formatearPesos, nombreMes, sumarMeses } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { Cifras } from '../../componentes/Cifras'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { NavegarMes } from '../../componentes/NavegarMes'
import { useCarga } from '../../componentes/useCarga'

/** Lo separado cada día para la tarjeta integral y el fondo, acumulado por mes (/anticipos?mes=2026-10). */
export function Anticipos() {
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

  return (
    <section>
      <h1>Anticipos y fondo</h1>
      <div className="filtros">
        <NavegarMes mes={mes} mesActual={mesActual} alCambiar={(m) => setParametros({ mes: m })} />
      </div>
      <Mes key={`${orgId}:${mes}`} organizacionId={orgId!} mes={mes} />
    </section>
  )
}

function Mes({ organizacionId, mes }: { organizacionId: string; mes: string }) {
  const carga = useCarga('mes', () => apartadosDelMes(organizacionId, mes))
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const total = carga.datos!.find((f) => f.tipo === 'total')
  const buses = carga.datos!.filter((f) => f.tipo === 'vehiculo')
  if (!total)
    return (
      <p className="vacio">
        Todavía no hay buses. <Link to="/vehiculos/nuevo">Crea el primero</Link>.
      </p>
    )
  return (
    <>
      <Cifras
        cifras={[
          {
            nombre: 'Acumulado de anticipos',
            valor: formatearPesos(total.anticipo),
            nota: (
              <>
                Para la <Link to={`/tarjetas?mes=${mes}`}>tarjeta integral de {nombreMes(mes)}</Link>, que se paga en {nombreMes(sumarMeses(mes, 1))}
              </>
            ),
          },
          { nombre: 'Aportes al fondo este mes', valor: formatearPesos(total.fondo), nota: <Link to="/fondo">Ver cuánto hay en el fondo</Link> },
        ]}
      />
      <h2>Por bus</h2>
      <ul className="lista">
        {buses.map((b) => (
          <li key={b.vehiculo_id}>
            <div>
              <strong className="placa">{b.placa}</strong>
              {b.movil && `móvil ${b.movil}`}
            </div>
            <div className="valor">{formatearPesos(b.anticipo)}</div>
            <div className="detalle">{detalle(b)}</div>
            <Link className="enlace-editar" to={`/operacion?bus=${b.vehiculo_id}&mes=${mes}`} aria-label={`Ver los días de ${b.placa}`}>
              Ver días
            </Link>
          </li>
        ))}
      </ul>
      <p className="ayuda">Se escriben en el recibo de cada día. No son gastos: no bajan lo que dejó el bus.</p>
    </>
  )
}

function detalle(b: FilaApartado): string {
  const dias = b.dias_con_anticipo === 1 ? '1 día con anticipo' : `${b.dias_con_anticipo} días con anticipo`
  return `${dias} · fondo ${formatearPesos(b.fondo)}`
}
