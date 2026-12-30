// Paso entre lo que se escribe en el formulario del recibo y lo que recibe la base de datos.
// Solo traduce: no suma ni decide si el recibo cuadra.
import type { Concepto, CuadreRecibo, DatosRecibo, PagadoCon, Recibo, SentidoConcepto, Sugerencias } from '../../lib/datos'
import { formatearPesos, pesosConSigno, pesosDesdeTexto } from '../../lib/formato'

/** Conceptos con campo propio, en el orden del recibo. Los demás se agregan uno por uno. */
export const CODIGOS_FIJOS = ['alistada', 'varios', 'sueldo']

export type LineaFormulario = {
  clave: number
  id?: string
  concepto_id: string
  sentido: SentidoConcepto
  valor: string
  detalle: string
}

export type CargaFormulario = {
  clave: number
  id?: string
  valor: string
  pagado_con: PagadoCon
  // No se editan aquí, pero no se deben perder al corregir el recibo.
  fecha_caja?: string
  galones?: number | null
  km?: number | null
}

export type FormularioRecibo = {
  trabajo: boolean
  conductor_id: string
  pasajeros: string
  viajes: string
  total: string
  neto: string
  /** Lo que se separa del neto. El papel no lo trae. */
  anticipo: string
  fondo: string
  fijos: LineaFormulario[]
  otros: LineaFormulario[]
  cargas: CargaFormulario[]
  sin_tanqueo: boolean
  observaciones: string
  origen: 'recibo' | 'base44'
}

let siguienteClave = 1

export function lineaVacia(concepto?: Concepto): LineaFormulario {
  return {
    clave: siguienteClave++,
    concepto_id: concepto?.id ?? '',
    sentido: concepto?.sentido ?? 'descuento',
    valor: '',
    detalle: '',
  }
}

export function cargaVacia(): CargaFormulario {
  return { clave: siguienteClave++, valor: '', pagado_con: 'producido' }
}

const texto = (n: number | null) => (n === null ? '' : String(n))
/** Cero es «no se separó»: el campo queda vacío, listo para escribir. */
const textoSinCero = (n: number | undefined) => (n ? String(n) : '')

export function aFormulario(recibo: Recibo | null, conceptos: Concepto[], sugerencias: Sugerencias): FormularioRecibo {
  const conCampo = CODIGOS_FIJOS.map((codigo) => conceptos.find((c) => c.codigo === codigo)).filter((c) => c !== undefined)
  const pendientes = (recibo?.lineas ?? []).map<LineaFormulario>((l) => ({
    clave: siguienteClave++,
    id: l.id,
    concepto_id: l.concepto_id,
    sentido: l.sentido,
    valor: String(l.valor),
    detalle: l.detalle ?? '',
  }))

  const fijos: LineaFormulario[] = []
  for (const concepto of conCampo) {
    // Si el recibo trae el mismo concepto dos veces, la primera va en su campo y la otra en "otros".
    const i = pendientes.findIndex((l) => l.concepto_id === concepto.id && l.sentido === concepto.sentido)
    if (i >= 0) fijos.push(...pendientes.splice(i, 1))
    else if (concepto.activo) {
      const linea = lineaVacia(concepto)
      if (!recibo && concepto.codigo === 'alistada') linea.valor = texto(sugerencias.alistada)
      fijos.push(linea)
    }
  }

  const r = recibo?.registro
  const cargas = (recibo?.cargas ?? []).map<CargaFormulario>((c) => ({
    clave: siguienteClave++,
    id: c.id,
    valor: String(c.valor),
    pagado_con: c.pagado_con,
    fecha_caja: c.fecha_caja,
    galones: c.galones,
    km: c.km,
  }))
  return {
    trabajo: r?.estado_dia !== 'no_trabajo',
    // En un día de Base44 sin conductor no se propone nadie: sería inventar un dato viejo.
    conductor_id: r?.conductor_id ?? (r?.estado_dia === 'trabajo' ? '' : (sugerencias.conductorId ?? '')),
    pasajeros: texto(r?.pasajeros ?? null),
    viajes: texto(r?.viajes ?? null),
    total: texto(r?.total_recibo ?? null),
    neto: texto(r?.neto_recibo ?? null),
    anticipo: textoSinCero(r?.anticipo),
    fondo: textoSinCero(r?.fondo),
    fijos,
    otros: pendientes,
    cargas: cargas.length > 0 ? cargas : [cargaVacia()],
    sin_tanqueo: r?.sin_tanqueo ?? false,
    observaciones: r?.observaciones ?? '',
    origen: r?.origen ?? 'recibo',
  }
}

/** Un valor vacío o en cero significa "el recibo no lo trae": no se envía. */
const conValor = (valor: string) => (pesosDesdeTexto(valor) ?? 0) > 0

export function hayTanqueo(f: FormularioRecibo): boolean {
  return f.cargas.some((c) => conValor(c.valor))
}

export function aDatos(f: FormularioRecibo, vehiculoId: string, fecha: string, id?: string): DatosRecibo {
  const base = {
    id,
    vehiculo_id: vehiculoId,
    fecha_servicio: fecha,
    origen: f.origen,
    observaciones: f.observaciones.trim() || null,
  }
  if (!f.trabajo) {
    return {
      ...base,
      estado_dia: 'no_trabajo',
      conductor_id: null,
      pasajeros: null,
      viajes: null,
      total_recibo: null,
      neto_recibo: null,
      anticipo: 0,
      fondo: 0,
      sin_tanqueo: false,
      lineas: [],
      cargas: [],
    }
  }
  return {
    ...base,
    estado_dia: 'trabajo',
    conductor_id: f.conductor_id || null,
    pasajeros: pesosDesdeTexto(f.pasajeros),
    viajes: pesosDesdeTexto(f.viajes),
    total_recibo: pesosDesdeTexto(f.total),
    neto_recibo: pesosConSigno(f.neto),
    anticipo: pesosDesdeTexto(f.anticipo) ?? 0,
    fondo: pesosDesdeTexto(f.fondo) ?? 0,
    sin_tanqueo: f.sin_tanqueo && !hayTanqueo(f),
    lineas: [...f.fijos, ...f.otros]
      .filter((l) => l.concepto_id && conValor(l.valor))
      .map((l) => ({
        id: l.id,
        concepto_id: l.concepto_id,
        sentido: l.sentido,
        valor: pesosDesdeTexto(l.valor)!,
        detalle: l.detalle.trim() || null,
      })),
    cargas: f.cargas
      .filter((c) => conValor(c.valor))
      .map((c) => ({
        id: c.id,
        // Lo pagado con el producido sale de la caja el mismo día.
        fecha_caja: c.pagado_con === 'producido' ? fecha : c.fecha_caja,
        valor: pesosDesdeTexto(c.valor)!,
        galones: c.galones,
        km: c.km,
        pagado_con: c.pagado_con,
      })),
  }
}

/** Explica en palabras lo que respondió la base. Vacío = todo lo que se pudo comprobar está bien. */
export function explicarCuadre(c: CuadreRecibo): string[] {
  const avisos: string[] = []
  if (c.neto_cuadra === false && c.diferencia_neto !== null) {
    avisos.push(
      c.diferencia_neto > 0
        ? `Faltan ${formatearPesos(c.diferencia_neto)} por explicar: el neto debería ser ${formatearPesos(c.neto_calculado)}.`
        : `Sobran ${formatearPesos(-c.diferencia_neto)}: el neto debería ser ${formatearPesos(c.neto_calculado)}.`,
    )
  }
  if (c.total_cuadra === false) {
    avisos.push(`Con esos pasajeros, el total debería ser ${formatearPesos(c.total_esperado)}.`)
  }
  if (c.sueldo_cuadra === false) {
    avisos.push(`Con esos viajes, el sueldo debería ser ${formatearPesos(c.sueldo_esperado)}.`)
  }
  return avisos
}
