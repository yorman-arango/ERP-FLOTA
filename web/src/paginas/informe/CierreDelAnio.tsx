import { useState } from 'react'
import { cerrarAnio, reabrirAnio, traducirError, type CierreAnio, type FilaInforme } from '../../lib/datos'
import { formatearFechaHora } from '../../lib/formato'
import { nombrarMeses } from '../../lib/informe'
import { ConMotivo } from '../../componentes/ConMotivo'

type Props = {
  organizacionId: string
  anio: number
  /** El año en curso todavía no se puede cerrar. */
  terminado: boolean
  /** Los doce meses de la flota. */
  meses: FilaInforme[]
  propietario: boolean
  vigente: CierreAnio | null
  reabiertos: CierreAnio[]
  alCambiar: () => void
}

/** Cerrar o reabrir el año de toda la flota, y la historia de sus cierres (RN-LIQ-16). */
export function CierreDelAnio({ organizacionId, anio, terminado, meses, propietario, vigente, reabiertos, alCambiar }: Props) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      alCambiar()
    } catch (e) {
      setError(traducirError(e).message)
      setOcupado(false)
    }
  }

  const abiertos = meses.filter((m) => !m.cerrado)
  const listos = abiertos.filter((m) => m.estado === 'completo')
  const faltan = abiertos.filter((m) => m.estado === 'incompleto')
  const sinDatos = abiertos.filter((m) => m.estado === 'sin_datos')
  const nombres = (lista: FilaInforme[]) => nombrarMeses(lista.map((m) => m.mes!))
  const queHace = `${
    abiertos.length > 0 ? `Se ${abiertos.length === 1 ? 'cierra el mes que falta' : `cierran los ${abiertos.length} meses que faltan`} y queda fijo todo ${anio}.` : `Queda fijo todo ${anio}.`
  } Nadie podrá cambiar sus recibos ni sus gastos, ni reabrir un mes sin reabrir antes el año.`

  return (
    <section className="seccion no-imprimir">
      <h2>Cierre del año</h2>
      {vigente ? (
        <>
          <p>
            Cerrado el {formatearFechaHora(vigente.cerrado_en)}
            {vigente.cerrado_por_nombre && ` por ${vigente.cerrado_por_nombre}`}.
          </p>
          {vigente.motivo_incompleto && <p className="ayuda">Se cerró con datos pendientes. Motivo: {vigente.motivo_incompleto}</p>}
          {propietario ? (
            <ConMotivo
              titulo={`Reabrir ${anio}`}
              ayuda="Sus meses siguen cerrados: después reabres en Liquidación solo el que haya que corregir. Este cierre queda en la historia."
              boton="Reabrir año"
              ocupado={ocupado}
              alConfirmar={(motivo) => void ejecutar(() => reabrirAnio(organizacionId, anio, motivo))}
            />
          ) : (
            <p className="ayuda">Solo el propietario lo puede reabrir.</p>
          )}
        </>
      ) : !terminado ? (
        <p className="ayuda">Se podrá cerrar cuando termine el año. Mientras tanto, puedes ir cerrando cada mes en Liquidación.</p>
      ) : (
        <>
          <dl className="totales ficha">
            {[
              { nombre: 'Meses cerrados', lista: meses.filter((m) => m.cerrado) },
              { nombre: 'Listos para cerrar', lista: listos },
              { nombre: 'Con datos por completar', lista: faltan },
              { nombre: 'Sin datos', lista: sinDatos },
            ]
              .filter((g) => g.lista.length > 0)
              .map((g) => (
                <div key={g.nombre}>
                  <dt>{g.nombre}</dt>
                  <dd>{nombres(g.lista)}</dd>
                </div>
              ))}
          </dl>
          {!propietario ? (
            <p className="ayuda">Está abierto. Solo el propietario lo puede cerrar.</p>
          ) : faltan.length + sinDatos.length > 0 ? (
            <ConMotivo
              titulo={`Cerrar ${anio} aunque falten datos`}
              ayuda={`${queHace} Escribe por qué lo cierras así.`}
              boton="Cerrar año"
              ocupado={ocupado}
              alConfirmar={(motivo) => void ejecutar(() => cerrarAnio(organizacionId, anio, motivo))}
            />
          ) : (
            <details className="plegable">
              <summary>Cerrar {anio}</summary>
              <p className="ayuda">{queHace}</p>
              <div className="acciones">
                <button className="secundario" disabled={ocupado} onClick={() => void ejecutar(() => cerrarAnio(organizacionId, anio, null))}>
                  Cerrar año
                </button>
              </div>
            </details>
          )}
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {reabiertos.length > 0 && (
        <details className="plegable">
          <summary>Cierres anteriores ({reabiertos.length})</summary>
          <ul className="lista">
            {reabiertos.map((c) => (
              <li key={c.id}>
                <div>Cerrado el {formatearFechaHora(c.cerrado_en)}</div>
                <div className="detalle">
                  Reabierto el {formatearFechaHora(c.reabierto_en!)}
                  {c.reabierto_por_nombre && ` por ${c.reabierto_por_nombre}`}. Motivo: {c.reabierto_motivo}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
