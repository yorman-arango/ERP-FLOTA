import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { listarPendientes, TAMANO_PAGINA, type Pendiente } from '../../lib/datos'
import { formatearFecha, formatearNumero, formatearPesos, nombreMes } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'
import { enDias, rutaDocumento } from '../documentos/estado'

/** Lo vencido, lo que falta y lo próximo de toda la flota. */
export function Pendientes() {
  const { organizacionActiva } = useSesion()
  if (!puedeAdministrar(organizacionActiva)) return <Navigate to="/vehiculos" replace />
  return (
    <section>
      <h1>Pendientes</h1>
      <Listado key={organizacionActiva!.id} organizacionId={organizacionActiva!.id} />
    </section>
  )
}

function Listado({ organizacionId }: { organizacionId: string }) {
  const [pagina, setPagina] = useState(1)
  const carga = useCarga(String(pagina), () => listarPendientes(organizacionId, pagina))

  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { filas, total } = carga.datos!
  if (total === 0) return <p className="vacio">No hay nada pendiente: documentos, facturas, mantenimientos y gastos fijos al día.</p>
  return (
    <>
      <ul className="lista">
        {filas.map((p) => (
          <FilaPendiente key={p.clave} pendiente={p} />
        ))}
      </ul>
      {total > TAMANO_PAGINA && <Paginador pagina={pagina} tamano={TAMANO_PAGINA} total={total} alCambiar={setPagina} />}
    </>
  )
}

export function FilaPendiente({ pendiente: p }: { pendiente: Pendiente }) {
  const { asunto, etiqueta, detalle, ruta, accion } = describir(p)
  return (
    <li>
      <div>
        <span className={CLASES[p.situacion]}>{etiqueta}</span> <strong>{asunto}</strong> · {p.titular ?? 'Gastos generales'}
      </div>
      <div className="detalle">{detalle.filter(Boolean).join(' · ')}</div>
      <Link className="enlace-editar" to={ruta} aria-label={`${accion}: ${asunto} de ${p.titular ?? 'gastos generales'}`}>
        {accion}
      </Link>
    </li>
  )
}

const SITUACIONES: Record<Pendiente['situacion'], string> = { vencido: 'Vencido', falta: 'Falta', proximo: 'Por vencer' }

const CLASES: Record<Pendiente['situacion'], string> = { vencido: 'etiqueta peligro', falta: 'etiqueta', proximo: 'etiqueta alerta' }

function describir(p: Pendiente): { asunto: string; etiqueta: string; detalle: (string | null)[]; ruta: string; accion: string } {
  const vence = p.fecha && `${p.dias_restantes! < 0 ? 'Venció' : 'Vence'} el ${formatearFecha(p.fecha)} · ${enDias(p.dias_restantes!)}`
  switch (p.clase) {
    case 'documento':
      return {
        asunto: p.asunto!,
        etiqueta: SITUACIONES[p.situacion],
        detalle: [vence || 'Documento sin registrar'],
        ruta: rutaDocumento({
          aplica_a: p.vehiculo_id ? 'vehiculo' : 'conductor',
          vehiculo_id: p.vehiculo_id,
          conductor_id: p.conductor_id,
          tipo_id: p.referencia_id,
        }),
        accion: p.situacion === 'falta' ? 'Registrar' : 'Renovar',
      }
    case 'factura':
      return {
        asunto: p.asunto ? `Factura ${p.asunto}` : 'Factura sin número',
        etiqueta: SITUACIONES[p.situacion],
        detalle: [`Se deben ${formatearPesos(p.valor!)}`, vence],
        ruta: `/facturas/${p.referencia_id}`,
        accion: 'Ver factura',
      }
    case 'mantenimiento':
      return {
        asunto: p.asunto!,
        etiqueta: p.situacion === 'vencido' ? 'Ya toca' : p.situacion === 'proximo' ? 'Ya casi toca' : 'Falta el kilometraje',
        detalle: [
          p.fecha && `Toca el ${formatearFecha(p.fecha)} · ${enDias(p.dias_restantes!)}`,
          p.km_restantes !== null &&
            (p.km_restantes < 0 ? `Pasado por ${formatearNumero(-p.km_restantes)} km` : `Faltan ${formatearNumero(p.km_restantes)} km`),
          p.situacion === 'falta' && 'Anota el kilometraje del bus para saber si ya toca',
        ].filter((t): t is string => Boolean(t)),
        ruta: '/taller',
        accion: 'Ir a Mantenimiento',
      }
    case 'gasto_fijo': {
      const mes = p.mes!.slice(0, 7)
      return {
        asunto: p.asunto!,
        etiqueta: 'Por confirmar',
        detalle: ['Gasto fijo', nombreMes(mes), formatearPesos(p.valor!)],
        ruta: `/gastos/fijos?mes=${mes}`,
        accion: 'Confirmar',
      }
    }
  }
}
