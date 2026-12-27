/**
 * Un sistema mientras se crea. Cuatro momentos, y en todos es la misma instalación: la oficina la empieza, en la casa se completa, el
 * monitoreo la confirma y después se corrige. Cada cambio queda guardado; nada obliga a terminar.
 * En la app: `POST /sistemas` a medias, sus piezas y cables, y `sitio`. Aquí vive en memoria y en la pestaña.
 */
import { dondeEsta, esquema, type Esquema } from '../instalacion/grupos.ts'
import { faltas, type Clase, type Equipo as EquipoI, type Falta, type Id, type Instalacion, type Servicio } from '../instalacion/motor.ts'
import { cierra, guarda, historiaDe, instalacionDe, type Perfil } from '../instalacion/perfil.ts'
import { fichaDe, type Ficha, type QueEquipo } from './catalogo.ts'
import { CLIENTES, clienteNuevo, type Cliente } from './clientes.ts'
import { FLOTA, POR_INSTALAR, ponSistema, sistemaDe, type Item } from './flota.ts'
import { enMapa, PROVINCIAS } from './mapa.ts'
import type { EscenaId, Tipo } from './modelo.ts'
import { anotaRed, SERVICIOS } from './red.ts'
import type { Equipo } from './sistemas.ts'

export interface Sitio { nombre: string; sector: string; provincia: string; lat: number | null; lon: number | null; escena: EscenaId; /** Cómo se llega: «portón verde». */ referencia: string }
export interface Borrador { id: string; cliente: string; sitio: Sitio; /** Ya se dijo cómo es. */ como: boolean; /** De qué cotización salieron los equipos. */ cotizacion?: string }

// ── Cómo es ──
export type PlantillaId = 'toda' | 'respaldo' | 'inyeccion' | 'aislado'
export const PLANTILLAS: { id: PlantillaId; t: string; d: string; como: Pick<Perfil['como'], 'tipo' | 'casa'> }[] = [
  { id: 'toda', t: 'Toda la casa', d: 'Todo pasa por el inversor', como: { tipo: 'hibrido', casa: 'toda' } },
  { id: 'respaldo', t: 'Un tablero de respaldo', d: 'Lo demás va directo a la calle', como: { tipo: 'hibrido', casa: 'respaldo' } },
  { id: 'inyeccion', t: 'Inyección', d: 'Sin batería, vende a la calle', como: { tipo: 'inyeccion', casa: undefined } },
  { id: 'aislado', t: 'Sin calle', d: 'Sol y batería, nada más', como: { tipo: 'aislado', casa: undefined } },
]
export const plantillaDe = (c: Perfil['como']): PlantillaId => (c.tipo === 'hibrido' ? (c.casa === 'respaldo' ? 'respaldo' : 'toda') : c.tipo)
const vacio = (tipo: 'inversor' | 'panel' | 'bateria' | 'monitoreo'): EquipoI => ({ id: tipo === 'panel' ? 'paneles' : tipo === 'monitoreo' ? 'link' : tipo, catalogoId: null, tipo, modelo: '', cantidad: 1, tecnica: null })
/** Un perfil sin nada anotado: las piezas de ese tipo de sistema, todas por llenar. El Link siempre sale, a trazos: conectarlo es una pieza más. */
export function perfilNuevo(id: PlantillaId): Perfil {
  const como = PLANTILLAS.find((p) => p.id === id)!.como, bat = como.tipo !== 'inyeccion'
  return { como: { ...como, generador: como.tipo === 'aislado' ? 'inversor' : null, bypass: false, pinza: como.tipo === 'aislado' ? 'no' : null, monitoreo: true }, servicio: null, equipos: [vacio('inversor'), { ...vacio('panel'), cantidad: 0 }, ...(bat ? [vacio('bateria')] : []), vacio('monitoreo')], strings: [{ id: 's0', mppt: 1, nombre: 'Paneles', panelId: 'paneles', enSerie: 0 }], sinRepartir: true, notas: {}, metidas: [], quitadas: [], lecturas: [], disp: { alta: {}, ancha: {}, montaje: {} } }
}
/** Cambia de plantilla sin perder los equipos que ya se eligieron, salvo el inversor si no sirve para el tipo nuevo. */
export function cambiaPlantilla(p: Perfil, id: PlantillaId): Perfil {
  const n = perfilNuevo(id), de = (t: EquipoI['tipo']) => p.equipos.find((e) => e.tipo === t), mismo = (p.como.tipo === 'inyeccion') === (n.como.tipo === 'inyeccion')
  return { ...p, como: { ...n.como, ...(p.como.tipo === n.como.tipo && { generador: p.como.generador, bypass: p.como.bypass, pinza: p.como.pinza }) }, equipos: n.equipos.map((e) => (e.tipo === 'inversor' && !mismo ? e : de(e.tipo) ?? e)), metidas: [], quitadas: [], disp: { alta: {}, ancha: {}, montaje: {} } }
}
export const conBateria = (p: Perfil) => p.equipos.some((e) => e.tipo === 'bateria')
export const ponBateria = (p: Perfil, si: boolean): Perfil => ({ ...p, equipos: si ? [...p.equipos.filter((e) => e.tipo !== 'bateria'), vacio('bateria')] : p.equipos.filter((e) => e.tipo !== 'bateria'), disp: { alta: {}, ancha: {}, montaje: {} } })

// ── Los equipos ──
export const equipoDe = (p: Perfil, q: QueEquipo) => p.equipos.find((e) => e.tipo === q)
export const TOPE: Record<QueEquipo, number> = { inversor: 10, panel: 400, bateria: 16 }
/** Pone o corrige un equipo. Con otra cantidad de paneles, el reparto ya no vale: se vuelve a preguntar. */
export function ponEquipo(p: Perfil, q: QueEquipo, f: { ficha: Ficha } | { aMano: string } | { cantidad: number }): Perfil {
  const e = equipoDe(p, q) ?? vacio(q), uno = Math.max(1, e.cantidad)
  const x: EquipoI = 'ficha' in f ? { ...e, catalogoId: f.ficha.id, modelo: f.ficha.modelo, tecnica: f.ficha.tecnica, cantidad: q === 'panel' ? e.cantidad : uno } : 'aMano' in f ? { ...e, catalogoId: null, modelo: f.aMano, tecnica: null, cantidad: q === 'panel' ? e.cantidad : uno } : { ...e, cantidad: Math.max(q === 'panel' ? 0 : 1, Math.min(TOPE[q], Math.round(f.cantidad))) }
  const r = { ...p, equipos: p.equipos.some((y) => y.tipo === q) ? p.equipos.map((y) => (y.tipo === q ? x : y)) : [...p.equipos, x] }
  return q === 'panel' && x.cantidad !== e.cantidad ? { ...r, strings: [{ id: 's0', mppt: 1, nombre: 'Paneles', panelId: 'paneles', enSerie: x.cantidad }], sinRepartir: true } : r
}
/** Cuántos van en cada string, y a qué entrada. La suma tiene que ser la de los paneles. */
export interface StringR { enSerie: number; mppt: number }
export const repartido = (p: Perfil): StringR[] => (p.sinRepartir ? [] : p.strings.map((s) => ({ enSerie: s.enSerie, mppt: s.mppt })))
export const reparte = (p: Perfil, L: StringR[]): Perfil => ({ ...p, sinRepartir: false, strings: L.map((s, i) => ({ id: `s${i}`, mppt: s.mppt, nombre: `String ${i + 1}`, panelId: 'paneles', enSerie: s.enSerie })) })
/** Lo que da un string sin carga y con sol pleno a 25 °C, contra lo que admite el inversor. Con frío sube: por eso «≈». */
export function tensionDe(p: Perfil, enSerie: number): { v: number | null; vmp: number | null; tope: number | null; min: number | null; max: number | null } {
  const a = equipoDe(p, 'panel')?.tecnica, b = equipoDe(p, 'inversor')?.tecnica, t = a?.tipo === 'panel' ? a : null, i = b?.tipo === 'inversor' ? b : null
  return { v: t?.vocV ? t.vocV * enSerie : null, vmp: t?.vmpV ? t.vmpV * enSerie : null, tope: i?.tensionMaxV ?? null, min: i?.mpptMinV ?? null, max: i?.mpptMaxV ?? null }
}
export const entradasDe = (p: Perfil) => { const t = equipoDe(p, 'inversor')?.tecnica; return (t?.tipo === 'inversor' ? t.entradas ?? 3 : 3) * Math.max(1, equipoDe(p, 'inversor')?.cantidad ?? 1) }
export const kwpDe = (p: Perfil): number | null => { const e = equipoDe(p, 'panel'), w = e?.tecnica?.tipo === 'panel' ? e.tecnica.potenciaW : null; return w && e!.cantidad ? (w * e!.cantidad) / 1000 : null }
export const kwhDe = (p: Perfil): number | null => { const e = equipoDe(p, 'bateria'), k = e?.tecnica?.tipo === 'bateria' ? e.tecnica.capacidadKwh : null; return k ? k * e!.cantidad : null }
export const kwDe = (p: Perfil): number | null => { const e = equipoDe(p, 'inversor'), k = e?.tecnica?.tipo === 'inversor' ? e.tecnica.potenciaKw : null; return k ? k * e!.cantidad : null }

// ── Dónde ──
/** Lo que se pega de WhatsApp o de Google Maps. `corto`: un enlace que no trae las coordenadas dentro. */
export function leeUbicacion(t: string): { lat: number; lon: number } | 'corto' | 'fuera' | null {
  const s = decodeURIComponent(t.trim().replace(/%(?![0-9a-f]{2})/gi, '%25')), m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) ?? s.match(/[@=:/\s,]?(-?\d{1,2}\.\d{2,})\s*[,;\s]\s*(-?\d{1,3}\.\d{2,})/)
  if (!m) return /goo\.gl|maps\.app/.test(s) ? 'corto' : null
  const lat = +m[1]!, lon = +m[2]!; return lat > 17.4 && lat < 20 && lon > -72.1 && lon < -68.2 ? { lat, lon } : 'fuera'
}
/** En qué provincia cae un punto. */
export function provinciaDe(lat: number, lon: number): string | null {
  const { x, y } = enMapa(lat, lon); let cerca: [number, string] = [Infinity, '']
  for (const p of PROVINCIAS) {
    let dentro = false
    for (const anillo of p.trazo.split('Z').filter(Boolean)) { const n = [...anillo.matchAll(/-?\d+(?:\.\d+)?/g)].map((q) => +q[0]), P = Array.from({ length: n.length / 2 }, (_, i) => [n[i * 2]!, n[i * 2 + 1]!] as const); for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i]!, b = P[j]!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) dentro = !dentro; const d = Math.hypot(a[0] - x, a[1] - y); if (d < cerca[0]) cerca = [d, p.nombre] } }
    if (dentro) return p.nombre
  }
  // El mapa está simplificado: a la orilla del mar un punto puede quedar justo fuera.
  return cerca[0] < 30 ? cerca[1] : null
}

// ── Qué falta, y quién lo sabe ──
export type Momento = 'oficina' | 'casa' | 'monitoreo'
export interface Pendiente { id: string; /** Qué se abre: una tarjeta o un cable del dibujo, o `sitio`. */ donde: Id | 'sitio'; clase: Clase; t: string; gana: string; momento: Momento; /** Cuántos datos. */ n: number }
const DATO: Record<string, string> = { amperios: 'de cuánto es', polos: 'polos', calibre: 'calibre', material: 'material', largoM: 'largo', visto: 'cómo está', lectura: 'lo que marca', directo: 'si cuelga algo antes', posicion: 'de dónde toma', voltaje: 'voltaje', fases: 'fases', medicionNeta: 'medición neta', pinza: 'dónde va la pinza', modelo: 'modelo' }
export const datosDe = (D: string[]) => D.map((d) => DATO[d] ?? d)
/** Lo que falta, junto por lo que se toca: un cable con su breaker son una sola parada. En cada momento, primero lo que más abre. */
export function pendientes(p: Perfil, inst: Instalacion, e: Esquema, F: Falta[], sitio: Sitio | null, conectado: boolean): Pendiente[] {
  const r: Pendiente[] = [], de = (q: QueEquipo) => equipoDe(p, q), inv = de('inversor'), pan = de('panel'), bat = de('bateria')
  if (sitio && sitio.lat === null) r.push({ id: 'sitio', donde: 'sitio', clase: 'carga', t: 'Dónde queda', gana: 'Llegar, y saber cuánto sol le toca', momento: 'oficina', n: 1 })
  if (inv && !inv.modelo) r.push({ id: 'inversor', donde: 'inversor', clase: 'inversor', t: 'Qué inversor', gana: 'Saber cuánto da y cuánto aguanta', momento: 'oficina', n: 1 })
  if (pan && (!pan.modelo || !pan.cantidad)) r.push({ id: 'panel', donde: 'panel', clase: 'panel', t: pan.modelo ? 'Cuántos paneles' : 'Qué paneles', gana: 'Saber cuánto debería producir', momento: 'oficina', n: 1 })
  if (bat && !bat.modelo) r.push({ id: 'bateria', donde: 'bateria', clase: 'bateria', t: 'Qué batería', gana: 'Saber cuánto dura sin luz', momento: 'oficina', n: 1 })
  if (pan?.modelo && pan.cantidad && p.sinRepartir) r.push({ id: 'reparto', donde: 'panel', clase: 'panel', t: 'Cuántos en cada string', gana: 'Ver cada string y saber cuál falla', momento: 'casa', n: 1 })
  if (inv?.modelo && !p.series?.[inv.id]) r.push({ id: 'serie', donde: 'inversor', clase: 'inversor', t: 'Serie del inversor', gana: 'Reclamar su garantía', momento: 'casa', n: 1 })
  const nombre = (id: Id) => { const g = e.grupos.find((q) => q.id === id); return !g || g.union ? 'la derivación' : ({ panel: 'los paneles', bateria: 'la batería', inversor: 'el inversor', medidor: 'el medidor', calle: 'la calle', carga: 'la casa', generador: 'el generador', monitoreo: 'el Link', bypass: 'el bypass', transferencia: 'la transferencia', transformador: 'el transformador' } as Partial<Record<Clase, string>>)[g.clase] ?? (g.piezas[0]!.nombre.startsWith('Tablero') ? `el ${g.piezas[0]!.nombre.toLowerCase()}` : g.piezas[0]!.nombre.toLowerCase()) }
  for (const f of F) {
    if (f.datos.includes('monitoreo') || (f.datos.includes('modelo') && [inv, bat].some((q) => q && !q.modelo))) continue
    // Un cable se anota cuando se sabe qué une; el de los paneles, cuando están repartidos.
    const donde = f.donde === 'servicio' ? (p.como.tipo === 'aislado' ? 'carga' : 'calle') : dondeEsta(e, f.donde); if (!donde) continue
    const h = e.hilos.find((q) => q.id === donde), g = e.grupos.find((q) => q.id === donde), ya = r.find((q) => q.donde === donde && q.id === `casa:${donde}`); if (ya) { ya.n += f.datos.length; continue }
    r.push({ id: `casa:${donde}`, donde, clase: h ? h.pasa.find((q) => !q.union)?.clase ?? 'breaker' : g!.clase, t: h ? `De ${nombre(h.de)} a ${nombre(h.a)}`.replace('De el ', 'Del ').replace(' a el ', ' al ') : g!.clase === 'inversor' && f.datos.includes('pinza') ? 'Dónde va la pinza' : g!.clase === 'calle' ? 'El servicio de la calle' : g!.clase === 'carga' ? 'El voltaje de la casa' : g!.piezas[0]!.nombre, gana: f.gana, momento: 'casa', n: f.datos.length })
  }
  if (!conectado) r.push({ id: 'monitoreo', donde: 'monitoreo', clase: 'monitoreo', t: 'Conectar el Link', gana: 'Ver en vivo lo que pasa por cada pieza', momento: 'monitoreo', n: 1 })
  return r
}
export const listo = (p: Perfil) => !!equipoDe(p, 'inversor')?.modelo && !!kwpDe(p)

// ── Lo que dice el inversor al conectarlo ──
export type Cuadra = 'si' | 'nuevo' | 'no'
export interface Compara { id: 'modelo' | 'serie' | 'strings' | 'bateria' | 'calle'; t: string; /** Lo que leyó. Nulo: no lo dijo. */ dice: string | null; anotado: string | null; cuadra: Cuadra; /** Lo que cambia si se le hace caso. */ usa?: (p: Perfil) => Perfil }
export interface Leido { modelo: string; catalogoId: string | null; serie: string; /** V de cada entrada con sol. */ entradas: number[]; bateriaKwh: number | null; voltaje: Servicio['voltaje']; hz: number }
/** Cuántos paneles hay en serie, por la tensión con que trabajan. Lo dice el sol, no una placa: siempre «≈». */
export const panelesPorTension = (v: number, vmp: number | null) => (vmp ? Math.max(1, Math.round(v / vmp)) : null)
export function compara(p: Perfil, l: Leido): Compara[] {
  const inv = equipoDe(p, 'inversor')!, bat = equipoDe(p, 'bateria'), vmp = tensionDe(p, 1).vmp, N = l.entradas.map((v) => panelesPorTension(v, vmp)), hay = repartido(p), total = equipoDe(p, 'panel')?.cantidad ?? 0, s = (L: (number | null)[]) => L.map((q) => q ?? '?').join(' y '), kwh = kwhDe(p), F = fichaDe(l.catalogoId)
  const r: Compara[] = [{ id: 'modelo', t: 'Inversor', dice: l.modelo, anotado: inv.modelo || null, cuadra: !inv.modelo ? 'nuevo' : inv.modelo === l.modelo ? 'si' : 'no', usa: F ? (q) => ponEquipo(q, 'inversor', { ficha: F }) : undefined }]
  const serie = p.series?.[inv.id]; r.push({ id: 'serie', t: 'Serie', dice: l.serie, anotado: serie ?? null, cuadra: !serie ? 'nuevo' : serie === l.serie ? 'si' : 'no', usa: (q) => ({ ...q, series: { ...q.series, [inv.id]: l.serie } }) })
  if (N.length) {
    const cuadran = hay.length ? hay.length === N.length && hay.every((q, i) => N[i] === null || Math.abs(N[i]! - q.enSerie) <= 1) : false, suma = N.reduce<number>((a, q) => a + (q ?? 0), 0)
    r.push({ id: 'strings', t: 'Paneles con sol', dice: N.some((q) => q === null) ? `${N.length} entradas` : `≈ ${s(N)}`, anotado: hay.length ? s(hay.map((q) => q.enSerie)) : total ? `${total} sin repartir` : null, cuadra: cuadran ? 'si' : hay.length || (total && suma !== total) ? 'no' : 'nuevo', usa: N.every((q) => q !== null) && (suma === total || !total) ? (q) => reparte(total ? q : ponEquipo(q, 'panel', { cantidad: suma }), N.map((enSerie, i) => ({ enSerie: enSerie!, mppt: i + 1 }))) : undefined })
  }
  if (bat) r.push({ id: 'bateria', t: 'Batería', dice: l.bateriaKwh === null ? null : `${l.bateriaKwh.toFixed(1)} kWh`, anotado: kwh ? `${kwh.toFixed(1)} kWh` : null, cuadra: l.bateriaKwh === null || !kwh ? 'nuevo' : Math.abs(kwh - l.bateriaKwh) / kwh < 0.06 ? 'si' : 'no' })
  if (l.voltaje) r.push({ id: 'calle', t: 'La calle', dice: `${l.voltaje} V, ${l.hz} Hz`, anotado: p.servicio?.voltaje ? `${p.servicio.voltaje} V` : null, cuadra: !p.servicio?.voltaje ? 'nuevo' : p.servicio.voltaje === l.voltaje ? 'si' : 'no', usa: (q) => ({ ...q, servicio: { amperios: null, medicionNeta: null, ...q.servicio, voltaje: l.voltaje, fases: l.voltaje === '277/480' ? 3 : 1 } }) })
  return r
}
/** Lo que contestaría ese inversor en la demo. `nocuadra`: es otro modelo y uno de los strings no es como se dijo. */
export function leidoDemo(p: Perfil, id: string, nocuadra: boolean, noche: boolean): Leido {
  const inv = equipoDe(p, 'inversor')!, total = equipoDe(p, 'panel')?.cantidad ?? 0, vmp = tensionDe(p, 1).vmp ?? 43.6, m = Math.max(1, Math.ceil(total / 12)), R = repartido(p).map((q) => q.enSerie), N = R.length ? R : Array.from({ length: m }, (_, i) => Math.floor(total / m) + (i < total % m ? 1 : 0)), ALT = 'eq-inv-luxpower-10k', otro = nocuadra ? fichaDe(inv.catalogoId === ALT ? 'eq-inv-luxpowertek-lxp-lb-us-12k' : ALT) : null, k = +id.replace(/\D/g, '') || 7
  return { modelo: otro?.modelo ?? inv.modelo, catalogoId: otro?.id ?? inv.catalogoId, serie: `DEMO-${4100 + k * 13}-26`, entradas: noche || !total ? [] : N.map((q, i) => (nocuadra && i === 0 && N.length > 1 ? q - 2 : q) * vmp * (0.985 + i * 0.007)), bateriaKwh: kwhDe(p), voltaje: p.como.tipo === 'aislado' ? null : (kwDe(p) ?? 0) > 25 ? '277/480' : '120/240', hz: 60 }
}

// ── Guardados ──
const B = new Map<string, Borrador>(), oyentes = new Set<() => void>(), LLAVE = 'electsun-altas'
let vez = 0
export const oyeAltas = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }
export const vezAltas = () => vez
export const borradorDe = (id: string | undefined) => (id ? B.get(id) ?? null : null)
export const borradorDeCliente = (cliente: string) => [...B.values()].find((b) => b.cliente === cliente) ?? null
const avisa = () => { vez++; recuerda(); oyentes.forEach((f) => f()) }
const EQ = { inversor: 'Inversor', bateria: 'Batería' } as const
/** El sistema con la forma que usa el resto: así su dibujo, su casa y su ficha son los de siempre. */
export function itemDe(b: Borrador, p: Perfil, mas: Partial<Item> = {}): Item {
  const kwp = kwpDe(p) ?? 0, kw = kwDe(p) ?? 0, tipo = p.como.tipo as Tipo, n = +b.id.slice(1), c = CLIENTES.find((q) => q.id === b.cliente)
  return { id: b.id, nombre: b.sitio.nombre || c?.nombre || 'Sistema nuevo', sector: b.sitio.sector || 'Sin ubicar', provincia: b.sitio.provincia, lat: b.sitio.lat ?? 18.73, lon: b.sitio.lon ?? -70.16, escena: b.sitio.escena, tipo, kwp, cliente: c?.nombre ?? '', estado: 'sindatos', asunto: 'Sin Electsun Link', inversor: equipoDe(p, 'inversor')?.modelo ?? '', salud: null, garantia: 3650, proxima: 90, foto: false, porInstalar: true, sinLink: true, series: p.series ?? {}, planta: { kwp, inversorKw: kw || kwp, bateriaKwh: kwhDe(p) ?? 0, tipo, consumo: Math.max(0.5, kwp * 0.11), semilla: n * 3 + 4, nubes: 0.18 }, ...mas }
}
function equiposDe(p: Perfil, mas: Item): Equipo[] {
  const e = (q: 'inversor' | 'bateria'): Equipo[] => { const y = equipoDe(p, q); return y?.modelo ? [{ id: q, cat: y.catalogoId ?? undefined, nombre: EQ[q], marca: fichaDe(y.catalogoId)?.marca ?? '', modelo: y.modelo, cantidad: y.cantidad, garantia: 10, de: 10 }] : [] }, w = equipoDe(p, 'panel')
  return [{ id: 'paneles', cat: w?.catalogoId ?? undefined, nombre: 'Paneles', marca: fichaDe(w?.catalogoId)?.marca ?? '', modelo: w?.modelo ?? '', cantidad: w?.cantidad ?? 0, garantia: 25, de: 25 }, ...(e('inversor').length ? e('inversor') : [{ id: 'inversor' as const, nombre: 'Inversor', marca: '', modelo: '', cantidad: 1, garantia: 0, de: 10 }]), ...e('bateria'), ...(p.como.tipo === 'aislado' ? [] : [{ id: 'medidor' as const, nombre: 'Medidor', marca: '', modelo: '', cantidad: 1, garantia: 0, de: 2 }]), { id: 'link', nombre: 'Electsun Link', marca: 'Electsun', modelo: mas.sinLink ? '' : 'RS485 y wifi', cantidad: 1, garantia: 3, de: 3 }]
}
/** Deja el sistema al día en las listas que ya existen, según por dónde vaya. */
function coloca(b: Borrador, p: Perfil) {
  const vivo = FLOTA.find((x) => x.id === b.id), x = itemDe(b, p, vivo ? { porInstalar: false, sinLink: vivo.sinLink, estado: vivo.estado, asunto: vivo.asunto, desde: vivo.desde } : {}), L = vivo ? FLOTA : POR_INSTALAR, i = L.findIndex((q) => q.id === b.id)
  if (i < 0) L.push(x); else L[i] = x
  ponSistema(x, equiposDe(p, x), repartido(p).map((q) => q.enSerie)); const c = CLIENTES.find((q) => q.id === b.cliente); if (c && !vivo && !c.lotes.includes(b.id)) c.lotes.push(b.id)
}
export const perfilDe = (id: string) => historiaDe(id, () => perfilNuevo('toda')).p
/** Empieza uno para ese cliente. Con una cotización aceptada, ya trae los equipos que se le vendieron. */
export function empieza(cliente: string): Borrador {
  const ya = borradorDeCliente(cliente); if (ya) return ya
  const c = CLIENTES.find((q) => q.id === cliente)!, lote = POR_INSTALAR.find((x) => c.lotes.includes(x.id)), id = lote?.id ?? `n${41 + [...POR_INSTALAR, ...FLOTA].filter((x) => x.id.startsWith('n') && x.id !== 'n40').length}`
  const b: Borrador = { id, cliente, como: !!lote, sitio: { nombre: lote?.nombre ?? '', sector: lote?.sector ?? '', provincia: lote?.provincia ?? '', lat: lote?.lat ?? null, lon: lote?.lon ?? null, escena: lote?.escena ?? 'casa', referencia: '' }, ...(lote && { cotizacion: 'aceptada' }) }
  let p = perfilNuevo(lote ? plantillaDe({ tipo: lote.tipo, casa: 'toda' }) : 'toda')
  if (lote) for (const e of sistemaDe(lote).equipos) { const q = ({ paneles: 'panel', inversor: 'inversor', bateria: 'bateria' } as Partial<Record<Equipo['id'], QueEquipo>>)[e.id], f = fichaDe(e.cat); if (q && f) p = ponEquipo(ponEquipo(p, q, { ficha: f }), q, { cantidad: e.cantidad }) }
  B.set(id, b); historiaDe(id, () => p); if (lote) guarda(id, p); coloca(b, perfilDe(id)); avisa(); return b
}
export function cambiaSitio(id: string, s: Partial<Sitio>) { const b = B.get(id); if (!b) return; const n = { ...b, sitio: { ...b.sitio, ...s } }; B.set(id, n); coloca(n, perfilDe(id)); avisa() }
export function eligeComo(id: string, q: PlantillaId, mas: { generador?: boolean; bypass?: boolean } = {}) { const b = B.get(id); if (!b) return; let p = cambiaPlantilla(perfilDe(id), q); if (mas.generador !== undefined) p = { ...p, como: { ...p.como, generador: mas.generador ? (p.como.tipo === 'inyeccion' ? 'transferencia' : 'inversor') : null, bypass: p.como.tipo === 'hibrido' && !!mas.bypass } }; B.set(id, { ...b, como: true }); guarda(id, p); cierra(id); coloca(B.get(id)!, p); avisa() }
export const vuelveAComo = (id: string) => { const b = B.get(id); if (b) { B.set(id, { ...b, como: false }); avisa() } }
/** Se llama con cada cambio del perfil: la lista del cliente, la agenda y la ficha enseñan lo último. */
export function alCambiar(id: string) { const b = B.get(id); if (b) { coloca(b, perfilDe(id)); avisa() } }
/** Lo mismo en un sistema que ya funciona: se corrige lo que dice su ficha y sigue teniendo su historia y sus garantías. */
export function corrige(id: string) {
  const p = perfilDe(id), i = FLOTA.findIndex((q) => q.id === id), x = FLOTA[i]; if (!x) return
  const kwp = kwpDe(p) ?? x.kwp, v: Item = { ...x, kwp, inversor: equipoDe(p, 'inversor')?.modelo || x.inversor, planta: { ...x.planta, kwp, inversorKw: kwDe(p) ?? x.planta.inversorKw, bateriaKwh: conBateria(p) ? kwhDe(p) ?? x.planta.bateriaKwh : 0 } }, L = sistemaDe(x).equipos.map((e): Equipo => { const q = ({ paneles: 'panel', inversor: 'inversor', bateria: 'bateria' } as Partial<Record<Equipo['id'], QueEquipo>>)[e.id], y = q && equipoDe(p, q); return y?.modelo ? { ...e, cat: y.catalogoId ?? undefined, marca: fichaDe(y.catalogoId)?.marca ?? e.marca, modelo: y.modelo, cantidad: y.cantidad } : e })
  FLOTA[i] = v; ponSistema(v, L, p.sinRepartir ? undefined : repartido(p).map((q) => q.enSerie)); avisa()
}
/** Contesta el inversor: deja de estar por instalar y pasa a la flota, leyendo desde ahora. */
export function enLinea(id: string, ahora: number) {
  const b = B.get(id), p = perfilDe(id), x = b ? itemDe(b, p) : FLOTA.find((q) => q.id === id); if (!x) return
  const v: Item = { ...x, porInstalar: false, sinLink: false, estado: 'bien', asunto: undefined, desde: Math.max(0, ahora - 0.35) }, i = POR_INSTALAR.findIndex((q) => q.id === id), j = FLOTA.findIndex((q) => q.id === id), c = b && CLIENTES.find((q) => q.id === b.cliente)
  if (i >= 0) POR_INSTALAR.splice(i, 1); if (j < 0) FLOTA.push(v); else FLOTA[j] = v
  if (c) { c.lotes = c.lotes.filter((q) => q !== id); if (!c.sistemas.includes(id)) c.sistemas.push(id) }
  ponSistema(v, equiposDe(p, v), repartido(p).map((q) => q.enSerie)); const red = SERVICIOS.find((q) => q.id === p.servicio?.voltaje); if (red && b) anotaRed(v, red.s, 'El inversor'); avisa()
}
/** Fuera lo empezado. Si salió de una cotización, vuelve a estar solo cotizado. */
export function descarta(id: string) { const b = B.get(id); if (!b) return; B.delete(id); if (!b.cotizacion) { const i = POR_INSTALAR.findIndex((q) => q.id === id), c = CLIENTES.find((q) => q.id === b.cliente); if (i >= 0) POR_INSTALAR.splice(i, 1); if (c) c.lotes = c.lotes.filter((q) => q !== id) } avisa() }
export function creaCliente(nombre: string, telefono: string, empresa: boolean): Cliente { const c = clienteNuevo(nombre, telefono, empresa); avisa(); return c }

// ── Al recargar la pestaña sigue ahí ──
interface Guardado { b: Borrador; p: Perfil; c?: { nombre: string; telefono: string; empresa: boolean }; vivo?: number }
let leyendo = false
function recuerda() { if (leyendo || typeof sessionStorage === 'undefined') return; try { sessionStorage.setItem(LLAVE, JSON.stringify([...B.values()].map((b): Guardado => { const c = CLIENTES.find((q) => q.id === b.cliente), x = FLOTA.find((q) => q.id === b.id); return { b, p: perfilDe(b.id), ...(c?.nuevo && { c: { nombre: c.nombre, telefono: c.contactos[0]!.telefono ?? '', empresa: c.empresa } }), ...(x && !x.sinLink && { vivo: x.desde }) } }))) } catch { /* Sin sitio o en privado: lo escrito sigue en memoria. */ } }
if (typeof sessionStorage !== 'undefined') {
  leyendo = true
  try { for (const g of JSON.parse(sessionStorage.getItem(LLAVE) ?? '[]') as Guardado[]) { if (g.c && !CLIENTES.some((q) => q.id === g.b.cliente)) clienteNuevo(g.c.nombre, g.c.telefono, g.c.empresa, g.b.cliente); B.set(g.b.id, g.b); historiaDe(g.b.id, () => g.p); coloca(g.b, g.p); if (g.vivo !== undefined) enLinea(g.b.id, g.vivo + 0.35) } } catch { sessionStorage.removeItem(LLAVE) }
  leyendo = false
}
/** La instalación de un sistema y lo que le falta, sin pantalla: para contar y buscar. */
export function faltaDe(p: Perfil, sitio: Sitio | null, conectado: boolean): Pendiente[] { const i = instalacionDe(p), e = esquema(i); return pendientes(p, i, e, faltas(i, { conLectura: p.lecturas.length > 0 }), sitio, conectado) }
