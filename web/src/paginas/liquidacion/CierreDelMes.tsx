import { useState } from 'react'
import { cerrarMes, reabrirMes, traducirError, type CierreMes } from '../../lib/datos'
import { formatearFechaHora, formatearPesos, nombreMes } from '../../lib/formato'
import { ConMotivo } from '../../componentes/ConMotivo'

type Props = {
  organizacionId: string
  mes: string
  /** El mes en curso todavía no se puede cerrar. */
  terminado: boolean
  incompleto: boolean
  propietario: boolean
  vigente: CierreMes | null
  reabiertos: CierreMes[]
  alCambiar: () => void
}

/** Cerrar o reabrir el mes de toda la flota, y la historia de sus cierres. */
export function CierreDelMes({ organizacionId, mes, terminado, incompleto, propietario, vigente, reabiertos, alCambiar }: Props) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nombre = nombreMes(mes)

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

  const queHace = `Nadie podrá agregar, corregir ni anular recibos o gastos de ${nombre}. Pagar deudas, registrar abonos y recoger plata sí se podrá.`

  return (
    <section className="seccion">
      <h2>Cierre del mes</h2>
      {vigente ? (
        <>
          <p>
            Cerrado el {formatearFechaHora(vigente.cerrado_en)}
            {vigente.cerrado_por_nombre && ` por ${vigente.cerrado_por_nombre}`}.
          </p>
          {vigente.motivo_incompleto && <p className="ayuda">Se cerró con datos pendientes. Motivo: {vigente.motivo_incompleto}</p>}
          {propietario ? (
            <ConMotivo
              titulo={`Reabrir ${nombre}`}
              ayuda="Se podrán volver a cambiar sus recibos y gastos, y el resultado se calculará de nuevo. Este cierre queda en la historia."
              boton="Reabrir mes"
              ocupado={ocupado}
              alConfirmar={(motivo) => void ejecutar(() => reabrirMes(organizacionId, mes, motivo))}
            />
          ) : (
            <p className="ayuda">Solo el propietario lo puede reabrir.</p>
          )}
        </>
      ) : !terminado ? (
        <p className="ayuda">Se podrá cerrar cuando termine el mes.</p>
      ) : !propietario ? (
        <p className="ayuda">Está abierto. Solo el propietario lo puede cerrar.</p>
      ) : incompleto ? (
        <ConMotivo
          titulo={`Cerrar ${nombre} aunque falten datos`}
          ayuda={`Todavía falta lo que se avisa arriba. ${queHace} Escribe por qué lo cierras así.`}
          boton="Cerrar mes"
          ocupado={ocupado}
          alConfirmar={(motivo) => void ejecutar(() => cerrarMes(organizacionId, mes, motivo))}
        />
      ) : (
        <details className="plegable">
          <summary>Cerrar {nombre}</summary>
          <p className="ayuda">{queHace}</p>
          <div className="acciones">
            <button className="secundario" disabled={ocupado} onClick={() => void ejecutar(() => cerrarMes(organizacionId, mes, null))}>
              Cerrar mes
            </button>
          </div>
        </details>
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
                <div>
                  <strong>{formatearPesos(c.utilidad)}</strong> · cerrado el {formatearFechaHora(c.cerrado_en)}
                </div>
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
