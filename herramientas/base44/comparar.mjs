// Compara lo que quedó en el ERP con la copia de Base44, bus por bus y mes por mes.
// Suma la copia directamente, sin usar lo que decidió convertir.mjs: así un error del convertidor se nota.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const $ = (n) => Number(n).toLocaleString('es-CO')

export async function comparar(db, copia, { noCargado, porRevisar, movil }) {
  const leer = (t) => JSON.parse(readFileSync(join(copia, 'tablas', t + '.json'), 'utf8'))
  const num = (v) => Math.round(Number(v) || 0)
  const base = {}
  const fila = (bus, fecha) => (base[`${movil[bus]}|${fecha.slice(0, 7)}`] ??= { ingreso: 0, pasajeros: 0, descuentos: 0, fuera: 0 })
  const girado = new Set(leer('Bus').filter((b) => b.empresa === 'Hato Viejo').map((b) => b.id))
  for (const l of leer('BusLiquidacionMensual').filter((l) => !girado.has(l.bus_id))) {
    for (const d of l.semanas.flatMap((s) => s.dias)) {
      const f = fila(l.bus_id, d.fecha)
      f.ingreso += num(d.ingreso)
      if (d.ingreso) f.pasajeros += num(d.pasajeros)
      f.descuentos += num(d.conductor) + num(d.acpm)
      for (const g of d.gastos_varios) f.descuentos += Math.max(num(g.valor), 0)
      for (const g of d.gastos_fijos_activados ?? []) if (g.activado !== false) f.descuentos += num(g.valor_snapshot)
    }
  }
  for (const { plata } of noCargado) if (plata) fila(plata.bus, plata.fecha).fuera += plata.valor

  const dueno = (await db.query("select m.usuario_id, m.organizacion_id from public.membresia m where m.rol = 'propietario' limit 1")).rows[0]
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: dueno.usuario_id, role: 'authenticated' })])
  const erp = {}
  const { rows } = await db.query(`
    with r as (
      select d.vehiculo_id, date_trunc('month', d.fecha_servicio)::date as mes, sum(d.total_recibo) as ingreso, sum(d.pasajeros) as pasajeros,
             sum(d.total_recibo - d.neto_calculado + d.anticipo + d.fondo) as descuentos, sum(d.anticipo) as anticipo, sum(d.fondo) as fondo
      from public.registro_diario_detalle d where d.estado_dia = 'trabajo' group by 1, 2
    ), g as (
      select g.vehiculo_id, date_trunc('month', g.fecha_servicio)::date as mes,
             sum(g.valor) filter (where not nueva) as sueltos, sum(g.valor) filter (where nueva) as facturas
      -- Un gasto que solo existe por su factura no estaba en los días de Base44.
      from (select x.*, x.factura_id is not null and not (x.vehiculo_id::text || x.fecha_servicio || x.valor = any ($1)) as nueva
            from public.gasto x where x.anulado_en is null) g group by 1, 2
    )
    select v.movil, to_char(m, 'YYYY-MM') as mes, coalesce(r.ingreso, 0)::float8 as ingreso, coalesce(r.pasajeros, 0)::float8 as pasajeros,
           (coalesce(r.descuentos, 0) + coalesce(g.sueltos, 0))::float8 as descuentos, coalesce(r.anticipo, 0)::float8 as anticipo,
           coalesce(r.fondo, 0)::float8 as fondo, coalesce(g.facturas, 0)::float8 as facturas,
           coalesce(t.total, 0)::float8 as tarjeta, l.gastos::float8 as gastos, l.utilidad::float8 as utilidad, l.dias_trabajados
    from generate_series((select min(mes) from r), (select max(mes) from r), interval '1 month') m
    cross join public.vehiculo v
    join lateral public.liquidacion_mes($2, m::date) l on l.vehiculo_id = v.id
    left join r on r.vehiculo_id = v.id and r.mes = m::date
    left join g on g.vehiculo_id = v.id and g.mes = m::date
    left join public.tarjeta_integral t on t.vehiculo_id = v.id and t.mes = m::date and t.anulado_en is null
    order by v.movil, m`, [await sueltos(db, copia, girado), dueno.organizacion_id])
  for (const r of rows) erp[`${r.movil}|${r.mes}`] = r

  const claves = [...new Set([...Object.keys(base), ...Object.keys(erp)])].sort()
  const cuadre = []
  const resultado = []
  let malos = 0
  for (const k of claves) {
    const b = base[k] ?? { ingreso: 0, pasajeros: 0, descuentos: 0, fuera: 0 }
    const e = erp[k] ?? { ingreso: 0, pasajeros: 0, descuentos: 0 }
    if (!b.ingreso && !e.ingreso && !b.descuentos && !e.descuentos) continue
    const dif = Math.abs(b.ingreso - e.ingreso) + Math.abs(b.pasajeros - e.pasajeros) + Math.abs(b.descuentos - b.fuera - e.descuentos)
    if (dif) malos++
    const [bus, mes] = k.split('|')
    cuadre.push(`| ${bus} | ${mes} | ${$(b.ingreso)} | ${$(e.ingreso)} | ${$(b.descuentos)} | ${$(b.fuera)} | ${$(e.descuentos)} | ${dif ? `**✗ ${$(dif)}**` : '✓'} |`)
    if (erp[k]) {
      resultado.push(`| ${bus} | ${mes} | ${e.dias_trabajados} | ${$(e.ingreso)} | ${$(e.gastos)} | ${e.tarjeta ? $(e.tarjeta) : 'falta'} | ${$(e.utilidad)} | ${$(e.anticipo)} | ${$(e.fondo)} |`)
    }
  }

  // Tarjetas: cada PDF de la copia, una vez, contra la que quedó.
  const pdf = new Map(leer('TarjetaIntegralImportacion').filter((i) => i.vigente && !girado.has(i.vehiculo_id)).map((i) => [`${movil[i.vehiculo_id]}|${i.periodo_key}`, num(i.valor_total)]))
  const { rows: ts } = await db.query("select v.movil || '|' || to_char(t.periodo_documento, 'YYYY-MM') as k, t.total::float8 as total from public.tarjeta_integral t join public.vehiculo v on v.id = t.vehiculo_id")
  const enErp = new Map(ts.map((t) => [t.k, t.total]))
  const tarjetasMal = [...pdf].filter(([k, v]) => enErp.get(k) !== v)

  const lista = (xs) => Object.entries(Object.groupBy(xs, (x) => x.tema)).map(([t, ys]) => `### ${t} (${ys.length})\n\n${ys.map((y) => `- ${y.texto}`).join('\n')}`).join('\n\n')
  const iguales = !malos && !tarjetasMal.length
  const informe = `# Ensayo de la carga de Base44

Hecho en este computador. **No se cargó nada en el ERP publicado.** Tiene datos reales: no compartir.

## ¿Entró todo?

${iguales ? '**Sí.** Todos los meses cuadran al peso' : `**No.** ${malos} meses y ${tarjetasMal.length} tarjetas no cuadran`}: Descuentos en Base44 − No cargado = Descuentos en el ERP.
«Descuentos» es todo lo que se restó en el día: sueldo, ACPM, gastos, anticipos y fondo. Las ${pdf.size} tarjetas con PDF tienen ${tarjetasMal.length ? 'diferencias' : 'el mismo total'}.

| Bus | Mes | Ingreso Base44 | Ingreso ERP | Descuentos Base44 | No cargado | Descuentos ERP | ¿Cuadra? |
|---|---|--:|--:|--:|--:|--:|:-:|
${cuadre.join('\n')}

## Cómo quedaría cada mes en el ERP

«Gastos» incluye facturas y tarjeta integral. El anticipo y el fondo no son gasto. Si dice «falta», el resultado de ese mes se ve mejor de lo que fue.

| Bus | Mes | Días | Ingreso | Gastos | Tarjeta | Resultado | Anticipos | Fondo |
|---|---|--:|--:|--:|--:|--:|--:|--:|
${resultado.join('\n')}

## Lo que no se cargó, y por qué

${lista(noCargado)}

## Se cargó, pero conviene revisarlo

${lista(porRevisar)}
`
  return { informe, iguales, meses: cuadre.length }
}

/** Gastos de días sin ingresos en la copia, para distinguirlos de los que nacen de una factura. */
async function sueltos(db, copia, girado) {
  const ids = Object.fromEntries((await db.query('select id, movil from public.vehiculo')).rows.map((v) => [v.movil, v.id]))
  const movil = Object.fromEntries(JSON.parse(readFileSync(join(copia, 'tablas', 'Bus.json'), 'utf8')).map((b) => [b.id, String(b.movil)]))
  return JSON.parse(readFileSync(join(copia, 'tablas', 'BusLiquidacionMensual.json'), 'utf8')).filter((l) => !girado.has(l.bus_id)).flatMap((l) =>
    l.semanas.flatMap((s) => s.dias).filter((d) => !d.ingreso).flatMap((d) => d.gastos_varios.map((g) => ids[movil[l.bus_id]] + d.fecha + Math.round(g.valor))))
}
