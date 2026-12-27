/** Dónde cabe una visita y qué hacer cuando el día se tuerce. Todo se prueba sobre la agenda de verdad antes de ofrecerlo. */
import { aplicar, consecuencia, decidir } from './decision.ts'
import { avisosDe, delDia, jornada, ordenar, recorrer, type Paso } from './jornada.ts'
import { equipoDe, HORIZONTE, leer, type Lectura } from './lectura.ts'
import { porAgendar } from './por-agendar.ts'
import { alrededor, aprox, cuando, diaDe, duracion, enPalabras, entreDias, MANANA, sumarDias, TARDE } from './tiempo.ts'
import type { Agenda, Ausencia, Descarte, Dia, Minuto, Opcion, Problema, Tramo, Visita } from './tipos.ts'

/** Pasar cerca de verdad. */
const CERCA_KM = 15
/** A quien ya espera se le busca sitio dentro de la semana antes que ahorrar camino. */
const SEMANA = 7

export interface Sitio { tecnico: string; dia: Dia; /** Delante de cuál. Nulo: la última. */ antesDe: string | null }
interface Candidato { /** La primera es la suya. */ filas: Visita[]; dia: Dia; tecnico: string; llega: Minuto; /** Cuándo acaba esta. */ termina: Minuto; /** Nulo si no se sabe de dónde sale. */ km: number | null; /** Cuándo queda libre ese día. */ acaba: Minuto; pasa: boolean }

/** La visita abierta de una casa o, si no hay, una nueva con el identificador que se le dé. */
function visitaDe(L: Lectura, casa: string, nueva: string): Visita {
  const v = L.abierta(casa)
  if (v) return entera(L, v)
  const vuelve = L.vuelve(casa, L.porQue(casa))
  return {
    id: nueva, casa, tecnico: null, dia: null, orden: 0, dicho: null, confirmada: null, cancelada: null, motivos: [], minutos: null,
    sigue: vuelve?.porque === 'a_medias' ? vuelve.visita : null,
  }
}
const sinSitio = (v: Visita): Visita => ({ ...v, tecnico: null, dia: null, orden: 0, dicho: null, confirmada: null })
/** Si está por agendar, lo que se dejó para después se vuelve a mirar. */
function entera(L: Lectura, v: Visita): Visita {
  const { deja, ...resto } = v
  return deja && L.de(v).estado === 'por_agendar' ? resto : v
}
/** Ir ya solo por lo grave y dejar para después lo demás que lleve tiempo. Nula si no hay nada grave o no hay nada que dejar. */
function soloGrave(L: Lectura, v: Visita): Visita | null {
  const M = L.vaPor(v), resto = M.filter((m) => !m.grave && m.minutos > 0)
  return resto.length && M.some((m) => m.grave) ? { ...v, minutos: null, deja: [...(v.deja ?? []), ...resto.map((m) => m.id)] } : null
}
/** «solo por lo grave (1 h). Lo demás, después» */
const enSolo = (L: Lectura, v: Visita) => `solo por lo grave (${duracion(L.minutosDe(L.vaPor(v), v))}). Lo demás, después`

const sinAcompanar = (v: Visita, tecnico: string): Visita => {
  const { acompanan, ...resto } = v, van = acompanan?.filter((t) => t !== tecnico)
  return van?.length ? { ...resto, acompanan: van } : resto
}

/** La fila como queda en ese sitio. Mientras no cambie de día, lo que se le dijo al cliente sigue en pie. `puestas`: las demás de ese día. */
function enSitio(L: Lectura, v: Visita, { tecnico, dia, antesDe }: Sitio, puestas = puestasDe(L, dia, v.id)): Visita[] {
  const cola = colaDe(puestas, tecnico), j = cola.findIndex((p) => p.v.id === antesDe), i = j < 0 ? cola.length : j, antes = cola[i - 1]?.v.orden, luego = cola[i]?.v.orden
  const medio = antes === undefined ? (luego === undefined ? 0 : luego - 1) : luego === undefined ? antes + 1 : (antes + luego) / 2
  // Si las dos tienen el mismo número, o ya no cabe otro en medio, se corren las de detrás hasta que haya sitio.
  const cabe = medio !== antes && medio !== luego, orden = cabe ? medio : antes! + 1, corridas: Visita[] = []
  if (!cabe) for (const p of puestas.slice(puestas.indexOf(cola[i]!))) {
    const ultimo = orden + corridas.length
    if (p.v.orden > ultimo) break
    corridas.push({ ...p.v, orden: ultimo + 1 })
  }
  const mismoDia = v.dia === dia
  return [{
    ...sinAcompanar(v, tecnico), tecnico, dia, orden, motivos: L.vaPor(v).map((m) => m.id),
    dicho: mismoDia ? v.dicho : null, confirmada: mismoDia ? v.confirmada : null,
  }, ...corridas]
}
/** Las que faltan de ese día, de todos: quien acompaña tiene un solo orden con los demás. */
const puestasDe = (L: Lectura, dia: Dia, menos: string): Paso[] => delDia(L, dia).filter((p) => p.estado === 'puesta' && p.v.id !== menos)
const colaDe = (puestas: Paso[], tecnico: string): Paso[] => puestas.filter((p) => equipoDe(p.v).includes(tecnico))

/** Todos los huecos de un día donde cabe sin que aparezca ningún aviso, ni suyo ni de nadie. `dicho`: lo que se le va a decir al cliente. */
function huecos(L: Lectura, v: Visita, dia: Dia, quien: (tecnico: string) => boolean = () => true, dicho?: Tramo, sinPorQue = false): Candidato[] {
  // Hoy ya se fue y no había nadie: si vuelve, lo marca el técnico.
  if (L.de(v)?.nadie === dia) return []
  const otras = delDia(L, dia).filter((p) => p.v.id !== v.id), puestas = otras.filter((p) => p.estado === 'puesta'), motivos = L.vaPor(v), minutos = L.minutosDe(motivos, v)
  // `sinPorQue`: la piden a mano; que no haya nada pendiente en la casa no quita el sitio.
  const avisos = (d: ReturnType<typeof recorrer>) => [...d].flatMap(([t, x]) => avisosDe(L, dia, t, x).flatMap((y) => (sinPorQue && y.que === 'sin_motivo' && y.visita === v.id ? [] : [`${y.que}|${y.visita}`])))
  const base = recorrer(L, dia, otras), habia = new Set(avisos(base))
  return L.a.tecnicos.flatMap(({ id: tecnico }) => {
    const turno = L.turno(tecnico, dia)
    if (!turno || !quien(tecnico)) return []
    const antes = base.get(tecnico)!
    return [...colaDe(puestas, tecnico).map((p) => p.v.id), null].flatMap((antesDe): Candidato[] => {
      const [suya, ...corridas] = enSitio(L, v, { tecnico, dia, antesDe }, puestas) as [Visita, ...Visita[]], fila = { ...suya, ...(dicho && { dicho }) }
      const resto = corridas.length ? otras.map((p) => ({ ...p, v: corridas.find((c) => c.id === p.v.id) ?? p.v })) : otras
      const d = recorrer(L, dia, ordenar(L, [...resto, { v: fila, estado: 'puesta', motivos, minutos }])), suyo = d.get(tecnico)!
      // Avisar se avisa con holgura, pero proponer no planifica horas extra.
      if (suyo.horas.at(-1)!.termina > turno.hasta || avisos(d).some((x) => !habia.has(x))) return []
      const esta = suyo.horas.find((h) => h.v.id === v.id)!
      return [{ filas: [fila, ...corridas], dia, tecnico, llega: esta.llega, termina: esta.termina, km: antes.horas.length || L.tecnicos.get(tecnico)!.base ? suyo.km - antes.km : null, acaba: suyo.horas.at(-1)!.termina, pasa: antes.horas.length > 0 }]
    })
  })
}

// Cinco kilómetros más o menos dan igual: decide lo siguiente. Lo que no se sabe va detrás.
const cerca = (c: Candidato) => (c.km === null ? 1e6 : Math.round(c.km / 5))
const menosCamino = (a: Candidato, b: Candidato) => cerca(a) - cerca(b) || (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0) || a.acaba - b.acaba || a.llega - b.llega
const antesPosible = (a: Candidato, b: Candidato) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0) || a.llega - b.llega || cerca(a) - cerca(b)
const mejor = (C: Candidato[], orden: (a: Candidato, b: Candidato) => number): Candidato | undefined => C.reduce<Candidato | undefined>((a, c) => (a && orden(a, c) <= 0 ? a : c), undefined)
/** El mejor hueco del primer día en que lo haya. */
function primero(L: Lectura, v: Visita, dias: Dia[], orden = menosCamino): Candidato | undefined {
  for (const dia of dias) { const c = mejor(huecos(L, v, dia), orden); if (c) return c }
  return undefined
}

/** Una decisión con su razón y todo lo que trae. La primera fila es de la que se habla. Nula si no se podría aceptar: eso no se ofrece. */
function opcion(a: Agenda, razon: string, filas: Visita[], ausencias: Ausencia[] = [], descartes: Descarte[] = []): Opcion | null {
  const decision = decidir(a, filas, ausencias, descartes), r = aplicar(a, decision), v = filas[0]
  if (!r.ok) return null
  const parada = v?.tecnico && v.dia && !v.cancelada ? jornada(r.agenda, v.tecnico, v.dia).paradas.find((p) => p.visita === v.id) : undefined
  return { razon, visita: v?.id ?? null, llega: parada?.llega ?? null, decision, consecuencia: consecuencia(a, decision, r.agenda) }
}
const validas = (O: (Opcion | null)[]): Opcion[] => O.filter((o) => o !== null)
const camino = (km: number | null) => (km === null ? '' : Math.round(km) <= 0 ? ', le queda de camino' : `, +${Math.round(km)} km`)

/** Ponerla donde diga una persona, quepa o no: la consecuencia lo cuenta. Nula si ahí ya no se puede. */
export function poner(a: Agenda, casa: string, sitio: Sitio, nueva: string): Opcion | null {
  const L = leer(a)
  return opcion(a, `${L.tecnicos.get(sitio.tecnico)!.nombre}, ${cuando(sitio.dia, L.hoy)}`, enSitio(L, visitaDe(L, casa, nueva), sitio))
}

/** Alguien decide que por estos motivos ya no hace falta ir. Si la visita se queda sin nada, se cancela con ella. Nula si ninguno estaba pendiente. */
export function descartar(a: Agenda, casa: string, motivos: string[], { quien, nota }: { quien: string; nota: string }): Opcion | null {
  const L = leer(a), v = L.abierta(casa), estado = v && L.de(v).estado, fuera = L.porQue(casa).filter((m) => motivos.includes(m.id))
  if (!fuera.length) return null
  const queda = (v && estado !== 'por_agendar' ? L.motivosDe(v) : L.porQue(casa)).some((m) => !fuera.includes(m))
  const filas = v && !queda && estado !== 'en_curso' ? [{ ...v, cancelada: { cuando: a.ahora, porque: nota } }] : []
  return opcion(a, `Ya no hace falta: ${fuera.map((m) => m.texto).join(', ')}`, filas, [], fuera.map((m) => ({ id: m.id, casa, cuando: a.ahora, quien, nota })))
}

export interface Libre { tecnico: string; dia: Dia; /** A la que llegaría. */ llega: Minuto; termina: Minuto; /** Nulo si no se sabe de dónde sale. */ km: number | null }
/**
 * Dónde cabe una visita a esa casa: por técnico y día, el sitio que menos camino añade, con la hora a la que se llegaría. Es la
 * misma cuenta que hará la agenda al ponerla. `minutos`: cuánto se tardará, si se sabe mejor que por sus motivos.
 */
export function huecosDe(a: Agenda, casa: string, { nueva, minutos, tecnico, dias = HORIZONTE }: { nueva: string; minutos?: number | undefined; tecnico?: string | undefined; dias?: number | undefined }): Libre[] {
  const L = leer(a), suya = visitaDe(L, casa, nueva)
  if (L.de(suya)?.estado === 'en_curso') return []
  const v = minutos ? { ...suya, minutos, motivos: L.vaPor(suya).map((m) => m.id) } : suya
  return entreDias(L.hoy, sumarDias(L.hoy, dias)).flatMap((dia) => [...Map.groupBy(huecos(L, v, dia, tecnico ? (t) => t === tecnico : undefined, undefined, true), (c) => c.tecnico).values()]
    .map((C) => mejor(C, menosCamino)!).map(({ tecnico: t, llega, termina, km }) => ({ tecnico: t, dia, llega, termina, km })))
}

/**
 * El número de orden con que una visita queda donde se vería a esa hora: delante de la primera a la que aún no se habría llegado.
 * La hora no se guarda; el sitio en el día, sí. `menos`: la que se está moviendo.
 */
export function ordenA(a: Agenda, { tecnico, dia, minuto, menos = '' }: { tecnico: string; dia: Dia; minuto: Minuto; menos?: string | undefined }): number {
  const L = leer(a), puestas = puestasDe(L, dia, menos), cola = colaDe(puestas, tecnico)
  const horas = recorrer(L, dia, ordenar(L, delDia(L, dia).filter((p) => p.v.id !== menos))).get(tecnico)?.horas ?? []
  const llega = new Map(horas.map((h) => [h.v.id, h.llega])), i = cola.findIndex((p) => (llega.get(p.v.id) ?? 0) >= minuto), j = i < 0 ? cola.length : i
  const antes = cola[j - 1]?.v.orden, luego = cola[j]?.v.orden
  return antes === undefined ? (luego === undefined ? 0 : luego - 1) : luego === undefined ? antes + 1 : (antes + luego) / 2
}

/** Hasta tres sitios donde cabe una casa, cada uno el mejor en algo que se dice en una línea. `nueva`: el identificador si hay que crearla. */
export function proponer(a: Agenda, casa: string, nueva: string): Opcion[] {
  const L = leer(a), v = visitaDe(L, casa, nueva), motivos = L.vaPor(v), s = L.de(v)
  if (!motivos.length || s?.estado === 'en_curso') return []
  const grave = motivos.some((m) => m.grave), toca = diaDe(Math.min(...motivos.map((m) => m.desde)), a.zona)
  // Presentarse hoy sin haber quedado, solo si es grave o ya se iba hoy.
  const dias = entreDias(grave || s?.dia === L.hoy ? L.hoy : sumarDias(L.hoy, 1), sumarDias(L.hoy, HORIZONTE))
  const todos = dias.flatMap((d) => huecos(L, v, d)).filter((c) => c.dia !== s?.dia || c.tecnico !== v.tecnico)
  const limite = toca > sumarDias(L.hoy, SEMANA) ? toca : sumarDias(L.hoy, SEMANA), dentro = todos.filter((c) => c.dia <= limite)
  const instalo = L.casas.get(casa)!.instalo, elegidos: { c: Candidato; por: string }[] = []
  const elige = (por: string, orden: (a: Candidato, b: Candidato) => number, quien = (_: Candidato) => true) => {
    const c = mejor((dentro.length ? dentro : todos).filter((x) => quien(x) && !elegidos.some((e) => e.c.dia === x.dia && e.c.tecnico === x.tecnico)), orden)
    if (c) elegidos.push({ c, por })
  }
  const pronto = () => elige('pronto', antesPosible), cerca = () => elige('cerca', menosCamino)
  // Lo grave no espera al día en que quepa todo: si yendo solo por ello se llega un día antes, se ofrece primero.
  const solo = soloGrave(L, v), completa = [mejor(todos, antesPosible)?.dia, s?.dia].filter((d) => d != null).sort()[0]
  const ya = solo && primero(L, solo, dias.filter((d) => !completa || d < completa), antesPosible)
  if (ya) elegidos.push({ c: ya, por: 'solo' })
  if (grave) { pronto(); cerca() } else { cerca(); pronto() }
  if (elegidos.length < 3 && instalo && !elegidos.some((e) => e.c.tecnico === instalo)) elige('instalo', antesPosible, (c) => c.tecnico === instalo)
  return validas(elegidos.map(({ c, por }) => {
    const nombre = L.tecnicos.get(c.tecnico)!.nombre, dia = cuando(c.dia, L.hoy), suya = c.tecnico === instalo ? '. Es quien la instaló' : ''
    const plazo = toca > L.hoy && c.dia <= toca ? ', antes de que venza' : ''
    const razon = por === 'solo' ? `Lo antes posible: ${nombre}, ${dia}, ${enSolo(L, solo!)}`
      : por === 'pronto' ? `${ya ? 'Por todo, lo' : 'Lo'} antes posible: ${nombre}, ${dia}${plazo}`
        : por === 'instalo' ? `${nombre} puede ${dia}`
          : c.km === null ? `${nombre} puede ${dia}` : c.pasa && c.km <= CERCA_KM ? `${nombre} pasa cerca ${dia}${camino(c.km)}` : `Lo que menos camino añade: ${nombre}, ${dia}${camino(c.km)}`
    return opcion(a, razon + suya, c.filas)
  }))
}

/** Qué se puede hacer cuando el día se tuerce. Lo primero, lo que menos molesta al cliente. */
export function remedios(a: Agenda, p: Problema, nueva: string): Opcion[] {
  const L = leer(a), hoy = L.hoy, nombre = (t: string) => L.tecnicos.get(t)!.nombre
  const siguientes = (dia: Dia) => entreDias(sumarDias(dia > hoy ? dia : hoy, 1), sumarDias(dia > hoy ? dia : hoy, HORIZONTE))
  const v = 'visita' in p ? L.visitas.get(p.visita)! : null

  switch (p.que) {
    case 'aviso': {
      const s = L.de(v!), r: (Opcion | null)[] = []
      if (s.estado !== 'puesta' && s.estado !== 'en_camino') return []
      if (!L.motivosDe(v!).length) return remedios(a, { que: 'cancela', visita: v!.id, porque: 'Ya no hace falta' }, nueva)
      const dia = s.dia!, llega = jornada(a, s.equipo[0]!, dia).paradas.find((x) => x.visita === v!.id)!.llega, quieta = s.estado === 'puesta'
      const mismo = quieta && mejor(huecos(L, v!, dia, (t) => t === v!.tecnico), menosCamino), otro = quieta && mejor(huecos(L, v!, dia, (t) => t !== v!.tecnico), menosCamino)
      if (mismo) r.push(opcion(a, `Cambiar el orden: llega ${aprox(mismo.llega)}`, mismo.filas))
      if (otro) r.push(opcion(a, `Va ${nombre(otro.tecnico)}: llega ${aprox(otro.llega)}`, otro.filas))
      if (v!.dicho && llega > v!.dicho.hasta) r.push(opcion(a, `Avisar al cliente: ${enPalabras(alrededor(llega))}`, [{ ...v!, dicho: alrededor(llega), confirmada: null }]))
      const luego = quieta && primero(L, v!, siguientes(dia))
      if (luego) r.push(opcion(a, `Dejarla para ${cuando(luego.dia, hoy)} con ${nombre(luego.tecnico)}`, luego.filas))
      return validas(r)
    }
    case 'urgencia': {
      const casa = visitaDe(L, p.casa, nueva), solo = soloGrave(L, casa)
      const rotas = (filas: Visita[], M = leer(conFilas(a, filas))) => consecuencia(a, decidir(a, filas), M.a).avisos
      const r = validas(a.tecnicos.map((t) => {
        const turno = L.turno(t.id, hoy)
        if (!turno) return null
        const yendo = (v: Visita) => enSitio(L, v, { tecnico: t.id, dia: hoy, antesDe: colaDe(puestasDe(L, hoy, v.id), t.id)[0]?.v.id ?? null })
        let filas = yendo(casa)
        // Se va por todo si no le cuesta a nadie; si no, solo por lo grave.
        const parte = solo && rotas(filas).length > 0
        if (parte) filas = yendo(solo)
        const vistas = new Set([casa.id])
        // A quien no le dé tiempo se le busca otro sitio. Quien confirmó no se toca: se dice que llegaría tarde.
        for (;;) {
          const M = leer(conFilas(a, filas)), rota = rotas(filas, M).find((x) => !vistas.has(x.visita))
          if (!rota) break
          vistas.add(rota.visita)
          const otra = M.visitas.get(rota.visita)!, sitio = otra.confirmada ? undefined : primero(M, otra, [hoy, ...siguientes(hoy)])
          if (sitio) filas.push(...sitio.filas)
        }
        const o = opcion(a, '', filas)
        return o && o.llega! <= turno.hasta ? { ...o, razon: `${t.nombre} llega ${aprox(o.llega!)}${parte ? `, ${enSolo(L, solo)}` : ''}` } : null
      }))
      // Hoy ya no llega nadie: mañana, lo antes posible.
      return r.length ? r.sort((x, y) => x.llega! - y.llega!).slice(0, 3) : proponer(a, p.casa, nueva)
    }
    case 'no_viene': {
      const { tecnico, desde, hasta } = p.ausencia, sin = conFilas(a, [], [p.ausencia])
      const suyas = a.visitas.filter((x) => { const s = L.de(x); return ['puesta', 'en_camino'].includes(s.estado) && s.dia! >= desde && s.dia! <= hasta && equipoDe(x).includes(tecnico) })
        // Quien ya confirmó elige sitio primero.
        .sort((x, y) => +!!y.confirmada - +!!x.confirmada || (x.dia! < y.dia! ? -1 : x.dia! > y.dia! ? 1 : 0) || x.orden - y.orden)
      const soloAcompana = (x: Visita): Visita | null => (x.tecnico === tecnico ? null : sinAcompanar(x, tecnico))
      if (!suyas.length) return validas([opcion(a, `Anotar que ${nombre(tecnico)} no viene`, [], [p.ausencia])])
      const filas: Visita[] = [], relevos = new Set<string>()
      for (const { id } of suyas) {
        const M = leer(conFilas(sin, filas)), x = M.visitas.get(id)!, c = x.tecnico === tecnico ? primero(M, x, [x.dia!, ...siguientes(x.dia!)]) : undefined
        relevos.add(nombre(c?.tecnico ?? x.tecnico!))
        filas.push(...(c?.filas ?? [soloAcompana(x) ?? sinSitio(x)]))
      }
      const quienes = [...relevos].filter((x) => x !== nombre(tecnico))
      return validas([
        quienes.length ? opcion(a, `Repartir lo suyo: ${quienes.join(', ').replace(/, ([^,]*)$/, ' y $1')}`, filas, [p.ausencia]) : null,
        opcion(a, 'Dejarlo por agendar', suyas.map((x) => soloAcompana(x) ?? sinSitio(x)), [p.ausencia]),
      ])
    }
    case 'otro_dia': {
      const actual = L.de(v!), partes: [string, Tramo][] = [['por la mañana', MANANA], ['por la tarde', TARDE]]
      if (actual.estado === 'en_curso' || actual.estado === 'terminada') return []
      return validas(entreDias(hoy, sumarDias(hoy, HORIZONTE)).filter((d) => d !== actual.dia).flatMap((dia) => partes.map(([parte, dicho]) => {
        const c = mejor(huecos(L, entera(L, v!), dia, undefined, dicho), menosCamino)
        return c ? opcion(a, `${cuando(dia, hoy).replace(/^./, (x) => x.toUpperCase())} ${parte}`, c.filas) : null
      })))
    }
    case 'cancela': {
      const s = L.de(v!), fila: Visita = { ...v!, cancelada: { cuando: a.ahora, porque: p.porque } }, M = leer(conFilas(a, [fila]))
      const caben = s.dia && v!.tecnico ? porAgendar(M.a).filter((f) => f.casa !== v!.casa).flatMap((f) => {
        const c = mejor(huecos(M, visitaDe(M, f.casa, nueva), s.dia!, (t) => t === v!.tecnico), menosCamino)
        return c ? [{ c, f }] : []
      }) : []
      return validas([
        opcion(a, 'Cancelar y dejar el hueco libre', [fila]),
        ...caben.sort((x, y) => +y.f.grave - +x.f.grave || menosCamino(x.c, y.c)).slice(0, 3)
          .map(({ c, f }) => opcion(a, `Cancelar y poner ahí ${M.casas.get(f.casa)!.nombre}${camino(c.km)}`, [fila, ...c.filas])),
      ])
    }
  }
}

/** La agenda como quedaría, para seguir probando sobre ella. */
function conFilas(a: Agenda, filas: Visita[], ausencias: Ausencia[] = []): Agenda {
  const r = aplicar(a, decidir(a, filas, ausencias))
  return r.ok ? r.agenda : a
}
