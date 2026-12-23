import { useState } from 'react'
import {
  borrarFijo,
  guardarFijo,
  listarCategorias,
  listarFijos,
  opcionesProveedores,
  opcionesVehiculos,
  traducirError,
  type Categoria,
  type GastoFijo,
  type OpcionVehiculo,
  type Proveedor,
} from '../../lib/datos'
import { formatearPesos, nombreMes, pesosDesdeTexto } from '../../lib/formato'
import { CampoPesos } from '../../componentes/CampoPesos'
import { CampoProveedor, datosProveedor } from '../../componentes/CampoProveedor'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'

const GENERAL = 'general'

type Props = { organizacionId: string; mesActual: string; alCambiar: () => void }

/** Qué gastos se repiten cada mes. */
export function CatalogoFijos({ organizacionId, mesActual, alCambiar }: Props) {
  const [abierto, setAbierto] = useState<GastoFijo | 'nuevo' | null>(null)
  const carga = useCarga(organizacionId, async () => {
    const [fijos, vehiculos, categorias, proveedores] = await Promise.all([
      listarFijos(organizacionId),
      opcionesVehiculos(organizacionId),
      listarCategorias(organizacionId),
      opcionesProveedores(organizacionId),
    ])
    return { fijos, vehiculos, categorias, proveedores }
  })

  return (
    <section className="seccion">
      <div className="titulo-seccion">
        <h2>Cuáles se repiten</h2>
        {!abierto && carga.datos && (
          <button className="secundario" onClick={() => setAbierto('nuevo')}>
            Agregar gasto fijo
          </button>
        )}
      </div>
      {carga.cargando ? (
        <Cargando />
      ) : carga.error ? (
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
      ) : (
        <>
          {abierto && (
            <Formulario
              key={abierto === 'nuevo' ? 'nuevo' : abierto.id}
              {...carga.datos!}
              organizacionId={organizacionId}
              mesActual={mesActual}
              fijo={abierto === 'nuevo' ? null : abierto}
              alCerrar={() => setAbierto(null)}
              alTerminar={() => {
                setAbierto(null)
                carga.recargar()
                alCambiar()
              }}
            />
          )}
          {carga.datos!.fijos.length === 0 ? (
            <p className="vacio">Todavía no hay. Agrega, por ejemplo, el seguro o la administración.</p>
          ) : (
            <ul className="lista">
              {carga.datos!.fijos.map((f) => {
                const terminado = f.hasta !== null && f.hasta.slice(0, 7) < mesActual
                const placa = carga.datos!.vehiculos.find((v) => v.id === f.vehiculo_id)?.placa ?? 'General'
                return (
                  <li key={f.id} className={terminado ? 'inactivo' : ''}>
                    <div>
                      <strong>{f.nombre}</strong> · {placa} {terminado && <span className="etiqueta apagada">Terminado</span>}
                    </div>
                    <div className="detalle">
                      {formatearPesos(f.valor)} · el día {f.dia} · desde {nombreMes(f.desde.slice(0, 7))}
                      {f.hasta && ` hasta ${nombreMes(f.hasta.slice(0, 7))}`}
                    </div>
                    <div className="acciones-fila">
                      <button className="secundario" aria-label={`Editar ${f.nombre} de ${placa}`} onClick={() => setAbierto(f)}>
                        Editar
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

type PropsFormulario = {
  organizacionId: string
  mesActual: string
  vehiculos: OpcionVehiculo[]
  categorias: Categoria[]
  proveedores: Pick<Proveedor, 'id' | 'nombre' | 'activo'>[]
  fijo: GastoFijo | null
  alCerrar: () => void
  alTerminar: () => void
}

function Formulario({ organizacionId, mesActual, vehiculos, categorias, proveedores, fijo, alCerrar, alTerminar }: PropsFormulario) {
  const [f, setF] = useState({
    nombre: fijo?.nombre ?? '',
    bus: fijo ? (fijo.vehiculo_id ?? GENERAL) : '',
    categoria: fijo?.categoria_id ?? '',
    valor: fijo ? String(fijo.valor) : '',
    dia: fijo ? String(fijo.dia) : '',
    desde: (fijo?.desde ?? mesActual).slice(0, 7),
    hasta: fijo?.hasta?.slice(0, 7) ?? '',
    proveedor: { id: fijo?.proveedor_id ?? '', nombreNuevo: '' },
  })
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function cambiar<K extends keyof typeof f>(campo: K, nuevo: (typeof f)[K]) {
    setF((a) => ({ ...a, [campo]: nuevo }))
  }

  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      alTerminar()
    } catch (e) {
      setError(traducirError(e).message)
      setOcupado(false)
    }
  }

  function guardar() {
    const valor = pesosDesdeTexto(f.valor)
    if (valor === null) {
      setError('Escribe el valor en pesos, sin centavos.')
      return
    }
    void ejecutar(() =>
      guardarFijo({
        id: fijo?.id,
        organizacion_id: organizacionId,
        nombre: f.nombre,
        vehiculo_id: f.bus === GENERAL ? null : f.bus,
        categoria_id: f.categoria,
        ...datosProveedor(f.proveedor),
        valor,
        dia: Number(f.dia),
        desde: `${f.desde}-01`,
        hasta: f.hasta ? `${f.hasta}-01` : null,
      }),
    )
  }

  return (
    <form
      className="formulario formulario-seccion"
      onSubmit={(e) => {
        e.preventDefault()
        guardar()
      }}
    >
      <label>
        Nombre *
        <input required placeholder="Ej.: seguro" value={f.nombre} onChange={(e) => cambiar('nombre', e.target.value)} />
      </label>
      <label>
        Bus *
        <select required disabled={fijo !== null} value={f.bus} onChange={(e) => cambiar('bus', e.target.value)}>
          <option value="">Elige un bus…</option>
          <option value={GENERAL}>Gasto general (no es de un bus)</option>
          {vehiculos
            .filter((v) => v.activo || v.id === f.bus)
            .map((v) => (
              <option key={v.id} value={v.id}>
                {v.placa}
                {v.movil ? ` · móvil ${v.movil}` : ''}
              </option>
            ))}
        </select>
        <small className="ayuda">{fijo ? 'Para otro bus, crea otro gasto fijo.' : 'Si lo pagan varios buses, crea uno por cada bus.'}</small>
      </label>
      <label>
        Categoría *
        <select required value={f.categoria} onChange={(e) => cambiar('categoria', e.target.value)}>
          <option value="">Elige una categoría…</option>
          {categorias
            .filter((c) => c.codigo !== 'acpm' && (c.activo || c.id === f.categoria))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
        </select>
      </label>
      <CampoPesos etiqueta="Valor al mes *" requerido valor={f.valor} alCambiar={(v) => cambiar('valor', v)} />
      <label>
        Día del mes *
        <input type="number" required min={1} max={31} inputMode="numeric" value={f.dia} onChange={(e) => cambiar('dia', e.target.value)} />
        <small className="ayuda">Si el mes es más corto, se usa el último día.</small>
      </label>
      <CampoProveedor
        proveedores={proveedores}
        valor={f.proveedor}
        alCambiar={(p) => cambiar('proveedor', p)}
        requerido={false}
        textoVacio="Sin proveedor"
      />
      <label>
        Desde *
        <input type="month" required min="2020-01" placeholder="AAAA-MM" pattern="\d{4}-\d{2}" value={f.desde} onChange={(e) => cambiar('desde', e.target.value)} />
        <small className="ayuda">Los meses pasados desde aquí también quedan por confirmar.</small>
      </label>
      <label>
        Último mes
        <input type="month" min={f.desde} placeholder="AAAA-MM" pattern="\d{4}-\d{2}" value={f.hasta} onChange={(e) => cambiar('hasta', e.target.value)} />
        <small className="ayuda">Vacío mientras se siga pagando.</small>
      </label>
      {fijo && <p className="ayuda">Los cambios no tocan los meses que ya confirmaste.</p>}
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
        {fijo && (
          <button type="button" className="secundario" disabled={ocupado} onClick={() => void ejecutar(() => borrarFijo(fijo.id))}>
            Borrar
          </button>
        )}
      </div>
    </form>
  )
}
