/** Lo que se publica de la app de Android. Que la app lo acepte lo prueba Rust con `apps/movil/nucleo/tests/firmado`. */
import { createHash, createPublicKey, verify } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { leerClave, nuevaClave, numeroNuevo, publicaApk, publicaPantallas, RAIZ, type Clave } from './movil-publica.ts'

let d: string, publica: string, clave: Clave
beforeAll(() => { d = mkdtempSync(join(tmpdir(), 'movil-')); publica = nuevaClave(join(d, 'k')); clave = leerClave(join(d, 'k')); mkdirSync(join(d, 'dist')); writeFileSync(join(d, 'dist/index.html'), 'hola') })
afterAll(() => rmSync(d, { recursive: true, force: true }))

/** La firma, comprobada con la clave pública tal como va en el binario. */
function vale(ruta: string): boolean {
  const p = Buffer.from(publica, 'base64'), L = readFileSync(`${ruta}.minisig`, 'utf8').split('\n'), f = Buffer.from(L[1]!, 'base64'), comentario = L[2]!.slice('trusted comment: '.length)
  const k = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), p.subarray(10)]), format: 'der', type: 'spki' })
  return f.toString('latin1', 0, 2) === 'ED' && f.subarray(2, 10).equals(p.subarray(2, 10)) && verify(null, createHash('blake2b512').update(readFileSync(ruta)).digest(), k, f.subarray(10))
    && verify(null, Buffer.concat([f.subarray(10), Buffer.from(comentario)]), k, Buffer.from(L[3]!, 'base64'))
}
const pon = (ahora: number) => publicaPantallas({ dist: join(d, 'dist'), salida: join(d, 'out'), canal: 'pruebas', clave, version: 'x', ahora })

it('firma el manifiesto, el número solo sube aunque el reloj vaya atrás y guarda dos paquetes', () => {
  const a = pon(1000), b = pon(500), c = pon(2000), ruta = join(d, 'out/pruebas-pantallas.json')
  expect([a.numero, b.numero, c.numero]).toEqual([1000, 1001, 2000])
  expect(vale(ruta)).toBe(true)
  expect(JSON.parse(readFileSync(ruta, 'utf8'))).toEqual(c)
  expect(c.sha256).toBe(createHash('sha256').update(readFileSync(join(d, 'out', c.archivo))).digest('hex'))
  expect(readdirSync(join(d, 'out')).filter((f) => f.endsWith('.gz')).sort()).toEqual([b.archivo, c.archivo].sort())
  writeFileSync(ruta, readFileSync(ruta, 'utf8').replace('2000', '2001'))
  expect(vale(ruta)).toBe(false)
  expect(numeroNuevo(7, 3)).toBe(8)
})
it('la clave vive fuera del repositorio, solo la lee su dueño y no se pisa', () => {
  expect(() => nuevaClave(join(RAIZ, 'apps/movil/k'))).toThrow(/fuera del repositorio/)
  expect(() => leerClave(join(RAIZ, 'package.json'))).toThrow(/fuera del repositorio/)
  expect(() => nuevaClave(join(d, 'k'))).toThrow(/no se pisa/)
  expect(statSync(join(d, 'k')).mode & 0o777).toBe(0o600)
})
it('un APK por arquitectura, todos de la misma versión y siempre más nuevo que el publicado', () => {
  writeFileSync(join(d, 'a.apk'), 'a'); writeFileSync(join(d, 'b.apk'), 'b')
  const con = (codigo: number, otro = codigo) => publicaApk({ apks: [join(d, 'a.apk'), join(d, 'b.apk')], salida: join(d, 'out'), canal: 'pruebas', clave, mira: (r) => (r.endsWith('a.apk') ? { versionCode: codigo, version: '0.1.1', abi: 'arm64-v8a' } : { versionCode: otro, version: '0.1.1', abi: 'x86_64' }) })
  expect(() => con(1001, 1002)).toThrow(/misma versión/)
  expect(Object.keys(con(1001).apks)).toEqual(['arm64-v8a', 'x86_64'])
  expect(vale(join(d, 'out/pruebas-apk.json'))).toBe(true)
  expect(() => con(1001)).toThrow(/no sube/)
})
