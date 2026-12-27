/** La ficha de la API → el sistema de las pantallas y lo que marca cada equipo. Puro. */
import type { Api } from '@electsun/contratos'
import { HAY, type Curva } from '../../../datos/modelo.ts'
import type { Equipo, L, Limites, Panel, Sistema } from '../../../datos/sistemas.ts'
import { parado } from './caso.ts'
import { kw } from './dia.ts'
import { corta, diaDe } from './tiempo.ts'

/** Lo que mide el inversor: una entrada, con uno o más strings colgando de ella. */
export interface Entrada { mppt: number | null; /** Con varios inversores, de cuál es: la entrada 1 de cada uno es otra. */ inversorId?: string | null; nombre: string; ids: string[]; /** Paneles en total y en serie: con dos strings en paralelo no son lo mismo. */ n: number; serie: number; /** Qué panel lleva cada string, juntando los iguales. No hay «el panel del sistema»: cada string puede llevar otro. */ grupos: Grupo[] }
export interface Grupo { id: string; n: number; serie: number; panel: Panel | null }
export function entradasDe(s: Pick<Api.Sistema, 'strings' | 'equipos'>, panel: (id: string) => Panel | null = () => null): Entrada[] {
  const grupos = (S: { id: string; n: number; serie: number }[]) => { const M = new Map<string, Grupo>(); for (const x of S) { const g = M.get(x.id); if (g) { g.n += x.n; g.serie = Math.max(g.serie, x.serie) } else M.set(x.id, { ...x, panel: panel(x.id) }) } return [...M.values()] }
  const inv = s.equipos.filter((e) => e.tipo === 'inversor'), varios = inv.reduce((a, e) => a + e.cantidad, 0) > 1, G = new Map<string, Api.StringPV[]>(), puesto = (x: Api.StringPV) => { const k = inv.findIndex((e) => e.id === x.inversorId); return k < 0 ? inv.length : k }
  for (const x of s.strings) { const k = varios ? `${x.inversorId ?? ''}|${x.mppt}` : String(x.mppt); G.set(k, [...(G.get(k) ?? []), x]) }
  const r = [...G.values()].sort(([a], [b]) => (varios ? puesto(a!) - puesto(b!) : 0) || a!.mppt - b!.mppt).map((S): Entrada => ({ mppt: S[0]!.mppt, ...(varios && { inversorId: S[0]!.inversorId ?? null }), ids: S.map((x) => x.id), nombre: juntos(S.map((x) => x.nombre)), n: S.reduce((a, x) => a + x.enSerie, 0), serie: Math.max(...S.map((x) => x.enSerie)), grupos: grupos(S.map((x) => ({ id: x.panelId, n: x.enSerie, serie: x.enSerie }))) }))
  // Sin strings anotados se enseña el techo entero, que sí se mide.
  const P = s.equipos.filter((e) => e.tipo === 'panel'), n = P.reduce((a, e) => a + e.cantidad, 0)
  return r.length ? r : [{ mppt: null, ids: [], nombre: 'Paneles', n: Math.max(1, n), serie: 1, grupos: grupos(P.map((e) => ({ id: e.id, n: e.cantidad, serie: 1 }))) }]
}
/** «String 3» y «String 4» → «Strings 3 y 4». */
export function juntos(N: string[]) {
  if (N.length < 2) return N[0] ?? ''
  const c = N.map((x) => /^String (.+)$/.exec(x)?.[1]), y = (L: string[]) => `${L.slice(0, -1).join(', ')} y ${L.at(-1)}`
  return c.every((x) => x !== undefined) ? `Strings ${y(c as string[])}` : y(N)
}
const NOMBRE: Record<string, string> = { panel: 'Paneles', inversor: 'Inversor', bateria: 'Batería', medidor: 'Medidor', monitoreo: 'Electsun Link' }
const ID: Record<string, Equipo['id'] | undefined> = { panel: 'paneles', inversor: 'inversor', bateria: 'bateria', medidor: 'medidor', monitoreo: 'link' }
export const idDe = (tipo: string) => ID[tipo]
export const VIA: Record<string, 'Wi-Fi' | 'Ethernet' | 'LTE' | undefined> = { wifi: 'Wi-Fi', ethernet: 'Ethernet', movil: 'LTE' }

const HABLA = { bluetooth: 'Bluetooth', rs485: 'RS485', red: 'Red' } as const
/** Por dónde lee el Link al inversor: lo que dice el servidor o, si no lo dice, el puerto que anunció. Nulo: no se sabe. */
export const hablaDe = (g?: Pick<Api.DiagnosticoMonitoreo, 'puerto' | 'baudios' | 'via'> | null): 'RS485' | 'Bluetooth' | 'Red' | null => { if (g?.via) return HABLA[g.via]; const p = g?.puerto ?? ''; return /^(ble|bluetooth)/i.test(p) ? 'Bluetooth' : p.includes('://') ? 'Red' : p || g?.baudios ? 'RS485' : null }

/** Con el diagnóstico sin llegar, lo que diga el sistema. */
export const loQueHabla = (f: Pick<Api.FichaSistema, 'monitoreo' | 'sistema'> | undefined) => hablaDe(f?.monitoreo.diagnostico) ?? (f?.sistema.monitoreo?.via ? HABLA[f.sistema.monitoreo.via] : null)
/** Un equipo de la API con la forma de las pantallas. Nulo si es de una clase que no se dibuja. */
export function equipoDe(e: Api.EquipoInstalado, hoy: number, via?: string, habla?: string | null): Equipo | null {
  const id = ID[e.tipo]; if (!id) return null
  const g = garantiaDe(e, hoy)
  return { id, cat: e.catalogoId ?? undefined, nombre: NOMBRE[e.tipo]!, marca: e.marca, modelo: id === 'link' ? (habla ? [habla, via === 'Ethernet' ? 'cable de red' : via === 'Wi-Fi' ? 'wifi' : via].filter(Boolean).join(' y ') : NOMBRE.monitoreo!) : e.modelo, cantidad: e.cantidad, garantia: g ? g.dias / 365 : NaN, de: g ? g.de : NaN, uuid: e.id }
}
/** La que antes vence de las que siguen vigentes; si no queda ninguna, la última que venció. Nula si no tiene. */
export function garantiaDe(e: Api.EquipoInstalado, hoy: number) {
  const V = e.garantias.map((g) => diaDe(g.vence) - hoy).sort((a, b) => a - b), dias = V.find((d) => d >= 0) ?? V.at(-1)
  return dias === undefined ? null : { dias, de: e.instalado ? Math.max(1, Math.round((hoy + dias - diaDe(e.instalado)) / 365)) : NaN }
}
const tecnica = <T extends Api.Tecnica['tipo']>(f: Api.FichaSistema, tipo: T) => f.equipos.map((e) => e.tecnica).find((t): t is Extract<Api.Tecnica, { tipo: T }> => t?.tipo === tipo) ?? null
/** El panel de un string, por su `panelId`. */
export const panelDeFicha = (f: Api.FichaSistema) => (id: string): Panel | null => {
  const t = f.equipos[f.sistema.equipos.findIndex((e) => e.id === id)]?.tecnica
  return t?.tipo === 'panel' ? { w: t.potenciaW, voc: t.vocV, isc: t.iscA, vmp: t.vmpV, imp: t.impA } : null
}
const mismo = (a: Panel | null, b: Panel | null) => !!a && !!b && a.w === b.w && a.voc === b.voc && a.isc === b.isc && a.vmp === b.vmp && a.imp === b.imp
/** El panel de una entrada. Nulo si no se conoce o si cuelgan dos distintos: ahí no hay una curva ni un límite que valga para los dos. */
export const panelDeEntrada = (e: Entrada | undefined): Panel | null => (e?.grupos.length && e.grupos.every((g) => mismo(g.panel, e.grupos[0]!.panel)) ? e.grupos[0]!.panel : null)
/** La tensión del string que más alto llega, cada uno con su panel. Nula si de alguno no se sabe. */
export const tensionMayor = (E: readonly Entrada[], k: 'voc' | 'vmp'): number | null => { const V = E.flatMap((e) => e.grupos).map((g) => (g.panel?.[k] ? g.serie * g.panel[k] : null)); return V.length && V.every((v) => v !== null) ? Math.max(...(V as number[])) : null }
/** «6 × 595 W»; con dos paneles distintos en la misma entrada, los dos. */
export const textoPanelesDe = (e: Entrada | undefined) => { if (!e) return ''; const M = new Map<number | null, number>(); for (const g of e.grupos) M.set(g.panel?.w ?? null, (M.get(g.panel?.w ?? null) ?? 0) + g.n); return (M.size ? [...M] : [[null, e.n] as const]).map(([w, n]) => `${n} × ${w ? `${w} W` : 'panel'}`).join(' y ') }
/** Los vatios de placa de una entrada, o nulo si falta alguno. */
export const placaDe = (e: Entrada): number | null => (e.grupos.length && e.grupos.every((g) => g.panel?.w) ? e.grupos.reduce((a, g) => a + g.n * g.panel!.w!, 0) : null)
/** La tensión de batería que da por buena la ficha: del 94 % al 109 % de la nominal. */
export const bateriaDeFicha = (f: Api.FichaSistema) => tecnica(f, 'bateria')
export function limitesDeFicha(f: Api.FichaSistema): Limites {
  const t = tecnica(f, 'inversor'), E = entradasDe(f.sistema, panelDeFicha(f))
  return { vMax: t?.tensionMaxV ?? null, mppt: t && t.mpptMinV !== null && t.mpptMaxV !== null ? [t.mpptMinV, t.mpptMaxV] : null, aMax: t?.corrientePorEntradaA ?? null, porEntrada: t?.corrientesPorEntradaA ?? null, vPanel: tensionMayor(E, 'voc') }
}
/** El umbral de una lectura, el de la ficha del equipo o el de seguridad. */
export const limiteDeFicha = (f: Api.FichaSistema, clave: string) => { for (const e of f.equipos) for (const l of e.lecturas) if (l.clave === clave && l.limite) return l.limite; return null }

/** Dos modelos distintos se dicen los dos; repetidos, una vez. */
const une = (a: string, b: string, con: string) => (!b || a.split(con).includes(b) ? a : a ? `${a}${con}${b}` : b)
export function sistemaDeFicha(f: Api.FichaSistema, hoy: number, semilla: number, nubes: number): Sistema {
  const s = f.sistema, via = s.monitoreo?.salida ? VIA[s.monitoreo.salida] : undefined, porId = new Map<string, Equipo>(), M = new Map<string, NonNullable<Equipo['modelos']>>()
  for (const e of s.equipos) { const q = equipoDe(e, hoy, via, hablaDe(f.monitoreo.diagnostico)); if (!q) continue; const y = porId.get(q.id), L = M.get(q.id) ?? [], ya = L.find((z) => z.modelo === q.modelo && z.marca === q.marca); if (ya) ya.n += q.cantidad; else L.push({ modelo: q.modelo, marca: q.marca, n: q.cantidad }); M.set(q.id, L); if (!y) porId.set(q.id, q); else { y.cantidad += q.cantidad; y.modelo = une(y.modelo, q.modelo, ' y '); y.marca = une(y.marca, q.marca, ' y '); if (q.garantia < y.garantia || Number.isNaN(y.garantia)) Object.assign(y, { garantia: q.garantia, de: q.de }) } }
  for (const [id, L] of M) if (L.length > 1) porId.get(id)!.modelos = L
  const orden = ['paneles', 'inversor', 'bateria', 'medidor', 'link'] as const, hay = porId.has('bateria') || f.sistema.situacion.bateria !== 'no_tiene' && s.tipo !== 'inyeccion'
  if (!porId.has('paneles')) porId.set('paneles', { id: 'paneles', nombre: 'Paneles', marca: '', modelo: '', cantidad: NaN, garantia: NaN, de: NaN })
  if (!porId.has('inversor')) porId.set('inversor', { id: 'inversor', nombre: 'Inversor', marca: '', modelo: 'Inversor', cantidad: 1, garantia: NaN, de: NaN })
  if (hay && !porId.has('bateria')) porId.set('bateria', { id: 'bateria', nombre: 'Batería', marca: '', modelo: 'Batería', cantidad: 1, garantia: NaN, de: NaN })
  const dato = (k: string) => { const v = f.lectura?.valores[k]; return typeof v === 'number' ? v : NaN }
  return {
    id: s.id, nombre: s.nombre, sector: s.sector, escena: s.escena, tipo: s.tipo, tarifa: NaN, costo: NaN, ahorrado: NaN,
    planta: { kwp: s.potenciaKwp ?? NaN, inversorKw: s.potenciaInversorKw ?? NaN, bateriaKwh: hay ? s.almacenamientoKwh ?? HAY : 0, reserva: s.reservaPct ?? undefined, tipo: s.tipo, consumo: NaN, semilla, nubes },
    salud: { total: f.salud.puntaje ?? NaN, partes: f.salud.componentes.map((c) => ({ id: c.clave, nombre: c.etiqueta, valor: c.puntaje ?? NaN })) },
    ciclos: dato('bateria.ciclos'), soh: dato('bateria.soh'), equipos: orden.flatMap((k) => porId.get(k) ?? []), apagones: [],
    visita: { dia: NaN, mes: '', semana: '', hora: NaN, tecnico: '' }, contrato: { nombre: s.contrato?.nombre ?? '', vence: s.contrato ? corta(diaDe(s.contrato.vence), false) : '', queda: s.contrato ? diaDe(s.contrato.vence) - hoy : NaN },
    entradas: entradasDe(s, panelDeFicha(f)), averia: parado(f, Date.parse(f.ts)) ? 'inversor' : undefined,
  }
}

// ── Lecturas ──
type Lee = (clave: string, /** De quién. Sin decirlo, lo del sistema entero. */ inversor?: string | null) => number | null
const con = (E: readonly Entrada[], lee: Lee, caido: number): L => {
  const pv = kw(lee('pv.potencia')), inv = kw(lee('inversor.potencia'))
  return {
    strings: E.map((e, i) => {
      const de = (q: string) => lee(`pv.${e.mppt}.${q}`, e.inversorId), v = e.mppt === null ? null : de('tension'), a = e.mppt === null ? null : de('corriente'), p = e.mppt === null ? pv : kw(de('potencia')) ?? (v === null || a === null ? null : (v * a) / 1000)
      return { nombre: e.nombre, n: e.n, serie: e.serie, placa: placaDe(e), v, a, kw: p, caido: i === caido }
    }),
    inversorTemp: lee('inversor.temperatura'), disipadorTemp: lee('inversor.disipador.temperatura'), inversorKw: pv === null && inv === null ? null : Math.max(pv ?? 0, Math.abs(inv ?? 0)),
    bateriaV: lee('bateria.tension'), bateriaA: lee('bateria.corriente'), bateriaTemp: lee('bateria.temperatura'), celdaMax: lee('bateria.celda.max'), celdaMin: lee('bateria.celda.min'), celdaFria: lee('crudo.bateria.celda.temperaturaMin'), celdaCaliente: lee('crudo.bateria.celda.temperaturaMax'),
    calleV: lee('red.tension'), calleHz: lee('red.frecuencia'),
  }
}
/** Lo que hace falta de una lectura. A una hora pasada se arma con lo guardado de cada inversor. */
export interface Leido { valores: Api.Lectura['valores']; porInversor?: Readonly<Record<string, { antigua: boolean; valores: Api.Lectura['valores'] }>> | null }
export const lecturasDeAhora = (E: readonly Entrada[], l: Leido | null, caido: number) => con(E, (k, i) => { const v = (i === undefined ? l?.valores : i !== null && l?.porInversor?.[i]?.antigua === false ? l.porInversor[i]!.valores : undefined)?.[k]; return typeof v === 'number' ? v : null }, caido)
export const lecturasDeCurvas = (E: readonly Entrada[], C: ReadonlyMap<string, Curva>, i: number, caido: number) => con(E, (k, de) => (de === undefined ? C.get(k)?.[i] ?? null : null), caido)
/** Lo que hace falta pedir para dibujar cualquier parámetro de este sistema, de ocho en ocho, y solo lo que su inversor da. */
export function clavesDe(E: readonly Entrada[], da: (k: string) => boolean): string[][] {
  const K = [...E.flatMap((e) => (e.mppt === null ? [] : [`pv.${e.mppt}.corriente`, `pv.${e.mppt}.tension`, `pv.${e.mppt}.potencia`])), 'pv.potencia', 'inversor.potencia', 'inversor.temperatura', 'inversor.disipador.temperatura', 'red.tension', 'red.frecuencia', 'bateria.tension', 'bateria.corriente', 'bateria.temperatura', 'bateria.celda.max', 'bateria.celda.min'].filter(da)
  return Array.from({ length: Math.ceil(K.length / 8) }, (_, i) => K.slice(i * 8, i * 8 + 8))
}
/** La tensión nominal que toca comparar con lo que mide el inversor: entre fases o de fase a neutro, la que quede más cerca. Solo con la red anotada: lo deducido de lo medido no puede juzgar lo medido. */
export function nominalDe(red: Pick<Api.Acometida, 'origen' | 'tensionFasesV' | 'tensionNeutroV'> | null | undefined, medida: number | null): number | null {
  if (red?.origen !== 'anotada') return null
  const V = [red.tensionFasesV, red.tensionNeutroV].filter((v): v is number => v !== null); return V.length ? V.reduce((a, b) => (medida !== null && medida > 60 && Math.abs(Math.log(medida / b)) < Math.abs(Math.log(medida / a)) ? b : a)) : null
}
