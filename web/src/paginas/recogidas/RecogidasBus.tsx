import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import {
  anularRecoleccion,
  fijarInicioRecoleccion,
  hoyEnOrganizacion,
  listarRecolecciones,
  obtenerSaldo,
  registrarRecoleccion,
  TAMANO_PAGINA,
  traducirError,
  type SaldoPorRecoger,
} from '../../lib/datos'
import { formatearFecha, formatearPesos, pesosDesdeTexto } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { CampoPesos } from '../../componentes/CampoPesos'
import { Cargando } from '../../componentes/Cargando'
import { ConMotivo } from '../../componentes/ConMotivo'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'

/** Saldo por recoger de un bus, sus recogidas y el punto de partida (/recogidas/:vehiculoId). */
export function RecogidasBus() {
  const { vehiculoId = '' } = useParams()
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [pagina, setPagina] = useState(1)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const carga = useCarga(orgId && admin ? `${orgId}:${vehiculoId}:${pagina}` : null, async () => {
    const [saldo, recogidas, hoy] = await Promise.all([
      obtenerSaldo(orgId!, vehiculoId),
      listarRecolecciones(vehiculoId, pagina),
      hoyEnOrganizacion(orgId!),
    ])
    return { saldo, recogidas, hoy }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { saldo, recogidas, hoy } = carga.datos!
  if (!saldo) return <Navigate to="/recogidas" replace />

  // Al terminar se vuelve a cargar todo: el saldo lo recalcula la base.
  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      setPagina(1)
      carga.recargar()
    } catch (e) {
      setError(traducirError(e).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <section>
      <p>
        <Link to="/recogidas">‹ Todos los buses</Link>
      </p>
      <h1>Recogidas · {saldo.placa}</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {saldo.desde === null ? (
        <>
          <p>
            Indica desde qué día empezar a contar y cuánto dinero había por recoger ese día. Así no aparece como pendiente lo que ya
            recogiste.
          </p>
          <FormularioInicio
            saldo={saldo}
            hoy={hoy}
            ocupado={ocupado}
            alGuardar={(desde, valor) => void ejecutar(() => fijarInicioRecoleccion(vehiculoId, desde, valor))}
          />
        </>
      ) : (
        <>
          <Saldo saldo={saldo} />
          <section className="seccion">
            <h2>Registrar una recogida</h2>
            <FormularioRecogida
              desde={saldo.desde}
              hoy={hoy}
              ocupado={ocupado}
              alGuardar={(fecha, valor, obs) => void ejecutar(() => registrarRecoleccion(vehiculoId, fecha, valor, obs))}
            />
          </section>
          <section className="seccion">
            <h2>Historial</h2>
            {recogidas.total === 0 && <p className="vacio">Todavía no hay recogidas.</p>}
            <ul className="lista">
              {recogidas.filas.map((r) => (
                <li key={r.id} className={r.anulado_en ? 'inactivo' : ''}>
                  <div>
                    <strong>{formatearPesos(r.valor)}</strong>{' '}
                    {r.anulado_en && <span className="etiqueta apagada">Anulada</span>}
                  </div>
                  <div className="detalle">
                    {formatearFecha(r.fecha_caja)}
                    {r.observaciones && ` · ${r.observaciones}`}
                    {r.anulado_motivo && ` · Motivo: ${r.anulado_motivo}`}
                    {!r.anulado_en && r.fecha_caja < saldo.desde! && ' · Anterior a la fecha de inicio: no cuenta en el saldo'}
                  </div>
                  {!r.anulado_en && (
                    <ConMotivo
                      titulo="Anular"
                      ayuda="Si el valor o la fecha quedaron mal, anúlala y registra otra."
                      boton="Anular recogida"
                      ocupado={ocupado}
                      alConfirmar={(motivo) => void ejecutar(() => anularRecoleccion(r.id, motivo))}
                    />
                  )}
                </li>
              ))}
            </ul>
            {recogidas.total > TAMANO_PAGINA && (
              <Paginador pagina={pagina} tamano={TAMANO_PAGINA} total={recogidas.total} alCambiar={setPagina} />
            )}
          </section>
          <details className="plegable seccion">
            <summary>Cambiar desde cuándo contar</summary>
            <FormularioInicio
              saldo={saldo}
              hoy={hoy}
              ocupado={ocupado}
              alGuardar={(desde, valor) => void ejecutar(() => fijarInicioRecoleccion(vehiculoId, desde, valor))}
            />
          </details>
        </>
      )}
    </section>
  )
}

function Saldo({ saldo: s }: { saldo: SaldoPorRecoger }) {
  const avisos: string[] = []
  if (s.dias_sin_dato) avisos.push(`${s.dias_sin_dato} días sin dato`)
  if (s.dias_por_revisar) avisos.push(`${s.dias_por_revisar} recibos por revisar`)
  return (
    <>
      <dl className="totales">
        <div>
          <dt>Había por recoger el {formatearFecha(s.desde!)}</dt>
          <dd>{formatearPesos(s.saldo_inicial)}</dd>
        </div>
        <div>
          <dt>Netos de los recibos desde ese día</dt>
          <dd>{formatearPesos(s.netos)}</dd>
        </div>
        {s.apartado > 0 && (
          <div>
            <dt>Separado para anticipos y fondo</dt>
            <dd>− {formatearPesos(s.apartado)}</dd>
          </div>
        )}
        <div>
          <dt>Recogido</dt>
          <dd>{formatearPesos(s.recogido)}</dd>
        </div>
        <div className="total-final">
          <dt>Por recoger</dt>
          <dd>{formatearPesos(s.saldo)}</dd>
        </div>
      </dl>
      {s.saldo! < 0 && (
        <p className="ayuda">Has recogido más de lo que suman los recibos: puede faltar un recibo por digitar o haber una recogida de más.</p>
      )}
      {avisos.length > 0 && (
        <p className="ayuda">
          Este saldo puede cambiar: hay {avisos.join(' y ')}.{' '}
          <Link to={`/operacion?bus=${s.vehiculo_id}`}>Ir al registro diario</Link>
        </p>
      )}
    </>
  )
}

type PropsInicio = { saldo: SaldoPorRecoger; hoy: string; ocupado: boolean; alGuardar: (desde: string, valor: number) => void }

function FormularioInicio({ saldo, hoy, ocupado, alGuardar }: PropsInicio) {
  const [desde, setDesde] = useState(saldo.desde ?? '')
  const [valor, setValor] = useState(saldo.saldo_inicial === null ? '' : String(saldo.saldo_inicial))
  const pesos = pesosDesdeTexto(valor)
  return (
    <form
      className="formulario"
      onSubmit={(e) => {
        e.preventDefault()
        if (pesos !== null) alGuardar(desde, pesos)
      }}
    >
      <label>
        Contar desde *
        <input type="date" required max={hoy} value={desde} onChange={(e) => setDesde(e.target.value)} />
        <small className="ayuda">Se cuentan los recibos y las recogidas desde ese día.</small>
      </label>
      <CampoPesos etiqueta="Por recoger al empezar ese día *" requerido valor={valor} alCambiar={setValor} />
      <small className="ayuda">Si ya habías recogido todo, escribe 0.</small>
      <div className="acciones">
        <button type="submit" disabled={ocupado || pesos === null}>
          Guardar
        </button>
      </div>
    </form>
  )
}

type PropsRecogida = {
  desde: string
  hoy: string
  ocupado: boolean
  alGuardar: (fecha: string, valor: number, observaciones: string) => void
}

function FormularioRecogida({ desde, hoy, ocupado, alGuardar }: PropsRecogida) {
  const [fecha, setFecha] = useState(hoy)
  const [valor, setValor] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const pesos = pesosDesdeTexto(valor)
  return (
    <form
      className="formulario"
      onSubmit={(e) => {
        e.preventDefault()
        if (pesos !== null) alGuardar(fecha, pesos, observaciones)
      }}
    >
      <label>
        Fecha *
        <input type="date" required min={desde} max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </label>
      <CampoPesos etiqueta="Valor recogido *" requerido valor={valor} alCambiar={setValor} />
      <label>
        Observaciones
        <input value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
      </label>
      <div className="acciones">
        <button type="submit" disabled={ocupado || pesos === null}>
          Registrar recogida
        </button>
      </div>
    </form>
  )
}
