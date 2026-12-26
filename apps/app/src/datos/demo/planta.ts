import type { Api } from '@electsun/contratos'
import { alturaEn, type Jornada, type Lugar } from '@/reloj/sol'
import { dePunto, situar, type Medida } from './situacion'

/** Un día de una casa inventada, para poder diseñar sin servidor. No es el emulador: solo da cifras que cuadran entre sí. */
export interface Planta { tipo: Api.TipoSistema; kwp: number; inversorKw: number; bateriaKwh: number; base: number; aires: number; semilla: number; /** Planta eléctrica conectada al inversor. */ generador?: boolean }
export interface Dia { puntos: Api.Punto[]; /** 0 despejado, 1 cubierto, en cada punto. */ nubes: number[]; totales: Api.Historia['totales']; origen: NonNullable<Api.Historia['origenConsumo']> }

const PASO = 5

/** De dónde salió lo que gastó la casa: sol, batería y calle, en ese orden. La misma regla que `repartir` en el servidor; una prueba las compara. */
export function repartir(c: { pv: number | null; carga: number | null; red: number | null; bateria: number | null }): Api.Punto['origen'] {
  if (c.carga === null || (c.red === null && c.bateria === null)) return null
  const carga = Math.max(0, c.carga), hayRed = (c.red ?? 0) > 0, hayBateria = (c.bateria ?? 0) > 0
  const solar = Math.min(Math.max(c.pv ?? 0, 0), carga)
  const bateria = Math.min(Math.max(c.bateria ?? 0, 0), carga - solar)
  const red = Math.min(Math.max(c.red ?? 0, 0), carga - solar - bateria)
  // Lo que sobra es desajuste de medida: nunca va a una calle que no estaba dando.
  const resto = carga - solar - bateria - red
  return { solar: solar + (!hayRed && !hayBateria ? resto : 0), bateria: bateria + (!hayRed && hayBateria ? resto : 0), red: red + (hayRed ? resto : 0) }
}
const ruido = (s: number) => { const x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x) }
const suave = (t: number, s: number) => { const i = Math.floor(t), f = t - i, k = f * f * (3 - 2 * f); return ruido(i + s * 57) * (1 - k) + ruido(i + 1 + s * 57) * k }
const pico = (h: number, c: number, a: number) => Math.exp(-(((h - c) / a) ** 2))

export function simular(p: Planta, j: Jornada, lugar: Lugar, hastaMin: number, o: { apagon?: [number, number]; corte?: number; escena?: Api.Escena } = {}): Dia {
  const semilla = p.semilla + Math.round(j.inicio / 86_400_000) % 997
  let soc = p.bateriaKwh ? 38 + 14 * ruido(semilla) : 0
  const t = { pv: 0, carga: 0, importada: 0, exportada: 0, cargaBateria: 0, descargaBateria: 0 }
  const origen = { solar: 0, bateria: 0, red: 0 }
  const puntos: Api.Punto[] = [], nubes: number[] = []
  for (let m = 0; m <= Math.min(1435, hastaMin); m += PASO) {
    const ts = new Date(j.inicio + m * 60_000).toISOString()
    // Lo que no llegó ni se dibuja ni se suma.
    if (o.corte !== undefined && m > o.corte) { puntos.push({ ts, pv: null, carga: null, red: null, bateria: null, soc: null, origen: null, sinLuzMin: null }); nubes.push(0); continue }
    const h = m / 60, alt = alturaEn(j, m + PASO / 2, lugar)
    const nube = Math.max(0, suave(h * 1.3, semilla) - 0.66) * 1.35 * (0.7 + 0.3 * suave(h * 5, semilla + 3))
    let pv = alt <= 0 ? 0 : p.kwp * 1000 * 0.98 * Math.pow(Math.sin((alt * Math.PI) / 180), 1.12) * (1 - nube)
    pv = Math.min(pv, p.inversorKw * 1000)
    let carga = p.base * (0.75 + 0.5 * suave(h * 3, semilla + 1)) + p.base * 1.5 * pico(h, 7.2, 0.9) + p.base * 2.3 * pico(h, 12.4, 1) + p.base * 2.1 * pico(h, 20.3, 1.7)
    carga += p.aires * (h > 21 || h < 6 ? 0.55 + 0.35 * suave(h * 2.2, semilla + 5) : h > 12.5 && h < 16.5 ? 0.45 : 0.04)
    const sinRed = p.tipo === 'aislado' || (o.apagon !== undefined && m >= o.apagon[0] && m < o.apagon[1])
    nubes.push(Math.round(Math.min(1, nube * 1.7) * 100) / 100)
    const m0 = m, sit = (m: Medida) => dePunto(situar(m, { tipo: p.tipo, sinLuz: sinRed && p.tipo !== 'aislado', bateriaKwh: p.bateriaKwh, nube, minuto: m0, escena: o.escena }))
    // Sin batería, al irse la luz el inversor se apaga: no hay lectura, que no es lo mismo que cero.
    if (p.tipo === 'inyeccion' && sinRed) { const m = { pv: null, carga: null, red: null, bateria: null, soc: null }; puntos.push({ ts, ...m, origen: null, sinLuzMin: PASO, situacion: sit(m) }); continue }
    let bat = 0
    if (p.bateriaKwh) {
      const tope = p.inversorKw * 620, sobra = pv - carga
      const dt = PASO / 60, sube = (Math.max(0, 98 - soc) / 100) * p.bateriaKwh * 1000 / dt, baja = (Math.max(0, soc - (sinRed ? 10 : 22)) / 100) * p.bateriaKwh * 1000 / dt
      bat = sobra > 0 ? -Math.min(sobra, tope * (soc > 90 ? 0.4 : 1), sube) : Math.min(-sobra, tope, baja)
      soc -= ((bat * dt) / 1000 / p.bateriaKwh) * 100 * (bat < 0 ? 0.95 : 1.05)
    }
    let red = carga - pv - bat
    if (sinRed) { pv = Math.max(0, pv + red); red = 0 }
    const e = (w: number) => (w * PASO) / 60_000
    t.pv += e(pv); t.carga += e(carga); t.importada += e(Math.max(0, red)); t.exportada += e(Math.max(0, -red)); t.cargaBateria += e(Math.max(0, -bat)); t.descargaBateria += e(Math.max(0, bat))
    const q: Medida = {
      pv: Math.round(pv), carga: Math.round(carga), red: p.tipo === 'aislado' ? null : Math.round(red),
      bateria: p.bateriaKwh ? Math.round(bat) : null, soc: p.bateriaKwh ? Math.round(soc * 10) / 10 : null,
    }
    const de = repartir(q)
    if (de) { origen.red += e(de.red); origen.bateria += e(de.bateria); origen.solar += e(de.solar) }
    puntos.push({ ts, ...q, origen: de, sinLuzMin: sinRed && p.tipo !== 'aislado' ? PASO : 0, situacion: sit(q) })
  }
  const r = (x: number) => Math.round(x * 100) / 100
  const conBat = p.bateriaKwh > 0, conRed = p.tipo !== 'aislado'
  return {
    puntos, nubes, origen: { solar: r(origen.solar), bateria: r(origen.bateria), red: r(origen.red) },
    totales: {
      pv: r(t.pv), carga: r(t.carga), importada: conRed ? r(t.importada) : null, exportada: conRed ? r(t.exportada) : null,
      cargaBateria: conBat ? r(t.cargaBateria) : null, descargaBateria: conBat ? r(t.descargaBateria) : null,
      autonomia: t.carga ? r(1 - origen.red / t.carga) : null, ahorroEstimado: Math.round((t.carga - origen.red) * 11.5),
    },
  }
}
