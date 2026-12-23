import type { Proveedor } from '../lib/datos'

/** Valor del selector cuando se va a crear un proveedor. */
const NUEVO = 'nuevo'

/** `id` vacío = sin proveedor. Con `id` = "nuevo", el nombre va en `nombreNuevo`. */
export type ProveedorElegido = { id: string; nombreNuevo: string }

/** Lo que esperan guardar_gasto() y guardar_factura(). */
export function datosProveedor(p: ProveedorElegido) {
  return {
    proveedor_id: p.id && p.id !== NUEVO ? p.id : null,
    proveedor_nuevo: p.id === NUEVO ? p.nombreNuevo : null,
  }
}

type Props = {
  proveedores: Pick<Proveedor, 'id' | 'nombre' | 'activo'>[]
  valor: ProveedorElegido
  alCambiar: (valor: ProveedorElegido) => void
  requerido: boolean
  textoVacio: string
}

/** Elegir un proveedor o escribir el nombre de uno nuevo. */
export function CampoProveedor({ proveedores, valor, alCambiar, requerido, textoVacio }: Props) {
  return (
    <>
      <label>
        Proveedor {requerido ? '*' : ''}
        <select required={requerido} value={valor.id} onChange={(e) => alCambiar({ ...valor, id: e.target.value })}>
          <option value="">{textoVacio}</option>
          <option value={NUEVO}>Proveedor nuevo…</option>
          {proveedores
            .filter((p) => p.activo || p.id === valor.id)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
        </select>
      </label>
      {valor.id === NUEVO && (
        <label>
          Nombre del proveedor *
          <input required value={valor.nombreNuevo} onChange={(e) => alCambiar({ ...valor, nombreNuevo: e.target.value })} />
        </label>
      )}
    </>
  )
}
