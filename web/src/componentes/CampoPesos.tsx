import { formatearPesos, pesosConSigno, pesosDesdeTexto } from '../lib/formato'

type PropsPesos = {
  etiqueta: string
  valor: string
  alCambiar: (valor: string) => void
  requerido?: boolean
  conSigno?: boolean
}

/** Campo de dinero: debajo muestra el valor con formato para confirmar lo escrito. */
export function CampoPesos({ etiqueta, valor, alCambiar, requerido, conSigno }: PropsPesos) {
  const pesos = conSigno ? pesosConSigno(valor) : pesosDesdeTexto(valor)
  return (
    <label>
      {etiqueta}
      <input
        required={requerido}
        // El teclado numérico de algunos celulares no trae el signo menos.
        inputMode={conSigno ? 'text' : 'numeric'}
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
      />
      {pesos !== null && <small className="ayuda">{formatearPesos(pesos)}</small>}
    </label>
  )
}
