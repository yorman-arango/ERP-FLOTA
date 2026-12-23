import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import {
  anularDocumento,
  documentosVigentes,
  guardarDocumento,
  historialDocumento,
  listarTiposDocumento,
  opcionesConductores,
  opcionesVehiculos,
  traducirError,
  type Documento,
  type Titular,
} from '../../lib/datos'
import { formatearFecha } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ConMotivo } from '../../componentes/ConMotivo'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'
import { enDias, ESTADOS_DOCUMENTO } from './estado'

/** Un documento de un bus o conductor: registrar, renovar, corregir, anular e historial (/documentos/vehiculo/<id>/<tipo>). */
export function DetalleDocumento() {
  const { clase, titularId, tipoId } = useParams()
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const titular: Titular = { clase: clase === 'conductor' ? 'conductor' : 'vehiculo', id: titularId! }
  const [abierto, setAbierto] = useState<Documento | 'nuevo' | null>(null)
  const carga = useCarga(orgId && admin ? `${orgId}:${titularId}:${tipoId}` : null, async () => {
    const [versiones, vigentes, tipos, nombre] = await Promise.all([
      historialDocumento(orgId!, tipoId!, titular),
      documentosVigentes(orgId!),
      listarTiposDocumento(orgId!),
      titular.clase === 'vehiculo'
        ? opcionesVehiculos(orgId!).then((l) => l.find((v) => v.id === titular.id)?.placa)
        : opcionesConductores(orgId!).then((l) => l.find((c) => c.id === titular.id)?.nombre),
    ])
    return {
      versiones,
      vigente: vigentes.find((d) => d.tipo_id === tipoId && (d.vehiculo_id ?? d.conductor_id) === titular.id),
      tipo: tipos.find((t) => t.id === tipoId),
      nombre,
    }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { versiones, vigente, tipo, nombre } = carga.datos!
  if (!tipo || !nombre || tipo.aplica_a !== titular.clase) return <Navigate to="/documentos" replace />
  const alTerminar = () => {
    setAbierto(null)
    carga.recargar()
  }

  return (
    <section>
      <p>
        <Link to={`/documentos?de=${titular.id}`}>‹ Volver a documentos</Link>
      </p>
      <h1>{tipo.nombre}</h1>
      <p>
        <strong>{nombre}</strong>{' '}
        {vigente && <span className={ESTADOS_DOCUMENTO[vigente.estado].clase}>{ESTADOS_DOCUMENTO[vigente.estado].nombre}</span>}
        {vigente?.vence && ` Vence el ${formatearFecha(vigente.vence)}: ${enDias(vigente.dias_restantes!)}.`}
      </p>
      {abierto === null && tipo.activo && (
        <p>
          <button onClick={() => setAbierto('nuevo')}>{vigente?.vence ? 'Renovar' : 'Registrar'}</button>
        </p>
      )}
      {abierto !== null && (
        <Formulario
          key={abierto === 'nuevo' ? 'nuevo' : abierto.id}
          organizacionId={orgId!}
          tipoId={tipo.id}
          titular={titular}
          documento={abierto === 'nuevo' ? null : abierto}
          renueva={abierto === 'nuevo' && Boolean(vigente?.vence)}
          alCerrar={() => setAbierto(null)}
          alTerminar={alTerminar}
        />
      )}
      {versiones.length > 0 && (
        <section className="seccion">
          <h2>Historial</h2>
          <ul className="lista">
            {versiones.map((d) => (
              <li key={d.id} className={d.anulado_en ? 'inactivo' : ''}>
                <div>
                  <strong>Vence el {formatearFecha(d.vence)}</strong>{' '}
                  {d.id === vigente?.documento_id && <span className="etiqueta exito">El más reciente</span>}
                  {d.anulado_en && <span className="etiqueta apagada">Anulado</span>}
                </div>
                <div className="detalle">
                  {[
                    d.desde && `desde ${formatearFecha(d.desde)}`,
                    d.numero && `n.º ${d.numero}`,
                    d.expedido_por,
                    d.anulado_motivo && `motivo: ${d.anulado_motivo}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
                {!d.anulado_en && (
                  <button
                    className="secundario enlace-editar"
                    aria-label={`Corregir el que vence el ${formatearFecha(d.vence)}`}
                    onClick={() => setAbierto(d)}
                  >
                    Corregir
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  )
}

type PropsFormulario = {
  organizacionId: string
  tipoId: string
  titular: Titular
  documento: Documento | null
  renueva: boolean
  alCerrar: () => void
  alTerminar: () => void
}

function Formulario({ organizacionId, tipoId, titular, documento, renueva, alCerrar, alTerminar }: PropsFormulario) {
  const [f, setF] = useState({
    numero: documento?.numero ?? '',
    expedido_por: documento?.expedido_por ?? '',
    desde: documento?.desde ?? '',
    vence: documento?.vence ?? '',
  })
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      alTerminar()
    } catch (e) {
      setError(traducirError(e).message)
      setOcupado(false)
    }
  }

  return (
    <>
      <form
        className="formulario formulario-seccion"
        onSubmit={(e) => {
          e.preventDefault()
          void ejecutar(() => guardarDocumento(organizacionId, tipoId, titular, f, documento?.id))
        }}
      >
        {renueva && <p className="ayuda">El anterior queda en el historial.</p>}
        {documento && <p className="ayuda">Corrige un dato mal escrito. Si lo renovaste, cancela y toca «Renovar».</p>}
        <label>
          Vence el *
          <input type="date" required value={f.vence} onChange={(e) => setF({ ...f, vence: e.target.value })} />
          <small className="ayuda">El último día en que sirve.</small>
        </label>
        <label>
          Desde
          <input type="date" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} />
        </label>
        <label>
          Número
          <input value={f.numero} onChange={(e) => setF({ ...f, numero: e.target.value })} />
        </label>
        <label>
          Quién lo expide
          <input placeholder="Ej.: la aseguradora" value={f.expedido_por} onChange={(e) => setF({ ...f, expedido_por: e.target.value })} />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="acciones">
          <button type="submit" disabled={ocupado}>
            {ocupado ? 'Guardando…' : 'Guardar'}
          </button>
          <button type="button" className="secundario" onClick={alCerrar}>
            Cancelar
          </button>
        </div>
      </form>
      {documento && (
        <ConMotivo
          titulo="Anular este documento"
          ayuda="Para uno repetido o que no era. Queda en el historial como anulado y deja de contar."
          boton="Anular documento"
          ocupado={ocupado}
          alConfirmar={(motivo) => void ejecutar(() => anularDocumento(documento.id, motivo))}
        />
      )}
    </>
  )
}
