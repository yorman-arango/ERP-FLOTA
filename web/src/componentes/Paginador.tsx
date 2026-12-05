type Props = {
  pagina: number
  tamano: number
  total: number
  alCambiar: (pagina: number) => void
}

/** Controles de página. Siempre dice cuántos registros hay en total: nada se corta en silencio. */
export function Paginador({ pagina, tamano, total, alCambiar }: Props) {
  const paginas = Math.max(1, Math.ceil(total / tamano))
  const desde = total === 0 ? 0 : (pagina - 1) * tamano + 1
  const hasta = Math.min(pagina * tamano, total)

  return (
    <nav className="paginador" aria-label="Paginación">
      <span>
        {desde}–{hasta} de {total}
      </span>
      <div>
        <button className="secundario" disabled={pagina <= 1} onClick={() => alCambiar(pagina - 1)}>
          Anterior
        </button>
        <span className="pagina-actual">
          Página {pagina} de {paginas}
        </span>
        <button className="secundario" disabled={pagina >= paginas} onClick={() => alCambiar(pagina + 1)}>
          Siguiente
        </button>
      </div>
    </nav>
  )
}
