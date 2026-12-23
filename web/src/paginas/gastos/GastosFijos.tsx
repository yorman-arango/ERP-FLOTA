import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import {
  cierresDelMes,
  confirmarFijo,
  deshacerOmision,
  fijosDelMes,
  fijosPendientes,
  gastosSinFijo,
  hoyEnOrganizacion,
  omitirFijo,
  soltarFijo,
  traducirError,
  type GastoFijoMes,
} from '../../lib/datos'
import { esMes, formatearFecha, formatearPesos, nombreMes, pesosDesdeTexto, sumarDias, sumarMeses } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { AvisoCierre } from '../../componentes/AvisoCierre'
import { AvisoRepetido } from '../../componentes/AvisoRepetido'
import { CampoPesos } from '../../componentes/CampoPesos'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { NavegarMes } from '../../componentes/NavegarMes'
import { useCarga } from '../../componentes/useCarga'
import { CatalogoFijos } from './CatalogoFijos'

/** Gastos fijos por confirmar en el mes, y cuáles se repiten (/gastos/fijos?mes=2026-10). */
export function GastosFijos() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [parametros, setParametros] = useSearchParams()
  const inicio = useCarga(orgId && admin ? orgId : null, () => hoyEnOrganizacion(orgId!))
  // Cambia al guardar en el catálogo, para volver a pedir las propuestas.
  const [version, setVersion] = useState(0)

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (inicio.cargando) return <Cargando />
  if (inicio.error) return <ErrorConReintento mensaje={inicio.error} alReintentar={inicio.recargar} />
  const hoy = inicio.datos!
  const mesActual = hoy.slice(0, 7)
  const pedido = parametros.get('mes')
  const mes = pedido && esMes(pedido) && pedido <= mesActual ? pedido : mesActual
  const irA = (m: string) => setParametros({ mes: m })

  return (
    <section>
      <p>
        <Link to={`/gastos?mes=${mes}`}>‹ Volver a gastos</Link>
      </p>
      <h1>Gastos fijos</h1>
      <p className="ayuda">Lo que se paga todos los meses. La app lo propone y solo suma cuando lo confirmas.</p>
      <div className="filtros">
        <NavegarMes mes={mes} mesActual={mesActual} alCambiar={irA} />
      </div>
      <DelMes key={`${orgId}:${mes}:${version}`} organizacionId={orgId!} mes={mes} hoy={hoy} alIr={irA} />
      <CatalogoFijos key={orgId} organizacionId={orgId!} mesActual={mesActual} alCambiar={() => setVersion((v) => v + 1)} />
    </section>
  )
}

function DelMes({ organizacionId, mes, hoy, alIr }: { organizacionId: string; mes: string; hoy: string; alIr: (mes: string) => void }) {
  const carga = useCarga('mes', async () => {
    const [filas, pendientes, cierres] = await Promise.all([
      fijosDelMes(organizacionId, mes),
      fijosPendientes(organizacionId),
      cierresDelMes(organizacionId, mes),
    ])
    return { filas, pendientes, cerrado: cierres.vigente !== null }
  })
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { filas, pendientes, cerrado } = carga.datos!
  const otrosMeses = [...new Set(pendientes.map((p) => p.mes.slice(0, 7)))].filter((m) => m !== mes)
  return (
    <>
      <AvisoCierre organizacionId={organizacionId} mes={mes}>
        Lo que no se confirmó quedó por fuera.
      </AvisoCierre>
      {otrosMeses.length > 0 && (
        <div className="cuadre mal" role="status">
          <strong>! Faltan por confirmar en otros meses</strong>
          <div>
            {otrosMeses.map((m) => (
              <button key={m} className="secundario" onClick={() => alIr(m)}>
                {nombreMes(m)}
              </button>
            ))}
          </div>
        </div>
      )}
      {filas.length === 0 ? (
        <p className="vacio">No hay gastos fijos para {nombreMes(mes)}. Agrégalos abajo.</p>
      ) : (
        <ul className="lista">
          {filas.map((f) => (
            <Fila key={f.gasto_fijo_id} fijo={f} organizacionId={organizacionId} hoy={hoy} cerrado={cerrado} alTerminar={carga.recargar} />
          ))}
        </ul>
      )}
    </>
  )
}

const ESTADOS: Record<GastoFijoMes['estado'], { nombre: string; clase: string }> = {
  pendiente: { nombre: 'Por confirmar', clase: 'etiqueta alerta' },
  por_venir: { nombre: 'Aún no toca', clase: 'etiqueta apagada' },
  confirmado: { nombre: 'Confirmado', clase: 'etiqueta exito' },
  omitido: { nombre: 'No se cobró', clase: 'etiqueta apagada' },
  cerrado: { nombre: 'No se confirmó', clase: 'etiqueta apagada' },
}

type PropsFila = { fijo: GastoFijoMes; organizacionId: string; hoy: string; cerrado: boolean; alTerminar: () => void }

function Fila({ fijo: f, organizacionId, hoy, cerrado, alTerminar }: PropsFila) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [abierto, setAbierto] = useState(false)
  const de = `${f.nombre} de ${f.placa ?? 'gastos generales'}`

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
    <li>
      <div>
        <strong>{f.nombre}</strong> · {f.placa ?? 'General'} <span className={ESTADOS[f.estado].clase}>{ESTADOS[f.estado].nombre}</span>
      </div>
      <div className="detalle">
        {[
          formatearPesos(f.valor_confirmado ?? f.valor_propuesto),
          formatearFecha(f.fecha_confirmada ?? f.fecha_propuesta),
          f.categoria_nombre,
          f.proveedor_nombre,
        ]
          .filter(Boolean)
          .join(' · ')}
      </div>
      {f.gasto_id && (
        <Link className="enlace-editar" to={`/gastos/${f.gasto_id}`} aria-label={`Abrir el gasto de ${de}`}>
          Abrir
        </Link>
      )}
      <div className="acciones-fila">
        {cerrado ? null : f.gasto_id ? (
          <button
            className="secundario"
            disabled={ocupado}
            aria-label={`Soltar el gasto de ${de}`}
            onClick={() => void ejecutar(() => soltarFijo(f.gasto_id!))}
          >
            No era este gasto
          </button>
        ) : (
          !abierto && (
            <>
              <button aria-label={`Confirmar ${de}`} disabled={ocupado} onClick={() => setAbierto(true)}>
                Confirmar
              </button>
              {f.omitido_id ? (
                <button className="secundario" disabled={ocupado} onClick={() => void ejecutar(() => deshacerOmision(f.omitido_id!))}>
                  Deshacer
                </button>
              ) : (
                <button
                  className="secundario"
                  aria-label={`Este mes no se cobró ${de}`}
                  disabled={ocupado}
                  onClick={() => void ejecutar(() => omitirFijo(organizacionId, f.gasto_fijo_id, f.mes))}
                >
                  Este mes no se cobró
                </button>
              )}
            </>
          )
        )}
      </div>
      {abierto && (
        <div className="plegable">
          <Confirmar
            fijo={f}
            organizacionId={organizacionId}
            hoy={hoy}
            ocupado={ocupado}
            alCancelar={() => setAbierto(false)}
            alConfirmar={(datos) => void ejecutar(() => confirmarFijo(f.gasto_fijo_id, f.mes, datos))}
          />
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </li>
  )
}

type PropsConfirmar = {
  fijo: GastoFijoMes
  organizacionId: string
  hoy: string
  ocupado: boolean
  alCancelar: () => void
  alConfirmar: (datos: Parameters<typeof confirmarFijo>[2]) => void
}

function Confirmar({ fijo: f, organizacionId, hoy, ocupado, alCancelar, alConfirmar }: PropsConfirmar) {
  const mes = f.mes.slice(0, 7)
  const finDeMes = sumarDias(`${sumarMeses(mes, 1)}-01`, -1)
  const [yaExiste, setYaExiste] = useState(false)
  const [gastoId, setGastoId] = useState('')
  const [texto, setTexto] = useState(String(f.valor_propuesto))
  const [fecha, setFecha] = useState(f.fecha_propuesta > hoy ? hoy : f.fecha_propuesta)
  const [pagado, setPagado] = useState(true)
  const valor = pesosDesdeTexto(texto)
  const existentes = useCarga('existentes', () => gastosSinFijo(organizacionId, f.vehiculo_id, mes))

  if (existentes.cargando) return <Cargando />
  if (existentes.error) return <ErrorConReintento mensaje={existentes.error} alReintentar={existentes.recargar} />
  const gastos = existentes.datos!
  return (
    <form
      className="formulario"
      onSubmit={(e) => {
        e.preventDefault()
        if (yaExiste) alConfirmar({ gasto_id: gastoId })
        else if (valor !== null) alConfirmar({ valor, fecha_servicio: fecha, fecha_caja: pagado ? fecha : null })
      }}
    >
      {gastos.length > 0 && (
        <label className="casilla">
          <input type="checkbox" checked={yaExiste} onChange={(e) => setYaExiste(e.target.checked)} />
          Ya lo había registrado en Gastos o en una factura
        </label>
      )}
      {yaExiste ? (
        <label>
          Gasto *
          <select required value={gastoId} onChange={(e) => setGastoId(e.target.value)}>
            <option value="">Elige el gasto…</option>
            {gastos.map((g) => (
              <option key={g.id} value={g.id}>
                {[formatearFecha(g.fecha_servicio), formatearPesos(g.valor), g.detalle].filter(Boolean).join(' · ')}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <>
          <CampoPesos etiqueta="Valor *" requerido valor={texto} alCambiar={setTexto} />
          <label>
            Fecha del gasto *
            <input
              type="date"
              required
              min={f.mes}
              max={finDeMes < hoy ? finDeMes : hoy}
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </label>
          <label className="casilla">
            <input type="checkbox" checked={pagado} disabled={!f.proveedor_id} onChange={(e) => setPagado(e.target.checked)} />
            Ya se pagó
          </label>
          {!f.proveedor_id && <small className="ayuda">Para dejarlo debiendo, primero edita el gasto fijo y ponle proveedor.</small>}
          {!pagado && <small className="ayuda">Queda como deuda con {f.proveedor_nombre}. Se ve en Facturas.</small>}
          {fecha && valor !== null && valor > 0 && (
            <AvisoRepetido
              organizacionId={organizacionId}
              vehiculoId={f.vehiculo_id}
              valor={valor}
              fecha={fecha}
              consejo="Si es el mismo y se puede elegir arriba, marca «Ya lo había registrado». Si viene en el recibo diario, elige «Este mes no se cobró» para no contarlo dos veces."
            />
          )}
        </>
      )}
      <div className="acciones">
        <button type="submit" disabled={ocupado}>
          {ocupado ? 'Guardando…' : 'Confirmar gasto'}
        </button>
        <button type="button" className="secundario" onClick={alCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
