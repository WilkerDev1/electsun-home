import type { Perfil } from '@electsun/contratos'
import { textoAscii } from './decodificar.ts'
import type { AjustesPuerto } from './grabacion.ts'
import { type Consulta, ErrorModbus, Maestro } from './maestro.ts'
import type { Dialecto } from './trama.ts'
import { type Abrir, textoAjustes, type Transporte } from './transporte.ts'

export interface Direccion { ajustes: AjustesPuerto; id: number; dialecto: Dialecto }
interface Candidato extends Direccion { sondas: Sonda[]; esperaMs: number; pausaMs: number }
type Sonda = Pick<Consulta, 'funcion' | 'direccion' | 'cantidad'>

export interface Razon { descripcion: string; puntos: number; cumple: boolean; visto: string }
export interface Puntaje { perfil: Perfil; puntos: number; razones: Razon[] }
export interface Hallazgo extends Direccion {
  serie: string | null
  /** Sigue abierto: quien lo pide lo cierra. */
  transporte: Transporte
  /** null si nadie llega al umbral o si dos empatan: mejor no saber que equivocarse. */
  perfil: Perfil | null
  puntajes: Puntaje[]
  explicacion: string
}
/** Lo que se sabe del último que se reconoció. Solo sirve con su serie: sin ella no se distingue de otro igual. */
export interface Recordado { perfil: string; serie: string; candidatos: { perfil: string; puntos: number }[] }
export interface Busqueda {
  hallazgo: Hallazgo | null
  /** Qué se oyó donde nadie contestó bien: orienta a quien está delante del inversor. */
  pistas: { ajustes: AjustesPuerto; tipo: 'ruido' | 'eco'; hex: string }[]
  probadas: number
}
export interface OpcionesBusqueda {
  perfiles: readonly Perfil[]
  /** Dónde contestó la última vez: se prueba primero. */
  conocida?: Direccion
  /** Quién era: si en `conocida` contesta la misma serie, es él, y no se pasan las pruebas de todos los perfiles. */
  recordado?: Recordado
  /** Barrido largo de velocidades, paridades e ID, para cuando lo probable no funcionó. */
  exhaustiva?: boolean
  /** Direcciones que ningún perfil trae de fábrica: se preguntan detrás de todo lo demás, a la velocidad de cada perfil. */
  otrosIds?: number[]
  /** Lo que se va a probar, por orden: `alProbar` dice por cuál va. */
  alListar?: (lista: readonly Direccion[]) => void
  /** Restringe la búsqueda. */
  baudios?: number[]
  paridades?: AjustesPuerto['paridad'][]
  ids?: number[]
  /** El destino es de red: la velocidad la pone el otro lado y solo se prueba una vez. */
  red?: boolean
  senal?: AbortSignal
  alProbar?: (c: Direccion, i: number, total: number) => void
  /** false: basta con saber quién contesta. */
  reconocer?: boolean
  /** Alguien contestó y empieza el reconocimiento. */
  alReconocer?: (c: Direccion) => void
  /** Tope de espera por pregunta mientras se busca. */
  esperaMs?: number
}

const GENERICAS: Sonda[] = [{ funcion: 3, direccion: 0, cantidad: 1 }, { funcion: 4, direccion: 0, cantidad: 1 }]
const ESPERA_BUSCANDO = 600
const claveSonda = (s: Sonda) => `${s.funcion}:${s.direccion}+${s.cantidad}`
const claveDireccion = (d: Direccion) => `${textoAjustes(d.ajustes)} ${d.id} ${d.dialecto}`

/** Combinaciones por orden de probabilidad: cuantos más perfiles las usan, y más arriba en su lista, antes van. */
export function candidatos(o: OpcionesBusqueda, dialectos: readonly Dialecto[] = ['rtu', 'lux']): Candidato[] {
  const mapa = new Map<string, Candidato & { peso: number; soloPerfil?: boolean }>()
  const sumar = (d: Direccion, peso: number, sondas: Sonda[], esperaMs: number, pausaMs: number) => {
    if (o.baudios && !o.red && !o.baudios.includes(d.ajustes.baudios)) return
    if (o.paridades && !o.red && !o.paridades.includes(d.ajustes.paridad)) return
    if ((d.id === 0 && d.dialecto !== 'lux') || !dialectos.includes(d.dialecto)) return
    const c = mapa.get(claveDireccion(d)) ?? { ...d, peso: 0, sondas: [], esperaMs: 0, pausaMs: 0 }
    c.peso += peso
    for (const s of sondas) if (!c.sondas.some((x) => claveSonda(x) === claveSonda(s))) c.sondas.push(s)
    c.esperaMs = Math.max(c.esperaMs, Math.min(esperaMs, o.esperaMs ?? ESPERA_BUSCANDO))
    c.pausaMs = Math.max(c.pausaMs, pausaMs)
    mapa.set(claveDireccion(d), c)
  }
  const normal: Dialecto = dialectos.includes('rtu') ? 'rtu' : 'tcp'
  for (const p of o.perfiles) {
    const c = p.comunicacion
    const sonda = p.identificacion.pruebas.find((x) => x.puntos > 0 && x.regla.tipo !== 'excepcion')
    const sondas = sonda ? [{ funcion: sonda.funcion, direccion: sonda.direccion, cantidad: sonda.cantidad }] : []
    const ids = o.ids ?? c.ids
    c.baudios.forEach((baudios, i) => ids.forEach((id, j) => {
      if (o.red && i > 0) return
      const ajustes = { baudios, paridad: c.paridad, bitsParada: c.bitsParada }
      const peso = 1 / ((1 + i * 2) * (1 + j * 2))
      sumar({ ajustes, id, dialecto: normal }, peso, sondas, c.esperaMs, c.pausaMs)
    }))
    // Luxpower tiene además una trama propia, a la que se pregunta sin saber el ID ni la serie. Va después de la estándar.
    if (c.tramaPropia === 'lux') c.baudios.forEach((baudios, i) => {
      if (o.red && i > 0) return
      sumar({ ajustes: { baudios, paridad: c.paridad, bitsParada: c.bitsParada }, id: 0, dialecto: 'lux' }, 0.01 / (1 + i), sondas, c.esperaMs, c.pausaMs)
    })
  }
  // Alguien cambió la dirección, o hay varios en paralelo. Luxpower no hace falta: su trama contesta sin saberla.
  const deFabrica = new Set(mapa.keys())
  if (o.otrosIds) for (const p of o.perfiles) {
    const c = p.comunicacion
    if (c.tramaPropia === 'lux' && dialectos.includes('lux')) continue
    const sonda = p.identificacion.pruebas.find((x) => x.puntos > 0 && x.regla.tipo !== 'excepcion')
    c.baudios.forEach((baudios, i) => {
      if (o.red && i > 0) return
      for (const id of o.otrosIds!) {
        // Por red la velocidad no cuenta: una sola pregunta por dirección.
        const d = { ajustes: { baudios: o.red ? 9600 : baudios, paridad: c.paridad, bitsParada: c.bitsParada }, id, dialecto: normal }
        if (deFabrica.has(claveDireccion(d))) continue
        sumar(d, 1e-5 / (id * (1 + i)), sonda ? [{ funcion: sonda.funcion, direccion: sonda.direccion, cantidad: sonda.cantidad }] : [], c.esperaMs, 100)
        const puesto = mapa.get(claveDireccion(d))
        if (puesto) puesto.soloPerfil = true
      }
    })
  }
  if (o.exhaustiva) {
    const baudios = o.red ? [9600] : o.baudios ?? [9600, 19200, 115200, 38400, 4800, 57600, 2400]
    const paridades = o.red ? ['N' as const] : o.paridades ?? (['N', 'E'] as const)
    const ids = o.ids ?? Array.from({ length: 10 }, (_, i) => i + 1)
    let peso = 1e-6
    for (const paridad of paridades) for (const b of baudios) for (const id of ids) {
      sumar({ ajustes: { baudios: b, paridad, bitsParada: 1 }, id, dialecto: normal }, (peso *= 0.99), GENERICAS, Math.min(300, o.esperaMs ?? 300), 30)
    }
  }
  const lista = [...mapa.values()].sort((a, b) => b.peso - a.peso)
  // En las direcciones raras se pregunta solo lo de cada perfil: cada pregunta sin respuesta es medio segundo.
  for (const c of lista) if (!c.soloPerfil || !c.sondas.length) for (const s of GENERICAS) if (!c.sondas.some((x) => claveSonda(x) === claveSonda(s))) c.sondas.push(s)
  if (o.conocida) {
    const k = claveDireccion(o.conocida)
    // En una dirección que no es de fábrica se pregunta lo mismo que en las de fábrica: hay equipos que ante un hueco callan.
    const iguales = lista.filter((c) => c.dialecto === o.conocida!.dialecto && textoAjustes(c.ajustes) === textoAjustes(o.conocida!.ajustes))
    const sondas = new Map([...GENERICAS, ...iguales.flatMap((c) => c.sondas)].map((s) => [claveSonda(s), s]))
    const primero = mapa.get(k) ?? { ...o.conocida, sondas: [...sondas.values()], esperaMs: 1000, pausaMs: 50 }
    return [primero, ...lista.filter((c) => c !== primero)]
  }
  return lista
}

export async function buscar(abrir: Abrir, o: OpcionesBusqueda): Promise<Busqueda> {
  const pistas: Busqueda['pistas'] = []
  // El primer puerto abierto dice qué dialectos entiende el transporte.
  let lista = candidatos(o)
  const primero = await abrir((o.conocida ?? lista[0])?.ajustes ?? { baudios: 9600, paridad: 'N', bitsParada: 1 })
  lista = candidatos(o, primero.dialectos)
  o.alListar?.(lista)
  let transporte: Transporte | null = primero
  let ajustes = (o.conocida ?? lista[0])?.ajustes
  let probadas = 0
  try {
    for (const c of lista) {
      o.senal?.throwIfAborted()
      o.alProbar?.(c, probadas, lista.length)
      probadas++
      if (!transporte?.abierto || (!o.red && textoAjustes(ajustes!) !== textoAjustes(c.ajustes))) {
        await transporte?.cerrar()
        transporte = null
        transporte = await abrir(c.ajustes)
        ajustes = c.ajustes
      }
      const maestro = new Maestro(transporte, { esperaMs: c.esperaMs, pausaMs: c.pausaMs, reintentos: 0, dialecto: c.dialecto })
      try {
        const mismo = o.recordado && o.conocida && claveDireccion(c) === claveDireccion(o.conocida) ? await reencontrar(maestro, c, o.recordado, o.perfiles) : null
        if (mismo) {
          transporte = null
          return { hallazgo: mismo, pistas, probadas }
        }
        if (!(await contesta(maestro, c, pistas, o.senal))) continue
        o.alReconocer?.(c)
        const hallazgo = await reconocer(maestro, c, o.reconocer === false ? [] : o.perfiles, o.senal, o.esperaMs)
        transporte = null
        return { hallazgo, pistas, probadas }
      } finally { maestro.soltar() }
    }
    return { hallazgo: null, pistas, probadas }
  } finally { await transporte?.cerrar() }
}

async function contesta(m: Maestro, c: Candidato, pistas: Busqueda['pistas'], senal?: AbortSignal): Promise<boolean> {
  for (const s of c.sondas) {
    senal?.throwIfAborted()
    try {
      await m.leer({ id: c.id, ...s })
      return true
    } catch (e) {
      if (!(e instanceof ErrorModbus) || e.fallo === 'cerrado') throw e
      if (e.fallo === 'excepcion') return true
      if (e.fallo !== 'silencio' && !pistas.some((p) => p.tipo === e.fallo && textoAjustes(p.ajustes) === textoAjustes(c.ajustes))) {
        pistas.push({ ajustes: c.ajustes, tipo: e.fallo as 'ruido' | 'eco', hex: (e.recibido ?? '').slice(0, 200) })
      }
    }
  }
  return false
}

/** Una sola pregunta: la serie, donde la pone el perfil de la última vez. Nulo si no contesta o es otra: entonces se reconoce desde cero. */
export async function reencontrar(m: Maestro, d: Direccion, r: Recordado, perfiles: readonly Perfil[]): Promise<Hallazgo | null> {
  const perfil = perfiles.find((p) => p.id === r.perfil)
  if (!perfil) return null
  m.esperaMs = Math.min(perfil.comunicacion.esperaMs, 1000)
  m.reintentos = 0
  if ((await leerSerie(m, d.id, perfil)) !== r.serie) return null
  const puntajes = r.candidatos.flatMap(({ perfil: id, puntos }) => { const p = perfiles.find((x) => x.id === id); return p ? [{ perfil: p, puntos, razones: [] }] : [] })
  return { ajustes: d.ajustes, id: d.id, dialecto: d.dialecto, transporte: m.transporte, serie: r.serie, perfil, puntajes, explicacion: `${perfil.marca} ${perfil.familia}: el mismo de la última vez, con su serie.` }
}

type Resultado = { palabras: number[] } | { excepcion: number } | { fallo: string }

/** Pasa todas las pruebas de todos los perfiles al equipo que ya contesta. Cada lectura distinta se hace una sola vez. */
export async function reconocer(m: Maestro, d: Direccion, perfiles: readonly Perfil[], senal?: AbortSignal, esperaMs = 1000): Promise<Hallazgo> {
  const lecturas = new Map<string, Resultado>()
  m.esperaMs = esperaMs
  m.reintentos = 1
  const leer = async (s: Sonda): Promise<Resultado> => {
    const k = claveSonda(s)
    const hecha = lecturas.get(k)
    if (hecha) return hecha
    senal?.throwIfAborted()
    const r = await m.leer({ id: d.id, ...s }).then(
      (palabras): Resultado => ({ palabras }),
      (e: unknown): Resultado => {
        if (!(e instanceof ErrorModbus) || e.fallo === 'cerrado') throw e
        return e.fallo === 'excepcion' ? { excepcion: e.codigo ?? 0 } : { fallo: e.message }
      },
    )
    lecturas.set(k, r)
    return r
  }
  const puntajes: Puntaje[] = []
  for (const perfil of perfiles) {
    const razones: Razon[] = []
    for (const p of perfil.identificacion.pruebas) {
      const r = await leer(p)
      razones.push({ descripcion: p.descripcion, puntos: p.puntos, cumple: cumple(p.regla, r), visto: resumen(p.regla, r) })
    }
    puntajes.push({ perfil, razones, puntos: razones.reduce((a, x) => a + (x.cumple ? x.puntos : 0), 0) })
  }
  puntajes.sort((a, b) => b.puntos - a.puntos)
  const validos = puntajes.filter((p) => p.puntos >= p.perfil.identificacion.umbral)
  const [a] = validos
  const empatados = a ? validos.filter((x) => x.puntos === a.puntos) : []
  // Dos familias de la misma marca comparten casi todo el mapa: con la marca segura vale más leer que no leer.
  const mismaMarca = empatados.every((x) => x.perfil.marca === a!.perfil.marca)
  // Si empatan los de una familia, ninguno ha dicho ser él: vale lo que tienen en común, que es la base.
  const base = empatados.find((x) => !x.perfil.hereda)?.perfil
  const familia = empatados.every((x) => (x.perfil.hereda ?? x.perfil.id) === base?.id) ? base : undefined
  const perfil = familia ?? (a && (empatados.length === 1 || mismaMarca) ? a.perfil : null)
  const serie = perfil ? await leerSerie(m, d.id, perfil) : null
  return { ...d, transporte: m.transporte, serie, perfil, puntajes, explicacion: explicar(puntajes, perfil, empatados) }
}

/**
 * ¿Sigue al otro lado el equipo que se reconoció? Pasar el cable de un inversor a otro no cierra el puerto, y el nuevo puede
 * contestar en la misma dirección. Se mira la serie y, si no hay con qué compararla, las pruebas de su perfil. Solo lee.
 * null: no contestó lo bastante para saberlo.
 */
export async function sigueSiendo(m: Maestro, id: number, perfil: Perfil, serie: string | null): Promise<boolean | null> {
  if (serie) {
    const ahora = await leerSerie(m, id, perfil)
    if (ahora) return ahora === serie
  }
  let puntos = 0, sinRespuesta = false
  for (const p of perfil.identificacion.pruebas) {
    const r = await m.leer({ id, funcion: p.funcion, direccion: p.direccion, cantidad: p.cantidad }).then(
      (palabras): Resultado => ({ palabras }),
      (e: unknown): Resultado => {
        if (!(e instanceof ErrorModbus) || e.fallo === 'cerrado') throw e
        return e.fallo === 'excepcion' ? { excepcion: e.codigo ?? 0 } : { fallo: e.message }
      },
    )
    if ('fallo' in r) sinRespuesta = true
    else if (cumple(p.regla, r)) puntos += p.puntos
  }
  return puntos >= perfil.identificacion.umbral ? true : sinRespuesta ? null : false
}

async function leerSerie(m: Maestro, id: number, perfil: Perfil): Promise<string | null> {
  const r = perfil.registros.find((x) => x.clave === 'identidad.serie' && x.tipo === 'ascii')
  if (!r) return null
  const w = await m.leer({ id, funcion: r.funcion, direccion: r.direccion, cantidad: r.palabras }).catch(() => null)
  const t = w && textoAscii(w, r.byte === 'intercambiado')
  return t && /^[\x20-\x7e]+$/.test(t) ? t : null
}

function cumple(r: Perfil['identificacion']['pruebas'][number]['regla'], x: Resultado): boolean {
  if (r.tipo === 'excepcion') return 'excepcion' in x
  if (!('palabras' in x)) return false
  const n = x.palabras[0]!
  switch (r.tipo) {
    case 'responde': return true
    case 'igual': return r.valores.includes(n)
    case 'rango': return n >= r.min && n <= r.max
    case 'ascii': return new RegExp(r.patron).test(textoAscii(x.palabras, r.intercambiado))
  }
}

/** Sin mostrar el texto de los ASCII: suele ser el número de serie y esto acaba en pantallas y registros. */
function resumen(r: { tipo: string }, x: Resultado): string {
  if ('fallo' in x) return x.fallo.toLowerCase()
  if ('excepcion' in x) return `excepción ${x.excepcion}`
  return r.tipo === 'ascii' ? 'texto leído' : r.tipo === 'responde' ? 'contestó' : `leyó ${x.palabras[0]}`
}

function explicar(puntajes: Puntaje[], perfil: Perfil | null, empatados: Puntaje[]): string {
  const [a] = puntajes
  if (perfil) {
    const si = a!.razones.filter((x) => x.cumple && x.puntos > 0).map((x) => x.descripcion)
    return `${perfil.marca} ${perfil.familia}: ${a!.puntos} puntos (hacen falta ${perfil.identificacion.umbral}). ${si.join('; ')}.${empatados.length > 1 ? ` Marca segura, familia dudosa: también encaja ${empatados.slice(1).map((p) => p.perfil.familia).join(', ')}.` : ''}`
  }
  if (empatados.length > 1) return `Empate entre ${empatados.map((p) => p.perfil.id).join(' y ')}: no se elige ninguno.`
  if (!a) return 'Contesta alguien, pero no hay perfiles con los que compararlo.'
  return `Contesta alguien, pero no lo conozco. El más parecido es ${a.perfil.id}, con ${a.puntos} de ${a.perfil.identificacion.umbral} puntos.`
}
