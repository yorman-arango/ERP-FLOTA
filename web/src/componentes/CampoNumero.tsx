import { formatearNumero, pesosDesdeTexto } from '../lib/formato'

type Props = {
  etiqueta: string
  unidad: string
  valor: string
  alCambiar: (valor: string) => void
  requerido?: boolean
  ayuda?: string
}

/** Campo de número entero (kilómetros, días). Debajo confirma lo escrito con su unidad. */
export function CampoNumero({ etiqueta, unidad, valor, alCambiar, requerido, ayuda }: Props) {
  const numero = pesosDesdeTexto(valor)
  return (
    <label>
      {etiqueta}
      <input required={requerido} inputMode="numeric" value={valor} onChange={(e) => alCambiar(e.target.value)} />
      {numero !== null ? (
        <small className="ayuda">
          {formatearNumero(numero)} {unidad}
        </small>
      ) : (
        ayuda && <small className="ayuda">{ayuda}</small>
      )}
    </label>
  )
}
