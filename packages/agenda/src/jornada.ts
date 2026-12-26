/** El día del equipo: a qué hora se llega a cada casa. Lo que ya pasó pone la hora; lo demás se estima detrás. */
import { feriado } from './feriados.ts'
import { equipoDe, leer, type Lectura } from './lectura.ts'
import { aprox, cuando, enPalabras, minutoDe } from './tiempo.ts'
import type { Agenda, Aviso, Dia, Estado, Instante, Jornada, Lugar, Minuto, Motivo, Parada, Visita } from './tipos.ts'

/** Por las calles se anda más que en línea recta. */
const FACTOR_CALLE = 1.3
/** Cada tramo empieza y acaba entre calles: los primeros kilómetros van despacio y el resto, por carretera. */
const CIUDAD_KM = 15, KMH_CIUDAD = 30, KMH_CARRETERA = 75
/** Terminar un poco tarde no pide una decisión. */
const HOLGURA = 30

/** Kilómetros por la calle. Estimados: no hay servicio de rutas. */
export function kmEntre(a: Lugar, b: Lugar): number {
  const rad = (g: number) => (g * Math.PI) / 180
  const x = Math.sin(rad(b.latitud - a.latitud) / 2) ** 2 + Math.cos(rad(a.latitud)) * Math.cos(rad(b.latitud)) * Math.sin(rad(b.longitud - a.longitud) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(x)) * FACTOR_CALLE
}
/** Minutos de un tramo. */
export const viaje = (km: number): Minuto => Math.ceil((Math.min(km, CIUDAD_KM) / KMH_CIUDAD + Math.max(0, km - CIUDAD_KM) / KMH_CARRETERA) * 60)

/** Una visita en su día. Con hora, en cuanto se recorre. */
export interface Paso { v: Visita; estado: Estado; motivos: Motivo[]; minutos: number }
export interface Hora extends Paso { llega: Minuto; termina: Minuto; km: number | null }
export interface DiaDe { horas: Hora[]; km: number; /** Minutos de carretera, tramo a tramo. */ camino: number }

const falta = (p: Paso) => p.estado === 'puesta'
/** Primero lo empezado, por su hora; detrás lo que falta, en el orden decidido. */
export function ordenar(L: Lectura, pasos: Paso[]): Paso[] {
  const inicio = ({ v }: Paso) => { const s = L.de(v); return s.llego ?? s.termino ?? s.salio! }
  return pasos.sort((a, b) => +falta(a) - +falta(b) || (falta(a) ? a.v.orden - b.v.orden : inicio(a) - inicio(b)) || (a.v.id < b.v.id ? -1 : 1))
}
export function delDia(L: Lectura, dia: Dia): Paso[] {
  return ordenar(L, L.a.visitas.flatMap((v): Paso[] => {
    const { estado, dia: suyo } = L.de(v), motivos = L.motivosDe(v)
    return suyo !== dia || estado === 'cancelada' ? [] : [{ v, estado, motivos, minutos: L.minutosDe(motivos, v) }]
  }))
}

/** Recorre el día de todos a la vez: quien acompaña espera y hace esperar. */
export function recorrer(L: Lectura, dia: Dia, pasos: Paso[]): Map<string, DiaDe> {
  const minuto = (t: Instante) => minutoDe(t, dia, L.a.zona), ahora = minuto(L.a.ahora)
  const gente = new Map(L.a.tecnicos.map((t) => {
    const entra = Math.max(ahora, (L.turno(t.id, dia) ?? L.a.semana.find((x) => x))?.desde ?? 0)
    return [t.id, { base: t.base, entra, libre: entra, donde: t.base, horas: [] as Hora[], km: 0, camino: 0 }]
  }))
  for (const p of pasos) {
    const { v, minutos } = p, s = falta(p) ? null : L.de(v), casa = L.casas.get(v.casa)!.lugar
    const van = (s?.equipo ?? equipoDe(v)).flatMap((t) => gente.get(t) ?? [])
    const tramos = van.map((e) => (e.donde ? kmEntre(e.donde, casa) : null)), camino = tramos.map((km) => (km === null ? 0 : viaje(km)))
    const salio = s?.salio ? minuto(s.salio) : null, termino = s?.termino ? minuto(s.termino) : null
    let llega: Minuto
    if (s?.llego) llega = minuto(s.llego)
    // Terminó sin haber marcado que llegó: se calcula hacia atrás.
    else if (termino !== null) llega = Math.min(termino, Math.max(termino - minutos, ...van.map((e) => e.horas.at(-1)?.termina ?? 0)))
    else if (salio !== null) llega = Math.max(ahora, salio + Math.max(0, ...camino))
    else llega = Math.max(v.dicho?.desde ?? 0, ...van.map((e, i) => e.libre + camino[i]!))
    // Mientras no diga que terminó, sigue allí; de un día que ya pasó no se estira más.
    const termina = termino ?? (s && dia === L.hoy ? Math.max(llega + minutos, ahora) : llega + minutos)
    van.forEach((e, i) => {
      // Si salió hacia aquí sin decir que terminaba allí, allí ya no estaba.
      const antes = e.horas.at(-1), dejo = antes && salio !== null && salio >= antes.llega ? Math.min(salio, llega) : llega
      if (antes && antes.termina > dejo) antes.termina = Math.max(antes.llega, dejo)
      e.horas.push({ ...p, llega: Math.max(llega, antes?.termina ?? 0), termina, km: tramos[i]! })
      e.km += tramos[i] ?? 0
      e.camino += camino[i]!
      e.libre = Math.max(e.entra, termina)
      e.donde = casa
    })
  }
  for (const e of gente.values()) if (e.horas.length && e.base && e.donde) { const vuelta = kmEntre(e.donde, e.base); e.km += vuelta; e.camino += viaje(vuelta) }
  return gente
}

/** Lo que pide una decisión sobre lo que aún no ha empezado. */
export function avisosDe(L: Lectura, dia: Dia, tecnico: string, d: DiaDe): Aviso[] {
  const turno = L.turno(tecnico, dia), nombre = L.tecnicos.get(tecnico)!.nombre
  return d.horas.flatMap(({ v, estado, motivos, llega, termina }) => {
    const r: Aviso[] = [], avisa = (que: Aviso['que'], texto: string) => r.push({ que, visita: v.id, texto })
    if (estado !== 'puesta' && estado !== 'en_camino') return r
    if (v.dicho && llega > v.dicho.hasta) avisa('tarde', `Llegaría ${aprox(llega)} y se le dijo ${enPalabras(v.dicho)}`)
    if (estado === 'en_camino') return r
    if (!turno) avisa('no_trabaja', feriado(dia) ? `Es feriado: ${feriado(dia)}` : L.ausencia(tecnico, dia) ? `${nombre} no viene` : `${nombre} no trabaja ese día`)
    else if (termina > turno.hasta + HOLGURA) avisa('no_cabe', `Terminaría ${aprox(termina)}`)
    if (motivos.some((m) => m.techo) && L.a.lluvia.some((x) => x.casa === v.casa && x.dia === dia)) avisa('lluvia', 'Lluvia fuerte y hay que subir al techo')
    if (!motivos.length) avisa('sin_motivo', 'Ya no hay por qué ir')
    return r
  })
}

const dias = new WeakMap<Lectura, Map<Dia, Map<string, DiaDe>>>()
function elDia(L: Lectura, dia: Dia): Map<string, DiaDe> {
  let hechos = dias.get(L)
  if (!hechos) dias.set(L, (hechos = new Map()))
  let r = hechos.get(dia)
  if (!r) hechos.set(dia, (r = recorrer(L, dia, delDia(L, dia))))
  return r
}

/** El día de un técnico, con las horas que marcó y las que se estiman. */
export function jornada(a: Agenda, tecnico: string, dia: Dia): Jornada {
  const L = leer(a), d = elDia(L, dia).get(tecnico) ?? { horas: [], km: 0, camino: 0 }
  const paradas = d.horas.map(({ v, estado, motivos, llega, termina, km }): Parada => {
    const s = L.de(v)
    return {
      visita: v.id, casa: v.casa, estado, llega, termina, real: { llega: s.llego !== null, termina: s.termino !== null }, km, dicho: v.dicho,
      tarde: v.dicho ? Math.max(0, llega - v.dicho.hasta) : 0, motivos, sumados: motivos.filter((m) => !v.motivos.includes(m.id)), sobran: L.sobranDe(v), luego: L.luegoDe(v),
    }
  })
  const sinCerrar = a.visitas.filter((v) => {
    const s = L.de(v)
    return s.estado === 'en_curso' && s.equipo[0] === tecnico && (s.dia! < L.hoy ? dia === L.hoy : s.dia === dia && s.seFue)
  }).sort((x, y) => L.de(x).llego! - L.de(y).llego! || (x.id < y.id ? -1 : 1))
  return {
    tecnico, dia, turno: L.turno(tecnico, dia), paradas, km: d.km, estimado: true,
    camino: d.camino, trabajo: paradas.reduce((t, p) => t + p.termina - p.llega, 0),
    avisos: [
      ...sinCerrar.map((v): Aviso => ({ que: 'sin_cerrar', visita: v.id, texto: `Llegó ${cuando(L.de(v).dia!, L.hoy)} y no ha dicho si terminó` })),
      ...(L.tecnicos.has(tecnico) ? avisosDe(L, dia, tecnico, d) : []),
    ],
  }
}
