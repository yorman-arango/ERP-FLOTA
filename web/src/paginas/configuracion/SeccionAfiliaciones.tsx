import { useState, type FormEvent } from 'react'
import {
  guardarAfiliacion,
  listarAfiliaciones,
  TAMANO_PAGINA,
  traducirError,
  type Afiliacion,
  type DatosAfiliacion,
  type EstadoAsignacion,
  type OpcionVehiculo,
  type Transportadora,
} from '../../lib/datos'
import { formatearFecha } from '../../lib/formato'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'

const ESTADO: Record<EstadoAsignacion, { texto: string; clase: string }> = {
  vigente: { texto: 'Vigente', clase: 'exito' },
  programada: { texto: 'Programada', clase: '' },
  terminada: { texto: 'Terminada', clase: 'apagada' },
}

type Props = { organizacionId: string; transportadoras: Transportadora[]; vehiculos: OpcionVehiculo[] }

export function SeccionAfiliaciones({ organizacionId, transportadoras, vehiculos }: Props) {
  const [pagina, setPagina] = useState(1)
  // null = formulario cerrado; 'nueva' o la afiliación que se edita.
  const [abierta, setAbierta] = useState<Afiliacion | 'nueva' | null>(null)
  const carga = useCarga(`${organizacionId}:${pagina}`, () => listarAfiliaciones(organizacionId, pagina))

  return (
    <section className="seccion">
      <div className="titulo-seccion">
        <h2>Empresa de cada bus</h2>
        {!abierta && (
          <button className="secundario" onClick={() => setAbierta('nueva')}>
            Afiliar bus
          </button>
        )}
      </div>
      {abierta && (
        <Formulario
          key={abierta === 'nueva' ? 'nueva' : abierta.id}
          organizacionId={organizacionId}
          afiliacion={abierta === 'nueva' ? null : abierta}
          transportadoras={transportadoras}
          vehiculos={vehiculos}
          alCerrar={() => setAbierta(null)}
          alGuardar={() => {
            setAbierta(null)
            carga.recargar()
          }}
        />
      )}
      {carga.cargando ? (
        <Cargando />
      ) : carga.error ? (
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
      ) : carga.datos!.total === 0 ? (
        <p className="vacio">Ningún bus tiene empresa todavía.</p>
      ) : (
        <>
          <ul className="lista">
            {carga.datos!.filas.map((a) => (
              <li key={a.id} className={a.estado === 'terminada' ? 'inactivo' : ''}>
                <div>
                  <strong className="placa">{a.placa}</strong>
                  <span className={`etiqueta ${ESTADO[a.estado].clase}`}>{ESTADO[a.estado].texto}</span>
                </div>
                <div className="detalle">
                  {a.transportadora_nombre} · {formatearFecha(a.fecha_inicio)} –{' '}
                  {a.fecha_fin ? formatearFecha(a.fecha_fin) : 'sin fecha de fin'}
                </div>
                <div className="acciones-fila">
                  <button className="secundario" onClick={() => setAbierta(a)} aria-label={`Editar empresa de ${a.placa}`}>
                    Editar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {carga.datos!.total > TAMANO_PAGINA && (
            <Paginador pagina={pagina} tamano={TAMANO_PAGINA} total={carga.datos!.total} alCambiar={setPagina} />
          )}
        </>
      )}
    </section>
  )
}

type PropsFormulario = Props & { afiliacion: Afiliacion | null; alCerrar: () => void; alGuardar: () => void }

function Formulario({ organizacionId, afiliacion, transportadoras, vehiculos, alCerrar, alGuardar }: PropsFormulario) {
  const [datos, setDatos] = useState<DatosAfiliacion>({
    vehiculo_id: afiliacion?.vehiculo_id ?? '',
    transportadora_id: afiliacion?.transportadora_id ?? (transportadoras.length === 1 ? transportadoras[0].id : ''),
    fecha_inicio: afiliacion?.fecha_inicio ?? '',
    fecha_fin: afiliacion?.fecha_fin ?? '',
  })
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const opciones = vehiculos.filter((v) => v.activo || v.id === afiliacion?.vehiculo_id)

  function cambiar(campo: keyof DatosAfiliacion, valor: string) {
    setDatos((d) => ({ ...d, [campo]: valor }))
  }

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    try {
      await guardarAfiliacion(organizacionId, datos, afiliacion?.id)
      alGuardar()
    } catch (err) {
      setError(traducirError(err).message)
      setEnviando(false)
    }
  }

  return (
    <form className="formulario formulario-seccion" onSubmit={(e) => void alEnviar(e)}>
      <label>
        Bus *
        <select required value={datos.vehiculo_id} onChange={(e) => cambiar('vehiculo_id', e.target.value)}>
          <option value="">Elige un bus…</option>
          {opciones.map((v) => (
            <option key={v.id} value={v.id}>
              {v.placa}
              {v.movil ? ` · móvil ${v.movil}` : ''}
            </option>
          ))}
        </select>
      </label>
      <label>
        Empresa *
        <select required value={datos.transportadora_id} onChange={(e) => cambiar('transportadora_id', e.target.value)}>
          <option value="">Elige una empresa…</option>
          {transportadoras.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </select>
        <small className="ayuda">Si la empresa del bus no aparece, déjalo sin afiliar por ahora: igual se puede registrar.</small>
      </label>
      <label>
        Desde *
        <input type="date" required value={datos.fecha_inicio} onChange={(e) => cambiar('fecha_inicio', e.target.value)} />
      </label>
      <label>
        Hasta
        <input type="date" value={datos.fecha_fin} onChange={(e) => cambiar('fecha_fin', e.target.value)} />
        <small className="ayuda">Déjala vacía mientras siga en la empresa.</small>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="acciones">
        <button type="submit" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" className="secundario" onClick={alCerrar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
