/**
 * Capturas de la web exportada con el Chromium que ya está en ~/.cache/ms-playwright.
 *   node herramientas/capturas.mjs [salida] [filtro]      (filtro: expresión regular sobre el nombre)
 * Cada grupo de pantallas trae sus casos en herramientas/casos/<grupo>.mjs: export default (caso, { T, H }) => { … }
 * `rol` (cliente, tecnico, administrador) elige la sesión; `antes: async (pagina) => { … }` deja la pantalla como haga falta.
 */
import { mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { chromium } from 'playwright'
import { servir } from './servir.mjs'

const salida = process.argv[2] ?? `${homedir()}/Proyectos/electsun-home-material/capturas/diseno`
const filtro = new RegExp(process.argv[3] ?? '.')
const T = { movil: [390, 844], grande: [412, 915], corto: [360, 640], chico: [320, 568], acostado: [844, 390], acostado2: [800, 360], tableta: [768, 1024], tabletaH: [1024, 768], bajo: [1280, 720], portatil: [1440, 900], monitor: [1920, 1080], gigante: [2560, 1440] }
const H = { '0630': '06:30', '1200': '12:00', '1820': '18:20', '2200': '22:00' }
const casos = []
const caso = (nombre, tam, ruta, o = {}) => casos.push({ nombre, tam, ruta, ...o })
for (const t of Object.keys(T)) for (const [k, h] of Object.entries(H)) caso(`inicio-hibrido-${k}-${t}`, t, `/inicio?hora=${h}`)
const ESTADOS = [['apagon', '20:40'], ['apagon', '11:20'], ['falla', '12:00'], ['falla', '20:40'], ['sin_conexion', '15:00'], ['sin_monitoreo', '10:30'], ['sin_monitoreo', '21:00'], ['cargando', '09:00'], ['cargando', '21:00'], ['error', '16:00']]
for (const t of ['movil', 'corto', 'chico', 'acostado', 'portatil']) {
  for (const [s, k] of [['inyeccion', '1200'], ['inyeccion', '2200'], ['aislado', '0630'], ['aislado', '1200'], ['aislado', '2200']]) caso(`inicio-${s}-${k}-${t}`, t, `/inicio?hora=${H[k]}&sistema=${s}`)
  for (const [e, h] of ESTADOS) caso(`estado-${e}-${h.replace(':', '')}-${t}`, t, `/inicio?hora=${h}&estado=${e}`)
  for (const h of ['11:20', '20:40']) caso(`estado-apagado-${h.replace(':', '')}-${t}`, t, `/inicio?hora=${h}&estado=apagon&sistema=inyeccion`)
}
for (const t of ['movil', 'corto', 'acostado', 'portatil']) for (const [k, h] of Object.entries(H)) caso(`entrar-${k}-${t}`, t, `/entrar?hora=${h}`, { fuera: true })
for (const t of ['movil', 'portatil']) {
  for (const h of ['1200', '2200']) caso(`inicio-pie-${h}-${t}`, t, `/inicio?hora=${H[h]}`, { pie: true })
  caso(`muestrario-${t}`, t, '/muestrario?hora=12:00', { entera: true })
}
// Letra grande: lo mismo que subirla en el navegador o en el teléfono.
for (const l of [130, 200]) for (const [t, x] of [['movil', 'hora=12:00'], ['movil', 'hora=20:40&estado=falla'], ['corto', 'hora=20:40&estado=apagon'], ['portatil', 'hora=12:00']]) caso(`letra-${l}-${t}-${/estado=(\w+)/.exec(x)?.[1] ?? 'normal'}`, t, `/inicio?${x}`, { letra: l })
// Tocar una cifra acerca la casa.
for (const [t, h] of [['movil', '1200'], ['movil', '2200'], ['portatil', '1200']]) for (const c of ['Paneles', 'Casa', 'Batería', 'La calle']) caso(`cerca-${c.replace(/\W/g, '').toLowerCase()}-${h}-${t}`, t, `/inicio?hora=${H[h]}`, { tocar: c })

const grupos = new URL('./casos/', import.meta.url)
for (const f of readdirSync(grupos).filter((x) => x.endsWith('.mjs')).sort()) (await import(new URL(f, grupos).href)).default(caso, { T, H })

const elegidos = casos.filter((c) => filtro.test(c.nombre))
mkdirSync(salida, { recursive: true })
const web = process.env.WEB ? { url: process.env.WEB, cerrar() {} } : await servir()
const nav = await chromium.launch({ executablePath: `${homedir()}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] })
const cola = [...elegidos].filter((_, i) => i % (+process.env.DE || 1) === (+process.env.PARTE || 0))
const obrero = async () => {
  for (let c; (c = cola.shift());) {
    const [width, height] = T[c.tam], tacto = Math.min(width, height) < 1000 && width <= 1024
    const ctx = await nav.newContext({ viewport: { width, height }, deviceScaleFactor: tacto && !c.entera ? 2 : 1, hasTouch: tacto, isMobile: tacto, timezoneId: 'America/Santo_Domingo', locale: 'es-DO' })
    if (!c.fuera) await ctx.addInitScript((rol) => { localStorage.setItem('electsun.sesion', `demo-${rol}`); localStorage.setItem('electsun.casa', '{"escena":"casa","tipo":"hibrido"}') }, c.rol ?? 'cliente')
    if (c.letra) await ctx.addInitScript((l) => { const f = () => document.documentElement ? document.documentElement.style.setProperty('font-size', `${l}%`, 'important') : setTimeout(f, 0); f(); new MutationObserver(f).observe(document, { childList: true }) }, c.letra)
    const p = await ctx.newPage(), malas = []
    p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') malas.push(m.text().slice(0, 300)) }); p.on('pageerror', (e) => malas.push(String(e).slice(0, 300)))
    await p.goto(web.url + c.ruta)
    await p.waitForSelector('[role=main]', { timeout: 15000 }).catch(() => malas.push('sin [role=main]'))
    await p.waitForTimeout(c.espera ?? 1500)
    if (c.tocar) { await p.locator(`[role=button][aria-label^="${c.tocar}:"]`).click(); await p.waitForTimeout(1500) }
    if (c.antes) { await c.antes(p); await p.waitForTimeout(600) }
    if (c.pie) { await p.evaluate(() => { const m = [...document.querySelectorAll('[role=main]')].pop(); m.scrollTop = m.scrollHeight }); await p.waitForTimeout(500) }
    // El contenido vive en un ScrollView: para la página entera se agranda la ventana.
    // Chromium no pinta más de 16 384 px de una vez: lo largo va en varias capturas.
    if (c.entera) { const h = await p.evaluate(() => Math.max(...[...document.querySelectorAll('[role=main]')].map((x) => x.scrollHeight))); const alto = 8000; await p.setViewportSize({ width, height: alto }); await p.waitForTimeout(900)
      for (let i = 0; i * alto < h; i++) { await p.evaluate((y) => { [...document.querySelectorAll('[role=main]')].pop().scrollTop = y }, i * alto); await p.waitForTimeout(500); await p.screenshot({ path: `${salida}/${c.nombre}-${i + 1}.png` }) } }
    else await p.screenshot({ path: `${salida}/${c.nombre}.png` })
    console.log(c.nombre, malas.length ? '\n   ' + [...new Set(malas)].join('\n   ') : 'ok')
    await ctx.close()
  }
}
await Promise.all(Array.from({ length: 6 }, obrero))
await nav.close(); web.cerrar()
