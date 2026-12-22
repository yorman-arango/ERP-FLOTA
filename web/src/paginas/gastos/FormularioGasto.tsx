import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  anularGasto,
  gastosParecidos,
  guardarGasto,
  hoyEnOrganizacion,
  listarCategorias,
  obtenerGasto,
  opcionesProveedores,
  opcionesVehiculos,
  traducirError,
  type Categoria,
  type Gasto,
  type OpcionVehiculo,
  type Proveedor,
} from '../../lib/datos'
import { formatearFecha, pesosDesdeTexto } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { CampoPesos } from '../../componentes/CampoPesos'
import { Cargando } from '../../componentes/Cargando'
import { ConMotivo } from '../../componentes/ConMotivo'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'

const GENERAL = 'general'
const NUEVO = 'nuevo'

/** Registrar o corregir un gasto (/gastos/nuevo?bus=… y /gastos/:id). */
export function FormularioGasto() {
  const { id } = useParams()
  const [parametros] = useSearchParams()
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const carga = useCarga(orgId && admin ? `${orgId}:${id ?? NUEVO}` : null, async () => {
    const [vehiculos, categorias, proveedores, hoy, gasto] = await Promise.all([
      opcionesVehiculos(orgId!),
      listarCategorias(orgId!),
      opcionesProveedores(orgId!),
      hoyEnOrganizacion(orgId!),
      id ? obtenerGasto(orgId!, id) : null,
    ])
    return { vehiculos, categorias, proveedores, hoy, gasto }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { gasto, vehiculos } = carga.datos!
  const busPedido = vehiculos.find((v) => v.id === parametros.get('bus'))?.id ?? ''

  if (gasto?.anulado_en)
    return (
      <section>
        <h1>Gasto anulado</h1>
        <p>Motivo: {gasto.anulado_motivo}</p>
        <Link to="/gastos">‹ Volver a gastos</Link>
      </section>
    )
  return <Editor key={gasto?.id ?? NUEVO} {...carga.datos!} organizacionId={orgId!} busPedido={busPedido} />
}

type PropsEditor = {
  organizacionId: string
  vehiculos: OpcionVehiculo[]
  categorias: Categoria[]
  proveedores: Pick<Proveedor, 'id' | 'nombre' | 'activo'>[]
  hoy: string
  gasto: Gasto | null
  busPedido: string
}

function Editor({ organizacionId, vehiculos, categorias, proveedores, hoy, gasto, busPedido }: PropsEditor) {
  const navegar = useNavigate()
  const [f, setF] = useState({
    bus: gasto ? (gasto.vehiculo_id ?? GENERAL) : busPedido,
    categoria: gasto?.categoria_id ?? '',
    valor: gasto ? String(gasto.valor) : '',
    fecha: gasto?.fecha_servicio ?? hoy,
    pagado: gasto ? gasto.fecha_caja !== null : true,
    // Vacía = se pagó el mismo día del gasto.
    fechaPago: gasto?.fecha_caja && gasto.fecha_caja !== gasto.fecha_servicio ? gasto.fecha_caja : '',
    proveedor: gasto?.proveedor_id ?? '',
    proveedorNuevo: '',
    detalle: gasto?.detalle ?? '',
  })
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const valor = pesosDesdeTexto(f.valor)
  const vehiculoId = f.bus === GENERAL ? null : f.bus

  function cambiar<K extends keyof typeof f>(campo: K, nuevo: (typeof f)[K]) {
    setF((a) => ({ ...a, [campo]: nuevo }))
  }

  const volver = (fecha: string) => navegar(`/gastos?ver=${vehiculoId ?? 'generales'}&mes=${fecha.slice(0, 7)}`)

  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      volver(f.fecha)
    } catch (e) {
      setError(traducirError(e).message)
      setOcupado(false)
    }
  }

  function alEnviar(e: FormEvent) {
    e.preventDefault()
    if (valor === null) return
    void ejecutar(() =>
      guardarGasto({
        id: gasto?.id,
        organizacion_id: organizacionId,
        vehiculo_id: vehiculoId,
        categoria_id: f.categoria,
        proveedor_id: f.proveedor && f.proveedor !== NUEVO ? f.proveedor : null,
        proveedor_nuevo: f.proveedor === NUEVO ? f.proveedorNuevo : null,
        valor,
        fecha_servicio: f.fecha,
        fecha_caja: f.pagado ? f.fechaPago || f.fecha : null,
        detalle: f.detalle.trim() || null,
      }),
    )
  }

  return (
    <section>
      <p>
        <Link to={`/gastos${gasto ? `?ver=${gasto.vehiculo_id ?? 'generales'}&mes=${gasto.fecha_servicio.slice(0, 7)}` : ''}`}>
          ‹ Volver a gastos
        </Link>
      </p>
      <h1>{gasto ? 'Corregir gasto' : 'Registrar gasto'}</h1>
      <p className="ayuda">El ACPM y lo que ya viene en el recibo diario no se registran aquí: se suman solos.</p>
      <form className="formulario" onSubmit={alEnviar}>
        <label>
          Bus *
          <select required value={f.bus} onChange={(e) => cambiar('bus', e.target.value)}>
            <option value="">Elige un bus…</option>
            <option value={GENERAL}>Gasto general (no es de un bus)</option>
            {vehiculos
              .filter((v) => v.activo || v.id === f.bus)
              .map((v) => (
                <option key={v.id} value={v.id}>
                  {v.placa}
                  {v.movil ? ` · móvil ${v.movil}` : ''}
                </option>
              ))}
          </select>
        </label>
        <label>
          Categoría *
          <select required value={f.categoria} onChange={(e) => cambiar('categoria', e.target.value)}>
            <option value="">Elige una categoría…</option>
            {categorias
              .filter((c) => c.codigo !== 'acpm' && (c.activo || c.id === f.categoria))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
          </select>
        </label>
        <CampoPesos etiqueta="Valor *" requerido valor={f.valor} alCambiar={(v) => cambiar('valor', v)} />
        <label>
          Fecha del gasto *
          <input type="date" required max={hoy} value={f.fecha} onChange={(e) => cambiar('fecha', e.target.value)} />
          <small className="ayuda">Cuenta en el mes de esta fecha, aunque se pague después.</small>
        </label>
        <label>
          Detalle
          <input placeholder="Ej.: cambio de aceite" value={f.detalle} onChange={(e) => cambiar('detalle', e.target.value)} />
        </label>
        <fieldset className="opciones en-linea">
          <legend>¿Ya se pagó?</legend>
          <label className="casilla">
            <input type="radio" name="pagado" checked={f.pagado} onChange={() => cambiar('pagado', true)} />
            Ya se pagó
          </label>
          <label className="casilla">
            <input type="radio" name="pagado" checked={!f.pagado} onChange={() => cambiar('pagado', false)} />
            Se debe
          </label>
        </fieldset>
        {f.pagado && (
          <label>
            Fecha de pago
            <input type="date" max={hoy} value={f.fechaPago} onChange={(e) => cambiar('fechaPago', e.target.value)} />
            <small className="ayuda">Déjala vacía si se pagó el mismo día.</small>
          </label>
        )}
        <label>
          Proveedor {f.pagado ? '' : '*'}
          <select required={!f.pagado} value={f.proveedor} onChange={(e) => cambiar('proveedor', e.target.value)}>
            <option value="">{f.pagado ? 'Sin proveedor' : 'Elige a quién se le debe…'}</option>
            <option value={NUEVO}>Proveedor nuevo…</option>
            {proveedores
              .filter((p) => p.activo || p.id === f.proveedor)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
          </select>
        </label>
        {f.proveedor === NUEVO && (
          <label>
            Nombre del proveedor *
            <input required value={f.proveedorNuevo} onChange={(e) => cambiar('proveedorNuevo', e.target.value)} />
          </label>
        )}
        {f.bus && f.fecha && valor !== null && valor > 0 && (
          <Parecidos organizacionId={organizacionId} vehiculoId={vehiculoId} valor={valor} fecha={f.fecha} excluir={gasto?.id} />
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
      {gasto && (
        <div className="seccion">
          <ConMotivo
            titulo="Anular este gasto"
            ayuda="Para un gasto repetido o que no existió. Queda guardado como anulado y deja de sumar."
            boton="Anular gasto"
            ocupado={ocupado}
            alConfirmar={(motivo) => void ejecutar(() => anularGasto(gasto.id, motivo))}
          />
        </div>
      )}
    </section>
  )
}

type PropsParecidos = { organizacionId: string; vehiculoId: string | null; valor: number; fecha: string; excluir?: string }

/** Avisa si ya hay un gasto igual y cercano. Espera a que la persona deje de escribir; nunca impide guardar. */
function Parecidos({ organizacionId, vehiculoId, valor, fecha, excluir }: PropsParecidos) {
  const clave = `${vehiculoId}:${valor}:${fecha}`
  const [estable, setEstable] = useState<string | null>(null)
  useEffect(() => {
    const espera = setTimeout(() => setEstable(clave), 400)
    return () => clearTimeout(espera)
  }, [clave])
  const carga = useCarga(estable, () => gastosParecidos(organizacionId, vehiculoId, valor, fecha, excluir))

  if (estable !== clave || !carga.datos?.length) return null
  return (
    <div className="cuadre mal" role="status">
      <strong>! Puede estar repetido</strong>
      <p>Ya hay un gasto por el mismo valor en fechas cercanas:</p>
      {carga.datos.map((g) => (
        <p key={`${g.origen}:${g.id}`}>
          {formatearFecha(g.fecha_servicio)} · {g.descripcion || g.categoria_nombre}
          {g.origen === 'recibo' && ' (viene en el recibo diario)'}
        </p>
      ))}
      <p>Si es otro gasto, guárdalo sin problema.</p>
    </div>
  )
}
