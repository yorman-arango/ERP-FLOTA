import { nombreMes, sumarMeses } from '../lib/formato'

type Props = { mes: string; mesActual: string; alCambiar: (mes: string) => void }

/** Mes anterior / siguiente ("2026-10"). No pasa del mes actual. */
export function NavegarMes({ mes, mesActual, alCambiar }: Props) {
  return (
    <div className="navegar-mes">
      <button className="secundario" aria-label="Mes anterior" onClick={() => alCambiar(sumarMeses(mes, -1))}>
        ‹
      </button>
      <strong aria-live="polite">{nombreMes(mes)}</strong>
      <button
        className="secundario"
        aria-label="Mes siguiente"
        disabled={mes >= mesActual}
        onClick={() => alCambiar(sumarMeses(mes, 1))}
      >
        ›
      </button>
    </div>
  )
}
