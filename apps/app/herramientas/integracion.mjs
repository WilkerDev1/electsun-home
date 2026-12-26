/**
 * Recorre la app contra `pnpm demo` en marcha, como cliente, técnico y administrador, y avisa de errores de consola y de la API.
 *   node herramientas/integracion.mjs [carpeta de capturas]      (WEB=http://… para otra dirección)
 */
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { chromium } from 'playwright'

const web = process.env.WEB ?? 'http://127.0.0.1:8090', salida = process.argv[2] ?? `${homedir()}/Proyectos/electsun-home-material/capturas/integracion`
mkdirSync(salida, { recursive: true })
const pedir = async (ruta, o = {}) => (await fetch(`${web}/api${ruta}`, { ...o, headers: { 'content-type': 'application/json', ...o.headers } })).json()
const nav = await chromium.launch({ executablePath: `${homedir()}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] })
let fallos = 0

async function recorrer(rol, [width, height], paradas) {
  const { token } = await pedir('/sesion/demo', { method: 'POST', body: JSON.stringify({ rol }) })
  const sistemas = await pedir('/sistemas', { headers: { authorization: `Bearer ${token}` } })
  const visitas = rol === 'cliente' ? await pedir(`/sistemas/${sistemas[0].id}/visitas`, { headers: { authorization: `Bearer ${token}` } }) : await pedir('/visitas/pendientes', { headers: { authorization: `Bearer ${token}` } })
  const ctx = await nav.newContext({ viewport: { width, height }, deviceScaleFactor: width < 700 ? 2 : 1, isMobile: width < 700, hasTouch: width < 700, timezoneId: 'America/Santo_Domingo', locale: 'es-DO' })
  await ctx.addInitScript((t) => localStorage.setItem('electsun.sesion', t), token)
  const p = await ctx.newPage(), malas = []
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') malas.push(m.text().slice(0, 240)) })
  p.on('pageerror', (e) => malas.push(String(e).slice(0, 300)))
  p.on('response', (r) => { if (r.status() >= 400) malas.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`) })
  for (const [nombre, ruta] of paradas({ s: sistemas, v: visitas })) {
    await p.goto(web + ruta)
    await p.waitForSelector('[role=main]', { timeout: 12_000 }).catch(() => malas.push('sin [role=main]'))
    await p.waitForTimeout(1800)
    await p.screenshot({ path: `${salida}/${rol}-${nombre}-${width}.png` })
    const lineas = [...new Set(malas.splice(0))]
    fallos += lineas.length
    console.log(rol, width, nombre, ruta, lineas.length ? `\n   ${lineas.join('\n   ')}` : 'ok')
  }
  await ctx.close()
}
const cliente = ({ s, v }) => [['inicio', '/inicio'], ['energia', '/energia'], ['mes', '/energia?periodo=mes'], ['sistema', '/sistema'], ['salud', '/sistema/salud'], ['ayuda', '/ayuda'], ...(v[0] ? [['informe', `/sistema/visita/${(v.find((x) => x.estado === 'cerrada') ?? v[0]).id}`]] : []), ['equipo', `/sistema/equipo/${s[0].id}`]].slice(0, 7)
const campo = ({ s, v }) => [['visitas', '/visitas'], ['sistemas', '/clientes'], ...s.map((x, i) => [`ficha${i}`, `/clientes/${x.id}`]), ...v.slice(0, 2).map((x, i) => [`visita${i}`, `/visitas/${x.id}`]), ['nuevo', '/clientes/nuevo']]
await Promise.all([recorrer('cliente', [390, 844], cliente), recorrer('cliente', [1440, 900], cliente), recorrer('tecnico', [390, 844], campo), recorrer('administrador', [1440, 900], campo)])
await nav.close()
console.log(fallos ? `${fallos} avisos` : 'Todo bien')
process.exitCode = fallos ? 1 : 0
