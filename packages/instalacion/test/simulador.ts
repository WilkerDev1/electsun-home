/** Lo que el paquete dice de muchas casas al azar, contra lo que pasa de verdad en ellas (`mundo.ts`). */
import {
  ahora, avisos, comparar, conTension, debeMarcar, faltas, holgado, insertar, preguntas, queAbrir, vista,
  type Ahora, type Cable, type Instalacion, type LecturaMedidor, type Llaves, type Pieza, type Supuesto, type Tramo, type Valor,
} from '../src/index.ts'
import { azar, mundo, tieneResto, total, type Azar, type Mundo } from './mundo.ts'

/** Cuántas veces salió cada cosa: una prueba que nunca llega a su caso no prueba nada. */
export type Veces = Map<string, number>
type Falla = (donde: string, que: string) => void
type Todo = Ahora & { casa: Valor }

const RANGO = { medido: 3, calculado: 2, estimado: 1 } as const
const rango = (v: Valor) => (v.valor === null ? 0 : RANGO[v.tipo])
const di = (v: Valor) => (v.valor === null ? `— (${v.porque})` : `${v.valor} ${v.tipo}${v.supone ? ` {${v.supone}}` : ''}`)
const congela = <T>(x: T): T => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(congela) } return x }
const CAMPOS = ['potencia', 'tension', 'corriente', 'uso'] as const
const CORTAN = ['breaker', 'fusible', 'seccionador'], SIN = ['protector', 'tierra', 'monitoreo']

/** El cable que manda en una pieza, como lo entiende cualquiera: por el que le llega; si le llegan varios, el que sale. */
const suyo = (C: Cable[], p: Pieza): Cable | null => {
  const llega = C.filter((c) => c.a === p.id), sale = C.filter((c) => c.de === p.id)
  if (llega.length === 1) return llega[0]!
  if (!llega.length) return sale.length === 1 ? sale[0]! : null
  return sale.length === 1 && (p.completo || ['bypass', 'transferencia'].includes(p.clase)) ? sale[0]! : null
}

/** Cada valor contra la verdad: lo medido y lo calculado, clavado; lo estimado solo puede fallar si algo de lo que dice suponer es falso. */
function contraLaVerdad(m: Mundo, a: Todo, falla: Falla, veces: Veces): void {
  const C = m.inst.cables.filter((c) => m.w.has(c.id)), una = (k: string) => veces.set(k, (veces.get(k) ?? 0) + 1)
  const mira = (donde: string, v: Valor, verdad: number[], margen: number) => {
    una(v.valor === null ? `porque ${v.porque}` : v.tipo)
    if (v.valor === null) return
    for (const s of v.supone ?? []) una(`supone ${s}`)
    if ((v.tipo === 'estimado') !== !!v.supone?.length) falla(donde, `estimado y sin decir qué supone, o al revés: ${di(v)}`)
    if (verdad.some((x) => Math.abs(v.valor - x) <= margen + 2e-3 * Math.abs(x))) return
    const excusa = (v.supone ?? []).filter((s) => m.falsas.has(s))
    if (!excusa.length) falla(donde, `dice ${di(v)} y es ${verdad.map((x) => x.toFixed(2))}`)
    for (const s of excusa) una(`falla ${s}`)
  }
  const hilo = (donde: string, p: Ahora['piezas'][string], c: Cable) => {
    const f = m.w.get(c.id)!, I = m.a.get(c.id)!, V = m.v.get(c.id)!, n = m.dc.has(c.id) ? 0 : m.polos.get(c.id) ?? m.fases, usadas = V.fn.filter((_, k) => f[k])
    mira(`${donde} W`, p.potencia, [total(f)], 0.06)
    mira(`${donde} V`, p.tension, n === 1 ? (usadas.length ? usadas : V.fn) : [V.ff], 0.06)
    const CORTAS = ['factor_potencia', 'reparto_fases'], otra = (x: Valor) => x.valor !== null && x.supone?.some((s) => m.falsas.has(s) && !CORTAS.includes(s)), pasan = Math.max(...I)
    if (p.alMenos) {
      una('al menos')
      if (p.corriente.valor === null || m.dc.has(c.id)) falla(`${donde} A`, `al menos ${di(p.corriente)}`)
      // Tampoco menos de lo que piden sus propios vatios: un cero siempre sería «al menos».
      if (n === m.fases && p.corriente.valor !== null && p.potencia.valor !== null && !otra(p.corriente) && !otra(p.potencia) && p.corriente.valor < (Math.abs(p.potencia.valor) / total(V.fn)) * 0.95 - 0.05) falla(`${donde} A`, `dice ${di(p.corriente)} con ${di(p.potencia)}`)
      // «Al menos» es una promesa: nunca más de lo que pasa, tampoco en cada fase.
      for (const [x, y] of [[p.corriente, pasan], ...(p.fases ?? []).map((x, k) => [x, I[k]!] as const)] as const) if (x.valor !== null && !otra(x) && x.valor > y * 1.002 + 0.01) falla(`${donde} A`, `dice al menos ${di(x)} y lleva ${y.toFixed(2)}`)
    } else {
      mira(`${donde} A`, p.corriente, [pasan], 0.01)
      p.fases?.forEach((x, k) => mira(`${donde} A${k + 1}`, x, [I[k]!], 0.01))
      // Si se queda corta hay que decirlo. Entre dos fases de tres no se promete ni una cosa ni la otra.
      if (p.corriente.valor !== null && !otra(p.corriente) && m.polos.get(c.id) !== 2 && !p.corriente.supone?.includes('vatios_de_amperios') && p.corriente.valor < pasan * 0.99 - 0.05) falla(`${donde} A`, `dice ${di(p.corriente)} sin «al menos» y lleva ${pasan.toFixed(2)}`)
    }
    if (p.corriente.valor !== null && p.corriente.supone?.includes('potencia_aparente')) una('con potencia aparente')
    // «Va bien» solo si de verdad va bien.
    if (holgado(p)) { una('va holgado'); if (p.uso.valor === null || !p.corriente.valor) return; const de = p.corriente.valor / p.uso.valor; if (!otra(p.corriente) && p.uso.valor > 0.01 && pasan / de > 0.83) falla(donde, `dice que va holgado y lleva ${pasan.toFixed(1)} A de ${de.toFixed(0)}`) }
    // Las suposiciones de los amperios se quedan cortas, nunca se pasan: en eso se apoyan los avisos.
    if (p.corriente.valor !== null && p.corriente.supone?.every((s) => ['factor_potencia', 'reparto_fases'].includes(s)) && !(m.polos.get(c.id) === 2) && p.corriente.valor > Math.max(...I) * 1.002 + 0.01) falla(`${donde} A`, `se pasa: ${di(p.corriente)} y lleva ${Math.max(...I).toFixed(2)}`)
    if (p.sentido && p.potencia.valor !== null && p.potencia.tipo !== 'estimado') {
      const W = total(f), es = Math.abs(W) < 5 ? 'quieto' : W > 0 ? 'ida' : 'vuelta'
      if (p.sentido !== es) falla(donde, `sentido ${p.sentido} y es ${es}`)
      una(`sentido ${es}`)
    }
    if (p.viva !== null && p.tension.valor !== null && p.tension.tipo !== 'estimado' && p.viva !== V.ff > 0) falla(donde, `viva ${p.viva} con ${V.ff} V`)
  }
  for (const c of C) hilo(c.id, a.cables[c.id]!, c)
  for (const p of m.inst.piezas) {
    const c = SIN.includes(p.clase) || p.clase === 'inversor' ? null : suyo(C, p), x = a.piezas[p.id]!
    if (c) hilo(p.id, x, c)
    // El tanto por ciento, solo si se sabe cuánto aguanta. El de la batería y el inversor sale de su ficha.
    const max = p.clase === 'calle' ? m.inst.servicio?.amperios : [...CORTAN, 'tablero', 'medidor', 'transferencia'].includes(p.clase) ? p.amperios && p.amperios * (p.cuantos ?? 1) : p.clase === 'bateria' ? 100 : null
    if (x.uso.valor !== null && p.clase !== 'inversor') {
      una('con uso')
      if (!max) falla(p.id, `tiene ${di(x.uso)} de uso y nadie dijo de cuánto es`)
      else if (x.corriente.valor === null || Math.abs(x.uso.valor - x.corriente.valor / max) > 0.002 + 0.01 / max) falla(p.id, `uso ${di(x.uso)} con ${di(x.corriente)} de ${max}`)
      if (rango(x.uso) > Math.min(2, rango(x.corriente))) falla(p.id, 'el uso es más seguro que los amperios')
    }
  }
  for (const c of m.inst.cables) {
    const x = a.cables[c.id]!
    if (x.uso.valor !== null && !(c.calibre && c.material)) falla(c.id, 'tiene uso sin calibre ni material')
    if ((x.caidaV.valor !== null || x.caida.valor !== null) && !(c.calibre && c.material && c.largoM)) falla(c.id, 'pierde voltaje sin saber su largo o su calibre')
    if (x.caidaV.valor !== null) una('con caída')
    for (const v of [x.uso, x.caidaV]) if (v.valor !== null) for (const s of v.supone ?? []) una(`supone ${s}`)
  }
  mira('casa', a.casa, [m.gasta], 0.2)
  // Lo que se pierde en los inversores no puede ser cualquier cosa: en este mundo, el 5 % de lo que pasa por ellos.
  if (!m.suelta && a.casa.valor !== null && a.casa.supone?.includes('sin_perdidas') && a.casa.supone.filter((s) => m.falsas.has(s)).length === 1) {
    const pasa = C.filter((c) => m.dc.has(c.id) || c.puerto === 'generador').reduce((s, c) => s + Math.abs(total(m.w.get(c.id)!)), 0) + [...m.sinAnotar.values()].reduce((s, x) => s + x, 0)
    una('casa por el balance'); if (Math.abs(a.casa.valor - m.gasta) > 0.05 * pasa + 1) falla('casa', `por el balance dice ${a.casa.valor} y es ${m.gasta}, más de lo que se pierde`)
  }
}

/** En cada sitio donde no puede haber nada sin anotar, lo que entra es lo que sale: también con lo que se enseña como estimado. */
function cuadra(m: Mundo, a: Todo, falla: Falla, veces: Veces): void {
  for (const p of m.inst.piezas) {
    const C = m.inst.cables.filter((c) => m.w.has(c.id) && (c.de === p.id || c.a === p.id))
    const cerrada = p.clase === 'tablero' ? p.completo || tieneResto(m.inst, p.id) : ['breaker', 'fusible', 'pinza', 'bypass', 'transferencia'].includes(p.clase)
    // Donde quizá cuelga algo, que dos aparatos no digan lo mismo es justo lo que se busca.
    if (!cerrada || C.length < 2 || (m.fila.includes(p.id) && !m.inst.piezas.find((x) => x.clase === 'medidor')!.directo)) continue
    const W = C.map((c) => a.cables[c.id]!.potencia.valor)
    if (W.some((x) => x === null)) continue
    const s = C.reduce((s, c, k) => s + (c.a === p.id ? 1 : -1) * W[k]!, 0)
    veces.set('cuadra', (veces.get('cuadra') ?? 0) + 1)
    // Con varios inversores lo de cada pinza no se suma: si lo del medidor llega hasta aquí es suponiendo que no cuelga nada, y puede no cuadrar.
    if (a.planta && C.some((c) => { const v = a.cables[c.id]!.potencia; return v.valor !== null && v.supone?.some((s) => s === 'nada_antes' || (s === 'solo_sus_paneles' && m.jefe)) })) continue
    if (Math.abs(s) > 0.06 * C.length) falla(p.id, `entra y sale distinto: ${s.toFixed(1)} W (${C.map((c, k) => `${c.id} ${W[k]}`)})`)
  }
}

/** Con varios inversores: lo que suman, cuántos se leyeron, y que la calle no salga de sumar. */
function entreVarios(m: Mundo, a: Todo, falla: Falla, veces: Veces): void {
  const I = m.inst.piezas.filter((p) => p.clase === 'inversor').map((p) => p.id), una = (k: string) => veces.set(k, (veces.get(k) ?? 0) + 1), P = a.planta
  if (I.length < 2) { if (P) falla('planta', 'sale con un solo inversor'); return }
  if (!P) return falla('planta', 'falta con varios inversores')
  una('varios inversores'); if (I.length >= 10) una('diez o más')
  const lee = (i: string, k: RegExp) => Object.entries(m.lecturas[i] ?? {}).filter(([x]) => k.test(x)), C = m.inst.cables.filter((c) => m.w.has(c.id))
  /** Lo que de verdad entra o sale por un borne de ese inversor, con los strings que el dibujo no sitúa. */
  const borne = (i: string, x: RegExp) => C.reduce((s, c) => s + (x.test(c.puerto ?? '') ? (c.a === i ? 1 : c.de === i ? -1 : 0) * total(m.w.get(c.id)!) : 0), 0)
  const suelto = (i: string) => [...m.sueltos].filter(([, u]) => u.startsWith(`${i}|`)).reduce((s, [id]) => s + total(m.w.get(C.find((c) => c.de === id)!.id)!), 0) + (m.sinAnotar.get(i) ?? 0)
  if (P.inversores.de !== I.length || P.inversores.leidos > I.filter((i) => lee(i, /./).length).length) falla('planta', `dice ${JSON.stringify(P.inversores)}`)
  const mira = (donde: string, v: Valor, de: (i: string) => number, todos: number[]) => {
    una(`${donde} ${v.valor === null ? v.porque : v.tipo}`)
    if (v.valor !== null && v.supone?.some((s) => m.falsas.has(s))) { una(`${donde} con algo falso`); return }
    if (v.valor !== null) { if (Math.abs(v.valor - todos.reduce((s, x) => s + x, 0)) > 0.2 + 0.05 * I.length) falla(donde, `dice ${di(v)} y suman ${todos.reduce((s, x) => s + x, 0)}`); return }
    if ((v.porque === 'faltan_inversores') !== !!v.van) falla(donde, `sin decir cuántos faltan, o al revés: ${JSON.stringify(v)}`)
    if (!v.van) return
    if (!(v.van.leidos > 0 && v.van.leidos < v.van.de && v.van.de <= I.length)) falla(donde, `dice ${v.van.leidos} de ${v.van.de} con ${I.length} inversores`)
    const con = I.filter((i) => m.lecturas[i]).map(de).filter((x) => !Number.isNaN(x))
    if (!m.jefe && con.length === v.van.leidos && Math.abs(con.reduce((s, x) => s + x, 0) - v.van.valor) > 0.2 + 0.05 * I.length) falla(donde, `van ${v.van.valor} y son ${con.reduce((s, x) => s + x, 0)}`)
  }
  mira('planta paneles', P.paneles, (i) => (lee(i, /^pv\./).length ? borne(i, /^pv\./) + suelto(i) : NaN), I.map((i) => borne(i, /^pv\./) + suelto(i)))
  // Si todos leen la entera, lo que van sumando los que se leen no es la suma de lo de cada uno.
  if (!m.bms || P.bateria.valor !== null) mira('planta batería', P.bateria, (i) => (lee(i, /^bateria\.potencia/).length ? borne(i, /^bateria$/) : NaN), I.map((i) => borne(i, /^bateria$/)))
  for (const [id, x] of [['breaker-bateria', /^bateria$/], ['salida', /^respaldo$/]] as const) {
    const v = a.piezas[id]?.potencia
    if (v?.valor === null && v.van && !m.jefe && !(m.bms && id !== 'salida')) mira(`suma en ${id}`, v, (i) => (lee(i, new RegExp(`${x.source.slice(0, -1)}\\.potencia`)).some(([, y]) => id !== 'salida' || y) ? borne(i, x) * (id === 'salida' ? -1 : 1) : NaN), [])
  }
  for (const [id, p] of [...Object.entries(a.piezas), ...Object.entries(a.cables)]) {
    if (p.potencia.valor === null && (p.potencia as { van?: unknown }).van) una('van en una pieza')
    for (const k of ['tension', 'corriente', 'uso'] as const) if ((p[k] as { van?: unknown }).van) falla(id, `lo que van sumando sale en ${k}`)
  }
  // Lo que saca cada uno, menos lo que toma.
  for (const i of I) {
    const v = a.piezas[i]!.potencia, W = -borne(i, /^(respaldo|red)$/)
    una(v.valor === null ? `porque ${v.porque}` : 'lo que saca uno')
    if (v.valor !== null && !v.supone?.some((s) => m.falsas.has(s)) && Math.abs(v.valor - W) > 0.2 + 2e-3 * Math.abs(W)) falla(i, `dice ${di(v)} y saca ${W}`)
  }
  // Sin aparatos propios, lo de la calle solo puede venir de la pinza de la entrada, y de quien alguien dijo que la lee.
  const pinza = m.inst.piezas.find((p) => p.id === 'pinza')
  if (a.piezas['calle']?.potencia.valor != null && Object.keys(m.lecturas).every((k) => I.includes(k))) { una('calle de la pinza'); if (!pinza?.inversor) falla('calle', `nadie dijo quién lee la pinza y dice ${di(a.piezas['calle'].potencia)}`) }
}

/**
 * Si a los dos lados de una pieza pasan los mismos vatios, pasan los mismos amperios, y en las mismas fases. No cuando los vatios coinciden
 * por otra cosa: si se sabe que ahí cuelga algo, o si es falso algo de lo supuesto, son dos lecturas distintas.
 */
function mismoHilo(m: Mundo, a: Todo, falla: Falla, veces: Veces): void {
  const dice = (v: Valor): Supuesto[] => (v.valor === null ? [] : v.supone ?? [])
  for (const p of m.inst.piezas) {
    const C = m.inst.cables.filter((c) => m.w.has(c.id) && (c.de === p.id || c.a === p.id)), elige = ['bypass', 'transferencia'].includes(p.clase), sale = C.filter((c) => c.de === p.id)
    if ((p.clase === 'tablero' && !p.completo && !tieneResto(m.inst, p.id)) || (m.fila.includes(p.id) && m.inst.piezas.find((x) => x.clase === 'medidor')!.directo === false)) continue
    if (sale.length !== 1 || p.clase === 'inversor' || (C.length !== 2 && !elige)) continue
    // Por la entrada del bypass que no es la normal no se sabe si toma solo de ahí, mientras nadie diga que está puesto.
    for (const c of C.filter((x) => x.a === p.id && (p.clase !== 'bypass' || p.puesto || x.de === 'salida'))) {
      const x = a.cables[c.id]!, y = a.cables[sale[0]!.id]!
      if (!x.potencia.valor || x.potencia.valor !== y.potencia.valor) continue
      // Sin voltaje a un lado no hay cuenta que hacer. Y sin saber el servicio, los polos que alguien anotó solo valen en su hilo.
      if (x.tension.valor === null || y.tension.valor === null || [x, y].some((z) => dice(z.corriente).includes('servicio_120_240'))) continue
      if ([x, y].some((z) => [...dice(z.potencia), ...dice(z.corriente)].some((s) => m.falsas.has(s) && !['factor_potencia', 'reparto_fases', 'vatios_de_amperios', 'fases_iguales'].includes(s)))) continue
      // Uno dice «al menos» y el otro lo midió: no se contradicen.
      if (!x.alMenos !== !y.alMenos) continue
      veces.set(`mismo hilo ${p.clase}`, (veces.get(`mismo hilo ${p.clase}`) ?? 0) + 1)
      // El voltaje de cada lado puede venir de una fase o de la media: unas décimas de amperio no son otra corriente.
      const A = [x, y].map((z) => z.corriente.valor), F = [x, y].map((z) => z.fases?.map((f) => f.valor) ?? null), otra = (p: number, q: number) => Math.abs(p - q) > 0.021 + 0.04 * Math.abs(p)
      if ((A[0] === null) !== (A[1] === null) || otra(A[0]!, A[1]!)) falla(p.id, `a los dos lados ${x.potencia.valor} W, y ${di(x.corriente)} contra ${di(y.corriente)}`)
      else if (!F[0] !== !F[1] || F[0]?.some((f, k) => otra(f!, F[1]![k]!))) falla(p.id, `a los dos lados ${x.potencia.valor} W, y por fase ${F[0]} contra ${F[1]}`)
    }
  }
}

/** Quitar algo que se sabía no puede hacer más seguro nada. */
function sinUnDato(m: Mundo, antes: Todo, z: Azar, falla: Falla): void {
  const claves = Object.entries(m.lecturas).flatMap(([p, v]) => Object.keys(v).map((k) => [p, k] as const))
  if (!claves.length) return
  // De noticias que solo avisan de que otra cifra no vale, quitarlas engaña: eso lo mira quien las lee.
  const [p, k] = z.uno(claves)
  if (k === 'crudo.inversor.rectificada' || k === 'pv.potencia' || ((m.jefe || m.suelta) && /^(pv|inversor|bateria)\./.test(k)) || (m.bms && k.startsWith('bateria.')) || (/respaldo\./.test(k) && Object.keys(m.lecturas[p]!).some((x) => x.endsWith('potenciaAparente')))) return
  const v = { ...m.lecturas[p]! }
  delete (v as Record<string, unknown>)[k]
  const luego = ahora(m.inst, { ...m.lecturas, [p]: v }), mira = (donde: string, a: Valor, b: Valor) => {
    // Lo que se leía desmentía una suposición: sin ello, se vuelve a suponer.
    if (a.valor === null && b.valor !== null && b.supone?.some((s) => m.falsas.has(s))) return
    // Leída antes de lo que cuelga, la calle parece dar también por el bypass: con ese dato no se sabe de dónde toma la casa, y sin él sí.
    if (a.valor === null && a.porque === 'quizas_bypass' && m.falsas.has('nada_antes')) return
    if (rango(b) > rango(a)) falla(donde, `al quitar ${p} ${k} pasa de ${di(a)} a ${di(b)}`)
  }
  for (const g of ['piezas', 'cables'] as const) for (const id of Object.keys(antes[g])) for (const c of CAMPOS) mira(`${id} ${c}`, antes[g][id]![c], luego[g][id]![c])
  mira('casa', antes.casa, luego.casa)
}

/** Una pieza nueva en medio de un cable, sin anotar nada de ella, no cambia lo que se sabía de las demás. */
function conUnaMas(m: Mundo, antes: Todo, z: Azar, falla: Falla): void {
  // En la fila del medidor sí cambia: es otro sitio donde puede colgar algo. Y sin voltaje, detrás de un breaker no se sabe.
  const C = m.inst.cables.filter((c) => m.w.has(c.id) && !m.fila.includes(c.de) && m.inst.piezas.find((p) => p.id === c.a)!.clase !== 'carga')
  if (!C.length) return
  const c = z.uno(C), a = ahora(insertar(m.inst, c.id, { id: 'nueva', clase: 'breaker', nombre: 'Nueva' }, 'nuevo'), m.lecturas)
  for (const p of m.inst.piezas) for (const k of ['potencia', 'tension'] as const) if (di(antes.piezas[p.id]![k]) !== '0 medido' && ![antes, a].some((x) => di(x.piezas[p.id]![k]) === '— (luz_o_breaker)') && di(a.piezas[p.id]![k]) !== di(antes.piezas[p.id]![k])) falla(p.id, `al meter un breaker en ${c.id}, su ${k} pasa de ${di(antes.piezas[p.id]![k])} a ${di(a.piezas[p.id]![k])}`)
}

// ── Qué queda vivo ──
/** De verdad: cada cable es un nudo, y dos se unen en una pieza si por ella pasa la corriente. Nada que ver con cómo lo hace `corte.ts`. */
function vivos(m: Mundo, abiertos: Set<string>, x: { noche: boolean; esperado: boolean; fuga: boolean; juntos: boolean; genera: boolean }): Set<string> {
  const P = new Map(m.inst.piezas.map((p) => [p.id, p])), C = m.inst.cables.filter((c) => m.w.has(c.id)), padre = new Map(C.map((c) => [c.id, c.id]))
  const raiz = (c: string): string => (padre.get(c) === c ? c : raiz(padre.get(c)!)), une = (L: Cable[]) => { for (const c of L.slice(1)) padre.set(raiz(c.id), raiz(L[0]!.id)) }
  for (const p of m.inst.piezas) {
    const entra = C.filter((c) => c.a === p.id), sale = C.filter((c) => c.de === p.id), todos = [...entra, ...sale], puertos = [...new Set(todos.map((c) => c.puerto))]
    if (p.clase === 'inversor') for (const q of puertos) une(todos.filter((c) => c.puerto === q))
    else if (CORTAN.includes(p.clase)) for (const q of p.clase === 'seccionador' ? puertos : [null]) {
      const de = (L: Cable[]) => (q === null ? L : L.filter((c) => c.puerto === q))
      if (abiertos.has(p.id)) { une(de(entra)); une(de(sale)) } else une(de(todos))
    } else if (p.clase === 'bypass') une((x.juntos || m.juntos) && m.puesto ? todos : [...entra.filter((c) => (contra(c.de).has('inversor')) !== m.puesto), ...sale])
    else if (p.clase === 'transferencia') une([...entra.filter((c) => c.de === m.toma), ...sale])
    else une(todos)
  }
  // Un string sin inversor anotado entra de verdad en uno, antes o después de su seccionador, y detrás de su fusible.
  const sueltos = [...m.sueltos].map(([s, u]) => { let c = C.find((y) => y.de === s)!; for (let y; (y = C.find((z) => z.de === c.a)); c = y); const i = u.split('|')[0]!, q = u.split('|')[1]!, borne = C.filter((y) => y.a === i && y.puerto === q), corte = x.juntos && C.find((y) => y.a === i && P.get(y.de)!.clase === 'seccionador')?.de; return { c, i, abierto: abiertos.has(c.a), con: corte && !borne.length ? [] : corte ? C.filter((y) => y.a === corte && y.puerto === q) : borne } })
  for (const s of sueltos) if (!s.abierto) une([s.c, ...s.con])
  function contra(p: string, visto = new Set<string>()): Set<string> { const r = new Set<string>([P.get(p)!.clase]); visto.add(p); if (r.has('inversor') || r.has('calle')) return r; for (const c of C) if (c.a === p && !visto.has(c.de)) for (const y of contra(c.de, visto)) r.add(y); return r }
  const vivas = new Set<string>()
  const suyos = (p: string) => C.filter((c) => c.de === p || c.a === p || sueltos.some((s) => s.c === c && s.i === p && !s.abierto && !s.con.length))
  for (const p of m.inst.piezas) if (p.clase === 'calle' || p.clase === 'bateria' || (p.clase === 'panel' && !x.noche) || (p.clase === 'generador' && x.genera)) for (const c of suyos(p.id)) vivas.add(raiz(c.id))
  const enciende = (cargado: boolean) => {
    for (let n = -1; n !== vivas.size;) { n = vivas.size; for (const p of m.inst.piezas) if (p.clase === 'inversor' && (cargado || suyos(p.id).some((c) => vivas.has(raiz(c.id))))) for (const c of suyos(p.id)) if (x.fuga || cargado || c.puerto === 'respaldo') vivas.add(raiz(c.id)) }
  }
  enciende(false)
  if (!x.esperado) enciende(true)
  return new Set(C.filter((c) => vivas.has(raiz(c.id))).map((c) => c.id))
}
function alCortar(m: Mundo, z: Azar, falla: Falla, veces: Veces): void {
  const cortables = m.inst.piezas.filter((p) => CORTAN.includes(p.clase)), p = z.uno([0.3, 0.7, 1]), abiertos = new Set(cortables.filter(() => z.si(p)).map((x) => x.id)), una = (k: string) => veces.set(k, (veces.get(k) ?? 0) + 1)
  const mirado = z.si(), posiciones = mirado ? { ...(m.inst.piezas.some((x) => x.id === 'bypass') && { bypass: m.puesto }), ...(m.toma && { transferencia: m.toma }) } : undefined
  const noche = z.si(0.3), esperado = z.si(0.7), ll: Llaves = { abiertos, noche, esperado, ...(posiciones && { posiciones }) }, dice = conTension(m.inst, ll)
  const C = m.inst.cables.filter((c) => m.w.has(c.id)), toca = (V: Set<string>, id: string) => C.some((c) => (c.id === id || c.de === id || c.a === id) && V.has(c.id))
  for (const peor of [true, false]) {
    const V = vivos(m, abiertos, { noche, esperado, fuga: peor, juntos: peor, genera: peor })
    for (const [L, r] of [[m.inst.cables, dice.cables], [m.inst.piezas, dice.piezas]] as const) for (const x of L) {
      const v = r[x.id]!, esta = toca(V, x.id)
      if (peor) una(`corte ${v.porque ?? 'nada'}`)
      // Lo que mata: decir que no hay tensión donde la hay.
      if (esta && !v.tension) falla(x.id, `dice sin tensión y está vivo, con ${[...abiertos]} abiertos`)
      if (!peor && v.porque === 'fuente' && !esta) falla(x.id, `dice que le llega seguro de ${v.fuentes} y no, con ${[...abiertos]} abiertos`)
      if (v.tension !== (v.porque !== null)) falla(x.id, 'tensión sin porqué')
    }
  }
  // Abrir algo más no da tensión a nada.
  const otra = cortables.find((x) => !abiertos.has(x.id))
  if (otra) { const mas = conTension(m.inst, { ...ll, abiertos: [...abiertos, otra.id] }); for (const k of ['piezas', 'cables'] as const) for (const [id, v] of Object.entries(mas[k])) if (v.tension && !dice[k][id]!.tension) falla(id, `al abrir también ${otra.id} pasa a tener tensión`) }
  const donde = z.uno([...C, ...m.inst.piezas.filter((x) => !SIN.includes(x.clase))]).id, q = queAbrir(m.inst, donde, { noche, ...(posiciones && { posiciones }) }), V = vivos(m, new Set(q.abre), { noche, esperado: true, fuga: true, juntos: true, genera: true })
  una(q.siempre.length ? 'corte imposible' : 'corte posible')
  if (!q.siempre.length && toca(V, donde)) falla(donde, `basta con abrir ${q.abre}, dice, y sigue vivo`)
}

// ── Avisos ──
function acusa(m: Mundo, falla: Falla, veces: Veces): void {
  const MIN = 60_000, momentos = Array.from({ length: 13 }, (_, k) => ({ ts: k * 15 * MIN, lecturas: m.lecturas }))
  for (const x of avisos(m.inst, momentos)) {
    veces.set(`aviso ${x.que}`, (veces.get(`aviso ${x.que}`) ?? 0) + 1)
    if (!x.fuente.titulo || !x.texto) falla(x.donde, `${x.que} sin fuente o sin texto`)
    if (!(x.valor > x.limite)) falla(x.donde, `${x.que}: ${x.valor} no pasa de ${x.limite}`)
    if (!['breaker_pasado', 'carga_continua', 'cable_pasado'].includes(x.que)) continue
    const p = m.inst.piezas.find((y) => y.id === x.donde), c = p ? suyo(m.inst.cables.filter((y) => m.w.has(y.id)), p)! : m.inst.cables.find((y) => y.id === x.donde)!, lleva = Math.max(...m.a.get(c.id)!)
    const dicho = x.tipo === 'estimado' && [...m.falsas].some((s) => !['factor_potencia', 'reparto_fases', 'vatios_de_amperios', 'tabla_cable'].includes(s))
    if (lleva * 1.002 + 0.01 < x.limite && !dicho) falla(x.donde, `${x.que}: acusa de pasar de ${x.limite} y lleva ${lleva.toFixed(1)}`)
  }
}

// ── El medidor ──
/** Unos días de verdad: lo que pasa por el inversor, lo que no, y lo que marca el medidor con eso. */
function elMedidor(m: Mundo, z: Azar, falla: Falla, veces: Veces): void {
  if (!m.inst.piezas.some((p) => p.clase === 'medidor')) return
  const DIA = 86_400_000, P = m.inst.piezas, una = (k: string) => veces.set(k, (veces.get(k) ?? 0) + 1), falsas = new Set<Supuesto>([...m.falsas])
  const hay = m.ocultas.some((o) => P.find((p) => p.id === o.en)!.clase !== 'tablero' && !(m.pinza === 'entrada' && o.en !== 'medidor' && !antes(o.en)))
  /** Si algo cuelga antes de la pinza de la entrada. */
  function antes(en: string): boolean { for (let p = 'medidor'; ;) { if (p === en) return true; const c = m.inst.cables.find((x) => x.de === p && !SIN.includes(P.find((y) => y.id === x.a)!.clase)); if (!c || P.find((y) => y.id === c.a)!.clase === 'pinza') return false; p = c.a } }
  const fuera = m.pinza === 'inversor' ? hay || m.puesto || vista({ ...m.inst, piezas: P.map((p) => (p.clase === 'bypass' ? { ...p, puesto: false } : p)) }).fuera.length > 0 : m.pinza === 'entrada' ? hay : true
  const deGenerador = m.falsas.has('transferencia_en_calle')
  if (deGenerador || m.pinza === 'no') return
  const n = z.entero(6, 30), fijo = z.si(0.4), solapa = z.si(), registros = z.uno(['dos', 'neto'] as const), sabe = z.si(), constante = z.si(0.3), por = z.si(0.15) ? 20 : 1
  const h0 = z.entre(2, 30), dias = Array.from({ length: n }, () => { const b = constante ? 8 : z.entre(0, 25), s = z.si(0.6) ? (constante ? 5 : z.entre(0, 20)) : 0, h = fuera ? (fijo ? h0 : z.entre(0, 30)) : 0, o = solapa ? z.entre(0, Math.min(h, s)) : 0; return { b, s, h, o } })
  const hasta = (t: number, de: (d: (typeof dias)[number]) => number) => dias.reduce((x, d, k) => x + de(d) * Math.min(1, Math.max(0, t - k)), 0)
  const marcaba = z.entre(100, 9000), lee = (t: number): LecturaMedidor => { const e = hasta(t, (d) => d.b + d.h - d.o) / por, s = hasta(t, (d) => d.s - d.o) / por; return registros === 'neto' ? { ts: t * DIA, kwh: marcaba + e - s } : { ts: t * DIA, kwh: marcaba + e, ...(apunta && { entregado: 50 + s }) } }
  const apunta = registros === 'dos' && z.si(0.6), entera = z.si(0.6), t0 = entera ? z.entero(0, 2) : z.entre(0, 2), t1 = entera ? z.entero(3, n - 1) : z.entre(3, n - 1)
  const huecos = new Set(z.si(0.4) ? Array.from({ length: z.entero(1, Math.ceil(n / 3)) }, () => z.entero(0, n - 1)) : [])
  const historia: Tramo[] = dias.map((d, k) => ({ desde: k * DIA, hasta: (k + 1) * DIA, importada: d.b, exportada: d.s })).filter((_, k) => !huecos.has(k))
  const inst: Instalacion = { ...m.inst, servicio: m.inst.servicio && { ...m.inst.servicio, medicionNeta: registros === 'neto' || m.inst.servicio.medicionNeta }, piezas: P.map((p) => (p.clase === 'medidor' ? { ...p, registros: sabe ? registros : null, multiplicador: por } : p)) }
  // Dentro de un día se compra siempre al mismo ritmo, así que repartirlo a prorrata acierta.
  if (huecos.size) falsas.add('historia_incompleta')
  if (!fijo || solapa || !constante) falsas.add('sigue_igual')
  if (!sabe && registros === 'neto') { falsas.add('registro_consumo'); falsas.add('entregado_no_cuenta') }
  if (solapa) falsas.add('no_se_tapan')
  if (fuera && !m.falsas.has('bypass_sin_poner') && !hay && vista(inst).fuera.length === 0) falsas.add('nada_antes')
  const mira = (donde: string, v: Valor, verdad: number, alMenos = false) => {
    una(v.valor === null ? `medidor porque ${v.porque}` : `medidor ${donde.split(' ')[0]}`)
    if (v.valor === null || (alMenos ? v.valor <= verdad + 0.11 : Math.abs(v.valor - verdad) <= 0.11 + 1e-6 * verdad)) return
    const excusa = (v.supone ?? []).filter((s) => falsas.has(s))
    if (!excusa.length) falla(`medidor ${donde}`, `dice ${di(v)} y es ${verdad.toFixed(1)}`)
    for (const s of excusa) una(`falla ${s}`)
  }
  const A = lee(t0), B = lee(t1), fin = lee(n), solo = debeMarcar(inst, [A], historia, n * DIA), dos = debeMarcar(inst, [A, B], historia, n * DIA)
  for (const [x, de] of [[solo, 'una'], [dos, 'dos']] as const) {
    mira(`marca ${de}`, x.marca, fin.kwh); mira(`alMenos ${de}`, x.alMenos, fin.kwh, true)
    if (fin.entregado != null) mira(`entregado ${de}`, x.entregado, fin.entregado)
    for (const s of [x.marca, x.alMenos, x.entregado].flatMap((v) => (v.valor === null ? [] : v.supone ?? []))) una(`supone ${s}`)
    if (huecos.size && x.huecos.length === 0 && [...huecos].some((k) => k + 1 > (de === 'una' ? t0 : t1))) falla('medidor huecos', 'no dice que faltan días')
  }
  const c = comparar(inst, A, B, historia), h = hasta(t1, (d) => d.h) - hasta(t0, (d) => d.h)
  mira('fuera', c.fuera, h)
  for (const s of c.fuera.valor === null ? [] : c.fuera.supone ?? []) una(`supone ${s}`)
}

/** Lo que promete cada falta tiene que aparecer al anotarla, y entonces deja de pedirse. */
function loQueFalta(m: Mundo, falla: Falla, veces: Veces): void {
  const F = faltas(m.inst), peso = new Set<string>()
  for (const f of F) {
    const k = `${f.donde} ${f.datos}`
    if (peso.has(k)) falla(f.donde, `se pide dos veces ${f.datos}`)
    peso.add(k); veces.set(`falta ${f.datos.length > 1 && f.donde !== 'servicio' ? 'cable' : f.datos[0]}`, (veces.get(`falta ${f.datos.length > 1 && f.donde !== 'servicio' ? 'cable' : f.datos[0]}`) ?? 0) + 1)
  }
  const amperios = F.find((f) => f.datos[0] === 'amperios' && f.donde !== 'servicio')
  if (amperios) {
    const con: Instalacion = { ...m.inst, piezas: m.inst.piezas.map((p) => (p.id === amperios.donde ? { ...p, amperios: 60 } : p)) }
    if (faltas(con).some((f) => f.donde === amperios.donde && f.datos[0] === 'amperios')) falla(amperios.donde, 'se sigue pidiendo lo que ya se anotó')
  }
}

/** Nulo si todo va bien; si no, la primera falla, con su semilla. `lento`: también lo que cuesta más. */
export function probar(desde: number, cuantas: number, veces: Veces = new Map(), lento = true): string | null {
  for (let s = desde; s < desde + cuantas; s++) {
    const z = azar(s), m = mundo(z), fallas: string[] = [], falla: Falla = (donde, que) => { fallas.push(`casa ${s}, ${donde}: ${que}`) }
    const una = (k: string) => veces.set(k, (veces.get(k) ?? 0) + 1)
    congela(m.inst); congela(m.lecturas)
    const a = ahora(m.inst, m.lecturas), nada = ahora(m.inst, {}), v = vista(m.inst)
    una(`consumo ${v.consumo}`); una(`medidor ${v.medidor}`)
    contraLaVerdad(m, a, falla, veces); cuadra(m, a, falla, veces); mismoHilo(m, a, falla, veces); entreVarios(m, a, falla, veces)
    // Sin leer nada, no hay ningún número: ni un cero.
    for (const p of [...Object.values(nada.piezas), ...Object.values(nada.cables)]) if (CAMPOS.some((c) => p[c].valor !== null) || p.sentido || p.viva !== null) falla('sin lecturas', 'dice algo')
    if (nada.casa.valor !== null) falla('sin lecturas', 'dice lo que gasta la casa')
    for (const q of preguntas(m.inst, m.lecturas)) {
      una(q.texto)
      if (q.texto.includes('Sigue') && !m.inst.piezas.find((p) => p.id === q.pieza)!.puesto) falla(q.pieza, 'pregunta si sigue puesto y nadie lo dijo')
    }
    // Con el bypass puesto, la casa y el medidor no son cero.
    if (m.puesto && m.pinza === 'inversor' && m.inst.piezas.find((p) => p.id === 'bypass')!.puesto) for (const id of ['medidor', 'casa']) if (m.inst.piezas.some((p) => p.clase === 'medidor')) { const x = id === 'casa' ? a.casa : a.piezas[id]!.potencia; if (!m.lecturas['medidor'] && Object.keys(m.lecturas).every((k) => k.startsWith('inversor')) && x.valor !== null) falla(id, `con el bypass puesto dice ${di(x)}`); una('bypass puesto') }
    sinUnDato(m, a, z, falla); conUnaMas(m, a, z, falla); alCortar(m, z, falla, veces); if (s % 2) acusa(m, falla, veces); elMedidor(m, z, falla, veces)
    if (lento && s % 40 === 0) loQueFalta(m, falla, veces)
    una('casas'); if (m.juntos) una('bypass de los dos lados')
    if (fallas.length) return fallas.slice(0, 6).join('\n')
  }
  return null
}
