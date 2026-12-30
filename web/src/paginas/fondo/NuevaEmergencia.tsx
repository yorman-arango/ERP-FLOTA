import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import {
  hoyEnOrganizacion,
  listarCategorias,
  opcionesProveedores,
  opcionesVehiculos,
  porcentajeFondo,
  registrarEmergencia,
  saldosFondo,
  traducirError,
  type Categoria,
  type OpcionVehiculo,
  type Proveedor,
} from '../../lib/datos'
import { formatearPesos, pesosDesdeTexto } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { AvisoRepetido } from '../../componentes/AvisoRepetido'
import { CampoPesos } from '../../componentes/CampoPesos'
import { CampoProveedor, datosProveedor } from '../../componentes/CampoProveedor'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'
import { partePropuesta } from './reparto'

/** Registrar un daño que se pagó con el fondo (/fondo/nueva). */
export function NuevaEmergencia() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const carga = useCarga(orgId && admin ? orgId : null, async () => {
    const hoy = await hoyEnOrganizacion(orgId!)
    const [vehiculos, categorias, proveedores, saldos, porcentaje] = await Promise.all([
      opcionesVehiculos(orgId!),
      listarCategorias(orgId!),
      opcionesProveedores(orgId!),
      saldosFondo(orgId!),
      porcentajeFondo(orgId!, hoy),
    ])
    return { hoy, vehiculos, categorias, proveedores, enFondo: saldos.find((s) => s.tipo === 'total')?.queda ?? 0, porcentaje: porcentaje ?? 0 }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  return <Editor {...carga.datos!} organizacionId={orgId!} />
}

type Props = {
  organizacionId: string
  hoy: string
  vehiculos: OpcionVehiculo[]
  categorias: Categoria[]
  proveedores: Pick<Proveedor, 'id' | 'nombre' | 'activo'>[]
  enFondo: number
  porcentaje: number
}

function Editor({ organizacionId, hoy, vehiculos, categorias, proveedores, enFondo, porcentaje }: Props) {
  const navegar = useNavigate()
  const [f, setF] = useState({
    bus: '',
    fecha: hoy,
    detalle: '',
    categoria: categorias.find((c) => c.codigo === 'mantenimiento' && c.activo)?.id ?? '',
    proveedor: { id: '', nombreNuevo: '' },
    costo: '',
    // null = se usa lo propuesto.
    fondo: null as string | null,
    propio: '',
  })
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const costo = pesosDesdeTexto(f.costo)
  const textoFondo = f.fondo ?? (costo ? String(partePropuesta(costo, porcentaje, enFondo)) : '')
  const fondo = pesosDesdeTexto(textoFondo) ?? 0
  const propio = pesosDesdeTexto(f.propio) ?? 0
  const empresa = (costo ?? 0) - fondo - propio

  function cambiar<K extends keyof typeof f>(campo: K, valor: (typeof f)[K]) {
    setF((a) => ({ ...a, [campo]: valor }))
  }

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    if (costo === null) return
    setOcupado(true)
    setError(null)
    try {
      await registrarEmergencia({
        vehiculo_id: f.bus,
        fecha: f.fecha,
        detalle: f.detalle,
        categoria_id: f.categoria,
        ...datosProveedor(f.proveedor),
        costo_total: costo,
        valor_fondo: fondo,
        valor_propietario: propio,
      })
      navegar('/fondo')
    } catch (err) {
      setError(traducirError(err).message)
      setOcupado(false)
    }
  }

  return (
    <section>
      <p>
        <Link to="/fondo">‹ Volver al fondo</Link>
      </p>
      <h1>Registrar emergencia</h1>
      <p className="ayuda">Hay {formatearPesos(enFondo)} en el fondo.</p>
      <form className="formulario" onSubmit={alEnviar}>
        <label>
          Bus *
          <select required value={f.bus} onChange={(e) => cambiar('bus', e.target.value)}>
            <option value="">Elige un bus…</option>
            {vehiculos
              .filter((v) => v.activo)
              .map((v) => (
                <option key={v.id} value={v.id}>
                  {v.placa}
                  {v.movil ? ` · móvil ${v.movil}` : ''}
                </option>
              ))}
          </select>
        </label>
        <label>
          Qué pasó *
          <input required placeholder="Ej.: choque, puerta trasera" value={f.detalle} onChange={(e) => cambiar('detalle', e.target.value)} />
        </label>
        <label>
          Fecha *
          <input type="date" required max={hoy} value={f.fecha} onChange={(e) => cambiar('fecha', e.target.value)} />
        </label>
        <label>
          Categoría *
          <select required value={f.categoria} onChange={(e) => cambiar('categoria', e.target.value)}>
            <option value="">Elige una categoría…</option>
            {categorias
              .filter((c) => c.activo && c.codigo !== 'acpm')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
          </select>
        </label>
        <CampoProveedor
          proveedores={proveedores}
          valor={f.proveedor}
          alCambiar={(p) => cambiar('proveedor', p)}
          requerido={false}
          textoVacio="Sin proveedor"
        />
        <CampoPesos etiqueta="Cuánto costó en total *" requerido valor={f.costo} alCambiar={(v) => cambiar('costo', v)} />
        <fieldset className="opciones">
          <legend>Quién lo pagó</legend>
          <CampoPesos etiqueta="Puso el fondo *" requerido valor={textoFondo} alCambiar={(v) => cambiar('fondo', v)} />
          <CampoPesos etiqueta="Pusiste tú, aparte del fondo" valor={f.propio} alCambiar={(v) => cambiar('propio', v)} />
          {costo !== null && empresa >= 0 && (
            <p className="ayuda">
              La empresa puso el resto: <strong>{formatearPesos(empresa)}</strong>. Al bus se le cuenta un gasto de{' '}
              <strong>{formatearPesos(fondo + propio)}</strong>.
            </p>
          )}
          {fondo > enFondo && <p><span className="etiqueta alerta">El fondo solo tiene {formatearPesos(enFondo)}</span></p>}
        </fieldset>
        {f.bus && f.fecha && fondo + propio > 0 && (
          <AvisoRepetido
            organizacionId={organizacionId}
            vehiculoId={f.bus}
            valor={fondo + propio}
            fecha={f.fecha}
            consejo="Si es el mismo daño, anula primero ese gasto: aquí se registra otra vez."
          />
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="acciones">
          <button type="submit" disabled={ocupado}>
            {ocupado ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </section>
  )
}
