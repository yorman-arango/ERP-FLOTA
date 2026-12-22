import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import {
  anularInvitacion,
  cambiarEstadoMiembro,
  cambiarRolMiembro,
  invitar,
  listarInvitacionesPendientes,
  listarMiembros,
  reenviarInvitacion,
  traducirError,
  TAMANO_PAGINA,
  type EnvioInvitacion,
  type Miembro,
  type RolInvitable,
  type RolMembresia,
} from '../../lib/datos'
import { formatearFecha } from '../../lib/formato'
import { puedeAdministrar, useSesion } from '../../sesion/ContextoSesion'
import { Cargando } from '../../componentes/Cargando'
import { ErrorConReintento } from '../../componentes/ErrorConReintento'
import { Paginador } from '../../componentes/Paginador'
import { useCarga } from '../../componentes/useCarga'

const NOMBRE_ROL: Record<RolMembresia, string> = {
  propietario: 'Propietario',
  administrador: 'Administrador',
  conductor: 'Conductor',
}

function mensajeDeEnvio(correo: string, envio: EnvioInvitacion): { texto: string; error: boolean } {
  switch (envio.estado) {
    case 'enviada':
      return { texto: `Invitación enviada a ${correo}. El enlace del correo le permite elegir su contraseña.`, error: false }
    case 'ya_tiene_cuenta':
      return {
        texto: `${correo} ya tiene cuenta: verá la organización la próxima vez que ingrese.`,
        error: false,
      }
    case 'no_enviada':
      return { texto: envio.mensaje, error: true }
  }
}

/**
 * Miembros de la organización. El propietario invita, cambia roles y desactiva;
 * el administrador solo ve la lista (RN-ACC-03). La base lo impone igual.
 */
export function Miembros() {
  const { organizacionActiva, usuario } = useSesion()
  const orgId = organizacionActiva?.id
  const esPropietario = organizacionActiva?.rol === 'propietario'
  const [paginaMiembros, setPaginaMiembros] = useState(1)
  const [paginaInvitaciones, setPaginaInvitaciones] = useState(1)
  const [aviso, setAviso] = useState<{ texto: string; error: boolean } | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const miembros = useCarga(orgId ? `${orgId}:${paginaMiembros}` : null, () => listarMiembros(orgId!, paginaMiembros))
  const invitaciones = useCarga(esPropietario && orgId ? `${orgId}:${paginaInvitaciones}` : null, () =>
    listarInvitacionesPendientes(orgId!, paginaInvitaciones),
  )

  if (!puedeAdministrar(organizacionActiva)) return <Navigate to="/" replace />

  async function ejecutar(accion: () => Promise<{ texto: string; error: boolean } | null>) {
    setOcupado(true)
    setAviso(null)
    try {
      setAviso(await accion())
    } catch (e) {
      setAviso({ texto: traducirError(e).message, error: true })
    } finally {
      setOcupado(false)
      miembros.recargar()
      invitaciones.recargar()
    }
  }

  return (
    <section>
      <h1>Miembros</h1>
      <p className="ayuda">
        Personas con acceso a esta organización. Los conductores se manejan como datos en «Conductores» y por ahora no
        ingresan a la app.
      </p>

      {aviso && (
        <p className={aviso.error ? 'error' : 'exito'} role={aviso.error ? 'alert' : 'status'}>
          {aviso.texto}
        </p>
      )}

      {esPropietario && (
        <FormularioInvitacion
          ocupado={ocupado}
          alInvitar={(correo, rol) =>
            ejecutar(async () => mensajeDeEnvio(correo.trim().toLowerCase(), await invitar(orgId!, correo, rol)))
          }
        />
      )}

      <section className="seccion">
        <h2>Con acceso</h2>
        {miembros.cargando && <Cargando />}
        {miembros.error && <ErrorConReintento mensaje={miembros.error} alReintentar={miembros.recargar} />}
        {miembros.datos && (
          <>
            <ul className="lista">
              {miembros.datos.filas.map((m) => (
                <FilaMiembro
                  key={m.membresiaId}
                  miembro={m}
                  esUsted={m.usuarioId === usuario?.id}
                  editable={esPropietario}
                  ocupado={ocupado}
                  alCambiarRol={(rol) =>
                    ejecutar(async () => {
                      await cambiarRolMiembro(m.membresiaId, rol)
                      return { texto: `${m.correo} ahora es ${NOMBRE_ROL[rol].toLowerCase()}.`, error: false }
                    })
                  }
                  alCambiarEstado={(activa) =>
                    ejecutar(async () => {
                      await cambiarEstadoMiembro(m.membresiaId, activa)
                      return {
                        texto: activa ? `${m.correo} vuelve a tener acceso.` : `${m.correo} ya no tiene acceso.`,
                        error: false,
                      }
                    })
                  }
                />
              ))}
            </ul>
            {miembros.datos.total > TAMANO_PAGINA && (
              <Paginador
                pagina={paginaMiembros}
                tamano={TAMANO_PAGINA}
                total={miembros.datos.total}
                alCambiar={setPaginaMiembros}
              />
            )}
          </>
        )}
      </section>

      {esPropietario && (
        <section className="seccion">
          <h2>Invitaciones pendientes</h2>
          {invitaciones.cargando && <Cargando />}
          {invitaciones.error && <ErrorConReintento mensaje={invitaciones.error} alReintentar={invitaciones.recargar} />}
          {invitaciones.datos &&
            (invitaciones.datos.total === 0 ? (
              <p className="vacio">No hay invitaciones pendientes.</p>
            ) : (
              <>
                <ul className="lista">
                  {invitaciones.datos.filas.map((i) => (
                    <li key={i.id}>
                      <div>
                        <strong>{i.correo}</strong>
                        <span className="etiqueta">{NOMBRE_ROL[i.rol]}</span>
                      </div>
                      <div className="detalle">
                        Invitado el {formatearFecha(i.created_at)} · válida hasta el {formatearFecha(i.vence_en)}
                      </div>
                      <div className="acciones-fila">
                        <button
                          className="secundario"
                          disabled={ocupado}
                          onClick={() =>
                            void ejecutar(async () => mensajeDeEnvio(i.correo, await reenviarInvitacion(i.id)))
                          }
                        >
                          Reenviar
                        </button>
                        <button
                          className="secundario"
                          disabled={ocupado}
                          onClick={() =>
                            void ejecutar(async () => {
                              await anularInvitacion(i.id)
                              return { texto: `Invitación a ${i.correo} anulada.`, error: false }
                            })
                          }
                        >
                          Anular
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
                {invitaciones.datos.total > TAMANO_PAGINA && (
                  <Paginador
                    pagina={paginaInvitaciones}
                    tamano={TAMANO_PAGINA}
                    total={invitaciones.datos.total}
                    alCambiar={setPaginaInvitaciones}
                  />
                )}
              </>
            ))}
        </section>
      )}
    </section>
  )
}

function FormularioInvitacion({
  ocupado,
  alInvitar,
}: {
  ocupado: boolean
  alInvitar: (correo: string, rol: RolInvitable) => Promise<void>
}) {
  const [correo, setCorreo] = useState('')
  const [rol, setRol] = useState<RolInvitable>('administrador')

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    await alInvitar(correo, rol)
    setCorreo('')
  }

  return (
    <section className="seccion">
      <h2>Invitar a alguien</h2>
      <form className="formulario" onSubmit={(e) => void alEnviar(e)}>
        <label>
          Correo *
          <input
            type="email"
            inputMode="email"
            autoComplete="off"
            required
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
          />
        </label>
        <label>
          Rol *
          <select value={rol} onChange={(e) => setRol(e.target.value as RolInvitable)}>
            <option value="administrador">Administrador: opera el día a día, no maneja miembros</option>
            <option value="propietario">Propietario: control total, incluidos los miembros</option>
          </select>
        </label>
        <div className="acciones">
          <button type="submit" disabled={ocupado}>
            {ocupado ? 'Enviando…' : 'Enviar invitación'}
          </button>
        </div>
      </form>
    </section>
  )
}

type PropsFila = {
  miembro: Miembro
  esUsted: boolean
  editable: boolean
  ocupado: boolean
  alCambiarRol: (rol: RolMembresia) => void
  alCambiarEstado: (activa: boolean) => void
}

function FilaMiembro({ miembro: m, esUsted, editable, ocupado, alCambiarRol, alCambiarEstado }: PropsFila) {
  const nombre = m.nombre && m.nombre !== m.correo ? m.nombre : null
  return (
    <li className={m.activa ? '' : 'inactivo'}>
      <div>
        <strong>{nombre ?? m.correo}</strong>
        {esUsted && <span className="etiqueta">Usted</span>}
        {!editable && <span className="etiqueta">{NOMBRE_ROL[m.rol]}</span>}
        {!m.activa && <span className="etiqueta alerta">Sin acceso</span>}
      </div>
      <div className="detalle">
        {nombre && `${m.correo} · `}Miembro desde el {formatearFecha(m.desde)}
      </div>
      {editable && (
        <div className="acciones-fila">
          <select
            aria-label={`Rol de ${m.correo}`}
            value={m.rol}
            disabled={ocupado || !m.activa}
            onChange={(e) => alCambiarRol(e.target.value as RolMembresia)}
          >
            <option value="propietario">Propietario</option>
            <option value="administrador">Administrador</option>
            {m.rol === 'conductor' && <option value="conductor">Conductor</option>}
          </select>
          <button
            className="secundario"
            disabled={ocupado}
            onClick={() => {
              if (esUsted && m.activa && !window.confirm('Vas a quitarte tu propio acceso a esta organización. ¿Seguro?'))
                return
              alCambiarEstado(!m.activa)
            }}
          >
            {m.activa ? 'Quitar acceso' : 'Devolver acceso'}
          </button>
        </div>
      )}
    </li>
  )
}
