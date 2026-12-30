// Lee la tarjeta en el propio equipo: el documento no se envía a ningún servicio.
// Pesa varios MB, por eso se carga solo cuando se sube un documento (import dinámico) y no va en la caché de la app.
// La versión «legacy» de pdf.js funciona también en celulares que no están al día.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { createWorker, PSM } from 'tesseract.js'
import pdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import ocrWorker from 'tesseract.js/dist/worker.min.js?url'
import ocrNucleo from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'
import ocrIdioma from '@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz?url'
import { interpretar, type TarjetaLeida } from './interpretar'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker

const ANCHO = 2600

export type Lectura = { leido: TarjetaLeida; /** Imagen de lo que se leyó, para compararla. */ imagen: string; paginas: number }

function lienzo(ancho: number, alto: number) {
  const c = document.createElement('canvas')
  c.width = Math.round(ancho)
  c.height = Math.round(alto)
  const contexto = c.getContext('2d')!
  contexto.fillStyle = '#fff'
  contexto.fillRect(0, 0, c.width, c.height)
  return { c, contexto }
}

async function aLienzo(archivo: File): Promise<{ c: HTMLCanvasElement; paginas: number }> {
  if (archivo.type !== 'application/pdf') {
    const foto = await createImageBitmap(archivo)
    const escala = ANCHO / foto.width
    const { c, contexto } = lienzo(ANCHO, foto.height * escala)
    contexto.drawImage(foto, 0, 0, c.width, c.height)
    foto.close()
    return { c, paginas: 1 }
  }
  const tarea = pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) })
  try {
    const pdf = await tarea.promise
    const pagina = await pdf.getPage(1)
    const vista = pagina.getViewport({ scale: ANCHO / pagina.getViewport({ scale: 1 }).width })
    const { c } = lienzo(vista.width, vista.height)
    await pagina.render({ canvas: c, viewport: vista }).promise
    return { c, paginas: pdf.numPages }
  } finally {
    await tarea.destroy()
  }
}

/** La parte de abajo de la página: leída aparte, los totales salen completos. */
function pieDe(c: HTMLCanvasElement, parte: number): HTMLCanvasElement {
  const alto = Math.round(c.height * parte)
  const { c: pie, contexto } = lienzo(c.width, alto)
  contexto.drawImage(c, 0, c.height - alto, c.width, alto, 0, 0, c.width, alto)
  return pie
}

export async function leerDocumento(archivo: File): Promise<Lectura> {
  const { c, paginas } = await aLienzo(archivo)
  const lector = await createWorker('spa', undefined, {
    workerPath: ocrWorker,
    workerBlobURL: false,
    corePath: ocrNucleo,
    langPath: ocrIdioma.slice(0, ocrIdioma.lastIndexOf('/')),
  })
  try {
    // Una sola columna de renglones y con sus espacios: así se separa el cobro del nombre del conductor.
    await lector.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: '1' })
    const cuerpo = (await lector.recognize(c)).data.text
    let leido = interpretar(cuerpo, '')
    for (const parte of [0.2, 0.4]) {
      leido = interpretar(cuerpo, (await lector.recognize(pieDe(c, parte))).data.text)
      if (leido.total !== null) break
    }
    return { leido, imagen: c.toDataURL('image/jpeg', 0.8), paginas }
  } finally {
    await lector.terminate()
  }
}
