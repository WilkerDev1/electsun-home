/**
 * Lo que hay que atender en un sistema, con las lecturas que lo prueban. Sale de los avisos abiertos, de lo medido y de la
 * ficha de sus equipos; lo que hay que medir, de la ficha y de la plantilla de visita. Nada de pasos de trabajo.
 */
import { kmEntre } from '@electsun/agenda'
import { and, desc, eq, isNotNull, ne } from 'drizzle-orm'
import { metricaDe, type Api } from '@electsun/contratos'
import { PLANTILLA } from '@electsun/contratos/visita'
import { alertas, links } from '../bd/esquema.ts'
import { abiertos, alertaApi, episodiosDe, nombresDeInversores, REGLAS, type Alerta, type Momento } from '../alertas.ts'
import type { Ctx } from '../contexto.ts'
import { enElBreaker } from '../dominio/acometida.ts'
import { calculado, estimado, falta, medido, redondo } from '../dominio/dato.ts'
import { CUBO_MS } from '../dominio/energia.ts'
import { entradasDe, GRUPO_SIN_VER, INVERSOR_FLOJO, STRING_FLOJO, type Entrada } from '../dominio/entradas.ts'
import { proponerLlevar } from '../dominio/llevar.ts'
import { diaLocal, inicioDia } from '../dominio/tiempo.ts'
import type { Perfil } from './equipos.ts'
import { delOrigen, stringsCaidos } from './caidos.ts'
import { vatiosDe } from './iguales.ts'
import { plantaDe } from './planta.ts'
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
  apagon: 'sin_red', voltaje_calle: 'voltaje_calle', suelto_de_calle: 'suelto_de_calle', sin_conexion: 'sin_comunicacion', bateria_baja: 'bateria_baja',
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
const SIN_TENSION = new Set(['temperatura_bateria', 'temperatura_inversor', 'alarmas_inversor', 'limites_red'])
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

  // Con varios inversores, lo de cada entrada está en la lectura del suyo, y se dice cuál es.
  const deInversor = new Map(perfil.equipos.filter((e) => e.tipo === 'inversor').length > 1 ? nombresDeInversores(await plantaDe(ctx, s.id)).map((i) => [i.inversorId, i]) : [])
  const suya = (id: string | null) => { const u = id ? lectura?.porInversor?.[id] : lectura; return u?.ts ? { valores: u.valores, ts: u.ts } : null }
  const llamar = (e: Entrada) => { const i = e.inversorId && deInversor.get(e.inversorId); return i ? `${i.nombre} · ${e.nombre}` : e.nombre }
  const deEntrada = (e: Entrada, que: string, limite: Api.Prueba['limite'] = null, de: { valores: Record<string, unknown>; ts: string } | null = suya(e.inversorId)): Api.Prueba => {
    const x = prueba(`pv.${e.mppt}.${que}`, limite, de), i = e.inversorId && deInversor.get(e.inversorId)
    return i ? { ...x, etiqueta: `${x.etiqueta} (${i.nombre})` } : x
  }
  const prueba = (clave: string, limite: Api.Prueba['limite'] = null, de: { valores: Record<string, unknown>; ts: string } | null = lectura): Api.Prueba => {
    const m = metricaDe(clave)!
    const n = /^\w+\.(\d+)\./.exec(clave)?.[1]
    const v = de?.valores[clave]
    return {
      clave, etiqueta: n ? `${m.etiqueta} ${n}` : m.etiqueta, unidad: m.unidad, limite,
      valor: medido(typeof v === 'number' ? v : null, de ? 'sin_medida' : 'sin_datos', m.decimales), ts: de?.ts ?? null,
    }
  }
  /** Qué debe dar el breaker depende del servicio anotado de ese sistema. Sin anotar, se mide y se dice que falta. */
  const calle = (): Api.Medicion[] => {
    const que = 'Tensión en el breaker de entrada'
    return enElBreaker(s.red, (campo) => deVisita(campo).esperado)?.map((m) => medicion(m.id, `${que}, ${m.nombre}`, 'V', { esperado: m.esperado, segun: 'plantilla' }))
      ?? [{ ...medicion('tension_calle', `${que} (falta anotar la red)`, 'V', sinEsperado), falta: 'red' }]
  }
  const aislamientos = (id: string | null = null) => entradas.filter((e) => !id || e.inversorId === id).map((e) => medicion(`aislamiento:${e.sitio}`, `Aislamiento a tierra, ${llamar(e)}`, 'MΩ', deVisita('string_aislamiento')))
  const deString = (e: Entrada) => [
    medicion(`voc:${e.sitio}`, `Tensión en vacío, ${llamar(e)}`, 'V', deFicha(e.vocV)),
    medicion(`aislamiento:${e.sitio}`, `Aislamiento a tierra, ${llamar(e)}`, 'MΩ', deVisita('string_aislamiento')),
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

  const casos: Caso[] = [], puestos = new Map([...deInversor.values()].map((i) => [i.inversorId as string | null, i.puesto]))

  // ── Los strings que no dan corriente: un caso por cada aviso que los nombra ─
  const deStrings = new Set<string>()
  const caidas = new Set<string>()
  const conStrings = activas.filter((a) => a.strings?.length && a.codigo !== GRUPO_SIN_VER && a.codigo !== STRING_FLOJO).sort((a, b) => PESO[a.gravedad] - PESO[b.gravedad])
  // Solo para enseñar lo último que se pudo comparar: que haya caso lo decide el aviso.
  const comparado = conStrings.length && !deInversor.size ? await stringsCaidos(ctx, s.id, entradas.map((e) => e.mppt), ahora) : null
  const nombradas = (a: Alerta) => entradas.filter((e) => a.afectados ? abiertos(a)!.some((x) => x.strings.some((s) => e.ids.includes(s.id))) : e.nombre.split(' y ').some((n) => a.strings!.includes(n)))
  const grupo = activas.find((a) => a.codigo === GRUPO_SIN_VER)
  const sinVer = grupo ? nombradas(grupo) : []
  const sanas = entradas.filter((e) => !sinVer.includes(e) && !conStrings.some((a) => nombradas(a).includes(e)))
  for (const a of conStrings) {
    const sinCorriente = nombradas(a).filter((e) => !caidas.has(e.sitio))
    if (!sinCorriente.length) continue
    deStrings.add(a.id)
    for (const e of sinCorriente) caidas.add(e.sitio)
    const visto = comparado ? { valores: comparado.medidas, ts: comparado.ts.toISOString() } : undefined
    const nombre = sinCorriente.map(llamar).join(', '), juntas = sanas.filter((o) => sinCorriente.some((e) => e.inversorId === o.inversorId))
    const claves = [...sinCorriente, ...juntas].map((e) => `pv.${e.mppt}.corriente`).slice(0, 8)
    casos.push(caso({
      clave: 'string_sin_corriente', alertaId: a.id, gravedad: a.gravedad,
      titulo: alertaApi(a, u.rol, momento).titulo, desde: a.desde.toISOString(), equipoId: sinCorriente[0]!.panelId,
      string: { mppt: sinCorriente[0]!.mppt, ids: sinCorriente.flatMap((e) => e.ids), nombre },
      pruebas: [
        ...sinCorriente.flatMap((e) => [
          deEntrada(e, 'corriente', e.iscA === null ? null : { min: null, max: e.iscA, de: 'ficha' }, visto),
          deEntrada(e, 'tension', e.vocV === null ? null : { min: null, max: e.vocV, de: 'ficha' }, visto),
        ]),
        ...juntas.slice(0, 6).map((e) => deEntrada(e, 'corriente', null, visto)),
      ],
      grafica: { claves, desde: new Date(a.desde.getTime() - 6 * 3_600_000).toISOString() },
      perdidaKwh: await perdidoPorStrings(ctx, s.id, sinCorriente, sanas, a.desde, ahora, puestos),
      antes: await antesDe(a.codigo, a.id, (x) => !!x.strings?.length),
      toca: ['continua'], medir: sinCorriente.flatMap(deString), llevar: llevar('falla_equipo'),
    }))
  }

  // ── Un grupo anotado que nunca se ha visto: no es una falla del equipo, es algo que comprobar ─
  if (grupo && sinVer.length) {
    deStrings.add(grupo.id)
    casos.push(caso({
      clave: 'aviso_equipo', alertaId: grupo.id, gravedad: grupo.gravedad, titulo: alertaApi(grupo, u.rol, momento).titulo, desde: grupo.desde.toISOString(),
      equipoId: sinVer[0]!.panelId, string: { mppt: sinVer[0]!.mppt, ids: sinVer.flatMap((e) => e.ids), nombre: sinVer.map(llamar).join(', ') },
      grupos: { paneles: entradas.reduce((t, e) => t + e.paneles, 0), anotados: entradas.length, vistos: entradas.length - sinVer.length },
      pruebas: [...sinVer.flatMap((e) => [deEntrada(e, 'corriente'), deEntrada(e, 'tension')]), ...sanas.slice(0, 6).map((e) => deEntrada(e, 'corriente'))],
      toca: ['continua'], medir: sinVer.flatMap(deString), llevar: llevar('aviso_equipo'),
    }))
  }

  // ── Con varios inversores, el que da menos que los iguales, entero o alguno de sus strings ─
  for (const a of activas.filter((x) => x.codigo === STRING_FLOJO || x.codigo === INVERSOR_FLOJO)) {
    const E = a.codigo === STRING_FLOJO ? nombradas(a) : [], quienes = abiertos(a) ?? [], junto = sanas.filter((o) => E.some((e) => e.grupo === o.grupo) && !E.includes(o))
    deStrings.add(a.id)
    casos.push(caso({
      clave: 'aviso_equipo', alertaId: a.id, gravedad: a.gravedad, titulo: alertaApi(a, u.rol, momento).titulo, desde: a.desde.toISOString(), equipoId: E[0]?.panelId ?? quienes[0]?.inversorId ?? null,
      ...(E.length && { string: { mppt: E[0]!.mppt, ids: E.flatMap((e) => e.ids), nombre: E.map(llamar).join(', ') } }),
      pruebas: [...E.flatMap((e) => [deEntrada(e, 'potencia'), deEntrada(e, 'tension')]), ...junto.slice(0, 6).map((e) => deEntrada(e, 'potencia'))],
      antes: await antesDe(a.codigo, a.id), toca: ['continua'], medir: E.flatMap(deString), llevar: llevar('aviso_equipo'),
    }))
  }

  // ── Los avisos abiertos ───────────────────────────────────────────────────
  for (const a of activas) {
    const clave = a.clase === 'garantia' ? undefined : CLAVES[a.asunto]
    if (!clave || deStrings.has(a.id)) continue
    const desde = a.desde
    const grafica = (...claves: string[]) => ({ claves, desde: new Date(desde.getTime() - 6 * 3_600_000).toISOString() })
    const base = { clave, alertaId: a.id, gravedad: a.gravedad, titulo: alertaApi(a, u.rol, momento).titulo, desde: desde.toISOString(), llevar: llevar(a.asunto) }
    const antes = await antesDe(a.codigo, a.id), deCual = abiertos(a)?.[0]?.inversorId ?? null
    const conBateria = perfil.conBateria
    if (clave === 'sin_red') {
      casos.push(caso({
        ...base, antes, toca: ['alterna'], medir: calle(),
        pruebas: [prueba('red.tension'), ...(conBateria ? [prueba('bateria.soc')] : [])],
        grafica: grafica('red.tension', ...(conBateria ? ['bateria.soc', 'carga.potencia'] : ['pv.potencia'])),
        vecinos: campo ? await vecinosDe(ctx, u, s) : null,
      }))
    } else if (clave === 'suelto_de_calle') {
      // Solo mirar: no toca nada, así que la ficha no propone cortar.
      casos.push(caso({
        ...base, antes, equipoId: inversor, grafica: grafica('red.tension', 'red.frecuencia', ...(conBateria ? ['bateria.soc'] : [])),
        medir: [
          ...calle(), medicion('frecuencia', 'Frecuencia de la calle', 'Hz', deVisita('frecuencia')),
          medicion('alarmas_inversor', 'Lista de alarmas del inversor', null, sinEsperado), medicion('limites_red', 'Límites de red que tiene puestos', null, sinEsperado),
        ],
        pruebas: [prueba('red.tension'), prueba('red.frecuencia'), ...(conBateria ? [prueba('bateria.soc')] : [])],
      }))
    } else if (clave === 'voltaje_calle' || (clave === 'aviso_equipo' && a.clase === 'red')) {
      casos.push(caso({
        ...base, antes, toca: ['alterna'], grafica: grafica('red.tension', 'red.frecuencia'),
        medir: [...calle(), medicion('frecuencia', 'Frecuencia de la calle', 'Hz', deVisita('frecuencia'))],
        pruebas: [prueba('red.tension'), prueba('red.frecuencia')],
      }))
    } else if (clave === 'sin_comunicacion') {
      const senal = x.link?.estado?.senal
      casos.push(caso({
        ...base, antes, medir: [], ...(deCual && { equipoId: deCual }),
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
        ...base, antes, equipoId: deCual ?? inversor, toca: ['continua', 'alterna'], grafica: grafica('inversor.temperatura', 'pv.potencia'),
        pruebas: [prueba('inversor.temperatura', umbral('inversor.temperatura'), suya(deCual)), prueba('inversor.disipador.temperatura', null, suya(deCual))],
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
        ...base, antes, equipoId: deBateria ? bateria : deCual ?? inversor, toca: deBateria ? ['bateria', 'continua'] : ['continua', 'alterna'],
        pruebas: deBateria ? [prueba('bateria.tension'), prueba('bateria.soc')] : [prueba('inversor.temperatura', umbral('inversor.temperatura'), suya(deCual))],
        medir: deBateria ? [medicion('tension_bateria', 'Tensión en los bornes de la batería', 'V', sinEsperado)] : [...calle(), ...aislamientos(deCual)],
      }))
    }
  }

  // ── Produce menos de lo esperado: la misma cuenta que el componente de salud ──
  const produce = x.salud.componentes.find((c) => c.clave === 'produccion')?.puntaje
  if (!caidas.size && !casos.some((c) => c.clave === 'sin_comunicacion') && typeof produce === 'number' && produce < 75) {
    const { dias } = await diasComparables(ctx, s, perfil, diaLocal(ahora, s.zonaHoraria))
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
          medicion(`corriente:${e.sitio}`, `Corriente, ${llamar(e)}`, 'A', deFicha(e.iscA)),
          medicion(`voc:${e.sitio}`, `Tensión en vacío, ${llamar(e)}`, 'V', deFicha(e.vocV)),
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

/** Lo que han dado por vatio instalado las sanas (las iguales, si las hay), por los vatios de las caídas: no todas llevan el mismo panel. */
async function perdidoPorStrings(ctx: Ctx, sistemaId: string, caidas: Entrada[], sanas: Entrada[], desde: Date, ahora: Date, puestos: Map<string | null, string>): Promise<Api.Dato> {
  // Con varios inversores, cada entrada en los tramos del suyo, a la misma hora.
  const de = new Map<string | null, Map<number, Medidas>>()
  for (const id of new Set([...caidas, ...sanas].map((e) => e.inversorId))) de.set(id, new Map((await delOrigen(ctx, sistemaId, desde, ahora, puestos.get(id))).map((c) => [c.ts.getTime(), c.medidas])))
  const cubos = [...new Set([...de.values()].flatMap((m) => [...m.keys()]))], potencia = (t: number, e: Entrada) => { const m = de.get(e.inversorId)!.get(t); return m ? vatiosDe(m, e.mppt) : null }
  let wh = 0, n = 0
  for (const c of cubos) {
    for (const e of caidas) {
      const iguales = sanas.filter((o) => o.grupo === e.grupo)
      const dadas = (iguales.length ? iguales : sanas).filter((o) => o.wp).flatMap((o) => { const w = potencia(c, o); return w === null ? [] : [w / o.wp] })
      if (!dadas.length || (potencia(c, e) ?? 0) > 20 || (e.inversorId && potencia(c, e) === null)) continue
      wh += (dadas.reduce((a, b) => a + b, 0) / dadas.length) * e.wp * (CUBO_MS / 3_600_000)
      n++
    }
  }
  return n ? estimado(redondo(wh / 1000, 2), 'sin_datos', 1) : falta('sin_datos')
}

/** Los tres más cercanos que esa cuenta ve y tienen calle: sirven para saber si el apagón es del sector o de la casa. */
async function vecinosDe(ctx: Ctx, u: Quien, s: Sistema): Promise<NonNullable<Caso['vecinos']>> {
  const cerca = (await sistemasDe(ctx, u)).filter((o) => o.id !== s.id && o.tipo !== 'aislado')
    .map((o) => ({ o, km: kmEntre(s, o) })).sort((a, b) => a.km - b.km).slice(0, 3)
  const lista = []
  for (const { o, km } of cerca) lista.push({ sistemaId: o.id, nombre: o.nombre, km: redondo(km, 1), calle: (await situacionDe(ctx, o)).calle })
  return lista
}
