import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  aceptarDiferencia,
  anularRecibo,
  calcularRecibo,
  cierresDelMes,
  guardarRecibo,
  hoyEnOrganizacion,
  listarConceptos,
  obtenerRecibo,
  opcionesConductores,
  opcionesVehiculos,
  sugerenciasRecibo,
  traducirError,
  type Concepto,
  type OpcionConductor,
  type PagadoCon,
  type Recibo,
} from '../../lib/datos'
import { esFecha, formatearFechaLarga, sumarDias } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { AvisoCierre } from '../../componentes/AvisoCierre'
import { CampoPesos } from '../../componentes/CampoPesos'
import { Cargando } from '../../componentes/Cargando'
import { ConMotivo } from '../../componentes/ConMotivo'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Icono } from '../../componentes/Icono'
import { useCarga } from '../../componentes/useCarga'
import { PrestamosDelRecibo } from '../prestamos/PrestamosDelRecibo'
import { SemanaDelBus } from './SemanaDelBus'
import {
  aDatos,
  aFormulario,
  cargaVacia,
  explicarCuadre,
  hayTanqueo,
  lineaVacia,
  type CargaFormulario,
  type FormularioRecibo,
  type LineaFormulario,
} from './recibo'

/** Recibo de un bus en un día (/operacion/:vehiculoId/:fecha). La misma pantalla crea y corrige. */
export function ReciboDiario() {
  const { vehiculoId = '', fecha = '' } = useParams()
  const { organizacionActiva } = useSesion()
  const orgId = organizacionActiva?.id
  const admin = puedeAdministrar(organizacionActiva)
  const valida = esFecha(fecha)
  const carga = useCarga(orgId && admin && valida ? `${orgId}:${vehiculoId}:${fecha}` : null, async () => {
    const [vehiculos, conductores, conceptos, recibo, sugerencias, hoy, cierres] = await Promise.all([
      opcionesVehiculos(orgId!),
      opcionesConductores(orgId!),
      listarConceptos(orgId!),
      obtenerRecibo(vehiculoId, fecha),
      sugerenciasRecibo(orgId!, vehiculoId, fecha),
      hoyEnOrganizacion(orgId!),
      cierresDelMes(orgId!, fecha.slice(0, 7)),
    ])
    const bus = vehiculos.find((v) => v.id === vehiculoId)
    return { bus, conductores, conceptos, recibo, sugerencias, hoy, cerrado: cierres.vigente !== null }
  })

  if (!admin || !valida) return <Navigate to="/operacion" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { bus, conductores, conceptos, recibo, sugerencias, hoy, cerrado } = carga.datos!
  if (!bus || fecha > hoy) return <Navigate to="/operacion" replace />

  return (
    <Editor
      key={`${vehiculoId}:${fecha}:${recibo?.registro.id ?? 'nuevo'}`}
      organizacionId={orgId!}
      vehiculoId={vehiculoId}
      placa={bus.placa}
      fecha={fecha}
      hoy={hoy}
      cerrado={cerrado}
      recibo={recibo}
      inicial={aFormulario(recibo, conceptos, sugerencias)}
      conductores={conductores}
      conceptos={conceptos}
      alRecargar={carga.recargar}
    />
  )
}

type PropsEditor = {
  organizacionId: string
  vehiculoId: string
  placa: string
  fecha: string
  hoy: string
  cerrado: boolean
  recibo: Recibo | null
  inicial: FormularioRecibo
  conductores: OpcionConductor[]
  conceptos: Concepto[]
  alRecargar: () => void
}

function Editor({ organizacionId, vehiculoId, placa, fecha, hoy, cerrado, recibo, inicial, conductores, conceptos, alRecargar }: PropsEditor) {
  const navegar = useNavigate()
  // Se conserva el inicial del montaje: sirve para saber si hay cambios sin guardar.
  const [original] = useState(inicial)
  const [f, setF] = useState(inicial)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const registro = recibo?.registro
  const datos = aDatos(f, vehiculoId, fecha, registro?.id)
  const conCambios = f !== original
  // Base44 no guardaba conductor, viajes ni neto: si no se saben, se dejan vacíos (RN-OPE-17).
  const exigeTodo = f.origen !== 'base44'
  const marca = exigeTodo ? ' *' : ''
  const volver = `/operacion?bus=${vehiculoId}&mes=${fecha.slice(0, 7)}`
  const siguiente = sumarDias(fecha, 1)
  const haySiguiente = siguiente <= hoy

  function cambiar<K extends keyof FormularioRecibo>(campo: K, valor: FormularioRecibo[K]) {
    setF((a) => ({ ...a, [campo]: valor }))
  }
  function cambiarLinea(grupo: 'fijos' | 'otros', clave: number, cambio: Partial<LineaFormulario>) {
    setF((a) => ({ ...a, [grupo]: a[grupo].map((l) => (l.clave === clave ? { ...l, ...cambio } : l)) }))
  }
  function cambiarCarga(clave: number, cambio: Partial<CargaFormulario>) {
    setF((a) => ({ ...a, cargas: a.cargas.map((c) => (c.clave === clave ? { ...c, ...cambio } : c)) }))
  }

  async function ejecutar(accion: () => Promise<void>, alTerminar: () => void) {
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

  function alEnviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const boton = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const seguir = boton?.value === 'seguir'
    void ejecutar(
      () => guardarRecibo(datos),
      () => {
        navegar(seguir ? `/operacion/${vehiculoId}/${siguiente}` : volver)
        window.scrollTo(0, 0)
      },
    )
  }

  const nombreDe = (id: string) => conceptos.find((c) => c.id === id)?.nombre ?? ''
  const fijosIds = f.fijos.map((l) => l.concepto_id)

  return (
    <section>
      <p>
        <Link to={volver}>‹ Volver al mes</Link>
      </p>
      <h1>
        {placa} · {formatearFechaLarga(fecha)}
      </h1>
      <AvisoCierre organizacionId={organizacionId} mes={fecha.slice(0, 7)}>
        Este día ya no se puede cambiar.
      </AvisoCierre>
      <SemanaDelBus vehiculoId={vehiculoId} fecha={fecha} />
      <form className="formulario" onSubmit={alEnviar}>
        <fieldset className="opciones en-linea">
          <legend>¿Trabajó ese día?</legend>
          <label className="casilla">
            <input type="radio" name="trabajo" checked={f.trabajo} onChange={() => cambiar('trabajo', true)} />
            Trabajó
          </label>
          <label className="casilla">
            <input type="radio" name="trabajo" checked={!f.trabajo} onChange={() => cambiar('trabajo', false)} />
            No trabajó
          </label>
          {!f.trabajo && registro?.estado_dia === 'trabajo' && (
            <small className="ayuda">Al guardar, los valores de este recibo quedarán anulados.</small>
          )}
        </fieldset>

        {f.trabajo && (
          <>
            <label>
              Conductor{marca}
              <select required={exigeTodo} value={f.conductor_id} onChange={(e) => cambiar('conductor_id', e.target.value)}>
                <option value="">Elige un conductor…</option>
                {conductores
                  .filter((c) => c.activo || c.id === f.conductor_id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
              </select>
            </label>
            <div className="dos-columnas">
              <label>
                Pasajeros{marca}
                <input required={exigeTodo} inputMode="numeric" value={f.pasajeros} onChange={(e) => cambiar('pasajeros', e.target.value)} />
              </label>
              <label>
                Viajes{marca}
                <input required={exigeTodo} inputMode="numeric" value={f.viajes} onChange={(e) => cambiar('viajes', e.target.value)} />
              </label>
            </div>
            <CampoPesos etiqueta="Total recogido *" requerido valor={f.total} alCambiar={(v) => cambiar('total', v)} />

            <fieldset className="opciones">
              <legend>ACPM</legend>
              {f.cargas.map((c, i) => (
                <div className="dos-columnas" key={c.clave}>
                  <CampoPesos
                    etiqueta={f.cargas.length > 1 ? `Tanqueo ${i + 1}` : 'Valor'}
                    valor={c.valor}
                    alCambiar={(v) => cambiarCarga(c.clave, { valor: v })}
                  />
                  <label>
                    Pagado con
                    <select value={c.pagado_con} onChange={(e) => cambiarCarga(c.clave, { pagado_con: e.target.value as PagadoCon })}>
                      <option value="producido">El producido</option>
                      <option value="otro_medio">Chip u otro</option>
                    </select>
                  </label>
                </div>
              ))}
              {hayTanqueo(f) ? (
                <button type="button" className="secundario" onClick={() => cambiar('cargas', [...f.cargas, cargaVacia()])}>
                  Agregar otro tanqueo
                </button>
              ) : (
                <label className="casilla">
                  <input type="checkbox" checked={f.sin_tanqueo} onChange={(e) => cambiar('sin_tanqueo', e.target.checked)} />
                  Confirmo que ese día no tanqueó
                </label>
              )}
            </fieldset>

            {f.fijos.map((l) => (
              <CampoPesos
                key={l.clave}
                etiqueta={nombreDe(l.concepto_id)}
                valor={l.valor}
                alCambiar={(v) => cambiarLinea('fijos', l.clave, { valor: v })}
              />
            ))}

            {f.otros.map((l) => (
              <fieldset className="opciones" key={l.clave}>
                <legend>Otro concepto</legend>
                <label>
                  Concepto *
                  <select
                    required
                    value={l.concepto_id}
                    onChange={(e) =>
                      cambiarLinea('otros', l.clave, {
                        concepto_id: e.target.value,
                        sentido: conceptos.find((c) => c.id === e.target.value)?.sentido ?? 'descuento',
                      })
                    }
                  >
                    <option value="">Elige un concepto…</option>
                    {conceptos
                      .filter((c) => c.id === l.concepto_id || (c.activo && !fijosIds.includes(c.id)))
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                          {c.sentido === 'adicion' ? ' (suma)' : ''}
                        </option>
                      ))}
                  </select>
                </label>
                <CampoPesos etiqueta="Valor *" requerido valor={l.valor} alCambiar={(v) => cambiarLinea('otros', l.clave, { valor: v })} />
                <label>
                  Detalle
                  <input
                    placeholder="Ej.: espejo"
                    value={l.detalle}
                    onChange={(e) => cambiarLinea('otros', l.clave, { detalle: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  className="secundario"
                  onClick={() => cambiar('otros', f.otros.filter((o) => o.clave !== l.clave))}
                >
                  Quitar
                </button>
              </fieldset>
            ))}
            <button type="button" className="secundario" onClick={() => cambiar('otros', [...f.otros, lineaVacia()])}>
              Agregar otro concepto
            </button>

            <CampoPesos etiqueta={`Neto que dice el recibo${marca}`} requerido={exigeTodo} conSigno valor={f.neto} alCambiar={(v) => cambiar('neto', v)} />

            <fieldset className="opciones">
              <legend>Lo que separas del neto</legend>
              <p className="ayuda">No viene en el recibo ni cambia si cuadra. Déjalo vacío si ese día no sacaste nada.</p>
              <div className="dos-columnas">
                <CampoPesos etiqueta="Anticipo tarjeta integral" valor={f.anticipo} alCambiar={(v) => cambiar('anticipo', v)} />
                <CampoPesos etiqueta="Fondo" valor={f.fondo} alCambiar={(v) => cambiar('fondo', v)} />
              </div>
            </fieldset>
          </>
        )}

        <label>
          Observaciones
          <textarea rows={2} value={f.observaciones} onChange={(e) => cambiar('observaciones', e.target.value)} />
        </label>
        <label className="casilla">
          <input
            type="checkbox"
            checked={f.origen === 'base44'}
            onChange={(e) => cambiar('origen', e.target.checked ? 'base44' : 'recibo')}
          />
          Tomado de Base44 (no tengo el recibo en papel)
        </label>
        {!exigeTodo && f.trabajo && <small className="ayuda">Lo que no sepas de ese día, déjalo vacío.</small>}

        {f.trabajo && <Cuadre datos={datos} aceptada={conCambios ? null : (registro?.diferencia_aceptada_motivo ?? null)} />}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="acciones">
          {haySiguiente && (
            <button type="submit" value="seguir" disabled={ocupado || cerrado}>
              {ocupado ? 'Guardando…' : 'Guardar y seguir'}
            </button>
          )}
          <button type="submit" value="volver" className={haySiguiente ? 'secundario' : ''} disabled={ocupado || cerrado}>
            Guardar y volver
          </button>
        </div>
      </form>

      {registro && !conCambios && (
        <div className="seccion">
          <PrestamosDelRecibo
            organizacionId={organizacionId}
            registroId={registro.id}
            conductorId={registro.conductor_id}
            soloVer={cerrado}
            descuentos={recibo.lineas
              .filter((l) => l.sentido === 'descuento')
              .map((l) => ({ ...l, nombre: nombreDe(l.concepto_id) }))}
          />
          {!cerrado && registro.estado === 'por_revisar' && (
            <ConMotivo
              titulo="Aceptar la diferencia"
              ayuda="Úsalo cuando ya revisaste el recibo y la diferencia no se puede corregir. Si después cambias el recibo, tendrás que aceptarla de nuevo."
              boton="Aceptar diferencia"
              ocupado={ocupado}
              alConfirmar={(motivo) => void ejecutar(() => aceptarDiferencia(registro.id, motivo), () => navegar(volver))}
            />
          )}
          {!cerrado && (
            <ConMotivo
              titulo="Anular este registro"
              ayuda="Para cuando el recibo era de otro bus o de otra fecha. Queda guardado como anulado y el día vuelve a «sin dato»."
              boton="Anular registro"
              ocupado={ocupado}
              alConfirmar={(motivo) => void ejecutar(() => anularRecibo(registro.id, motivo), alRecargar)}
            />
          )}
        </div>
      )}
    </section>
  )
}

/** Resultado del cuadre mientras se digita. Lo calcula la base; aquí se espera a que la persona deje de escribir. */
function Cuadre({ datos, aceptada }: { datos: ReturnType<typeof aDatos>; aceptada: string | null }) {
  const completo = datos.total_recibo !== null && datos.neto_recibo !== null
  const clave = completo ? JSON.stringify({ ...datos, observaciones: null }) : null
  const [estable, setEstable] = useState(clave)
  useEffect(() => {
    const espera = setTimeout(() => setEstable(clave), 400)
    return () => clearTimeout(espera)
  }, [clave])
  const carga = useCarga(estable, () => calcularRecibo(datos))

  if (!completo) return <p className="cuadre">Escribe el total y el neto para saber si el recibo cuadra.</p>
  if (carga.cargando || estable !== clave)
    return (
      <p className="cuadre" role="status">
        Revisando…
      </p>
    )
  if (carga.error) return <p className="cuadre">No se pudo revisar el recibo: {carga.error}</p>
  const c = carga.datos!
  const avisos = explicarCuadre(c)
  return (
    <div className={`cuadre ${c.cuadra ? 'bien' : 'mal'}`} role="status">
      <strong>{c.cuadra ? '✓ Cuadra' : '! No cuadra'}</strong>
      {avisos.map((a) => (
        <p key={a}>{a}</p>
      ))}
      {!c.cuadra && <p>{aceptada ? `Diferencia aceptada: ${aceptada}` : 'Puedes guardarlo: quedará «por revisar».'}</p>}
      {c.falta_acpm && (
        <p>
          <Icono nombre="surtidor" tamano={17} /> Falta el ACPM. Regístralo o confirma que ese día no tanqueó.
        </p>
      )}
    </div>
  )
}
