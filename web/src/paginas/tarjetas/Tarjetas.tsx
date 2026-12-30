import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { hoyEnOrganizacion, tarjetasDelMes, type FilaTarjetaMes } from '../../lib/datos'
import { esMes, formatearFecha, formatearPesos, nombreMes, sumarMeses } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { Cifras } from '../../componentes/Cifras'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { NavegarMes } from '../../componentes/NavegarMes'
import { useCarga } from '../../componentes/useCarga'

/** Tarjetas integrales de un mes de servicio y cuánto falta por pagar (/tarjetas?mes=2026-10). */
export function Tarjetas() {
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
  // Se paga a mes vencido: la que interesa es la del mes pasado.
  const mes = pedido && esMes(pedido) && pedido <= mesActual ? pedido : sumarMeses(mesActual, -1)

  return (
    <section>
      <div className="titulo-seccion">
        <h1>Tarjeta integral</h1>
        <Link className="boton" to="/tarjetas/nueva">
          Subir tarjeta
        </Link>
      </div>
      <div className="filtros">
        <NavegarMes mes={mes} mesActual={mesActual} alCambiar={(m) => setParametros({ mes: m })} />
      </div>
      <Mes key={`${orgId}:${mes}`} organizacionId={orgId!} mes={mes} />
    </section>
  )
}

function Mes({ organizacionId, mes }: { organizacionId: string; mes: string }) {
  const carga = useCarga('mes', () => tarjetasDelMes(organizacionId, mes))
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
  const sinTarjeta = buses.filter((b) => !b.tarjeta_id).length
  return (
    <>
      <p className="ayuda">
        Servicio de {nombreMes(mes)}: se paga en {nombreMes(sumarMeses(mes, 1))}.
      </p>
      <Cifras
        cifras={[
          {
            nombre: 'Falta por pagar',
            valor: formatearPesos(total.por_pagar),
            nota: sinTarjeta > 0 && (sinTarjeta === 1 ? 'Falta la tarjeta de 1 bus' : `Faltan las tarjetas de ${sinTarjeta} buses`),
          },
          { nombre: 'Valor de las tarjetas', valor: formatearPesos(total.total) },
          { nombre: 'Anticipos del mes', valor: formatearPesos(total.anticipos), nota: <Link to={`/anticipos?mes=${mes}`}>Ver anticipos</Link> },
        ]}
      />
      <h2>Por bus</h2>
      <ul className="lista">
        {buses.map((b) => (
          <li key={b.vehiculo_id}>
            <div>
              <strong className="placa">{b.placa}</strong>
              <Estado fila={b} />
            </div>
            <div className="valor">{formatearPesos(b.por_pagar)}</div>
            <div className="detalle">{detalle(b)}</div>
            {b.tarjeta_id ? (
              <Link className="enlace-editar" to={`/tarjetas/${b.tarjeta_id}`} aria-label={`Abrir la tarjeta de ${b.placa}`}>
                Abrir
              </Link>
            ) : (
              <Link className="enlace-editar" to={`/tarjetas/nueva?bus=${b.vehiculo_id}`} aria-label={`Subir la tarjeta de ${b.placa}`}>
                Subir
              </Link>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

function Estado({ fila }: { fila: FilaTarjetaMes }) {
  if (!fila.tarjeta_id) return <span className="etiqueta alerta">Sin tarjeta</span>
  if (fila.por_pagar! > 0) return <span className="etiqueta alerta">Por pagar</span>
  return <span className="etiqueta">{fila.pago_fecha ? `Pagada el ${formatearFecha(fila.pago_fecha)}` : 'Cubierta'}</span>
}

function detalle(b: FilaTarjetaMes): string {
  return [
    b.total !== null && `tarjeta ${formatearPesos(b.total)}`,
    `anticipos ${formatearPesos(b.anticipos)}`,
    b.saldo_anterior > 0 && `sobró del mes anterior ${formatearPesos(b.saldo_anterior)}`,
    b.sobra !== null && b.sobra > 0 && `sobran ${formatearPesos(b.sobra)}`,
  ]
    .filter(Boolean)
    .join(' · ')
}
