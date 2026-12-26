/** Cambiar la agenda: qué filas cambian, sobre qué se decidió, a quién le afecta y cómo se deshace. */
import { jornada } from './jornada.ts'
import { equipoDe, leer } from './lectura.ts'
import { entreDias } from './tiempo.ts'
import type { Agenda, Ausencia, Aviso, Consecuencia, Decision, Descarte, Dia, Jornada, Visita } from './tipos.ts'

/** Una fila guardada, campo a campo: dos iguales dan el mismo texto vengan de donde vengan. */
const firma = (v: Visita | null | undefined): string => (v ? JSON.stringify([
  v.id, v.casa, v.tecnico, v.dia, v.orden, v.dicho && [v.dicho.desde, v.dicho.hasta], v.confirmada?.cuando, v.cancelada?.cuando, v.motivos, v.minutos, v.sigue, v.acompanan ?? [], v.deja ?? [],
]) : '')
const firmaAusencia = (x: Ausencia | null | undefined): string => (x ? JSON.stringify([x.id, x.tecnico, x.desde, x.hasta]) : '')
const firmaDescarte = (x: Descarte | null | undefined): string => (x ? JSON.stringify([x.id, x.casa, x.cuando, x.quien, x.nota]) : '')
/** Quién va, cuándo y a qué. Con el técnico ya allí no se cambia. */
const sitio = (v: Visita | null): string => (v ? JSON.stringify([v.tecnico, v.dia, v.orden, v.acompanan ?? [], !!v.cancelada, v.motivos, v.deja ?? []]) : '')

/** La versión de un día o de una casa es lo que hay decidido en ellos: no hay un número aparte que mantener. */
function versionDe(a: Agenda, clave: string): string {
  const [que, id, dia] = clave.split('|') as [string, string, Dia]
  const visitas = a.visitas.filter((v) => !v.cancelada && (que === 'casa' ? v.casa === id : v.dia === dia && equipoDe(v).includes(id)))
  const otras = que === 'casa' ? a.descartes.filter((x) => x.casa === id).map(firmaDescarte) : a.ausencias.filter((x) => x.tecnico === id && x.desde <= dia && dia <= x.hasta).map(firmaAusencia)
  return [...visitas.map(firma), ...otras].sort().join('\n')
}

interface Cambio<T> { antes: T | null; despues: T | null }
/** Las filas que cambian de verdad. Si una viene dos veces, vale la última. */
const cambios = <T extends { id: string }>(hay: T[], deben: T[], firma: (x: T | null) => string): Cambio<T>[] =>
  [...new Map(deben.map((x) => [x.id, x])).values()].map((despues) => ({ antes: hay.find((x) => x.id === despues.id) ?? null, despues })).filter((c) => firma(c.antes) !== firma(c.despues))
const igual = <T extends { id: string }>(hay: T[], C: Cambio<T>[], firma: (x: T | null | undefined) => string): boolean =>
  C.every((c) => firma(hay.find((x) => x.id === (c.antes ?? c.despues)!.id)) === firma(c.antes))

/** Convierte las filas como deben quedar en una decisión sobre lo que hay ahora. */
export function decidir(a: Agenda, visitas: Visita[], ausencias: Ausencia[] = [], descartes: Descarte[] = []): Decision {
  const d: Decision = { visitas: cambios(a.visitas, visitas, firma), ausencias: cambios(a.ausencias, ausencias, firmaAusencia), descartes: cambios(a.descartes, descartes, firmaDescarte), visto: {} }
  const mira = (casa: string, dia: Dia | null, equipo: string[]) => { for (const clave of [`casa|${casa}`, ...(dia ? equipo.map((t) => `dia|${t}|${dia}`) : [])]) d.visto[clave] = '' }
  for (const c of d.visitas) for (const v of [c.antes, c.despues]) if (v) mira(v.casa, v.dia, equipoDe(v))
  // Ir a menos cosas acorta esa visita, y corre las de detrás.
  for (const { despues } of d.descartes) { const L = leer(a), v = L.abierta(despues!.casa), s = v && L.de(v); mira(despues!.casa, s?.dia ?? null, s?.equipo ?? []) }
  for (const c of d.ausencias) for (const x of [c.antes, c.despues]) if (x) for (const dia of entreDias(x.desde, x.hasta)) d.visto[`dia|${x.tecnico}|${dia}`] = ''
  for (const clave in d.visto) d.visto[clave] = versionDe(a, clave)
  return d
}

export type Resultado =
  | { ok: true; agenda: Agenda; deshacer: Decision }
  /** `cambio`: otra persona lo tocó antes. `empezada`: el técnico ya está allí. `tarde`: ese día ya no puede ser. */
  | { ok: false; porque: 'cambio' | 'empezada' | 'tarde' }

/** Pone una decisión en la agenda, o dice por qué no. Deshacer es aplicar lo que devuelve. */
export function aplicar(a: Agenda, d: Decision): Resultado {
  if (!igual(a.visitas, d.visitas, firma) || !igual(a.ausencias, d.ausencias, firmaAusencia) || !igual(a.descartes, d.descartes, firmaDescarte)
    || Object.entries(d.visto).some(([clave, version]) => versionDe(a, clave) !== version)) return { ok: false, porque: 'cambio' }

  const agenda: Agenda = { ...a, visitas: cambiar(a.visitas, d.visitas), ausencias: cambiar(a.ausencias, d.ausencias), descartes: cambiar(a.descartes, d.descartes) }
  const antes = leer(a), despues = leer(agenda), mudadas = d.visitas.filter((c) => sitio(c.antes) !== sitio(c.despues))
  if (mudadas.some((c) => c.antes && ['en_curso', 'terminada'].includes(antes.de(c.antes).estado))) return { ok: false, porque: 'empezada' }
  // Ponerla donde quedaría por agendar (ayer, o hoy si ya se fue y no había nadie) no es ponerla.
  if (!d.deshace && mudadas.some((c) => c.despues?.dia && despues.de(c.despues).estado === 'por_agendar')) return { ok: false, porque: 'tarde' }
  const vuelta = <T>(C: Cambio<T>[]) => C.map((c) => ({ antes: c.despues, despues: c.antes }))
  const visto = Object.fromEntries(Object.keys(d.visto).map((clave) => [clave, versionDe(agenda, clave)]))
  return { ok: true, agenda, deshacer: { visitas: vuelta(d.visitas), ausencias: vuelta(d.ausencias), descartes: vuelta(d.descartes), visto, deshace: true } }
}

function cambiar<T extends { id: string }>(filas: T[], C: Cambio<T>[]): T[] {
  const nuevas = new Map(C.map((c) => [(c.antes ?? c.despues)!.id, c.despues]))
  return [
    ...filas.flatMap((f) => { const n = nuevas.get(f.id); return n === undefined ? [f] : n ? [n] : [] }),
    ...C.flatMap((c) => (c.antes === null && c.despues ? [c.despues] : [])),
  ]
}

/** Menos de media hora no se nota: es una estimación. */
const CORRE = 30

/** Todo lo que cambia al aceptarla, comparando la agenda de antes con la de después. */
export function consecuencia(a: Agenda, d: Decision, b: Agenda): Consecuencia {
  const L = leer(a), hoy = L.hoy
  const mueve = d.visitas.flatMap(({ antes, despues }): Consecuencia['mueve'] => {
    if (!antes || !['puesta', 'en_camino'].includes(L.de(antes).estado)) return []
    const cambia: Consecuencia['mueve'][number]['cambia'] = []
    if (!despues || despues.cancelada) cambia.push('cancelada')
    else {
      if (despues.dia !== antes.dia) cambia.push('dia')
      else if (JSON.stringify(despues.dicho) !== JSON.stringify(antes.dicho)) cambia.push('hora')
      if (despues.tecnico && despues.tecnico !== antes.tecnico) cambia.push('tecnico')
    }
    return cambia.length ? [{ visita: antes.id, confirmada: !!antes.confirmada, cambia }] : []
  })
  // El día de todos: si dos van juntos, lo que cambia en uno corre al otro.
  const dias = [...new Set(Object.keys(d.visto).map((c) => c.split('|')).filter(([que, , dia]) => que === 'dia' && dia! >= hoy).map(([, , dia]) => dia!))]
  const deTodos = (x: Agenda) => dias.flatMap((dia) => a.tecnicos.map((t) => jornada(x, t.id, dia)))
  const antes = deTodos(a), despues = deTodos(b), clave = (x: Aviso) => `${x.que}|${x.visita}`, habia = new Set(antes.flatMap((j) => j.avisos).map(clave))
  const avisos = [...new Map(despues.flatMap((j) => j.avisos).filter((x) => !habia.has(clave(x)) || mueve.some((m) => m.visita === x.visita)).map((x) => [clave(x), x])).values()]
  const horas = (J: Jornada[]) => new Map(J.flatMap((j) => j.paradas.filter((p) => p.estado === 'puesta').map((p) => [p.visita, { dia: j.dia, llega: p.llega }] as const)))
  const nuevas = horas(despues), corre = [...horas(antes)].flatMap(([visita, x]) => {
    const y = nuevas.get(visita)
    return y?.dia === x.dia && Math.abs(y.llega - x.llega) >= CORRE && !mueve.some((m) => m.visita === visita) ? [{ visita, de: x.llega, a: y.llega }] : []
  })
  const km = despues.reduce((t, j) => t + j.km, 0) - antes.reduce((t, j) => t + j.km, 0)
  return { mueve, corre, avisos, km, texto: enTexto(mueve, corre.length, avisos, d) }
}

const TAMBIEN: Partial<Record<Aviso['que'], string>> = { no_cabe: 'acabaría fuera de hora', no_trabaja: 'ese día no se trabaja', lluvia: 'con lluvia fuerte' }
function enTexto(mueve: Consecuencia['mueve'], corre: number, avisos: Aviso[], d: Decision): string {
  const con = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios.replace('#', String(n)))
  const queda = (id: string) => d.visitas.find((c) => c.antes?.id === id)?.despues
  const sin = mueve.filter((m) => m.cambia.includes('dia') && !queda(m.visita)?.dia), otras = mueve.filter((m) => !sin.includes(m))
  const cancela = mueve.filter((m) => m.cambia.includes('cancelada')), mudan = otras.filter((m) => m.cambia.includes('dia') || m.cambia.includes('hora'))
  const releva = otras.filter((m) => m.cambia.every((c) => c === 'tecnico')), confirmadas = [...sin, ...mudan, ...cancela].filter((m) => m.confirmada).length, tarde = avisos.filter((x) => x.que === 'tarde').length
  const partes = [
    cancela.length && con(cancela.length, 'Se cancela 1', 'Se cancelan #'), mudan.length && con(mudan.length, 'Se mueve 1', 'Se mueven #'), sin.length && con(sin.length, 'Queda 1 por agendar', 'Quedan # por agendar'),
    releva.length && con(releva.length, 'A 1 le va otro técnico', 'A # les va otro técnico'),
    (mudan.length || sin.length || cancela.length) && (confirmadas ? con(confirmadas, '1 confirmada', '# confirmadas') : 'ninguna confirmada'),
    corre && con(corre, 'A 1 se le llega a otra hora', 'A # se les llega a otra hora'), tarde && con(tarde, '1 llegaría tarde', '# llegarían tarde'),
    ...new Set(avisos.map((x) => TAMBIEN[x.que])),
  ].filter((x): x is string => !!x)
  if (!partes.length) return 'No se mueve a nadie'
  return partes.map((p, i) => (i ? p[0]!.toLowerCase() + p.slice(1) : p)).join(', ')
}
