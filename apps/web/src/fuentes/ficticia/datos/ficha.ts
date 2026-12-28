import { azar, balance, dia, duracion, en, ETA, horaDe, N, num, reloj, sol, suma } from './modelo.ts'
import type { Van } from '../../../datos/modelo.ts'
import { pasosFicha, REVISADO } from './corte.ts'
import { calladoHace, diaFlota, estadoDe, FLOTA, kmEntre, linkDeItem, sistemaDe, vivoDe, type Item } from './flota.ts'
import { DESDE_MUDO, FLOJO, NADA } from './plantas.ts'
import { TECNICOS } from './negocio.ts'
import { lineaDe, nombreRed, porLinea, rangoCalle, redDe, type Red } from './red.ts'
import { ayerDe, caidoDe, calleDe, historiaDe, HOY, lecturas, limitesDe, mudosDe, nombresDe, PANEL, stringsDe, deInversor, type Equipo, type Sistema } from './sistemas.ts'

/** Todo lo que la ficha de un sistema enseña además de sus lecturas. Las fechas se cuentan hacia atrás desde hoy, 12 de enero de 2027. */
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const fechaHace = (d: number, anio = true) => { const f = new Date(Date.UTC(2027, 0, HOY - Math.round(d))); return `${f.getUTCDate()} ${MES[f.getUTCMonth()]}${anio ? ` ${f.getUTCFullYear()}` : ''}` }
/** Cuándo pasó un aviso, siempre con su hora: «Hoy, 5:16 pm», «Ayer, 7:20 pm», «24 dic, 3:00 pm». `d`, días atrás. */
export const conHora = (d: number, h: number) => `${d < 1 ? 'Hoy' : d < 2 ? 'Ayer' : fechaHace(d, d > 300)}, ${reloj(h)}`
/** «desde las 5:16 pm», «desde la 1:05 pm», «desde el 24 dic, 3:00 pm», «desde ayer, 7:20 pm». */
export const desdeCuando = (t: string) => !t ? '' : `desde ${/^\d{1,2}(:\d\d)?\s[ap]m$/.test(t) ? (/^1\D/.test(t) ? 'la ' : 'las ') : /^ayer/i.test(t) ? '' : 'el '}${/^ayer/i.test(t) ? t.toLowerCase() : t}`
/** Un aviso abierto, igual en todas partes: «Hoy, 9:40 am» y «lleva 1 h 56». */
export const cuandoCaso = (c: Pick<Caso, 'desde' | 'hace'>) => ({ cuando: /^\d{1,2}(:\d\d)?\s[ap]m$/.test(c.desde) ? `Hoy, ${c.desde}` : c.desde, lapso: c.hace && `lleva ${c.hace}` })
/** El de un sistema, si tiene uno: para las listas, sin abrir su ficha. */
export const avisoDe = (x: Item, ahora: number) => { if (x.estado === 'bien' || x.sinLink) return null; const c = casoEntero(x, ahora); return c && c.prueba !== 'puesta' ? { ...cuandoCaso(c), horas: horasDe(c.hace) } : null }
/** «Hoy, 9:40 am, lleva 1 h 56», o nada. */
export const avisoTexto = (x: Item, ahora: number) => { const a = avisoDe(x, ahora); return a ? `${a.cuando}, ${a.lapso}` : '' }
const horasDe = (t: string) => { const [a = 0, b = 0] = (t.match(/\d+/g) ?? []).map(Number); return /día/.test(t) ? a * 24 : /min/.test(t) ? a / 60 : a + b / 60 }
export const haceTexto = (d: number) => (d < 1 ? 'hoy' : d < 2 ? 'ayer' : d < 45 ? `hace ${Math.round(d)} días` : d < 700 ? `hace ${Math.round(d / 30.4)} meses` : `hace ${num(d / 365, 1)} años`)
const nDe = (x: Item) => +x.id.slice(1)
/** Días que lleva instalado. */
export const edadDe = (x: Item) => (x.desde ? 0 : x.nombre === 'Villa Naco' ? 393 : x.nombre === 'Colmado La Fe' ? 612 : x.nombre === 'Finca Jamao' ? 749 : x.nombre === 'Nave Haina' ? 742 : 130 + Math.round(azar(nDe(x) * 37 + 3) * 900))
/** Quién atendió: casi siempre el técnico de su provincia; a veces cubre Rafael. */
const quien = (x: Item, k: number) => (azar(k) > 0.8 ? TECNICOS[0]! : TECNICOS.find((t) => t.provincias.includes(x.provincia))!).nombre

// ── Diagnóstico ──
export type Nota = 'bien' | 'aviso' | 'mal' | 'sin'
/** Una comprobación automática. `f`: dónde cae el valor (0 a 1) y `ok`: el tramo bueno, para dibujarlo. `eq`: a qué equipo lleva. */
export interface Revision { id: string; nombre: string; nota: Nota; v: number | null; dec: number; u: string; a: number; b: number; ok: [number, number]; eq: string; pie?: string }
/**
 * Un paso de «Qué revisar». `corta`: abrir y bloquear antes de tocar. `cero`: comprobar que no queda tensión donde se va a tocar y, antes de separar un conector, que no pasa corriente por ese string. `mide`: lo que se revisa, el único que lleva número (`rot`).
 * `en`: cable donde va la marca; con «!» al final, el equipo. `peligro`: el valor que se espera encontrar puede matar.
 * `mira`: se mira sin abrir ni tocar nada; es lo único que se enseña mientras un técnico no haya revisado el resto (`publica`).
 * Regla: ningún paso que abra un conector, un fusible, un borne o la batería va antes de su corte y su cero. La comprueba `pruebas/seguridad.test.ts`.
 */
/** En vez de una fracción del cable: donde el string llega al inversor. */
export const ENTRA = -1
export type TipoPaso = 'corta' | 'cero' | 'mide'
export interface Paso { n: number; tipo: TipoPaso; rot: string; en: string; k?: number; j?: number; que: string; espera: string; peligro?: boolean; toca?: boolean; mira?: boolean }
const pasos = (L: (Omit<Paso, 'n' | 'tipo' | 'rot'> & { tipo?: TipoPaso })[]): Paso[] => { let q = 0; return L.map((p, i) => ({ ...p, n: i + 1, tipo: p.tipo ?? 'mide', rot: !p.tipo || p.tipo === 'mide' ? String(++q) : p.tipo === 'cero' ? '0' : '' })) }
const CANDADO = { id: 'candado', nombre: 'Candado', n: 1 }, GUANTES = { id: 'guantes', nombre: 'Guantes', n: 1 }
export interface Caso { titulo: string; desde: string; hace: string; tono: 'mal' | 'sol' | 'cal' | 'bat'; prueba: 'strings' | 'inversor' | 'apagon' | 'mudo' | 'calor' | 'dias' | 'puesta' | 'sinlink' | 'suelto'; desdeH?: number; datos: { v: string; u?: string; t: string }[]; antes?: string; /** Lo demás que pide ojo en la misma planta, cada cosa en su equipo. */ tambien?: { t: string; en: string }[]; pasos: Paso[]; /** Hay pasos guardados hasta que un técnico los revise. */ pendiente?: boolean; lleva: { id: string; nombre: string; n: number }[] }
/**
 * Lo que se enseña de un caso. Mientras `REVISADO` (`corte.ts`) sea nulo, solo lo que lleva `mira`: ni cortes, ni su orden, ni medidas con algo abierto, ni el candado en «Qué llevar».
 * Va aquí y no en la pantalla para que la lista, el dibujo y la visita enseñen lo mismo. Un paso nuevo sin `mira` queda guardado. Se deshace solo al rellenar `REVISADO`.
 */
export function publica(c: Caso, revisado = REVISADO !== null): Caso {
  if (revisado || c.pasos.every((p) => p.mira)) return c
  return { ...c, pendiente: true, pasos: pasos(c.pasos.filter((p) => p.mira)), lleva: c.lleva.filter((q) => q.id !== CANDADO.id && q.id !== GUANTES.id) }
}

/** De noche no hay corriente que mirar: las pruebas del techo son las del mediodía. */
export const horaTecho = (h: number) => (sol(h).altura > 8 ? h : 12)
/** Última hora con lecturas. */
export const corteDe = (x: Item, ahora: number) => (x.estado === 'sindatos' ? Math.min(ahora, 10.87) : ahora)
export function revisionesDe(x: Item, ahora: number, anotada: Red | null = redDe(x)): Revision[] {
  const s = sistemaDe(x), d = diaFlota(x, ahora), e = estadoDe(x), H = corteDe(x, ahora), ht = Math.min(H, horaTecho(ahora) === ahora ? H : 12), L = lecturas(s, d, H, e), T = lecturas(s, d, ht, e), v = vivoDe(x, ahora), lim = limitesDe(s), k = linkDeItem(x), P = s.planta, iny = s.tipo === 'inyeccion'
  // Los de un inversor que no se lee no entran en la cuenta: no se sabe, que no es lo mismo que cero.
  const vivos = T.strings.map((q, i) => ({ ...q, i })).filter((q) => !q.mudo), pp = vivos.map((q) => q.kw / q.n), med = [...pp].sort((a, b) => a - b)[Math.floor(pp.length / 2)] || 1, lejos = pp.map((q) => Math.abs(q / med - 1)), peor = lejos.length ? Math.max(...lejos) * 100 : NaN, flojo = s.especial && peor > (1 - FLOJO) * 100 ? vivos[lejos.indexOf(peor / 100)]?.i ?? -1 : -1, caido = T.strings.findIndex((q) => q.caido), malo = caido >= 0 ? caido : flojo, vMin = vivos.length ? Math.min(...vivos.filter((q) => !q.caido).map((q) => q.v)) : NaN, faltan = mudosDe(s, H).size, nInv = s.equipos.find((q) => q.id === 'inversor')!.cantidad, red = calleDe(s, H, x.estado === 'sinluz', !!s.suelto), noche = ht !== H, delta = L.celdaMax && L.celdaMin ? (L.celdaMax - L.celdaMin) * 1000 : null, sin = x.estado === 'sindatos'
  const n = (val: number, bien: boolean, casi?: boolean): Nota => (Number.isNaN(val) ? 'sin' : bien ? 'bien' : casi ? 'aviso' : 'mal'), pie = noche ? 'a las 12 pm' : sin ? 'a las 10:52 am' : undefined
  const R: Revision[] = [
    ...(x.averia ? [] : [{ id: 'strings', nombre: malo >= 0 ? `${nombresDe(s)[malo]}, contra los demás` : 'Equilibrio de strings', nota: n(peor, peor < 5, malo >= 0 ? caido < 0 : peor < 15), v: caido >= 0 ? -100 : malo >= 0 ? -peor : peor, dec: malo >= 0 ? 0 : 1, u: '%', a: malo >= 0 ? -100 : 0, b: malo >= 0 ? 20 : 20, ok: malo >= 0 ? [-5, 5] : [0, 5], eq: malo >= 0 ? `s${malo}` : 's0', pie } as Revision]),
    ...(faltan ? [{ id: 'leidos', nombre: 'Inversores que se leen', nota: 'aviso', v: nInv - faltan, dec: 0, u: `de ${nInv}`, a: 0, b: nInv, ok: [nInv, nInv], eq: `i${[...mudosDe(s, H)][0]}` } as Revision] : []),
    { id: 'rinde', nombre: 'Contra lo esperado hoy', nota: v.rinde === null ? 'sin' : n(v.rinde, v.rinde > 0.85, v.rinde > 0.7), v: v.rinde === null ? null : v.rinde * 100, dec: 0, u: '%', a: 40, b: 120, ok: [85, 115], eq: 'inversor' },
    { id: 'mppt', nombre: 'Tensión de los strings', nota: n(vMin, vMin > lim.mppt[0] && vMin < lim.mppt[1]), v: vMin, dec: 0, u: 'V', a: 0, b: lim.vMax, ok: lim.mppt, eq: 's0', pie },
    { id: 'inversor', nombre: x.averia ? 'Inversor parado' : 'Inversor', nota: x.averia ? 'mal' : n(L.inversorTemp, L.inversorTemp < 65, L.inversorTemp < 75), v: L.inversorTemp, dec: 0, u: '°C', a: 0, b: 90, ok: [0, 65], eq: 'inversor' },
    ...(P.bateriaKwh ? [
      { id: 'bateria', nombre: 'Batería', nota: n(L.bateriaTemp, L.bateriaTemp < 40, L.bateriaTemp < 45.01), v: L.bateriaTemp, dec: 0, u: '°C', a: 0, b: 60, ok: [0, 45] as [number, number], eq: 'bateria' },
      { id: 'celdas', nombre: 'Diferencia entre celdas', nota: delta === null ? 'sin' as Nota : n(delta, delta < 30, delta < 60), v: delta, dec: 0, u: 'mV', a: 0, b: 60, ok: [0, 30] as [number, number], eq: 'bateria' }] : []),
    // Sin saber qué red es, la tensión se enseña pero no se juzga.
    ...(s.tipo === 'aislado' ? [] : [(() => { const r = rangoCalle(anotada), v = iny && P.kwp > 25 ? red.tension * 2 : red.tension; return { id: 'calle', nombre: 'Tensión de red', nota: r ? n(v, v > r.bueno[0] && v < r.bueno[1], v > r.a) : 'sin' as Nota, v, dec: 0, u: 'V', a: r && x.estado !== 'sinluz' ? r.a : 0, b: r?.b ?? 600, ok: r?.bueno ?? [0, 0] as [number, number], eq: 'medidor', pie: r ? undefined : anotada ? 'red sin confirmar' : 'red sin anotar' } })()]),
    { id: 'link', nombre: 'Lecturas que llegan', nota: sin ? 'mal' : n(k.llegan, k.llegan > 97, true), v: k.llegan, dec: 1, u: '%', a: 80, b: 100, ok: [97, 100], eq: 'link' },
  ]
  return R.map((r) => (Number.isNaN(r.v) ? { ...r, v: null } : r)).sort((a, b) => ORDEN[a.nota] - ORDEN[b.nota])
}
const ORDEN = { mal: 0, aviso: 1, sin: 2, bien: 3 }
const dcs = (v: string, t: string, u?: string) => ({ v, t, u })
/** El problema abierto: desde cuándo, cuánto cuesta y qué hay que mirar, con lo que debería marcar cada medida. */
/** El inversor no convierte: los paneles tienen tensión y no dan corriente. Se mira qué le llega y qué dice él antes de abrir nada. */
export function casoInversor(x: Item, ahora: number): Caso {
  const s = sistemaDe(x), S = stringsDe(s), d = diaFlota(x, ahora), i = Math.round(ahora * 6), i0 = Math.round(9.67 * 6), perdido = suma(d.esperado.map((v, k) => (k >= i0 && k <= i ? v : 0))), red = redDe(x), ais = x.tipo === 'aislado'
  return { titulo: 'Inversor parado', desde: '9:40 am', hace: duracion(Math.max(0.1, ahora - 9.67)), tono: 'mal', prueba: 'inversor', desdeH: 9.67, datos: [dcs(`≈ ${num(perdido, 0)}`, 'sin producir hoy', 'kWh'), dcs(`${num(Math.max(...S) * PANEL.voc * 0.97, 0)}`, 'en los paneles, sin corriente', 'V')], pasos: pasos([
    { en: 'inversor!', k: 0.5, j: 0.3, que: 'Código en la pantalla, y foto', espera: 'El de su manual', mira: true },
    ...(ais ? [] : [{ en: 'calle', k: 0.4, que: 'Tensión en el breaker de entrada', espera: red?.origen === 'anotada' ? `${rangoCalle(red)!.bueno.join(' a ')} V` : 'Red sin anotar', peligro: true }]),
    { en: 's0', k: 0.97, que: 'Tensión de cada string', espera: `≈ ${num(Math.max(...S) * PANEL.voc * 0.97, 0)} V`, peligro: true },
    ...pasosFicha(['bornes_calle', 'mc4_1'], x, ENTRA),
    { en: 'inversor!', k: 0.5, j: 0.8, que: 'Aislamiento de cada string a tierra', espera: 'Más de 1 MΩ', toca: true }]), lleva: [{ id: 'multimetro', nombre: 'Multímetro', n: 1 }, CANDADO, GUANTES] }
}
/** Hay luz y el inversor está suelto de ella. Se arregla leyendo, no abriendo: ningún paso corta ni toca nada. */
function casoSuelto(x: Item, ahora: number): Caso {
  const s = sistemaDe(x), red = calleDe(s, ahora, false, true), r = redDe(x), soc = en(diaFlota(x, ahora).soc, ahora) ?? 0
  return { titulo: 'Desconectado de la red', desde: reloj(ahora - s.suelto!), hace: duracion(s.suelto!), tono: 'sol', prueba: 'suelto', datos: [dcs(num(porLinea(r, red.tension), 0), lineaDe(r), 'V'), dcs(num(red.frecuencia, 2), 'en la red', 'Hz'), dcs(num(soc, 0), 'en la batería', '%')], pasos: pasos([
    { en: 'inversor!', k: 0.5, j: 0.3, que: 'Alarmas del inversor', espera: 'Tensión o frecuencia de red', mira: true },
    { en: 'inversor!', k: 0.5, j: 0.8, que: 'Límites de red en sus ajustes', espera: r?.origen === 'anotada' ? `Los de ${nombreRed(r)}, ${r.frecuenciaHz} Hz` : 'Red sin anotar', mira: true }]), lleva: [] }
}
/** En una planta: el string que no da, el inversor que no se lee y el que da de menos. Manda lo más grave; lo demás se nombra debajo. */
function casoPlanta(x: Item, ahora: number): Caso | null {
  const s = sistemaDe(x), S = stringsDe(s), N1 = nombresDe(s), D = deInversor(s), E = x.especial!, d = diaFlota(x, ahora), i = Math.round(ahora * 6), T = lecturas(s, d, horaTecho(ahora), 'normal').strings, hoy = suma(d.pv, i), vale = S.reduce((a, n, k) => a + (T[k]!.mudo ? 0 : n * (E.bajos?.[`s${k}`] ?? 1)), 0), numero = (k: number) => N1[k]!.slice(7)
  const B = Object.entries(E.bajos ?? {}).map(([id, f]) => ({ k: +id.slice(1), f })).sort((a, b) => a.f - b.f), M = ahora > DESDE_MUDO ? E.sinLeer ?? [] : []
  /** Lo que dejó de dar hoy, contra lo que dieron los de su tamaño. */
  const pierde = (q: { k: number; f: number }) => (hoy * S[q.k]! * (1 - q.f)) / vale, C: (Caso & { corto: string; en: string })[] = []
  const strings = (q: { k: number; f: number }): Caso & { corto: string; en: string } => { const nada = q.f < NADA, inv = D ? `inversor ${D[q.k]! + 1}` : 'inversor', baja = Math.round((1 - q.f) * 100); return { en: `s${q.k}`, corto: nada ? `${N1[q.k]} sin corriente` : `${N1[q.k]} rinde ${baja} % menos`, titulo: nada ? `${N1[q.k]} sin corriente` : `${N1[q.k]} rinde ${baja} % menos`, desde: '7:10 am', hace: duracion(Math.max(0.2, ahora - 7.17)), tono: nada ? 'mal' : 'sol', prueba: 'strings', datos: [dcs(`≈ ${num(pierde(q), 0)}`, 'perdidos hoy', 'kWh'), dcs(num((S[q.k]! / S.reduce((a, v) => a + v, 0)) * 100, 1), 'de los paneles', '%')], pasos: pasos([
    { en: `s${q.k}!`, k: 0.5, que: `Sombra, polvo o algo encima del ${numero(q.k)}`, espera: 'Nada de 9 am a 4 pm', mira: true }, { en: `i${D ? D[q.k] : 0}!`, k: 0.5, j: 0.3, que: `Alarmas en el ${inv}`, espera: 'Ninguna', mira: true },
    { en: `s${q.k}`, k: 0.9, que: `Tensión del ${numero(q.k)}, contra la de otro de su inversor`, espera: 'Iguales', peligro: true }]), lleva: [{ id: 'multimetro', nombre: 'Multímetro', n: 1 }, CANDADO, GUANTES] } }
  for (const q of B) if (q.f < NADA) C.push(strings(q))
  for (const k of M) C.push({ en: `i${k}`, corto: `Inversor ${k + 1} sin leer`, titulo: `Inversor ${k + 1} sin leer`, desde: reloj(DESDE_MUDO), hace: duracion(Math.max(0.1, ahora - DESDE_MUDO)), tono: 'cal', prueba: 'mudo', datos: [dcs(String(E.strings[k]!.length), 'strings sin saber'), dcs(num((E.strings[k]!.reduce((a, v) => a + v, 0) / S.reduce((a, v) => a + v, 0)) * 100, 0), 'de los paneles', '%')], pasos: pasos([
    { en: `i${k}!`, k: 0.5, j: 0.3, que: `Pantalla del inversor ${k + 1}`, espera: 'Encendida', mira: true }, { en: `i${k}!`, k: 0.5, j: 0.8, que: 'Su dirección en los ajustes', espera: `${k + 1}, sin repetir`, mira: true }, ...pasosFicha(['rs485'], x, ENTRA), { en: 'datos', k: 0.6, que: `Cable de datos hasta el inversor ${k + 1}`, espera: 'Firme en los dos lados', toca: true }]), lleva: [{ id: 'multimetro', nombre: 'Multímetro', n: 1 }, CANDADO, GUANTES] })
  for (const q of B) if (q.f >= NADA) C.push(strings(q))
  const [c, ...resto] = C; return c ? { ...c, tambien: resto.map((q) => ({ t: q.corto, en: q.en })) } : null
}
/** El problema abierto, con lo que se puede enseñar hoy. */
export const casoDe = (x: Item, ahora: number, revisado?: boolean): Caso | null => { const c = casoEntero(x, ahora); return c && publica(c, revisado) }
/** El caso con todos sus pasos, revisados o no. Las pantallas piden `casoDe`. */
export function casoEntero(x: Item, ahora: number): Caso | null {
  const s = sistemaDe(x), d = diaFlota(x, ahora), i = Math.round(ahora * 6)
  if (x.sinLink) return { titulo: 'Sin monitoreo', desde: '', hace: '', tono: 'cal', prueba: 'sinlink', datos: [], pasos: [], lleva: [{ id: 'link', nombre: 'Electsun Link', n: 1 }] }
  if (x.averia === 'inversor') return casoInversor(x, ahora)
  if (x.especial) return casoPlanta(x, ahora)
  if (s.suelto) return casoSuelto(x, ahora)
  if (x.estado === 'falla') {
    const S = stringsDe(s), c = caidoDe(s), i0 = Math.round(9.67 * 6), perdido = suma(d.pv.map((v, k) => (k >= i0 && k <= i ? (v ?? 0) / (S.length - 1) : 0))), T = lecturas(s, d, horaTecho(ahora), 'falla'), v = Math.max(...T.strings.map((q) => q.v / q.n)) * S[c]!
    return { titulo: `String ${c + 1} sin corriente`, desde: '9:40 am', hace: duracion(Math.max(0.1, ahora - 9.67)), tono: 'mal', prueba: 'strings', datos: [dcs(num(perdido, 0), 'perdidos hoy', 'kWh'), dcs(num((S[c]! / S.reduce((a, q) => a + q, 0)) * 100, 0), 'de los paneles', '%')], antes: 'Mismo string: conector MC4 quemado, 6 may 2026',
      pasos: pasos([
        { en: `s${c}`, k: 0.97, que: `Tensión del string ${c + 1}, antes del seccionador`, espera: `${num(S[c]! * PANEL.voc * 0.99, 0)} V`, peligro: true }, ...pasosFicha(['fusible_3', 'mc4_3'], x, ENTRA),
        { en: `s${c}`, k: 0.2, que: 'Fusible, fuera de su base', espera: 'Continuidad', toca: true }, { en: `s${c}!`, k: 0.86, que: 'Conectores MC4, uno a uno', espera: 'Sin quemaduras', toca: true }]),
      lleva: [{ id: 'multimetro', nombre: 'Multímetro', n: 1 }, { id: 'pinza', nombre: 'Pinza', n: 1 }, CANDADO, GUANTES, { id: 'mc4', nombre: 'MC4', n: 6 }, { id: 'panel', nombre: 'Panel', n: 1 }] }
  }
  if (x.estado === 'sinluz') {
    const soc = en(d.soc, ahora) ?? 0; let e = ((soc - 8) / 100) * s.planta.bateriaKwh, t = 0; while (e > 0 && t < 48) { e -= Math.max(0, (en(d.casa, (ahora + t) % 24) ?? 0.5) / ETA - (en(d.esperado, (ahora + t) % 24) ?? 0)) / 6; t += 1 / 6 }
    return { titulo: 'Sin tensión de red', desde: reloj(ahora - 1.2), hace: '1 h 12', tono: 'mal', prueba: 'apagon', datos: [dcs(`${num(soc, 0)}`, 'en la batería', '%'), dcs(t > 47 ? '+48 h' : duracion(Math.round(t * 2) / 2), 'aguanta así')], pasos: pasos([
      { en: 'medidor', k: -0.42, j: 0.62, que: 'Tensión en el medidor', espera: '0 V, corte de red', peligro: true }, { en: 'casa', k: 0.7, que: 'Salida de respaldo', espera: '240 V, 60 Hz', peligro: true },
      ...pasosFicha(['bornes_calle', 'protector'], x, ENTRA), { en: 'calle', k: 0.4, que: 'Bornes del lado de la casa y protector', espera: 'Firmes, sin quemaduras', toca: true }]), lleva: [{ id: 'multimetro', nombre: 'Multímetro', n: 1 }, CANDADO, GUANTES, { id: 'protector', nombre: 'Protector', n: 1 }] }
  }
  if (x.estado === 'sindatos') return { titulo: 'El Link dejó de responder', desde: '10:52 am', hace: duracion(Math.round(calladoHace(ahora) * 12) / 12), tono: 'cal', prueba: 'mudo', datos: [dcs(num(calladoHace(ahora) * 360, 0), 'lecturas por llegar'), dcs('-61', 'última señal', 'dBm')], antes: `Antes: ${conHora(4, 8.4)}, duró 42 min; ${conHora(9, 15.2)}, duró 42 min`, pasos: pasos([
    { en: 'link!', k: 0.5, j: 1.75, que: 'Luz del Link', espera: 'Verde fija', mira: true }, { en: 'link!', k: 1.95, j: 0.3, que: 'Wi-Fi del cliente', espera: 'Mejor que −75 dBm', mira: true },
    ...pasosFicha(['rs485'], x, ENTRA),
    { en: 'datos', k: 0.6, que: 'Cable RS485, A y B', espera: 'Continuidad', toca: true }]), lleva: [{ id: 'link', nombre: 'Electsun Link', n: 1 }, { id: 'multimetro', nombre: 'Multímetro', n: 1 }, CANDADO, GUANTES] }
  if (x.nombre === 'Finca Constanza') { const t = lecturas(s, d, ahora, 'normal').bateriaTemp; return { titulo: `Batería a ${num(t, 0)} °C`, desde: '10:30 am', hace: duracion(Math.max(0.2, ahora - 10.5)), tono: 'sol', prueba: 'calor', datos: [dcs(num(45 - t, 0), 'para el límite', '°C'), dcs('+11', 'sobre la semana pasada', '°C')], pasos: pasos([
    { en: 'bateria!', k: 0.5, que: 'Rejillas y espacio libre', espera: '15 cm por lado', mira: true }, { en: 'bateria', k: 0.9, que: 'Corriente de carga, con pinza', espera: 'Hasta 100 A' }, { en: 'bateria', k: 0.1, que: 'Bornes con cámara térmica, sin tocar', espera: 'Menos de 5 °C entre ellos' },
    ...pasosFicha(['apriete'], x, ENTRA),
    { en: 'bateria!', k: 0.5, j: 0.8, que: 'Apriete de los bornes, con llave aislada', espera: 'El par de su etiqueta', toca: true }]), lleva: [{ id: 'multimetro', nombre: 'Multímetro', n: 1 }, { id: 'pinza', nombre: 'Pinza', n: 1 }, CANDADO, GUANTES, { id: 'protector', nombre: 'Protector', n: 1 }] } }
  if (x.nombre === 'Casa Alma Rosa') return { titulo: 'Produce 18 % menos', desde: `8 ene, ${reloj(14.33)}`, hace: '4 días', tono: 'sol', prueba: 'dias', datos: [dcs(num(diasDe(x, ahora).slice(-4).reduce((a, q) => a + q.e - q.v, 0), 0), 'perdidos en 4 días', 'kWh'), dcs('Equilibrados', 'los strings')], pasos: pasos([
    { en: 's1!', k: 0.86, que: 'Sombra nueva sobre el techo', espera: 'Ninguna de 9 am a 4 pm', mira: true }, { en: 'inversor!', k: 0.5, j: 0.3, que: 'Límite de salida en la pantalla', espera: '100 %', mira: true },
    { en: 's0!', k: 0.86, que: 'Lavar un string, con el panel frío, y comparar', espera: '+5 % o más' }]), lleva: [{ id: 'cepillo', nombre: 'Lavado', n: 1 }, { id: 'multimetro', nombre: 'Multímetro', n: 1 }] }
  if (x.desde) return { titulo: 'Recién instalado', desde: reloj(x.desde), hace: duracion(ahora - x.desde), tono: 'bat', prueba: 'puesta', datos: [], pasos: [], lleva: [] }
  return null
}
/** Lo que nadie ha medido todavía en un sistema sin Electsun Link. */
export const porMedirDe = (x: Item, red: Red | null = redDe(x)) => [...(x.tipo === 'aislado' ? [] : [{ t: 'Red de la casa', on: red?.origen === 'anotada', eq: 'medidor' }]), { t: 'Tensión y corriente de cada string', on: false, eq: 's0' }, { t: 'Aislamiento y tierra', on: false, eq: 'inversor' }, ...(x.planta.bateriaKwh ? [{ t: 'Batería y respaldo', on: false, eq: 'bateria' }] : [])]
/** Lo que falta para dar por terminada una puesta en marcha. */
export const puestaDe = (x: Item, ahora: number, red: Red | null = redDe(x)) => { const soc = en(diaFlota(x, ahora).soc, ahora) ?? 0; return [
  ...(x.tipo === 'aislado' ? [] : [{ t: 'Red de la casa', on: red?.origen === 'anotada', v: !red ? 'Sin anotar' : `${red.origen === 'propuesta' ? '≈ ' : ''}${nombreRed(red)}`, f: undefined as number | undefined, eq: 'medidor' }]),
  { t: 'Link en línea', on: true, v: reloj(x.desde ?? 9) }, { t: 'Strings medidos', on: true, v: 'Parejos' }, { t: 'Aislamiento y tierra', on: true, v: '> 20 MΩ, 4.1 Ω' }, { t: 'Respaldo probado', on: true, v: '12 ms' },
  { t: 'Primera carga completa', on: soc > 99, v: `${num(soc, 0)} %`, f: soc / 100 }, { t: 'Primer día entero', on: false, v: 'Mañana, 9:10 am', f: Math.min(1, (ahora - (x.desde ?? 9)) / 24) }, { t: 'Siete días, para la salud', on: false, v: '19 ene', f: (ahora - (x.desde ?? 9)) / 168 }, { t: 'Firma del cliente', on: false, v: 'Falta' }] }
/** Los vecinos dicen si el apagón es de la calle o de la casa. */
/** Temperatura del aire en su sector, estimada. */
export const aireDe = (s: Sistema, h: number) => 25.6 + 4.1 * Math.cos(((h - 14.2) / 24) * 2 * Math.PI) - (s.planta.nubes ?? 0.25)
export const vecinosDe = (x: Item) => FLOTA.filter((q) => q.id !== x.id && q.tipo !== 'aislado' && q.estado !== 'sindatos').map((q) => ({ x: q, km: kmEntre(x, q), luz: q.estado !== 'sinluz' })).sort((a, b) => a.km - b.km).slice(0, 3)

/** Los cuatro componentes de la salud, con los pesos de la API: 40, 25, 15 y 20. Los que no aplican no salen. */
export interface Porque { id: string; t: string; v: number | null; peso: number | null; dice: string }
export const porqueSalud = (x: Item): { total: number | null; partes: Porque[]; tope: boolean } | null => {
  const L = partesDe(x), peso: Record<string, number> = { Producción: 40, Equipos: 25, Batería: 15, Mantenimiento: 20 }, P = L.reduce((a, q) => a + peso[q.t]!, 0); if (!L.length) return null
  return { total: x.salud, tope: false, partes: L.map((q) => ({ id: q.t, t: q.t, v: q.v, peso: Math.round((peso[q.t]! / P) * 100), dice: q.t === 'Producción' ? `Produce el ${Math.min(99, q.v)} % de lo esperado.` : q.t === 'Equipos' ? (q.v > 85 ? 'Sin fallas activas.' : 'Hay un aviso activo.') : q.t === 'Batería' ? `${q.v} % de salud según la batería.` : q.v > 85 ? 'Al día.' : 'Mantenimiento vencido hace 20 días.' })) }
}
export function partesDe(x: Item): { t: string; v: number }[] {
  if (x.salud === null) return []
  const i = nDe(x), v = x.estado === 'falla' ? [60, 40, 0, 77] : x.nombre === 'Finca Constanza' ? [88, 70, 40, 78] : x.nombre === 'Casa Alma Rosa' ? [47, 100, 96, 80] : x.estado === 'sindatos' ? [82, 75, 0, 87] : [x.salud, Math.min(100, x.salud + 6), Math.min(100, x.salud + 2), Math.max(40, Math.round(x.salud - 9 - azar(i) * 2))]
  return ['Producción', 'Equipos', 'Batería', 'Mantenimiento'].map((t, k) => ({ t, v: v[k]! })).filter((q) => q.t !== 'Batería' || x.planta.bateriaKwh > 0)
}

// ── Días ──
/** Los últimos 30 días y hoy: medido contra esperado. */
export function diasDe(x: Item, ahora: number) {
  if (x.desde) return [{ k: 0, t: 'Hoy', v: vivoDe(x, ahora).hoy ?? 0, e: suma(diaFlota(x, ahora).esperado, Math.round(ahora * 6)) - suma(diaFlota(x, ahora).esperado, Math.round(x.desde * 6)) }]
  return historiaDe(sistemaDe(x)).dias.map((q) => ({ k: q.k, t: fechaHace(q.k, false), v: q.pv, e: q.esperado }))
}
/** La energía de cada día por separado, con hoy hasta esta hora. Lo que entra a la batería o sale a la calle va aparte de lo que vuelve. */
export function energiaDe(x: Item, ahora: number, n: number) {
  const k = Math.round(corteDe(x, ahora) * 6), d = diaFlota(x, ahora), b = balance(d, k), hoy = diasDe(x, ahora)[0]
  return [...(x.desde ? [] : historiaDe(sistemaDe(x)).dias.slice(-n).map((q) => ({ k: q.k, van: null as Van | null, t: fechaHace(q.k, false), pv: q.pv, e: q.esperado as number | undefined, casa: q.casa, entra: q.cargada, saca: q.sacada, sale: q.entregada, compra: q.comprada, perdida: q.perdida }))),
    { k: 0, van: null as Van | null, t: 'Hoy', pv: b.sol, e: x.desde ? hoy!.e : suma(d.esperado, k), casa: b.casa, entra: b.solBateria, saca: b.bateriaSale, sale: b.solCalle, compra: b.calleCasa, perdida: b.perdida }]
}
/** Cada string contra la mediana de todos, día a día. 1 = parejo. `luz` es lo bueno que fue el día. */
export function stringsPorDia(x: Item, ahora: number, n: number) {
  const s = sistemaDe(x), S = stringsDe(s), E = energiaDe(x, ahora, n), top = Math.max(...E.map((q) => q.pv)), i = nDe(x), D = diaFlota(x, ahora), k = Math.round(corteDe(x, ahora) * 6), A = S.map((_, j) => { let a = 0; for (let q = 36; q <= k; q++) a += lecturas(s, D, q / 6, estadoDe(x)).strings[j]!.a; return a }), sinHoy = mudosDe(s, ahora), suyo = sinHoy.size ? deInversor(s) : null, falta = (j: number) => !!suyo && sinHoy.has(suyo[j]!), leidas = A.filter((_, j) => !falta(j)), m = [...leidas].sort((a, b) => a - b)[Math.floor(leidas.length / 2)] || 1
  return E.map((q, d) => ({ t: q.t, luz: q.pv / top, v: S.map((_, j): number | null => (d === E.length - 1 ? (falta(j) ? null : A[j]! / m) : 1 + (azar(i * 17 + j * 5 + d * 11) - 0.5) * 0.045)) }))
}
/** Otro día del mismo sistema, para comparar. */
const otros = new Map<string, ReturnType<typeof dia>>()
export function otroDia(x: Item, cual: 'ayer' | 'mejor') {
  const s = sistemaDe(x), k = x.id + cual; if (cual === 'ayer') return ayerDe(s)
  return otros.get(k) ?? (otros.set(k, dia({ ...s.planta, nubes: 0.06 }, HOY - 9, { socInicial: 0.36 })), otros.get(k)!)
}
/** Extremos por día de un parámetro cualquiera, en los últimos `n` días. */
const porDia = new Map<string, { t: string; min: number; max: number; med: number }[]>()
export function extremosDe(x: Item, id: string, n: number, f: (l: ReturnType<typeof lecturas>, d: ReturnType<typeof dia>, h: number) => number | null) {
  const k = `${x.id}|${id}|${n}`; let r = porDia.get(k)
  if (!r) { const s = sistemaDe(x); r = Array.from({ length: n }, (_, i) => { const q = n - i, d = dia({ ...s.planta, nubes: Math.min(0.95, 0.12 + 0.75 * Math.pow(azar(s.planta.semilla * 13 + q * 3.7), 2.2)) }, HOY - q, { socInicial: 0.4, apagones: s.apagones, sinSeries: q < 4 ? s.flojo : 0 }), V: number[] = []; for (let j = 0; j < N; j += 2) { const v = f(lecturas({ ...s, calor: (s.calor ?? 0) * (q < 2 ? 0.7 : 0.15) }, d, horaDe(j), 'normal'), d, horaDe(j)); if (v !== null) V.push(v) } return { t: fechaHace(q, false), min: Math.min(...V), max: Math.max(...V), med: V.reduce((a, b) => a + b, 0) / (V.length || 1) } }); porDia.set(k, r) }
  return r
}

// ── Equipos ──
export interface Puesto { ids?: string[]; /** Con más de un modelo de panel, los strings que llevan este. */ strings?: number[]; id: string; e: Equipo; serie: string; dias: number; quien: string; garantia: { dias: number; de: number }; /** Nadie anotó cuánto dura: no es que haya vencido. */ sinGarantia?: boolean; firmware?: string; nota?: string; nuevo?: boolean }
/** Cada equipo con su serie, quién lo puso y lo que le queda de garantía. Las series son inventadas y van tapadas. */
export function puestosDe(x: Item): Puesto[] {
  const s = sistemaDe(x), i = nDe(x), edad = edadDe(x), pronto = venceDe(x), cambio = historialDe(x).find((q) => q.que === 'cambio' && q.eq)
  return s.equipos.map((e, k) => { const cambiado = cambio?.eq === e.id, dias = cambiado ? cambio!.hace : e.id === 'link' ? Math.max(0, edad - 3) : edad, de = e.de; return { id: e.id, ids: [e.id], e, serie: `•••• ${1000 + ((i * 977 + k * 1613) % 8999)}`, dias, quien: cambiado ? cambio!.quien : quien(x, i * 3 + 1), garantia: { dias: pronto === e.id && x.garantia <= 90 ? x.garantia : de * 365 - dias, de }, firmware: e.id === 'inversor' ? `v${2 + (i % 3)}.${(i * 7) % 10}` : e.id === 'link' ? '1.4.2' : e.id === 'bateria' ? `BMS ${3 + (i % 2)}.1` : undefined, nuevo: cambiado, sinGarantia: x.sinLink && e.id === 'bateria' || undefined } }).filter((p) => !(x.sinLink && p.id === 'link')).flatMap((p) => { // Dos modelos de panel son dos equipos, cada uno con sus strings
    if (p.id !== 'paneles' || x.nombre !== 'Hotel Samaná') return [p]
    const S = stringsDe(s), a = Math.ceil(S.length / 2), n = S.slice(0, a).reduce((q, v) => q + v, 0), todos = S.map((_, j) => j)
    return [{ ...p, e: { ...p.e, cantidad: n }, strings: todos.slice(0, a) }, { ...p, e: { ...p.e, marca: 'JA Solar', modelo: 'JAM72S30-550', cantidad: p.e.cantidad - n }, serie: '•••• 5520', strings: todos.slice(a) }]
  })
}
export const venceDe = (x: Item): Equipo['id'] => { const L = (['inversor', 'bateria', 'medidor'] as const).filter((q) => !(q === 'bateria' && x.tipo === 'inyeccion') && !(q === 'medidor' && x.tipo === 'aislado')); return L[Math.floor(x.kwp) % L.length]! }

// ── Historial ──
export interface Hallazgo { titulo: string; gravedad: 'baja' | 'media' | 'alta'; estado: 'abierto' | 'resuelto' | 'en cotización'; eq: string }
export interface Foto { t: string; pieza?: string; estado?: string; antes?: boolean; escena?: [number, number] }
export interface Hecho { id: string; hace: number; g?: 'critica' | 'aviso' | 'info'; /** De un aviso: cuándo empezó, con su hora; hasta cuándo, y lo que duró o lleva. */ cuando?: string; hasta?: string; lapso?: string; que: 'visita' | 'puesta' | 'cambio' | 'aviso' | 'cotizacion'; titulo: string; quien: string; eq?: string; dura?: number; salud?: number; detalle?: string; medidas?: { t: string; v: string; mal?: boolean }[]; strings?: number[]; /** Hacia dónde mira cada string. Los que miran distinto no se comparan entre sí. */ caras?: string[]; fotos?: Foto[]; hallazgos?: Hallazgo[]; de?: string; a?: string }
const memoria = new Map<string, Hecho[]>()
export function historialDe(x: Item): Hecho[] {
  let L = memoria.get(x.id); if (L) return L
  if (x.sinLink) { L = []; memoria.set(x.id, L); return L }
  const s = sistemaDe(x), i = nDe(x), edad = edadDe(x), S = stringsDe(s), haina = x.nombre === 'Nave Haina', tri = /277\/480/.test(JSON.stringify(s.equipos)), A = (k: number, m = -1) => S.map((_, j) => (j === m ? 6.1 : 11.4 + 0.5 * azar(i * 5 + k * 3 + j))), F = (k: number): Foto[] => [{ t: 'Paneles, antes', antes: true, pieza: 'panel-grupo' }, { t: 'Paneles, después', pieza: 'panel-grupo' }, { t: 'Tablero', pieza: 'tablero', estado: 'abierto' }, { t: 'Instalación', escena: [azar(i + k) - 0.5, azar(i * 2 + k) - 0.5] }]
  const med = (k: number) => [{ t: 'Aislamiento', v: `${20 + Math.round(azar(i + k) * 30)} MΩ` }, { t: 'Tierra', v: `${num(3 + azar(i * 2 + k) * 3)} Ω` }, { t: 'Calle', v: `${(234 + Math.round(azar(i * 3 + k) * 9)) * (tri ? 2 : 1)} V` }]
  L = [{ id: 'puesta', hace: edad, que: 'puesta', titulo: 'Puesta en marcha', quien: quien(x, i * 3 + 1), dura: 6.5, medidas: med(9), strings: A(9), fotos: [{ t: 'Instalación', escena: [0.1, 0] }, { t: 'Tablero', pieza: 'tablero', estado: 'abierto' }, { t: 'Paneles', pieza: 'panel-grupo' }], hallazgos: [] }]
  for (let k = 0, d = edad - 182; d > 20; k++, d -= 178 + Math.round(azar(i * 7 + k) * 18)) L.push({ id: `prev${k}`, hace: d, que: 'visita', titulo: 'Mantenimiento', quien: quien(x, i * 5 + k), dura: 1.25 + azar(i + k * 3), salud: 84 + Math.round(azar(i * 9 + k) * 13), medidas: med(k), strings: A(k), fotos: F(k), hallazgos: azar(i * 3 + k * 5) > 0.45 ? [{ titulo: ['Polvo en los paneles', 'Sombra de una mata de mango', 'Tornillo flojo en el riel'][Math.floor(azar(i + k * 7) * 3)]!, gravedad: 'baja', estado: k && azar(i * 4 + k) > 0.6 ? 'abierto' : 'resuelto', eq: 'paneles' }] : [] })
  if (haina) L.push({ id: 'corr', hace: 251, que: 'visita', titulo: 'Conector quemado en el string 3', quien: 'Rafael Peña', dura: 1.8, salud: 86, medidas: med(4), strings: A(4), fotos: [{ t: 'Conector, antes', pieza: 'panel-bifacial', estado: 'dorso', antes: true }, { t: 'Tablero', pieza: 'tablero', estado: 'abierto' }, { t: 'Paneles', pieza: 'panel-grupo' }], hallazgos: [{ titulo: 'MC4 recalentado, mal apretado', gravedad: 'alta', estado: 'resuelto', eq: 's2' }] }, { id: 'c1', hace: 251, que: 'cambio', titulo: '2 conectores MC4', quien: 'Rafael Peña', de: 'MC4 genérico', a: 'MC4 original' })
  else if (edad > 260 && azar(i * 6) > 0.3) L.push({ id: 'c1', hace: Math.round(edad * 0.4), que: 'cambio', titulo: 'Electsun Link', eq: 'link', quien: quien(x, i * 8), de: 'Link, serie •••• 2204', a: `Link, serie •••• ${1000 + ((i * 977 + s.equipos.findIndex((q) => q.id === 'link') * 1613) % 8999)}` })
  if (edad > 60) { const hace = 24 + Math.round(azar(i * 12) * 30), h = s.tipo === 'aislado' ? 4.2 + azar(i * 21) * 1.5 : 11.2 + azar(i * 21) * 3, dura = 0.18 + azar(i * 23) * 1.1; L.push({ id: 'av1', hace, cuando: conHora(hace, h), hasta: reloj(h + dura), lapso: `duró ${duracion(dura)}`, que: 'aviso', titulo: s.tipo === 'aislado' ? 'Batería por debajo de 20 %' : `Tensión de red alta, ${tri ? '512' : '256'} V`, quien: '' }) }
  if (x.nombre === 'Hotel Samaná') { // Dos aguas de techo y una medición completa
    const media = Math.ceil(S.length / 2), caras = S.map((_, j) => (j < media ? 'Este' : 'Oeste'))
    for (const q of L) if (q.strings) { q.caras = caras; q.strings = q.strings.map((v, j) => (j < media ? v : v * 0.62)) }
    const u = L.filter((q) => q.que === 'visita').sort((a, b) => a.hace - b.hace)[0]; if (u) u.medidas = [...(u.medidas ?? []), { t: 'Neutro a tierra', v: '0.8 V' }, { t: 'L1', v: '119 V' }, { t: 'L2', v: '120 V' }, { t: 'Frecuencia', v: '60.01 Hz' }, { t: 'Respaldo', v: '240 V' }, { t: 'Inversor', v: '48 °C' }, { t: 'Batería', v: '53.4 V' }, { t: 'Salud batería', v: '97 %' }, { t: 'Celdas', v: '11 mV' }]
  }
  L.sort((a, b) => a.hace - b.hace); memoria.set(x.id, L); return L
}
/** El historial con lo de ahora arriba: el aviso que sigue abierto también es parte de él. */
export function hechosDe(x: Item, ahora: number): Hecho[] {
  const c = x.sinLink ? null : casoEntero(x, ahora), t = c && c.prueba !== 'puesta' ? cuandoCaso(c) : null
  return t ? [{ id: 'abierto', hace: 0, ...t, lapso: `sigue abierto, ${t.lapso}`, que: 'aviso', titulo: c!.titulo, quien: '' }, ...historialDe(x)] : historialDe(x)
}
export const ultimoAvisoDe = (x: Item): Hecho | undefined => historialDe(x).find((q) => q.que === 'aviso')
export function hechosHasta(x: Item, _ms: number): { M: Map<string, Hecho>; falta: boolean } { return { M: new Map(historialDe(x).map((q) => [q.id, q])), falta: false } }
export const abiertosDe = (x: Item) => historialDe(x).flatMap((q) => (q.hallazgos ?? []).filter((z) => z.estado !== 'resuelto').map((z, i) => ({ ...z, id: `${q.id}-${i}`, hace: q.hace })))

// ── Servicio ──
export function servicioDe(x: Item) {
  const i = nDe(x), edad = edadDe(x)
  if (x.sinLink) return { plan: null, queda: 0, vence: '', visitas: 0, usadas: 0, cotizaciones: [], documentos: [{ t: 'Plano unifilar', d: edad, n: 'plano' as const }] }
  const queda = x.desde ? 365 : 20 + Math.round(azar(i * 31) * 330), plan = x.planta.negocio ? 'Plan Negocio' : 'Plan Cuidado', usadas = x.desde ? 0 : 1 + Math.floor(azar(i * 14) * 2)
  return { plan, queda, vence: fechaHace(-queda), visitas: x.planta.negocio ? 4 : 2, usadas,
    cotizaciones: x.desde ? [] : [{ n: `COT-${1200 + i * 3}`, t: ['Limpieza de paneles', x.tipo === 'inyeccion' ? 'Un string más' : 'Una batería más', 'Protector de tensión'][i % 3]!, estado: (['enviada', 'aceptada', 'vencida'] as const)[i % 3]!, hace: 6 + (i * 5) % 60, monto: 8500 + Math.round(azar(i * 16) * 90) * 500 }],
    documentos: [{ t: 'Plano unifilar', d: edad, n: 'plano' as const }, { t: 'Garantías de los equipos', d: edad, n: 'escudo' as const }, ...(x.tipo === 'aislado' ? [] : [{ t: 'Permiso de medición neta', d: Math.max(0, edad - 41), n: 'documento' as const }]), ...(historialDe(x).filter((q) => q.que === 'visita').slice(0, 2).map((q) => ({ t: `Informe, ${fechaHace(q.hace, false)}`, d: q.hace, n: 'visita' as const })))] }
}

// ── Monitoreo ──
/** Cómo está el Link de este sistema. */
export function linkDatos(x: Item) { const k = linkDeItem(x), d = k.dbm; return { ...k, version: '1.4.2', barras: !k.enLinea ? 0 : d === null ? 4 : d > -62 ? 4 : d > -72 ? 3 : d > -84 ? 2 : 1, cola: (ahora: number) => (k.enLinea ? 0 : Math.round(calladoHace(ahora) * 360)), hace: (ahora: number) => (k.enLinea ? k.hace : duracion(Math.round(calladoHace(ahora) * 12) / 12)) } }
export interface Corte { dia: number; desde: number; hasta: number; que: 'luz' | 'internet' | 'inversor'; tarde: boolean }
/** Los huecos de las últimas dos semanas. `tarde`: el Link guardó las lecturas y llegaron después. */
export function cortesDe(x: Item, ahora: number): Corte[] {
  if (x.desde) return []
  const i = nDe(x), k = linkDeItem(x), n = k.via === 'Ethernet' ? 1 : 2 + Math.floor(azar(i * 41) * 3) + ((k.dbm ?? -60) < -80 ? 3 : 0)
  const L: Corte[] = Array.from({ length: n }, (_, j) => { const desde = azar(i * 43 + j * 3) * 21, que = (['internet', 'internet', 'inversor'] as const)[Math.floor(azar(i * 47 + j) * 3)]!; return { dia: 1 + Math.floor(azar(i * 53 + j * 7) * 13), desde, hasta: desde + 0.35 + azar(i * 59 + j) * 2.4, que, tarde: que === 'internet' } })
  if (x.estado === 'sindatos') L.push({ dia: 9, desde: 15.2, hasta: 15.9, que: 'internet', tarde: true }, { dia: 4, desde: 8.4, hasta: 9.1, que: 'internet', tarde: true }, { dia: 0, desde: 10.87, hasta: ahora, que: 'internet', tarde: false })
  return L.sort((a, b) => a.dia - b.dia || b.desde - a.desde)
}
export const NOMBRE_CORTE = { luz: 'Sin red eléctrica', internet: 'Sin internet', inversor: 'El inversor no contestó' }
/** Sucesos de hoy, para marcarlos en la línea de tiempo. */
export interface Suceso { h: number; hasta?: number; n: 'sinluz' | 'poste' | 'alerta' | 'sindatos' | 'link' | 'termometro' | 'visita'; t: string; g: 'critica' | 'aviso' | 'info' | 'bien'; id?: string; oculta?: boolean; cuando?: string; dura?: string }
export const sabeSucesos = (_x: Item): boolean | null => true
export function sucesosDe(x: Item, ahora: number): Suceso[] {
  const L: Suceso[] = []
  if (x.estado === 'falla') L.push({ h: 9.67, n: 'alerta', t: x.averia ? 'Se para el inversor' : `String ${caidoDe(sistemaDe(x)) + 1} cae`, g: 'critica' })
  if (x.estado === 'sinluz') L.push({ h: Math.max(0, ahora - 1.2), hasta: 24, n: 'sinluz', t: 'Sin red eléctrica', g: 'info' })
  if (x.estado === 'sindatos' && !x.sinLink) L.push({ h: 10.87, hasta: 24, n: 'sindatos', t: 'Sin datos', g: 'aviso' })
  if (x.especial?.sinLeer) L.push({ h: DESDE_MUDO, n: 'sindatos', t: `Inversor ${x.especial.sinLeer[0]! + 1} sin leer`, g: 'aviso' })
  if (sistemaDe(x).suelto) L.push({ h: Math.max(0, ahora - sistemaDe(x).suelto!), n: 'poste', t: 'Se desconecta', g: 'aviso' })
  if (x.nombre === 'Finca Constanza') L.push({ h: 10.5, n: 'termometro', t: 'Pasa de 40 °C', g: 'aviso' })
  if (x.desde) L.push({ h: x.desde, n: 'link', t: 'Link en línea', g: 'bien' })
  return L.filter((q) => q.h <= ahora)
}
/** Los registros que cambian entre un escaneo y el siguiente. Solo lectura. */
export const REGISTROS = 254
export const cambiadosDe = (x: Item, ahora: number) => { const L = lecturas(sistemaDe(x), diaFlota(x, ahora), corteDe(x, ahora), estadoDe(x)); return [{ r: 0, t: 'Estado', a: '4', b: x.estado === 'sinluz' ? '64' : '12' }, { r: 60, t: 'Código de falla', a: '0', b: x.estado === 'falla' ? '18' : '0' }, { r: 64, t: 'Temperatura interna', a: '41', b: num(L.inversorTemp, 0) }, { r: 147, t: 'Versión', a: '2.8', b: '2.8' }].filter((q) => q.a !== q.b) }
export type { Sistema }

/** Aquí cada sistema tiene un inversor y un Link. */
export const linksDe = (_x: Item): never[] => []
