import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  guardarFactura,
  hoyEnOrganizacion,
  listarCategorias,
  obtenerFactura,
  opcionesProveedores,
  opcionesVehiculos,
  traducirError,
  type Categoria,
  type FacturaDetalle,
  type OpcionVehiculo,
  type Proveedor,
} from '../../lib/datos'
import { pesosDesdeTexto } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { AvisoRepetido } from '../../componentes/AvisoRepetido'
import { CampoPesos } from '../../componentes/CampoPesos'
import { CampoProveedor, datosProveedor } from '../../componentes/CampoProveedor'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'

const GENERAL = 'general'

type Renglon = { clave: number; bus: string; categoria: string; valor: string; detalle: string }
const renglonVacio = (clave: number): Renglon => ({ clave, bus: '', categoria: '', valor: '', detalle: '' })

/** Registrar o corregir una factura (/facturas/nueva y /facturas/:id/editar). */
export function FormularioFactura() {
  const { id } = useParams()
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const carga = useCarga(orgId && admin ? `${orgId}:${id ?? 'nueva'}` : null, async () => {
    const [vehiculos, categorias, proveedores, hoy, factura] = await Promise.all([
      opcionesVehiculos(orgId!),
      listarCategorias(orgId!),
      opcionesProveedores(orgId!),
      hoyEnOrganizacion(orgId!),
      id ? obtenerFactura(orgId!, id) : null,
    ])
    return { vehiculos, categorias, proveedores, hoy, factura }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  return <Editor key={id ?? 'nueva'} {...carga.datos!} organizacionId={orgId!} />
}

type PropsEditor = {
  organizacionId: string
  vehiculos: OpcionVehiculo[]
  categorias: Categoria[]
  proveedores: Pick<Proveedor, 'id' | 'nombre' | 'activo'>[]
  hoy: string
  factura: FacturaDetalle | null
}

function Editor({ organizacionId, vehiculos, categorias, proveedores, hoy, factura }: PropsEditor) {
  const navegar = useNavigate()
  const [f, setF] = useState({
    proveedor: { id: factura?.proveedor_id ?? '', nombreNuevo: '' },
    numero: factura?.numero ?? '',
    emision: factura?.fecha_emision ?? hoy,
    vencimiento: factura?.fecha_vencimiento ?? '',
    detalle: factura?.detalle ?? '',
  })
  // Una factura nueva empieza con un gasto; al corregir, los que ya tiene se ven en su página.
  const [renglones, setRenglones] = useState<Renglon[]>(factura ? [] : [renglonVacio(0)])
  const [siguiente, setSiguiente] = useState(1)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function cambiar<K extends keyof typeof f>(campo: K, nuevo: (typeof f)[K]) {
    setF((a) => ({ ...a, [campo]: nuevo }))
  }
  function cambiarRenglon(clave: number, cambio: Partial<Renglon>) {
    setRenglones((rs) => rs.map((r) => (r.clave === clave ? { ...r, ...cambio } : r)))
  }

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    const gastos = renglones.map((r) => ({
      vehiculo_id: r.bus === GENERAL ? null : r.bus,
      categoria_id: r.categoria,
      valor: pesosDesdeTexto(r.valor),
      detalle: r.detalle.trim() || null,
    }))
    const validos = gastos.flatMap((g) => (g.valor === null ? [] : [{ ...g, valor: g.valor }]))
    if (validos.length < gastos.length) {
      setError('Escribe el valor de cada gasto en pesos, sin centavos.')
      return
    }
    setOcupado(true)
    setError(null)
    try {
      const id = await guardarFactura({
        id: factura?.id,
        organizacion_id: organizacionId,
        ...datosProveedor(f.proveedor),
        numero: f.numero.trim() || null,
        fecha_emision: f.emision,
        fecha_vencimiento: f.vencimiento || null,
        detalle: f.detalle.trim() || null,
        gastos_nuevos: validos,
      })
      navegar(`/facturas/${id}`)
    } catch (err) {
      setError(traducirError(err).message)
      setOcupado(false)
    }
  }

  return (
    <section>
      <p>
        <Link to={factura ? `/facturas/${factura.id}` : '/facturas'}>‹ Volver</Link>
      </p>
      <h1>{factura ? 'Corregir factura' : 'Registrar factura'}</h1>
      <form className="formulario" onSubmit={(e) => void alEnviar(e)}>
        <CampoProveedor
          proveedores={proveedores}
          valor={f.proveedor}
          alCambiar={(p) => cambiar('proveedor', p)}
          requerido
          textoVacio="Elige un proveedor…"
        />
        <label>
          Número
          <input value={f.numero} onChange={(e) => cambiar('numero', e.target.value)} />
          <small className="ayuda">Déjalo vacío si no trae.</small>
        </label>
        <label>
          Fecha de la factura *
          <input type="date" required max={hoy} value={f.emision} onChange={(e) => cambiar('emision', e.target.value)} />
        </label>
        <label>
          Fecha límite de pago
          <input type="date" min={f.emision} value={f.vencimiento} onChange={(e) => cambiar('vencimiento', e.target.value)} />
        </label>
        <label>
          Detalle
          <input value={f.detalle} onChange={(e) => cambiar('detalle', e.target.value)} />
        </label>

        <h2>{factura ? 'Agregar gastos nuevos' : 'Qué trae la factura'}</h2>
        <p className="ayuda">
          Un renglón por bus o por categoría. Si algo ya está en un recibo o en Gastos, no lo escribas aquí: guarda la factura y
          enlázalo después.
        </p>
        {renglones.map((r, i) => {
          const valor = pesosDesdeTexto(r.valor)
          return (
            <fieldset key={r.clave} className="opciones">
              <legend>Gasto {i + 1}</legend>
              <label>
                Bus *
                <select required value={r.bus} onChange={(e) => cambiarRenglon(r.clave, { bus: e.target.value })}>
                  <option value="">Elige un bus…</option>
                  <option value={GENERAL}>Gasto general (no es de un bus)</option>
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
                Categoría *
                <select required value={r.categoria} onChange={(e) => cambiarRenglon(r.clave, { categoria: e.target.value })}>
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
              <CampoPesos etiqueta="Valor *" requerido valor={r.valor} alCambiar={(v) => cambiarRenglon(r.clave, { valor: v })} />
              <label>
                Detalle
                <input value={r.detalle} onChange={(e) => cambiarRenglon(r.clave, { detalle: e.target.value })} />
              </label>
              {r.bus && f.emision && valor !== null && valor > 0 && (
                <AvisoRepetido
                  organizacionId={organizacionId}
                  vehiculoId={r.bus === GENERAL ? null : r.bus}
                  valor={valor}
                  fecha={f.emision}
                  consejo="Si es el mismo, quita este renglón y enlázalo después de guardar. Si es otro, sigue sin problema."
                />
              )}
              <div className="acciones">
                <button type="button" className="secundario" onClick={() => setRenglones((rs) => rs.filter((x) => x.clave !== r.clave))}>
                  Quitar gasto {i + 1}
                </button>
              </div>
            </fieldset>
          )
        })}
        <div className="acciones">
          <button
            type="button"
            className="secundario"
            onClick={() => {
              setRenglones((rs) => [...rs, renglonVacio(siguiente)])
              setSiguiente((n) => n + 1)
            }}
          >
            {renglones.length === 0 ? 'Agregar un gasto' : 'Agregar otro gasto'}
          </button>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="acciones">
          <button type="submit" disabled={ocupado}>
            {ocupado ? 'Guardando…' : 'Guardar factura'}
          </button>
        </div>
      </form>
    </section>
  )
}
