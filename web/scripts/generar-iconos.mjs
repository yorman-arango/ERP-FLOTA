// Genera los íconos PNG de la PWA (tres franjas sobre el grafito de la app) sin dependencias.
// Uso: npm run iconos   → escribe en public/. Ícono provisional hasta tener uno definitivo.
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const FONDO = [0x1b, 0x1e, 0x23]
const SENAL = [0xf2, 0x6a, 0x2e]
// Cada franja: hasta dónde llega y a qué altura va (0..1). Igual que favicon.svg.
const FRANJAS = [
  [0.8, 0.3],
  [0.62, 0.5],
  [0.46, 0.7],
]

// Color de un punto (u, v en 0..1) del dibujo. `escala` < 1 deja margen para íconos "maskable".
function colorEn(u, v, escala) {
  const x = (u - 0.5) / escala + 0.5
  const y = (v - 0.5) / escala + 0.5
  return FRANJAS.some(([hasta, alto]) => x >= 0.2 && x <= hasta && Math.abs(y - alto) <= 0.055) ? SENAL : FONDO
}

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function bloque(tipo, datos) {
  const largo = Buffer.alloc(4)
  largo.writeUInt32BE(datos.length)
  const tipoYDatos = Buffer.concat([Buffer.from(tipo, 'ascii'), datos])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(tipoYDatos))
  return Buffer.concat([largo, tipoYDatos, crc])
}

function png(tamano, escala) {
  const MUESTRAS = 4 // suavizado de bordes
  const filas = Buffer.alloc(tamano * (tamano * 3 + 1))
  for (let py = 0; py < tamano; py++) {
    filas[py * (tamano * 3 + 1)] = 0
    for (let px = 0; px < tamano; px++) {
      const suma = [0, 0, 0]
      for (let sy = 0; sy < MUESTRAS; sy++)
        for (let sx = 0; sx < MUESTRAS; sx++) {
          const c = colorEn((px + (sx + 0.5) / MUESTRAS) / tamano, (py + (sy + 0.5) / MUESTRAS) / tamano, escala)
          suma[0] += c[0]
          suma[1] += c[1]
          suma[2] += c[2]
        }
      const i = py * (tamano * 3 + 1) + 1 + px * 3
      for (let k = 0; k < 3; k++) filas[i + k] = Math.round(suma[k] / MUESTRAS ** 2)
    }
  }
  const cabecera = Buffer.alloc(13)
  cabecera.writeUInt32BE(tamano, 0)
  cabecera.writeUInt32BE(tamano, 4)
  cabecera[8] = 8 // bits por canal
  cabecera[9] = 2 // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloque('IHDR', cabecera),
    bloque('IDAT', deflateSync(filas)),
    bloque('IEND', Buffer.alloc(0)),
  ])
}

const destino = (nombre) => fileURLToPath(new URL(`../public/${nombre}`, import.meta.url))
writeFileSync(destino('icon-192.png'), png(192, 1))
writeFileSync(destino('icon-512.png'), png(512, 1))
writeFileSync(destino('icon-maskable-512.png'), png(512, 0.72))
writeFileSync(destino('apple-touch-icon.png'), png(180, 0.9))
console.log('Íconos generados en public/')
