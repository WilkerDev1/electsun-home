/** Cuánto debería marcar el medidor desde la última lectura que alguien anotó, y cuánto se fue por donde el inversor no ve. */
import { dePieza, Momento } from './ahora.ts'
import { Grafo } from './grafo.ts'
import type { Con, Instalacion, Instante, Pieza, Porque, Supuesto, Valor } from './tipos.ts'
import { cuenta, falta, redondo } from './valor.ts'
import { lector, vista } from './vista.ts'

export interface LecturaMedidor {
  ts: Instante
  /** La cifra que marca: lo consumido o, si es `neto`, la única que hay. */
  kwh: number
  /** La otra cifra, si enseña lo entregado. */
  entregado?: number | null
}
/** Lo que contó el inversor de la calle en un rato. Nulo: de ese rato no se sabe. */
export interface Tramo { desde: Instante; hasta: Instante; importada: number | null; exportada: number | null }
export interface Hueco { desde: Instante; hasta: Instante }

export interface Marca {
  /** De la que se parte. */
  desde: LecturaMedidor | null
  /** Lo que debería marcar. */
  marca: Valor
  /** Y en la otra cifra, si tiene dos. */
  entregado: Valor
  /** Lo que marca como poco, aunque no se sepa lo demás. */
  alMenos: Valor
  /** kWh de la calle que contó el inversor desde entonces. */
  comprado: Valor
  vendido: Valor
  /** Los ratos sin datos. No se rellenan. */
  huecos: Hueco[]
}
export interface Comparacion {
  dias: number
  /** Lo que dice el medidor: lo comprado, menos lo entregado si se anotaron las dos cifras o es neto. */
  real: Valor
  /** Lo mismo, según el inversor. */
  visto: Valor
  /** La diferencia: se fue por donde él no ve. Cerca de cero, cuadra. */
  fuera: Valor
  fueraAlDia: Valor
}

const DIA = 86_400_000
/** Con menos historia que esto no se da una cifra: la misma vara que el resto de la app. */
const COBERTURA = 0.9

interface Cuenta { comprado: number | null; vendido: number | null; parte: number; huecos: Hueco[]; supone: Supuesto[] }
function contar(historia: readonly Tramo[], desde: Instante, hasta: Instante): Cuenta {
  const huecos: Hueco[] = [], supone = new Set<Supuesto>()
  let comprado: number | null = null, vendido: number | null = null, visto = desde
  for (const t of [...historia].sort((a, b) => a.desde - b.desde)) {
    const a = Math.max(t.desde, visto), b = Math.min(t.hasta, hasta)
    if (b <= a || t.importada === null) continue
    const parte = (b - a) / (t.hasta - t.desde)
    // Un tramo a medias (el día en que se leyó el medidor) se reparte por igual, y se dice.
    if (parte < 1 && (t.importada || t.exportada)) supone.add('a_prorrata')
    if (a > visto) huecos.push({ desde: visto, hasta: a })
    comprado = (comprado ?? 0) + t.importada * parte
    if (t.exportada !== null) vendido = (vendido ?? 0) + t.exportada * parte
    visto = b
  }
  if (visto < hasta) huecos.push({ desde: visto, hasta })
  if (huecos.length) supone.add('historia_incompleta')
  return { comprado, vendido, huecos, supone: [...supone], parte: hasta > desde ? 1 - huecos.reduce((s, x) => s + x.hasta - x.desde, 0) / (hasta - desde) : 1 }
}

/** Si lo que el inversor lee de la calle es lo del medidor, y qué se supone para decirlo: se le pregunta a la propia instalación. */
export function veElMedidor(inst: Instalacion): Supuesto[] | Porque {
  const g = new Grafo(inst), m = g.de('medidor')[0], i = lector(g)
  if (!m) return 'sin_calle'
  if (!i) return g.de('inversor').length > 1 && vista(inst).medidor === null ? g.de('pinza').length ? 'falta_pinza_de' : 'falta_pinza' : 'no_lo_ve'
  // De los días que pasaron no se sabe si el bypass estuvo puesto: lo anotado es de un momento.
  const puesto = g.de('bypass').some((b) => b.puesto), casa = { ...inst, piezas: inst.piezas.map((p) => (p.clase === 'bypass' ? { ...p, puesto: p.puesto || null } : p)) }
  const v = dePieza(new Momento(new Grafo(casa), { [i.id]: { 'red.potencia': 1000, 'red.tension': 240, 'carga.potencia': puesto ? 0 : 1000 } }), m).potencia
  return v.valor === null ? v.porque : v.supone ?? []
}

/** Sin saber cuántas cifras enseña el medidor, la que se anota se toma por la de lo consumido. Si no se entrega nada, da igual. */
const unaCifra = (inst: Instalacion, pieza: Pieza | undefined, dos: boolean, vende: boolean): Supuesto[] => (dos || pieza?.registros || !vende ? [] : [inst.servicio?.medicionNeta ? 'registro_consumo' : 'entregado_no_cuenta'])
const medidorDe = (inst: Instalacion) => inst.piezas.find((p) => p.clase === 'medidor')

export function debeMarcar(inst: Instalacion, lecturas: readonly LecturaMedidor[], historia: readonly Tramo[], hoy: Instante): Marca {
  const L = lecturas.filter((x) => x.ts <= hoy).sort((a, b) => a.ts - b.ts), u = L.at(-1), pieza = medidorDe(inst)
  const nada = (p: Porque): Marca => ({ desde: u ?? null, marca: falta(p), entregado: falta(p), alMenos: falta(p), comprado: falta(p), vendido: falta(p), huecos: [] })
  if (!pieza) return nada('sin_calle')
  if (!u) return nada('falta_lectura')
  const ve = veElMedidor(inst), c = contar(historia, u.ts, hoy), por = pieza.multiplicador ?? 1, neto = pieza.registros === 'neto', dos = !neto && (pieza.registros === 'dos' || u.entregado != null)
  const poca = c.parte < COBERTURA, vende = (c.vendido ?? 0) > 0
  const lee = (x: number | null): Con | null => (x === null ? null : cuenta(x, [], c.supone)), comprado = lee(c.comprado), vendido = lee(c.vendido)
  const marca = (x: number, usa: Con[], S: Supuesto[]): Valor => cuenta(u.kwh + x / por, usa, ['cuentan_igual', ...S])

  const S = unaCifra(inst, pieza, dos, vende)
  let debe: Valor, otra: Valor = falta('no_aplica')
  if (typeof ve !== 'string') {
    const falla = poca || !comprado || (neto && !vendido) ? falta(c.comprado === null && !c.huecos.length ? 'sin_lectura' : 'falta_historia') : null
    debe = falla ?? marca(comprado!.valor - (neto ? vendido!.valor : 0), [comprado!, ...(neto ? [vendido!] : [])], [...ve, ...S])
    if (dos) otra = u.entregado == null ? falta('falta_lectura') : falla ?? (vendido ? cuenta(u.entregado + vendido.valor / por, [vendido], ['cuentan_igual', ...ve]) : falta('sin_lectura'))
  } else {
    // Lo que no ve, al ritmo que llevaba entre las dos últimas lecturas. Si entrega, no se sabe cuánto se queda en lo que no ve.
    const antes = L.at(-2), r = antes && comparar(inst, antes, u, historia), dias = (hoy - u.ts) / DIA, siempre = r && (r.visto.valor === null) === (c.comprado === null)
    const sirve = r && siempre && r.fueraAlDia.valor !== null && (neto || !vende) && (!poca || c.comprado === null)
    debe = sirve && r.fueraAlDia.valor !== null ? marca((c.comprado ?? 0) - (neto ? c.vendido ?? 0 : 0) + r.fueraAlDia.valor * dias, [r.fueraAlDia, ...(comprado ? [comprado] : [])], ['sigue_igual']) : falta(ve)
    if (dos) otra = falta(ve)
  }
  // La calle que entra al inversor pasó por el medidor, cuelgue lo que cuelgue antes. Con un generador por la misma puerta, no se sabe.
  const poco = comprado && !neto && !inst.piezas.some((p) => p.clase === 'transferencia') && inst.piezas.some((p) => p.clase === 'inversor')
  return {
    desde: u, marca: redondo(debe, 1), entregado: redondo(otra, 1), alMenos: poco ? redondo(marca(comprado.valor, [comprado], S), 1) : debe.valor === null ? debe : falta('no_aplica'),
    comprado: redondo(comprado ?? falta('sin_lectura'), 1), vendido: redondo(vendido ?? falta('sin_lectura'), 1), huecos: c.huecos,
  }
}

/** Al anotar otra lectura: lo que marcó el medidor frente a lo que contó el inversor. */
export function comparar(inst: Instalacion, a: LecturaMedidor, b: LecturaMedidor, historia: readonly Tramo[]): Comparacion {
  const pieza = medidorDe(inst), por = pieza?.multiplicador ?? 1, neto = pieza?.registros === 'neto', ve = veElMedidor(inst), c = contar(historia, a.ts, b.ts), dias = (b.ts - a.ts) / DIA
  const entra = (b.kwh - a.kwh) * por, sale = !neto && a.entregado != null && b.entregado != null ? (b.entregado - a.entregado) * por : null
  const real: Valor = !pieza ? falta('sin_calle') : dias <= 0 || (!neto && entra < 0) || (sale !== null && sale < 0) ? falta('no_cuadra') : cuenta(entra - (sale ?? 0), [])
  const resta = neto || sale !== null, vende = (c.vendido ?? 0) > 0, sinVer = typeof ve === 'string' && !resta && vende
  const visto: Valor = c.comprado === null ? falta('sin_lectura') : c.parte < COBERTURA || (resta && c.vendido === null) ? falta('falta_historia') : cuenta(c.comprado - (resta ? c.vendido! : 0), [], c.supone)
  // Si entrega por un lado y gasta por otro que no ve, lo uno tapa lo otro: con una sola cifra no se separa.
  const fuera: Valor = real.valor === null ? real : visto.valor === null ? visto : sinVer ? falta('no_lo_ve') : cuenta(real.valor - visto.valor, [real, visto], resta || !vende ? [] : [...unaCifra(inst, pieza, resta, vende), 'no_se_tapan'])
  // El inversor que nunca lee la calle no ve nada: todo lo del medidor es de fuera.
  const alDia: Valor = fuera.valor !== null ? cuenta(fuera.valor / dias, [fuera]) : real.valor !== null && c.comprado === null && typeof ve === 'string' ? cuenta(real.valor / dias, [real]) : fuera
  return { dias: Math.round(dias * 10) / 10, real: redondo(real, 1), visto: redondo(visto, 1), fuera: redondo(fuera, 1), fueraAlDia: redondo(alDia) }
}
