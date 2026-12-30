import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { barras, enMillones } from '../lib/grafica'
import { formatearPesos } from '../lib/formato'

export type Renglon = { clave: string; nombre: string; valor: number; a: string }

/** Una barra por renglón, todas en la misma escala. La cifra va en millones; la exacta, en el detalle que se abre. */
export function Renglones({ filas, vacio }: { filas: Renglon[]; vacio: string }) {
  if (filas.length === 0) return <p className="vacio">{vacio}</p>
  const { cero, barras: medidas } = barras(filas.map((f) => f.valor))
  return (
    <ul className="renglones">
      {filas.map((f, i) => (
        <li key={f.clave}>
          <Link to={f.a} title={`${f.nombre}: ${formatearPesos(f.valor)}`} aria-label={`${f.nombre}: ${formatearPesos(f.valor)}`}>
            <span className="nombre">{f.nombre}</span>
            <span className="pista">
              <span className={f.valor < 0 ? 'barra negativa' : 'barra'} style={{ left: `${medidas[i].desde}%`, width: `${medidas[i].largo}%` }} />
              {cero > 0 && <span className="cero" style={{ left: `${cero}%` }} />}
            </span>
            <span className="valor">{enMillones(f.valor)}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function Tarjeta({ titulo, ancha, children }: { titulo?: string; ancha?: boolean; children: ReactNode }) {
  return (
    <section className={ancha ? 'grafica ancha' : 'grafica'}>
      {titulo && (
        <h2>
          {titulo} <small>(millones)</small>
        </h2>
      )}
      {children}
    </section>
  )
}
