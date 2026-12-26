import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
// @ts-expect-error Es una herramienta en JavaScript.
import { pagina } from '../herramientas/arranque.mjs'
import { leerEnlace } from '../src/enlace.ts'

it('la página de arranque está al día con los tokens, las fuentes y el logo', () => {
  // Node y Vitest quitan los tipos de forma distinta: se comparan sin espacios.
  const limpia = (x: string) => x.replace(/\s+/g, '').replace(/;/g, ''), sinFuncion = (x: string) => limpia(x).replace(/functionposicionSol.*?varmodo/, '')
  expect(sinFuncion(pagina() as string)).toBe(sinFuncion(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')))
})
it('el código QR del Link se entiende, y lo ajeno no', () => {
  expect(leerEnlace('https://casa.example/vincular?l=EL-DEMO-0002&c=123456')).toMatchObject({ linkId: 'EL-DEMO-0002', codigo: '123456' })
  expect(leerEnlace('https://otra.example/')).toBeNull(); expect(leerEnlace('hola')).toBeNull()
})
