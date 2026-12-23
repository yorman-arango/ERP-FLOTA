import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  crearPrestamo,
  opcionesConductores,
  opcionesVehiculos,
  prestamosDeRecibo,
  prestamosPorCobrar,
  registrarMovimientoPrestamo,
  traducirError,
  type Deudor,
  type LineaRecibo,
  type OpcionConductor,
  type OpcionVehiculo,
  type Prestamo,
} from '../../lib/datos'
import { formatearPesos, pesosDesdeTexto } from '../../lib/formato'
import { CampoPesos } from '../../componentes/CampoPesos'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'
import { CamposDeudor } from './CamposDeudor'

type PropsRecibo = {
  organizacionId: string
  registroId: string
  conductorId: string | null
  /** El mes está cerrado: no se marca nada más. */
  soloVer: boolean
  /** Descuentos guardados del recibo, con el nombre de su concepto. */
  descuentos: (LineaRecibo & { nombre: string })[]
}

/** Dentro del recibo: qué parte fue un préstamo. El recibo no cambia; esa parte deja de contar como gasto. */
export function PrestamosDelRecibo({ organizacionId, registroId, conductorId, soloVer, descuentos }: PropsRecibo) {
  const carga = useCarga(registroId, async () => {
    const [marcados, abiertos, conductores, vehiculos] = await Promise.all([
      prestamosDeRecibo(registroId),
      prestamosPorCobrar(organizacionId),
      opcionesConductores(organizacionId),
      opcionesVehiculos(organizacionId),
    ])
    return { marcados, abiertos, conductores, vehiculos }
  })
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { marcados, abiertos, conductores, vehiculos } = carga.datos!
  const libres = descuentos.filter((l) => !marcados.some((m) => m.linea_id === l.id))

  return (
    <>
      {marcados.length > 0 && (
        <>
          <h2>Préstamos en este recibo</h2>
          <ul className="lista">
            {marcados.map((m) => (
              <li key={m.id}>
                <div>
                  <strong>{formatearPesos(m.valor)}</strong> · {m.deudor}
                </div>
                <div className="detalle">Salió de «{m.recibo_concepto}» · no cuenta como gasto</div>
                <Link className="enlace-editar" to={`/prestamos/${m.prestamo_id}`} aria-label={`Ver préstamo de ${m.deudor}`}>
                  Ver préstamo
                </Link>
              </li>
            ))}
          </ul>
          {!soloVer && <p className="ayuda">Para cambiar ese valor en el recibo, primero anula la entrega en el préstamo.</p>}
        </>
      )}
      {!soloVer && libres.length > 0 && (
        <details className="plegable">
          <summary>Una parte de este recibo fue un préstamo</summary>
          <Marcar
            organizacionId={organizacionId}
            descuentos={libres}
            abiertos={abiertos}
            conductores={conductores}
            vehiculos={vehiculos}
            conductorId={conductorId}
            alTerminar={carga.recargar}
          />
        </details>
      )}
    </>
  )
}

type PropsMarcar = Pick<PropsRecibo, 'organizacionId' | 'descuentos' | 'conductorId'> & {
  abiertos: Prestamo[]
  conductores: OpcionConductor[]
  vehiculos: OpcionVehiculo[]
  alTerminar: () => void
}

function Marcar({ organizacionId, descuentos, abiertos, conductores, vehiculos, conductorId, alTerminar }: PropsMarcar) {
  const [lineaId, setLineaId] = useState('')
  const [valor, setValor] = useState('')
  const [prestamoId, setPrestamoId] = useState('')
  const [deudor, setDeudor] = useState<Deudor>({ clase: 'conductor', id: conductorId ?? '', nombre: '' })
  const [detalle, setDetalle] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function guardar() {
    const pesos = pesosDesdeTexto(valor)
    if (pesos === null) return setError('Escribe el valor en pesos, sin centavos.')
    const movimiento = { tipo: 'entrega' as const, valor: pesos, fecha_caja: null, linea_id: lineaId }
    setOcupado(true)
    setError(null)
    try {
      if (prestamoId) await registrarMovimientoPrestamo(prestamoId, { ...movimiento, detalle })
      else await crearPrestamo(organizacionId, deudor, detalle, { ...movimiento, detalle: '' })
      alTerminar()
    } catch (e) {
      setError(traducirError(e).message)
      setOcupado(false)
    }
  }

  return (
    <form
      className="formulario"
      onSubmit={(e) => {
        e.preventDefault()
        void guardar()
      }}
    >
      <p className="ayuda">El recibo queda igual. Esa parte deja de contar como gasto del bus y pasa a ser una deuda.</p>
      <label>
        ¿Dónde se anotó? *
        <select
          required
          value={lineaId}
          onChange={(e) => {
            setLineaId(e.target.value)
            setValor(String(descuentos.find((l) => l.id === e.target.value)?.valor ?? ''))
          }}
        >
          <option value="">Elige un descuento…</option>
          {descuentos.map((l) => (
            <option key={l.id} value={l.id}>
              {[l.nombre, l.detalle, formatearPesos(l.valor)].filter(Boolean).join(' · ')}
            </option>
          ))}
        </select>
      </label>
      <CampoPesos etiqueta="¿Cuánto fue préstamo? *" requerido valor={valor} alCambiar={setValor} />
      {abiertos.length > 0 && (
        <label>
          Préstamo
          <select value={prestamoId} onChange={(e) => setPrestamoId(e.target.value)}>
            <option value="">Uno nuevo</option>
            {abiertos.map((p) => (
              <option key={p.id} value={p.id}>
                Sumar al de {[p.deudor, p.detalle, `debe ${formatearPesos(p.saldo)}`].filter(Boolean).join(' · ')}
              </option>
            ))}
          </select>
        </label>
      )}
      {!prestamoId && <CamposDeudor valor={deudor} conductores={conductores} vehiculos={vehiculos} alCambiar={setDeudor} />}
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
        <button type="submit" className="secundario" disabled={ocupado}>
          {ocupado ? 'Guardando…' : 'Marcar como préstamo'}
        </button>
      </div>
    </form>
  )
}
