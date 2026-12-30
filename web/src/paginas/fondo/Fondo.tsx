import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { fijarFondoInicial, listarEmergencias, saldosFondo, TAMANO_PAGINA, traducirError, type FilaFondo } from '../../lib/datos'
import { formatearFecha, formatearPesos, pesosDesdeTexto } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { CampoPesos } from '../../componentes/CampoPesos'
import { Cargando } from '../../componentes/Cargando'
import { Cifras } from '../../componentes/Cifras'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'

/** Fondo de emergencias: cuánto hay, cuánto puso y usó cada bus, y en qué se ha gastado (/fondo). */
export function Fondo() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [pagina, setPagina] = useState(1)
  const saldos = useCarga(orgId && admin ? orgId : null, () => saldosFondo(orgId!))
  const usos = useCarga(orgId && admin ? `${orgId}:${pagina}` : null, () => listarEmergencias(orgId!, pagina))

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (saldos.cargando) return <Cargando />
  if (saldos.error) return <ErrorConReintento mensaje={saldos.error} alReintentar={saldos.recargar} />
  const total = saldos.datos!.find((f) => f.tipo === 'total')
  const buses = saldos.datos!.filter((f) => f.tipo === 'vehiculo')

  if (!total)
    return (
      <section>
        <h1>Fondo de emergencias</h1>
        <p className="vacio">
          Todavía no hay buses. <Link to="/vehiculos/nuevo">Crea el primero</Link>.
        </p>
      </section>
    )
  return (
    <section>
      <div className="titulo-seccion">
        <h1>Fondo de emergencias</h1>
        <Link className="boton" to="/fondo/nueva">
          Registrar emergencia
        </Link>
      </div>
      <Cifras
        cifras={[
          { nombre: 'Hay en el fondo', valor: formatearPesos(total.queda) },
          { nombre: 'Aportado por todos', valor: formatearPesos(total.aportado) },
          { nombre: 'Usado', valor: formatearPesos(total.usado) },
        ]}
      />
      <h2>Por bus</h2>
      <div className="tabla-ancha tarjeta-tabla">
        <table>
          <thead>
            <tr>
              <th scope="col">Bus</th>
              <th scope="col">Ha aportado</th>
              <th scope="col">Ha usado</th>
              <th scope="col">Le queda</th>
            </tr>
          </thead>
          <tbody>
            {buses.map((b) => (
              <tr key={b.vehiculo_id}>
                <th scope="row">{b.placa}</th>
                <td>{formatearPesos(b.aportado)}</td>
                <td>{formatearPesos(b.usado)}</td>
                <td>{formatearPesos(b.queda)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ayuda">
        Los aportes se escriben en el recibo de cada día. Si a un bus le queda un valor negativo, usó plata que pusieron los demás.
      </p>
      <SaldosIniciales buses={buses} alGuardar={saldos.recargar} />

      <section className="seccion">
        <h2>En qué se ha usado</h2>
        {usos.cargando ? (
          <Cargando />
        ) : usos.error ? (
          <ErrorConReintento mensaje={usos.error} alReintentar={usos.recargar} />
        ) : usos.datos!.total === 0 ? (
          <p className="vacio">Todavía no se ha usado el fondo.</p>
        ) : (
          <>
            <ul className="lista">
              {usos.datos!.filas.map((e) => (
                <li key={e.id}>
                  <div>
                    <strong>{e.detalle}</strong>
                  </div>
                  <div className="valor">{formatearPesos(e.valor_fondo)}</div>
                  <div className="detalle">
                    {[formatearFecha(e.fecha), e.placa, `costó ${formatearPesos(e.costo_total)}`, e.proveedor_nombre].filter(Boolean).join(' · ')}
                  </div>
                  <Link className="enlace-editar" to={`/fondo/${e.id}`} aria-label={`Abrir ${e.detalle} del ${formatearFecha(e.fecha)}`}>
                    Abrir
                  </Link>
                </li>
              ))}
            </ul>
            {usos.datos!.total > TAMANO_PAGINA && (
              <Paginador pagina={pagina} tamano={TAMANO_PAGINA} total={usos.datos!.total} alCambiar={setPagina} />
            )}
          </>
        )}
      </section>
    </section>
  )
}

/** Lo que cada bus ya había puesto antes de usar esta app. */
function SaldosIniciales({ buses, alGuardar }: { buses: FilaFondo[]; alGuardar: () => void }) {
  const [bus, setBus] = useState('')
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const elegido = buses.find((b) => b.vehiculo_id === bus)
  const valor = pesosDesdeTexto(texto)

  return (
    <details className="plegable">
      <summary>¿Ya venían aportando antes de usar esta app?</summary>
      <form
        className="formulario"
        onSubmit={async (e) => {
          e.preventDefault()
          if (valor === null) return
          setOcupado(true)
          setError(null)
          try {
            await fijarFondoInicial(bus, valor)
            alGuardar()
          } catch (err) {
            setError(traducirError(err).message)
            setOcupado(false)
          }
        }}
      >
        <p className="ayuda">Escribe cuánto llevaba cada bus. No incluyas los aportes que ya están en los recibos: esos se suman solos.</p>
        <label>
          Bus *
          <select
            required
            value={bus}
            onChange={(e) => {
              const b = buses.find((x) => x.vehiculo_id === e.target.value)
              setBus(e.target.value)
              setTexto(b && b.inicial > 0 ? String(b.inicial) : '')
            }}
          >
            <option value="">Elige un bus…</option>
            {buses.map((b) => (
              <option key={b.vehiculo_id} value={b.vehiculo_id!}>
                {b.placa}
                {b.movil ? ` · móvil ${b.movil}` : ''}
                {b.inicial > 0 ? ` · ${formatearPesos(b.inicial)}` : ''}
              </option>
            ))}
          </select>
        </label>
        <CampoPesos etiqueta="Llevaba aportado *" requerido valor={texto} alCambiar={setTexto} />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="acciones">
          <button type="submit" className="secundario" disabled={ocupado || !elegido}>
            Guardar
          </button>
        </div>
      </form>
    </details>
  )
}
