import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import {
  conceptosTarjeta,
  guardarTarjeta,
  hoyEnOrganizacion,
  opcionesVehiculos,
  subirDocumentoTarjeta,
  traducirError,
  type OpcionVehiculo,
} from '../../lib/datos'
import { esMes, formatearPesos, nombreMes, pesosConSigno, pesosDesdeTexto, sumarMeses } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { CampoPesos } from '../../componentes/CampoPesos'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'
import { claveCobro, diferenciaConTotal, mismaPlaca, parecido, type TarjetaLeida } from './interpretar'

/** Subir una tarjeta integral, revisar lo que se leyó y guardarla (/tarjetas/nueva?bus=…). */
export function NuevaTarjeta() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [parametros] = useSearchParams()
  const carga = useCarga(orgId && admin ? orgId : null, async () => {
    const [hoy, vehiculos, conceptos] = await Promise.all([hoyEnOrganizacion(orgId!), opcionesVehiculos(orgId!), conceptosTarjeta(orgId!)])
    return { hoy, vehiculos, conocidos: conceptos.map((c) => c.nombre) }
  })
  const [documento, setDocumento] = useState<Documento | null>(null)
  const [leyendo, setLeyendo] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />

  async function alElegir(archivo: File) {
    setLeyendo(true)
    setAviso(null)
    try {
      const { leerDocumento } = await import('./lector')
      const { leido, imagen, paginas } = await leerDocumento(archivo)
      if (paginas > 1) setAviso(`El documento tiene ${paginas} páginas y solo se leyó la primera.`)
      else if (leido.cobros.length === 0) setAviso('No se pudo leer ningún cobro. Escríbelos tú o prueba con el PDF o una foto más clara.')
      setDocumento({ archivo, leido, imagen })
    } catch {
      setAviso('No se pudo leer el documento. Se guardará igual: escribe los valores tú.')
      setDocumento({ archivo, leido: null, imagen: null })
    } finally {
      setLeyendo(false)
    }
  }

  return (
    <section>
      <p>
        <Link to="/tarjetas">‹ Volver a las tarjetas</Link>
      </p>
      <h1>Subir tarjeta integral</h1>
      {leyendo ? (
        <p className="cargando" role="status">
          Leyendo el documento… La primera vez puede tardar hasta un minuto.
        </p>
      ) : documento ? (
        <Revision
          {...carga.datos!}
          documento={documento}
          aviso={aviso}
          organizacionId={orgId!}
          busInicial={parametros.get('bus') ?? ''}
          alCambiarDocumento={() => {
            setDocumento(null)
            setAviso(null)
          }}
        />
      ) : (
        <div className="formulario formulario-seccion">
          <label>
            PDF o foto de la tarjeta
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const archivo = e.target.files?.[0]
                if (archivo) void alElegir(archivo)
              }}
            />
            <small className="ayuda">Se lee en este mismo equipo. El PDF que envía la empresa se lee mejor que una foto.</small>
          </label>
          <div className="acciones">
            <button type="button" className="secundario" onClick={() => setDocumento({ archivo: null, leido: null, imagen: null })}>
              Escribirla sin documento
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

type Documento = { archivo: File | null; leido: TarjetaLeida | null; imagen: string | null }
type Linea = { id: number; nombre: string; valor: string }
type PropsRevision = {
  organizacionId: string
  hoy: string
  vehiculos: OpcionVehiculo[]
  conocidos: string[]
  documento: Documento
  aviso: string | null
  busInicial: string
  alCambiarDocumento: () => void
}

const texto = (valor: number | null | undefined) => (valor === null || valor === undefined ? '' : String(valor))

function Revision({ organizacionId, hoy, vehiculos, conocidos, documento, aviso, busInicial, alCambiarDocumento }: PropsRevision) {
  const navegar = useNavigate()
  const { leido, archivo, imagen } = documento
  const activos = vehiculos.filter((v) => v.activo)
  const busLeido = leido?.placa ? activos.find((v) => mismaPlaca(v.placa, leido.placa!)) : undefined
  const [f, setF] = useState({
    // La placa del documento manda sobre el bus desde el que se abrió.
    bus: busLeido?.id ?? (leido?.placa ? '' : (activos.find((v) => v.id === busInicial)?.id ?? '')),
    periodo: leido ? (leido.periodo ?? '') : hoy.slice(0, 7),
    numero: leido?.numero ?? '',
    total: texto(leido?.total),
    anticipos: texto(leido?.anticipos),
  })
  const [lineas, setLineas] = useState<Linea[]>(() =>
    leido?.cobros.length ? leido.cobros.map((c, i) => ({ id: i, nombre: c.nombre, valor: String(c.valor) })) : [{ id: 0, nombre: '', valor: '' }],
  )
  const [subido, setSubido] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const total = pesosDesdeTexto(f.total)
  const diferencia = total === null ? null : diferenciaConTotal(total, lineas.map((l) => pesosConSigno(l.valor)))

  const cambiar = (campo: keyof typeof f, valor: string) => setF((a) => ({ ...a, [campo]: valor }))
  const cambiarLinea = (id: number, cambio: Partial<Linea>) => setLineas((ls) => ls.map((l) => (l.id === id ? { ...l, ...cambio } : l)))

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    if (total === null) return
    setOcupado(true)
    setError(null)
    try {
      // Si el guardado falla después de subir el documento, al reintentar no se sube otra vez.
      const ruta = subido ?? (archivo ? await subirDocumentoTarjeta(organizacionId, archivo) : null)
      setSubido(ruta)
      const id = await guardarTarjeta({
        vehiculo_id: f.bus,
        periodo: `${f.periodo}-01`,
        numero: f.numero,
        total,
        anticipos_documento: pesosDesdeTexto(f.anticipos) ?? 0,
        archivo: ruta,
        lineas: lineas.map((l) => ({ nombre: l.nombre, valor: pesosConSigno(l.valor) ?? 0 })),
      })
      navegar(`/tarjetas/${id}`)
    } catch (err) {
      setError(traducirError(err).message)
      setOcupado(false)
    }
  }

  return (
    <>
      {aviso && (
        <p role="alert">
          <span className="etiqueta alerta">Atención</span> {aviso}
        </p>
      )}
      <div className={archivo ? 'comparar' : undefined}>
        {archivo && <Vista archivo={archivo} imagen={imagen} />}
        <form className="formulario formulario-seccion" onSubmit={alEnviar}>
          {leido && <p className="ayuda">Esto fue lo que se leyó. Compáralo con el documento y corrige lo que haga falta.</p>}
          <label>
            Bus *
            <select required value={f.bus} onChange={(e) => cambiar('bus', e.target.value)}>
              <option value="">Elige un bus…</option>
              {activos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.placa}
                  {v.movil ? ` · móvil ${v.movil}` : ''}
                </option>
              ))}
            </select>
            {leido?.placa && !busLeido && <small className="ayuda">El documento dice {leido.placa} y ningún bus activo tiene esa placa.</small>}
          </label>
          <label>
            Periodo que dice la tarjeta *
            <input type="month" required placeholder="2026-07" pattern="\d{4}-\d{2}" value={f.periodo} onChange={(e) => cambiar('periodo', e.target.value)} />
            {esMes(f.periodo) && <small className="ayuda">Es el servicio de {nombreMes(sumarMeses(f.periodo, -1))}: ahí se cuenta el gasto.</small>}
          </label>
          <label>
            Número de la tarjeta
            <input value={f.numero} onChange={(e) => cambiar('numero', e.target.value)} />
          </label>
          <fieldset className="opciones">
            <legend>Cobros</legend>
            <datalist id="cobros-conocidos">
              {conocidos.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            {lineas.map((l, i) => (
              <FilaCobro
                key={l.id}
                linea={l}
                numero={i + 1}
                conocidos={conocidos}
                alCambiar={(cambio) => cambiarLinea(l.id, cambio)}
                alQuitar={lineas.length > 1 ? () => setLineas((ls) => ls.filter((x) => x.id !== l.id)) : undefined}
              />
            ))}
            <div className="acciones">
              <button
                type="button"
                className="secundario"
                onClick={() => setLineas((ls) => [...ls, { id: Math.max(...ls.map((l) => l.id)) + 1, nombre: '', valor: '' }])}
              >
                Agregar cobro
              </button>
            </div>
          </fieldset>
          <CampoPesos etiqueta="Total de la tarjeta *" requerido valor={f.total} alCambiar={(v) => cambiar('total', v)} />
          {diferencia !== null && (
            <p role="status">
              {diferencia === 0 ? (
                <span className="etiqueta">Los cobros suman el total</span>
              ) : (
                <span className="etiqueta alerta">
                  {diferencia > 0 ? `Faltan ${formatearPesos(diferencia)} en los cobros` : `Sobran ${formatearPesos(-diferencia)} en los cobros`}
                </span>
              )}
            </p>
          )}
          <CampoPesos etiqueta="Anticipos que la empresa ya descontó en el documento" valor={f.anticipos} alCambiar={(v) => cambiar('anticipos', v)} />
          <p className="ayuda">Los anticipos de los recibos diarios se restan solos: no los escribas aquí.</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="acciones">
            <button type="submit" disabled={ocupado || diferencia !== 0}>
              {ocupado ? 'Guardando…' : 'Guardar tarjeta'}
            </button>
            <button type="button" className="secundario" disabled={ocupado} onClick={alCambiarDocumento}>
              Elegir otro documento
            </button>
          </div>
        </form>
      </div>
    </>
  )
}

type PropsFila = { linea: Linea; numero: number; conocidos: string[]; alCambiar: (c: Partial<Linea>) => void; alQuitar?: () => void }

function FilaCobro({ linea: l, numero, conocidos, alCambiar, alQuitar }: PropsFila) {
  const sugerido = parecido(l.nombre, conocidos)
  const nuevo = conocidos.length > 0 && claveCobro(l.nombre) !== '' && !conocidos.some((c) => claveCobro(c) === claveCobro(l.nombre))
  return (
    <div className="fila-cobro">
      <input
        required
        list="cobros-conocidos"
        aria-label={`Nombre del cobro ${numero}`}
        placeholder="Nombre del cobro"
        value={l.nombre}
        onChange={(e) => alCambiar({ nombre: e.target.value })}
      />
      <input
        required
        inputMode="text"
        aria-label={`Valor del cobro ${numero}`}
        placeholder="Valor"
        value={l.valor}
        onChange={(e) => alCambiar({ valor: e.target.value })}
      />
      <button type="button" className="secundario" disabled={!alQuitar} onClick={alQuitar} aria-label={`Quitar el cobro ${numero}`}>
        ×
      </button>
      <small className="ayuda">
        {formatearPesos(pesosConSigno(l.valor))}
        {nuevo && !sugerido && ' · cobro nuevo'}
      </small>
      {sugerido && (
        <button type="button" className="secundario sugerencia" onClick={() => alCambiar({ nombre: sugerido })}>
          ¿Es «{sugerido}»?
        </button>
      )}
    </div>
  )
}

/** El documento, al lado de lo que se leyó. Tocarlo lo abre en grande. */
function Vista({ archivo, imagen }: { archivo: File; imagen: string | null }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const u = URL.createObjectURL(archivo)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la dirección existe solo mientras se muestra el archivo
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [archivo])
  const muestra = imagen ?? (archivo.type.startsWith('image/') ? url : null)
  return (
    <div className="documento">
      {muestra && <img src={muestra} alt="Tarjeta integral que subiste" />}
      {url && (
        <a href={url} target="_blank" rel="noreferrer">
          Abrir el documento en grande
        </a>
      )}
    </div>
  )
}
