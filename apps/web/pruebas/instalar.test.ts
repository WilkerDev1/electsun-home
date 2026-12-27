/** Lo que hace falta para ponerla en la pantalla de inicio del teléfono: el manifiesto y sus iconos, del tamaño que dicen. */
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { color } from '../tokens'

const WEB = path.join(import.meta.dirname, '..'), pagina = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8'), publico = (r: string) => fs.readFileSync(path.join(WEB, 'public', r))
/** Un PNG dice su ancho y su alto justo después de la firma. */
const medidas = (b: Buffer) => { expect(b.subarray(1, 4).toString()).toBe('PNG'); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}` }

it('el manifiesto nombra iconos que existen y miden lo que dicen', () => {
  const m = JSON.parse(publico('app.webmanifest').toString()) as { display: string; start_url: string; background_color: string; icons: { src: string; sizes: string; purpose?: string }[] }
  expect([m.display, m.start_url, m.background_color.toLowerCase()]).toEqual(['standalone', '/', color.dia.fondo.toLowerCase()])
  for (const i of m.icons) expect(medidas(publico(i.src))).toBe(i.sizes)
  expect(m.icons.some((i) => i.sizes === '512x512' && !i.purpose) && m.icons.some((i) => i.purpose === 'maskable')).toBe(true)
})
it('la página los enlaza, también para el iPhone', () => {
  for (const [, r] of pagina.matchAll(/<link rel="(?:manifest|apple-touch-icon|icon)"[^>]* href="\/([^"]+)"/g)) expect(fs.existsSync(path.join(WEB, 'public', r!))).toBe(true)
  expect(pagina).toContain('rel="manifest"'); expect(pagina).toContain('rel="apple-touch-icon"'); expect(medidas(publico('apple-touch-icon.png'))).toBe('180x180')
})
