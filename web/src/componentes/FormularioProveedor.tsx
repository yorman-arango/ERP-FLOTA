import { useState } from 'react'
import { guardarProveedor, traducirError, type DatosProveedor, type Proveedor } from '../lib/datos'

type Props = {
  organizacionId: string
  proveedor: Proveedor | null
  /** En el directorio de talleres siempre es un taller: no se pregunta. */
  soloTaller?: boolean
  alCerrar: () => void
  alTerminar: () => void
}

/** Crear o editar un proveedor o un taller. */
export function FormularioProveedor({ organizacionId, proveedor, soloTaller = false, alCerrar, alTerminar }: Props) {
  const [datos, setDatos] = useState<DatosProveedor>({
    nombre: proveedor?.nombre ?? '',
    nit: proveedor?.nit ?? '',
    telefono: proveedor?.telefono ?? '',
    contacto: proveedor?.contacto ?? '',
    direccion: proveedor?.direccion ?? '',
    trabajos: proveedor?.trabajos ?? '',
    notas: proveedor?.notas ?? '',
    es_taller: soloTaller || (proveedor?.es_taller ?? false),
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
      {datos.es_taller && (
        <label>
          Qué trabajos hace
          <input placeholder="Ej.: frenos y suspensión" value={datos.trabajos} onChange={(e) => cambiar('trabajos', e.target.value)} />
        </label>
      )}
      <label>
        NIT o cédula
        <input inputMode="numeric" value={datos.nit} onChange={(e) => cambiar('nit', e.target.value)} />
        <small className="ayuda">Sin el dígito de verificación.</small>
      </label>
      <label>
        Teléfono
        <input type="tel" value={datos.telefono} onChange={(e) => cambiar('telefono', e.target.value)} />
      </label>
      <label>
        Con quién hablar
        <input value={datos.contacto} onChange={(e) => cambiar('contacto', e.target.value)} />
      </label>
      <label>
        Dirección
        <input value={datos.direccion} onChange={(e) => cambiar('direccion', e.target.value)} />
      </label>
      <label>
        Notas
        <textarea rows={2} value={datos.notas} onChange={(e) => cambiar('notas', e.target.value)} />
      </label>
      {!soloTaller && (
        <label className="casilla">
          <input type="checkbox" checked={datos.es_taller} onChange={(e) => cambiar('es_taller', e.target.checked)} />
          Es un taller
        </label>
      )}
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
