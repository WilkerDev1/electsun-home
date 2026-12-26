// Un emulador propio y un Chromium para probar la consola, sin tocar los puertos ni los datos de `pnpm demo`.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as dormir } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, devices } from 'playwright'

export const PUERTO = Number(process.env.PRUEBA_PUERTO ?? 8191)
export const URL_ = `http://127.0.0.1:${PUERTO}`
export { dormir }

/** `antes(datos)`: lo que haya que dejar en su carpeta antes de arrancar. */
export async function emulador(env = {}, antes, puerto = PUERTO) {
  const datos = mkdtempSync(join(tmpdir(), 'consola-'))
  antes?.(datos)
  const p = spawn(process.execPath, ['--max-semi-space-size=2', '--max-old-space-size=64', 'src/index.ts'], { cwd: fileURLToPath(new URL('../../emulador/', import.meta.url)), env: { ...process.env, EMULADOR_PUERTO: String(puerto), DATOS_DIR: datos, LINK_REAL_URL: '0', EMULADOR_VENTANAS: '', EMULADOR_SALIDAS: '', ...env }, stdio: ['ignore', 'ignore', 'inherit'] })
  const cerrar = async () => { if (p.exitCode === null) { const fin = new Promise((ok) => p.once('exit', ok)); p.kill('SIGTERM'); await fin } rmSync(datos, { recursive: true, force: true }) }
  for (let i = 0; ; i++) {
    if (await fetch(`http://127.0.0.1:${puerto}/plantas`).then((r) => r.ok, () => false)) break
    if (i > 100 || p.exitCode !== null) { await cerrar(); throw new Error('El emulador de prueba no arrancó') }
    await dormir(200)
  }
  return { pid: p.pid, datos, cerrar }
}
export const mandar = async (planta, x) => { const r = await fetch(`${URL_}/plantas/${planta}`, { method: 'POST', body: JSON.stringify(x) }); if (!r.ok) throw new Error(`${r.status} ${await r.text()}`) }
export const preguntar = (planta, activo) => fetch(`${URL_}/plantas/${planta}/lector`, { method: 'POST', body: JSON.stringify({ activo }) })
export const detalle = async (planta) => (await fetch(`${URL_}/plantas/${planta}/detalle`)).json()

export const navegador = () => chromium.launch({ executablePath: `${homedir()}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] })
export const TAMANOS = { portatil: [1440, 900], monitor: [1920, 1080], tableta: [1024, 768], pie: [768, 1024], movil: [390, 844], grande: [430, 932], chico: [360, 640], acostado: [844, 390] }
/** Un teléfono de verdad: su densidad, su dedo y su navegador. */
export const TELEFONO = (({ defaultBrowserType: _, ...d }) => d)(devices['Pixel 7'])
/** `reloj`: la hora que cree tener el navegador, en ms; sigue andando. */
export async function pagina(nav, tam, planta, { url = URL_, letra, reloj, ...o } = {}) {
  const [width, height] = TAMANOS[tam] ?? [412, 839], tacto = width <= 1024
  const ctx = await nav.newContext({ viewport: { width, height }, deviceScaleFactor: tacto ? 2 : 1, hasTouch: tacto, isMobile: tacto, timezoneId: 'America/Santo_Domingo', locale: 'es-DO', ...(tam === 'telefono' && TELEFONO), ...o })
  await ctx.addInitScript(() => localStorage.setItem('consola.arrastro', '1'))
  const p = await ctx.newPage(), malas = []
  if (reloj) await p.clock.setSystemTime(reloj)
  // La letra grande se pide como lo hace la gente: en los ajustes del navegador.
  if (letra) await (await ctx.newCDPSession(p)).send('Page.setFontSizes', { fontSizes: { standard: Math.round(16 * letra), fixed: Math.round(13 * letra) } })
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') malas.push(m.text().trim().slice(0, 400)) }); p.on('pageerror', (e) => malas.push(String(e.stack ?? e).slice(0, 900)))
  await p.goto(`${url}/?planta=${planta}`)
  await p.waitForSelector('.sala', { timeout: 20000 }).catch(() => malas.push('la sala no llegó a verse'))
  return { p, ctx, malas }
}
