/**
 * Graba respuestas de la demostración para las pruebas de los adaptadores. Solo vale la demostración: sus clientes son inventados.
 *
 *   CLAVE=… node herramientas/grabar.mjs http://127.0.0.1:8150 [falla]
 *
 * Quita lo que es de la máquina donde se grabó: rutas, direcciones de red y nombres de equipo.
 */
import fs from 'node:fs'
import path from 'node:path'
const A = `${process.argv[2] ?? 'http://127.0.0.1:8150'}/api`, DIR = path.resolve(import.meta.dirname, '../pruebas/respuestas')
const { token } = await fetch(`${A}/sesion`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ correo: process.env.CORREO ?? 'tecnico@demo.electsun.test', clave: process.env.CLAVE }) }).then((r) => r.json())
if (!token) throw new Error('No se pudo entrar')
const pide = async (r) => { const x = await fetch(A + r, { headers: { authorization: `Bearer ${token}` } }); if (!x.ok) throw new Error(`${r}: ${x.status}`); return x.json() }
const DE_AQUI = new Set(['puerto', 'ip', 'maquina', 'host', 'red']), limpia = (v, k) => (Array.isArray(v) ? v.map((x) => limpia(x)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([q, x]) => [q, limpia(x, q)])) : typeof v === 'string' && DE_AQUI.has(k) ? 'grabado' : v)
const guarda = async (n, r) => fs.writeFileSync(path.join(DIR, `${n}.json`), JSON.stringify(limpia(await pide(r))) + '\n')
fs.mkdirSync(DIR, { recursive: true })
const F = await pide('/flota'), id = (n) => F.sistemas.find((s) => s.nombre.includes(n)).id
if (process.argv[3] !== 'falla') await guarda('flota', '/flota')
// Con «falla» solo se graba la ficha de Villa Naco mientras el emulador tiene un string caído.
if (process.argv[3] === 'falla') { await guarda('naco-falla-ficha', `/sistemas/${id('Naco')}/ficha`); process.exit(0) }
for (const [k, n] of [['naco', 'Naco'], ['haina', 'Haina'], ['maestros', 'Maestros'], ['bavaro', 'Bávaro'], ['gazcue', 'Gazcue']]) {
  await guarda(`${k}-ficha`, `/sistemas/${id(n)}/ficha`)
  if (k === 'naco' || k === 'haina') { await guarda(`${k}-historia`, `/sistemas/${id(n)}/historia?periodo=dia`); await guarda(`${k}-historial`, `/sistemas/${id(n)}/historial?porPagina=30`); await guarda(`${k}-fotos`, `/sistemas/${id(n)}/fotos?porPagina=40`); await guarda(`${k}-strings`, `/sistemas/${id(n)}/strings?periodo=mes`) }
}
console.log(fs.readdirSync(DIR).map((f) => `${f} ${(fs.statSync(path.join(DIR, f)).size / 1024).toFixed(0)} kB`).join('\n'))
