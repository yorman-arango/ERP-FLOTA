import { useEffect, useState } from 'react'
import { gastosParecidos } from '../lib/datos'
import { formatearFecha } from '../lib/formato'
import { useCarga } from './useCarga'

type Props = {
  organizacionId: string
  vehiculoId: string | null
  valor: number
  fecha: string
  excluir?: string
  /** Qué hacer si es el mismo o si es otro. */
  consejo: string
}

/** Avisa si ya hay un gasto igual y cercano (RN-GAS-13). Espera a que la persona deje de escribir; nunca impide guardar. */
export function AvisoRepetido({ organizacionId, vehiculoId, valor, fecha, excluir, consejo }: Props) {
  const clave = `${vehiculoId}:${valor}:${fecha}`
  const [estable, setEstable] = useState<string | null>(null)
  useEffect(() => {
    const espera = setTimeout(() => setEstable(clave), 400)
    return () => clearTimeout(espera)
  }, [clave])
  const carga = useCarga(estable, () => gastosParecidos(organizacionId, vehiculoId, valor, fecha, excluir))

  if (estable !== clave || !carga.datos?.length) return null
  return (
    <div className="cuadre mal" role="status">
      <strong>! Puede estar repetido</strong>
      <p>Ya hay un gasto por el mismo valor en fechas cercanas:</p>
      {carga.datos.map((g) => (
        <p key={`${g.origen}:${g.id}`}>
          {formatearFecha(g.fecha_servicio)} · {g.descripcion || g.categoria_nombre}
          {g.origen === 'recibo' && ' (viene en el recibo diario)'}
          {g.origen === 'tarjeta' && ' (viene en la tarjeta integral)'}
        </p>
      ))}
      <p>{consejo}</p>
    </div>
  )
}
