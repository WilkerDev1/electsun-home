import { setTimeout as dormir } from 'node:timers/promises'
import { FUNCIONES_LECTURA, type TramaLink, type VistaLink } from '@electsun/contratos'
import type { Evento, LinkAbierto } from './link.ts'

export interface Resultado { que: string; /** Nulo: no se pudo comprobar, y `dato` dice por qué. */ bien: boolean | null; dato: string }
/** La planta emulada que hay al otro lado. Con un inversor de verdad no hay nada de esto: ahí solo se mira. */
export interface Planta { perfil: string; serie: string; encendido: () => boolean; escrituras: () => number; soltar: (si: boolean) => Promise<void> }

const enHex = (t: string) => Buffer.from(t, 'latin1').toString('hex')
const mediana = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)]
const s = (ms: number) => `${(ms / 1000).toFixed(1)} s`
const buenas = (v: VistaLink) => v.vueltas.buenas

/** Espera a que lo que cuenta el Link cumpla algo. Nulo si pasa el rato sin cumplirlo. */
function esperar(l: LinkAbierto, vale: (v: VistaLink) => boolean, ms: number): Promise<VistaLink | null> {
  return new Promise((ok) => {
    let dejar = () => {}, fin = false
    const acaba = (v: VistaLink | null) => { fin = true; clearTimeout(tope); dejar(); ok(v) }
    const tope = setTimeout(() => acaba(null), ms)
    dejar = l.oir((e) => { if (!fin && e.que === 'ficha' && e.dato.esta && e.dato.vista && vale(e.dato.vista)) acaba(e.dato.vista) })
    if (fin) dejar()
  })
}

/** Una pasada de comprobaciones, de la que menos molesta a la que más. `cuenta` recibe cada resultado según sale. */
export async function probar(l: LinkAbierto, planta: Planta | null, cuenta: (r: Resultado) => void): Promise<void> {
  const tramas: TramaLink[] = [], vistas: string[] = []
  const guarda = (e: Evento) => { if (e.que === 'trafico') tramas.push(...e.dato); if (e.que === 'ficha') vistas.push(JSON.stringify(e.dato.vista)) }
  const v0 = l.vista
  if (!v0) return cuenta({ que: 'Contesta', bien: false, dato: 'El Link no está' })
  cuenta({ que: 'Contesta', bien: true, dato: `Contrato ${v0.v}, versión ${v0.version}` })
  const dejar = l.oir(guarda)
  try {
    if (v0.fase === 'dormido' || (planta && !planta.encendido())) return cuenta({ que: 'Lee el inversor', bien: null, dato: 'El inversor está dormido: no hay sol' })
    const espera = Math.max(20_000, v0.ritmoS * 4000)
    const leyo = await esperar(l, (v) => v.fase === 'leyendo' && buenas(v) >= buenas(v0) + 2 && (v.enlace?.reciente.length ?? 5) >= 5, espera * 2)
    if (!leyo) return cuenta({ que: 'Lee el inversor', bien: false, dato: l.vista?.dice ?? 'Sin respuesta' })
    const n = Object.keys(leyo.valores).length, fallidas = leyo.ultima?.fallidas.length ?? 0
    cuenta({ que: 'Lee el inversor', bien: n > 0 && !fallidas, dato: fallidas ? `${fallidas} sin leer, ${n} leídos` : `${n} valores` })

    const suyo = leyo.equipo?.perfil ?? null
    cuenta({ que: 'Reconoce el protocolo', bien: planta ? suyo === planta.perfil : suyo !== null, dato: suyo ? `${suyo}${planta && suyo !== planta.perfil ? `, y es ${planta.perfil}` : ''}` : 'Ninguno' })

    const t = (leyo.enlace?.reciente ?? []).slice(-12).map((x) => Date.parse(x.ts)), cada = mediana(t.slice(1).map((x, i) => x - t[i]!))
    cuenta(cada === undefined || t.length < 4 ? { que: 'Cumple el ritmo', bien: null, dato: 'Pocas vueltas todavía' } : { que: 'Cumple el ritmo', bien: cada <= leyo.ritmoS * 1100 + 200, dato: `${s(cada)}, pedido ${leyo.ritmoS} s` })

    const raras = tramas.filter((x) => !(FUNCIONES_LECTURA as readonly number[]).includes(x.funcion)), escritas = planta?.escrituras() ?? 0
    cuenta({ que: 'Solo lee', bien: tramas.length ? !raras.length && !escritas : null, dato: !tramas.length ? 'No pasó ninguna trama' : raras.length || escritas ? `${raras.length + escritas} que no son de lectura` : `${tramas.length} tramas, todas de lectura` })

    if (planta) {
      const todo = vistas.join() + tramas.map((x) => x.hex).join(), se = todo.includes(planta.serie) || todo.includes(enHex(planta.serie))
      cuenta({ que: 'Tapa la serie', bien: !se, dato: se ? 'Sale entera' : 'No sale entera' })

      // Se suelta el cable hasta que el Link lo nota, y se mide desde que vuelve.
      let vuelve: VistaLink | null = null, noto: VistaLink | null = null, desde = 0
      try {
        await planta.soltar(true)
        noto = await esperar(l, (v) => v.vueltas.mudas > leyo.vueltas.mudas, espera)
        await dormir(500)
      } finally { await planta.soltar(false); desde = Date.now() }
      if (noto) { const antes = buenas(l.vista ?? noto); vuelve = await esperar(l, (v) => v.fase === 'leyendo' && buenas(v) > antes, 60_000) }
      cuenta({ que: 'Vuelve de un corte', bien: noto ? !!vuelve && Date.now() - desde < 20_000 : false, dato: !noto ? 'No notó que faltaba el cable' : vuelve ? s(Date.now() - desde) : 'No volvió en un minuto' })
    }
  } finally { dejar() }
}
