/** La ficha de la API → el sistema de las pantallas y lo que marca cada equipo. Puro. */
import type { Api } from '@electsun/contratos'
import { HAY, type Curva } from '../../../datos/modelo.ts'
import type { Equipo, L, Limites, Panel, Sistema } from '../../../datos/sistemas.ts'
import { kw } from './dia.ts'
import { diaDe } from './tiempo.ts'

/** Lo que mide el inversor: una entrada, con uno o más strings colgando de ella. */
export interface Entrada { mppt: number | null; nombre: string; ids: string[]; /** Paneles en total y en serie: con dos strings en paralelo no son lo mismo. */ n: number; serie: number }
export function entradasDe(s: Pick<Api.Sistema, 'strings' | 'equipos'>): Entrada[] {
  const G = new Map<number, Api.StringPV[]>(); for (const x of s.strings) G.set(x.mppt, [...(G.get(x.mppt) ?? []), x])
  const r = [...G].sort((a, b) => a[0] - b[0]).map(([mppt, S]): Entrada => ({ mppt, ids: S.map((x) => x.id), nombre: juntos(S.map((x) => x.nombre)), n: S.reduce((a, x) => a + x.enSerie, 0), serie: Math.max(...S.map((x) => x.enSerie)) }))
  // Sin strings anotados se enseña el techo entero, que sí se mide.
  const n = s.equipos.filter((e) => e.tipo === 'panel').reduce((a, e) => a + e.cantidad, 0)
  return r.length ? r : [{ mppt: null, ids: [], nombre: 'Paneles', n: Math.max(1, n), serie: 1 }]
}
/** «String 3» y «String 4» → «Strings 3 y 4». */
export function juntos(N: string[]) {
  if (N.length < 2) return N[0] ?? ''
  const c = N.map((x) => /^String (.+)$/.exec(x)?.[1]), y = (L: string[]) => `${L.slice(0, -1).join(', ')} y ${L.at(-1)}`
  return c.every((x) => x !== undefined) ? `Strings ${y(c as string[])}` : y(N)
}
const NOMBRE: Record<string, string> = { panel: 'Paneles', inversor: 'Inversor', bateria: 'Batería', medidor: 'Medidor', monitoreo: 'Electsun Link' }
const ID: Record<string, Equipo['id'] | undefined> = { panel: 'paneles', inversor: 'inversor', bateria: 'bateria', medidor: 'medidor', monitoreo: 'link' }
export const VIA: Record<string, 'Wi-Fi' | 'Ethernet' | 'LTE' | undefined> = { wifi: 'Wi-Fi', ethernet: 'Ethernet', movil: 'LTE' }

/** Por dónde lee el Link al inversor, según el puerto que anunció. Nulo: no lo ha dicho. */
export const hablaDe = (g?: Pick<Api.DiagnosticoMonitoreo, 'puerto' | 'baudios'> | null): 'RS485' | 'Bluetooth' | 'Red' | null => { const p = g?.puerto ?? ''; return /^(ble|bluetooth)/i.test(p) ? 'Bluetooth' : p.includes('://') ? 'Red' : p || g?.baudios ? 'RS485' : null }

/** Un equipo de la API con la forma de las pantallas. Nulo si es de una clase que no se dibuja. */
export function equipoDe(e: Api.EquipoInstalado, hoy: number, via?: string, habla?: string | null): Equipo | null {
  const id = ID[e.tipo]; if (!id) return null
  const g = garantiaDe(e, hoy)
  return { id, cat: e.catalogoId ?? undefined, nombre: NOMBRE[e.tipo]!, marca: e.marca, modelo: id === 'link' ? [habla, via === 'Ethernet' ? 'cable de red' : via === 'Wi-Fi' ? 'wifi' : via].filter(Boolean).join(' y ') : e.modelo, cantidad: e.cantidad, garantia: g ? g.dias / 365 : NaN, de: g ? g.de : NaN, uuid: e.id }
}
/** La que antes vence de las que siguen vigentes; si no queda ninguna, la última que venció. Nula si no tiene. */
export function garantiaDe(e: Api.EquipoInstalado, hoy: number) {
  const V = e.garantias.map((g) => diaDe(g.vence) - hoy).sort((a, b) => a - b), dias = V.find((d) => d >= 0) ?? V.at(-1)
  return dias === undefined ? null : { dias, de: e.instalado ? Math.max(1, Math.round((hoy + dias - diaDe(e.instalado)) / 365)) : NaN }
}
const tecnica = <T extends Api.Tecnica['tipo']>(f: Api.FichaSistema, tipo: T) => f.equipos.map((e) => e.tecnica).find((t): t is Extract<Api.Tecnica, { tipo: T }> => t?.tipo === tipo) ?? null
export function panelDeFicha(f: Api.FichaSistema): Panel | null {
  const t = tecnica(f, 'panel'); if (!t) return null
  return { w: t.potenciaW, voc: t.vocV, isc: t.iscA, vmp: t.vmpV, imp: t.impA }
}
/** La tensión de batería que da por buena la ficha: del 94 % al 109 % de la nominal. */
export const bateriaDeFicha = (f: Api.FichaSistema) => tecnica(f, 'bateria')
export function limitesDeFicha(f: Api.FichaSistema): Limites {
  const t = tecnica(f, 'inversor'), p = panelDeFicha(f), E = entradasDe(f.sistema)
  return { vMax: t?.tensionMaxV ?? null, mppt: t && t.mpptMinV !== null && t.mpptMaxV !== null ? [t.mpptMinV, t.mpptMaxV] : null, aMax: t?.corrientePorEntradaA ?? null, vPanel: p?.voc ? Math.max(...E.map((e) => e.serie)) * p.voc : null }
}
/** El umbral de una lectura, el de la ficha del equipo o el de seguridad. */
export const limiteDeFicha = (f: Api.FichaSistema, clave: string) => { for (const e of f.equipos) for (const l of e.lecturas) if (l.clave === clave && l.limite) return l.limite; return null }

export function sistemaDeFicha(f: Api.FichaSistema, hoy: number, semilla: number, nubes: number): Sistema {
  const s = f.sistema, via = s.monitoreo?.salida ? VIA[s.monitoreo.salida] : undefined, porId = new Map<string, Equipo>()
  for (const e of s.equipos) { const q = equipoDe(e, hoy, via, hablaDe(f.monitoreo.diagnostico)); if (!q) continue; const y = porId.get(q.id); if (y) y.cantidad += q.cantidad; else porId.set(q.id, q) }
  const orden = ['paneles', 'inversor', 'bateria', 'medidor', 'link'] as const, hay = porId.has('bateria') || f.sistema.situacion.bateria !== 'no_tiene' && s.tipo !== 'inyeccion'
  if (!porId.has('paneles')) porId.set('paneles', { id: 'paneles', nombre: 'Paneles', marca: '', modelo: '', cantidad: NaN, garantia: NaN, de: NaN })
  if (!porId.has('inversor')) porId.set('inversor', { id: 'inversor', nombre: 'Inversor', marca: '', modelo: 'Inversor', cantidad: 1, garantia: NaN, de: NaN })
  if (hay && !porId.has('bateria')) porId.set('bateria', { id: 'bateria', nombre: 'Batería', marca: '', modelo: 'Batería', cantidad: 1, garantia: NaN, de: NaN })
  const dato = (k: string) => { const v = f.lectura?.valores[k]; return typeof v === 'number' ? v : NaN }
  return {
    id: s.id, nombre: s.nombre, sector: s.sector, escena: s.escena, tipo: s.tipo, tarifa: NaN, costo: NaN, ahorrado: NaN,
    planta: { kwp: s.potenciaKwp ?? NaN, inversorKw: s.potenciaInversorKw ?? NaN, bateriaKwh: hay ? s.almacenamientoKwh ?? HAY : 0, tipo: s.tipo, consumo: NaN, semilla, nubes },
    salud: { total: f.salud.puntaje ?? NaN, partes: f.salud.componentes.map((c) => ({ id: c.clave, nombre: c.etiqueta, valor: c.puntaje ?? NaN })) },
    ciclos: dato('bateria.ciclos'), soh: dato('bateria.soh'), equipos: orden.flatMap((k) => porId.get(k) ?? []), apagones: [],
    visita: { dia: NaN, mes: '', semana: '', hora: NaN, tecnico: '' }, contrato: { nombre: s.contrato?.nombre ?? '', vence: '', queda: NaN },
    entradas: entradasDe(s),
  }
}

// ── Lecturas ──
type Lee = (clave: string) => number | null
const con = (E: readonly Entrada[], lee: Lee, caido: number): L => {
  const pv = kw(lee('pv.potencia')), inv = kw(lee('inversor.potencia'))
  return {
    strings: E.map((e, i) => {
      const v = e.mppt === null ? null : lee(`pv.${e.mppt}.tension`), a = e.mppt === null ? null : lee(`pv.${e.mppt}.corriente`), p = e.mppt === null ? pv : kw(lee(`pv.${e.mppt}.potencia`)) ?? (v === null || a === null ? null : (v * a) / 1000)
      return { nombre: e.nombre, n: e.n, serie: e.serie, v, a, kw: p, caido: i === caido }
    }),
    inversorTemp: lee('inversor.temperatura'), disipadorTemp: lee('inversor.disipador.temperatura'), inversorKw: pv === null && inv === null ? null : Math.max(pv ?? 0, Math.abs(inv ?? 0)),
    bateriaV: lee('bateria.tension'), bateriaA: lee('bateria.corriente'), bateriaTemp: lee('bateria.temperatura'), celdaMax: lee('bateria.celda.max'), celdaMin: lee('bateria.celda.min'),
    calleV: lee('red.tension'), calleHz: lee('red.frecuencia'),
  }
}
export const lecturasDeAhora = (E: readonly Entrada[], l: Api.Lectura | null, caido: number) => con(E, (k) => { const v = l?.valores[k]; return typeof v === 'number' ? v : null }, caido)
export const lecturasDeCurvas = (E: readonly Entrada[], C: ReadonlyMap<string, Curva>, i: number, caido: number) => con(E, (k) => C.get(k)?.[i] ?? null, caido)
/** Lo que hace falta pedir para dibujar cualquier parámetro de este sistema, de ocho en ocho, y solo lo que su inversor da. */
export function clavesDe(E: readonly Entrada[], da: (k: string) => boolean): string[][] {
  const K = [...E.flatMap((e) => (e.mppt === null ? [] : [`pv.${e.mppt}.corriente`, `pv.${e.mppt}.tension`, `pv.${e.mppt}.potencia`])), 'pv.potencia', 'inversor.potencia', 'inversor.temperatura', 'inversor.disipador.temperatura', 'red.tension', 'red.frecuencia', 'bateria.tension', 'bateria.corriente', 'bateria.temperatura', 'bateria.celda.max', 'bateria.celda.min'].filter(da)
  return Array.from({ length: Math.ceil(K.length / 8) }, (_, i) => K.slice(i * 8, i * 8 + 8))
}
/** La tensión nominal que toca comparar con lo que mide el inversor: entre fases o de fase a neutro, la que quede más cerca. Solo con la red anotada: lo deducido de lo medido no puede juzgar lo medido. */
export function nominalDe(red: Api.Acometida | null | undefined, medida: number | null): number | null {
  if (red?.origen !== 'anotada') return null
  const V = [red.tensionFasesV, red.tensionNeutroV].filter((v): v is number => v !== null); return V.length ? V.reduce((a, b) => (medida !== null && medida > 60 && Math.abs(Math.log(medida / b)) < Math.abs(Math.log(medida / a)) ? b : a)) : null
}
