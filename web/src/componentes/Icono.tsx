import type { ReactNode } from 'react'

const DIBUJOS = {
  inicio: <path d="M3 9l7-6 7 6v8H3zM8 17v-5h4v5" />,
  operacion: <path d="M3 4h14v13H3zM3 8h14M7 2v4M13 2v4" />,
  dinero: (
    <>
      <path d="M2 5h16v10H2z" />
      <circle cx="10" cy="10" r="2.4" />
    </>
  ),
  flota: <path d="M3 3h14v12H3zM3 10h14M6 15v2M14 15v2M10 3v7" />,
  ajustes: (
    <>
      <path d="M3 6h8M15 6h2M3 14h2M9 14h8" />
      <circle cx="13" cy="6" r="2" />
      <circle cx="7" cy="14" r="2" />
    </>
  ),
  salir: <path d="M12 3H4v14h8M8 10h9M14 7l3 3-3 3" />,
  candado: <path d="M4 9h12v8H4zM7 9V6a3 3 0 0 1 6 0v3" />,
  surtidor: <path d="M4 17V3h7v14M2.5 17h10M4 8h7M11 9h2.5v5a1.5 1.5 0 0 0 3 0V7L14 4.5" />,
} satisfies Record<string, ReactNode>

export type NombreIcono = keyof typeof DIBUJOS

/** Ícono de línea. Siempre acompaña a un texto, por eso el lector de pantalla lo ignora. */
export function Icono({ nombre, tamano = 20 }: { nombre: NombreIcono; tamano?: number }) {
  return (
    <svg className="icono" width={tamano} height={tamano} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      {DIBUJOS[nombre]}
    </svg>
  )
}
