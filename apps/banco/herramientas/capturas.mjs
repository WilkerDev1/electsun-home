// Capturas de la app contra su servidor ya en marcha: `node apps/banco/herramientas/capturas.mjs <dirección> <carpeta> [filtro]`. De día, de noche y estrecha.
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { mkdirSync } from 'node:fs'

const { chromium } = createRequire(new URL('../../consola/package.json', import.meta.url))('playwright')
const [url = 'http://127.0.0.1:8471', salida = 'capturas-banco', filtro = ''] = process.argv.slice(2)
const VISTAS = {
  links: '#/links', anadir: '#/links', conexion: '#/links/casa-hibrida/conexion', inversor: '#/links/casa-hibrida/inversor', cable: '#/links/casa-hibrida/cable', registro: '#/links/casa-hibrida/registro', pruebas: '#/links/casa-hibrida/pruebas',
  version: '#/links/casa-hibrida/version', protocolos: '#/protocolos', 'protocolo-weco': '#/protocolos/weco-xts', 'protocolo-senergy': '#/protocolos/senergy', plantas: '#/plantas/casa-hibrida',
}
const TAMANOS = { dia: [1280, 840, 'light'], noche: [1280, 840, 'dark'], estrecha: [420, 860, 'light'] }
mkdirSync(salida, { recursive: true })
const nav = await chromium.launch({ executablePath: process.env.NAVEGADOR ?? `${homedir()}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell` })
let malas = 0
await Promise.all(Object.entries(TAMANOS).map(async ([t, [width, height, colorScheme]]) => {
  const ctx = await nav.newContext({ viewport: { width, height }, colorScheme, locale: 'es-DO', timezoneId: 'America/Santo_Domingo' })
  for (const [nombre, ruta] of Object.entries(VISTAS)) {
    if (!`${nombre}-${t}`.includes(filtro)) continue
    const p = await ctx.newPage(), dicho = []
    p.on('console', (m) => { if (m.type() === 'error') dicho.push(m.text()) }); p.on('pageerror', (e) => dicho.push(String(e)))
    await p.goto(`${url}/links.html${ruta}`)
    await p.waitForTimeout(nombre === 'cable' || nombre === 'plantas' ? 6000 : 1500)
    if (nombre === 'anadir') { await p.getByRole('button', { name: 'Añadir' }).click(); await p.waitForTimeout(300) }
    // Nada se sale por un lado.
    const ancho = await p.evaluate(() => Math.max(0, ...[document.documentElement, ...document.querySelectorAll('.hoja-app')].map((e) => e.scrollWidth - e.clientWidth)))
    if (ancho > 0) dicho.push(`se sale ${ancho} px por un lado`)
    await p.screenshot({ path: `${salida}/${nombre}-${t}.png` })
    if (dicho.length) { malas++; console.log(`${nombre}-${t}:`, dicho.join(' | ')) }
    await p.close()
  }
}))
await nav.close()
console.log(malas ? `${malas} con pegas` : 'Todas bien')
