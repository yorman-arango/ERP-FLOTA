import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { listarTalleres, type TallerDetalle } from '../../lib/datos'
import { formatearFecha, formatearPesos } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { FormularioProveedor } from '../../componentes/FormularioProveedor'
import { useCarga } from '../../componentes/useCarga'
import { coincide } from './buscar'

/** Directorio de talleres (/talleres): quiénes son, qué hacen y cuánto se les ha pagado. */
export function Talleres() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [texto, setTexto] = useState('')
  const [agregando, setAgregando] = useState(false)
  const carga = useCarga(orgId && admin ? orgId : null, () => listarTalleres(orgId!))

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const talleres = carga.datos!
  const visibles = talleres.filter((t) => coincide(t, texto))

  return (
    <section>
      <div className="titulo-seccion">
        <h1>Talleres</h1>
        {!agregando && <button onClick={() => setAgregando(true)}>Agregar taller</button>}
      </div>
      {agregando && (
        <FormularioProveedor
          organizacionId={orgId!}
          proveedor={null}
          soloTaller
          alCerrar={() => setAgregando(false)}
          alTerminar={() => {
            setAgregando(false)
            setTexto('')
            carga.recargar()
          }}
        />
      )}
      {talleres.length === 0 ? (
        <p className="vacio">Todavía no hay talleres. Agrega los que te prestan servicio, con su teléfono y lo que hacen.</p>
      ) : (
        <>
          <div className="filtros">
            <label>
              Buscar
              <input type="search" placeholder="Nombre, trabajo o contacto" value={texto} onChange={(e) => setTexto(e.target.value)} />
            </label>
          </div>
          {visibles.length === 0 && <p className="vacio">Ningún taller coincide con «{texto}».</p>}
          <ul className="lista">
            {visibles.map((t) => (
              <li key={t.id} className={t.activo ? '' : 'inactivo'}>
                <div>
                  <strong>{t.nombre}</strong> {!t.activo && <span className="etiqueta apagada">Inactivo</span>}
                </div>
                <div className="valor">{formatearPesos(t.gastado)}</div>
                <div className="detalle">{detalle(t)}</div>
                <Link className="enlace-editar" to={`/talleres/${t.id}`} aria-label={`Abrir ${t.nombre}`}>
                  Abrir
                </Link>
              </li>
            ))}
          </ul>
          <p className="ayuda">El valor es todo lo que has gastado con cada taller.</p>
        </>
      )}
    </section>
  )
}

function detalle(t: TallerDetalle): string {
  const servicios = t.servicios === 0 ? 'Sin servicios' : `${t.servicios} ${t.servicios === 1 ? 'servicio' : 'servicios'}, el último el ${formatearFecha(t.ultimo_servicio)}`
  return [t.trabajos, t.telefono, servicios].filter(Boolean).join(' · ')
}
