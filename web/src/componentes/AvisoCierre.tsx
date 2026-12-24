import { Link } from 'react-router-dom'
import { cierresDelMes } from '../lib/datos'
import { nombreMes } from '../lib/formato'
import { Icono } from './Icono'
import { useCarga } from './useCarga'

type Props = { organizacionId: string; mes: string; children: string }

/** Avisa que el mes ("2026-10") está cerrado. Solo informa: quien impide los cambios es la base de datos. */
export function AvisoCierre({ organizacionId, mes, children }: Props) {
  const carga = useCarga(`${organizacionId}:${mes}`, () => cierresDelMes(organizacionId, mes))
  if (!carga.datos?.vigente) return null
  return (
    <div className="cuadre" role="status">
      <strong><Icono nombre="candado" tamano={17} /> {nombreMes(mes)} está cerrado</strong>
      <p>
        {children} <Link to={`/liquidacion?mes=${mes}`}>Ver el cierre</Link>
      </p>
    </div>
  )
}
