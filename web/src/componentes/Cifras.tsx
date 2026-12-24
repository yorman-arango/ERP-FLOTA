import type { ReactNode } from 'react'

export type Cifra = { nombre: string; valor: string; nota?: ReactNode }

/** Las cifras que resumen una pantalla. La primera es la principal y sale más grande. */
export function Cifras({ cifras }: { cifras: Cifra[] }) {
  return (
    <dl className="cifras">
      {cifras.map((c) => (
        <div key={c.nombre}>
          <dt>{c.nombre}</dt>
          <dd className="numero">{c.valor}</dd>
          {c.nota && <dd className="nota">{c.nota}</dd>}
        </div>
      ))}
    </dl>
  )
}
