import { useState, type FormEvent } from 'react'
import {
  CLAVES_SIN_EMPRESA,
  guardarParametro,
  listarParametros,
  quitarParametro,
  TAMANO_PAGINA,
  traducirError,
  type ClaveParametro,
  type DatosParametro,
  type EstadoParametro,
  type Parametro,
  type Transportadora,
} from '../../lib/datos'
import { formatearFecha, formatearNumero, formatearPesos, pesosDesdeTexto } from '../../lib/formato'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'

/** Los que no están aquí son pesos. */
const UNIDADES: Partial<Record<ClaveParametro, { nombre: string; etiqueta: string }>> = {
  dias_gasto_repetido: { nombre: 'días', etiqueta: 'Días *' },
  dias_aviso_mantenimiento: { nombre: 'días', etiqueta: 'Días *' },
  km_aviso_mantenimiento: { nombre: 'km', etiqueta: 'Kilómetros *' },
  dias_aviso_documento: { nombre: 'días', etiqueta: 'Días *' },
  dias_aviso_factura: { nombre: 'días', etiqueta: 'Días *' },
  porcentaje_fondo: { nombre: '%', etiqueta: 'Porcentaje *' },
}

function mostrarValor(clave: ClaveParametro, valor: number): string {
  const unidad = UNIDADES[clave]
  return unidad ? `${formatearNumero(valor)} ${unidad.nombre}` : formatearPesos(valor)
}

const CLAVES: Record<ClaveParametro, { nombre: string; ayuda: string }> = {
  pasaje: { nombre: 'Pasaje', ayuda: 'Lo que paga cada pasajero. Sirve para comprobar el total del recibo.' },
  alistada: { nombre: 'Alistada', ayuda: 'Se propone en cada recibo; si el recibo trae otro valor, manda el recibo.' },
  tolerancia_cuadre: {
    nombre: 'Tolerancia de cuadre',
    ayuda: 'Hasta esta diferencia un recibo se considera cuadrado (los recibos se redondean).',
  },
  dias_gasto_repetido: {
    nombre: 'Días para avisar un gasto repetido',
    ayuda: 'Al registrar un gasto, avisa si hay otro del mismo bus y valor a esta cantidad de días o menos.',
  },
  dias_aviso_mantenimiento: {
    nombre: 'Días antes para avisar un mantenimiento',
    ayuda: 'En Mantenimiento, avisa que ya casi toca cuando falten estos días o menos.',
  },
  km_aviso_mantenimiento: {
    nombre: 'Kilómetros antes para avisar un mantenimiento',
    ayuda: 'En Mantenimiento, avisa que ya casi toca cuando falten estos kilómetros o menos.',
  },
  dias_aviso_documento: {
    nombre: 'Días antes para avisar un documento',
    ayuda: 'En Documentos, avisa que está por vencer cuando falten estos días o menos.',
  },
  dias_aviso_factura: {
    nombre: 'Días antes para avisar una factura',
    ayuda: 'En Pendientes, la factura aparece cuando falten estos días o menos para su vencimiento.',
  },
  porcentaje_fondo: {
    nombre: 'Parte de una emergencia que paga el fondo',
    ayuda: 'Se propone al registrar una emergencia en Fondo; en cada una se puede cambiar.',
  },
}

const ESTADO: Record<EstadoParametro, { texto: string; clase: string }> = {
  vigente: { texto: 'Vigente', clase: 'exito' },
  programado: { texto: 'Programado', clase: '' },
  anterior: { texto: 'Anterior', clase: 'apagada' },
}

type Props = { organizacionId: string; transportadoras: Transportadora[] }

export function SeccionValores({ organizacionId, transportadoras }: Props) {
  const [pagina, setPagina] = useState(1)
  const [abierto, setAbierto] = useState<Parametro | 'nuevo' | null>(null)
  const carga = useCarga(`${organizacionId}:${pagina}`, () => listarParametros(organizacionId, pagina))

  function alTerminar() {
    setAbierto(null)
    carga.recargar()
  }

  return (
    <section className="seccion">
      <div className="titulo-seccion">
        <h2>Valores</h2>
        {!abierto && (
          <button className="secundario" onClick={() => setAbierto('nuevo')}>
            Agregar valor
          </button>
        )}
      </div>
      <p className="ayuda">
        Cada valor rige desde su fecha hasta el siguiente cambio. Cuando suba el pasaje, agrega uno nuevo: no edites el anterior.
      </p>
      {abierto && (
        <Formulario
          key={abierto === 'nuevo' ? 'nuevo' : abierto.id}
          organizacionId={organizacionId}
          parametro={abierto === 'nuevo' ? null : abierto}
          transportadoras={transportadoras}
          alCerrar={() => setAbierto(null)}
          alTerminar={alTerminar}
        />
      )}
      {carga.cargando ? (
        <Cargando />
      ) : carga.error ? (
        <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
      ) : (
        <>
          <ul className="lista">
            {carga.datos!.filas.map((p) => (
              <li key={p.id} className={p.estado === 'anterior' ? 'inactivo' : ''}>
                <div>
                  <strong>
                    {CLAVES[p.clave].nombre}: {mostrarValor(p.clave, p.valor)}
                  </strong>{' '}
                  <span className={`etiqueta ${ESTADO[p.estado].clase}`}>{ESTADO[p.estado].texto}</span>
                </div>
                <div className="detalle">
                  {p.transportadora_nombre ?? 'Toda la organización'} · desde {formatearFecha(p.vigente_desde)}
                </div>
                <div className="acciones-fila">
                  <button
                    className="secundario"
                    onClick={() => setAbierto(p)}
                    aria-label={`Editar ${CLAVES[p.clave].nombre} desde ${formatearFecha(p.vigente_desde)}`}
                  >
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

type PropsFormulario = Props & { parametro: Parametro | null; alCerrar: () => void; alTerminar: () => void }

function Formulario({ organizacionId, parametro, transportadoras, alCerrar, alTerminar }: PropsFormulario) {
  const [datos, setDatos] = useState<DatosParametro>({
    clave: parametro?.clave ?? 'pasaje',
    transportadora_id: parametro?.transportadora_id ?? (transportadoras.length === 1 ? transportadoras[0].id : ''),
    valor: parametro ? String(parametro.valor) : '',
    vigente_desde: parametro?.vigente_desde ?? '',
  })
  const [ocupado, setOcupado] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const valor = pesosDesdeTexto(datos.valor)

  function cambiar<K extends keyof DatosParametro>(campo: K, nuevo: DatosParametro[K]) {
    setDatos((d) => ({ ...d, [campo]: nuevo }))
  }

  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      alTerminar()
    } catch (err) {
      setError(traducirError(err).message)
      setOcupado(false)
    }
  }

  return (
    <form
      className="formulario formulario-seccion"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void ejecutar(() => guardarParametro(organizacionId, datos, parametro?.id))
      }}
    >
      <label>
        Qué valor *
        <select
          value={datos.clave}
          disabled={parametro !== null}
          onChange={(e) => cambiar('clave', e.target.value as ClaveParametro)}
        >
          {Object.entries(CLAVES).map(([clave, c]) => (
            <option key={clave} value={clave}>
              {c.nombre}
            </option>
          ))}
        </select>
        <small className="ayuda">{CLAVES[datos.clave].ayuda}</small>
      </label>
      {!CLAVES_SIN_EMPRESA.includes(datos.clave) && (
        <label>
          Empresa *
          <select required value={datos.transportadora_id} onChange={(e) => cambiar('transportadora_id', e.target.value)}>
            <option value="">Elige una empresa…</option>
            {transportadoras.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {UNIDADES[datos.clave]?.etiqueta ?? 'Valor en pesos *'}
        <input required inputMode="numeric" value={datos.valor} onChange={(e) => cambiar('valor', e.target.value)} />
        {valor !== null && <small className="ayuda">{mostrarValor(datos.clave, valor)}</small>}
      </label>
      <label>
        Rige desde *
        <input
          type="date"
          required
          value={datos.vigente_desde}
          onChange={(e) => cambiar('vigente_desde', e.target.value)}
        />
      </label>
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
        {parametro && (
          <button
            type="button"
            className="secundario"
            disabled={ocupado}
            onClick={() => (confirmando ? void ejecutar(() => quitarParametro(parametro.id)) : setConfirmando(true))}
          >
            {confirmando ? 'Sí, quitar' : 'Quitar'}
          </button>
        )}
      </div>
      {confirmando && <p className="ayuda">Quítalo solo si se digitó por error. En esas fechas regirá el valor anterior.</p>}
    </form>
  )
}
