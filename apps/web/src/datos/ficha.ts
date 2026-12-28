import type { Api } from '@electsun/contratos'
import { casoDeFicha, principal as principalDe, puestaDeFicha, type PasoPuesta } from '../fuentes/real/adaptar/caso.ts'
import { hallazgoDe, hechosDe, rato, TIPOS } from '../fuentes/real/adaptar/historial.ts'
import { barras, cortesDeFicha, llegadas, type Llegada } from '../fuentes/real/adaptar/monitoreo.ts'
import { garantiaDe, hablaDe, idDe, placaDe } from '../fuentes/real/adaptar/sistema.ts'
import { conHora, corta, cuandoFue, deTs, diaDe, fechaDe, medianoche, relojDe } from '../fuentes/real/adaptar/tiempo.ts'
import { falloDe, hora, leer, visto } from '../fuentes/real/tienda.ts'
import { redDe, type Red } from './red.ts'
import { balance, num, sol, suma, sumaEntera, type Curva, type Dia, type Van } from './modelo.ts'
import { diaFlota, estadoDe, FLOTA, hace, itemPor, linkDeItem, rindeHasta, sistemaDe, type Item } from './flota.ts'
import { claveDe } from './parametros.ts'
import { caidoDe, calleDe, diaDeSistema, diasDeEnergia, fichaDe, finDe, lecturas, limiteDe, limitesDe, nombresDe, ultimaDe, type Equipo, type L, type Sistema } from './sistemas.ts'

/** Todo lo que la ficha de un sistema enseña además de sus lecturas. Lo que no se sabe es nulo, `NaN` o «—». */
export { desdeCuando } from '../fuentes/real/adaptar/tiempo.ts'
/** Un aviso abierto, igual en todas partes: «Hoy, 9:40 am» y «lleva 1 h 56». */
export const cuandoCaso = (c: Pick<Caso, 'desde' | 'hace'>) => ({ cuando: c.desde === '—' ? '' : /^\d{1,2}(:\d\d)?\s[ap]m$/.test(c.desde) ? `Hoy, ${c.desde}` : c.desde[0]!.toUpperCase() + c.desde.slice(1), lapso: !c.hace || /seguidos/.test(c.hace) ? c.hace : `lleva ${c.hace}` })
export const fechaHace = (d: number, anio = true) => (Number.isFinite(d) ? corta(hora.dia - Math.round(d), anio) : '—')
export const haceTexto = (d: number) => (!Number.isFinite(d) ? '—' : d < 1 ? 'hoy' : d < 2 ? 'ayer' : d < 45 ? `hace ${Math.round(d)} días` : d < 700 ? `hace ${Math.round(d / 30.4)} meses` : `hace ${num(d / 365, 1)} años`)
/** Días que lleva instalado. */
export const edadDe = (x: Item) => { const i = fichaDe(x.id)?.sistema.instalado; return i ? hora.dia - diaDe(i) : NaN }

// ── Diagnóstico ──
export type Nota = 'bien' | 'aviso' | 'mal' | 'sin'
/** Una comprobación automática. `a` y `b`: los extremos de la regla. `ok`: el tramo bueno; nulo si no se sabe cuál es. `eq`: a qué equipo lleva. */
export interface Revision { id: string; nombre: string; nota: Nota; v: number | null; dec: number; u: string; a: number; b: number; ok: [number, number] | null; eq: string; pie?: string; /** Lo que se dice al tocarla, en vez de ir al equipo. */ dice?: string }
export const ENTRA = -1
export type TipoPaso = 'corta' | 'cero' | 'mide'
export interface Paso { n: number; tipo: TipoPaso; rot: string; en: string; k?: number; j?: number; que: string; espera: string; peligro?: boolean; toca?: boolean }
/** Una medida y lo que debería dar. No es un paso: no dice cómo ni en qué orden. */
export interface Medir { id: string; que: string; espera: string }
export interface Caso {
  titulo: string; desde: string; hace: string; tono: 'mal' | 'sol' | 'cal' | 'bat'; prueba: 'strings' | 'apagon' | 'mudo' | 'calor' | 'dias' | 'puesta' | 'curva' | 'inversor' | 'sinlink' | 'suelto'; /** Hora de hoy en que empezó; 0 si fue antes. */ desdeH?: number; datos: { v: string; u?: string; t: string }[]; antes?: string; pasos: Paso[]; lleva: { id: string; nombre: string; n: number; pieza?: boolean }[]
  /** Los parámetros que se dibujan cuando `prueba` es `curva`. */
  /** Lo demás que pide ojo en la misma planta, cada cosa en su equipo. */ tambien?: { t: string; en: string }[]; /** Hay pasos guardados hasta que un técnico los revise. */ pendiente?: boolean
  linea?: string[]; medir?: Medir[]; toca?: ('continua' | 'alterna' | 'bateria')[]; vecinos?: { id: string; nombre: string; km: number; luz: boolean | null }[]; clave?: Api.ClaveCaso; /** La que se abre para saber más. */ alertaId?: string
}
/** De noche no hay corriente que mirar: las pruebas del techo son las del mediodía. */
export const horaTecho = (h: number) => (sol(h).altura > 8 ? h : 12)
/** Última hora con lecturas. */
export const corteDe = (x: Item, _ahora: number) => finDe(x.id, estadoDe(x))
export const cargando = (x: Item) => !fichaDe(x.id)

export function casoDe(x: Item, _ahora: number): Caso | null {
  const f = fichaDe(x.id); if (!f) return null
  if (x.sinLink && !f.casos.length && !f.puesta) return { titulo: 'Sin monitoreo', desde: '—', hace: '', tono: 'cal', prueba: 'sinlink', datos: [], pasos: [], medir: [], toca: [], lleva: [] }
  const s = sistemaDe(x), i = caidoDe(s), E = s.entradas ?? [], W = E.map(placaDe), n = W.every((w) => w !== null) ? W as number[] : E.map((e) => e.n), tot = n.reduce((a, w) => a + w, 0)
  const c = casoDeFicha(f, hora.dia, hora.ms, hora.zona, i >= 0 && tot ? n[i]! / tot : null), id = principalDe(f.casos)?.alertaId
  return c && id ? { ...c, alertaId: id } : c
}
/** Marcado a mano como averiado, y por qué. */
export const averiaDe = (x: Item) => fichaDe(x.id)?.sistema.averiado ?? null
/** Lo que nadie ha medido todavía en un sistema sin Electsun Link. Lo que se midió en una visita cuenta como medido. */
export const porMedirDe = (x: Item, red: Red | null = redDe(x)) => { const V = historialDe(x).filter((q) => q.medidas || q.strings), hay = (r: RegExp) => V.some((q) => q.medidas?.some((m) => r.test(m.t))); return [...(x.tipo === 'aislado' ? [] : [{ t: 'Red de la casa', on: red?.origen === 'anotada', eq: 'medidor' }]), { t: 'Tensión y corriente de cada string', on: V.some((q) => q.strings), eq: 's0' }, { t: 'Aislamiento y tierra', on: hay(/aislamiento/i), eq: 'inversor' }, ...(x.planta.bateriaKwh ? [{ t: 'Batería y respaldo', on: hay(/bater|celda|respaldo/i), eq: 'bateria' }] : [])] }
export const puestaDe = (x: Item, _ahora: number, _red?: Red | null): PasoPuesta[] => { const f = fichaDe(x.id); return f ? puestaDeFicha(f, hora.dia, hora.ms) : [] }

const ORDEN = { mal: 0, aviso: 1, sin: 2, bien: 3 }
export function revisionesDe(x: Item, ahora: number, _red?: Red | null): Revision[] {
  const f = fichaDe(x.id); if (!f?.lectura && !f?.monitoreo.monitoreo) return []
  // Sin una lectura de ahora se enseña la última que llegó, con su hora, y ninguna marca dice que esté bien.
  const u = ultimaDe(x.id), vale = !!u?.vale, tu = u ? deTs(u.l.ts, hora.zona) : null, vieja = vale || !tu ? undefined : cuandoFue(tu, hora.dia)
  const s = sistemaDe(x), d = diaFlota(x, ahora), e = estadoDe(x), H = vale ? corteDe(x, ahora) : tu?.dia === hora.dia ? Math.min(hora.h, tu.h) : 0, hoy = H > 0, ht = !hoy ? 0 : Math.min(H, sol(H).altura > 8 ? H : 12), l = lecturas(s, d, H, e), T = lecturas(s, d, ht, e), lim = limitesDe(s), S = nombresDe(s), malo = caidoDe(s), noche = ht !== H
  const lee = (k: string, de: number | null) => (vale ? de : typeof u?.l.valores[k] === 'number' ? (u.l.valores[k] as number) : null), pie = hoy && noche ? 'a las 12 pm' : vieja
  // Lo que el equipo no da no es una revisión pendiente: no hay nada que esperar. Sin ninguna lectura aún no se sabe qué da.
  const da = (k: string) => !u || typeof u.l.valores[k] === 'number'
  const n = (v: number | null, bien: (v: number) => boolean, casi: (v: number) => boolean = () => false): Nota => (v === null ? 'sin' : bien(v) ? 'bien' : casi(v) ? 'aviso' : 'mal'), R: Revision[] = []
  if (S.length > 1 && !x.averia) {
    const q = leer('stringsSistema', { id: x.id, consulta: { periodo: 'dia' } }, 10 * 60_000), D = (q?.entradas ?? []).map((z) => z.diferenciaPeriodo.valor), peor = D.reduce<number | null>((a, v) => (v !== null && (a === null || Math.abs(v) > Math.abs(a)) ? v : a), null)
    if (malo >= 0) R.push({ id: 'strings', nombre: `${S[malo]}, contra los demás`, nota: 'mal', v: -100, dec: 0, u: '%', a: -100, b: 20, ok: [-5, 5], eq: `s${malo}` })
    else if (peor !== null) R.push({ id: 'strings', nombre: 'Equilibrio de strings', nota: n(Math.abs(peor) * 100, (v) => v < 5, (v) => v < 15), v: Math.abs(peor) * 100, dec: 1, u: '%', a: 0, b: 20, ok: [0, 5], eq: `s${Math.max(0, D.indexOf(peor))}` })
  }
  const rinde = hoy ? rindeHasta(x, d, Math.round(H * 6)) : null
  // Sin pronóstico la cifra se enseña, pero no juzga: un día normal no dice nada de las nubes de hoy.
  const parte = d.contador?.sol === null ? d.contador.vanSol : null, normal = rinde !== null && !!d.normal
  R.push({ id: 'rinde', nombre: 'Contra lo esperado hoy', nota: normal ? 'sin' : n(rinde, (v) => v > 0.85, (v) => v > 0.7), v: rinde === null ? null : rinde * 100, dec: 0, u: '%', a: 40, b: 120, ok: normal ? null : [85, 115], eq: 'inversor', pie: parte ? `Solo ${parte.leidos} de ${parte.de} inversores` : vieja && hoy ? vieja.replace(/^a/, 'hasta') : undefined, dice: normal ? 'Sin pronóstico: contra un día normal de la época' : undefined })
  const V = T.strings.map((q) => q.v).filter((v): v is number => v !== null && v > 0), vMin = V.length ? Math.min(...V) : null
  if (!u || s.entradas?.some((q) => q.mppt !== null && da(`pv.${q.mppt}.tension`))) R.push({ id: 'mppt', nombre: 'Tensión de los strings', nota: !lim.mppt ? 'sin' : n(vMin, (v) => v > lim.mppt![0] && v < lim.mppt![1]), v: vMin, dec: 0, u: 'V', a: 0, b: lim.vMax ?? (lim.mppt?.[1] ?? 600) * 1.1, ok: lim.mppt, eq: 's0', pie })
  const tope = (k: string, d2: number) => limiteDe(x.id, k)?.max ?? d2, ti = lee('inversor.temperatura', l.inversorTemp), tb = lee('bateria.temperatura', l.bateriaTemp), mi = tope('inversor.temperatura', 75), mb = tope('bateria.temperatura', 45)
  if (da('inversor.temperatura')) R.push({ id: 'inversor', nombre: x.averia ? 'Inversor parado' : 'Inversor', nota: x.averia ? 'mal' : n(ti, (v) => v < mi - 10, (v) => v < mi), v: ti, dec: 0, u: '°C', a: 0, b: mi + 15, ok: [0, mi - 10], eq: 'inversor', pie: vieja })
  if (s.planta.bateriaKwh) {
    const hi = lee('bateria.celda.max', l.celdaMax), lo = lee('bateria.celda.min', l.celdaMin), mv = hi !== null && lo !== null ? (hi - lo) * 1000 : null
    if (da('bateria.temperatura')) R.push({ id: 'bateria', nombre: 'Batería', nota: n(tb, (v) => v < mb - 5, (v) => v <= mb), v: tb, dec: 0, u: '°C', a: 0, b: mb + 15, ok: [0, mb], eq: 'bateria', pie: vieja })
    if (da('bateria.celda.max') && da('bateria.celda.min')) R.push({ id: 'celdas', nombre: 'Diferencia entre celdas', nota: n(mv, (v) => v < 30, (v) => v < 60), v: mv, dec: 0, u: 'mV', a: 0, b: 60, ok: [0, 30], eq: 'bateria', pie: vieja })
  }
  if (s.tipo !== 'aislado') {
    const r = calleDe(s, H, x.estado === 'sinluz'), v = x.estado === 'sinluz' ? 0 : lee('red.tension', r.tension), q = bandaCalle(r.nominal ?? null)
    if (x.estado === 'sinluz' || da('red.tension')) R.push({ id: 'calle', nombre: 'Tensión de red', nota: !q ? 'sin' : n(v, (z) => z > q.ok[0] && z < q.ok[1], (z) => z > q.a), v, dec: 0, u: 'V', a: x.estado === 'sinluz' ? 0 : q?.a ?? 0, b: q?.b ?? 300, ok: q?.ok ?? null, eq: 'medidor', pie: vieja ?? (q ? undefined : 'falta anotar la red') })
  }
  const k = linkDeItem(x); R.push({ id: 'link', nombre: 'Lecturas que llegan', nota: !k.enLinea ? 'mal' : n(k.llegan, (v) => v > 97, () => true), v: k.llegan, dec: 1, u: '%', a: 80, b: 100, ok: [97, 100], eq: 'link' })
  return (vale ? R : R.map((r) => (r.nota === 'bien' ? { ...r, nota: 'sin' as const } : r))).sort((a, b) => ORDEN[a.nota] - ORDEN[b.nota])
}
/** Lo que se da por bueno en una red de esa tensión: lo mismo que pide el servidor al medir (`docs/api-cambios-08b.md`). */
export const bandaCalle = (nominal: number | null) => (nominal === null ? null : { a: Math.round((nominal * 0.833) / 5) * 5, b: Math.round((nominal * 1.125) / 5) * 5, ok: (nominal === 240 ? [208, 252] : [Math.round(nominal * 0.9), Math.round(nominal * 1.1)]) as [number, number], nominal })
export const aireDe = (_s: Sistema, _h: number): number | null => null
/** Los de cerca dicen si el apagón es de la calle o de la casa. */
export const vecinosDe = (x: Item, c?: Caso | null) => (c ?? casoDe(x, hora.h))?.vecinos?.map((v) => ({ x: itemPor(v.id) ?? { ...x, id: v.id, nombre: v.nombre }, km: v.km, luz: v.luz })) ?? []

/** Lo que compone la salud. Lo que no se pudo calcular no sale. */
export const partesDe = (x: Item): { t: string; v: number }[] => (x.salud === null ? [] : (fichaDe(x.id)?.salud.componentes ?? []).filter((c) => c.puntaje !== null).map((c) => ({ t: c.clave === 'equipos' ? 'Equipos' : c.etiqueta, v: c.puntaje! })))
/** De dónde sale la nota: cada parte con lo que pesa (de 100, entre las que se pudieron calcular) y por qué. */
export interface Porque { id: string; t: string; v: number | null; peso: number | null; dice: string }
export const porqueSalud = (x: Item): { total: number | null; partes: Porque[]; /** Algo grave sin arreglar le pone tope. */ tope: boolean } | null => {
  const s = fichaDe(x.id)?.salud; if (!s?.componentes.length) return null
  const con = s.componentes.filter((c) => c.puntaje !== null), P = con.reduce((a, c) => a + c.peso, 0)
  return { total: s.puntaje, tope: s.puntaje !== null && P > 0 && s.puntaje < Math.round(con.reduce((a, c) => a + c.peso * c.puntaje!, 0) / P), partes: s.componentes.map((c) => ({ id: c.clave, t: c.clave === 'equipos' ? 'Equipos' : c.etiqueta, v: c.puntaje, peso: c.puntaje === null ? null : Math.round((c.peso / P) * 100), dice: c.explicacion })) }
}
/** Desde cuándo habrá salud, en un sistema recién instalado. */
export const saludDesde = (x: Item) => { const d = fichaDe(x.id)?.puesta?.saludDesde; return d ? corta(diaDe(d), false) : null }

// ── Días ──
const e6 = (d: Dia, i: number) => (i ? sumaEntera(d.esperado.slice(0, i)) : null)
/** Los últimos 30 días y hoy: medido contra esperado. */
export function diasDe(x: Item, ahora: number): { k: number; t: string; v: number | null; e: number | null }[] {
  const d = diaFlota(x, ahora), k = Math.round(corteDe(x, ahora) * 6), hoy = { k: 0, t: 'Hoy', v: balance(d, k).sol, e: e6(d, k) }
  return [...energia(x, 30).map((q) => ({ k: q.k, t: fechaHace(q.k, false), v: q.pv, e: q.esperado })), hoy]
}
/** Sin los días de antes de instalarlo. */
const energia = (x: Item, n: number) => { const edad = edadDe(x), L = diasDeEnergia(x.id).slice(-n); return Number.isFinite(edad) ? L.filter((q) => q.k <= edad) : L }
export interface EnergiaDia { /** Días que hace. */ k: number; /** Faltó algún inversor: `pv` es lo que sumaron los demás. */ van?: Van | null; t: string; pv: number | null; e: number | null; casa: number | null; /** `casa` lleva «≈». */ calculada?: boolean; entra: number | null; saca: number | null; sale: number | null; compra: number | null; perdida: number | null }
export function energiaDe(x: Item, ahora: number, n: number): EnergiaDia[] {
  const k = Math.round(corteDe(x, ahora) * 6), d = diaFlota(x, ahora), b = balance(d, k)
  return [...energia(x, n).map((q) => ({ k: q.k, van: q.van, t: fechaHace(q.k, false), pv: q.pv ?? q.van?.v ?? null, e: q.esperado, casa: q.casa, calculada: q.calculada, entra: q.cargada, saca: q.sacada, sale: q.entregada, compra: q.comprada, perdida: q.perdida })), { k: 0, van: b.van, t: 'Hoy', pv: b.sol, e: e6(d, k), casa: b.casa, calculada: d.contador?.casaMedida === false, entra: b.solBateria, saca: b.bateriaSale, sale: b.solCalle, compra: b.comprada, perdida: b.perdida }]
}
/** Cada entrada contra la mediana de sus iguales, día a día. 1 = pareja; nulo si no hay con quién compararla. `luz` es lo bueno que fue el día. */
export function stringsPorDia(x: Item, ahora: number, n: number): { t: string; luz: number; v: (number | null)[] }[] {
  const E = energiaDe(x, ahora, n), top = Math.max(0.1, ...E.map((q) => q.pv ?? 0)), q = leer('stringsSistema', { id: x.id, consulta: { periodo: 'mes' } }, 3_600_000), S = nombresDe(sistemaDe(x)), dias = new Map((q?.ts ?? []).map((ts, i) => [hora.dia - deTs(ts, hora.zona).dia, i]))
  return E.map((d, j) => { const i = dias.get(E.length - 1 - j); return { t: d.t, luz: (d.pv ?? 0) / top, v: S.map((_, k) => { const z = i === undefined ? null : q?.entradas[k]?.diferencia[i] ?? null; return z === null ? null : 1 + z }) } })
}
/** Otro día del mismo sistema, para comparar: ayer, o el que más ha producido. */
export function otroDia(x: Item, cual: 'ayer' | 'mejor'): Dia {
  if (cual === 'ayer') return diaDeSistema(x.id, hora.dia - 1)
  const r = leer('rendimiento', { id: x.id, consulta: { periodo: 'mes' } }, 3_600_000)?.record; return r ? diaDeSistema(x.id, diaDe(r.fecha)) : diaDeSistema('')
}
/** Extremos por día de un parámetro, en los últimos `n` días. Nulo el día sin lecturas. */
export function extremosDe(x: Item, id: string, n: number, _f?: (l: L, d: Dia, h: number) => number | null): { t: string; min: number | null; max: number | null; med: number | null }[] {
  // La media de un string cuenta la noche, que es cero: no dice nada.
  const s = sistemaDe(x), c = claveDe(s, id), dias = energia(x, n), soloDeDia = /^[av]\d/.test(id)
  const q = c && leer('series', { id: x.id, consulta: { claves: c.clave, intervalo: 'dia', desde: new Date(medianoche(hora.dia - n, hora.zona)).toISOString(), hasta: new Date(medianoche(hora.dia, hora.zona)).toISOString() } }, 3_600_000), z = q?.series[0], I = new Map((q?.ts ?? []).map((ts, i) => [hora.dia - deTs(ts, hora.zona).dia, i])), g = (v: number | null | undefined) => (v === null || v === undefined || !c ? null : v * c.k)
  return dias.map((d) => { const i = I.get(d.k); return { t: fechaHace(d.k, false), min: i === undefined ? null : g(z?.minimos?.[i]), max: i === undefined ? null : g(z?.maximos?.[i]), med: i === undefined || soloDeDia ? null : g(z?.valores[i]) } })
}

// ── Equipos ──
export interface Puesto { /** Las filas de la ficha que junta, para anotar en todas. */ ids?: string[]; id: string; e: Equipo; serie: string; dias: number; quien: string; garantia: { dias: number; de: number }; /** Nadie anotó cuánto dura: no es que haya vencido. */ sinGarantia?: boolean; /** Con más de un modelo de panel, los strings que llevan este. */ strings?: number[]; firmware?: string; nota?: string; nuevo?: boolean; /** Los strings del diagrama que llevan este panel. */ cuerdas?: string[] }
/** Cada equipo con su serie, quién lo puso y lo que le queda de garantía. Dos modelos distintos son dos equipos. */
export function puestosDe(x: Item): Puesto[] {
  const f = fichaDe(x.id); if (!f) return []
  const s = sistemaDe(x), T = f.sistema.equipos, E = s.entradas ?? []
  return s.equipos.flatMap((junto) => { const M = new Map<string, typeof T>(); for (const q of T) if (idDe(q.tipo) === junto.id) { const k = `${q.marca}|${q.modelo}`; M.set(k, [...(M.get(k) ?? []), q]) } return [...M.values()].map((G) => ({ G, junto, e: M.size < 2 ? junto : { ...junto, marca: G[0]!.marca, modelo: G[0]!.modelo, cat: G[0]!.catalogoId ?? undefined, cantidad: G.reduce((a, q) => a + q.cantidad, 0), uuid: G[0]!.id } })) }).flatMap(({ G, e, junto }) => {
    const q = G[0]!, g = garantiaDe(q, hora.dia), m = f.equipos[T.indexOf(q)], cuerdas = e.id === 'paneles' ? E.flatMap((z, i) => (z.grupos.some((y) => G.some((p) => p.id === y.id)) ? [`s${i}`] : [])) : undefined
    return [{ id: e.id, ids: G.map((z) => z.id), e, serie: q.serie ?? '—', dias: q.instalado ? hora.dia - diaDe(q.instalado) : NaN, quien: q.instaladoPor ?? '—', garantia: { dias: g?.dias ?? NaN, de: g?.de ?? NaN }, sinGarantia: !Number.isFinite(g?.dias) || undefined, strings: junto.modelo !== e.modelo && cuerdas?.length ? cuerdas.map((c) => +c.slice(1)) : undefined, firmware: (e.id === 'link' ? f.sistema.monitoreo?.version : m?.firmware) ?? undefined, nota: q.notas ?? undefined, nuevo: !!m?.cambiado, cuerdas }]
  })
}
export const venceDe = (x: Item): Equipo['id'] => { const P = puestosDe(x).filter((p) => Number.isFinite(p.garantia.dias)).sort((a, b) => a.garantia.dias - b.garantia.dias); return P[0]?.e.id ?? 'inversor' }

// ── Historial ──
export interface Hallazgo { titulo: string; gravedad: 'baja' | 'media' | 'alta'; estado: 'abierto' | 'resuelto' | 'en cotización'; eq: string }
/** `url`: la que subió el técnico. `lugar`: de qué parte es, para juntar el antes con el después. */
export interface Foto { t: string; url?: string; lugar?: string; pieza?: string; estado?: string; antes?: boolean; escena?: [number, number] }
export interface Hecho { id: string; hace: number; /** De un aviso: su gravedad. */ g?: Exclude<Tono, 'bien'>; /** De un aviso: cuándo empezó, con su hora; hasta cuándo, y lo que duró o lleva. */ cuando?: string; hasta?: string; lapso?: string; que: 'visita' | 'puesta' | 'cambio' | 'aviso' | 'cotizacion'; titulo: string; quien: string; eq?: string; dura?: number; salud?: number; detalle?: string; medidas?: { t: string; v: string; mal?: boolean }[]; strings?: number[]; /** Hacia dónde mira cada string. Los que miran distinto no se comparan entre sí. */ caras?: string[]; fotos?: Foto[]; hallazgos?: Hallazgo[]; de?: string; a?: string; visita?: string }
export function historialDe(x: Item): Hecho[] {
  const p = leer('historial', { id: x.id, consulta: { tipos: TIPOS, porPagina: 60 } }, 5 * 60_000); if (!p) return []
  const f = fichaDe(x.id), F = p.filas.some((q) => q.visita?.fotos) ? leer('fotosSistema', { id: x.id, consulta: { porPagina: 100 } }, 30 * 60_000) : undefined, S = f?.sistema.equipos ?? []
  return hechosDe(p.filas, F?.filas ?? [], f?.sistema.strings ?? [], hora.zona, hora.dia, (id) => { const e = S.find((q) => q.id === id); return e && idDe(e.tipo) }, hora.ms)
}
/** El último aviso, abierto o pasado. */
export function ultimoAvisoDe(x: Item): Hecho | undefined { const p = leer('historial', { id: x.id, consulta: { tipos: 'alerta', porPagina: 1 } }, 5 * 60_000); return p && hechosDe(p.filas, [], [], hora.zona, hora.dia, () => undefined, hora.ms)[0] }
let ultimos: { R: unknown[]; dia: number; v: Map<string, Hecho> } | null = null
/** Las visitas, los cambios y los papeles hasta ese momento hacia atrás, por su id, con sus medidas y sus fotos. `falta`: queda algo por llegar. */
export function hechosHasta(x: Item, ms: number): { M: Map<string, Hecho>; falta: boolean } {
  const P: Api.PaginaHistorial[] = [], F: Api.PaginaFotos[] = [], dia = fechaDe(deTs(new Date(ms).toISOString(), hora.zona).dia); let falta = false
  for (let n = 1; n <= 40; n++) { const p = leer('historial', { id: x.id, consulta: { tipos: TIPOS, porPagina: 60, ...(n > 1 && { pagina: n }) } }, 5 * 60_000); if (!p) { falta = true; break } P.push(p); const u = p.filas.at(-1); if (n * p.porPagina >= p.totalFilas || !u || Date.parse(u.ts) < ms) break }
  if (P.some((p) => p.filas.some((q) => q.visita?.fotos))) for (let n = 1; n <= 40; n++) { const p = leer('fotosSistema', { id: x.id, consulta: { porPagina: 100, ...(n > 1 && { pagina: n }) } }, 30 * 60_000); if (!p) { falta = true; break } F.push(p); const u = p.filas.at(-1); if (n * p.porPagina >= p.totalFilas || !u || u.fecha < dia) break }
  const f = fichaDe(x.id), S = f?.sistema.equipos ?? [], R = [...P, ...F, f]
  if (ultimos && ultimos.dia === hora.dia && ultimos.R.length === R.length && ultimos.R.every((q, i) => q === R[i])) return { M: ultimos.v, falta }
  const v = new Map(hechosDe(P.flatMap((p) => p.filas), F.flatMap((p) => p.filas), f?.sistema.strings ?? [], hora.zona, hora.dia, (id) => { const e = S.find((q) => q.id === id); return e && idDe(e.tipo) }, hora.ms).map((q) => [q.id, q] as const))
  ultimos = { R, dia: hora.dia, v }; return { M: v, falta }
}
export const abiertosDe = (x: Item) => (fichaDe(x.id)?.hallazgos ?? []).map((h) => ({ ...hallazgoDe(h), id: h.id, hace: hora.dia - diaDe(h.fecha) }))

// ── Servicio ──
export function servicioDe(x: Item) {
  const f = fichaDe(x.id), c = f?.sistema.contrato, queda = c ? diaDe(c.vence) - hora.dia : NaN
  return { plan: c?.nombre ?? null, queda, vence: c ? corta(diaDe(c.vence)) : '—', visitas: c?.visitas?.incluidas ?? null, usadas: c?.visitas?.usadas ?? null,
    cotizaciones: (f?.cotizaciones ?? []).map((q) => ({ n: q.numero, t: q.motivo, estado: q.estado, hace: q.enviada ? hora.dia - deTs(q.enviada, hora.zona).dia : NaN, monto: q.total, moneda: q.moneda ?? undefined })),
    documentos: historialDe(x).filter((q) => q.que === 'visita' || q.que === 'puesta').map((q) => ({ t: q.que === 'puesta' ? 'Informe de la puesta en marcha' : `Informe, ${fechaHace(q.hace, false)}`, d: q.hace, n: 'visita' as const, visita: q.visita ?? null })) }
}
/** A quién llamar por este sistema. */
export const contactoDe = (x: Item) => fichaDe(x.id)?.sistema.contacto ?? null

// ── Monitoreo ──
export function linkDatos(x: Item) {
  const k = linkDeItem(x), f = fichaDe(x.id), m = f?.sistema.monitoreo, g = f?.monitoreo.diagnostico, cola = m?.enCola ?? g?.enCola ?? null
  return { ...k, version: m?.version ?? '—', barras: barras(k.dbm, k.enLinea, k.via === 'Ethernet'), hay: !!m, puerto: [hablaDe(g) === 'RS485' ? g?.baudios : null, g && g.direccion !== null ? `dirección ${g.direccion}` : null].filter(Boolean).join(', ') || '—', cola: (_ahora: number) => cola, hace: (_ahora: number) => hace(m?.ultimaLectura ? (hora.ms - Date.parse(ultimaDe(x.id)?.l.ts ?? m.ultimaLectura)) / 1000 : NaN) }
}
/**
 * Un inversor de un sistema con varios, y el Link que lo lee. Un mismo Link puede leer varios en el cable: entonces `id` se repite
 * y la fila se distingue por `clave`. `calla`: el Link responde, pero ese inversor no.
 */
export interface LinkUno { id: string; clave: string; /** Su dirección Modbus, si el Link lee varios. */ idModbus: number | null; /** Su inversor en la ficha; nulo si aún no se sabe cuál es. */ inversorId: string | null; nombre: string; modelo: string | null; enLinea: boolean; calla: boolean; hace: string }
/** Las filas de un sistema con varios inversores, una por inversor leído. Vacío si hay una sola. */
export function linksDe(x: Item): LinkUno[] {
  const f = fichaDe(x.id), L = f?.sistema.monitoreo?.links ?? [], I = f?.sistema.equipos.filter((e) => e.tipo === 'inversor').map((e) => e.id) ?? [], P = ultimaDe(x.id)?.l.porInversor
  return L.length < 2 ? [] : L.map((q) => { const i = I.indexOf(q.inversorId ?? ''), z = q.inversorId ? P?.[q.inversorId] : undefined, ts = [q.ultimaLectura, z?.ts].filter((t): t is string => !!t).sort().at(-1); return { id: q.linkId, clave: q.idModbus ? `${q.linkId}/${q.idModbus}` : q.linkId, idModbus: q.idModbus ?? null, inversorId: q.inversorId, nombre: i < 0 ? 'Inversor sin saber' : `Inversor ${i + 1}`, modelo: q.inversorDetectado, enLinea: q.enLinea, calla: q.enLinea && i >= 0 && (!z || !!z.antigua), hace: hace(ts ? (hora.ms - Date.parse(ts)) / 1000 : NaN), i } }).sort((a, b) => (a.i < 0 ? 99 : a.i) - (b.i < 0 ? 99 : b.i) || (a.idModbus ?? 0) - (b.idModbus ?? 0)).map(({ i: _i, ...q }) => q)
}
export interface Corte { dia: number; desde: number; hasta: number; que: 'luz' | 'internet' | 'inversor'; tarde: boolean }
export function cortesDe(x: Item, _ahora: number): Corte[] { const f = fichaDe(x.id); return f ? cortesDeFicha(f.monitoreo, hora.zona, hora.dia, hora.h) : [] }
export function llegadasDe(x: Item, _ahora: number): (d: number, i: number) => Llegada { const f = fichaDe(x.id); return f ? llegadas(f.monitoreo, hora.dia) : () => null }
export const NOMBRE_CORTE = { luz: 'Sin red eléctrica', internet: 'Sin lecturas', inversor: 'Sin respuesta del inversor' }
/** Cómo se pinta algo: el rojo es solo de lo crítico. */
export type Tono = Api.Alerta['gravedad'] | 'bien'
/** Sucesos de hoy, para marcarlos en la línea de tiempo. `cuando`: a qué hora; si empezó otro día, también cuál. `dura`: lo que duró o lo que lleva. */
export interface Suceso { h: number; hasta?: number; n: 'sinluz' | 'alerta' | 'info' | 'sindatos' | 'link' | 'termometro' | 'visita'; t: string; g: Tono; /** La alerta que se abre al tocarlo. */ id?: string; /** Quien mira la quitó de aquí. */ oculta?: boolean; cuando?: string; dura?: string }
const CORTOS: Partial<Record<Api.Alerta['asunto'], [Suceso['n'], string]>> = { apagon: ['sinluz', 'Corte de red'], sin_conexion: ['sindatos', 'Sin datos'], voltaje_calle: ['alerta', 'Tensión de red'], suelto_de_calle: ['alerta', 'Desconectado de la red'], bateria_caliente: ['termometro', 'Temperatura alta en la batería'], inversor_caliente: ['termometro', 'Temperatura alta en el inversor'] }
/** Nulo: no toca hoy. */
function deHoy(desde: string, hasta: string | null): Pick<Suceso, 'h' | 'hasta' | 'cuando' | 'dura'> | null {
  const a = deTs(desde, hora.zona), b = hasta ? deTs(hasta, hora.zona) : null; if (a.dia > hora.dia || (b && b.dia < hora.dia)) return null
  return { h: a.dia === hora.dia ? a.h : 0, hasta: b ? (b.dia > hora.dia ? 24 : b.h) : 24, cuando: a.dia === hora.dia ? relojDe(a.h) : conHora(a, hora.dia), dura: b ? rato(Date.parse(hasta!) - Date.parse(desde)) : `lleva ${rato(Math.max(0, hora.ms - Date.parse(desde)))}` }
}
const DE_CALLE = { periodo: 'semana', corridos: 'true' } as const
/** Si ya se sabe todo lo de hoy, para poder decir que no hay nada. Nulo: aún viene. Falso: algo no se pudo traer. */
export function sabeSucesos(x: Item): boolean | null {
  const p = { id: x.id }, deCalle = { ...p, consulta: DE_CALLE }, faltan = [!fichaDe(x.id) && falloDe('fichaSistema', p), !visto('alertas', p) && falloDe('alertas', p), x.tipo !== 'aislado' && !visto('calle', deCalle) && falloDe('calle', deCalle)].filter((q) => q !== false)
  return faltan.length ? (faltan.some((q) => q) ? false : null) : true
}
export function sucesosDe(x: Item, ahora: number): Suceso[] {
  const f = fichaDe(x.id), r: Suceso[] = []; if (!f) return r
  const lasDe = { id: x.id }, sabidas = leer('alertas', lasDe, 5 * 60_000)
  // Hasta saber cuáles ocultó no se enseña ninguna: al recargar, la que ya había quitado salía un momento. Si no se pueden traer, salen.
  if (!sabidas && !falloDe('alertas', lasDe)) return r
  const A = sabidas ?? [], de = (id?: string | null) => { const a = id ? A.find((q) => q.id === id) : undefined; return id ? { id, ...(a?.oculta && { oculta: true }) } : {} }
  for (const c of f.casos) { if (!c.desde || c.clave === 'averiado' || c.clave === 'sin_red' || deTs(c.desde, hora.zona).dia !== hora.dia) continue; const n = c.clave === 'sin_comunicacion' ? 'sindatos' : c.clave.endsWith('_caliente') ? 'termometro' : c.gravedad === 'info' ? 'info' : 'alerta', q = deHoy(c.desde, null)!; r.push({ ...q, hasta: n === 'sindatos' ? 24 : undefined, n, t: n === 'sindatos' ? 'Sin datos' : c.string ? `${c.string.nombre} cae` : c.titulo, g: c.gravedad, ...de(c.alertaId) }) }
  // El apagón que sigue lo dice la situación; los que acabaron, `/calle` y los avisos, con su minuto. De las lecturas salen los que aún no estén ahí: uno de dos minutos no se ve en ellas.
  const sin = f.casos.find((c) => c.clave === 'sin_red'), L = A.filter((a) => a.hasta && a.asunto !== 'garantia' && a.asunto !== 'contrato'), luz: Suceso[] = [], junto = (q: { h: number; hasta?: number }) => luz.some((z) => z.h <= (q.hasta ?? q.h) + 0.2 && (z.hasta ?? z.h) >= q.h - 0.2)
  /** El corte es uno de los que junta la alerta de ese día. */
  const suya = (desde: string) => { const t = Date.parse(desde); return A.find((a) => a.asunto === 'apagon' && t >= Date.parse(a.desde) - 6e4 && t <= (a.hasta ? Date.parse(a.hasta) : hora.ms))?.id }
  const pon = (desde: string, hasta: string | null, g: Tono = 'info') => { const q = deHoy(desde, hasta); if (q && !junto(q)) luz.push({ ...q, n: 'sinluz', t: 'Corte de red', g, ...de(suya(desde)) }) }
  if (sin?.desde) pon(sin.desde, null, sin.gravedad)
  if (x.tipo !== 'aislado') for (const c of leer('calle', { id: x.id, consulta: DE_CALLE }, 30 * 60_000)?.cortes ?? []) if (c.hasta) pon(c.desde, c.hasta)
  for (const a of L) {
    // Uno que junta varias veces va de la primera a la última: esas horas no son lo que duró.
    const varias = /\d veces/.test(a.titulo); if (a.asunto === 'apagon') { if (!varias) pon(a.desde, a.hasta); continue }
    const q = deHoy(a.desde, a.hasta), [n, t] = CORTOS[a.asunto] ?? [a.gravedad === 'info' ? 'info' : 'alerta', a.titulo.replace(/ \d+ veces.*$/, '')]; if (q) r.push({ ...q, ...(varias && { hasta: undefined, dura: /\d+ veces/.exec(a.titulo)![0] }), n: n as Suceso['n'], t, g: a.gravedad, ...de(a.id) })
  }
  const d = diaFlota(x, ahora), i1 = Math.round(corteDe(x, ahora) * 6)
  let a = -1; for (let i = 0; i <= i1; i++) { if (d.sinLuz[i] && a < 0) a = i; if (a >= 0 && (!d.sinLuz[i] || i === i1)) { const q = { h: a / 6, hasta: i / 6 }; if (!junto(q)) luz.push({ ...q, n: 'sinluz', t: 'Corte de red', g: 'info', cuando: relojDe(q.h), dura: `≈ ${rato((q.hasta - q.h) * 36e5)}` }); a = -1 } }
  r.push(...luz)
  if (x.desde !== undefined && x.desde >= 0 && x.desde < 24) r.push({ h: x.desde, n: 'link', t: 'Link en línea', g: 'bien' })
  return r.filter((q) => q.h <= ahora).sort((p, q) => p.h - q.h)
}
/** Las veces que se fue la luz en los últimos siete días. */
export function apagonesDe(s: Sistema): { dia: number; desde: number; hasta: number }[] {
  if (!s.id || s.tipo === 'aislado') return []
  const L = ['mes', ...(new Date(hora.dia * 864e5).getUTCDate() < 8 ? ['antes'] : [])].flatMap((q) => leer('calle', { id: s.id, consulta: { periodo: 'mes', ...(q === 'antes' ? { fecha: new Date((hora.dia - 8) * 864e5).toISOString().slice(0, 10) } : {}) } }, 30 * 60_000)?.cortes ?? [])
  return L.map((c) => { const t = deTs(c.desde, hora.zona); return { dia: t.dia, desde: t.h, hasta: c.hasta ? t.h + (Date.parse(c.hasta) - Date.parse(c.desde)) / 36e5 : 24 + (hora.dia - t.dia) * 24 } })
}
export const REGISTROS = 254
export const cambiadosDe = (_x: Item, _ahora: number): { r: number; t: string; a: string; b: string }[] => []
export type { Curva, Llegada, Sistema }
export { FLOTA }
