import { useState } from 'react'
import { guardarProveedor, listarProveedores, TAMANO_PAGINA, traducirError, type DatosProveedor, type Proveedor } from '../../lib/datos'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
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
        <Formulario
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

type PropsFormulario = { organizacionId: string; proveedor: Proveedor | null; alCerrar: () => void; alTerminar: () => void }

function Formulario({ organizacionId, proveedor, alCerrar, alTerminar }: PropsFormulario) {
  const [datos, setDatos] = useState<DatosProveedor>({
    nombre: proveedor?.nombre ?? '',
    nit: proveedor?.nit ?? '',
    telefono: proveedor?.telefono ?? '',
    es_taller: proveedor?.es_taller ?? false,
    activo: proveedor?.activo ?? true,
  })
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function cambiar<K extends keyof DatosProveedor>(campo: K, nuevo: DatosProveedor[K]) {
    setDatos((d) => ({ ...d, [campo]: nuevo }))
  }

  async function guardar() {
    setOcupado(true)
    setError(null)
    try {
      await guardarProveedor(organizacionId, datos, proveedor?.id)
      alTerminar()
    } catch (err) {
      setError(traducirError(err).message)
      setOcupado(false)
    }
  }

  return (
    <form
      className="formulario formulario-seccion"
      onSubmit={(e) => {
        e.preventDefault()
        void guardar()
      }}
    >
      <label>
        Nombre *
        <input required value={datos.nombre} onChange={(e) => cambiar('nombre', e.target.value)} />
      </label>
      <label>
        NIT o cédula
        <input inputMode="numeric" value={datos.nit} onChange={(e) => cambiar('nit', e.target.value)} />
        <small className="ayuda">Sin el dígito de verificación.</small>
      </label>
      <label>
        Teléfono
        <input type="tel" value={datos.telefono} onChange={(e) => cambiar('telefono', e.target.value)} />
      </label>
      <label className="casilla">
        <input type="checkbox" checked={datos.es_taller} onChange={(e) => cambiar('es_taller', e.target.checked)} />
        Es un taller
      </label>
      {proveedor && (
        <label className="casilla">
          <input type="checkbox" checked={datos.activo} onChange={(e) => cambiar('activo', e.target.checked)} />
          Activo
        </label>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="acciones">
        <button type="submit" disabled={ocupado}>
          {ocupado ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" className="secundario" onClick={alCerrar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
