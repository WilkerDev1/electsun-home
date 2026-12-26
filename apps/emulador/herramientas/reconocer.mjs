// Pone un Electsun Link de verdad a leer cada sitio, pasa por todas sus combinaciones y comprueba que las reconoce solo.
//   node apps/emulador/herramientas/reconocer.mjs [puerto]     (usa ese puerto y los seis siguientes; carpeta temporal propia)
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = fileURLToPath(new URL('../../../', import.meta.url))
const P = Number(process.argv[2] ?? 8191), URL_E = `http://127.0.0.1:${P}`
const datos = mkdtempSync(join(tmpdir(), 'reconocer-'))
const nodeLink = join(RAIZ, 'apps/link/node_modules/.bin/node')
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms))
const hijos = []
const lanzar = (exe, args, env) => { const h = spawn(exe, args, { cwd: RAIZ, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'] }); h.stdout.on('data', (d) => process.env.VER && process.stdout.write(d)); hijos.push(h); return h }
const lee = (u) => fetch(u).then((r) => (r.ok ? r.json() : null), () => null)
const manda = (n, x) => fetch(`${URL_E}/plantas/${n}`, { method: 'POST', body: JSON.stringify(x) }).then((r) => r.json())
let mal = 0
try {
  const t0 = Date.now()
  lanzar(process.execPath, ['apps/emulador/src/index.ts'], { EMULADOR_PUERTO: String(P), DATOS_DIR: datos, EMULADOR_VENTANAS: String(P + 1), LINK_REAL_URL: '0' })
  let l
  while (!(l = await lee(`${URL_E}/lugares`))) { if (Date.now() - t0 > 90_000) throw new Error('El emulador no arrancó'); await espera(300) }
  console.log(`Emulador en marcha en ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  const { lugares } = l
  const plantas = await lee(`${URL_E}/plantas`)
  lugares.forEach((x, i) => lanzar(existsSync(nodeLink) ? nodeLink : process.execPath, ['apps/link/src/index.ts', '--origen', 'emulado', '--puerto', plantas.find((p) => p.nombre === x.nombre).puerto, '--ventana', String(P + 1 + i), '--ritmo', '2'],
    { DATOS_DIR: join(datos, x.nombre), MQTT_URL: 'mqtt://127.0.0.1:9', CLAVE_ALTA: '', API_URL: 'http://127.0.0.1:9' }))
  await Promise.all(lugares.map(async ({ nombre, combinaciones }, i) => {
    for (const c of combinaciones) {
      const inicio = Date.now()
      await manda(nombre, { combinacion: c.id })
      let v, d
      for (;;) {
        v = await lee(`http://127.0.0.1:${P + 1 + i}/estado`)
        d = await lee(`${URL_E}/plantas/${nombre}/detalle`)
        if (!d.cambiandoA && d.combinacion === c.id && v?.fase === 'leyendo' && v.equipo?.perfil === c.perfil && v.ultima && Date.parse(v.ultima.ts) > inicio) break
        if (Date.now() - inicio > 100_000) break
        await espera(250)
      }
      const bien = v?.equipo?.perfil === c.perfil && v.fase === 'leyendo' && d.puerto.cuentas.escrituras === 0
      if (!bien) mal++
      console.log(`${bien ? '✓' : '✗'} ${nombre.padEnd(15)} ${c.inversor.nombre.padEnd(24)} ${String(v?.equipo?.perfil ?? v?.fase).padEnd(15)} ${v?.equipo?.puerto?.baudios} ID ${v?.equipo?.puerto?.idModbus} (puesto en ${d.puerto.idModbus})  ${Object.keys(v?.valores ?? {}).length} lecturas, ${v?.ultima?.fallidas.length} fallidas  ${((Date.now() - inicio) / 1000).toFixed(0)} s`)
    }
  }))
} finally {
  const fin = hijos.map((h) => new Promise((ok) => h.once('exit', ok)))
  for (const h of hijos.reverse()) h.kill('SIGTERM')
  await Promise.all(fin)
  rmSync(datos, { recursive: true, force: true })
}
process.exit(mal ? 1 : 0)
