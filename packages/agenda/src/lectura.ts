/**
 * Qué es verdad ahora de cada visita y de cada motivo. Sale de lo decidido, de lo que pasó y de la hora; lo que pasó manda.
 */
import { diaDe, diaSemana, medianoche, sumarDias } from './tiempo.ts'
import { feriado } from './feriados.ts'
import type { Agenda, Ausencia, Casa, Dia, Estado, Fila, Hecho, Instante, Motivo, Semana, Tecnico, Tramo, Visita } from './tipos.ts'

/** Lo que toca dentro de estos días ya se puede agendar, y hasta ahí se buscan sitios. */
export const HORIZONTE = 14
/** Un trabajo que no cabe en un día se hace en varias visitas: cada una ocupa el suyo, y lo que falte vuelve solo. */
const DIA_ENTERO = 480
const MINIMO = 30

export interface Situacion {
  estado: Estado
  /** El día en que ocurre: el de verdad si empezó, el decidido si no. */
  dia: Dia | null
  /** Quien va. Si ya empezó, quien fue, y primero quien lo marcó. */
  equipo: string[]
  salio: Instante | null
  llego: Instante | null
  termino: Instante | null
  /** El último día que se fue y no había nadie. */
  nadie: Dia | null
  /** Está en curso, pero después salió hacia otra casa. */
  seFue: boolean
}

const PASO: Record<Hecho['que'], number> = { salgo: 0, llegue: 1, nadie: 2, termine: 3 }
const enOrden = (a: Hecho, b: Hecho) => a.cuando - b.cuando || PASO[a.que] - PASO[b.que] || (a.id < b.id ? -1 : 1)
const RANGO: Record<Estado, number> = { en_curso: 0, en_camino: 1, puesta: 2, por_agendar: 3, terminada: 4, cancelada: 4 }

const agrupar = <T>(L: T[], de: (x: T) => string): Map<string, T[]> => {
  const m = new Map<string, T[]>()
  for (const x of L) { const k = de(x), g = m.get(k); if (g) g.push(x); else m.set(k, [x]) }
  return m
}

/** Casi siempre, uno solo. */
export const equipoDe = (v: Visita): string[] => [...(v.tecnico ? [v.tecnico] : []), ...(v.acompanan ?? [])]

export class Lectura {
  readonly a: Agenda
  readonly hoy: Dia
  readonly casas: Map<string, Casa>
  readonly tecnicos: Map<string, Tecnico>
  readonly visitas: Map<string, Visita>
  readonly situaciones = new Map<string, Situacion>()
  readonly deCasa: Map<string, Visita[]>
  private readonly motivos: Map<string, Motivo[]>
  private readonly hechos: Map<string, Hecho[]>
  /** Por técnico, cada vez que fue a algún sitio. */
  private readonly pasos: Map<string, Hecho[]>
  private readonly resueltos = new Set<string>()
  private readonly descartados: Set<string>
  private readonly abiertas = new Map<string, Visita>()
  private readonly turnos = new Map<string, Tramo | null>()
  /** Lo que toca antes de este momento ya se puede agendar. */
  private readonly pronto: Instante

  constructor(a: Agenda) {
    this.a = a
    this.hoy = diaDe(a.ahora, a.zona)
    this.casas = new Map(a.casas.map((x) => [x.id, x]))
    this.tecnicos = new Map(a.tecnicos.map((x) => [x.id, x]))
    this.visitas = new Map(a.visitas.map((x) => [x.id, x]))
    this.deCasa = agrupar(a.visitas, (v) => v.casa)
    this.descartados = new Set(a.descartes.map((x) => x.id))
    this.motivos = agrupar([...a.motivos].sort((x, y) => +y.grave - +x.grave || x.desde - y.desde || (x.id < y.id ? -1 : 1)), (m) => m.casa)
    const hechos = [...a.hechos].sort(enOrden)
    this.hechos = agrupar(hechos, (h) => h.visita)
    this.pasos = agrupar(hechos.filter((h) => h.que === 'salgo' || h.que === 'llegue'), (h) => h.tecnico)
    for (const v of a.visitas) this.situaciones.set(v.id, this.situar(v))
    this.pronto = medianoche(sumarDias(this.hoy, HORIZONTE + 1), a.zona)
    const clave = (v: Visita) => `${RANGO[this.de(v).estado]}|${this.de(v).dia}|${v.id}`
    for (const v of a.visitas) {
      const otra = this.abiertas.get(v.casa)
      if (RANGO[this.de(v).estado] < 4 && !(otra && clave(otra) < clave(v))) this.abiertas.set(v.casa, v)
    }
  }

  de(v: Visita): Situacion { return this.situaciones.get(v.id)! }

  private situar(v: Visita): Situacion {
    let salio: Hecho | null = null, llego: Hecho | null = null, nadie: Hecho | null = null, termino: Hecho | null = null
    let marcas: Hecho[] = []
    for (const h of this.hechos.get(v.id) ?? []) {
      marcas.push(h)
      if (h.que === 'salgo') salio = h
      else if (h.que === 'llegue') llego ??= h
      // Ese intento se acabó: lo siguiente que marque empieza otro.
      else if (h.que === 'nadie') { nadie = h; salio = llego = null; marcas = [] }
      else { termino = h; break }
    }
    const dia = (h: Hecho | null) => h && diaDe(h.cuando, this.a.zona)
    const equipo = equipoDe(v)
    // Fue quien lo marcó ese día, aunque se decidiera otra cosa. Y quien iba con él, si no marcó en otra casa.
    const fueron = (cual: Dia, vale: (h: Hecho) => boolean) => {
      const marcaron = new Set(marcas.filter((h) => dia(h) === cual && vale(h)).map((h) => h.tecnico))
      const con = (t: string) => equipo.some((x) => marcaron.has(x)) && !this.pasos.get(t)?.some((x) => x.visita !== v.id && dia(x) === cual)
      return [...marcaron, ...equipo.filter((t) => !marcaron.has(t) && con(t))]
    }
    // Nadie está en dos sitios: si después salió hacia otra casa, ya no está en esta ni va hacia ella.
    const otra = (tecnico: string, h: Hecho) => this.pasos.get(tecnico)?.some((x) => x.visita !== v.id && enOrden(x, h) > 0) ?? false
    const es = (estado: Estado, cual: Dia | null, quien = equipo): Situacion =>
      ({ estado, seFue: estado === 'en_curso' && otra(quien[0]!, llego!), dia: cual, equipo: quien, salio: salio?.cuando ?? null, llego: llego?.cuando ?? null, termino: termino?.cuando ?? null, nadie: dia(nadie) })
    if (termino || llego) {
      for (const r of termino?.resueltos ?? []) this.resueltos.add(r)
      const cual = dia(llego ?? termino)!
      return es(termino ? 'terminada' : 'en_curso', cual, fueron(cual, (h) => h.que !== 'salgo'))
    }
    if (v.cancelada) return es('cancelada', v.dia)
    // Quien ya no está en el equipo no va a ir.
    if (!v.dia || !v.tecnico || !equipo.some((t) => this.tecnicos.has(t))) return es('por_agendar', null)
    if (v.dia < this.hoy || v.dia === dia(nadie)) return es('por_agendar', null)
    if (v.dia === this.hoy && salio && dia(salio) === this.hoy && equipo.includes(salio.tecnico) && !otra(salio.tecnico, salio)) return es('en_camino', v.dia, fueron(v.dia, (h) => !otra(h.tecnico, h)))
    return es('puesta', v.dia)
  }

  /** Una casa, una visita: la que está abierta. Si por un hecho atrasado hubiera dos, la que va más adelantada. */
  abierta(casa: string): Visita | null { return this.abiertas.get(casa) ?? null }

  vivo(m: Motivo): boolean { return !m.resuelto && !this.resueltos.has(m.id) && !this.descartados.has(m.id) }

  /** Por qué hay que ir hoy a una casa: todo lo que siga sin resolver y toque ya, y lo que alguien quiso adelantar. */
  porQue(casa: string): Motivo[] {
    const v = this.abierta(casa)
    return (this.motivos.get(casa) ?? []).filter((m) => this.vivo(m) && (m.desde < this.pronto || v?.motivos.includes(m.id)))
  }
  /** A lo que va una visita puesta ahí: todo lo de la casa, menos lo que se dejó para después. */
  vaPor(v: Visita): Motivo[] { return this.porQue(v.casa).filter((m) => !v.deja?.includes(m.id)) }
  motivosDe(v: Visita): Motivo[] { return this.abierta(v.casa)?.id === v.id ? this.vaPor(v) : [] }
  luegoDe(v: Visita): Motivo[] { return this.abierta(v.casa)?.id === v.id ? this.porQue(v.casa).filter((m) => v.deja?.includes(m.id)) : [] }
  sobranDe(v: Visita): Motivo[] { return (this.motivos.get(v.casa) ?? []).filter((m) => v.motivos.includes(m.id) && (m.resuelto || this.descartados.has(m.id))) }

  /** Lo que alguien dijo vale para los motivos que había; los que se sumen después añaden lo suyo. */
  minutosDe(motivos: Motivo[], v: Visita | null): number {
    const dicho = v?.minutos ?? null, cuentan = dicho === null ? motivos : motivos.filter((m) => !v!.motivos.includes(m.id))
    const total = cuentan.reduce((a, m) => a + m.minutos, dicho ?? 0)
    return Math.min(DIA_ENTERO, Math.max(MINIMO, total))
  }

  /** Qué pasó la última vez que se quiso ir por algo de esto. */
  vuelve(casa: string, motivos: Motivo[]): Fila['vuelve'] {
    const intentos = (this.deCasa.get(casa) ?? []).filter((v) => motivos.some((m) => v.motivos.includes(m.id))).flatMap((v): NonNullable<Fila['vuelve']>[] => {
      const s = this.de(v), nota = this.hechos.get(v.id)?.findLast((h) => h.que === 'nadie' || h.que === 'termine')?.nota
      const en = (dia: Dia | null, porque: NonNullable<Fila['vuelve']>['porque']) => (dia ? [{ visita: v.id, dia, porque, ...(nota && (porque === 'nadie' || porque === 'a_medias') && { nota }) }] : [])
      if (s.estado === 'terminada') return en(s.dia, 'a_medias')
      if (s.estado === 'cancelada') return en(diaDe(v.cancelada!.cuando, this.a.zona), 'cancelada')
      return s.nadie && (!v.dia || s.nadie >= v.dia) ? en(s.nadie, 'nadie') : v.dia && v.dia < this.hoy ? en(v.dia, 'no_se_hizo') : []
    })
    return intentos.reduce<Fila['vuelve']>((a, b) => (a && `${a.dia}${a.visita}` > `${b.dia}${b.visita}` ? a : b), null)
  }

  ausencia(tecnico: string, dia: Dia): Ausencia | null {
    return this.a.ausencias.find((x) => x.tecnico === tecnico && x.desde <= dia && dia <= x.hasta) ?? null
  }
  /** Las horas que trabaja ese día. Nulo si es feriado, falta o descansa. */
  turno(tecnico: string, dia: Dia): Tramo | null {
    const clave = `${tecnico}|${dia}`
    let r = this.turnos.get(clave)
    if (r === undefined) {
      const semana: Semana = this.tecnicos.get(tecnico)?.semana ?? this.a.semana
      this.turnos.set(clave, (r = feriado(dia) || this.ausencia(tecnico, dia) ? null : (semana[diaSemana(dia)] ?? null)))
    }
    return r
  }
}

const lecturas = new WeakMap<Agenda, Lectura>()
/** La misma agenda se lee una vez. Por eso una agenda no se modifica: se hace otra. */
export function leer(a: Agenda): Lectura {
  let L = lecturas.get(a)
  if (!L) lecturas.set(a, (L = new Lectura(a)))
  return L
}
