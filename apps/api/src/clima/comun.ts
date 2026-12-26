/**
 * El clima de una zona, venga de donde venga. Cada fuente entrega tramos con lo que ella sabe; la irradiancia, que
 * ninguna mide, se estima aquí con la posición del sol y las nubes.
 */
import type { Api } from '@electsun/contratos'
import { bajoNubes, irradianciaClara, posicionSol, salidaYPuesta } from '@electsun/sol'
import { diaLocal, horaDelDia, inicioDia, sumarDias } from '../dominio/tiempo.ts'

const HORA = 3_600_000

/** La casilla de una décima de grado, unos 11 km: es lo único de un sistema que sale del servidor. */
export interface Zona { latitud: number; longitud: number }
export const zonaDe = (latitud: number, longitud: number): Zona => ({ latitud: Math.round(latitud * 10) / 10, longitud: Math.round(longitud * 10) / 10 })

export interface Tiempo {
  condicion: Api.Condicion | null
  temperaturaC: number | null
  sensacionC: number | null
  humedadPct: number | null
  vientoKmh: number | null
  vientoDesdeGrados: number | null
  nubes: number | null
  lluviaMm: number | null
  uvDespejado: number | null
}
export interface Tramo extends Tiempo { ts: number; /** Cuántas horas cubre. */ horas: number }

export interface DatosClima {
  fuente: Api.FuenteDeClima
  /** Cuándo llegó de la fuente. Nulo: nunca. */
  obtenido: number | null
  atrasado: boolean
  atribucion: string | null
  tramos: Tramo[]
}

export interface Lugar {
  zona: Zona
  /** La planta del emulador que hace de este sistema, si la hay; si no, se simula por zona. */
  planta: { nombre: string | null; semilla: number }
}

export interface FuenteClima {
  nombre: Api.FuenteDeClima
  /** Lo que sabe de [desde, hasta). Lo que no sabe, falta: no se rellena. */
  tramos(lugar: Lugar, desde: number, hasta: number): Promise<DatosClima>
}

const r = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d

/** Sensación (Steadman, la que usa el servicio meteorológico australiano): humedad y viento sobre la temperatura. */
export function sensacion(temperatura: number, humedad: number, vientoMs: number): number {
  const vapor = (humedad / 100) * 6.105 * Math.exp((17.27 * temperatura) / (237.7 + temperatura))
  return r(temperatura + 0.33 * vapor - 0.7 * vientoMs - 4)
}

export function condicionDe(nubes: number, lluviaPorHora: number): Api.Condicion {
  if (lluviaPorHora >= 2.5) return 'lluvia'
  if (lluviaPorHora >= 0.2) return 'llovizna'
  return nubes < 0.15 ? 'despejado' : nubes < 0.4 ? 'poco_nublado' : nubes < 0.75 ? 'parcialmente_nublado' : 'nublado'
}

/** W/m² en horizontal, media del tramo. Sin nubes conocidas no se estima. */
export function irradiancia(t: Pick<Tramo, 'ts' | 'horas' | 'nubes'>, zona: Zona): number | null {
  if (t.nubes === null) return null
  let suma = 0
  for (let h = 0; h < t.horas; h++) suma += bajoNubes(irradianciaClara(posicionSol(t.ts + (h + 0.5) * HORA, zona.latitud, zona.longitud)), t.nubes)
  return Math.round(suma / t.horas)
}

export const horaApi = (t: Tramo, zona: Zona): Api.HoraClima => ({
  ts: new Date(t.ts).toISOString(), horas: t.horas, condicion: t.condicion, temperaturaC: t.temperaturaC, sensacionC: t.sensacionC,
  humedadPct: t.humedadPct, vientoKmh: t.vientoKmh, vientoDesdeGrados: t.vientoDesdeGrados, nubes: t.nubes, lluviaMm: t.lluviaMm,
  uvDespejado: t.uvDespejado, irradianciaEstimadaWm2: irradiancia(t, zona),
})

const LLUVIAS: Api.Condicion[] = ['tormenta', 'aguaceros', 'lluvia', 'llovizna']

/** Los días, a partir de los tramos que se tengan de cada uno. */
export function diasDe(tramos: Tramo[], zona: Zona, zonaHoraria: string, fechas: string[]): Api.DiaClima[] {
  return fechas.flatMap((fecha) => {
    const inicio = inicioDia(fecha, zonaHoraria).getTime(), fin = inicioDia(sumarDias(fecha, 1), zonaHoraria).getTime()
    // Un tramo de seis horas puede caer a caballo: cuenta en el día donde está su mitad.
    const suyos = tramos.filter((t) => { const m = t.ts + (t.horas * HORA) / 2; return m >= inicio && m < fin })
    if (!suyos.length) return []
    const de = (k: keyof Tiempo) => suyos.map((t) => t[k]).filter((v): v is number => typeof v === 'number')
    const media = (k: keyof Tiempo) => {
      const v = suyos.flatMap((t) => (typeof t[k] === 'number' ? [{ x: t[k] as number, h: t.horas }] : []))
      return v.length ? v.reduce((s, a) => s + a.x * a.h, 0) / v.reduce((s, a) => s + a.h, 0) : null
    }
    const min = (v: number[]) => (v.length ? Math.min(...v) : null)
    const max = (v: number[]) => (v.length ? Math.max(...v) : null)
    const horas = suyos.reduce((s, t) => s + t.horas, 0)
    const completo = horas >= 23
    const lluvia = de('lluviaMm')
    const total = lluvia.length ? r(lluvia.reduce((a, b) => a + b, 0)) : null
    const irradiancias = suyos.flatMap((t) => { const w = irradiancia(t, zona); return w === null ? [] : [(w * t.horas) / 1000] })
    // La condición del día es la de las horas en que se mira el cielo.
    const deDia = suyos.filter((t) => { const h = horaDelDia(new Date(t.ts + (t.horas * HORA) / 2), zonaHoraria); return h >= 7 && h < 19 })
    const veces = new Map<Api.Condicion, number>()
    for (const t of deDia.length ? deDia : suyos) if (t.condicion) veces.set(t.condicion, (veces.get(t.condicion) ?? 0) + t.horas)
    const orden = [...veces].sort((a, b) => b[1] - a[1])
    const conAgua = (total ?? 0) >= 2 ? orden.find(([c]) => LLUVIAS.includes(c)) : undefined
    const sol = salidaYPuesta(inicio, zona.latitud, zona.longitud)
    const humedad = media('humedadPct'), nubes = media('nubes')
    return [{
      fecha, condicion: (conAgua ?? orden[0])?.[0] ?? null,
      temperaturaMinC: min(de('temperaturaC')), temperaturaMaxC: max(de('temperaturaC')), sensacionMaxC: max(de('sensacionC')),
      humedadPct: humedad === null ? null : Math.round(humedad), vientoMaxKmh: max(de('vientoKmh')), nubes: nubes === null ? null : r(nubes, 2),
      lluviaMm: total, uvMaxDespejado: max(de('uvDespejado')),
      irradiacionEstimadaKwhM2: irradiancias.length ? r(irradiancias.reduce((a, b) => a + b, 0), 2) : null,
      sale: sol.sale === null ? null : new Date(sol.sale).toISOString(), pone: sol.pone === null ? null : new Date(sol.pone).toISOString(),
      completo,
    }]
  })
}

/** Hoy y los `n - 1` siguientes, en la zona del sistema. */
export const fechasDesde = (ahora: number, zonaHoraria: string, n: number) => {
  const hoy = diaLocal(new Date(ahora), zonaHoraria)
  return Array.from({ length: n }, (_, i) => sumarDias(hoy, i))
}
