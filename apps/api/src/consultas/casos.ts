/**
 * Lo que hay que atender en un sistema, con las lecturas que lo prueban. Sale de los avisos abiertos, de lo medido y de la
 * ficha de sus equipos; lo que hay que medir, de la ficha y de la plantilla de visita. Nada de pasos de trabajo.
 */
import { and, desc, eq, gte, isNotNull, ne } from 'drizzle-orm'
import { metricaDe, type Api } from '@electsun/contratos'
import { PLANTILLA } from '@electsun/contratos/visita'
import { alertas, diarios, links, ultimos } from '../bd/esquema.ts'
import { alertaApi, episodiosDe, REGLAS, SIN_CORRIENTE, type Alerta, type Momento } from '../alertas.ts'
import type { Ctx } from '../contexto.ts'
import { distanciaKm } from '../dominio/agenda.ts'
import { calculado, estimado, falta, medido, redondo } from '../dominio/dato.ts'
import { CUBO_MS } from '../dominio/energia.ts'
import { corriente, entradasDe, muertas, type Entrada } from '../dominio/entradas.ts'
import { proponerLlevar } from '../dominio/llevar.ts'
import { SIN_CALLE_V } from '../dominio/situacion.ts'
import { diaLocal, inicioDia, sumarDias } from '../dominio/tiempo.ts'
import type { Perfil } from './equipos.ts'
import { cubosEntre, origenActual } from './historia.ts'
import { diasComparables } from './salud.ts'
import { sistemasDe, type Quien, type Sistema } from './sistemas.ts'
import { situacionDe } from './situacion.ts'

type Link = typeof links.$inferSelect
type Medidas = Record<string, number>
type Caso = Api.Caso

export interface Mirando {
  ctx: Ctx
  u: Quien
  s: Sistema
  perfil: Perfil
  activas: Alerta[]
  lectura: Api.Lectura | null
  momento: Momento
  link: Link | undefined
  /** Ya calculada: lo que dice de la producción decide el caso, y así no se cuenta dos veces. */
  salud: Api.Salud
}

const CLAVES: Partial<Record<Api.Asunto, Api.ClaveCaso>> = {
  apagon: 'sin_red', voltaje_calle: 'voltaje_calle', sin_conexion: 'sin_comunicacion', bateria_baja: 'bateria_baja',
  bateria_caliente: 'bateria_caliente', bateria_sin_lectura: 'bateria_sin_lectura', inversor_caliente: 'inversor_caliente',
  falla_equipo: 'falla_equipo', aviso_equipo: 'aviso_equipo',
}
const PESO = { critica: 0, aviso: 1, info: 2 } as const
const DIA = 86_400_000

const campos = new Map(PLANTILLA.pasos.flatMap((p) => p.campos).map((c) => [c.id, c]))
/** Lo que la plantilla de la visita admite en ese campo. */
const deVisita = (campo: string) => {
  const c = campos.get(campo)
  const esperado = { min: c?.min ?? null, max: c?.max ?? null }
  return { esperado, segun: esperado.min === null && esperado.max === null ? null : 'plantilla' as const }
}
const sinEsperado = { esperado: { min: null, max: null }, segun: null }
/** Las que se leen en una pantalla o con un termómetro, sin tocar nada vivo. Todo lo demás se mide con tensión. */
const SIN_TENSION = new Set(['temperatura_bateria', 'temperatura_inversor'])
const medicion = (id: string, que: string, unidad: string | null, x: Pick<Api.Medicion, 'esperado' | 'segun'>): Api.Medicion =>
  ({ id, que, unidad, ...x, conTension: !SIN_TENSION.has(id) })
const deFicha = (max: number | null) => ({ esperado: { min: null, max }, segun: max === null ? null : 'ficha' as const })
const umbral = (clave: string): Api.Prueba['limite'] => {
  const r = REGLAS.find((x) => x.clave === clave)
  return r ? { min: null, max: r.abre, de: 'seguridad' } : null
}

export async function casosDe(x: Mirando): Promise<Caso[]> {
  const { ctx, u, s, perfil, activas, lectura, momento } = x
  const campo = u.rol !== 'cliente'
  const ahora = ctx.ahora()
  const entradas = entradasDe(perfil)
  const equipoDe = (tipo: string) => perfil.equipos.find((e) => e.tipo === tipo)?.id ?? null
  const inversor = equipoDe('inversor'), bateria = equipoDe('bateria')

  const prueba = (clave: string, limite: Api.Prueba['limite'] = null, de: { valores: Record<string, unknown>; ts: string } | null = lectura): Api.Prueba => {
    const m = metricaDe(clave)!
    const n = /^\w+\.(\d+)\./.exec(clave)?.[1]
    const v = de?.valores[clave]
    return {
      clave, etiqueta: n ? `${m.etiqueta} ${n}` : m.etiqueta, unidad: m.unidad, limite,
      valor: medido(typeof v === 'number' ? v : null, de ? 'sin_medida' : 'sin_datos', m.decimales), ts: de?.ts ?? null,
    }
  }
  let breaker: Promise<Api.Medicion> | undefined
  /**
   * Qué debe dar el breaker depende de la red de ese sistema: se mira lo que ha medido estos días (no lo de ahora, que
   * puede ser la falla). Sin historia, o en trifásico, se mide sin decir cuánto.
   */
  const calle = () => (breaker ??= (async () => {
    const triples = !!(await ctx.bd.select({ v: ultimos.valores }).from(ultimos).where(eq(ultimos.sistemaId, s.id)))[0]?.v['red.3.tension']
    const dias = triples ? [] : await ctx.bd.select({ medidas: diarios.medidas }).from(diarios)
      .where(and(eq(diarios.sistemaId, s.id), gte(diarios.dia, sumarDias(diaLocal(ahora, s.zonaHoraria), -30))))
    const medias = dias.flatMap((d) => { const t = d.medidas?.['red.tension']; return t && t[1] >= SIN_CALLE_V ? [t[1]] : [] }).sort((a, b) => a - b)
    const suele = medias[medias.length >> 1]
    const [fases, esperado] = suele === undefined ? ['', sinEsperado] : suele < 160 ? [', L1-N', deVisita('v_l1_n')] : [', L1-L2', deVisita('v_l1_l2')]
    return medicion('tension_calle', `Tensión en el breaker de entrada${fases}`, 'V', esperado)
  })())
  const aislamientos = () => entradas.map((e) => medicion(`aislamiento:${e.mppt}`, `Aislamiento a tierra, ${e.nombre}`, 'MΩ', deVisita('string_aislamiento')))
  const deString = (e: Entrada) => [
    medicion(`voc:${e.mppt}`, `Tensión en vacío, ${e.nombre}`, 'V', deFicha(e.vocV)),
    medicion(`aislamiento:${e.mppt}`, `Aislamiento a tierra, ${e.nombre}`, 'MΩ', deVisita('string_aislamiento')),
  ]

  const llevar = (asunto: Api.Asunto | undefined, hallazgo?: string) => proponerLlevar({
    tipo: 'correctiva', asunto, hallazgo, baterias: perfil.equipos.filter((e) => e.tipo === 'bateria').length, strings: perfil.strings.length, conLink: !!x.link,
  })

  const antesDe = async (codigo: string, salvo: string, filtro: (a: Alerta) => boolean = () => true) => {
    const filas = await ctx.bd.select().from(alertas)
      .where(and(eq(alertas.sistemaId, s.id), eq(alertas.codigo, codigo), ne(alertas.id, salvo), isNotNull(alertas.hasta))).orderBy(desc(alertas.desde)).limit(30)
    return filas.filter(filtro).flatMap(episodiosDe).sort((a, b) => b.desde.getTime() - a.desde.getTime()).slice(0, 10)
      .map((e) => ({ desde: e.desde.toISOString(), hasta: e.hasta?.toISOString() ?? null }))
  }

  const caso = (c: Pick<Caso, 'clave' | 'gravedad' | 'titulo'> & Partial<Caso>): Caso => ({
    alertaId: null, desde: null, equipoId: null, string: null, pruebas: [], grafica: null, perdidaKwh: null, antes: [], toca: [],
    ...c,
    medir: campo ? c.medir ?? [] : null, llevar: campo ? c.llevar ?? [] : null, vecinos: campo ? c.vecinos ?? null : null,
  })

  const casos: Caso[] = []

  // ── Un string que no da corriente mientras otros sí ───────────────────────
  const caidos = await stringsCaidos(ctx, s.id, entradas, ahora)
  const nombrados = new Map<number, Alerta>()
  for (const a of activas) {
    const lista = a.clase === 'equipo' && a.tecnico?.includes(SIN_CORRIENTE) ? a.tecnico.split(SIN_CORRIENTE)[1]!.split(' · ')[0]!.split(', ') : []
    for (const e of entradas) if (e.nombre.split(' y ').some((n) => lista.includes(n))) nombrados.set(e.mppt, a)
  }
  const sinCorriente = entradas.filter((e) => caidos?.mppts.includes(e.mppt) || nombrados.has(e.mppt))
  const delString = sinCorriente.map((e) => nombrados.get(e.mppt)).find((a) => a)
  if (sinCorriente.length) {
    const desde = delString?.desde ?? caidos!.desde
    const sanas = entradas.filter((e) => !sinCorriente.includes(e))
    const visto = caidos ? { valores: caidos.medidas, ts: caidos.ts.toISOString() } : lectura
    const nombre = sinCorriente.map((e) => e.nombre).join(', ')
    const claves = [...sinCorriente, ...sanas].map((e) => `pv.${e.mppt}.corriente`).slice(0, 8)
    casos.push(caso({
      clave: 'string_sin_corriente', alertaId: delString?.id ?? null, gravedad: delString?.gravedad ?? 'aviso',
      titulo: `${nombre} sin corriente`, desde: desde.toISOString(), equipoId: sinCorriente[0]!.panelId,
      string: { mppt: sinCorriente[0]!.mppt, ids: sinCorriente.flatMap((e) => e.ids), nombre },
      pruebas: [
        ...sinCorriente.flatMap((e) => [
          prueba(`pv.${e.mppt}.corriente`, e.iscA === null ? null : { min: null, max: e.iscA, de: 'ficha' }, visto),
          prueba(`pv.${e.mppt}.tension`, e.vocV === null ? null : { min: null, max: e.vocV, de: 'ficha' }, visto),
        ]),
        ...sanas.slice(0, 6).map((e) => prueba(`pv.${e.mppt}.corriente`, null, visto)),
      ],
      grafica: { claves, desde: new Date(desde.getTime() - 6 * 3_600_000).toISOString() },
      perdidaKwh: await perdidoPorStrings(ctx, s.id, sinCorriente, sanas, desde, ahora),
      antes: delString ? await antesDe(delString.codigo, delString.id, (a) => !!a.tecnico?.includes(SIN_CORRIENTE)) : [],
      toca: ['continua'], medir: sinCorriente.flatMap(deString), llevar: llevar('falla_equipo'),
    }))
  }

  // ── Los avisos abiertos ───────────────────────────────────────────────────
  for (const a of activas) {
    const clave = a.clase === 'garantia' ? undefined : CLAVES[a.asunto]
    if (!clave || a.id === delString?.id) continue
    const desde = a.desde
    const grafica = (...claves: string[]) => ({ claves, desde: new Date(desde.getTime() - 6 * 3_600_000).toISOString() })
    const base = { clave, alertaId: a.id, gravedad: a.gravedad, titulo: alertaApi(a, u.rol, momento).titulo, desde: desde.toISOString(), llevar: llevar(a.asunto) }
    const antes = await antesDe(a.codigo, a.id)
    const conBateria = perfil.conBateria
    if (clave === 'sin_red') {
      casos.push(caso({
        ...base, antes, toca: ['alterna'], medir: [await calle()],
        pruebas: [prueba('red.tension'), ...(conBateria ? [prueba('bateria.soc')] : [])],
        grafica: grafica('red.tension', ...(conBateria ? ['bateria.soc', 'carga.potencia'] : ['pv.potencia'])),
        vecinos: campo ? await vecinosDe(ctx, u, s) : null,
      }))
    } else if (clave === 'voltaje_calle') {
      casos.push(caso({
        ...base, antes, toca: ['alterna'], grafica: grafica('red.tension', 'red.frecuencia'),
        medir: [await calle(), medicion('frecuencia', 'Frecuencia de la calle', 'Hz', deVisita('frecuencia'))],
        pruebas: [prueba('red.tension'), prueba('red.frecuencia')],
      }))
    } else if (clave === 'sin_comunicacion') {
      const senal = x.link?.estado?.senal
      casos.push(caso({
        ...base, antes, medir: [],
        pruebas: senal === undefined || senal === null ? [] : [{
          clave: 'monitoreo.senal', etiqueta: 'Señal del Wi-Fi', unidad: 'dBm', valor: medido(senal, 'sin_medida', 0), limite: null,
          ts: x.link?.visto?.toISOString() ?? null,
        }],
      }))
    } else if (clave === 'bateria_caliente') {
      casos.push(caso({
        ...base, antes, equipoId: bateria, toca: ['bateria', 'continua'], grafica: grafica('bateria.temperatura', 'bateria.potencia'),
        pruebas: [prueba('bateria.temperatura', umbral('bateria.temperatura')), prueba('bateria.potencia')],
        medir: [medicion('temperatura_bateria', 'Temperatura de la batería', '°C', deVisita('temp_max_celda'))],
      }))
    } else if (clave === 'inversor_caliente') {
      casos.push(caso({
        ...base, antes, equipoId: inversor, toca: ['continua', 'alterna'], grafica: grafica('inversor.temperatura', 'pv.potencia'),
        pruebas: [prueba('inversor.temperatura', umbral('inversor.temperatura')), prueba('inversor.disipador.temperatura')],
        medir: [medicion('temperatura_inversor', 'Temperatura del inversor', '°C', deVisita('temp_inversor'))],
      }))
    } else if (clave === 'bateria_baja' || clave === 'bateria_sin_lectura') {
      casos.push(caso({
        ...base, antes, equipoId: bateria, toca: ['bateria', 'continua'], grafica: grafica('bateria.soc', 'bateria.potencia'),
        pruebas: [prueba('bateria.soc'), prueba('bateria.tension')],
        medir: [medicion('tension_bateria', 'Tensión en los bornes de la batería', 'V', sinEsperado)],
      }))
    } else {
      // Lo que dice el propio equipo: el código va en el aviso.
      const deBateria = a.clase === 'bateria'
      casos.push(caso({
        ...base, antes, equipoId: deBateria ? bateria : inversor, toca: deBateria ? ['bateria', 'continua'] : ['continua', 'alterna'],
        pruebas: deBateria ? [prueba('bateria.tension'), prueba('bateria.soc')] : [prueba('inversor.temperatura', umbral('inversor.temperatura'))],
        medir: deBateria ? [medicion('tension_bateria', 'Tensión en los bornes de la batería', 'V', sinEsperado)] : [await calle(), ...aislamientos()],
      }))
    }
  }

  // ── Produce menos de lo esperado: la misma cuenta que el componente de salud ──
  const produce = x.salud.componentes.find((c) => c.clave === 'produccion')?.puntaje
  if (!sinCorriente.length && !casos.some((c) => c.clave === 'sin_comunicacion') && typeof produce === 'number' && produce < 75) {
    const dias = await diasComparables(ctx, s, perfil, diaLocal(ahora, s.zonaHoraria))
    if (dias.length) {
      const real = dias.reduce((t, d) => t + d.real, 0), esperado = dias.reduce((t, d) => t + d.esperado, 0)
      const desde = inicioDia(dias[0]!.dia, s.zonaHoraria).toISOString()
      casos.push(caso({
        clave: 'produccion_baja', gravedad: 'info', titulo: 'Produce menos de lo esperado', desde, equipoId: equipoDe('panel'), toca: ['continua'],
        pruebas: [{
          clave: 'energia.frenteEsperado', etiqueta: 'Producido frente a lo esperado', unidad: '%', limite: null, ts: null,
          valor: calculado((real / esperado) * 100, 'sin_datos', 0),
        }],
        grafica: { claves: ['energia.hoy.pv'], desde },
        perdidaKwh: estimado(dias.reduce((t, d) => t + Math.max(0, d.esperado - d.real), 0), 'sin_datos', 1),
        medir: entradas.flatMap((e) => [
          medicion(`corriente:${e.mppt}`, `Corriente, ${e.nombre}`, 'A', deFicha(e.iscA)),
          medicion(`voc:${e.mppt}`, `Tensión en vacío, ${e.nombre}`, 'V', deFicha(e.vocV)),
        ]),
        llevar: llevar(undefined, 'suciedad'),
      }))
    }
  }

  if (s.averia) {
    casos.push(caso({
      clave: 'averiado', gravedad: 'critica', titulo: s.averia.motivo ? `Marcado como averiado: ${s.averia.motivo}` : 'Marcado como averiado',
      desde: s.averia.desde, toca: ['continua', 'alterna'], llevar: llevar(undefined),
    }))
  }

  return casos.sort((a, b) => PESO[a.gravedad] - PESO[b.gravedad] || Number(b.clave === 'averiado') - Number(a.clave === 'averiado') || (b.desde ?? '').localeCompare(a.desde ?? ''))
}

/** Sin mezclar: lo emulado no dice nada de lo real. */
async function delOrigen(ctx: Ctx, sistemaId: string, desde: Date, hasta: Date) {
  const origen = await origenActual(ctx, sistemaId)
  return (await cubosEntre(ctx, sistemaId, desde, hasta)).filter((c) => c.origen === origen)
}

/**
 * Las entradas que llevan al menos media hora de sol sin dar corriente mientras otras sí, y siguen así en lo último que se
 * pudo comparar. Los tramos de noche no dicen nada y se saltan.
 */
async function stringsCaidos(ctx: Ctx, sistemaId: string, entradas: Entrada[], ahora: Date) {
  if (entradas.length < 2) return null
  const mppts = entradas.map((e) => e.mppt)
  const conSol = async (ms: number) => (await delOrigen(ctx, sistemaId, new Date(ahora.getTime() - ms), ahora))
    .filter((c) => mppts.some((m) => (corriente(c.medidas, m) ?? 0) >= 2))
  // Más de un día sin nada que comparar: ya no se sabe cómo está. Y casi siempre no hay ninguna caída: no se mira más atrás.
  const ultimo = (await conSol(DIA)).at(-1)
  if (!ultimo || !muertas(ultimo.medidas, mppts).length) return null
  const semana = await conSol(7 * DIA)
  const caidas: number[] = []
  let desde = ultimo.ts
  for (const m of muertas(ultimo.medidas, mppts)) {
    let n = 0, primero = ultimo.ts
    for (let i = semana.length - 1; i >= 0 && muertas(semana[i]!.medidas, mppts).includes(m); i--) { n++; primero = semana[i]!.ts }
    if (n < 6) continue
    caidas.push(m)
    if (primero < desde) desde = primero
  }
  return caidas.length ? { mppts: caidas, desde, ts: ultimo.ts, medidas: ultimo.medidas as Medidas } : null
}

/** Lo que han dado por panel las sanas (las iguales, si las hay), por los paneles de las caídas. */
async function perdidoPorStrings(ctx: Ctx, sistemaId: string, caidas: Entrada[], sanas: Entrada[], desde: Date, ahora: Date): Promise<Api.Dato> {
  const potencia = (m: Medidas, e: Entrada) => {
    const p = m[`pv.${e.mppt}.potencia`], v = m[`pv.${e.mppt}.tension`], a = m[`pv.${e.mppt}.corriente`]
    return p ?? (v === undefined || a === undefined ? null : v * a)
  }
  const cubos = await delOrigen(ctx, sistemaId, desde, ahora)
  let wh = 0, n = 0
  for (const c of cubos) {
    for (const e of caidas) {
      const iguales = sanas.filter((o) => o.grupo === e.grupo)
      const dadas = (iguales.length ? iguales : sanas).flatMap((o) => { const w = potencia(c.medidas, o); return w === null ? [] : [w / o.paneles] })
      if (!dadas.length || (potencia(c.medidas, e) ?? 0) > 20) continue
      wh += (dadas.reduce((a, b) => a + b, 0) / dadas.length) * e.paneles * (CUBO_MS / 3_600_000)
      n++
    }
  }
  return n ? estimado(redondo(wh / 1000, 2), 'sin_datos', 1) : falta('sin_datos')
}

/** Los tres más cercanos que esa cuenta ve y tienen calle: sirven para saber si el apagón es del sector o de la casa. */
async function vecinosDe(ctx: Ctx, u: Quien, s: Sistema): Promise<NonNullable<Caso['vecinos']>> {
  const cerca = (await sistemasDe(ctx, u)).filter((o) => o.id !== s.id && o.tipo !== 'aislado')
    .map((o) => ({ o, km: distanciaKm(s, o) })).sort((a, b) => a.km - b.km).slice(0, 3)
  const lista = []
  for (const { o, km } of cerca) lista.push({ sistemaId: o.id, nombre: o.nombre, km: redondo(km, 1), calle: (await situacionDe(ctx, o)).calle })
  return lista
}
