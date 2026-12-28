/**
 * Un archivo hecho en la pantalla (un CSV, el dibujo en PNG). En el navegador se baja como siempre; el WebView de Android no guarda nada
 * con `a.download`, así que en la app va a la hoja de compartir, que incluye guardarlo.
 */
import { archivos, esApp, type TipoArchivo } from '../nativo/puente.ts'
import { noSalio } from './falloArchivo.ts'

/** Lo que el binario acepta de las pantallas, ya en base64. */
export const MAX_COMPARTIR = 8 * 1024 * 1024

export function descarga(blob: Blob, nombre: string) {
  if (esApp) return void comparte(blob, nombre)
  const url = URL.createObjectURL(blob), a = document.createElement('a')
  a.href = url; a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000)
}
/** «Descargado» se dice donde de verdad se descargó: en la app aún falta elegir qué se hace con él. */
export const bajado = (avisar: (t: string) => void, t: string) => { if (!esApp) avisar(t) }
const base64 = async (b: Blob) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }
async function comparte(blob: Blob, nombre: string) {
  if (blob.size > MAX_COMPARTIR) return noSalio('grande')
  const tipo = blob.type.split(';')[0]!.trim() as TipoArchivo, f = await archivos.comparte(nombre, tipo, await base64(blob))
  if (f) noSalio(f)
}
