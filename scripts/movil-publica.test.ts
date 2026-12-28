/** Lo que se publica de la app de Android. Que la app lo acepte lo prueba Rust con `apps/movil/nucleo/tests/firmado`. */
import { execFileSync } from 'node:child_process'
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
  expect(c).toMatchObject(JSON.parse(readFileSync(ruta, 'utf8')))
  expect(c.sha256).toBe(createHash('sha256').update(readFileSync(join(d, 'out', c.archivo))).digest('hex'))
  expect(readdirSync(join(d, 'out')).filter((f) => f.endsWith('.gz')).sort()).toEqual([b.archivo, c.archivo].sort())
  writeFileSync(ruta, readFileSync(ruta, 'utf8').replace('2000', '2001'))
  expect(vale(ruta)).toBe(false)
  expect(numeroNuevo(7, 3)).toBe(8)
})
it('cada capa tiene su manifiesto y sus paquetes; el nombre sin número es el de la 2', () => {
  const salida = join(d, 'capas'), con = (capa: number, ahora: number) => publicaPantallas({ dist: join(d, 'dist'), salida, canal: 'pruebas', clave, version: 'x', ahora, capa })
  const lee = (n: string) => JSON.parse(readFileSync(join(salida, n), 'utf8')) as { numero: number; capa: number; archivo: string }
  con(2, 10); const dos = con(2, 20)
  expect(lee('pruebas-pantallas.json')).toEqual(lee('pruebas-pantallas-2.json'))
  // Varias de la nueva: a la 2 no se le toca ni el manifiesto ni el paquete.
  con(3, 30); con(3, 40); const tres = con(3, 50)
  expect([lee('pruebas-pantallas.json'), lee('pruebas-pantallas-2.json'), lee('pruebas-pantallas-3.json')].map((m) => [m.capa, m.numero])).toEqual([[2, 20], [2, 20], [3, 50]])
  expect(readdirSync(salida).filter((f) => f.endsWith('.gz')).sort()).toEqual([dos.archivo, 'pantallas-pruebas-40.tar.gz', tres.archivo])
  for (const n of ['pruebas-pantallas.json', 'pruebas-pantallas-2.json', 'pruebas-pantallas-3.json']) expect(vale(join(salida, n))).toBe(true)
  // Y otra de la 2, aunque la 3 vaya por delante.
  con(2, 60); expect([lee('pruebas-pantallas.json').numero, lee('pruebas-pantallas-3.json').numero]).toEqual([60, 50])
  expect(readdirSync(salida)).toContain(tres.archivo)
  // En el mismo segundo, o con el reloj atrás, no comparten paquete: cada manifiesto sigue diciendo la huella del suyo.
  con(3, 60); con(2, 5)
  for (const n of ['pruebas-pantallas-2.json', 'pruebas-pantallas-3.json']) { const m = lee(n) as unknown as { archivo: string; sha256: string }; expect(createHash('sha256').update(readFileSync(join(salida, m.archivo))).digest('hex')).toBe(m.sha256) }
  expect([lee('pruebas-pantallas-3.json').numero, lee('pruebas-pantallas-2.json').numero]).toEqual([61, 62])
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
it('a quien ya tiene los dibujos solo le van los que cambian', () => {
  const dist = join(d, 'dist2'), salida = join(d, 'out2'), sha = (t: string | Buffer) => createHash('sha256').update(t).digest('hex')
  const arma = (dibujos: Record<string, string>) => {
    rmSync(dist, { recursive: true, force: true }); mkdirSync(join(dist, 'escenas/casa'), { recursive: true }); writeFileSync(join(dist, 'index.html'), 'hola')
    for (const [f, t] of Object.entries(dibujos)) writeFileSync(join(dist, 'escenas', f), t)
    writeFileSync(join(dist, 'escenas.json'), JSON.stringify(Object.fromEntries(Object.entries(dibujos).map(([f, t]) => [f, sha(t)]))))
  }
  const lleva = (archivo: string) => execFileSync('tar', ['-tzf', join(salida, archivo)], { encoding: 'utf8' }).split('\n').filter((f) => f && !f.endsWith('/')).sort()
  const pantallas = (ahora: number) => publicaPantallas({ dist, salida, canal: 'pruebas', clave, version: 'x', ahora })
  const apk = (codigo: number) => publicaApk({ apks: [join(d, 'a.apk')], salida, canal: 'pruebas', clave, escenas: join(dist, 'escenas.json'), mira: () => ({ versionCode: codigo, version: `0.${codigo}.0`, abi: 'arm64-v8a' }) })

  // Sin ningún APK publicado, solo el entero. La lista de dibujos no viaja.
  arma({ 'casa/dia.webp': 'dia', 'casa/noche.webp': 'noche' })
  const sin = pantallas(1)
  expect(sin).not.toHaveProperty('ligeros')
  expect(lleva(sin.archivo)).toEqual(['./escenas/casa/dia.webp', './escenas/casa/noche.webp', './index.html'])

  apk(1)
  const base = sha(readFileSync(join(dist, 'escenas.json'), 'utf8'))
  arma({ 'casa/dia.webp': 'dia', 'casa/noche.webp': 'otra noche', 'casa/lluvia.webp': 'lluvia' })
  const m = pantallas(2), l = m.ligeros![0]!
  expect(l.base).toBe(base)
  expect(lleva(m.archivo)).toHaveLength(4)
  expect(lleva(l.archivo)).toEqual(['./escenas/casa/lluvia.webp', './escenas/casa/noche.webp', './index.html'])
  expect(l.sha256).toBe(sha(readFileSync(join(salida, l.archivo))))
  expect(m).toMatchObject(JSON.parse(readFileSync(join(salida, 'pruebas-pantallas.json'), 'utf8')))
  expect(vale(join(salida, 'pruebas-pantallas.json'))).toBe(true)

  // Un ligero por APK, y se van juntos con su paquete.
  apk(2); pantallas(3); const ultimo = pantallas(4)
  expect(ultimo.ligeros!.map((x) => lleva(x.archivo).length).sort()).toEqual([1, 3])
  expect(readdirSync(salida).filter((f) => f.endsWith('.gz')).map((f) => /-(\d+)[-.]/.exec(f)![1]).sort()).toEqual(['3', '3', '3', '4', '4', '4'])
})
