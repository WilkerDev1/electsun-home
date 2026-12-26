/** Guarda una foto ya limpia: tipo real comprobado, sin metadatos (ni ubicación) y con su huella. */
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ErrorHttp } from './contexto.ts'

/** sharp se carga con la primera foto: ocupa memoria que una demo sin subidas no necesita. */
let libreria: Promise<typeof import('sharp').default> | undefined
const cargar = () => (libreria ??= import('sharp').then(({ default: sharp }) => {
  sharp.cache(false)
  sharp.concurrency(1)
  return sharp
}))

export const MAX_BYTES = 15 * 1024 * 1024

export async function guardarFoto(carpetaDatos: string, datos: Buffer): Promise<{ archivo: string; sha256: string }> {
  let limpia: Buffer
  const sharp = await cargar()
  try {
    const imagen = sharp(datos, { limitInputPixels: 60_000_000 })
    const { format } = await imagen.metadata()
    if (!['jpeg', 'png', 'webp'].includes(format ?? '')) throw new Error('formato')
    // `rotate` aplica la orientación antes de tirar los metadatos; sharp no los copia.
    limpia = await imagen.rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()
  } catch {
    throw new ErrorHttp(415, 'no_es_foto', 'El archivo no es una foto JPEG, PNG o WebP.')
  }
  const archivo = `${randomUUID()}.jpg`
  await mkdir(join(carpetaDatos, 'fotos'), { recursive: true })
  await writeFile(join(carpetaDatos, 'fotos', archivo), limpia)
  return { archivo, sha256: createHash('sha256').update(limpia).digest('hex') }
}
