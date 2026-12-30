import { semanaDelBus, type FilaSemana } from '../../lib/datos'
import { formatearFecha, formatearPesos, nombreMes } from '../../lib/formato'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'
import { ESTADOS_DIA } from './estado'

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
// Primero lo que se separa: en el celular es lo que se alcanza a ver sin deslizar.
const COLUMNAS = [
  ['anticipo', 'Anticipo'],
  ['fondo', 'Fondo'],
  ['producido', 'Producido'],
  ['gastos', 'Gastos'],
  ['neto', 'Neto'],
  ['queda', 'Queda'],
] as const

/** La semana en curso mientras se digita un recibo. Muestra lo ya guardado; los totales vienen de la base. */
export function SemanaDelBus({ vehiculoId, fecha }: { vehiculoId: string; fecha: string }) {
  const carga = useCarga(`${vehiculoId}:${fecha}`, () => semanaDelBus(vehiculoId, fecha))
  const filas = carga.datos ?? []
  const dias = filas.filter((f) => f.tipo === 'dia')
  const semana = filas.find((f) => f.tipo === 'semana')
  const mes = filas.find((f) => f.tipo === 'mes')

  return (
    // En el celular empieza cerrada para no alejar el formulario.
    <details className="plegable semana" open={window.matchMedia('(min-width: 700px)').matches}>
      <summary>Esta semana{semana && ` · anticipos ${formatearPesos(semana.anticipo)}`}</summary>
      {carga.cargando ? (
        <Cargando />
      ) : carga.error ? (
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
      ) : (
        <>
          <div className="tabla-ancha" tabIndex={0} role="region" aria-label="La semana día por día">
            <table>
              <thead>
                <tr>
                  <th scope="col">Día</th>
                  {COLUMNAS.map(([clave, nombre]) => (
                    <th key={clave} scope="col">
                      {nombre}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dias.map((d, i) => (
                  <tr key={d.fecha} className={d.fecha === fecha ? 'este-dia' : ''}>
                    <th scope="row" aria-label={formatearFecha(d.fecha)}>
                      {DIAS[i]} {Number(d.fecha!.slice(8))}
                    </th>
                    {d.producido === null ? (
                      <td colSpan={COLUMNAS.length} className="sin-valores">
                        {d.estado === 'futuro' ? '' : ESTADOS_DIA[d.estado!].texto}
                      </td>
                    ) : (
                      <Valores fila={d} />
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Semana</th>
                  {semana && <Valores fila={semana} />}
                </tr>
              </tfoot>
            </table>
          </div>
          {mes && (
            <p className="ayuda">
              En {nombreMes(fecha.slice(0, 7))} van {formatearPesos(mes.anticipo)} en anticipos y {formatearPesos(mes.fondo)} en el fondo.
              Se actualiza al guardar el recibo.
            </p>
          )}
        </>
      )}
    </details>
  )
}

function Valores({ fila }: { fila: FilaSemana }) {
  return COLUMNAS.map(([clave]) => <td key={clave}>{formatearPesos(fila[clave])}</td>)
}
