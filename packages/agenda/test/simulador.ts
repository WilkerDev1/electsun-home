/**
 * Un equipo que vive meses con imprevistos al azar. Después de cada suceso se comprueban las seis condiciones de `docs/agenda.md`
 * contra un libro propio, que no usa la lógica del paquete. Cuando algo falla, cuenta la historia más corta que lo provoca.
 */
import {
  alrededor, aplicar, cuando, decidir, descartar, diaDe, hora, instante, jornada, mensajeCliente, minutoDe, poner, porAgendar, proponer, remedios,
  type Agenda, type Decision, type Dia, type Hecho, type Jornada, type Motivo, type Opcion, type Parada, type Visita,
} from '../src/index.ts'
import { sumarDias } from '../src/tiempo.ts'

const ZONA = 'America/Santo_Domingo', INICIO = '2027-01-04'
/** Qué pasa, con dos números que deciden los detalles, y cuántos minutos después de lo anterior. */
export interface Suceso { que: number; x: number; y: number; min: number }
export class Falla extends Error {}

interface Mundo {
  a: Agenda
  n: number
  /** Lo que han marcado los teléfonos que no tienen señal. */
  sinSenal: Map<string, Hecho[]>
  /** Lo que la otra oficina tiene en pantalla, y desde cuándo no la refresca. */
  otra: Agenda
  ultima: { deshacer: Decision; antes: Agenda } | null
  /** El libro: lo resuelto de verdad, llevado aparte. */
  libro: { solos: Set<string>; descartados: Set<string>; hechos: Hecho[] }
  /** Las recién creadas que se deshicieron: el servidor las guarda canceladas, por si llega algo de ellas. */
  borradas: Map<string, Visita>
  /** Las visitas que alguien aceptó mover en este paso. */
  permiso: Set<string>
  relato: string[]
}

const azar = (n: number) => { let s = n + 1; return () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0; return ((s ^ (s >>> 13)) >>> 0) / 2 ** 32 } }
const CASAS: Agenda['casas'] = (() => {
  const r = azar(7)
  return Array.from({ length: 24 }, (_, i) => ({
    id: `c${i}`, nombre: `Casa ${i}`, lugar: { latitud: 18.4 + r() * (i % 6 ? 0.15 : 0.45), longitud: -70.05 + r() * (i % 6 ? 0.25 : 0.7) }, instalo: i % 3 ? ['ana', 'beto', 'caro'][i % 3]! : null,
  }))
})()
const mundo = (): Mundo => {
  const jornal = { desde: 480, hasta: 1080 }
  const a: Agenda = {
    ahora: instante(INICIO, 450, ZONA), zona: ZONA, semana: [null, jornal, jornal, jornal, jornal, jornal, jornal], casas: CASAS, ausencias: [], motivos: [], visitas: [], descartes: [], hechos: [], lluvia: [],
    tecnicos: [
      { id: 'ana', nombre: 'Ana', base: { latitud: 18.48, longitud: -69.93 }, semana: null },
      { id: 'beto', nombre: 'Beto', base: { latitud: 18.45, longitud: -69.99 }, semana: [null, jornal, jornal, jornal, jornal, jornal, { desde: 480, hasta: 720 }] },
      { id: 'caro', nombre: 'Caro', base: null, semana: null },
    ],
  }
  return { a, n: 0, sinSenal: new Map(), otra: a, ultima: null, libro: { solos: new Set(), descartados: new Set(), hechos: [] }, borradas: new Map(), permiso: new Set(), relato: [] }
}

const toma = <T>(L: T[], i: number): T | undefined => L[i % Math.max(1, L.length)]
const hoyDe = (a: Agenda) => diaDe(a.ahora, a.zona)
const falla = (m: Mundo, regla: string): never => { throw new Falla(`${regla}\n\nPasó esto:\n${m.relato.join('\n')}`) }
const nombreDe = (a: Agenda, visita: string) => a.visitas.find((v) => v.id === visita)?.casa ?? visita

/** Todos los días en los que algo puede estar puesto o hecho. */
const diasDe = (a: Agenda): Dia[] => [...new Set([...a.visitas.flatMap((v) => (v.dia ? [v.dia] : [])), ...a.hechos.map((x) => diaDe(x.cuando, a.zona)), hoyDe(a)])].sort()
const jornadas = (a: Agenda): Jornada[] => diasDe(a).flatMap((dia) => a.tecnicos.map((t) => jornada(a, t.id, dia)))
const puestas = (a: Agenda): Visita[] => { const s = new Set(jornadas(a).flatMap((j) => j.paradas.filter((p) => p.estado === 'puesta' || p.estado === 'en_camino').map((p) => p.visita))); return a.visitas.filter((v) => s.has(v.id)) }
const clavesDe = (J: Jornada[]) => new Set(J.flatMap((j) => j.avisos.map((x) => `${x.que}|${x.visita}`)))
const promesa = (v: Visita) => JSON.stringify([v.dia, v.dicho, v.tecnico, !!v.cancelada])
const filas = (a: Agenda) => JSON.stringify([a.visitas, a.ausencias, a.descartes].map((T) => [...T].sort((x, y) => (x.id < y.id ? -1 : 1))))

/** Una persona acepta: tiene que salir bien, cambiar justo lo que se dijo y poder deshacerse. `vieja`: lo decidió sobre una pantalla sin refrescar. */
function acepta(m: Mundo, d: Decision, dicho: Opcion['consecuencia'] | null, vieja = false): boolean {
  const antes = m.a, r = aplicar(antes, d)
  if (!r.ok) return false
  m.permiso = new Set(dicho ? dicho.mueve.map((x) => x.visita) : d.visitas.map((c) => (c.antes ?? c.despues)!.id))
  if (dicho) {
    const avisados = m.permiso
    for (const v of puestas(antes)) {
      const n = r.agenda.visitas.find((x) => x.id === v.id)
      if ((!n || promesa(n) !== promesa(v)) && !avisados.has(v.id)) falla(m, `3. Se movió la visita de ${v.casa} y no se dijo`)
      if (v.confirmada && avisados.has(v.id) && !dicho.mueve.find((x) => x.visita === v.id)!.confirmada) falla(m, `3. No se dijo que ${v.casa} había confirmado`)
    }
    const horas = (a: Agenda) => new Map(jornadas(a).flatMap((j) => j.paradas.filter((p) => p.estado === 'puesta').map((p) => [p.visita, `${j.dia}|${p.llega}`] as const))), H = horas(r.agenda)
    for (const [v, x] of vieja ? [] : horas(antes)) {
      const [d1, h1] = x.split('|'), [d2, h2] = (H.get(v) ?? x).split('|')
      if ((d1 !== d2 || Math.abs(+h1! - +h2!) >= 30) && !avisados.has(v) && !dicho.corre.some((q) => q.visita === v && q.a === +h2!)) falla(m, `La consecuencia no dijo que ${nombreDe(antes, v)} pasa de ${x} a ${H.get(v)}`)
    }
    const habia = clavesDe(vieja ? [] : jornadas(antes)), nuevos = [...clavesDe(jornadas(r.agenda))].filter((x) => !habia.has(x) || avisados.has(x.split('|')[1]!)).sort()
    if (!vieja && String(nuevos) !== String(dicho.avisos.map((x) => `${x.que}|${x.visita}`).sort())) falla(m, `La consecuencia no dijo todo: quedan [${nuevos}] y dijo [${dicho.avisos.map((x) => `${x.que}|${x.visita}`)}]`)
  }
  const porCasa = (a: Agenda, casa: string) => puestas(a).filter((v) => v.casa === casa).length, donde = new Map(puestas(r.agenda).map((v) => [v.id, v]))
  for (const { antes: v, despues: n } of d.visitas) {
    if (n && porCasa(r.agenda, n.casa) > Math.max(1, porCasa(antes, n.casa))) falla(m, `Quedan dos visitas puestas en ${n.casa}`)
    if (n?.dia && !n.cancelada && !donde.has(n.id)) falla(m, `Se aceptó poner ${n.casa} y no quedó puesta`)
    if (v?.confirmada && n?.confirmada?.cuando === v.confirmada.cuando && !n.cancelada && JSON.stringify([v.dia, v.dicho]) !== JSON.stringify([n.dia, n.dicho])) falla(m, `3. ${n.casa} sale confirmada para algo a lo que no dijo que sí`)
  }
  const vuelta = aplicar(r.agenda, r.deshacer)
  if (!vuelta.ok || filas(vuelta.agenda) !== filas(antes)) falla(m, '5. Deshacer no devolvió lo que había')
  if (d.visitas.some((c) => c.despues?.deja && !c.antes?.deja)) cuenta('ir solo por lo grave')
  apunta(m, d)
  m.a = r.agenda
  m.ultima = { deshacer: r.deshacer, antes }
  return true
}
/** En el libro, lo que alguien dio por innecesario. */
function apunta(m: Mundo, d: Decision) {
  for (const { antes, despues } of d.descartes) if (despues) m.libro.descartados.add(despues.id); else m.libro.descartados.delete(antes!.id)
}
function elige(m: Mundo, O: Opcion[], y: number, quien: string): string | null {
  const o = toma(O, y)
  if (!o) return null
  if (!acepta(m, o.decision, o.consecuencia)) falla(m, `${quien} no pudo aceptar algo recién ofrecido: ${o.razon}`)
  const v = m.a.visitas.find((x) => x.id === o.visita)
  if (o.llega !== null && jornada(m.a, v!.tecnico!, v!.dia!).paradas.find((p) => p.visita === o.visita)?.llega !== o.llega) falla(m, `Se ofreció llegar a una hora y es otra: ${o.razon}`)
  return `${quien}: ${o.razon} (${o.consecuencia.texto})`
}
/** Una persona cambia algo de una visita a mano. */
const aMano = (m: Mundo, v: Visita): boolean => acepta(m, decidir(m.a, [v]), null)

function marca(m: Mundo, h: Omit<Hecho, 'id' | 'cuando'>): string {
  const x: Hecho = { ...h, id: `h${++m.n}`, cuando: m.a.ahora }, cola = m.sinSenal.get(h.tecnico)
  if (cola) cola.push(x); else recibe(m, [x])
  return `${h.tecnico} marca «${h.que}» en ${nombreDe(m.a, h.visita)}${h.resueltos ? ` y resuelve ${h.resueltos.length}` : ''}${cola ? ', sin señal' : ''}`
}
function recibe(m: Mundo, H: Hecho[]) {
  m.libro.hechos.push(...H)
  const vuelven = [...new Set(H.map((h) => h.visita))].flatMap((id) => m.borradas.get(id) ?? [])
  for (const v of vuelven) m.borradas.delete(v.id)
  m.a = { ...m.a, visitas: [...m.a.visitas, ...vuelven], hechos: [...m.a.hechos, ...H] }
}

type Accion = (m: Mundo, x: number, y: number) => string | null
/** Lo que puede pasar, con su peso: cuanto mayor, más a menudo. */
const SUCESOS: [peso: number, nombre: string, accion: Accion][] = [
  // El técnico sigue con su día, tal como lo ve en su teléfono.
  [44, 'trabajar', (m, x, y) => {
    const t = toma(m.a.tecnicos, x)!.id, hoy = hoyDe(m.a), visto = { ...m.a, hechos: [...m.a.hechos, ...(m.sinSenal.get(t) ?? [])] }, j = jornada(visto, t, hoy)
    const alli = j.paradas.findLast((p) => p.estado === 'en_curso' && !j.avisos.some((q) => q.que === 'sin_cerrar' && q.visita === p.visita)), va = j.paradas.find((p) => p.estado === 'en_camino'), faltan = j.paradas.filter((p) => p.estado === 'puesta'), caso = y % 20
    if (alli && caso !== 19) {
      if (caso === 18) return marca(m, { que: 'nadie', visita: alli.visita, tecnico: t })
      const todos = alli.motivos.map((q) => q.id)
      return marca(m, { que: 'termine', visita: alli.visita, tecnico: t, resueltos: caso >= 15 ? todos.slice(1) : todos })
    }
    if (va && caso !== 17) return marca(m, { que: 'llegue', visita: va.visita, tecnico: t })
    // Casi siempre la siguiente; a veces se salta el orden, y a veces no marca que sale.
    const p = caso === 16 ? faltan[1] : faltan[0]
    return p ? marca(m, { que: caso === 15 ? 'llegue' : 'salgo', visita: p.visita, tecnico: t }) : null
  }],
  [4, 'señal', (m, x) => {
    const t = toma(m.a.tecnicos, x)!.id, cola = m.sinSenal.get(t)
    if (!cola) { m.sinSenal.set(t, []); return `${t} se queda sin señal` }
    m.sinSenal.delete(t)
    // Llega del revés, y algo repetido.
    recibe(m, [...cola].reverse().concat(cola.slice(0, 2)))
    return `${t} recupera la señal: llegan ${cola.length} de golpe`
  }],
  [9, 'motivo nuevo', (m, x, y) => {
    // Lo grave cae a menudo donde ya había trabajo esperando.
    const clase = y % 10, casa = (clase < 2 && toma(porAgendar(m.a), x)?.casa) || toma(m.a.casas, x)!.id, hoy = hoyDe(m.a), id = `m${++m.n}`
    const q: Motivo = clase < 2 ? { id, casa, tipo: 'alerta', texto: 'Alerta', desde: m.a.ahora, grave: true, minutos: 60, techo: false, resuelto: false }
      : clase < 5 ? { id, casa, tipo: 'mantenimiento', texto: 'Mantenimiento', desde: instante(sumarDias(hoy, y % 30), 0, ZONA), grave: false, minutos: 90, techo: true, resuelto: false }
        : { id, casa, tipo: clase === 5 ? 'cotizacion' : 'solicitud', texto: 'Solicitud', desde: m.a.ahora, grave: false, minutos: clase === 5 ? 600 : 45 + (y % 4) * 30, techo: clase === 6, resuelto: false }
    m.a = { ...m.a, motivos: [...m.a.motivos, q] }
    return `entra ${q.tipo}${q.grave ? ' grave' : ''} en ${casa}${q.desde > m.a.ahora ? `, para ${cuando(diaDe(q.desde, ZONA), hoy)}` : ''}`
  }],
  [2, 'se resuelve solo', (m, x) => {
    const q = toma(m.a.motivos.filter((k) => !k.resuelto), x)
    if (!q) return null
    m.libro.solos.add(q.id)
    m.a = { ...m.a, motivos: m.a.motivos.map((k) => (k === q ? { ...k, resuelto: true } : k)) }
    return `se resuelve solo: ${q.tipo} de ${q.casa}`
  }],
  // La oficina acepta lo que se le propone.
  [12, 'aceptar propuesta', (m, x, y) => {
    const f = toma(porAgendar(m.a), x % 4)
    if (!f) return null
    const O = proponer(m.a, f.casa, `v${++m.n}`)
    for (const o of O) if (o.consecuencia.avisos.length || o.consecuencia.mueve.length) falla(m, `Una propuesta para ${f.casa} trae problemas: ${o.razon} (${o.consecuencia.texto})`)
    for (const o of O) if (o.decision.visitas[0]!.despues!.deja && !o.razon.includes('solo por lo grave')) falla(m, `Una propuesta para ${f.casa} deja algo para después y no lo dice: ${o.razon}`)
    if (!O.length && f.visita && remedios(m.a, { que: 'otro_dia', visita: f.visita }, '').some((o) => o.decision.visitas[0]!.despues!.dia! > hoyDe(m.a))) falla(m, `No se propone nada para ${f.casa} y sí cabe otro día`)
    return elige(m, O, y % 3, `oficina, para ${f.casa}`)
  }],
  // La otra oficina propone o arrastra sobre lo que tiene en pantalla, que puede ser viejo.
  [6, 'otra oficina', (m, x, y) => {
    if (y % 4 === 0) { m.otra = m.a; return null }
    const vieja = { ...m.otra, ahora: m.a.ahora }, puesta = toma(puestas(vieja), x), f = toma(porAgendar(vieja), x), casa = y % 4 === 1 ? f?.casa : puesta?.casa
    if (!casa) return null
    const o = y % 4 === 1 ? toma(proponer(vieja, casa, `v${++m.n}`), y) : poner(vieja, casa, { tecnico: puesta!.tecnico!, dia: y % 3 ? puesta!.dia! : sumarDias(hoyDe(m.a), y % 5), antesDe: null }, '')
    if (!o) return null
    const antes = m.a, ok = acepta(m, o.decision, o.consecuencia, true)
    if (!ok && m.a !== antes) falla(m, 'Se rechazó y aun así cambió algo')
    return `la otra oficina, para ${casa}: ${o.razon}. ${ok ? 'Vale' : 'No: ya no es lo que veía'}`
  }],
  // Arrastrar: a cualquier sitio, aunque no convenga.
  [4, 'arrastrar', (m, x, y) => {
    // Muchas veces, para hoy; y a veces, justo la que acaba de volver.
    const hoy = hoyDe(m.a), t = toma(m.a.tecnicos, y)!.id, dia = sumarDias(hoy, y % 3 ? y % 9 : 0), vuelve = x % 4 ? undefined : porAgendar(m.a).find((f) => f.vuelve?.dia === hoy)
    const casa = (vuelve ?? toma([...puestas(m.a), ...porAgendar(m.a)], x))?.casa
    if (!casa) return null
    const orden = () => m.a.tecnicos.map((q) => jornada(m.a, q.id, dia).paradas.filter((p) => p.estado === 'puesta').map((p) => p.casa)), sin = () => String(orden().map((L) => L.filter((c) => c !== casa)))
    const antes = sin(), cola = jornada(m.a, t, dia).paradas.filter((p) => p.estado === 'puesta' && p.casa !== casa), delante = toma([...cola, null], x >> 3) ?? null
    const o = poner(m.a, casa, { tecnico: t, dia, antesDe: delante?.visita ?? null }, `v${++m.n}`), texto = o && elige(m, [o], 0, `la oficina arrastra ${casa}`)
    const suyo = orden()[m.a.tecnicos.findIndex((q) => q.id === t)]!
    // Si ya iba de camino, manda lo que marcó.
    if (o && suyo.includes(casa) && (suyo[suyo.indexOf(casa) + 1] ?? null) !== (delante?.casa ?? null)) falla(m, `Se soltó ${casa} delante de ${delante?.casa ?? 'nadie'} y quedó ${suyo}`)
    if (o && sin() !== antes) falla(m, `Al soltar ${casa} se desordenaron las demás: ${antes} y ahora ${sin()}`)
    return texto
  }],
  [5, 'confirmar', (m, x, y) => {
    const v = toma(puestas(m.a).filter((q) => !q.confirmada), x)
    if (!v) return null
    if (!mensajeCliente(m.a, v.id)) falla(m, `No hay qué decirle a ${v.casa}`)
    const llega = jornadas(m.a).flatMap((j) => j.paradas).find((p) => p.visita === v.id)!.llega
    aMano(m, { ...v, dicho: y % 2 ? alrededor(llega) : v.dicho, confirmada: { cuando: m.a.ahora, quien: 'cliente' } })
    return `${v.casa} confirma ${cuando(v.dia!, hoyDe(m.a))}${y % 2 ? `, y se le dijo ≈ ${hora(llega)}` : ''}`
  }],
  [5, 'aviso', (m, x, y) => {
    const q = toma(jornadas(m.a).flatMap((j) => j.avisos), x)
    if (!q) return null
    if (q.que === 'sin_cerrar') {
      const v = m.a.visitas.find((k) => k.id === q.visita)!, llego = m.a.hechos.find((k) => k.visita === v.id && k.que === 'llegue')!
      recibe(m, [{ id: `h${++m.n}`, visita: v.id, tecnico: llego.tecnico, que: 'termine', cuando: m.a.ahora, resueltos: y % 3 ? v.motivos : [] }])
      return `se aclara que en ${v.casa} se terminó`
    }
    return elige(m, remedios(m.a, { que: 'aviso', visita: q.visita }, `v${++m.n}`), y, `por un aviso de ${q.que} en ${nombreDe(m.a, q.visita)}`)
  }],
  [2, 'no viene', (m, x, y) => {
    const hoy = hoyDe(m.a), desde = sumarDias(hoy, y % 3), ausencia = { id: `a${++m.n}`, tecnico: toma(m.a.tecnicos, x)!.id, desde, hasta: sumarDias(desde, y % 5 === 0 ? 7 : 0) }
    return elige(m, remedios(m.a, { que: 'no_viene', ausencia }, ''), y >> 3, `${ausencia.tecnico} no viene ${cuando(desde, hoy)}`)
  }],
  [4, 'urgencia', (m, x, y) => {
    const f = porAgendar(m.a).find((q) => q.grave) ?? toma(porAgendar(m.a), x)
    return f ? elige(m, remedios(m.a, { que: 'urgencia', casa: f.casa }, `v${++m.n}`), y, `urgencia en ${f.casa}`) : null
  }],
  [2, 'otro día', (m, x, y) => {
    const v = toma(puestas(m.a), x)
    return v ? elige(m, remedios(m.a, { que: 'otro_dia', visita: v.id }, ''), y, `${v.casa} pide otro día`) : null
  }],
  [2, 'cancelar', (m, x, y) => {
    const v = toma(puestas(m.a), x)
    return v ? elige(m, remedios(m.a, { que: 'cancela', visita: v.id, porque: 'El cliente no puede' }, `v${++m.n}`), y, `${v.casa} cancela`) : null
  }],
  [3, 'deshacer', (m) => {
    if (!m.ultima) return null
    const { deshacer, antes } = m.ultima, r = aplicar(m.a, deshacer)
    if (!r.ok) return `no se puede deshacer: ${r.porque}`
    for (const c of deshacer.visitas) {
      const id = (c.antes ?? c.despues)!.id, de = (a: Agenda) => JSON.stringify(a.visitas.find((v) => v.id === id) ?? null)
      if (de(r.agenda) !== de(antes)) falla(m, `5. Deshacer no devolvió ${id} a como estaba`)
    }
    m.permiso = new Set(deshacer.visitas.map((c) => (c.antes ?? c.despues)!.id))
    apunta(m, deshacer)
    for (const { antes: v, despues } of deshacer.visitas) if (v && !despues) m.borradas.set(v.id, { ...v, cancelada: { cuando: m.a.ahora, porque: 'Se deshizo' } })
    m.a = r.agenda
    m.ultima = null
    return 'se deshace lo último'
  }],
  [1, 'lluvia', (m, x, y) => {
    const dia = sumarDias(hoyDe(m.a), y % 6)
    m.a = { ...m.a, lluvia: m.a.casas.filter((_, i) => (i + x) % 2).map((c) => ({ casa: c.id, dia })) }
    return `lloverá fuerte ${cuando(dia, hoyDe(m.a))}`
  }],
  [1, 'acompañar', (m, x, y) => {
    const v = toma(puestas(m.a), x), t = toma(m.a.tecnicos, y)!.id
    if (!v || v.tecnico === t) return null
    const d = decidir(m.a, [{ ...v, acompanan: [t] }])
    return acepta(m, d, null) ? `${t} acompaña en ${v.casa}` : null
  }],
  // Alguien decide que ya no hace falta ir por algo, o por nada de lo de esa casa.
  [3, 'descartar', (m, x, y) => {
    const casa = y % 2 ? toma(porAgendar(m.a), x)?.casa : toma(puestas(m.a), x)?.casa, R = fuera(m), suyos = m.a.motivos.filter((q) => q.casa === casa && !R.has(q.id)), cual = toma(suyos, y >> 2)
    const o = casa && cual ? descartar(m.a, casa, (y % 3 ? [cual] : suyos).map((q) => q.id), { quien: 'oficina', nota: 'No lo quiere' }) : null
    return o && elige(m, [o], 0, `en ${casa}`)
  }],
  // Vienen de antes, puestas a mano a la misma hora: todas con el mismo número en el orden.
  [2, 'empatar', (m) => {
    const suyas = new Set(jornadas(m.a).flatMap((j) => j.paradas.filter((p) => p.estado === 'puesta').map((p) => p.visita)))
    return acepta(m, decidir(m.a, m.a.visitas.filter((q) => suyas.has(q.id)).map((q) => ({ ...q, orden: 480 }))), null) ? 'todas las puestas quedan con el mismo orden' : null
  }],
  // El servidor cierra lo terminado y deja de cargar lo viejo.
  [2, 'servidor', (m) => {
    // Mientras quede algo en un teléfono sin señal, no se da nada por cerrado.
    if ([...m.sinSenal.values()].some((cola) => cola.length)) return null
    const corte = m.a.ahora - 4 * 86_400_000, viejas = new Set(m.a.hechos.filter((q) => q.que === 'termine' && q.cuando < corte).map((q) => q.visita)), R = resueltos(m)
    const motivos = m.a.motivos.map((q) => (R.has(q.id) ? { ...q, resuelto: true } : q)), visitas = m.a.visitas.filter((v) => !viejas.has(v.id) && !(v.cancelada && v.cancelada.cuando < corte && !m.a.hechos.some((q) => q.visita === v.id)))
    m.a = { ...m.a, motivos: motivos.filter((q) => !q.resuelto || visitas.some((v) => v.motivos.includes(q.id))), visitas, hechos: m.a.hechos.filter((q) => !viejas.has(q.visita)) }
    return null
  }],
]
const RULETA = SUCESOS.flatMap((s) => Array.from({ length: s[0] }, () => s))
/** Cuántas veces ha ocurrido cada uno: lo que nunca ocurre no prueba nada. */
export const veces = new Map([...SUCESOS.map(([, nombre]) => nombre), 'ir solo por lo grave'].map((nombre) => [nombre, 0]))
const cuenta = (nombre: string) => veces.set(nombre, veces.get(nombre)! + 1)

/** Lo resuelto según el libro: lo que se resolvió solo y lo que dijo el primer «terminé» de cada visita. */
function resueltos(m: Mundo): Set<string> {
  const primero = new Map<string, Hecho>()
  for (const x of m.libro.hechos) if (x.que === 'termine') { const y = primero.get(x.visita); if (!y || x.cuando < y.cuando || (x.cuando === y.cuando && x.id < y.id)) primero.set(x.visita, x) }
  return new Set([...m.libro.solos, ...[...primero.values()].flatMap((x) => x.resueltos ?? [])])
}

/** Por lo que ya no hay que ir. */
const fuera = (m: Mundo) => new Set([...resueltos(m), ...m.libro.descartados])

function comprobar(m: Mundo, antes: Agenda) {
  const { a, permiso } = m, hoy = hoyDe(a), J = jornadas(a), F = porAgendar(a), R = fuera(m), ahora = minutoDe(a.ahora, hoy, a.zona)
  // 1. Ningún motivo se pierde ni sale dos veces.
  const enVisita = new Map<string, Set<string>>(), sitios = new Map<string, number>()
  for (const j of J) for (const p of j.paradas) if (p.estado !== 'terminada') {
    enVisita.set(p.visita, new Set([...p.motivos, ...p.luego].map((q) => q.id)))
    const deja = a.visitas.find((v) => v.id === p.visita)!.deja, solo = p.motivos.find((q) => deja?.includes(q.id))
    if (solo) falla(m, `1. ${solo.tipo} de ${p.casa} se dejó para después y se sumó solo`)
  }
  for (const L of [...F.map((f) => f.motivos.map((q) => q.id)), ...enVisita.values()]) for (const id of L) sitios.set(id, (sitios.get(id) ?? 0) + 1)
  for (const q of a.motivos) {
    const n = sitios.get(q.id) ?? 0, lejos = diaDe(q.desde, a.zona) > sumarDias(hoy, 14)
    if (R.has(q.id) ? n !== 0 : n > 1 || (n === 0 && !lejos)) falla(m, `1. ${q.tipo} de ${q.casa} (${R.has(q.id) ? 'ya fuera' : 'sin resolver'}) sale ${n} veces`)
  }
  if (new Set(F.map((f) => f.casa)).size !== F.length) falla(m, 'Una casa sale dos veces por agendar')
  // 2. Nadie está en dos sitios a la vez.
  const dondeEsta = new Map<string, string>(), horaDe = new Map<string, number>()
  for (const j of J) {
    j.paradas.forEach((p, i) => {
      const sig = j.paradas[i + 1]
      if (p.termina < p.llega || (sig && sig.llega < p.termina)) falla(m, `2. ${j.tecnico} está en dos sitios ${cuando(j.dia, hoy)}: ${j.paradas.map((q) => `${q.casa} ${q.llega}-${q.termina}`).join(', ')}`)
      if (sig?.estado === 'puesta' && sig.llega < p.termina + Math.min(sig.km ?? 0, 15) * 2 + Math.max(0, (sig.km ?? 0) - 15) * 0.8 - 1) falla(m, `2. A ${j.tecnico} no le da tiempo de ${p.casa} a ${sig.casa}`)
      if ((dondeEsta.get(p.visita) ?? j.dia) !== j.dia) falla(m, `2. La visita de ${p.casa} sale en dos días`)
      dondeEsta.set(p.visita, j.dia)
      if (p.estado === 'puesta') {
        if ((horaDe.get(p.visita) ?? p.llega) !== p.llega) falla(m, `2. A ${p.casa} llegan juntos a horas distintas`)
        horaDe.set(p.visita, p.llega)
        // 4. Nada queda programado en el pasado.
        if (j.dia < hoy || (j.dia === hoy && p.llega < ahora)) falla(m, `4. ${p.casa} sigue puesta ${cuando(j.dia, hoy)} a las ${hora(p.llega)}`)
      }
    })
    // Si van dos, uno puede irse y el otro seguir allí: de esas solo se mira que no se pisen.
    const deUno = (p: Parada) => !a.visitas.find((v) => v.id === p.visita)!.acompanan?.length && new Set(a.hechos.filter((q) => q.visita === p.visita).map((q) => q.tecnico)).size < 2
    const abiertas = j.paradas.filter((p) => (p.estado === 'en_curso' || p.estado === 'en_camino') && deUno(p)).filter((p) => !j.avisos.some((q) => q.que === 'sin_cerrar' && q.visita === p.visita))
    if (j.dia === hoy && abiertas.some((p) => p.estado === 'en_curso' && p.termina < ahora)) falla(m, `4. ${j.tecnico} sigue en una casa y la agenda dice que ya terminó`)
    if (j.dia === hoy && abiertas.length > 1) falla(m, `2. ${j.tecnico} está en curso en ${abiertas.map((p) => p.casa)}`)
  }
  for (const p of J.filter((j) => j.dia === hoy).flatMap((j) => j.paradas)) {
    const suyos = a.hechos.filter((q) => q.visita === p.visita), ultimo = suyos.reduce<Hecho | null>((q, z) => (q && q.cuando >= z.cuando ? q : z), null)
    if (p.estado === 'puesta' && ultimo?.que === 'nadie' && diaDe(ultimo.cuando, a.zona) === hoy) falla(m, `4. En ${p.casa} no había nadie y sigue puesta hoy`)
  }
  // 3. Una visita confirmada no se mueve sin que una persona lo acepte: ni su fila, ni lo que se enseña de ella.
  for (const v of puestas(antes)) {
    if (!v.confirmada || permiso.has(v.id)) continue
    const n = a.visitas.find((q) => q.id === v.id)
    if (n && promesa(n) !== promesa(v)) falla(m, `3. ${v.casa} había confirmado y se movió sola`)
  }
  // 6. Los mismos hechos en otro orden, y alguno repetido, dan la misma agenda.
  const alReves: Agenda = { ...a, hechos: [...a.hechos.slice(0, 5), ...[...a.hechos].reverse()], visitas: [...a.visitas].reverse(), motivos: [...a.motivos].reverse() }
  const distinta = jornadas(alReves).find((j, i) => JSON.stringify(j) !== JSON.stringify(J[i]))
  if (distinta) falla(m, `6. Los mismos hechos en otro orden dan otra jornada a ${distinta.tecnico} ${cuando(distinta.dia, hoy)}`)
  if (JSON.stringify(porAgendar(alReves)) !== JSON.stringify(F)) falla(m, '6. Los mismos hechos en otro orden dan otra lista por agendar')
}

/** Vive una lista de sucesos. De noche no pasa nada: se salta a la mañana siguiente. Devuelve cuántos días duró. */
export function vivir(S: Suceso[], vividos: Suceso[] = []): number {
  const m = mundo()
  for (const s of S) {
    vividos.push(s)
    const dia = hoyDe(m.a), min = minutoDe(m.a.ahora, dia, ZONA) + s.min
    const antes = (m.a = { ...m.a, ahora: instante(min > 1140 ? sumarDias(dia, 1) : dia, min > 1140 ? 450 : min, ZONA) })
    m.permiso = new Set()
    const [, nombre, accion] = RULETA[s.que % RULETA.length]!, texto = accion(m, s.x, s.y)
    if (texto || m.a !== antes) cuenta(nombre)
    if (texto) m.relato.push(`${hoyDe(m.a)} ${hora(minutoDe(m.a.ahora, hoyDe(m.a), ZONA))}  ${texto}`)
    comprobar(m, antes)
  }
  return Math.round((m.a.ahora - instante(INICIO, 450, ZONA)) / 86_400_000)
}

/** La historia más corta que rompe lo mismo: se corta donde falló y se van quitando trozos, cada vez más pequeños. */
function reducir(S: Suceso[], fallo: Falla): Falla {
  const regla = fallo.message.slice(0, 2), tope = Date.now() + 15_000
  const rompe = (L: Suceso[]): Falla | null => { try { vivir(L); return null } catch (e) { return e instanceof Falla && e.message.startsWith(regla) ? e : null } }
  for (let trozo = Math.ceil(S.length / 2); trozo >= 1 && Date.now() < tope; trozo = trozo === 1 ? 0 : Math.ceil(trozo / 2)) {
    for (let i = S.length - trozo; i > -trozo; i -= trozo) {
      const menos = S.filter((_, k) => k < i || k >= i + trozo), f = rompe(menos)
      if (f) { S = menos; fallo = f }
    }
  }
  return fallo
}

/** Vive equipos distintos, uno por semilla. Nulo si todo se cumplió; si no, la historia más corta que lo rompe. */
export function probar(desde: number, vidas: number, sucesos: number, corta = true): string | null {
  for (let semilla = desde; semilla < desde + vidas; semilla++) {
    const r = azar(semilla), n = (max: number) => Math.floor(r() * max), S = Array.from({ length: sucesos }, (): Suceso => ({ que: n(RULETA.length), x: n(1000), y: n(1000), min: n(46) })), vividos: Suceso[] = []
    try { vivir(S, vividos) } catch (e) {
      if (!(e instanceof Falla)) throw e
      return `Semilla ${semilla}. ${(corta ? reducir(vividos, e) : e).message}`
    }
  }
  return null
}
