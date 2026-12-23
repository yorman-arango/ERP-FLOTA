import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { listarTransportadoras, opcionesVehiculos } from '../../lib/datos'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { useCarga } from '../../componentes/useCarga'
import { SeccionAfiliaciones } from './SeccionAfiliaciones'
import { SeccionValores } from './SeccionValores'
import { SeccionConceptos } from './SeccionConceptos'
import { SeccionCategorias } from './SeccionCategorias'
import { SeccionProveedores } from './SeccionProveedores'
import { SeccionTipos } from './SeccionTipos'
import { SeccionTiposDocumento } from './SeccionTiposDocumento'

/** Empresa de cada bus, valores con vigencia, conceptos de los recibos, categorías de gasto, proveedores, y tipos de mantenimiento y de documento. */
export function Configuracion() {
  const { organizacionActiva } = useSesion()
  const admin = puedeAdministrar(organizacionActiva)
  const orgId = organizacionActiva?.id
  const [versionCategorias, setVersionCategorias] = useState(0)
  const carga = useCarga(orgId && admin ? orgId : null, async () => {
    const [transportadoras, vehiculos] = await Promise.all([listarTransportadoras(), opcionesVehiculos(orgId!)])
    return { transportadoras, vehiculos }
  })

  if (!admin) return <Navigate to="/" replace />
  if (carga.cargando) return <Cargando />
  if (carga.error) return <ErrorConReintento mensaje={carga.error} alReintentar={carga.recargar} />
  const { transportadoras, vehiculos } = carga.datos!

  return (
    <div key={orgId}>
      <h1>Configuración</h1>
      <SeccionAfiliaciones organizacionId={orgId!} transportadoras={transportadoras} vehiculos={vehiculos} />
      <SeccionValores organizacionId={orgId!} transportadoras={transportadoras} />
      <SeccionConceptos organizacionId={orgId!} version={versionCategorias} />
      <SeccionCategorias organizacionId={orgId!} alCambiar={() => setVersionCategorias((v) => v + 1)} />
      <SeccionProveedores organizacionId={orgId!} />
      <SeccionTipos organizacionId={orgId!} />
      <SeccionTiposDocumento organizacionId={orgId!} />
    </div>
  )
}
