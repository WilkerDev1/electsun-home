/** Con `pnpm demo` en marcha: corta la luz en la planta emulada y mide cuánto tarda en decirlo la app que ya está abierta. */
import { homedir } from 'node:os'
import { chromium } from 'playwright'
const web = process.env.WEB ?? 'http://127.0.0.1:8090', salida = process.argv[2] ?? `${homedir()}/Proyectos/electsun-home-material/capturas/integracion`
const pedir = async (ruta, token, cuerpo) => { const r = await fetch(`${web}/api${ruta}`, { method: cuerpo ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, ...(cuerpo && { body: JSON.stringify(cuerpo) }) }); if (!r.ok) throw new Error(`${ruta}: ${r.status} ${await r.text()}`); return r.json() }
const admin = (await pedir('/sesion/demo', null, { rol: 'administrador' })).token, cliente = (await pedir('/sesion/demo', null, { rol: 'cliente' })).token
const [s] = await pedir('/sistemas', cliente)
const nav = await chromium.launch({ executablePath: `${homedir()}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] })
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Santo_Domingo', locale: 'es-DO' })
await ctx.addInitScript((t) => localStorage.setItem('electsun.sesion', t), cliente)
const p = await ctx.newPage()
const frase = () => p.locator('[role=main] [role=heading], [role=main] h1').first().innerText()
const esperar = async (re, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (re.test((await frase().catch(() => '')).replace(/\s+/g, ' '))) return (Date.now() - t0) / 1000; await p.waitForTimeout(200) } return null }
await p.goto(`${web}/inicio`); await p.waitForSelector('[role=main]'); await p.waitForTimeout(2500)
console.log('antes:', (await frase()).replace(/\s+/g, ' '))
await p.screenshot({ path: `${salida}/apagon-1-antes.png` })
try {
  await pedir(`/sistemas/${s.id}/emulador`, admin, { redPresente: false })
  const t = await esperar(/Se fue la luz/, 40_000)
  await p.waitForTimeout(1500); await p.screenshot({ path: `${salida}/apagon-2-sin-luz.png` })
  console.log('apagón:', t === null ? 'NO SE ENTERÓ' : `${t.toFixed(1)} s`, '·', (await frase()).replace(/\s+/g, ' '))
} finally { await pedir(`/sistemas/${s.id}/emulador`, admin, { redPresente: true }) }
const v = await esperar(/^(?!.*Se fue la luz)/, 40_000)
await p.waitForTimeout(1500); await p.screenshot({ path: `${salida}/apagon-3-volvio.png` })
console.log('volvió:', v === null ? 'NO SE ENTERÓ' : `${v.toFixed(1)} s`, '·', (await frase()).replace(/\s+/g, ' '))
await nav.close()
