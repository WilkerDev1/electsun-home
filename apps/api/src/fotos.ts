/** Guarda fotos y documentos: tipo real comprobado, las imágenes sin metadatos (ni ubicación), y con su huella. */
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { FastifyRequest } from 'fastify'
import { ErrorHttp } from './contexto.ts'

/** sharp se carga con la primera foto: ocupa memoria que una demo sin subidas no necesita. */
let libreria: Promise<typeof import('sharp').default> | undefined
const cargar = () => (libreria ??= import('sharp').then(({ default: sharp }) => {
  sharp.cache(false)
  sharp.concurrency(1)
  return sharp
}))

export const MAX_BYTES = 15 * 1024 * 1024

/** El archivo y los textos de una subida. Uno por petición. */
export async function leerSubida(req: FastifyRequest): Promise<{ datos: Buffer; textos: Record<string, string> }> {
  const { datos, textos } = await leerPartes(req)
  if (!datos) throw new ErrorHttp(400, 'sin_archivo', 'Falta el archivo.')
  return { datos, textos }
}

/** Lo mismo cuando el archivo puede no venir. */
export async function leerPartes(req: FastifyRequest): Promise<{ datos: Buffer | undefined; textos: Record<string, string> }> {
  if (!req.isMultipart()) throw new ErrorHttp(400, 'sin_archivo', 'Se espera multipart con un archivo.')
  const textos: Record<string, string> = {}
  let datos: Buffer | undefined
  for await (const parte of req.parts()) {
    if (parte.type === 'file') {
      if (datos) throw new ErrorHttp(400, 'un_archivo', 'Un archivo por petición.')
      datos = await parte.toBuffer()
    } else textos[parte.fieldname] = String(parte.value)
  }
  return { datos, textos }
}

type Carpeta = 'fotos' | 'documentos' | 'problemas'
async function escribir(carpetaDatos: string, carpeta: Carpeta, extension: string, datos: Buffer) {
  const archivo = `${randomUUID()}.${extension}`
  await mkdir(join(carpetaDatos, carpeta), { recursive: true })
  await writeFile(join(carpetaDatos, carpeta, archivo), datos)
  return { archivo, sha256: createHash('sha256').update(datos).digest('hex'), bytes: datos.length }
}

/** Un PDF empieza y termina como tal: cortado a medias no abre, y con otra cosa detrás no es lo que dice ser. */
const esPdf = (d: Buffer) => d.subarray(0, 5).toString('latin1') === '%PDF-' && d.subarray(-1024).includes('%%EOF')

/** Un PDF, tal cual; una imagen, limpia como las fotos. */
export async function guardarDocumento(carpetaDatos: string, datos: Buffer) {
  if (esPdf(datos)) return { formato: 'pdf' as const, ...(await escribir(carpetaDatos, 'documentos', 'pdf', datos)) }
  const limpia = await limpiar(datos).catch(() => { throw new ErrorHttp(415, 'formato_desconocido', 'Se admite PDF, JPEG, PNG o WebP.') })
  return { formato: 'imagen' as const, ...(await escribir(carpetaDatos, 'documentos', 'jpg', limpia)) }
}

async function limpiar(datos: Buffer): Promise<Buffer> {
  const sharp = await cargar()
  try {
    const imagen = sharp(datos, { limitInputPixels: 60_000_000 })
    const { format } = await imagen.metadata()
    if (!['jpeg', 'png', 'webp'].includes(format ?? '')) throw new Error('formato')
    // `rotate` aplica la orientación antes de tirar los metadatos; sharp no los copia.
    return await imagen.rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()
  } catch {
    throw new ErrorHttp(415, 'no_es_foto', 'El archivo no es una foto JPEG, PNG o WebP.')
  }
}

export async function guardarFoto(carpetaDatos: string, datos: Buffer, carpeta: 'fotos' | 'problemas' = 'fotos'): Promise<{ archivo: string; sha256: string }> {
  const { archivo, sha256 } = await escribir(carpetaDatos, carpeta, 'jpg', await limpiar(datos))
  return { archivo, sha256 }
}
