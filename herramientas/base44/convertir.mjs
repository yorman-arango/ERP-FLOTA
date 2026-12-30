// Convierte una copia de Base44 (copiar.mjs) en los datos que carga.sql mete en el ERP. No se conecta a nada.
// Regla general: manda el recibo del día. Lo que no se puede cargar o es dudoso queda anotado, no se pierde en silencio.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE']
/** Desde aquí «abono administración» es un anticipo de la tarjeta integral. Antes se anotaban otras cosas con esa palabra. */
export const DESDE_ANTICIPOS = '2026-10-01'
export const normal = (s) => (s ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '').replace(/ +/g, ' ').trim()
const dia = (s) => (s ? String(s).slice(0, 10) : null)
const dias = (a, b) => Math.abs((new Date(a) - new Date(b)) / 864e5)
const num = (v) => Math.round(Number(v) || 0)

const REPUESTOS = /aceite|llanta|engras|pint|freno|hidraul|hidraulic|taller|tornill|tuerca|valvula|bujes|muelle|espejo|modulo|encendedor|farola|bateria|lamina|guardapolvo|plumilla|cluch|clutch|caja|suiche|tumbada|capota|lampara|abrazadera|caucho|silicona|refriger|desengras|aditivo|adicti|tanquera|electric|mofle|chapa|retrovisor|direccional|direcional|macropolo|electrico|repuesto|arreglo|areglo|inyeccion|regleta/

/** Qué es un gasto anotado en el día, por su descripción. */
export function clasificar(texto, fecha, esTaller = false) {
  const t = normal(texto)
  if (/\bacp[mt]\b/.test(t)) return 'acpm'
  if (/^(abono )?(administracion|admin|adm)\b/.test(t) && fecha >= DESDE_ANTICIPOS) return 'anticipo'
  if (/^fondo\b/.test(t)) return 'fondo'
  // Los recibos de octubre de 2026 muestran que «Reposición al promedio» se descontó: es plata que se devuelve.
  if (/devol|reposi|promedio/.test(t)) return 'devolucion'
  if (/^alistada/.test(t)) return 'alistada'
  if (/^varios?\b/.test(t)) return 'varios'
  if (/^rifa/.test(t)) return 'rifa'
  if (/^(lavad|aseo)/.test(t)) return 'lavado'
  if (esTaller || REPUESTOS.test(t)) return 'repuestos'
  if (/varios/.test(t)) return 'varios'
  if (/alistada/.test(t)) return 'alistada'
  return 'otro'
}
const NOMBRE = { alistada: 'alistada', varios: 'varios', rifa: 'rifa' }
const TIPO_SERVICIO = {
  'Lubricación': 'Aceite y filtros', Frenos: 'Frenos', Llantas: 'Llantas', 'Suspensión': 'Suspensión', Motor: 'Motor', Electricidad: 'Eléctrico',
  'Batería': 'Eléctrico', 'Pintura y carrocería': 'Latonería y pintura',
}
const TIPO_DOCUMENTO = { SOAT: 'SOAT', 'Tecnomecánica': 'Revisión técnico-mecánica', 'Tarjeta Operación': 'Tarjeta de operación' }

export function convertir(carpeta) {
  const leer = (t) => JSON.parse(readFileSync(join(carpeta, 'tablas', t + '.json'), 'utf8'))
  // Apodos de talleres y personas: van junto a la copia, no en el repositorio. {"talleres": ["..."], "revisar": ["..."]}
  const extra = join(carpeta, 'palabras.json')
  const palabras = existsSync(extra) ? JSON.parse(readFileSync(extra, 'utf8')) : {}
  const alguna = (lista) => (texto) => (lista ?? []).some((p) => (' ' + normal(texto) + ' ').includes(' ' + normal(p) + ' '))
  const nombraTaller = alguna(palabras.talleres)
  const nombraRevisar = alguna(palabras.revisar)
  const noCargado = []
  const porRevisar = []
  // `plata` es el dinero de un día que no se cargó: la comparación lo descuenta para que todo cuadre al peso.
  const no = (tema, texto, plata) => noCargado.push({ tema, texto, plata })
  const ojo = (tema, texto) => porRevisar.push({ tema, texto })
  const $ = (n) => '$ ' + n.toLocaleString('es-CO')

  const buses = leer('Bus')
  const movil = Object.fromEntries(buses.map((b) => [b.id, String(b.movil)]))
  // En la transportadora de giro neto no hay recibos diarios: el ERP todavía no la maneja.
  const girado = new Set(buses.filter((b) => normal(b.empresa) === 'hato viejo').map((b) => b.id))
  for (const id of girado) no('Bus ' + movil[id], 'sus ingresos y gastos: tiene un solo valor al mes, sin recibos diarios')

  // ── Días ────────────────────────────────────────────────────────────────
  // Una semana puede repetir los días del borde del mes: se toma el que tiene datos.
  const porDia = new Map()
  for (const l of leer('BusLiquidacionMensual')) {
    if (girado.has(l.bus_id)) continue
    const mes = `${l['año']}-${String(MESES.indexOf(l.mes) + 1).padStart(2, '0')}`
    for (const d of l.semanas.flatMap((s) => s.dias)) {
      if (!d.fecha.startsWith(mes)) continue
      const clave = l.bus_id + d.fecha
      const conDatos = d.ingreso || d.acpm || d.conductor || d.gastos_varios.length
      if (!porDia.has(clave) || conDatos) porDia.set(clave, { ...d, bus: l.bus_id })
    }
  }
  const ordenados = [...porDia.values()].sort((a, b) => (a.fecha + a.bus < b.fecha + b.bus ? -1 : 1))

  const historial = leer('BusHistorialTaller').filter((h) => !h.anulado && !girado.has(h.vehiculo_id))
  const esDeTaller = new Set(historial.map((h) => `${h.vehiculo_id}|${dia(h.fecha_servicio)}|${h.valor}`))
  const galonesDe = {}
  for (const c of leer('CombustibleBiomax')) {
    const g = (galonesDe[c.bus_id + dia(c.fecha)] ??= { total: 0, volumen: 0 })
    g.total += c.total
    g.volumen += c.volumen
  }
  const descansos = new Set(
    leer('OperacionDiariaVehiculo').filter((o) => ['DESCANSO', 'TALLER'].includes(o.estado_dia)).map((o) => o.vehiculo_id + dia(o.fecha)),
  )

  const recibos = []
  const gastos = []
  const vistos = new Map()
  for (const d of ordenados) {
    const lugar = `Bus ${movil[d.bus]}, ${d.fecha}`
    const partes = []
    let anticipo = 0
    let fondo = 0
    const tanqueos = []
    const g = galonesDe[d.bus + d.fecha]
    if (d.acpm) tanqueos.push({ valor: num(d.acpm), galones: g && Math.abs(g.total - d.acpm) < 2 ? Number(g.volumen.toFixed(3)) : null })
    if (g && Math.abs(g.total - d.acpm) >= 2) ojo('Combustible', `${lugar}: el día dice ${$(num(d.acpm))} y Biomax ${$(num(g.total))}. Se cargó el del día`)
    if (d.conductor) partes.push({ concepto: 'sueldo', valor: num(d.conductor) })
    const delClic = (d.gastos_fijos_activados ?? []).filter((x) => x.activado !== false).map((x) => ({ descripcion: x.nombre_snapshot, valor: x.valor_snapshot, clic: true }))
    const escritos = d.gastos_varios.filter((x) => num(x.valor) > 0)
    for (const x of [...escritos, ...delClic]) {
      const valor = num(x.valor)
      const que = clasificar(x.descripcion, d.fecha, esDeTaller.has(`${d.bus}|${d.fecha}|${valor}`) || nombraTaller(x.descripcion))
      // El mismo gasto escrito a mano y activado con un clic es uno solo.
      if (x.clic && escritos.some((e) => num(e.valor) === valor && clasificar(e.descripcion, d.fecha) === que)) {
        no('Repetidos', `${lugar}: ${que} de ${$(valor)}, estaba dos veces en el mismo día`, { bus: d.bus, fecha: d.fecha, valor })
        continue
      }
      if (que === 'anticipo') anticipo += valor
      else if (que === 'fondo') fondo += valor
      else if (que === 'acpm') tanqueos.push({ valor, galones: null })
      else {
        const detalle = (x.descripcion ?? '').replace(/\s+/g, ' ').trim()
        partes.push({ concepto: que, valor, detalle: normal(detalle) === NOMBRE[que] ? null : detalle || null })
      }
      if (/prestamo/.test(normal(x.descripcion)) || nombraRevisar(x.descripcion)) ojo('Gastos', `${lugar}: «${x.descripcion.trim()}» de ${$(valor)}. ¿Es un préstamo o un gasto de otro bus?`)
      if (/administra|\badmin|^abono /.test(normal(x.descripcion)) && que !== 'anticipo') ojo('Gastos', `${lugar}: «${x.descripcion.trim()}» de ${$(valor)} se cargó como gasto, no como anticipo`)
      if (que === 'devolucion' && d.ingreso && d.ingreso < 600000) ojo('Devoluciones', `${lugar}: ${$(valor)} en un día de ${$(d.ingreso)}. ¿Se devolvió o se recibió?`)
    }

    if (d.ingreso) {
      const huella = [d.bus, d.ingreso, d.pasajeros, d.conductor, d.acpm].join()
      if (vistos.has(huella)) ojo('Días iguales', `${lugar}: es idéntico al ${vistos.get(huella)} (${$(d.ingreso)}). Se cargaron los dos`)
      vistos.set(huella, d.fecha)
      recibos.push({
        bus: d.bus, fecha: d.fecha, estado: 'trabajo', total: num(d.ingreso), pasajeros: d.pasajeros || null, anticipo, fondo, tanqueos, lineas: partes,
      })
      continue
    }
    if (d.motivo_ausencia || descansos.has(d.bus + d.fecha)) recibos.push({ bus: d.bus, fecha: d.fecha, estado: 'no_trabajo' })
    for (const p of partes) gastos.push({ bus: d.bus, fecha: d.fecha, ...p })
    for (const t of tanqueos) no('Combustible', `${lugar}: ACPM de ${$(t.valor)} en un día sin ingresos`, { bus: d.bus, fecha: d.fecha, valor: t.valor })
    if (anticipo) no('Anticipos', `${lugar}: ${$(anticipo)} en un día sin ingresos`, { bus: d.bus, fecha: d.fecha, valor: anticipo })
    if (fondo) no('Fondo de emergencias', `${lugar}: ${$(fondo)} en un día sin ingresos`, { bus: d.bus, fecha: d.fecha, valor: fondo })
  }

  // El ingreso debe ser pasajeros × pasaje. El pasaje de cada mes es el que más se repite;
  // también vale el del mes anterior, porque puede subir a mitad de mes.
  const cuenta = {}
  for (const r of recibos.filter((r) => r.pasajeros)) {
    const c = (cuenta[r.fecha.slice(0, 7)] ??= {})
    const p = Math.round(r.total / r.pasajeros)
    c[p] = (c[p] ?? 0) + 1
  }
  const pasajeDe = Object.fromEntries(Object.entries(cuenta).map(([mes, c]) => [mes, Number(Object.entries(c).sort((a, b) => b[1] - a[1])[0][0])]))
  const meses = Object.keys(cuenta).sort()
  for (const r of recibos.filter((r) => r.pasajeros)) {
    const mes = r.fecha.slice(0, 7)
    const pasaje = pasajeDe[mes]
    const anterior = pasajeDe[meses[meses.indexOf(mes) - 1]] ?? pasaje
    const esperado = r.pasajeros * pasaje
    if (Math.min(...[pasaje, anterior].map((p) => Math.abs(r.pasajeros * p - r.total))) > pasaje) {
      ojo('Ingresos', `Bus ${movil[r.bus]}, ${r.fecha}: ${r.pasajeros} pasajeros × ${$(pasaje)} dan ${$(esperado)}, pero Base44 dice ${$(r.total)}`)
    }
  }

  // ── Talleres y servicios ────────────────────────────────────────────────
  const talleres = leer('Taller')
  const canonico = Object.fromEntries(talleres.map((t) => [t.id, t.alias_del_taller_id || t.id]))
  const proveedores = new Map()
  const texto = (s) => (Array.isArray(s) ? s.join(', ') : (s ?? '')).trim() || null
  for (const t of talleres.filter((t) => !t.alias_del_taller_id)) {
    proveedores.set(t.id, {
      clave: t.id, nombre: t.nombre.trim(), es_taller: true, activo: t.activo !== false, telefono: texto(t.telefono), contacto: texto(t.contacto),
      direccion: texto(t.direccion), trabajos: texto(t.especialidades), notas: texto(t.notas),
    })
  }
  const proveedor = (id, nombre) => {
    const c = canonico[id] ?? id
    if (c && proveedores.has(c)) return c
    const n = (nombre ?? '').trim()
    if (!n) return null
    const hay = [...proveedores.values()].find((p) => normal(p.nombre) === normal(n))
    if (hay) return hay.clave
    proveedores.set('nuevo:' + normal(n), { clave: 'nuevo:' + normal(n), nombre: n, es_taller: false, activo: true })
    return 'nuevo:' + normal(n)
  }
  // Marca la parte del recibo (o el gasto) que corresponde, sin usar dos veces la misma.
  const buscarGasto = (bus, valor, sirve) => {
    const opciones = []
    for (const r of recibos.filter((r) => r.bus === bus && r.lineas)) for (const l of r.lineas) if (l.valor === valor && l.concepto !== 'sueldo') opciones.push({ parte: l, fecha: r.fecha })
    for (const x of gastos.filter((x) => x.bus === bus && x.valor === valor)) opciones.push({ parte: x, fecha: x.fecha, suelto: true })
    return opciones.filter(sirve)
  }
  const servicios = []
  let referencia = 0
  for (const h of historial) {
    const bus = `Bus ${movil[h.vehiculo_id]}, ${dia(h.fecha_servicio)}`
    const o = buscarGasto(h.vehiculo_id, num(h.valor), (o) => o.fecha === dia(h.fecha_servicio) && !o.parte.servicio)[0]
    if (!o) {
      no('Talleres', `${bus}: servicio de ${$(num(h.valor))} que no está en los gastos del día`)
      continue
    }
    o.parte.ref ??= ++referencia
    o.parte.servicio = true
    servicios.push({
      bus: h.vehiculo_id, fecha: o.fecha, proveedor: proveedor(h.taller_id, h.taller_nombre), tipo: TIPO_SERVICIO[h.categoria] ?? 'Revisión general',
      trabajo: texto(h.descripcion_servicio?.replace(/\s+/g, ' ')), ref: o.parte.ref,
    })
  }

  // ── Facturas ────────────────────────────────────────────────────────────
  const pagos = leer('BusPagosFactura')
  const facturas = []
  const yaVista = new Map()
  const crudas = leer('FacturaPendiente').sort((a, b) => Number(!!b.gasto_ref) - Number(!!a.gasto_ref) || (a.id < b.id ? -1 : 1))
  for (const f of crudas) {
    const bus = f.vehiculo_id || f.bus_id
    const valor = num(f.valor)
    const emision = dia(f.fecha_emision) ?? dia(f.fecha_servicio)
    const nombre = `Bus ${movil[bus]}, factura ${f.numero_factura ? `n.º ${f.numero_factura} ` : ''}de ${$(valor)}${emision ? ` del ${emision}` : ''}`
    if (girado.has(bus)) {
      no('Facturas', `${nombre}: es del bus que todavía no se carga`)
      continue
    }
    const huella = f.numero_factura ? [normal(f.numero_factura), valor, normal(f.descripcion).slice(0, 15)].join() : null
    if (huella && yaVista.has(huella)) {
      no('Facturas', `${nombre}: repetida (misma del bus ${yaVista.get(huella)})`)
      continue
    }
    if (huella) yaVista.set(huella, movil[bus])
    const fecha = emision ?? dia(f.fecha_pago)
    const enOtroBus = f.numero_factura && crudas.find((o) => o !== f && (o.vehiculo_id || o.bus_id) !== bus && num(o.valor) === valor && normal(o.numero_factura) === normal(f.numero_factura))
    if (enOtroBus) ojo('Facturas', `${nombre}: el bus ${movil[enOtroBus.vehiculo_id || enOtroBus.bus_id]} tiene otra con el mismo número y valor. ¿Es la misma?`)
    if (!emision) ojo('Facturas', `${nombre}: no tiene fecha; se cargó con la del pago, ${fecha}`)
    const base = {
      bus, proveedor: proveedor(f.taller_id, f.taller_nombre || f.proveedor), numero: texto(f.numero_factura), emision: fecha,
      vence: dia(f.fecha_vencimiento) >= fecha ? dia(f.fecha_vencimiento) : null, detalle: texto(f.descripcion?.replace(/\s+/g, ' ')), valor,
    }
    // Si el gasto ya está en el recibo de un día, la factura se enlaza a él: no se cuenta dos veces.
    const enDia = valor < 50000 && !f.gasto_ref ? [] : buscarGasto(bus, valor, (o) =>
      !o.parte.factura && !['varios', 'alistada', 'devolucion'].includes(o.parte.concepto) && !/seguro/.test(normal(o.parte.detalle)) && dias(o.fecha, fecha) <= 40)
    const o = enDia.sort((a, b) => dias(a.fecha, fecha) - dias(b.fecha, fecha))[0]
    if (o) {
      o.parte.ref ??= ++referencia
      o.parte.factura = true
      const pago = pagos.filter((p) => p.factura_id === f.id).map((p) => dia(p.fecha_pago)).sort().at(-1)
      if (o.suelto && pago) o.parte.caja = pago
      facturas.push({ ...base, ref: o.parte.ref })
      continue
    }
    // Mismo trabajo, mismo día, con un cero de más o de menos.
    const cero = buscarGasto(bus, valor * 10, (x) => x.fecha === fecha)[0]
    if (cero) {
      no('Facturas', `${nombre}: ese día el recibo tiene ${$(valor * 10)} por lo mismo. ¿Cuál es el valor correcto?`)
      continue
    }
    let abonos = pagos.filter((p) => p.factura_id === f.id).map((p) => ({ fecha: dia(p.fecha_pago), valor: num(p.valor_pago) }))
    if (!abonos.length && f.fecha_pago) {
      abonos = [{ fecha: dia(f.fecha_pago), valor }]
      ojo('Facturas', `${nombre}: figura pagada, pero sin el pago registrado. Se cargó pagada el ${dia(f.fecha_pago)}`)
    }
    facturas.push({ ...base, abonos })
  }

  // ── Documentos ──────────────────────────────────────────────────────────
  const documentos = leer('DocumentoVehiculo').filter((d) => d.es_version_actual && TIPO_DOCUMENTO[d.tipo_documento]).map((d) => ({
    bus: d.bus_id, tipo: TIPO_DOCUMENTO[d.tipo_documento], numero: texto(d.numero), desde: dia(d.fecha_expedicion), vence: dia(d.fecha_vencimiento),
  }))

  // ── Tarjetas integrales ─────────────────────────────────────────────────
  const lineasTI = leer('TarjetaIntegral').filter((l) => !girado.has(l.bus_id))
  const unir = (ls) => ls.filter((l) => num(l.valor)).map((l) => ({ nombre: (l.descripcion || l.referencia || l.subcategoria).trim(), valor: num(l.valor) }))
  const tarjetas = []
  const hechas = new Set()
  for (const i of leer('TarjetaIntegralImportacion').filter((i) => i.vigente).sort((a, b) => (a.periodo_key < b.periodo_key ? -1 : 1))) {
    const clave = i.vehiculo_id + i.periodo_key
    if (hechas.has(clave)) continue
    hechas.add(clave)
    tarjetas.push({ bus: i.vehiculo_id, periodo: i.periodo_key + '-01', total: num(i.valor_total), lineas: unir(lineasTI.filter((l) => l.importacion_id === i.id)), pdf: true })
  }
  const sueltas = Map.groupBy(lineasTI.filter((l) => !l.importacion_id), (l) => l.bus_id + '|' + (l.periodo_key || l.periodo).slice(0, 7))
  for (const [k, ls] of sueltas) {
    const [bus, periodo] = k.split('|')
    if (hechas.has(bus + periodo)) continue
    const lineas = unir(ls)
    tarjetas.push({ bus, periodo: periodo + '-01', total: lineas.reduce((s, l) => s + l.valor, 0), lineas, pdf: false })
    ojo('Tarjetas integrales', `Bus ${movil[bus]}, documento de ${periodo}: no tiene PDF para comprobarla`)
  }
  // Meses con recibos y sin tarjeta: Base44 a veces tiene el valor escrito a mano, sin documento.
  const administracion = {}
  for (const l of leer('BusLiquidacionMensual')) administracion[l.bus_id + `${l['año']}-${String(MESES.indexOf(l.mes) + 1).padStart(2, '0')}`] = num(l.gasto_administracion)
  for (const k of [...new Set(recibos.filter((r) => r.total).map((r) => r.bus + '|' + r.fecha.slice(0, 7)))].sort()) {
    const [bus, mes] = k.split('|')
    const documento = new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5), 1)).toISOString().slice(0, 10)
    if (tarjetas.some((t) => t.bus === bus && t.periodo === documento)) continue
    const escrito = mes < DESDE_ANTICIPOS.slice(0, 7) ? administracion[bus + mes] : 0
    no('Tarjetas integrales', `Bus ${movil[bus]}, servicio de ${mes} (documento de ${documento.slice(0, 7)}): falta la tarjeta${escrito ? `. En Base44 hay ${$(escrito)} escritos a mano` : ''}`)
  }
  // Un pago se carga solo si coincide exacto con una tarjeta.
  for (const a of leer('BusAbonosAdministracion').filter((a) => a.estado_registro === 'activo' && a.origen === 'manual')) {
    const t = tarjetas.find((t) => t.bus === a.vehiculo_id && t.total === num(a.valor) && !t.pago)
    if (t) t.pago = { fecha: dia(a.fecha), valor: num(a.valor) }
    else no('Pagos de tarjeta', `Bus ${movil[a.vehiculo_id]}, ${dia(a.fecha)}: ${$(num(a.valor))} que no coincide con ninguna tarjeta`)
  }
  for (const a of leer('BusAbonosTarjetaIntegral')) {
    if (!tarjetas.some((t) => t.bus === a.vehiculo_id && t.pago && dias(t.pago.fecha, a.fecha_abono) < 20 && Math.abs(t.pago.valor - a.valor) < 1000)) {
      no('Pagos de tarjeta', `Bus ${movil[a.vehiculo_id]}, ${dia(a.fecha_abono)}: ${$(num(a.valor))} (${a.periodo})`)
    }
  }
  // Abonos que solo están en la tabla vieja, no en el recibo.
  const anticipoDe = Object.fromEntries(recibos.map((r) => [r.bus + r.fecha, r.anticipo ?? 0]))
  const enTabla = Map.groupBy(leer('BusAbonosAdministracion').filter((a) => a.estado_registro === 'activo' && a.origen !== 'manual'), (a) => a.vehiculo_id + '|' + dia(a.fecha))
  for (const [k, xs] of enTabla) {
    const [bus, fecha] = k.split('|')
    const tabla = xs.reduce((s, a) => s + num(a.valor), 0)
    if (tabla !== (anticipoDe[bus + fecha] ?? 0)) no('Anticipos', `Bus ${movil[bus]}, ${fecha}: la tabla de abonos dice ${$(tabla)} y el recibo ${$(anticipoDe[bus + fecha] ?? 0)}. Manda el recibo`)
  }

  const hoy = new Date().toISOString().slice(0, 10)
  for (const g of leer('BusGastos').filter((g) => dia(g.fecha) > hoy)) no('Fechas imposibles', `Bus ${movil[g.vehiculo_id || g.bus_id]}, ${dia(g.fecha)}: «${(g.descripcion ?? '').trim()}» de ${$(num(g.valor))}, en una lista aparte. El recibo del día manda`)
  no('Archivos', `${leer('TarjetaIntegralImportacion').filter((i) => i.vigente).length} PDF de tarjetas y las fotos de facturas: siguen guardados en la carpeta de la copia`)
  no('Conductores', `${leer('ConductorERP').length} conductores: Base44 no tiene su cédula, y el ERP la exige. Se crean a mano`)
  no('Préstamos', `${leer('PrestamoBus').length} préstamos del bus y ${leer('PrestamoConductor').length} movimientos de conductores: falta confirmar de quién son`)

  for (const x of [...recibos.flatMap((r) => r.lineas ?? []), ...gastos]) {
    delete x.servicio
    delete x.factura
  }
  return {
    datos: {
      vehiculos: buses.map((b) => ({ clave: b.id, placa: b.placa, movil: String(b.movil), ruta: texto(b.numero_ruta) })),
      proveedores: [...proveedores.values()], recibos, gastos, servicios, facturas, documentos, tarjetas,
    },
    noCargado, porRevisar, movil,
  }
}
