/**
 * Los ejemplos del LEEME, ejecutados: `pnpm ejemplos` escribe ahí el código y lo que da de verdad. Con `--comprobar` no escribe: falla si
 * el LEEME ya no dice lo mismo.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inspect } from 'node:util'
import { ahora, avisos, comparar, conAparente, conTension, dato, debeMarcar, faltas, insertar, lecturasDe, limites, plantilla, preguntas, propuestas, queAbrir, SUPUESTOS } from '../src/index.ts'
import { cadena, con, delCatalogo, equipos, PANEL, servicio, XTS } from './ayuda.ts'

const DIA = 86_400_000
/** Un WeCo XTS con toda la casa en su salida de respaldo, dos strings y dos baterías. */
const casa = (mas = {}) => plantilla({ tipo: 'hibrido', monitoreo: true, pinza: 'inversor', servicio: servicio(), equipos: equipos(XTS, 2), strings: [cadena(1, 1), cadena(2, 2)], ...mas })
/** Leído de uno de verdad, el 26 de diciembre de 2026. */
const LEIDO = {
  'pv.1.potencia': 2507, 'pv.2.potencia': 2731, 'bateria.corriente': 0, 'red.potencia': -4761, 'red.1.tension': 130.6, 'red.2.tension': 129.9,
  'respaldo.potencia': 481, 'carga.potencia': 481, 'crudo.respaldo.1.corriente': 1.12, 'crudo.respaldo.2.corriente': 2.58,
}

const EJEMPLOS: Record<string, () => unknown> = {
  plantilla: () => {
    const i = casa()
    return i.cables.map((c) => c.id)
  },
  ahora: () => {
    const i = con(casa(), 'salida', { amperios: 70 })
    const a = ahora(i, lecturasDe(i, LEIDO))
    return { salida: a.piezas['salida'], medidor: a.piezas['medidor'] }
  },
  dato: () => {
    const v = ahora(casa(), lecturasDe(casa(), LEIDO)).piezas['medidor']!.potencia
    return [dato(v), v.valor !== null && v.supone!.map((s) => SUPUESTOS[s])]
  },
  bypass: () => {
    const i = con(casa({ bypass: true }), 'bypass', { puesto: true })
    const a = ahora(i, lecturasDe(i, { ...LEIDO, 'carga.potencia': null, 'respaldo.potencia': 0 }))
    return { casa: a.casa, medidor: a.piezas['medidor']!.potencia, string: a.piezas['string:s1']!.potencia }
  },
  pregunta: () => {
    const i = casa({ bypass: true })
    return preguntas(i, lecturasDe(i, { ...LEIDO, 'carga.potencia': 3, 'respaldo.potencia': 0 }))
  },
  medidor: () => {
    const historia = Array.from({ length: 20 }, (_, d) => ({ desde: d * DIA, hasta: (d + 1) * DIA, importada: 10, exportada: 4 }))
    const i = con(casa(), 'medidor', { registros: 'dos' })
    const debe = debeMarcar(i, [{ ts: 0, kwh: 24180, entregado: 900 }], historia, 20 * DIA)
    // Pero cuando alguien va, marca 24 440: 60 kWh se fueron por donde el inversor no ve.
    const era = comparar(i, { ts: 0, kwh: 24180, entregado: 900 }, { ts: 20 * DIA, kwh: 24440, entregado: 980 }, historia)
    return { marca: debe.marca, entregado: debe.entregado, fuera: era.fuera, alDia: era.fueraAlDia }
  },
  aparente: () => {
    const v = { 'respaldo.potencia': 900, 'respaldo.tension': 120, 'crudo.respaldo.2.tension': 120, 'crudo.respaldo.1.potencia': 600, 'crudo.respaldo.2.potencia': 300, 'crudo.respaldo.1.corriente': 5, 'crudo.respaldo.2.corriente': 2.5 }
    const vueltas = [
      { ...v, 'crudo.respaldo.1.potenciaAparente': 1000, 'crudo.respaldo.2.potenciaAparente': 500 },
      { ...v, 'crudo.respaldo.1.potencia': 612, 'crudo.respaldo.1.corriente': 5.1, 'respaldo.potencia': 912 },
      { ...v, 'crudo.respaldo.1.potencia': 1200, 'crudo.respaldo.1.corriente': 10, 'respaldo.potencia': 1500 },
    ]
    return conAparente(vueltas.map((valores, k) => ({ ts: k * 5000, valores }))).map((x) => {
      const p = ahora(casa(), lecturasDe(casa(), x)).piezas['salida']
      return { corriente: p!.corriente, alMenos: p!.alMenos }
    })
  },
  varios: () => {
    const dos = [delCatalogo('uno', XTS), delCatalogo('dos', XTS), delCatalogo('pan', PANEL, 30)]
    const i = casa({ equipos: dos, pinza: 'entrada', pinzaDe: 'uno', strings: [{ ...cadena(1, 1), inversorId: 'uno' }, { ...cadena(2, 1), inversorId: 'dos' }, cadena(3, 2)] })
    const a = ahora(i, lecturasDe(i, null, {}, { uno: { ...LEIDO, 'pv.3.potencia': 0 } }))
    return { planta: a.planta, calle: a.piezas['calle']!.potencia, string2: a.piezas['string:s2']!.potencia, string3: a.piezas['string:s3']!.potencia, falta: faltas(i).filter((f) => f.datos.includes('inversor')).map((f) => f.donde) }
  },
  faltas: () => faltas(casa({ pinza: null })).slice(0, 4),
  avisos: () => {
    let i = con(casa(), 'salida', { amperios: 100 })
    i = { ...i, cables: i.cables.map((c) => (c.id === 'salida>tablero-casa' ? { ...c, calibre: '8 AWG', material: 'cobre', va: 'tubo' } : c)) }
    return avisos(i, [])
  },
  corte: () => {
    const i = casa({ bypass: true })
    const v = conTension(i, { abiertos: ['principal', 'breaker-bateria', 'seccionador', 'salida'], posiciones: { bypass: false }, esperado: true })
    return { carga: v.piezas['carga'], medidor: v.piezas['medidor'], paraElTablero: queAbrir(i, 'tablero-casa') }
  },
  propuestas: () => propuestas(casa()).find((p) => p.pieza === 'breaker-bateria'),
  pasivo: () => limites(con(casa({ monitoreo: false }), 'salida', { amperios: 100 }))['salida'],
  insertar: () => insertar(casa(), 'salida>tablero-casa', { id: 'corte', clase: 'seccionador', nombre: 'Corte rápido' }, 'corte>tablero-casa').cables.filter((c) => c.de === 'corte' || c.a === 'corte').map((c) => c.id),
}

const ruta = join(import.meta.dirname, '../LEEME.md'), antes = readFileSync(ruta, 'utf8'), usados = new Set<string>()
const ahoraDice = antes.replace(/<!-- (\w+) -->\n[\s\S]*?<!-- \/ -->/g, (_, nombre: string) => {
  usados.add(nombre)
  const f = EJEMPLOS[nombre]
  if (!f) throw new Error(`No hay ejemplo «${nombre}»`)
  const codigo = f.toString().replace(/^\(\) => /, '').replace(/^\{\n|\n\s*\}$/g, '').replace(/^ {4}/gm, '').replace(/(\]|\w) \./g, '$1.')
  return `<!-- ${nombre} -->\n\`\`\`ts\n${codigo}\n\`\`\`\n\`\`\`js\n${inspect(f(), { depth: 8, breakLength: 150, compact: 4 })}\n\`\`\`\n<!-- / -->`
})
const sobran = Object.keys(EJEMPLOS).filter((x) => !usados.has(x))
if (sobran.length) throw new Error(`Ejemplos que el LEEME no enseña: ${sobran}`)
if (process.argv.includes('--comprobar')) { if (ahoraDice !== antes) { console.error('El LEEME no dice lo que da el código: pnpm ejemplos'); process.exitCode = 1 } } else writeFileSync(ruta, ahoraDice)
