/** Un día de la API (tramos de 5 minutos, en W) → el día de las pantallas (tramos de 10, en kW). Puro. */
import type { Api } from '@electsun/contratos'
import { irradianciaClara, posicionSol } from '@electsun/sol'
import { N, ponerViva, type Contador, type Curva, type Dia, type Van, type VanAhora } from '../../../datos/modelo.ts'
import { diaDe, medianoche } from './tiempo.ts'

const nada = (): Curva => Array<number | null>(N).fill(null)
export const diaVacio = (): Dia => ({ pv: nada(), casa: nada(), bateria: nada(), calle: nada(), soc: nada(), esperado: nada(), margen: nada(), sinLuz: Array<boolean>(N).fill(false) })
export const kw = (w: number | null | undefined) => (w === null || w === undefined ? null : w / 1000)
export const valor = (d: Api.Dato | null | undefined) => d?.valor ?? null
/** Lo que suman los inversores que sí se saben, en la unidad de la pantalla. */
export const vanDe = (q: Api.Van | null | undefined, k = 1): Van | null => (q ? { v: q.valor * k, leidos: q.leidos, de: q.de } : null)
export const vanDato = (d: Api.Dato | null | undefined, k = 1): Van | null => (d && d.valor === null ? vanDe(d.van, k) : null)

/** El tramo `i` es la media de lo leído de cinco minutos antes a cinco después de `i · 10 min`. */
export function aTramos<T extends { ts: string }>(P: readonly T[], inicio: number, de: (p: T) => number | null, k = 1): Curva {
  const s = new Float64Array(N), n = new Uint8Array(N)
  for (const p of P) { const v = de(p); if (v === null) continue; const i = Math.floor((Date.parse(p.ts) - inicio) / 3e5 + 1e-6), j = Math.ceil(i / 2); if (j >= 0 && j < N) { s[j]! += v; n[j]!++ } }
  return Array.from({ length: N }, (_, i) => (n[i] ? (s[i]! / n[i]!) * k : null))
}
export const contadorDe = (h: Api.Historia): Contador => { const t = h.totales, o = h.origenConsumo; return { sol: t.pv, ...(t.van?.pv && { vanSol: vanDe(t.van.pv) }), casa: t.carga, entregada: t.exportada, comprada: t.importada, carga: t.cargaBateria, descarga: t.descargaBateria, casaMedida: t.cargaCalculada === false, independencia: t.autonomia, solABateria: h.destinoSolar?.bateria ?? null, reparto: h.repartoEnergia && !h.repartoEnergia.diasFuera ? h.repartoEnergia : null, origen: o ?? null } }

/** Lo que se espera de los paneles hoy: el pronóstico hora a hora o, sin él, un día normal con la forma de un cielo limpio. */
export function esperadoDe(fecha: string, zona: string, lat: number, lon: number, p: Api.Pronostico | undefined, diaKwh: number | null, deVerdad: boolean): { esperado: Curva; margen: Curva; /** Sin pronóstico: es un día normal de la época. */ normal?: true } {
  const ini = medianoche(diaDe(fecha), zona), esperado = nada(), margen = nada()
  // El clima inventado del emulador no se pone junto a lecturas de verdad.
  const H = p && !p.motivo && !(deVerdad && p.fuente === 'emulador') ? p.horas.map((x) => ({ h: (Date.parse(x.ts) - ini) / 36e5 + 0.5, v: x.kwh, m: x.alto !== null && x.bajo !== null ? (x.alto - x.bajo) / 2 : null })).filter((x): x is { h: number; v: number; m: number | null } => x.v !== null && x.h > 0 && x.h < 24) : []
  if (H.length > 6) {
    // Entre dos horas que no son seguidas no se inventa una recta: a un sistema dado de alta por la tarde le falta el clima de la mañana.
    for (let i = 0; i < N; i++) { const h = i / 6, b = H.findIndex((x) => x.h >= h), B = H[b === -1 ? H.length - 1 : b]!, A = H[Math.max(0, (b === -1 ? H.length : b) - 1)]!, hueco = B.h - A.h > 1.01, f = B.h === A.h ? 0 : Math.min(1, Math.max(0, (h - A.h) / (B.h - A.h))); if (hueco) continue; esperado[i] = Math.max(0, A.v + (B.v - A.v) * f); margen[i] = A.m === null || B.m === null ? null : A.m + (B.m - A.m) * f }
    return { esperado, margen }
  }
  if (diaKwh === null) return { esperado, margen }
  const g = Array.from({ length: N }, (_, i) => irradianciaClara(posicionSol(ini + i * 6e5, lat, lon), 180, 12)), t = g.reduce((a, x) => a + x, 0) / 6
  if (t > 0) for (let i = 0; i < N; i++) { esperado[i] = (g[i]! * diaKwh) / t; margen[i] = esperado[i]! * 0.2 }
  return { esperado, margen, normal: true }
}
export interface Ahora { h: number; pv: number | null; casa: number | null; bateria: number | null; calle: number | null; soc: number | null; van?: VanAhora | null }
/** Lo que no se puede dar porque falta lo de algún inversor. De la casa no hay ni lo que suman los demás. */
export function vanDeLectura(l: Api.Lectura): VanAhora | null {
  const A = l.ausentes, n = l.inversores; if (!A || !n) return null
  const de = (k: string, f = 1e-3): Van | undefined => { const q = A[k]; return q?.porque !== 'faltan_inversores' ? undefined : vanDe(q.van, f) ?? { v: null, ...n } }, r = { pv: de('pv.potencia'), bateria: de('bateria.potencia'), casa: de('carga.potencia') }
  return r.pv || r.bateria || r.casa ? r : null
}
export const ahoraDe = (l: Api.Lectura, h: number): Ahora => { const v = (k: string) => { const x = l.valores[k]; return typeof x === 'number' ? x : null }; return { h, pv: kw(v('pv.potencia')), casa: kw(v('carga.potencia')), bateria: kw(v('bateria.potencia')), calle: kw(v('red.potencia')), soc: v('bateria.soc'), van: vanDeLectura(l) } }

/** `viva`: la última lectura, si es de este momento. Después de ella no hay nada medido. */
export function diaDeHistoria(h: Api.Historia | undefined, fecha: string, zona: string, e: { esperado: Curva; margen: Curva; normal?: true } | null, viva: Ahora | null): Dia {
  const d = diaVacio(), ini = medianoche(diaDe(fecha), zona)
  if (e) { d.esperado = e.esperado; d.margen = e.margen; if (e.normal) d.normal = true }
  if (h) {
    const P = h.puntos, c = (f: (p: Api.Punto) => number | null, k = 1) => aTramos(P, ini, f, k)
    d.pv = c((p) => p.pv, 1e-3); d.casa = c((p) => p.carga, 1e-3); d.bateria = c((p) => p.bateria, 1e-3); d.calle = c((p) => p.red, 1e-3); d.soc = c((p) => p.soc)
    d.sinLuz = c((p) => (p.sinLuzMin === null ? null : p.sinLuzMin >= 3 ? 1 : 0)).map((x) => (x ?? 0) >= 0.5)
    d.contador = contadorDe(h)
    if (P.some((p) => p.van)) { const V = (k: 'pv' | 'bateria') => { const v = c((p) => p.van?.[k]?.valor ?? null, 1e-3), l = c((p) => p.van?.[k]?.leidos ?? null), de = c((p) => p.van?.[k]?.de ?? null); return v.map((x, i): Van | null => (x === null || d[k][i] !== null ? null : { v: x, leidos: Math.round(l[i]!), de: Math.round(de[i]!) })) }; d.van = { pv: V('pv'), bateria: V('bateria'), ahora: null } }
  }
  if (viva) {
    const j = Math.min(N - 1, Math.ceil(viva.h * 6)), i = Math.floor(viva.h * 6)
    for (const k of ['pv', 'casa', 'bateria', 'calle', 'soc'] as const) {
      const c = d[k], v = viva[k]
      for (let q = j + 1; q < N; q++) c[q] = null
      // El tramo que acaba de cerrarse aún no ha llegado en la historia: vale la lectura de ahora, a menos de diez minutos.
      if (c[i] === null && i > 0 && c[i - 1] !== null && !(k !== 'calle' && k !== 'soc' && viva.van?.[k])) c[i] = v
      c[j] = v; ponerViva(c, viva.h, v)
    }
    if (viva.van) { d.van ??= { pv: Array(N).fill(null), bateria: Array(N).fill(null), ahora: null }; d.van.ahora = { h: viva.h, ...viva.van }; for (const k of ['pv', 'bateria'] as const) d.van[k][j] = viva.van[k] ?? null }
    if (d.van) for (const k of ['pv', 'bateria'] as const) for (let q = j + 1; q < N; q++) d.van[k][q] = null
    d.hasta = Math.round(viva.h * 6)
  }
  return d
}
/** Una curva horaria en W (el centro de cada hora) → tramos de 10 minutos en kW. Un hueco se queda en hueco. */
export function deHoras(H: { h: number; w: number | null }[], hasta: number): Curva {
  const r = nada(), P = H.filter((x) => x.h > -1 && x.h < 25).sort((a, b) => a.h - b.h)
  for (let i = 0; i <= Math.min(N - 1, hasta); i++) {
    const h = i / 6, b = P.findIndex((x) => x.h >= h), B = b === -1 ? undefined : P[b], A = b === -1 ? P.at(-1) : P[b - 1]
    if (A && B && B.h - A.h < 1.5 && A.w !== null && B.w !== null) r[i] = (A.w + ((B.w - A.w) * (h - A.h)) / (B.h - A.h)) / 1000
    else { const C = [A, B].filter((x) => x && Math.abs(x.h - h) <= 0.51 && x.w !== null)[0]; if (C) r[i] = C.w! / 1000 }
  }
  return r
}
