/**
 * Capturas de la consola con un emulador propio: node herramientas/capturas.mjs [filtro] [salida]
 * Cada caso deja la planta como hace falta por la misma API que usan los mandos.
 */
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dormir, emulador, mandar, navegador, pagina, preguntar } from './comun.mjs'

const filtro = new RegExp(process.argv[2] ?? '.'), salida = process.argv[3] ?? `${homedir()}/Proyectos/electsun-home-material/capturas/consola`
const dia = new Date(Date.now() + 86_400_000 - 4 * 3_600_000).toISOString().slice(0, 10), a = (h) => `${dia}T${h}:00-04:00`.replace(/-04:00$/, '') // mañana, hora de Santo Domingo
const ts = (h) => new Date(Date.parse(`${a(h)}Z`) + 4 * 3_600_000).toISOString()
const LIMPIO = { fallas: [], nubes: 0.1, redPresente: true, pausado: false, velocidad: 1, aparatos: Object.fromEntries(['siempre', 'nevera', 'aires', 'bomba', 'cocina', 'calentador', 'plancha', 'lavadora', 'television', 'luces', 'abanicos'].map((k) => [k, null])) }
const MOMENTOS = {
  dia: ['casa-hibrida', { hora: ts('11:20') }], tarde: ['casa-hibrida', { hora: ts('17:52') }], noche: ['casa-hibrida', { hora: ts('21:40') }],
  reposo: ['casa-hibrida', { hora: ts('04:40') }], dormido: ['casa-inyeccion', { hora: ts('22:10') }],
  apagon: ['casa-hibrida', { hora: ts('20:15') }, { redPresente: false }], falla: ['casa-hibrida', { hora: ts('10:40') }, { fallas: ['string_caido', 'panel_sucio'] }], nublado: ['casa-deye', { hora: ts('14:10'), nubes: 0.85 }],
  inyeccion: ['casa-inyeccion', { hora: ts('12:30') }], oscuras: ['casa-inyeccion', { hora: ts('13:00') }, { redPresente: false }], fuga: ['casa-deye', { hora: ts('12:00') }, { fallas: ['aislamiento'] }],
}
const casos = []
for (const t of ['portatil', 'monitor', 'tableta', 'pie', 'movil', 'acostado']) for (const m of Object.keys(MOMENTOS)) casos.push({ nombre: `${m}-${t}`, t, m })
const tocar = (s) => async (p) => { await p.locator(s).click(); await dormir(1300) }
for (const t of ['portatil', 'movil', 'tableta', 'acostado']) {
  casos.push({ nombre: `ficha-string-${t}`, t, m: 'tarde', antes: tocar('[data-pieza=string2]') }, { nombre: `ficha-string-dia-${t}`, t, m: 'falla', antes: tocar('[data-pieza=string0]') }, { nombre: `ficha-inversor-${t}`, t, m: 'dia', antes: tocar('[data-pieza=inversor]') }, { nombre: `ficha-bateria-${t}`, t, m: 'noche', antes: tocar('[data-pieza=bateria]') },
    { nombre: `ficha-calle-${t}`, t, m: 'apagon', antes: tocar('[data-pieza=calle]') }, { nombre: `provocar-${t}`, t, m: 'dia', antes: tocar('.redondo.ancho') },
    { nombre: `cable-${t}`, t, m: 'dia', bus: true, antes: tocar('.abrir') }, { nombre: `cable-noche-${t}`, t, m: 'fuga', bus: true, antes: tocar('.abrir') })
}
for (const [t, letra] of [['movil', 130], ['movil', 200], ['portatil', 130], ['portatil', 200], ['chico', 100]]) casos.push({ nombre: `letra-${letra}-${t}`, t, m: 'dia', letra })
for (const t of ['tableta', 'movil', 'acostado']) for (const m of ['dia', 'reposo']) casos.push({ nombre: `entera-${m}-${t}`, t, m, entera: true })
casos.push({ nombre: 'sala-movil', t: 'movil', m: 'dia', antes: async (p) => { await p.evaluate(() => scrollTo(0, 420)); await dormir(700) } }, { nombre: 'sala-abajo-movil', t: 'movil', m: 'noche', antes: async (p) => { await p.evaluate(() => scrollTo(0, 9999)); await dormir(700) } })

mkdirSync(salida, { recursive: true })
const e = await emulador(), nav = await navegador()
// Cada momento se prepara una vez y se mira a la vez en todas las pantallas que lo piden, de cuatro en cuatro.
try {
  const pedidos = casos.filter((x) => filtro.test(x.nombre))
  for (const m of Object.keys(MOMENTOS)) {
    const [planta, uno, dos] = MOMENTOS[m], suyos = pedidos.filter((c) => c.m === m)
    for (let i = 0; i < suyos.length; i += 4) {
      await mandar(planta, { ...LIMPIO, ...uno })
      if (dos) await mandar(planta, dos)
      await preguntar(planta, true)
      await Promise.all(suyos.slice(i, i + 4).map(async (c) => {
        const { p, ctx, malas } = await pagina(nav, c.t, planta)
        await p.waitForFunction(() => document.querySelector('.respuesta')?.textContent, null, { timeout: 9000 }).catch(() => {}) // que ya haya algo dicho por el cable
        await dormir(c.bus ? 5500 : 2200)
        if (c.letra) { await p.addStyleTag({ content: `html { font-size: ${c.letra}% !important }` }); await dormir(1200) }
        if (c.antes) await c.antes(p)
        await p.screenshot({ path: `${salida}/${c.nombre}.png`, fullPage: c.entera })
        console.log(c.nombre, malas.length ? `\n   ${[...new Set(malas)].join('\n   ')}` : 'ok')
        await ctx.close()
      }))
      await preguntar(planta, false)
    }
  }
} finally { await nav.close(); await e.cerrar() }
