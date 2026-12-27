/** La ficha de un equipo: sus lecturas de ahora junto a lo que aguanta, su imagen y lo que le ha pasado. */
import { readFileSync } from 'node:fs'
import { and, desc, eq } from 'drizzle-orm'
import { conHora } from './agenda.ts'
import type { EquipoCatalogo } from '@electsun/catalogo'
import { metricaDe, type Api } from '@electsun/contratos'
import { equipos, hallazgos, solicitudes, visitas } from '../bd/esquema.ts'
import { REGLAS } from '../alertas.ts'
import type { Ctx } from '../contexto.ts'
import { medido, redondo } from '../dominio/dato.ts'
import { diaLocal } from '../dominio/tiempo.ts'
import type { Sistema } from './analisis.ts'
import { equipoApi, instalado, armarPerfil, inversoresDe, type Equipo, type Perfil } from './equipos.ts'
import { lecturaDe, lecturaPara } from './vivo.ts'

type Limite = Api.LecturaEquipo['limite']
const de = (min: number | null, max: number | null, fuente: 'ficha' | 'seguridad' = 'ficha'): Limite =>
  min === null && max === null ? null : { min, max, de: fuente }
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
const por = (x: unknown, k: number) => { const n = num(x); return n === null ? null : redondo(n * k) }
const seguro = (clave: string) => REGLAS.find((r) => r.clave === clave)?.abre ?? null

/** `120-500V` → [120, 500]. */
const rango = (texto: unknown): [number | null, number | null] => {
  const m = typeof texto === 'string' ? texto.match(/(\d+(?:\.\d+)?)\s*[-–~]\s*(\d+(?:\.\d+)?)/) : null
  return m ? [Number(m[1]), Number(m[2])] : [null, null]
}

interface Pedida { clave: string; etiqueta: string; grupo?: string; limite?: Limite }

/** Los amperios que admite cada entrada de paneles, en su orden. */
const corrientesDe = (f: EquipoCatalogo): number[] | null =>
  f.maxPvCurrentsA ?? (f.maxPvCurrentPerMpptA !== undefined && f.mpptCount ? Array<number>(f.mpptCount).fill(f.maxPvCurrentPerMpptA) : null)

/** Qué lecturas son de cada equipo, con su límite. */
function pedidas(e: Equipo, p: Perfil): Pedida[] {
  const f = e.ficha
  const una = (clave: string, limite: Limite = null, grupo?: string): Pedida => {
    const m = metricaDe(clave)!
    return { clave, etiqueta: m.etiqueta, limite, grupo }
  }
  if (e.tipo === 'inversor') {
    const [mpptMin, mpptMax] = rango(f?.voltageMPPT)
    const mppts = [...new Set(p.strings.map((s) => s.mppt))]
    const porMppt = mppts.flatMap((m) => {
      const grupo = p.strings.filter((s) => s.mppt === m).map((s) => s.nombre).join(' y ')
      return [
        una(`pv.${m}.tension`, de(mpptMin, mpptMax), grupo),
        una(`pv.${m}.corriente`, de(null, num(f && corrientesDe(f)?.[m - 1])), grupo),
        una(`pv.${m}.potencia`, de(null, por(f?.maxPvPowerPerMpptKW, 1000)), grupo),
      ]
    })
    return [
      una('pv.potencia', de(null, por(f?.maxPvPowerKW, 1000))),
      una('inversor.potencia', de(null, por(f?.powerKW, 1000))),
      una('inversor.temperatura', de(null, seguro('inversor.temperatura'), 'seguridad')),
      una('inversor.disipador.temperatura'),
      una('inversor.bus.tension'),
      una('red.tension'),
      una('red.frecuencia'),
      una('respaldo.potencia', de(null, por(f?.powerKW, 1000))),
      una('respaldo.tension'),
      ...porMppt,
    ]
  }
  if (e.tipo === 'bateria') {
    const carga = por(f?.maxChargeCurrentA, e.cantidad), descarga = por(f?.maxDischargeCurrentA, e.cantidad)
    return [
      una('bateria.soc', de(0, 100)),
      una('bateria.soh'),
      una('bateria.potencia'),
      una('bateria.tension'),
      una('bateria.corriente', de(carga === null ? null : -carga, descarga)),
      una('bateria.temperatura', de(null, seguro('bateria.temperatura'), 'seguridad')),
      una('bateria.ciclos', de(null, num(f?.cycles))),
      una('bateria.celda.max'),
      una('bateria.celda.min'),
    ]
  }
  if (e.tipo === 'panel') {
    // El inversor mide por entrada: si dos strings comparten una, se ve la suma.
    return p.strings.filter((s) => s.panelId === e.id).flatMap((s) => {
      const solo = p.strings.filter((x) => x.mppt === s.mppt).length === 1
      const grupo = solo ? s.nombre : `${s.nombre} (con otro en la misma entrada)`
      return [
        una(`pv.${s.mppt}.tension`, de(null, por(f?.voc, s.enSerie)), grupo),
        una(`pv.${s.mppt}.corriente`, de(null, solo ? num(f?.isc) : null), grupo),
        una(`pv.${s.mppt}.potencia`, de(null, solo && s.wp ? s.wp : null), grupo),
      ]
    })
  }
  return []
}

/** Lo que aguanta cada medida del sistema. Si dos equipos lo dicen (una entrada y sus paneles), manda el inversor. */
export function limitesDe(p: Perfil): Map<string, NonNullable<Limite>> {
  const x = new Map<string, NonNullable<Limite>>()
  const orden = ['inversor', 'bateria', 'panel']
  for (const e of p.equipos.filter((y) => orden.includes(y.tipo)).sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo))) {
    for (const { clave, limite } of pedidas(e, p)) if (limite && !x.has(clave)) x.set(clave, limite)
  }
  return x
}

/** La pieza del juego de imágenes que le toca. */
/** El mapa de catálogo a imagen que acompaña al juego de equipos. Si aún no está, se cae a la genérica de su tipo. */
let manifiesto: Record<string, { pieza?: string }> | undefined
function porCatalogo() {
  if (manifiesto) return manifiesto
  try {
    const leido = JSON.parse(readFileSync(new URL('../../../../packages/escenas/salida/equipos/equipos.json', import.meta.url), 'utf8')) as { porCatalogo?: typeof manifiesto }
    return (manifiesto = leido.porCatalogo ?? {})
  } catch { return {} }
}

export function imagenDe(e: Equipo): string | null {
  const suya = e.catalogoId ? porCatalogo()[e.catalogoId]?.pieza : undefined
  if (suya) return suya
  const categoria = (e.ficha?.category ?? '').toLowerCase()
  if (e.tipo === 'inversor') return e.ficha?.inverterType === 'hibrido' || categoria.includes('híbrido') ? 'inversor-hibrido' : null
  if (e.tipo === 'bateria') return 'bateria-pared'
  if (e.tipo === 'panel') return categoria.includes('bifacial') ? 'panel-bifacial' : 'panel-monofacial'
  return e.tipo === 'monitoreo' ? 'electsun-link' : null
}

async function historialDe(ctx: Ctx, s: Sistema, e: Equipo, rol: Api.Rol): Promise<Api.EquipoDetalle['historial']> {
  const dia = (t: Date) => diaLocal(t, s.zonaHoraria)
  const suyas = await conHora(ctx, await ctx.bd.select().from(visitas).where(eq(visitas.sistemaId, s.id)))
  // El cliente solo sabe de lo que ya se cerró y se le publicó.
  const vistas = suyas.filter((v) => (rol === 'cliente' ? v.estado === 'cerrada' : v.estado !== 'cancelada'))
  const filas: Api.EquipoDetalle['historial'] = e.instalado ? [{ fecha: e.instalado, tipo: 'instalacion', titulo: 'Instalado', visitaId: null }] : []
  for (const v of vistas) {
    for (const c of v.cambios) if (c.equipoId === e.id) filas.push({ fecha: dia(v.cerrada ?? v.programada), tipo: 'visita', titulo: c.descripcion, visitaId: v.id })
  }
  const encontrados = await ctx.bd.select({ titulo: hallazgos.titulo, estado: hallazgos.estado, visitaId: hallazgos.visitaId }).from(hallazgos).where(eq(hallazgos.equipoId, e.id))
  for (const h of encontrados) {
    const v = vistas.find((x) => x.id === h.visitaId)
    if (v && !(rol === 'cliente' && h.estado === 'descartado')) filas.push({ fecha: dia(v.cerrada ?? v.programada), tipo: 'hallazgo', titulo: h.titulo, visitaId: v.id })
  }
  const pedidos = await ctx.bd.select().from(solicitudes).where(and(eq(solicitudes.sistemaId, s.id), eq(solicitudes.equipoId, e.id))).orderBy(desc(solicitudes.creada))
  for (const x of pedidos) filas.push({ fecha: dia(x.creada), tipo: 'solicitud', titulo: x.detalle || 'Solicitud de servicio', visitaId: x.visitaId && vistas.some((v) => v.id === x.visitaId) ? x.visitaId : null })
  return filas.sort((a, b) => b.fecha.localeCompare(a.fecha))
}

/** Lo del fabricante en números, para quien tiene que hacer cuentas con ello. */
export function tecnicaDe(e: Equipo): Api.Tecnica | null {
  const f = e.ficha
  if (e.tipo === 'panel') return { tipo: 'panel', potenciaW: num(f?.powerW), vocV: num(f?.voc), iscA: num(f?.isc), vmpV: num(f?.vmp), impA: num(f?.imp) }
  if (e.tipo === 'inversor') {
    const [mpptMinV, mpptMaxV] = rango(f?.voltageMPPT), corrientes = f ? corrientesDe(f) : null
    return { tipo: 'inversor', potenciaKw: num(f?.powerKW), mpptMinV, mpptMaxV, entradas: num(f?.mpptCount), tensionMaxV: num(f?.voc), corrientePorEntradaA: corrientes?.every((x) => x === corrientes[0]) ? corrientes[0]! : null, corrientesPorEntradaA: corrientes }
  }
  if (e.tipo === 'bateria') return { tipo: 'bateria', capacidadKwh: num(f?.capacityKWh), tensionV: num(f?.voltageV), corrienteMaxA: num(f?.maxDischargeCurrentA) ?? num(f?.maxChargeCurrentA) }
  return null
}

const variosPuestos = (p: Perfil) => inversoresDe(p).filter((x) => !x.retirado).length > 1
/** Con varios inversores, lo que lee cada uno es suyo. Nulo: de ese no se ha leído nada. */
const deInversor = (l: Api.Lectura | null, id: string | null): Api.Lectura | null => {
  const suya = id === null ? undefined : l?.porInversor?.[id]
  return l && suya?.ts ? { ts: suya.ts, origen: l.origen, valores: suya.valores, fallidas: suya.fallidas, antigua: suya.antigua } : null
}
/** La lectura de donde sale lo de ese equipo: la de su inversor, o la de la planta. */
const lecturaSuya = (e: Equipo, p: Perfil, l: Api.Lectura | null): Api.Lectura | null => (e.tipo === 'inversor' && variosPuestos(p) ? deInversor(l, e.id) : l)

/**
 * Las lecturas de un equipo junto a lo que aguanta. `lectura`: la que esa cuenta puede ver. Con varios inversores, la entrada 1
 * de cada uno es otra: las de los paneles, que pueden ser cientos, solo con `porString`.
 */
export function lecturasDe(e: Equipo, todo: Perfil, l: Api.Lectura | null, rol: Api.Rol, porString = false): Api.LecturaEquipo[] {
  if (variosPuestos(todo) && e.tipo === 'panel') {
    if (!porString) return []
    return [null, ...inversoresDe(todo).map((i) => i.id)].flatMap((id) => {
      const strings = todo.strings.filter((s) => s.inversorId === id)
      return strings.length ? lasSuyas(e, { ...todo, strings }, deInversor(l, id), rol) : []
    })
  }
  return lasSuyas(e, variosPuestos(todo) ? { ...todo, strings: todo.strings.filter((s) => s.inversorId === e.id) } : todo, lecturaSuya(e, todo, l), rol)
}

function lasSuyas(e: Equipo, p: Perfil, lectura: Api.Lectura | null, rol: Api.Rol): Api.LecturaEquipo[] {
  return pedidas(e, p).filter((x) => rol !== 'cliente' || metricaDe(x.clave)!.cliente).map((x): Api.LecturaEquipo => {
    const v = num(lectura?.valores[x.clave])
    const m = metricaDe(x.clave)!
    const max = x.limite?.max ?? null
    return {
      clave: x.clave, etiqueta: x.etiqueta, unidad: m.unidad, grupo: x.grupo ?? null,
      valor: medido(v, lectura ? 'sin_medida' : 'sin_datos', m.decimales),
      limite: x.limite ?? null,
      uso: v === null || max === null || max <= 0 ? null : redondo(Math.abs(v) / max, 3),
    }
  })
}

export async function fichaEquipo(ctx: Ctx, s: Sistema, id: string, rol: Api.Rol): Promise<Api.EquipoDetalle> {
  const filas = await instalado(ctx, s.id)
  // Un equipo retirado conserva su ficha y su historial, sin lecturas.
  const fuera = filas.equipos.some((x) => x.id === id) ? undefined : (await ctx.bd.select().from(equipos).where(eq(equipos.id, id)))[0]
  const p = armarPerfil(fuera ? { equipos: [...filas.equipos, fuera], strings: filas.strings } : filas)
  const e = p.equipos.find((x) => x.id === id)!
  const cruda = fuera ? null : await lecturaDe(ctx, s.id)
  const visible = cruda && lecturaPara(cruda, rol), lectura = lecturaSuya(e, p, visible)
  return {
    sistemaId: s.id,
    equipo: equipoApi(e, rol, diaLocal(ctx.ahora(), s.zonaHoraria)),
    imagen: imagenDe(e),
    ts: lectura?.ts ?? null,
    antigua: lectura?.antigua ?? false,
    lecturas: lecturasDe(e, p, visible, rol, true),
    historial: await historialDe(ctx, s, e, rol),
  }
}
