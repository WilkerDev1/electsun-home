/**
 * Capturas de la consola con un emulador propio: node herramientas/capturas.mjs [filtro] [salida]
 * Cada caso deja la planta como hace falta por la misma API que usan los mandos. La planta «Real» sale de una ventana de mentira.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dormir, emulador, mandar, navegador, pagina, preguntar, PUERTO } from './comun.mjs'
import { enlace } from './enlace.mjs'
import { diaInventado, ventana } from './ventana.mjs'

const filtro = new RegExp(process.argv[2] ?? '.'), salida = process.argv[3] ?? `${homedir()}/Proyectos/electsun-home-material/capturas/consola`
const maniana = new Date(Date.now() + 86_400_000 - 4 * 3_600_000).toISOString().slice(0, 10), a = (h) => new Date(Date.parse(`${maniana}T${h}:00Z`) + 4 * 3_600_000).toISOString() // hora de Santo Domingo
const LIMPIO = { fallas: [], nubes: 0.1, redPresente: true, pausado: false, velocidad: 1, internet: true, cable: { suelto: false }, aparatos: Object.fromEntries(['siempre', 'nevera', 'aires', 'bomba', 'cocina', 'calentador', 'plancha', 'lavadora', 'television', 'luces', 'abanicos'].map((k) => [k, null])) }
const V = 'casa-hibrida', C = 'casa-inyeccion', F = 'casa-deye'
/** Momento: planta y lo que se le pide, en orden. */
const MOMENTOS = {
  dia: [V, { hora: a('11:20') }], tarde: [V, { hora: a('17:52') }], noche: [V, { hora: a('21:40') }],
  apagon: [V, { hora: a('20:15') }, { redPresente: false }], falla: [V, { hora: a('10:40') }, { fallas: ['string_caido', 'panel_sucio'] }],
  nublado: [F, { hora: a('14:10'), nubes: 0.85 }], fuga: [F, { hora: a('12:00') }, { fallas: ['aislamiento'] }],
  casa: [C, { hora: a('12:30') }], dormida: [C, { hora: a('22:10') }], suelto: [V, { hora: a('13:10') }, { cable: { suelto: true }, internet: false }],
}
for (const [planta, marcas] of [[V, ['luxpower', 'deye', 'weco']], [C, ['luxpower', 'deye', 'solis']], [F, ['deye', 'luxpower', 'weco']]]) for (const m of marcas) MOMENTOS[`combo-${planta.slice(5)}-${m}`] = [planta, { combinacion: m }, { hora: a('11:20') }]
const FABRICA = { [V]: 'luxpower-hinaess', [C]: 'huawei', [F]: 'deye-hinaess' }

const casos = [], caso = (nombre, t, m, o = {}) => casos.push({ nombre, t, m, ...o })
for (const t of ['movil', 'portatil']) for (const m of Object.keys(MOMENTOS)) caso(`${m}-${t}`, t, m)
for (const t of ['chico', 'grande', 'acostado', 'pie', 'tableta', 'monitor']) for (const m of ['dia', 'noche']) caso(`${m}-${t}`, t, m)
const boton = (name) => async (p) => { await p.getByRole('button', { name, exact: true }).click(); await dormir(1300) }, pieza = (x) => async (p) => { await p.locator(`[data-pieza=${x}]`).click(); await dormir(1300) }
const cable = async (p) => { await boton('El cable')(p); await dormir(6500) }, abajo = (y) => async (p) => { await p.evaluate((y) => scrollTo(0, y), y); await dormir(900) }
for (const t of ['movil', 'portatil', 'acostado']) {
  for (const [x, m] of [['string0', 'dia'], ['inversor', 'dia'], ['bateria', 'noche'], ['calle', 'apagon'], ['link', 'dia']]) caso(`ficha-${x}-${t}`, t, m, { antes: pieza(x) })
  caso(`ficha-bateria-dia-${t}`, t, 'tarde', { antes: pieza('bateria') }); caso(`ficha-link-suelto-${t}`, t, 'suelto', { antes: pieza('link') })
  caso(`elegir-${t}`, t, 'dia', { antes: async (p) => { await p.locator('.sitio').click(); await dormir(1500) } })
  caso(`elegir-casa-${t}`, t, 'casa', { antes: async (p) => { await p.locator('.sitio').click(); await dormir(1500) } }); caso(`elegir-finca-${t}`, t, 'fuga', { antes: async (p) => { await p.locator('.sitio').click(); await dormir(1500) } })
  caso(`ficha-bateria-rack-${t}`, t, 'combo-inyeccion-luxpower', { antes: pieza('bateria') })
  caso(`provocar-${t}`, t, 'falla', { antes: async (p) => { await p.getByRole('button', { name: /^Provocar/ }).click(); await dormir(1300) } })
  caso(`cable-${t}`, t, 'dia', { antes: cable }); caso(`cable-noche-${t}`, t, 'noche', { antes: cable })
  if (t === 'movil') caso(`cable-mapa-${t}`, t, 'dia', { antes: async (p) => { await cable(p); await p.getByRole('radio', { name: 'Mapa' }).click(); await dormir(900) } })
}
for (const m of ['dia', 'noche']) { caso(`bajando-${m}-movil`, 'movil', m, { antes: abajo(260) }); caso(`entera-${m}-movil`, 'movil', m, { entera: true }) }
caso('hora-movil', 'movil', 'dia', { antes: async (p) => { await p.locator('.muelle .hora').click(); await dormir(1300) } })
for (const [t, letra] of [['movil', 130], ['movil', 200], ['portatil', 130], ['portatil', 200]]) { caso(`letra-${letra}-${t}`, t, 'dia', { letra, entera: true }); caso(`letra-${letra}-ficha-${t}`, t, 'dia', { letra, antes: pieza('inversor') }); caso(`letra-${letra}-cable-${t}`, t, 'dia', { letra, antes: cable }) }
const REAL = ['sin_adaptador', 'oyendo', 'cable_ocupado', 'buscando', 'no_contesta', 'desconocido', 'leyendo', 'dormido', 'viejo']

mkdirSync(salida, { recursive: true })
const falsa = await ventana(PUERTO + 2), en = await enlace(), e = await emulador({ LINK_REAL_URL: `http://127.0.0.1:${PUERTO + 2}`, ...en.env }), nav = await navegador()
async function foto(c, planta, antes) {
  const { p, ctx, malas } = await pagina(nav, c.t, planta, { letra: c.letra && c.letra / 100, ...c.o })
  await dormir(2600)
  await antes?.(p).catch((x) => malas.push(x.message.slice(0, 200)))
  await p.screenshot({ path: `${salida}/${c.nombre}.png`, fullPage: c.entera })
  console.log(c.nombre, malas.length ? `\n   ${[...new Set(malas)].join('\n   ')}` : 'ok')
  await ctx.close()
}
const link = await en.link(e, 0) // el de verdad, leyendo la villa por su pseudoterminal
// Cada momento se prepara una vez y se mira a la vez en todas las pantallas que lo piden, de tres en tres.
try {
  // La real, por Bluetooth, de día y de noche: `casa-real-dia-movil`, `casa-real-link-noche-portatil`…
  for (const [luz, h] of [['dia', '13:20'], ['noche', '21:40']]) {
    const reloj = Date.parse(a(h)) - 86_400_000, tam = { movil: ['movil'], portatil: ['portatil'], partida: ['movil', { viewport: { width: 390, height: 400 } }] }
    const suyos = Object.keys(tam).flatMap((t) => ['', 'link', 'casa', 'calle', 'string0', 'inversor', 'mudo', 'elegir', 'entera'].map((x) => ({ nombre: `casa-real-${x && `${x}-`}${luz}-${t}`, t: tam[t][0], o: { ...tam[t][1], reloj }, x, entera: x === 'entera' }))).filter((c) => filtro.test(c.nombre))
    if (!suyos.length) continue
    falsa.poner('radio leyendo', { a: reloj })
    const suyo = await emulador({ EMULADOR_PUERTO: String(PUERTO + 30), LINK_REAL_URL: `http://127.0.0.1:${PUERTO + 2}`, LINK_REAL_NOMBRE: 'Casa de prueba', LINK_REAL_BATERIA_KWH: '16', LINK_REAL_BATERIA_RESERVA: '10' }, (d) => writeFileSync(`${d}/inversor-real.json`, diaInventado(reloj)), PUERTO + 30)
    try {
      const saca = (c) => foto({ ...c, o: { ...c.o, url: `http://127.0.0.1:${PUERTO + 30}` } }, 'real', !c.x || /mudo|entera/.test(c.x) ? undefined : c.x === 'elegir' ? async (p) => { await p.locator('.sitio').click(); await dormir(1300) } : pieza(c.x))
      for (const callado of [false, true]) {
        const l = suyos.filter((c) => (c.x === 'mudo') === callado)
        if (l.length) falsa.poner(callado ? 'radio mudo' : 'radio leyendo', { a: reloj })
        for (let i = 0; i < l.length; i += 3) await Promise.all(l.slice(i, i + 3).map(saca))
      }
    } finally { await suyo.cerrar() }
  }
  for (const [m, [planta, ...pasos]] of Object.entries(MOMENTOS)) {
    const suyos = casos.filter((c) => c.m === m && filtro.test(c.nombre))
    if (!suyos.length) continue
    await mandar(planta, LIMPIO)
    for (const x of pasos) await mandar(planta, x)
    if (planta !== V) await preguntar(planta, true) // la villa ya la lee el Link
    else await dormir(7000)
    for (let i = 0; i < suyos.length; i += 3) await Promise.all(suyos.slice(i, i + 3).map((c) => foto(c, planta, c.antes)))
    if (planta !== V) await preguntar(planta, false)
    if (m.startsWith('combo')) await mandar(planta, { combinacion: FABRICA[planta] })
  }
  for (const fase of REAL) for (const t of ['movil', 'portatil']) {
    const nombre = `real-${fase}-${t}`
    if (!filtro.test(nombre)) continue
    if (fase === 'viejo') { falsa.poner('leyendo'); await dormir(300) }
    falsa.poner(fase)
    await foto({ nombre, t }, 'real', async () => { if (fase === 'buscando') await dormir(6500) })
  }
} finally { await nav.close(); await link.cerrar(); await e.cerrar(); en.cerrar(); falsa.cerrar() }
