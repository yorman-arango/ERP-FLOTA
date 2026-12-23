import { useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  anularFactura,
  anularPago,
  enlazarAFactura,
  gastosDeFactura,
  gastosEnlazables,
  hoyEnOrganizacion,
  listarCategorias,
  obtenerFactura,
  opcionesVehiculos,
  otrasPorPagar,
  pagosDeFactura,
  quitarDeFactura,
  registrarPago,
  TAMANO_PAGINA,
  traducirError,
  type Categoria,
  type FacturaDetalle,
  type GastoDetalle,
  type OpcionVehiculo,
} from '../../lib/datos'
import { formatearFecha, formatearPesos, nombreMes, pesosDesdeTexto } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { CampoPesos } from '../../componentes/CampoPesos'
import { Cargando } from '../../componentes/Cargando'
import { ConMotivo } from '../../componentes/ConMotivo'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { NavegarMes } from '../../componentes/NavegarMes'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'
import { ESTADOS, nombreFactura } from './estado'

/** Una factura con sus gastos y abonos (/facturas/:id). */
export function DetalleFactura() {
  const { id } = useParams()
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const navegar = useNavigate()
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [anularGastos, setAnularGastos] = useState<boolean | null>(null)
  const carga = useCarga(orgId && admin ? `${orgId}:${id}` : null, async () => {
    const factura = await obtenerFactura(orgId!, id!)
    const [gastos, pagos, otras, hoy, vehiculos, categorias] = await Promise.all([
      gastosDeFactura(orgId!, factura.id),
      pagosDeFactura(factura.id),
      otrasPorPagar(orgId!, factura),
      hoyEnOrganizacion(orgId!),
      opcionesVehiculos(orgId!),
      listarCategorias(orgId!),
    ])
    return { factura, gastos, pagos, otras, hoy, vehiculos, categorias }
  })

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { factura: f, gastos, pagos, otras, hoy, vehiculos, categorias } = carga.datos!
  const conAbonos = pagos.some((p) => !p.anulado_en)

  /** Ejecuta y vuelve a leer la factura: los saldos siempre vienen de la base de datos. */
  async function ejecutar(accion: () => Promise<void>, alTerminar: () => void = carga.recargar) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      alTerminar()
    } catch (e) {
      setError(traducirError(e).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <section>
      <p>
        <Link to="/facturas">‹ Volver a facturas</Link>
      </p>
      <div className="titulo-seccion">
        <h1>{nombreFactura(f)}</h1>
        <Link className="boton secundario" to={`/facturas/${f.id}/editar`}>
          Corregir
        </Link>
      </div>
      <p>
        <strong>{f.proveedor_nombre}</strong> <span className={ESTADOS[f.estado].clase}>{ESTADOS[f.estado].nombre}</span>
      </p>
      <p className="ayuda">
        {[
          `Del ${formatearFecha(f.fecha_emision)}`,
          f.fecha_vencimiento && `pagar hasta el ${formatearFecha(f.fecha_vencimiento)}`,
          f.detalle,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <dl className="totales">
        <div>
          <dt>Total</dt>
          <dd>{formatearPesos(f.total)}</dd>
        </div>
        <div>
          <dt>Pagado</dt>
          <dd>{formatearPesos(f.pagado)}</dd>
        </div>
        <div className="total-final">
          <dt>Falta por pagar</dt>
          <dd>{formatearPesos(f.saldo)}</dd>
        </div>
      </dl>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {f.saldo > 0 && (
        <FormularioAbono
          key={f.saldo}
          factura={f}
          otras={otras}
          hoy={hoy}
          ocupado={ocupado}
          alGuardar={(datos) => void ejecutar(() => registrarPago(datos))}
        />
      )}

      <section className="seccion">
        <h2>Gastos de la factura</h2>
        {gastos.length === 0 ? (
          <p className="vacio">Todavía no tiene gastos. Enlaza uno que ya exista o agrégalo con «Corregir».</p>
        ) : (
          <ul className="lista">
            {gastos.map((g) => (
              <FilaGasto key={`${g.origen}:${g.id}`} gasto={g}>
                {!conAbonos && (
                  <div className="acciones-fila">
                    <button
                      className="secundario"
                      disabled={ocupado}
                      aria-label={`Sacar de la factura ${tituloGasto(g)}`}
                      onClick={() => void ejecutar(() => quitarDeFactura(f.id, g))}
                    >
                      Sacar de la factura
                    </button>
                  </div>
                )}
              </FilaGasto>
            ))}
          </ul>
        )}
        <p className="ayuda">
          {conAbonos
            ? 'Para sacar o anular un gasto, primero anula los abonos.'
            : gastos.length > 0 && 'Al sacarlo, el gasto no se borra: queda sin factura.'}
        </p>
        <details className="plegable">
          <summary>Enlazar un gasto que ya existe</summary>
          <Enlazables
            organizacionId={orgId!}
            factura={f}
            mesActual={hoy.slice(0, 7)}
            vehiculos={vehiculos}
            categorias={categorias}
            ocupado={ocupado}
            alEnlazar={(g) => void ejecutar(() => enlazarAFactura(f.id, g))}
          />
        </details>
      </section>

      <section className="seccion">
        <h2>Abonos</h2>
        {pagos.length === 0 ? (
          <p className="vacio">Todavía no hay abonos.</p>
        ) : (
          <ul className="lista">
            {pagos.map((p) => (
              <li key={p.id} className={p.anulado_en ? 'inactivo' : ''}>
                <div>
                  <strong>{formatearPesos(p.valor)}</strong> · {formatearFecha(p.fecha_caja)}{' '}
                  {p.anulado_en && <span className="etiqueta apagada">Anulado</span>}
                </div>
                <div className="detalle">
                  {[
                    p.detalle,
                    p.facturas > 1 && `parte de un pago de ${formatearPesos(p.total_pago)} para ${p.facturas} facturas`,
                    p.anulado_motivo && `motivo: ${p.anulado_motivo}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
                {!p.anulado_en && (
                  <div className="acciones-fila">
                    <ConMotivo
                      titulo="Anular abono"
                      ayuda={
                        p.facturas > 1
                          ? `Este pago cubrió ${p.facturas} facturas: se anula completo y todas vuelven a deberse.`
                          : 'Queda guardado como anulado y la factura vuelve a deber ese valor.'
                      }
                      boton="Confirmar anulación"
                      ocupado={ocupado}
                      alConfirmar={(motivo) => void ejecutar(() => anularPago(p.pago_id, motivo))}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="seccion">
        {conAbonos ? (
          <p className="ayuda">Para anular la factura, primero anula sus abonos.</p>
        ) : (
          <ConMotivo
            titulo="Anular esta factura"
            ayuda="Queda guardada como anulada. Lo que venía en un recibo diario no se toca."
            boton="Anular factura"
            ocupado={ocupado}
            alConfirmar={(motivo) =>
              anularGastos !== null && void ejecutar(() => anularFactura(f.id, motivo, anularGastos), () => navegar('/facturas'))
            }
          >
            <fieldset className="opciones">
              <legend>¿Qué pasa con sus gastos? *</legend>
              <label className="casilla">
                <input type="radio" name="gastos" required checked={anularGastos === true} onChange={() => setAnularGastos(true)} />
                Anularlos también (la factura estaba repetida o no existió)
              </label>
              <label className="casilla">
                <input type="radio" name="gastos" required checked={anularGastos === false} onChange={() => setAnularGastos(false)} />
                Dejarlos, sin factura
              </label>
            </fieldset>
          </ConMotivo>
        )}
      </div>
    </section>
  )
}

const tituloGasto = (g: GastoDetalle) => g.descripcion || g.categoria_nombre

function FilaGasto({ gasto: g, children }: { gasto: GastoDetalle; children?: ReactNode }) {
  return (
    <li>
      <div>
        <strong>{formatearPesos(g.valor)}</strong> · {tituloGasto(g)} {g.origen === 'recibo' && <span className="etiqueta">Recibo</span>}
        {g.fecha_caja !== null && <span className="etiqueta exito">Ya pagado</span>}
      </div>
      <div className="detalle">
        {formatearFecha(g.fecha_servicio)} · {g.placa ?? 'General'} · {g.categoria_nombre}
      </div>
      <Link
        className="enlace-editar"
        to={g.origen === 'gasto' ? `/gastos/${g.id}` : `/operacion/${g.vehiculo_id}/${g.fecha_servicio}`}
        aria-label={`Abrir ${tituloGasto(g)}`}
      >
        {g.origen === 'gasto' ? 'Abrir' : 'Ver recibo'}
      </Link>
      {children}
    </li>
  )
}

type PropsAbono = {
  factura: FacturaDetalle
  otras: FacturaDetalle[]
  hoy: string
  ocupado: boolean
  alGuardar: (datos: Parameters<typeof registrarPago>[0]) => void
}

function FormularioAbono({ factura, otras, hoy, ocupado, alGuardar }: PropsAbono) {
  const [valor, setValor] = useState(String(factura.saldo))
  const [fecha, setFecha] = useState(hoy)
  const [detalle, setDetalle] = useState('')
  const [valoresOtras, setValoresOtras] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  function enviar() {
    const escritos = [{ id: factura.id, texto: valor }, ...otras.map((o) => ({ id: o.id, texto: valoresOtras[o.id] ?? '' }))].filter(
      (x) => x.texto.trim(),
    )
    const aplicaciones = escritos.flatMap((x) => {
      const pesos = pesosDesdeTexto(x.texto)
      return pesos === null ? [] : [{ factura_id: x.id, valor: pesos }]
    })
    if (aplicaciones.length < escritos.length) {
      setError('Escribe los valores en pesos, sin centavos.')
      return
    }
    setError(null)
    alGuardar({ fecha_caja: fecha, detalle: detalle.trim() || null, aplicaciones })
  }

  return (
    <form
      className="formulario formulario-seccion seccion"
      onSubmit={(e) => {
        e.preventDefault()
        enviar()
      }}
    >
      <h2>Registrar un abono</h2>
      <CampoPesos etiqueta="Valor para esta factura *" requerido valor={valor} alCambiar={setValor} />
      <label>
        Fecha de pago *
        <input type="date" required max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </label>
      <label>
        Detalle
        <input placeholder="Ej.: transferencia" value={detalle} onChange={(e) => setDetalle(e.target.value)} />
      </label>
      {otras.length > 0 && (
        <details className="plegable">
          <summary>El mismo pago cubrió otras facturas</summary>
          {otras.map((o) => (
            <CampoPesos
              key={o.id}
              etiqueta={`${nombreFactura(o)} del ${formatearFecha(o.fecha_emision)} · se deben ${formatearPesos(o.saldo)}`}
              valor={valoresOtras[o.id] ?? ''}
              alCambiar={(v) => setValoresOtras((a) => ({ ...a, [o.id]: v }))}
            />
          ))}
        </details>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="acciones">
        <button type="submit" disabled={ocupado}>
          {ocupado ? 'Guardando…' : 'Registrar abono'}
        </button>
      </div>
    </form>
  )
}

type PropsEnlazables = {
  organizacionId: string
  factura: FacturaDetalle
  mesActual: string
  vehiculos: OpcionVehiculo[]
  categorias: Categoria[]
  ocupado: boolean
  alEnlazar: (gasto: GastoDetalle) => void
}

/** Busca por mes, bus y categoría lo que todavía no está en una factura. */
function Enlazables({ organizacionId, factura, mesActual, vehiculos, categorias, ocupado, alEnlazar }: PropsEnlazables) {
  const [filtro, setFiltro] = useState({ mes: factura.fecha_emision.slice(0, 7), bus: '', categoria: '', pagina: 1 })
  const carga = useCarga(JSON.stringify(filtro), () =>
    gastosEnlazables(
      organizacionId,
      factura.proveedor_id,
      { mes: filtro.mes, vehiculoId: filtro.bus || null, categoriaId: filtro.categoria || null },
      filtro.pagina,
    ),
  )
  return (
    <>
      <div className="filtros">
        <label>
          Bus
          <select value={filtro.bus} onChange={(e) => setFiltro((a) => ({ ...a, bus: e.target.value, pagina: 1 }))}>
            <option value="">Todos</option>
            {vehiculos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.placa}
              </option>
            ))}
          </select>
        </label>
        <label>
          Categoría
          <select value={filtro.categoria} onChange={(e) => setFiltro((a) => ({ ...a, categoria: e.target.value, pagina: 1 }))}>
            <option value="">Todas</option>
            {categorias
              .filter((c) => c.codigo !== 'acpm')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
          </select>
        </label>
        <NavegarMes mes={filtro.mes} mesActual={mesActual} alCambiar={(mes) => setFiltro((a) => ({ ...a, mes, pagina: 1 }))} />
      </div>
      {carga.cargando ? (
        <Cargando />
      ) : carga.error ? (
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
      ) : carga.datos!.total === 0 ? (
        <p className="vacio">No hay gastos por enlazar en {nombreMes(filtro.mes)}.</p>
      ) : (
        <>
          <ul className="lista">
            {carga.datos!.filas.map((g) => (
              <FilaGasto key={`${g.origen}:${g.id}`} gasto={g}>
                <div className="acciones-fila">
                  <button
                    className="secundario"
                    disabled={ocupado}
                    aria-label={`Enlazar ${tituloGasto(g)} del ${formatearFecha(g.fecha_servicio)}`}
                    onClick={() => alEnlazar(g)}
                  >
                    Enlazar a esta factura
                  </button>
                </div>
              </FilaGasto>
            ))}
          </ul>
          {carga.datos!.total > TAMANO_PAGINA && (
            <Paginador
              pagina={filtro.pagina}
              tamano={TAMANO_PAGINA}
              total={carga.datos!.total}
              alCambiar={(pagina) => setFiltro((a) => ({ ...a, pagina }))}
            />
          )}
        </>
      )}
    </>
  )
}
