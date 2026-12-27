/** Lo que se puede decir sin ninguna lectura: cuánto aguanta cada pieza, lo que deberían dar los paneles y lo del recibo. */
import { nominal, polosDe, tope } from './ahora.ts'
import { delManual } from './fabricante.ts'
import { Grafo } from './grafo.ts'
import { aguantaCable, NORMA } from './norma.ts'
import type { Cable, Fuente, Id, Instalacion, Pieza, Puerto, Valor } from './tipos.ts'
import { cuenta, falta, redondo } from './valor.ts'
import { equipoDe } from './vista.ts'

export interface Limite {
  que: 'voltaje' | 'corriente' | 'potencia' | 'energia'
  unidad: 'V' | 'A' | 'W' | 'kWh'
  valor: number
  de: 'anotado' | 'ficha' | 'manual' | 'norma'
  /** En el inversor, el borne del que es ese tope. */
  puerto?: Puerto
  fuente?: Fuente
}
/** Los topes de cada pieza y cada cable: lo que se enseña donde, con monitoreo, iría lo que pasa ahora. Lo que nadie anotó no sale. */
export const limites = (inst: Instalacion): Record<Id, Limite[]> => limitesDe(new Grafo(inst))
/** `solo`: nada más que los de esas piezas y esos cables. */
export function limitesDe(g: Grafo, solo?: { piezas: readonly Pieza[]; cables: readonly Cable[] }): Record<Id, Limite[]> {
  const { inst } = g, R: Record<Id, Limite[]> = {}, [, ff] = nominal(inst.servicio), tres = polosDe(inst.servicio) === 3
  const pon = (id: Id, que: Limite['que'], valor: number | null | undefined, de: Limite['de'], fuente?: Fuente, puerto?: Puerto) => {
    if (valor) (R[id] ??= []).push({ que, unidad: ({ voltaje: 'V', corriente: 'A', potencia: 'W', energia: 'kWh' } as const)[que], valor: Math.round(valor * 10) / 10, de, ...(puerto && { puerto }), ...(fuente && { fuente }) })
  }
  for (const p of solo?.piezas ?? inst.piezas) {
    const t = equipoDe(g, p)?.tecnica
    if (p.clase === 'panel') {
      const s = inst.strings.find((x) => x.id === p.string), f = inst.equipos.find((e) => e.id === s?.panelId)?.tecnica
      if (s && f?.tipo === 'panel') { pon(p.id, 'potencia', (f.potenciaW ?? 0) * s.enSerie, 'ficha'); pon(p.id, 'voltaje', (f.vocV ?? 0) * s.enSerie, 'ficha'); pon(p.id, 'corriente', f.iscA, 'ficha') }
    } else if (t?.tipo === 'inversor') pon(p.id, 'potencia', (t.potenciaKw ?? 0) * 1000, 'ficha')
    else if (t?.tipo === 'bateria') { pon(p.id, 'energia', t.capacidadKwh, 'ficha'); pon(p.id, 'voltaje', t.tensionV, 'ficha'); pon(p.id, 'corriente', t.corrienteMaxA, 'ficha') }
    else {
      const x = tope(g, p), ca = g.suyos(p.id).every((c) => !g.serie(c).puntas.some((u) => /\|(pv|bateria)/.test(u) || ['panel', 'bateria'].includes(g.pieza(u).clase)))
      if (typeof x !== 'string') pon(p.id, 'corriente', x.valor, 'anotado')
      // «100 A» dice poco a quien no es técnico; «24 kW», algo más. Solo si se anotó el voltaje.
      if (typeof x !== 'string' && ca && inst.servicio?.voltaje && p.polos !== 1) pon(p.id, 'potencia', x.valor * ff * (tres && p.polos !== 2 ? Math.sqrt(3) : 1), 'anotado')
    }
    if (p.clase === 'calle' && inst.servicio?.voltaje) pon(p.id, 'voltaje', ff, 'anotado')
  }
  for (const i of solo ? solo.piezas.filter((p) => p.clase === 'inversor') : g.de('inversor')) {
    const m = delManual(equipoDe(g, i))
    for (const [k, x] of (m?.entradaA ?? []).entries()) if (g.en(`${i.id}|pv.${k + 1}`).length) pon(i.id, 'corriente', x, 'manual', m!.fuente, `pv.${k + 1}`)
  }
  for (const c of solo?.cables ?? g.cables) { const a = aguantaCable(c); if (a) pon(c.id, 'corriente', a.valor, a.supone ? 'norma' : 'anotado', a.supone ? (c.va === 'aire' ? NORMA.aire : NORMA.tubo) : undefined) }
  return R
}

/** Lo que daría ahora cada string si todos rinden igual: `solW` es lo que el servidor calcula con el sol y el clima para el sistema entero. */
export function deberian(inst: Instalacion, solW: number): Record<Id, Valor> {
  const S = inst.piezas.filter((p) => p.clase === 'panel').map((p) => {
    const s = inst.strings.find((x) => x.id === p.string), f = inst.equipos.find((e) => e.id === s?.panelId)?.tecnica
    return { id: p.id, wp: s && f?.tipo === 'panel' && f.potenciaW ? f.potenciaW * s.enSerie : null }
  })
  const total = S.reduce<number | null>((a, s) => (a === null || s.wp === null ? null : a + s.wp), 0)
  return Object.fromEntries(S.map((s) => [s.id, total && s.wp ? redondo(cuenta((solW * s.wp) / total, [], ['segun_el_sol']), 0) : falta('no_aplica')]))
}

export interface Recibo { desde: number; hasta: number; kwh: number; importe?: number | null }
/** Lo que dice un recibo de la luz, sin más: es lo comprado a la calle, no lo que gastó la casa si ya había paneles. */
export function gasto(r: Recibo): { alDiaKwh: Valor; mediaW: Valor; porKwh: Valor } {
  const dias = (r.hasta - r.desde) / 86_400_000, mal = falta('falta_lectura')
  if (dias <= 0) return { alDiaKwh: mal, mediaW: mal, porKwh: mal }
  return { alDiaKwh: redondo(cuenta(r.kwh / dias, []), 1), mediaW: redondo(cuenta((r.kwh * 1000) / (dias * 24), []), 0), porKwh: r.importe && r.kwh ? redondo(cuenta(r.importe / r.kwh, [])) : mal }
}
