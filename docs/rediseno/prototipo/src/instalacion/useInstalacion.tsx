import { useMemo, useSyncExternalStore } from 'react'
import { usar } from '../contexto'
import { linkDatos } from '../datos/ficha.ts'
import type { Item } from '../datos/flota.ts'
import { balance, fraccionDia, sol } from '../datos/modelo.ts'
import { diaPasado, lecturas, type Equipo as EquipoS, type Sistema } from '../datos/sistemas.ts'
import { circuito } from '../diagrama/circuito'
import { Luces, usePaquete } from '../escena/Escena'
import { piezaDe, usePiezas, type Pieza as FotoP } from '../pantallas/estudio'
import { DIA_MS, HOY_MS, lecturasDemo, perfilDemo } from './demo.ts'
import type { Foto } from './Dibujo'
import { CON_FOTO, type Geos } from './montaje.ts'
import { dondeEsta, esquema, type Esquema, type Grupo } from './grupos.ts'
import { ahora as calcula, debeMarcar, faltas, type Ahora, type Falta, type Id, type Instalacion, type Lecturas } from './motor.ts'
import type { Disposicion, Forma } from './orden.ts'
import { cierra, deshaz, guarda, historiaDe, instalacionDe, ordenaSolo, mueve, oyePerfiles, rehaz, type Historia, type Perfil } from './perfil.ts'
import { pinta, type Aparte, type Lente, type Parte, type Pintura } from './pintura.ts'
import { soloInversor } from './planta.ts'

/** Todo lo que enseña una pantalla con el dibujo, en un solo objeto. En la app lo arma quien habla con el servidor. */
export interface Datos { /** Se entró en un inversor: el dibujo es solo el suyo. */ dentro: Id | null; /** Inversor por inversor, estén o no a la vista. */ partes: Parte[] | null; id: string; h: Historia; p: Perfil; inst: Instalacion; e: Esquema; a: Ahora; lee: Lecturas; pintura: Pintura; faltan: Falta[]; aparte: Aparte; foto: (g: Grupo) => Foto; disp: Disposicion; geos: Geos }
const NADA_F: Falta[] = [], NADA_D: Disposicion = {}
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
      case 'carga': return { propia: (alto, ancho, entera) => <Edificio s={s} alto={alto} ancho={ancho} entera={entera} d={x.d} luces={x.casaKw === null || x.casaKw > 0 ? 1 : 0} gris={x.link && !x.link.enLinea ? 0.85 : 0} /> }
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
export function useInstalacion(x: Item, l: Lente, forma: Forma, /** El inversor en el que se entró. */ dentro: Id | null = null): [Datos, Hacer] {
  const { sistema: s, dia, h, estado, m, ahora, tema } = usar(), H = useSyncExternalStore(oyePerfiles, () => historiaDe(x.id, () => perfilDemo(s))), p = H.p, inst = instalacionDe(p), e = useMemo(() => esquema(inst), [inst]), piezas = usePiezas(), caja = usePaquete(s.escena)?.caja, geos = useMemo(() => geosDe(s, inst, piezas, caja), [s, inst, piezas, caja])
  const C = useMemo(() => circuito(s, dia, h, estado, m), [s, dia, h, estado, m]), lee = useMemo(() => lecturasDemo(s, C, m, inst, h), [s, C, m, inst, h]), a = useMemo(() => calcula(inst, lee), [inst, lee]), faltan = useMemo(() => faltas(inst, { conLectura: p.lecturas.length > 0 }), [inst, p.lecturas.length])
  const conecta = !x.sinLink && inst.piezas.some((q) => q.clase === 'monitoreo'), kl = linkDatos(x), marca = useMemo(() => {
    const u = p.lecturas.at(-1); if (!u) return null
    return debeMarcar(inst, p.lecturas.map((q) => ({ ts: HOY_MS - q.hace * DIA_MS, kwh: q.kwh, entregado: q.entregado })), Array.from({ length: u.hace }, (_, k) => { const b = balance(diaPasado(s, u.hace - k)); return { desde: HOY_MS - (u.hace - k) * DIA_MS, hasta: HOY_MS - (u.hace - k - 1) * DIA_MS, importada: b.calleCasa, exportada: b.solCalle } }), HOY_MS).marca
  }, [inst, p.lecturas, s])
  const aparte = useMemo((): Aparte => { const L = lecturas(s, dia, h, estado), sin = m.pv === null; return { soc: conecta ? m.soc : null, tempInversor: sin ? null : L.inversorTemp, tempBateria: sin ? null : L.bateriaTemp, sinLuz: m.sinLuz, suelto: conecta && m.suelto ? { v: C.T.calle!.v, hz: C.T.calle!.hz ?? null } : null, parado: estado === 'falla' && s.averia === 'inversor' && h > 9.67, modo: conecta ? C.modo : null, caidos: conecta ? C.strings.filter((q) => q.string?.caido).map((q) => q.id) : [], link: conecta ? { enLinea: kl.enLinea, hace: kl.hace(ahora) } : null, marca, dan: conecta ? C.T.inversor!.kw : null } }, [s, dia, h, estado, m, conecta, C, marca, kl.enLinea, ahora]) // eslint-disable-line
  const entera = useMemo(() => pinta(inst, e, a, aparte, l, faltan), [inst, e, a, aparte, l, faltan]), /** Lo de un inversor solo: sus strings, lo que da y adónde va. Sale de la misma lectura. */ sub = useMemo(() => (dentro ? soloInversor(inst, dentro) : null), [inst, dentro]), subE = useMemo(() => sub && esquema(sub), [sub]), subA = useMemo(() => sub && calcula(sub, lee[dentro!] ? { [dentro!]: lee[dentro!]! } : {}), [sub, lee, dentro]), aparteD = useMemo((): Aparte => (sub ? { ...aparte, dan: null, sinLuz: false, suelto: null, modo: lee[dentro!] ? aparte.modo : null } : aparte), [aparte, sub, lee, dentro]), pintura = useMemo(() => { if (!sub) return entera; const q = pinta(sub, subE!, subA!, aparteD, l, []), F = new Map(entera.t['inversor']?.partes?.flatMap((z) => z.filas.map((f) => [f.id, f])) ?? []), t = q.t['panel']; /* Cada string se juzga contra toda la planta, no contra sus pocos vecinos. */ if (t?.filas) t.filas = t.filas.map((f) => ({ ...f, nota: F.get(f.id)?.nota, f: F.get(f.id)?.f, mal: F.get(f.id)?.mal ?? f.mal })); return q }, [sub, subE, subA, aparteD, l, entera]), foto = useMemo(() => fotosDe(s, inst, { ...aparte, d: fraccionDia(h), brillo: m.pv === null ? 0.62 : 0.5 + 0.5 * Math.max(0, Math.min(1, sol(h).altura / 30)), noche: tema === 'noche', casaKw: m.casa, aviso: estado === 'falla' }), [s, inst, aparte, h, tema, m.casa, m.pv, estado, piezas])
  return [{ id: x.id, dentro, partes: entera.t['inversor']?.partes ?? null, h: H, p, inst: sub ?? inst, e: subE ?? e, a: subA ?? a, lee, pintura, faltan: sub ? NADA_F : faltan, aparte, foto, disp: sub ? NADA_D : p.disp[forma], geos }, { guardar: (q) => guarda(x.id, q), mover: (d) => guarda(x.id, mueve(p, forma, d)), ordenar: () => guarda(x.id, ordenaSolo(p, forma)), deshacer: () => deshaz(x.id), rehacer: () => rehaz(x.id), cerrar: () => cierra(x.id) }]
}

// ── Los nombres de siempre (`s0`, `bateria`, `link`…) y los de las piezas ──
/** De un equipo como lo llama el resto de la ficha a su sitio en el dibujo. */
export function enDibujo(inst: Instalacion, e: Esquema, viejo: string): Id | null {
  const id = viejo.replace('!', ''), hay = (q: Id) => (inst.piezas.some((p) => p.id === q) ? dondeEsta(e, q) : null)
  // Uno de varios. Dentro de otro inversor, el que no está no se señala.
  if (/^i\d+$/.test(id)) { const I = inst.piezas.filter((p) => p.clase === 'inversor'), q = I.find((p) => p.id === `inversor:inversor:${+id.slice(1) + 1}`); return q ? (I.length > 1 ? q.id : dondeEsta(e, q.id)) : I.length === 1 && !/:\d+$/.test(I[0]!.id) ? dondeEsta(e, I[0]!.id) : null }
  if (/^s\d+$/.test(id)) return inst.piezas.some((p) => p.id === `string:${id}`) ? `string:${id}` : null
  if (id.startsWith('bateria')) return hay('breaker-bateria') && viejo === 'bateria' ? dondeEsta(e, 'bateria') : dondeEsta(e, 'bateria')
  const de: Record<string, () => Id | null> = { inversor: () => dondeEsta(e, 'inversor'), poste: () => hay('calle'), acometida: () => hay('calle'), calle: () => (viejo === 'calle' ? hay('principal') ?? hay('calle') : hay('calle')), medidor: () => hay('medidor'), tablero: () => hay('tablero-casa') ?? hay('tablero'), casa: () => hay('carga') ?? hay('casa'), link: () => hay('monitoreo'), datos: () => hay('monitoreo'), generador: () => hay('generador') }
  return de[id]?.() ?? dondeEsta(e, id)
}
/** Y al revés: los que tienen su ficha hecha. Nulo: la pinta `FichaPieza`. */
export const enFicha = (id: Id): string | null => (id.startsWith('string:') ? id.slice(7) : /^inversor:.*\d$/.test(id) ? `i${+id.match(/\d+$/)![0] - 1}` : ({ inversor: 'inversor', bateria: 'bateria', monitoreo: 'link', calle: 'poste', carga: 'casa' } as Record<string, string>)[id] ?? null)
