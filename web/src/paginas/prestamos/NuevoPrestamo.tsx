import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import {
  crearPrestamo,
  hoyEnOrganizacion,
  opcionesConductores,
  opcionesVehiculos,
  traducirError,
  type Deudor,
  type OpcionConductor,
  type OpcionVehiculo,
} from '../../lib/datos'
import { pesosDesdeTexto } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { CampoPesos } from '../../componentes/CampoPesos'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'
import { CamposDeudor } from './CamposDeudor'

/** Préstamo nuevo con su primera entrega (/prestamos/nuevo). */
export function NuevoPrestamo() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const carga = useCarga(orgId && admin ? orgId : null, async () => {
    const [conductores, vehiculos, hoy] = await Promise.all([
      opcionesConductores(orgId!),
      opcionesVehiculos(orgId!),
      hoyEnOrganizacion(orgId!),
    ])
    return { conductores, vehiculos, hoy }
  })
  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  return (
    <section>
      <p>
        <Link to="/prestamos">‹ Volver a préstamos</Link>
      </p>
      <h1>Registrar préstamo</h1>
      <p className="ayuda">
        Si la plata salió de un recibo, no lo registres aquí: abre ese recibo y toca «Una parte de este recibo fue un préstamo».
      </p>
      <Formulario organizacionId={orgId!} {...carga.datos!} />
    </section>
  )
}

type PropsFormulario = { organizacionId: string; conductores: OpcionConductor[]; vehiculos: OpcionVehiculo[]; hoy: string }

function Formulario({ organizacionId, conductores, vehiculos, hoy }: PropsFormulario) {
  const navegar = useNavigate()
  const [deudor, setDeudor] = useState<Deudor>({ clase: 'conductor', id: '', nombre: '' })
  const [valor, setValor] = useState('')
  const [fecha, setFecha] = useState(hoy)
  const [detalle, setDetalle] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function guardar() {
    const pesos = pesosDesdeTexto(valor)
    if (pesos === null) return setError('Escribe el valor en pesos, sin centavos.')
    setOcupado(true)
    setError(null)
    try {
      const id = await crearPrestamo(organizacionId, deudor, detalle, { tipo: 'entrega', valor: pesos, fecha_caja: fecha, detalle: '' })
      navegar(`/prestamos/${id}`, { replace: true })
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
      <CamposDeudor valor={deudor} conductores={conductores} vehiculos={vehiculos} alCambiar={setDeudor} />
      <CampoPesos etiqueta="Valor prestado *" requerido valor={valor} alCambiar={setValor} />
      <label>
        Fecha en que se entregó *
        <input type="date" required max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </label>
      <label>
        Detalle
        <input placeholder="Ej.: para una multa" value={detalle} onChange={(e) => setDetalle(e.target.value)} />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="acciones">
        <button type="submit" disabled={ocupado}>
          {ocupado ? 'Guardando…' : 'Registrar préstamo'}
        </button>
      </div>
    </form>
  )
}
