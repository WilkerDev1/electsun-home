/**
 * Capturas de la web exportada con el Chromium que ya está en ~/.cache/ms-playwright.
 *   node herramientas/capturas.mjs [salida] [filtro]      (filtro: expresión regular sobre el nombre)
 */
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { chromium } from 'playwright'
import { servir } from './servir.mjs'

const salida = process.argv[2] ?? `${homedir()}/Proyectos/electsun-home-material/capturas/diseno`
const filtro = new RegExp(process.argv[3] ?? '.')
const T = { movil: [390, 844], grande: [412, 915], tableta: [768, 1024], portatil: [1440, 900], monitor: [1920, 1080] }
const H = { '0630': '06:30', '1200': '12:00', '1820': '18:20', '2200': '22:00' }
const casos = []
const caso = (nombre, tam, ruta, o = {}) => casos.push({ nombre, tam, ruta, ...o })
for (const t of Object.keys(T)) for (const [k, h] of Object.entries(H)) caso(`inicio-hibrido-${k}-${t}`, t, `/inicio?hora=${h}`)
for (const t of ['movil', 'portatil']) {
  for (const [s, k] of [['inyeccion', '1200'], ['inyeccion', '2200'], ['aislado', '1200'], ['aislado', '2200']]) caso(`inicio-${s}-${k}-${t}`, t, `/inicio?hora=${H[k]}&sistema=${s}`)
  for (const [e, h] of [['apagon', '20:40'], ['apagon', '11:20'], ['sin_conexion', '15:00'], ['sin_monitoreo', '10:30'], ['sin_monitoreo', '21:00'], ['cargando', '09:00'], ['cargando', '21:00'], ['error', '16:00']]) caso(`estado-${e}-${h.replace(':', '')}-${t}`, t, `/inicio?hora=${h}&estado=${e}`)
  for (const [k, h] of Object.entries(H)) caso(`entrar-${k}-${t}`, t, `/entrar?hora=${h}`, { fuera: true })
  if (t === 'movil') for (const h of ['1200', '2200']) caso(`inicio-pie-${h}-${t}`, t, `/inicio?hora=${H[h]}`, { pie: true })
  caso(`muestrario-${t}`, t, '/muestrario?hora=12:00', { entera: true })
}

const elegidos = casos.filter((c) => filtro.test(c.nombre))
mkdirSync(salida, { recursive: true })
const web = process.env.WEB ? { url: process.env.WEB, cerrar() {} } : await servir()
const nav = await chromium.launch({ executablePath: `${homedir()}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] })
const cola = [...elegidos]
const obrero = async () => {
  for (let c; (c = cola.shift());) {
    const [width, height] = T[c.tam], tacto = width < 1000
    const ctx = await nav.newContext({ viewport: { width, height }, deviceScaleFactor: tacto && !c.entera ? 2 : 1, hasTouch: tacto, isMobile: tacto, timezoneId: 'America/Santo_Domingo', locale: 'es-DO' })
    if (!c.fuera) await ctx.addInitScript(() => { localStorage.setItem('electsun.sesion', 'demo-cliente'); localStorage.setItem('electsun.casa', '{"escena":"casa","tipo":"hibrido"}') })
    const p = await ctx.newPage(), malas = []
    p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') malas.push(m.text().slice(0, 300)) }); p.on('pageerror', (e) => malas.push(String(e).slice(0, 300)))
    await p.goto(web.url + c.ruta)
    await p.waitForSelector('[role=main]', { timeout: 15000 }).catch(() => malas.push('sin [role=main]'))
    await p.waitForTimeout(c.espera ?? 1500)
    if (c.pie) { await p.evaluate(() => { const m = [...document.querySelectorAll('[role=main]')].pop(); m.scrollTop = m.scrollHeight }); await p.waitForTimeout(500) }
    // El contenido vive en un ScrollView: para la página entera se agranda la ventana.
    if (c.entera) { const h = await p.evaluate(() => Math.max(...[...document.querySelectorAll('[role=main]')].map((x) => x.scrollHeight))); await p.setViewportSize({ width, height: Math.max(height, h) }); await p.waitForTimeout(900) }
    await p.screenshot({ path: `${salida}/${c.nombre}.png` })
    console.log(c.nombre, malas.length ? '\n   ' + [...new Set(malas)].join('\n   ') : 'ok')
    await ctx.close()
  }
}
await Promise.all(Array.from({ length: 5 }, obrero))
await nav.close(); web.cerrar()
