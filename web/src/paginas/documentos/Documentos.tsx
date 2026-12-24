import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import {
  documentosVigentes,
  listarTiposDocumento,
  opcionesConductores,
  opcionesVehiculos,
  type DocumentoVigente,
  type OpcionConductor,
  type OpcionVehiculo,
  type TipoDocumento,
} from '../../lib/datos'
import { formatearFecha } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'
import { enDias, ESTADOS_DOCUMENTO, rutaDocumento } from './estado'

/** Qué documentos tiene cada bus y conductor, y cuáles faltan (/documentos?de=<id>). */
export function Documentos() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [parametros, setParametros] = useSearchParams()
  const carga = useCarga(orgId && admin ? orgId : null, async () => {
    const [documentos, tipos, vehiculos, conductores] = await Promise.all([
      documentosVigentes(orgId!),
      listarTiposDocumento(orgId!),
      opcionesVehiculos(orgId!),
      opcionesConductores(orgId!),
    ])
    return {
      documentos,
      tipos: tipos.filter((t) => t.activo),
      vehiculos: vehiculos.filter((v) => v.activo),
      conductores: conductores.filter((c) => c.activo),
    }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { documentos, tipos, vehiculos, conductores } = carga.datos!
  const de = parametros.get('de') ?? ''
  const filas = de ? documentos.filter((d) => d.vehiculo_id === de || d.conductor_id === de) : documentos

  return (
    <section>
      <h1>Documentos</h1>
      <div className="filtros">
        <label>
          Ver
          <select value={de} onChange={(e) => setParametros(e.target.value ? { de: e.target.value } : {})}>
            <option value="">Todos</option>
            <OpcionesTitular vehiculos={vehiculos} conductores={conductores} />
          </select>
        </label>
      </div>
      {filas.length === 0 ? (
        <p className="vacio">No hay documentos para mostrar.</p>
      ) : (
        <ul className="lista">
          {filas.map((d) => (
            <Fila key={`${d.tipo_id}:${d.vehiculo_id ?? d.conductor_id}`} documento={d} />
          ))}
        </ul>
      )}
      <section className="seccion">
        <OtroDocumento key={de} tipos={tipos} vehiculos={vehiculos} conductores={conductores} titularInicial={de} />
      </section>
    </section>
  )
}

function Fila({ documento: d }: { documento: DocumentoVigente }) {
  const estado = ESTADOS_DOCUMENTO[d.estado]
  return (
    <li>
      <div>
        <span className={estado.clase}>{estado.nombre}</span> <strong>{d.tipo_nombre}</strong> · {d.titular}
      </div>
      <div className="detalle">
        {d.vence === null ? 'Sin registrar' : `${d.dias_restantes! < 0 ? 'Venció' : 'Vence'} el ${formatearFecha(d.vence)} · ${enDias(d.dias_restantes!)}`}
      </div>
      <Link className="enlace-editar" to={rutaDocumento(d)} aria-label={`${d.vence === null ? 'Registrar' : 'Abrir'} ${d.tipo_nombre} de ${d.titular}`}>
        {d.vence === null ? 'Registrar' : 'Abrir'}
      </Link>
    </li>
  )
}

function OpcionesTitular({ vehiculos, conductores }: { vehiculos: OpcionVehiculo[]; conductores: OpcionConductor[] }) {
  return (
    <>
      <optgroup label="Buses">
        {vehiculos.map((v) => (
          <option key={v.id} value={v.id}>
            {v.placa}
            {v.movil ? ` · móvil ${v.movil}` : ''}
          </option>
        ))}
      </optgroup>
      <optgroup label="Conductores">
        {conductores.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nombre}
          </option>
        ))}
      </optgroup>
    </>
  )
}

type PropsOtro = { tipos: TipoDocumento[]; vehiculos: OpcionVehiculo[]; conductores: OpcionConductor[]; titularInicial: string }

/** Para los que no son obligatorios: no salen en la lista hasta registrarlos. */
function OtroDocumento({ tipos, vehiculos, conductores, titularInicial }: PropsOtro) {
  const navegar = useNavigate()
  const [titular, setTitular] = useState(titularInicial)
  const [tipo, setTipo] = useState('')
  const clase = conductores.some((c) => c.id === titular) ? 'conductor' : 'vehiculo'
  return (
    <details className="plegable">
      <summary>Registrar otro documento</summary>
      <form
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault()
          navegar(`/documentos/${clase}/${titular}/${tipo}`)
        }}
      >
        <label>
          De quién *
          <select
            required
            value={titular}
            onChange={(e) => {
              setTitular(e.target.value)
              setTipo('')
            }}
          >
            <option value="">Elige un bus o un conductor…</option>
            <OpcionesTitular vehiculos={vehiculos} conductores={conductores} />
          </select>
        </label>
        <label>
          Documento *
          <select required disabled={!titular} value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Elige el documento…</option>
            {tipos
              .filter((t) => t.aplica_a === clase)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                </option>
              ))}
          </select>
          <small className="ayuda">Si no está, agrégalo en Configuración → Tipos de documento.</small>
        </label>
        <div className="acciones">
          <button type="submit">Continuar</button>
        </div>
      </form>
    </details>
  )
}
