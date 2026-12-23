import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  anularServicio,
  costosPosibles,
  guardarServicio,
  hoyEnOrganizacion,
  listarCategorias,
  listarTipos,
  obtenerServicio,
  opcionesProveedores,
  opcionesVehiculos,
  traducirError,
  type Categoria,
  type DatosServicio,
  type GastoDetalle,
  type OpcionVehiculo,
  type Proveedor,
  type ServicioDetalle,
  type TipoMantenimiento,
} from '../../lib/datos'
import { formatearFecha, formatearNumero, formatearPesos, nombreMes, pesosDesdeTexto, sumarDias } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { AvisoRepetido } from '../../componentes/AvisoRepetido'
import { CampoNumero } from '../../componentes/CampoNumero'
import { CampoPesos } from '../../componentes/CampoPesos'
import { CampoProveedor, datosProveedor } from '../../componentes/CampoProveedor'
import { Cargando } from '../../componentes/Cargando'
import { ConMotivo } from '../../componentes/ConMotivo'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { NavegarMes } from '../../componentes/NavegarMes'
import { useCarga } from '../../componentes/useCarga'

/** Registrar o corregir un servicio (/taller/nuevo?bus=… y /taller/:id). */
export function FormularioServicio() {
  const { id } = useParams()
  const [parametros] = useSearchParams()
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const carga = useCarga(orgId && admin ? `${orgId}:${id ?? 'nuevo'}` : null, async () => {
    const [vehiculos, tipos, categorias, proveedores, hoy, servicio] = await Promise.all([
      opcionesVehiculos(orgId!),
      listarTipos(orgId!),
      listarCategorias(orgId!),
      opcionesProveedores(orgId!),
      hoyEnOrganizacion(orgId!),
      id ? obtenerServicio(orgId!, id) : null,
    ])
    return { vehiculos, tipos, categorias, proveedores, hoy, servicio }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const busPedido = carga.datos!.vehiculos.find((v) => v.id === parametros.get('bus'))?.id ?? ''
  return <Editor key={id ?? 'nuevo'} {...carga.datos!} organizacionId={orgId!} busPedido={busPedido} />
}

type PropsEditor = {
  organizacionId: string
  vehiculos: OpcionVehiculo[]
  tipos: TipoMantenimiento[]
  categorias: Categoria[]
  proveedores: Pick<Proveedor, 'id' | 'nombre' | 'activo'>[]
  hoy: string
  servicio: ServicioDetalle | null
  busPedido: string
}
type FormaCosto = 'ninguno' | 'enlazar' | 'nuevo'

const texto = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n))
/** Vacío es válido (null); con letras devuelve undefined. */
const numeroOpcional = (t: string) => (t.trim() === '' ? null : (pesosDesdeTexto(t) ?? undefined))

function Editor({ organizacionId, vehiculos, tipos, categorias, proveedores, hoy, servicio, busPedido }: PropsEditor) {
  const navegar = useNavigate()
  const [f, setF] = useState({
    bus: servicio?.vehiculo_id ?? busPedido,
    tipo: servicio?.tipo_id ?? '',
    proveedor: { id: servicio?.proveedor_id ?? '', nombreNuevo: '' },
    fecha: servicio?.fecha_servicio ?? hoy,
    km: texto(servicio?.km),
    trabajo: servicio?.trabajo ?? '',
    proximoKm: texto(servicio?.proximo_km),
    proximaFecha: servicio?.proxima_fecha ?? '',
  })
  const [forma, setForma] = useState<FormaCosto>(servicio?.costo_id ? 'enlazar' : 'ninguno')
  // "gasto:<id>" o "recibo:<id>"
  const [enlace, setEnlace] = useState(servicio?.costo_id ? `${servicio.costo_origen}:${servicio.costo_id}` : '')
  const [nuevo, setNuevo] = useState({
    categoria: categorias.find((c) => c.codigo === 'mantenimiento' && c.activo)?.id ?? '',
    valor: '',
    pagado: true,
  })
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const tipo = tipos.find((t) => t.id === f.tipo)
  const valorNuevo = pesosDesdeTexto(nuevo.valor)

  function cambiar<K extends keyof typeof f>(campo: K, valor: (typeof f)[K]) {
    setF((a) => ({ ...a, [campo]: valor }))
  }

  // Propuesta según la frecuencia configurada; la persona decide si la usa.
  const km = numeroOpcional(f.km)
  const propuesta = {
    km: tipo?.cada_km && km ? km + tipo.cada_km : null,
    fecha: tipo?.cada_dias && f.fecha ? sumarDias(f.fecha, tipo.cada_dias) : null,
  }

  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      navegar(`/taller?bus=${f.bus}`)
    } catch (e) {
      setError(traducirError(e).message)
      setOcupado(false)
    }
  }

  function alEnviar(e: FormEvent) {
    e.preventDefault()
    const proximoKm = numeroOpcional(f.proximoKm)
    if (km === undefined || proximoKm === undefined) {
      setError('Escribe los kilómetros solo con números.')
      return
    }
    if (forma === 'nuevo' && valorNuevo === null) {
      setError('Escribe el costo en pesos, sin centavos.')
      return
    }
    const [origen, idCosto] = forma === 'enlazar' ? enlace.split(':') : []
    const datos: DatosServicio = {
      id: servicio?.id,
      vehiculo_id: f.bus,
      tipo_id: f.tipo,
      ...datosProveedor(f.proveedor),
      fecha_servicio: f.fecha,
      km,
      trabajo: f.trabajo.trim() || null,
      proximo_km: proximoKm,
      proxima_fecha: f.proximaFecha || null,
      gasto_id: origen === 'gasto' ? idCosto : null,
      linea_id: origen === 'recibo' ? idCosto : null,
      gasto_nuevo:
        forma === 'nuevo'
          ? { categoria_id: nuevo.categoria, valor: valorNuevo!, fecha_caja: nuevo.pagado ? f.fecha : null }
          : null,
    }
    void ejecutar(() => guardarServicio(datos))
  }

  return (
    <section>
      <p>
        <Link to="/taller">‹ Volver a taller</Link>
      </p>
      <h1>{servicio ? 'Corregir servicio' : 'Registrar servicio'}</h1>
      <form className="formulario" onSubmit={alEnviar}>
        <label>
          Bus *
          <select
            required
            value={f.bus}
            onChange={(e) => {
              cambiar('bus', e.target.value)
              setEnlace('')
            }}
          >
            <option value="">Elige un bus…</option>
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
          Tipo de mantenimiento *
          <select required value={f.tipo} onChange={(e) => cambiar('tipo', e.target.value)}>
            <option value="">Elige un tipo…</option>
            {tipos
              .filter((t) => t.activo || t.id === f.tipo)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                </option>
              ))}
          </select>
          <small className="ayuda">Si hicieron dos trabajos, registra uno por cada tipo y usa el mismo gasto.</small>
        </label>
        <label>
          Qué se le hizo
          <input placeholder="Ej.: pastillas delanteras" value={f.trabajo} onChange={(e) => cambiar('trabajo', e.target.value)} />
        </label>
        <label>
          Fecha *
          <input type="date" required max={hoy} value={f.fecha} onChange={(e) => cambiar('fecha', e.target.value)} />
        </label>
        <CampoNumero etiqueta="Kilometraje del bus" unidad="km" valor={f.km} alCambiar={(v) => cambiar('km', v)} />
        <CampoProveedor
          proveedores={proveedores}
          valor={f.proveedor}
          alCambiar={(p) => cambiar('proveedor', p)}
          requerido={forma === 'nuevo' && !nuevo.pagado}
          textoVacio={forma === 'nuevo' && !nuevo.pagado ? 'Elige a quién se le debe…' : 'No fue en un taller'}
          nombre="taller"
        />

        <fieldset className="opciones">
          <legend>Cuándo toca el próximo</legend>
          <CampoNumero etiqueta="A los (km)" unidad="km" valor={f.proximoKm} alCambiar={(v) => cambiar('proximoKm', v)} />
          <label>
            O en la fecha
            <input type="date" min={f.fecha} value={f.proximaFecha} onChange={(e) => cambiar('proximaFecha', e.target.value)} />
          </label>
          <small className="ayuda">Avisa con lo que llegue primero. Déjalo vacío si no hay que repetirlo.</small>
          {(propuesta.km !== null || propuesta.fecha !== null) && (
            <div className="acciones">
              <button
                type="button"
                className="secundario"
                onClick={() =>
                  setF((a) => ({
                    ...a,
                    proximoKm: propuesta.km !== null ? String(propuesta.km) : a.proximoKm,
                    proximaFecha: propuesta.fecha ?? a.proximaFecha,
                  }))
                }
              >
                Usar{' '}
                {[propuesta.km !== null && `${formatearNumero(propuesta.km)} km`, propuesta.fecha && formatearFecha(propuesta.fecha)]
                  .filter(Boolean)
                  .join(' o ')}
              </button>
            </div>
          )}
        </fieldset>

        <fieldset className="opciones">
          <legend>Cuánto costó</legend>
          {(
            [
              ['enlazar', 'Ya está en un recibo o en Gastos'],
              ['nuevo', 'Registrar el gasto ahora'],
              ['ninguno', 'Sin costo por ahora'],
            ] as const
          ).map(([clave, nombre]) => (
            <label key={clave} className="casilla">
              <input type="radio" name="costo" checked={forma === clave} onChange={() => setForma(clave)} />
              {nombre}
            </label>
          ))}
          {forma === 'enlazar' &&
            (f.bus ? (
              <ElegirCosto
                key={f.bus}
                organizacionId={organizacionId}
                vehiculoId={f.bus}
                mesInicial={(servicio?.costo_fecha ?? (f.fecha || hoy)).slice(0, 7)}
                mesActual={hoy.slice(0, 7)}
                valor={enlace}
                alCambiar={setEnlace}
              />
            ) : (
              <p className="ayuda">Primero elige el bus.</p>
            ))}
          {forma === 'nuevo' && (
            <>
              <CampoPesos etiqueta="Valor *" requerido valor={nuevo.valor} alCambiar={(valor) => setNuevo((n) => ({ ...n, valor }))} />
              <label>
                Categoría *
                <select required value={nuevo.categoria} onChange={(e) => setNuevo((n) => ({ ...n, categoria: e.target.value }))}>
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
              <label className="casilla">
                <input type="checkbox" checked={nuevo.pagado} onChange={(e) => setNuevo((n) => ({ ...n, pagado: e.target.checked }))} />
                Ya se pagó
              </label>
              {!nuevo.pagado && <small className="ayuda">Queda como deuda con el taller. En Facturas lo puedes enlazar a una factura.</small>}
              {f.bus && f.fecha && valorNuevo !== null && valorNuevo > 0 && (
                <AvisoRepetido
                  organizacionId={organizacionId}
                  vehiculoId={f.bus}
                  valor={valorNuevo}
                  fecha={f.fecha}
                  consejo="Si es el mismo, elige «Ya está en un recibo o en Gastos». Si es otro, sigue sin problema."
                />
              )}
            </>
          )}
        </fieldset>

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
      {servicio && (
        <div className="seccion">
          <ConMotivo
            titulo="Anular este servicio"
            ayuda="Queda guardado como anulado y deja de generar avisos. El gasto que lo pagó no se toca."
            boton="Anular servicio"
            ocupado={ocupado}
            alConfirmar={(motivo) => void ejecutar(() => anularServicio(servicio.id, motivo))}
          />
        </div>
      )}
    </section>
  )
}

type PropsCosto = {
  organizacionId: string
  vehiculoId: string
  mesInicial: string
  mesActual: string
  valor: string
  alCambiar: (valor: string) => void
}

/** Elige el gasto o la línea del recibo que pagó el servicio, mes por mes. */
function ElegirCosto({ organizacionId, vehiculoId, mesInicial, mesActual, valor, alCambiar }: PropsCosto) {
  const [mes, setMes] = useState(mesInicial)
  const carga = useCarga(mes, () => costosPosibles(organizacionId, vehiculoId, mes))
  return (
    <>
      <NavegarMes
        mes={mes}
        mesActual={mesActual}
        alCambiar={(m) => {
          setMes(m)
          alCambiar('')
        }}
      />
      {carga.cargando ? (
        <Cargando />
      ) : carga.error ? (
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
      ) : (
        <label>
          Gasto *
          <select required value={valor} onChange={(e) => alCambiar(e.target.value)}>
            <option value="">{carga.datos!.length === 0 ? `No hay gastos en ${nombreMes(mes)}` : 'Elige el gasto…'}</option>
            {carga.datos!.map((g) => (
              <option key={`${g.origen}:${g.id}`} value={`${g.origen}:${g.id}`}>
                {nombreCosto(g)}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  )
}

const nombreCosto = (g: GastoDetalle) =>
  `${formatearFecha(g.fecha_servicio)} · ${formatearPesos(g.valor)} · ${g.descripcion || g.categoria_nombre}${g.origen === 'recibo' ? ' (recibo)' : ''}`
