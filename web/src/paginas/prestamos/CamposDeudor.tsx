import type { Deudor, OpcionConductor, OpcionVehiculo } from '../../lib/datos'
import { CLASES_DEUDOR } from './estado'

type PropsDeudor = {
  valor: Deudor
  conductores: OpcionConductor[]
  vehiculos: OpcionVehiculo[]
  alCambiar: (deudor: Deudor) => void
}

/** A quién se le presta: un conductor, un bus propio u otra persona. */
export function CamposDeudor({ valor, conductores, vehiculos, alCambiar }: PropsDeudor) {
  const opciones =
    valor.clase === 'conductor'
      ? conductores.map((c) => ({ id: c.id, texto: c.nombre, activo: c.activo }))
      : vehiculos.map((v) => ({ id: v.id, texto: v.movil ? `${v.placa} · móvil ${v.movil}` : v.placa, activo: v.activo }))
  return (
    <>
      <label>
        ¿A quién se le prestó? *
        <select value={valor.clase} onChange={(e) => alCambiar({ clase: e.target.value as Deudor['clase'], id: '', nombre: '' })}>
          {Object.entries(CLASES_DEUDOR).map(([clase, nombre]) => (
            <option key={clase} value={clase}>
              {nombre}
            </option>
          ))}
        </select>
      </label>
      {valor.clase === 'tercero' ? (
        <label>
          Nombre *
          <input required value={valor.nombre} onChange={(e) => alCambiar({ ...valor, nombre: e.target.value })} />
        </label>
      ) : (
        <label>
          {CLASES_DEUDOR[valor.clase]} *
          <select required value={valor.id} onChange={(e) => alCambiar({ ...valor, id: e.target.value })}>
            <option value="">Elige…</option>
            {opciones.map((o) => (
              <option key={o.id} value={o.id}>
                {o.texto}
                {o.activo ? '' : ' (inactivo)'}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  )
}
