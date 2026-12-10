import { useEffect, useRef, useState } from 'react'
import { traducirError } from '../lib/datos'

type Resultado<T> = { clave: string } & ({ datos: T } | { error: string })

export type Carga<T> = {
  /** undefined mientras carga o si hubo error. */
  datos: T | undefined
  error: string | undefined
  cargando: boolean
  recargar: () => void
}

/**
 * Carga datos cuando cambia `clave` (null = no cargar todavía). Descarta respuestas viejas:
 * si la clave cambió mientras se esperaba, la respuesta anterior no se muestra.
 */
export function useCarga<T>(clave: string | null, cargar: () => Promise<T>): Carga<T> {
  const ultimaCarga = useRef(cargar)
  useEffect(() => {
    ultimaCarga.current = cargar
  })

  const [intento, setIntento] = useState(0)
  const [resultado, setResultado] = useState<Resultado<T> | null>(null)
  const claveCompleta = clave === null ? null : `${clave}#${intento}`

  useEffect(() => {
    if (claveCompleta === null) return
    let vigente = true
    ultimaCarga.current().then(
      (datos) => vigente && setResultado({ clave: claveCompleta, datos }),
      (e) => vigente && setResultado({ clave: claveCompleta, error: traducirError(e).message }),
    )
    return () => {
      vigente = false
    }
  }, [claveCompleta])

  const actual = resultado?.clave === claveCompleta ? resultado : null
  return {
    datos: actual && 'datos' in actual ? actual.datos : undefined,
    error: actual && 'error' in actual ? actual.error : undefined,
    cargando: actual === null,
    recargar: () => setIntento((n) => n + 1),
  }
}
