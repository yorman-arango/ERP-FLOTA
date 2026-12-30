import { useState } from 'react'
import { listarProveedores, TAMANO_PAGINA, type Proveedor } from '../../lib/datos'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { FormularioProveedor } from '../../componentes/FormularioProveedor'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'

export function SeccionProveedores({ organizacionId }: { organizacionId: string }) {
  const [pagina, setPagina] = useState(1)
  const [abierto, setAbierto] = useState<Proveedor | 'nuevo' | null>(null)
  const carga = useCarga(`${organizacionId}:${pagina}`, () => listarProveedores(organizacionId, pagina))

  return (
    <section className="seccion">
      <div className="titulo-seccion">
        <h2>Proveedores y talleres</h2>
        {!abierto && (
          <button className="secundario" onClick={() => setAbierto('nuevo')}>
            Agregar proveedor
          </button>
        )}
      </div>
      {abierto && (
        <FormularioProveedor
          key={abierto === 'nuevo' ? 'nuevo' : abierto.id}
          organizacionId={organizacionId}
          proveedor={abierto === 'nuevo' ? null : abierto}
          alCerrar={() => setAbierto(null)}
          alTerminar={() => {
            setAbierto(null)
            carga.recargar()
          }}
        />
      )}
      {carga.cargando ? (
        <Cargando />
      ) : carga.error ? (
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
      ) : (
        <>
          {carga.datos!.total === 0 && <p className="vacio">Todavía no hay proveedores.</p>}
          <ul className="lista">
            {carga.datos!.filas.map((p) => (
              <li key={p.id} className={p.activo ? '' : 'inactivo'}>
                <div>
                  <strong>{p.nombre}</strong> {p.es_taller && <span className="etiqueta">Taller</span>}
                  {!p.activo && <span className="etiqueta apagada">Inactivo</span>}
                </div>
                <div className="detalle">{[p.nit && `NIT ${p.nit}`, p.telefono].filter(Boolean).join(' · ') || 'Sin NIT ni teléfono'}</div>
                <div className="acciones-fila">
                  <button className="secundario" aria-label={`Editar ${p.nombre}`} onClick={() => setAbierto(p)}>
                    Editar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {carga.datos!.total > TAMANO_PAGINA && (
            <Paginador pagina={pagina} tamano={TAMANO_PAGINA} total={carga.datos!.total} alCambiar={setPagina} />
          )}
        </>
      )}
    </section>
  )
}
