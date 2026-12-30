/** Los enlaces que abren la app de Android: la lista del manifiesto frente a las direcciones que entiende la web, y por qué no vale una. */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { comoDireccion } from '../src/entrada/llegada.ts'
import { tomaCodigo } from '../src/fuentes/real/acceso.ts'
import { tomaReloj } from '../src/fuentes/real/relojes.ts'
import { tomaVinculo } from '../src/fuentes/real/vinculo.ts'
import { verDe } from '../src/fuentes/motor.ts'
import { RUTAS } from '../src/ui/Navegacion'

const LISTA = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../movil/enlaces.json'), 'utf8')) as string[]
const nada = { replaceState: () => {} }

describe('los enlaces de la app', () => {
  it('la lista es la de las pantallas de los tres papeles, el inicio, vincular, el reloj y la clave', () => {
    // La ficha es `/sistemas/<id>`, que el cliente no tiene en su menú. `/como/…` se deja fuera a propósito: es mirar como otro, no una pantalla que se manda. `misavisos` tampoco: son los ajustes de uno.
    expect([...LISTA].sort()).toEqual([...new Set(['', 'vincular', 'reloj', 'acceso', 'sistemas', ...Object.values(RUTAS).flat().filter((r) => r !== 'misavisos')])].sort())
  })
  it('el manifiesto que va a git tiene exactamente esos caminos, sin servidor escrito y sin esquema propio', () => {
    const m = fs.readFileSync(path.resolve(import.meta.dirname, '../../movil/src-tauri/gen/android/app/src/main/AndroidManifest.xml'), 'utf8')
    const f = m.slice(m.indexOf('<intent-filter android:autoVerify="true">'), m.lastIndexOf('<!-- ELECTSUN_ENLACES'))
    expect([...f.matchAll(/android:path="([^"]*)"/g)].map((x) => x[1])).toEqual(LISTA.map((p) => `/${p}`))
    expect([...f.matchAll(/android:pathPrefix="([^"]*)"/g)].map((x) => x[1])).toEqual(LISTA.filter(Boolean).map((p) => `/${p}/`))
    expect([...f.matchAll(/android:(scheme|host)="([^"]*)"/g)].map((x) => x[2])).toEqual(['${enlaceEsquema}', '${enlaceHost}'])
  })
  it('cada una lleva a su pantalla', () => {
    for (const p of LISTA.filter((q) => !['', 'sistemas', 'vincular', 'reloj', 'acceso'].includes(q))) expect(verDe(comoDireccion(`/${p}/x`)), p).toEqual({ id: p, de: 'x', eq: undefined })
    expect(verDe(comoDireccion('/sistemas/a/b'))).toEqual({ id: 'sistema', de: 'a', eq: 'b' })
    expect(verDe(comoDireccion('/'))).toEqual({ id: 'inicio' })
  })
  it('vincular y la clave se leen igual que al abrir la web', () => {
    expect(tomaVinculo(comoDireccion('/vincular?l=EL-AAAA-BBBB#c=123456'), nada)).toEqual({ linkId: 'EL-AAAA-BBBB', codigo: '123456', por: 'qr' })
    expect(tomaCodigo(comoDireccion('/acceso?c=abc'), nada)).toEqual({ es: true, codigo: 'abc' })
    expect(tomaReloj(comoDireccion('/reloj?c=123456'), nada)).toEqual({ codigo: '123456' })
    expect(tomaReloj(comoDireccion('/reloj?c=12'), nada)).toEqual({})
    expect(tomaReloj(comoDireccion('/sistemas?c=123456'), nada)).toBeNull()
  })
  it('lo que no sea pantalla de ese papel se dice', async () => {
    const { malEnlace } = await import('../src/entrada/llegada.ts')
    expect(malEnlace({ id: 'cobros' }, 'cliente')).toBe('Esa página no existe')
    expect(malEnlace({ id: 'cobros' }, 'admin')).toBeNull()
    expect(malEnlace({ id: 'sistema', de: 'no-es-mio' }, 'cliente')).toBe('Ese sistema no está en tu lista')
  })
})
