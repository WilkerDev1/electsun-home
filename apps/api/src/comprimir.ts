/** Las respuestas JSON grandes salen comprimidas: en la calle la app va con datos móviles. */
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'

const br = promisify(brotliCompress), gz = promisify(gzip)
/** Por debajo ya cabe en un par de paquetes: no se gana nada. */
export const DESDE = 2048

/** Lo que el cliente dice que entiende. Brotli antes que gzip; `q=0` es que no. */
export function codificacion(acepta: string | undefined): 'br' | 'gzip' | null {
  const si = new Set((acepta ?? '').split(',').flatMap((parte) => {
    const [nombre, ...x] = parte.trim().toLowerCase().split(';')
    return x.some((p) => /^\s*q=0(\.0*)?\s*$/.test(p)) ? [] : [nombre!.trim()]
  }))
  return si.has('br') ? 'br' : si.has('gzip') ? 'gzip' : null
}

/** El texto tal cual, o comprimido y con qué. Fuera del hilo principal: no frena las demás peticiones. */
export async function comprimir(texto: string, acepta: string | undefined): Promise<{ cuerpo: string | Buffer; con: 'br' | 'gzip' | null }> {
  const con = texto.length < DESDE ? null : codificacion(acepta)
  if (!con) return { cuerpo: texto, con }
  // Calidad media: la máxima de brotli tarda cien veces más por un poco menos de peso.
  const cuerpo = con === 'br'
    ? await br(texto, { params: { [constants.BROTLI_PARAM_QUALITY]: 4, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT } })
    : await gz(texto, { level: 6 })
  return { cuerpo, con }
}
