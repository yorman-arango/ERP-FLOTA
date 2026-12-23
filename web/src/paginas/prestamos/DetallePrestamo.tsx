import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import {
  anularMovimientoPrestamo,
  corregirPrestamo,
  hoyEnOrganizacion,
  movimientosDePrestamo,
  obtenerPrestamo,
  opcionesConductores,
  opcionesVehiculos,
  registrarMovimientoPrestamo,
  traducirError,
  type DatosMovimiento,
  type MovimientoPrestamo,
  type OpcionConductor,
  type OpcionVehiculo,
  type Prestamo,
} from '../../lib/datos'
import { formatearFecha, formatearPesos, pesosDesdeTexto } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { CampoPesos } from '../../componentes/CampoPesos'
import { Cargando } from '../../componentes/Cargando'
import { ConMotivo } from '../../componentes/ConMotivo'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'
import { CamposDeudor } from './CamposDeudor'
import { deudorDe, ESTADOS_PRESTAMO } from './estado'

/** Un préstamo con sus entregas y abonos (/prestamos/:id). */
export function DetallePrestamo() {
  const { id } = useParams()
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const carga = useCarga(orgId && admin ? `${orgId}:${id}` : null, async () => {
    const [prestamo, movimientos, conductores, vehiculos, hoy] = await Promise.all([
      obtenerPrestamo(orgId!, id!),
      movimientosDePrestamo(id!),
      opcionesConductores(orgId!),
      opcionesVehiculos(orgId!),
      hoyEnOrganizacion(orgId!),
    ])
    return { prestamo, movimientos, conductores, vehiculos, hoy }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { prestamo: p, movimientos, conductores, vehiculos, hoy } = carga.datos!

  /** Ejecuta y vuelve a leer: el saldo siempre viene de la base de datos. */
  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      carga.recargar()
    } catch (e) {
      setError(traducirError(e).message)
    } finally {
      setOcupado(false)
    }
  }
  const registrar = (datos: DatosMovimiento) => void ejecutar(() => registrarMovimientoPrestamo(p.id, datos))

  return (
    <section>
      <p>
        <Link to="/prestamos">‹ Volver a préstamos</Link>
      </p>
      <h1>Préstamo a {p.deudor}</h1>
      <p>
        <span className={ESTADOS_PRESTAMO[p.estado].clase}>{ESTADOS_PRESTAMO[p.estado].nombre}</span> {p.detalle}
      </p>
      <dl className="totales">
        <div>
          <dt>Prestado</dt>
          <dd>{formatearPesos(p.entregado)}</dd>
        </div>
        <div>
          <dt>Devuelto</dt>
          <dd>{formatearPesos(p.abonado)}</dd>
        </div>
        <div className="total-final">
          <dt>Falta por devolver</dt>
          <dd>{formatearPesos(p.saldo)}</dd>
        </div>
      </dl>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {p.saldo > 0 && (
        <FormularioMovimiento key={`abono:${p.saldo}`} tipo="abono" inicial={String(p.saldo)} hoy={hoy} ocupado={ocupado} alGuardar={registrar} />
      )}
      <details className="plegable" key={`entrega:${p.entregado}`}>
        <summary>Se le prestó más</summary>
        <FormularioMovimiento tipo="entrega" inicial="" hoy={hoy} ocupado={ocupado} alGuardar={registrar} />
      </details>

      <section className="seccion">
        <h2>Movimientos</h2>
        <ul className="lista">
          {movimientos.map((m) => (
            <FilaMovimiento
              key={m.id}
              movimiento={m}
              ocupado={ocupado}
              alAnular={(motivo) => void ejecutar(() => anularMovimientoPrestamo(m.id, motivo))}
            />
          ))}
        </ul>
      </section>

      <details className="plegable seccion" key={`datos:${p.deudor}:${p.detalle}`}>
        <summary>Corregir a quién se le prestó o el detalle</summary>
        <Corregir
          prestamo={p}
          conductores={conductores}
          vehiculos={vehiculos}
          ocupado={ocupado}
          alGuardar={(deudor, detalle) => void ejecutar(() => corregirPrestamo(p.id, deudor, detalle))}
        />
      </details>
    </section>
  )
}

type PropsFila = { movimiento: MovimientoPrestamo; ocupado: boolean; alAnular: (motivo: string) => void }

function FilaMovimiento({ movimiento: m, ocupado, alAnular }: PropsFila) {
  const entrega = m.tipo === 'entrega'
  return (
    <li className={m.anulado_en ? 'inactivo' : ''}>
      <div>
        <strong>{formatearPesos(m.valor)}</strong> · {entrega ? 'Se le prestó' : 'Devolvió'}{' '}
        {m.linea_id && <span className="etiqueta">Recibo</span>}
        {m.anulado_en && <span className="etiqueta apagada">Anulado</span>}
      </div>
      <div className="detalle">
        {[
          formatearFecha(m.fecha_caja),
          m.recibo_placa && `${m.recibo_concepto} del bus ${m.recibo_placa}`,
          m.detalle,
          m.anulado_motivo && `motivo: ${m.anulado_motivo}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </div>
      {m.linea_id && !m.anulado_en && (
        <Link
          className="enlace-editar"
          to={`/operacion/${m.recibo_vehiculo_id}/${m.fecha_caja}`}
          aria-label={`Ver recibo del ${formatearFecha(m.fecha_caja)}`}
        >
          Ver recibo
        </Link>
      )}
      {!m.anulado_en && (
        <div className="acciones-fila">
          <ConMotivo
            titulo={entrega ? 'Anular esta entrega' : 'Anular este abono'}
            ayuda={
              m.linea_id
                ? 'El recibo no cambia: ese valor vuelve a contar como gasto.'
                : `Queda guardado como anulado y ${entrega ? 'deja de deberse' : 'se vuelve a deber'} ese valor.`
            }
            boton="Confirmar anulación"
            ocupado={ocupado}
            alConfirmar={alAnular}
          />
        </div>
      )}
    </li>
  )
}

type PropsMovimiento = {
  tipo: DatosMovimiento['tipo']
  inicial: string
  hoy: string
  ocupado: boolean
  alGuardar: (datos: DatosMovimiento) => void
}

function FormularioMovimiento({ tipo, inicial, hoy, ocupado, alGuardar }: PropsMovimiento) {
  const [valor, setValor] = useState(inicial)
  const [fecha, setFecha] = useState(hoy)
  const [detalle, setDetalle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const abono = tipo === 'abono'
  return (
    <form
      className="formulario formulario-seccion"
      onSubmit={(e) => {
        e.preventDefault()
        const pesos = pesosDesdeTexto(valor)
        setError(pesos === null ? 'Escribe el valor en pesos, sin centavos.' : null)
        if (pesos !== null) alGuardar({ tipo, valor: pesos, fecha_caja: fecha, detalle })
      }}
    >
      {abono && <h2>Registrar un abono</h2>}
      {!abono && <p className="ayuda">Si la plata salió de un recibo, márcalo desde ese recibo.</p>}
      <CampoPesos etiqueta={abono ? 'Cuánto devolvió *' : 'Cuánto se le prestó *'} requerido valor={valor} alCambiar={setValor} />
      <label>
        Fecha *
        <input type="date" required max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </label>
      <label>
        Detalle
        <input value={detalle} onChange={(e) => setDetalle(e.target.value)} />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="acciones">
        <button type="submit" disabled={ocupado}>
          {ocupado ? 'Guardando…' : abono ? 'Registrar abono' : 'Registrar entrega'}
        </button>
      </div>
    </form>
  )
}

type PropsCorregir = {
  prestamo: Prestamo
  conductores: OpcionConductor[]
  vehiculos: OpcionVehiculo[]
  ocupado: boolean
  alGuardar: (deudor: ReturnType<typeof deudorDe>, detalle: string) => void
}

function Corregir({ prestamo, conductores, vehiculos, ocupado, alGuardar }: PropsCorregir) {
  const [deudor, setDeudor] = useState(() => deudorDe(prestamo))
  const [detalle, setDetalle] = useState(prestamo.detalle ?? '')
  return (
    <form
      className="formulario"
      onSubmit={(e) => {
        e.preventDefault()
        alGuardar(deudor, detalle)
      }}
    >
      <p className="ayuda">Para corregir un valor o una fecha, anula ese movimiento y regístralo de nuevo.</p>
      <CamposDeudor valor={deudor} conductores={conductores} vehiculos={vehiculos} alCambiar={setDeudor} />
      <label>
        Detalle
        <input value={detalle} onChange={(e) => setDetalle(e.target.value)} />
      </label>
      <div className="acciones">
        <button type="submit" className="secundario" disabled={ocupado}>
          Guardar cambios
        </button>
      </div>
    </form>
  )
}
