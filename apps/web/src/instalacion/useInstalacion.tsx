import { useMemo, useSyncExternalStore } from 'react'
import { usar } from '../contexto'
import { linkDatos } from '../datos/ficha.ts'
import type { Item } from '../datos/flota.ts'
import { cierra, deshaz, guarda, historiaDeItem, instalacionDe, leidoDe, marcaDe, mueve, ordenaSolo, oyePerfiles, paradoDe, rehaz, type Historia, type Perfil } from '../datos/instalacion.ts'
import { fraccionDia, sol } from '../datos/modelo.ts'
import { lecturas, type Equipo as EquipoS, type Sistema } from '../datos/sistemas.ts'
import { circuito } from '../diagrama/circuito'
import { Luces, usePaquete } from '../escena/Escena'
import { piezaDe, usePiezas, type Pieza as FotoP } from '../pantallas/estudio'
import type { Foto } from './Dibujo'
import { CON_FOTO, type Geos } from './montaje.ts'
import { dondeEsta, esquema, type Esquema, type Grupo } from './grupos.ts'
import { ahora as calcula, faltas, type Ahora, type Falta, type Id, type Instalacion, type Lecturas } from './motor.ts'
import type { Disposicion, Forma } from './orden.ts'
import { sinRedSupuesta } from './red.ts'
import { pinta, type Aparte, type Lente, type Pintura } from './pintura.ts'

/** Todo lo que enseña una pantalla con el dibujo, en un solo objeto. Lo guardado y lo leído salen de `datos/instalacion.ts`. */
export interface Datos { id: string; h: Historia; p: Perfil; inst: Instalacion; e: Esquema; a: Ahora; lee: Lecturas; pintura: Pintura; faltan: Falta[]; aparte: Aparte; foto: (g: Grupo) => Foto; disp: Disposicion; geos: Geos }
export interface Hacer { guardar: (p: Perfil) => void; mover: (d: Disposicion) => void; ordenar: () => void; deshacer: () => void; rehacer: () => void; cerrar: () => void }

const CLASE_EQ: Partial<Record<Grupo['clase'], EquipoS['id']>> = { inversor: 'inversor', bateria: 'bateria', monitoreo: 'link', panel: 'paneles' }
/** La casa de este sistema, recortada de su escena. */
function Edificio({ s, alto, ancho, d, luces, gris, entera }: { /** Sin recortar: la escena se funde con lo que tiene detrás. */ entera?: boolean; s: Sistema; alto: number; ancho: number; d: number; luces: number; gris: number }) {
  const caja = usePaquete(s.escena)?.caja; if (!caja) return <span style={{ width: ancho, height: alto }} />
  const prop = ((caja[2]! - caja[0]!) * 1500) / ((caja[3]! - caja[1]!) * 1250), h = Math.min(alto, ancho / prop), w = h * prop
  return <span className={entera ? 'dm-casa' : 'dj-casa'} style={{ width: w, height: h }}><span className="dg-edif" style={{ left: `${(-caja[0]! / (caja[2]! - caja[0]!)) * 100}%`, top: `${(-caja[1]! / (caja[3]! - caja[1]!)) * 100}%`, width: w / (caja[2]! - caja[0]!), height: h / (caja[3]! - caja[1]!) }}><Luces escena={s.escena} tipo={s.tipo} d={d} nubes={0.15} luces={luces} gris={gris} ancho={entera ? 960 : 480} /></span></span>
}
export function fotosDe(s: Sistema, inst: Instalacion, x: Aparte & { d: number; brillo: number; noche: boolean; casaKw: number | null; aviso: boolean }) {
  return (g: Grupo): Foto => {
    const lee = !!x.link?.enLinea, id = CLASE_EQ[g.clase], eq = inst.equipos.find((q) => q.id === g.piezas[0]!.equipo), pieza = eq && id && id !== 'link' && id !== 'paneles' ? piezaDe({ cat: eq.catalogoId ?? undefined, id, cantidad: eq.cantidad } as EquipoS, s.tipo) : undefined
    switch (g.clase) {
      case 'carga': return !g.piezas[0]!.resto && inst.piezas.some((q) => q.clase === 'carga' && q.resto) ? {} : { propia: (alto, ancho, entera) => <Edificio s={s} alto={alto} ancho={ancho} entera={entera} d={x.d} luces={x.casaKw === null || x.casaKw > 0 ? 1 : 0} gris={x.link && !x.link.enLinea ? 0.85 : 0} /> }
      case 'inversor': return { pieza, vacia: !eq?.modelo, pantalla: lee, luz: !lee ? null : x.parado ? 'falla' : x.aviso ? 'aviso' : 'bien' }
      case 'bateria': return { pieza, vacia: !eq?.modelo, luz: lee ? 'bien' : null, carga: x.soc }
      case 'panel': return { brillo: x.brillo }
      case 'calle': return { pantalla: x.noche && !x.sinLuz }
      case 'medidor': return { pantalla: !x.sinLuz }
      case 'monitoreo': return { luz: x.link ? (x.link.enLinea ? 'bien' : 'falla') : null, vacia: !x.link }
      case 'tablero': return { estado: 'cerrado', luz: null }
      default: return {}
    }
  }
}
/** Lo que mide cada foto y dónde tiene sus bornas, para montar el dibujo grande. */
const geosDe = (s: Sistema, inst: Instalacion, piezas: Record<string, FotoP>, caja: number[] | undefined): Geos => {
  const F = fotosDe(s, inst, { soc: null, tempInversor: null, tempBateria: null, sinLuz: false, parado: false, caidos: [], link: { enLinea: false, hace: '' }, marca: null, dan: null, d: 0, brillo: 1, noche: false, casaKw: null, aviso: false })
  return (g) => {
    if (g.clase === 'carga') return caja ? { prop: ((caja[2]! - caja[0]!) * 1500) / ((caja[3]! - caja[1]!) * 1250), anclas: {} } : { prop: 1.6, anclas: {} }
    const f = F(g), P = piezas[f.pieza ?? CON_FOTO[g.clase] ?? '']; if (!P) return null
    const v = (P.estados[f.estado ?? ''] ?? Object.values(P.estados)[0]!).frontal; if (!v) return null
    const [a, b, c, d] = v.caja; return { prop: ((c - a) * v.ancho) / ((d - b) * v.alto), mm: P.medidas_mm[1], anclas: Object.fromEntries(Object.entries(v.anclas ?? {}).map(([k, q]) => [k, [(q[0] - a) / (c - a), (q[1] - b) / (d - b)]])) }
  }
}
/** Los strings de la entrada `i`, contando solo las que tienen alguno: `s0`, `s1`… son entradas del inversor, y de una pueden colgar dos strings. */
const entradas = (inst: Instalacion): Id[][] => { const inv = inst.equipos.filter((e) => e.tipo === 'inversor').map((e) => e.id), varios = inst.piezas.filter((p) => p.clase === 'inversor').length > 1, puesto = (q: Instalacion['strings'][number]) => { const k = inv.indexOf(q.inversorId ?? ''); return k < 0 ? inv.length : k }, G = new Map<string, Instalacion['strings']>(); for (const q of inst.strings) { const k = `${varios ? q.inversorId ?? '' : ''}|${q.mppt}`; G.set(k, [...(G.get(k) ?? []), q]) } return [...G.values()].sort(([a], [b]) => (varios ? puesto(a!) - puesto(b!) : 0) || a!.mppt - b!.mppt).map((L) => L.map((q) => q.id)) }
const deEntrada = (inst: Instalacion, i: number): Id[] => entradas(inst)[i] ?? []
export function useInstalacion(x: Item, l: Lente, forma: Forma): [Datos, Hacer] {
  const { sistema: s, dia, h, estado, m, ahora, tema } = usar(), H = useSyncExternalStore(oyePerfiles, () => historiaDeItem(x, s)), p = H.p, inst = instalacionDe(p), e = useMemo(() => esquema(inst), [inst]), piezas = usePiezas(), caja = usePaquete(s.escena)?.caja, geos = useMemo(() => geosDe(s, inst, piezas, caja), [s, inst, piezas, caja])
  const C = useMemo(() => circuito(s, dia, h, estado, m), [s, dia, h, estado, m]), lee = useMemo(() => leidoDe(s, inst, C, m, h, dia), [s, C, m, inst, h, dia]), a = useMemo(() => sinRedSupuesta(calcula(inst, lee)), [inst, lee]), faltan = useMemo(() => faltas(inst, { conLectura: p.lecturas.length > 0 }), [inst, p.lecturas.length])
  const conecta = !x.sinLink && inst.piezas.some((q) => q.clase === 'monitoreo'), kl = linkDatos(x), marca = useMemo(() => marcaDe(s, p), [p, s])
  const aparte = useMemo((): Aparte => { const L = lecturas(s, dia, h, estado), sin = m.pv === null; return { soc: conecta ? m.soc : null, tempInversor: sin ? null : L.inversorTemp, tempBateria: sin ? null : L.bateriaTemp, sinLuz: m.sinLuz, suelto: conecta && m.suelto ? { v: C.T.calle!.v, hz: C.T.calle!.hz ?? null } : null, parado: paradoDe(s, estado, h), modo: conecta ? C.modo : null, caidos: conecta ? C.strings.flatMap((q, i) => (q.string?.caido ? deEntrada(inst, i) : [])) : [], link: conecta ? { enLinea: kl.enLinea, hace: kl.hace(ahora) } : null, marca, dan: conecta ? C.T.inversor!.kw : null, planta: conecta && inst.piezas.filter((q) => q.clase === 'inversor').length > 1 ? { panel: { v: m.pv, van: m.van?.pv }, inversor: { v: C.T.inversor!.kw, van: m.van?.pv && C.T.inversor!.kw === null ? { ...m.van.pv, v: null } : null }, calle: { v: m.calle }, carga: { v: m.casa, van: m.van?.casa } } : null } }, [s, dia, h, estado, m, conecta, C, marca, kl.enLinea, ahora]) // eslint-disable-line
  const pintura = useMemo(() => pinta(inst, e, a, aparte, l, faltan), [inst, e, a, aparte, l, faltan]), foto = useMemo(() => fotosDe(s, inst, { ...aparte, d: fraccionDia(h), brillo: m.pv === null ? 0.62 : 0.5 + 0.5 * Math.max(0, Math.min(1, sol(h).altura / 30)), noche: tema === 'noche', casaKw: m.casa, aviso: estado === 'falla' }), [s, inst, aparte, h, tema, m.casa, m.pv, estado, piezas])
  return [{ id: x.id, h: H, p, inst, e, a, lee, pintura, faltan, aparte, foto, disp: p.disp[forma], geos }, { guardar: (q) => guarda(x.id, q), mover: (d) => guarda(x.id, mueve(p, forma, d)), ordenar: () => guarda(x.id, ordenaSolo(p, forma)), deshacer: () => deshaz(x.id), rehacer: () => rehaz(x.id), cerrar: () => cierra(x.id) }]
}

// ── Los nombres de siempre (`s0`, `bateria`, `link`…) y los de las piezas ──
/** De un equipo como lo llama el resto de la ficha a su sitio en el dibujo. */
export function enDibujo(inst: Instalacion, e: Esquema, viejo: string): Id | null {
  const id = viejo.replace('!', ''), hay = (q: Id) => (inst.piezas.some((p) => p.id === q) ? dondeEsta(e, q) : null)
  if (/^s\d+$/.test(id)) { const q = deEntrada(inst, +id.slice(1))[0]; return q && inst.piezas.some((p) => p.id === `string:${q}`) ? `string:${q}` : null }
  if (id.startsWith('bateria')) return hay('breaker-bateria') && viejo === 'bateria' ? dondeEsta(e, 'bateria') : dondeEsta(e, 'bateria')
  const de: Record<string, () => Id | null> = { inversor: () => dondeEsta(e, 'inversor'), poste: () => hay('calle'), acometida: () => hay('calle'), calle: () => (viejo === 'calle' ? hay('principal') ?? hay('calle') : hay('calle')), medidor: () => hay('medidor'), tablero: () => hay('tablero-casa') ?? hay('tablero'), casa: () => hay('carga') ?? hay('casa'), link: () => hay('monitoreo'), datos: () => hay('monitoreo'), generador: () => hay('generador') }
  return de[id]?.() ?? dondeEsta(e, id)
}
/** Y al revés: los que tienen su ficha hecha. Nulo: la pinta `FichaPieza`. */
export const enFicha = (id: Id, inst: Instalacion): string | null => (id.startsWith('string:') ? `s${Math.max(0, entradas(inst).findIndex((L) => L.includes(id.slice(7))))}` : ({ inversor: 'inversor', bateria: 'bateria', monitoreo: 'link', calle: 'poste', carga: 'casa' } as Record<string, string>)[id] ?? null)
