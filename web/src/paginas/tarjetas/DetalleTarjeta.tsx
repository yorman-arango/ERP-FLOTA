import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  anularTarjeta,
  cambiarConceptoTarjeta,
  conceptosTarjeta,
  enlaceDocumentoTarjeta,
  hoyEnOrganizacion,
  lineasTarjeta,
  listarCategorias,
  obtenerTarjeta,
  pagarTarjeta,
  tarjetasDelMes,
  traducirError,
  type Categoria,
  type ConceptoTarjeta,
  type LineaTarjeta,
} from '../../lib/datos'
import { formatearFecha, formatearPesos, nombreMes, pesosDesdeTexto, sumarMeses } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { AvisoCierre } from '../../componentes/AvisoCierre'
import { CampoPesos } from '../../componentes/CampoPesos'
import { Cargando } from '../../componentes/Cargando'
import { Cifras } from '../../componentes/Cifras'
import { ConMotivo } from '../../componentes/ConMotivo'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'

/** Una tarjeta integral: cuánto falta, sus cobros, el pago y cómo cuenta cada cobro (/tarjetas/:id). */
export function DetalleTarjeta() {
  const { id = '' } = useParams()
  const navegar = useNavigate()
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const carga = useCarga(orgId && admin ? `${orgId}:${id}` : null, async () => {
    const tarjeta = await obtenerTarjeta(orgId!, id)
    const [filas, lineas, conceptos, categorias, hoy] = await Promise.all([
      tarjetasDelMes(orgId!, tarjeta.mes.slice(0, 7)),
      lineasTarjeta(orgId!, id),
      conceptosTarjeta(orgId!),
      listarCategorias(orgId!),
      hoyEnOrganizacion(orgId!),
    ])
    return { tarjeta, fila: filas.find((f) => f.tarjeta_id === id)!, lineas, conceptos, categorias, hoy }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { tarjeta, fila, lineas, conceptos, categorias, hoy } = carga.datos!
  const mes = tarjeta.mes.slice(0, 7)

  async function hacer(accion: () => Promise<unknown>, despues: () => void = carga.recargar) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      despues()
    } catch (err) {
      setError(traducirError(err).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <section>
      <p>
        <Link to={`/tarjetas?mes=${mes}`}>‹ Volver a las tarjetas</Link>
      </p>
      <h1>
        Tarjeta de {fila.placa}, {nombreMes(mes)}
      </h1>
      <p className="ayuda">
        {[`Cobrada en ${nombreMes(tarjeta.periodo_documento.slice(0, 7))}`, tarjeta.numero].filter(Boolean).join(' · ')}
      </p>
      <Cifras
        cifras={[
          { nombre: 'Falta por pagar', valor: formatearPesos(fila.por_pagar) },
          { nombre: 'Valor de la tarjeta', valor: formatearPesos(tarjeta.total) },
          ...(fila.sobra ? [{ nombre: 'Sobra para el mes siguiente', valor: formatearPesos(fila.sobra) }] : []),
        ]}
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <dl className="totales">
        <div>
          <dt>Valor de la tarjeta</dt>
          <dd>{formatearPesos(tarjeta.total)}</dd>
        </div>
        {tarjeta.anticipos_documento > 0 && (
          <div>
            <dt>Ya descontó la empresa</dt>
            <dd>− {formatearPesos(tarjeta.anticipos_documento)}</dd>
          </div>
        )}
        <div>
          <dt>Anticipos de {nombreMes(mes)}</dt>
          <dd>− {formatearPesos(fila.anticipos)}</dd>
        </div>
        <div>
          <dt>Sobró de {nombreMes(sumarMeses(mes, -1))}</dt>
          <dd>{fila.anterior_sin_tarjeta ? 'Sin tarjeta ese mes' : `− ${formatearPesos(fila.saldo_anterior)}`}</dd>
        </div>
        <div className="total-final">
          <dt>Había que pagar</dt>
          <dd>{formatearPesos(fila.falta)}</dd>
        </div>
        {tarjeta.pago_fecha && (
          <div>
            <dt>Pagado el {formatearFecha(tarjeta.pago_fecha)}</dt>
            <dd>{formatearPesos(tarjeta.pago_valor)}</dd>
          </div>
        )}
      </dl>
      {tarjeta.archivo && <AbrirDocumento ruta={tarjeta.archivo} />}
      <Pago
        key={`${tarjeta.pago_fecha}:${tarjeta.pago_valor}`}
        hoy={hoy}
        fecha={tarjeta.pago_fecha}
        valor={tarjeta.pago_valor}
        propuesto={fila.falta ?? 0}
        ocupado={ocupado}
        alGuardar={(fecha, valor) => void hacer(() => pagarTarjeta(id, fecha, valor))}
      />

      <section className="seccion">
        <h2>Cobros</h2>
        <Cobros lineas={lineas} />
        <ComoCuenta
          lineas={lineas}
          conceptos={conceptos}
          categorias={categorias}
          ocupado={ocupado}
          alCambiar={(conceptoId, cambio) => void hacer(() => cambiarConceptoTarjeta(conceptoId, cambio))}
        />
      </section>
      <AvisoCierre organizacionId={orgId!} mes={mes}>
        No se puede anular la tarjeta ni cambia lo que se contó como gasto. El pago sí se puede registrar.
      </AvisoCierre>
      <ConMotivo
        titulo="Anular esta tarjeta"
        ayuda="Deja de contar como gasto. Si solo hay que corregirla, anúlala y regístrala otra vez."
        boton="Anular tarjeta"
        ocupado={ocupado}
        alConfirmar={(motivo) => void hacer(() => anularTarjeta(id, motivo), () => navegar(`/tarjetas?mes=${mes}`))}
      />
    </section>
  )
}

function Cobros({ lineas }: { lineas: LineaTarjeta[] }) {
  return (
    <dl className="totales">
      {lineas.map((l) => (
        <div key={l.id}>
          <dt>
            {l.nombre} {l.en_recibos && <span className="etiqueta">Ya está en los recibos</span>}
          </dt>
          <dd>{formatearPesos(l.valor)}</dd>
        </div>
      ))}
    </dl>
  )
}

/** El documento se abre con un enlace que vence: se pide en el momento. */
function AbrirDocumento({ ruta }: { ruta: string }) {
  const [enlace, setEnlace] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  return (
    <p>
      {enlace ? (
        <a href={enlace} target="_blank" rel="noreferrer">
          Abrir el documento
        </a>
      ) : (
        <button
          type="button"
          className="secundario"
          onClick={() => {
            setError(null)
            enlaceDocumentoTarjeta(ruta).then(setEnlace, (e) => setError(traducirError(e).message))
          }}
        >
          Ver el documento
        </button>
      )}
      {error && (
        <span className="error" role="alert">
          {' '}
          {error}
        </span>
      )}
    </p>
  )
}

type PropsPago = {
  hoy: string
  fecha: string | null
  valor: number | null
  propuesto: number
  ocupado: boolean
  alGuardar: (fecha: string | null, valor: number | null) => void
}

function Pago({ hoy, fecha, valor, propuesto, ocupado, alGuardar }: PropsPago) {
  const [f, setF] = useState({ fecha: fecha ?? hoy, valor: String(valor ?? propuesto) })
  return (
    <details className="plegable" open={!fecha && propuesto > 0}>
      <summary>{fecha ? 'Corregir el pago' : 'Registrar el pago'}</summary>
      <form
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault()
          alGuardar(f.fecha, pesosDesdeTexto(f.valor))
        }}
      >
        <label>
          Fecha del pago *
          <input type="date" required max={hoy} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} />
        </label>
        <CampoPesos etiqueta="Cuánto se pagó *" requerido valor={f.valor} alCambiar={(v) => setF({ ...f, valor: v })} />
        <div className="acciones">
          <button type="submit" disabled={ocupado}>
            Guardar pago
          </button>
          {fecha && (
            <button type="button" className="secundario" disabled={ocupado} onClick={() => alGuardar(null, null)}>
              Quitar el pago
            </button>
          )}
        </div>
      </form>
    </details>
  )
}

type PropsComoCuenta = {
  lineas: LineaTarjeta[]
  conceptos: ConceptoTarjeta[]
  categorias: Categoria[]
  ocupado: boolean
  alCambiar: (conceptoId: string, cambio: { categoria_id?: string; en_recibos?: boolean }) => void
}

function ComoCuenta({ lineas, conceptos, categorias, ocupado, alCambiar }: PropsComoCuenta) {
  const usados = conceptos.filter((c) => lineas.some((l) => l.concepto_id === c.id))
  return (
    <details className="plegable">
      <summary>Cambiar cómo cuenta cada cobro</summary>
      <p className="ayuda">
        Vale para todas las tarjetas, menos en los meses cerrados. Marca «Ya está en los recibos» si ese cobro también se descuenta cada día: se sigue
        pagando, pero no se cuenta como gasto dos veces.
      </p>
      {usados.map((c) => (
        <fieldset key={c.id} className="opciones" disabled={ocupado}>
          <legend>{c.nombre}</legend>
          <select aria-label={`Categoría de ${c.nombre}`} value={c.categoria_id} onChange={(e) => alCambiar(c.id, { categoria_id: e.target.value })}>
            {categorias
              .filter((k) => k.id === c.categoria_id || (k.activo && k.codigo !== 'acpm'))
              .map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nombre}
                </option>
              ))}
          </select>
          <label className="casilla">
            <input type="checkbox" checked={c.en_recibos} onChange={(e) => alCambiar(c.id, { en_recibos: e.target.checked })} />
            Ya está en los recibos diarios
          </label>
        </fieldset>
      ))}
    </details>
  )
}
