import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { obtenerTaller } from '../../lib/datos'
import { formatearPesos } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { Cifras } from '../../componentes/Cifras'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { FormularioProveedor } from '../../componentes/FormularioProveedor'
import { useCarga } from '../../componentes/useCarga'
import { HistorialServicios } from './HistorialServicios'

/** Un taller: sus datos, lo gastado y lo que ha hecho (/talleres/:id). */
export function FichaTaller() {
  const { id = '' } = useParams()
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [editando, setEditando] = useState(false)
  const carga = useCarga(orgId && admin ? `${orgId}:${id}` : null, () => obtenerTaller(orgId!, id))

  if (!admin) return <Navigate to="/vehiculos" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const t = carga.datos
  if (!t) return <Navigate to="/talleres" replace />
  const datos = [
    ['Qué hace', t.trabajos],
    ['Con quién hablar', t.contacto],
    ['Dirección', t.direccion],
    ['NIT o cédula', t.nit],
    ['Notas', t.notas],
  ].filter(([, valor]) => valor)

  return (
    <section>
      <p>
        <Link to="/talleres">‹ Todos los talleres</Link>
      </p>
      <div className="titulo-seccion">
        <h1>
          {t.nombre} {!t.activo && <span className="etiqueta apagada">Inactivo</span>}
        </h1>
        <div className="acciones">
          {t.telefono && (
            <a className="boton" href={`tel:${t.telefono.replace(/[^\d+]/g, '')}`}>
              Llamar al {t.telefono}
            </a>
          )}
          {!editando && (
            <button className="secundario" onClick={() => setEditando(true)}>
              Editar
            </button>
          )}
        </div>
      </div>
      {editando ? (
        <FormularioProveedor
          organizacionId={orgId!}
          proveedor={t}
          soloTaller
          alCerrar={() => setEditando(false)}
          alTerminar={() => {
            setEditando(false)
            carga.recargar()
          }}
        />
      ) : (
        datos.length > 0 && (
          <dl className="totales ficha">
            {datos.map(([nombre, valor]) => (
              <div key={nombre}>
                <dt>{nombre}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
        )
      )}
      <section className="seccion">
        <Cifras
          cifras={[
            { nombre: 'Gastado con este taller', valor: formatearPesos(t.gastado) },
            { nombre: 'Se le debe', valor: formatearPesos(t.pendiente) },
            { nombre: 'Servicios', valor: String(t.servicios) },
          ]}
        />
        <h2>Servicios que ha hecho</h2>
        <HistorialServicios organizacionId={orgId!} filtro={{ tallerId: t.id }} />
      </section>
    </section>
  )
}
