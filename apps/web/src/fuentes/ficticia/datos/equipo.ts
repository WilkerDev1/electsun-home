// Lo que el inversor sabe además de sus kilovatios: cuánto lleva trabajando, qué límites le pone la batería y cómo lo dejó el instalador.
// Todo es de solo lectura. Un ajuste que el equipo no da se queda en null y se enseña como «—».
import { balance, en, num, suma, type Dia } from './modelo.ts'
import { lecturas, limitesDe, mesesDe, type Estado, type Sistema } from './sistemas.ts'

const inversor = (s: Sistema) => s.equipos.find((e) => e.id === 'inversor')!
/** El WeCo da él mismo el autoconsumo, el pico del día y las horas; en los demás sale de sumar las lecturas y lleva «≈». */
export const loDice = (s: Sistema) => inversor(s).marca === 'WeCo'

export const casaDeducida = loDice
export interface Parte { t: string; /** De lo que gastó la casa, lo que no vino de la calle. */ casa: number | null; /** De lo que dieron los paneles, lo que no se fue a la calle. */ sol: number | null }
/** Autosuficiencia y autoconsumo de hoy, el mes, el año y desde que se instaló. */
export function propiaDe(s: Sistema, b: ReturnType<typeof balance>, sinHoy = false): Parte[] {
  const M = mesesDe(s), f = (L: { kwh: number; casa: number; compra: number; venta: number }[]) => { const t = L.reduce((a, q) => ({ kwh: a.kwh + q.kwh, casa: a.casa + q.casa, compra: a.compra + q.compra, venta: a.venta + q.venta }), { kwh: 0, casa: 0, compra: 0, venta: 0 }); return { casa: t.casa ? 1 - t.compra / t.casa : null, sol: t.kwh ? 1 - t.venta / t.kwh : null } }
  const hoy = { kwh: b.sol, casa: b.casa, compra: b.calleCasa, venta: b.solCalle }, mes = [M.at(-1)!, hoy]
  return [{ t: 'Hoy', ...(sinHoy ? { casa: null, sol: null } : f([hoy])) }, { t: 'Mes', ...f(mes) }, { t: 'Año', ...f(mes) }, { t: 'Total', ...f([...M, hoy]) }]
}

export interface Extra { horas: number | null; pico: { kw: number; h: number } | null; celdaT: [number, number] | null; bms: { v: [number, number]; carga: number; descarga: number } | null; dice: { horas: boolean; pico: boolean } }
export function extraDe(s: Sistema, d: Dia, h: number, estado: Estado, diasPuesto: number): Extra {
  const sin = en(d.pv, h) === null, L = lecturas(s, d, h, estado), n = s.equipos.find((e) => e.id === 'bateria')?.cantidad ?? 0, hasta = Math.max(1, Math.round(h * 6))
  let k = 0; for (let i = 0; i < hasta; i++) if ((d.pv[i] ?? 0) > (d.pv[k] ?? 0)) k = i
  return {
    dice: { horas: loDice(s), pico: loDice(s) },
    horas: sin ? null : Math.round(diasPuesto * 24 * 0.997), pico: sin || !suma(d.pv, hasta) ? null : { kw: d.pv[k]!, h: k / 6 },
    celdaT: sin || !n ? null : [L.bateriaTemp - 1.6, L.bateriaTemp + 2.1], bms: sin || !n ? null : { v: [44.8, 57.6], carga: 100 * n, descarga: 150 * n },
  }
}

// ── Ajustes del instalador ──
export interface Franja { que: 'carga' | 'descarga'; de: number; a: number; kw: number; soc: number }
export interface Marca { v: number; t: string }
export interface Corte { lado: 'alta' | 'baja'; v: number; ms: number }
export interface Ajustes {
  modo: string; franjas: Franja[]
  bateria: { marcas: Marca[]; filas: [string, string][] } | null
  grupos: { t: string; filas: [string, string][] }[]
  red: { nominal: number; cortes: Corte[]; hz: [number, number]; filas: [string, string][] } | null
}
const v = (x: number | null, u: string, dec = 0) => (x === null ? '—' : `${num(x, dec)} ${u}`), si = (x: boolean | null) => (x === null ? '—' : x ? 'Sí' : 'No')
export function ajustesDe(s: Sistema): Ajustes {
  const kw = s.planta.inversorKw, bat = s.planta.bateriaKwh > 0, calle = s.tipo !== 'aislado', w = loDice(s), nom = 240, l = limitesDe(s), noche = bat && calle && s.planta.semilla % 2 === 0
  return {
    modo: !calle ? 'Sin red' : !bat ? 'Exporta el excedente' : noche ? 'Por horario' : 'Autoconsumo',
    franjas: noche ? [{ que: 'carga', de: 1, a: 5, kw: kw * 0.4, soc: 80 }, { que: 'descarga', de: 18.5, a: 22.5, kw: kw * 0.6, soc: 30 }] : [],
    bateria: bat ? { marcas: [...(s.planta.reserva === undefined ? [] : [{ v: s.planta.reserva, t: 'Reserva' }]), { v: 30, t: 'Respaldo' }, ...(calle ? [{ v: 80, t: 'De la red' }] : [{ v: 90, t: 'Apaga generador' }]), { v: 100, t: 'Llena' }], filas: [['Tipo', 'Litio, con BMS'], ['Reserva para cortes de red', s.planta.reserva === undefined ? '—' : `${s.planta.reserva} %`], ['Carga máxima', v(kw * 0.8, 'kW', 1)], ['Descarga máxima', v(kw, 'kW', 1)]] } : null,
    grupos: [
      ...(calle && bat ? [{ t: 'Cargar desde la red', filas: [['Permitido', si(noche)], ['Potencia', noche ? v(kw * 0.4, 'kW', 1) : '—'], ['Hasta', noche ? '80 %' : '—']] as [string, string][] }] : []),
      ...(bat ? [{ t: 'Respaldo', filas: [['Encendido', 'Sí'], ['Tensión', `${nom} V`], ['Frecuencia', '60 Hz'], ['Reactiva desde', '30 %']] as [string, string][] }] : []),
      ...(!calle ? [{ t: 'Generador', filas: [['Arranca a', '20 %'], ['Para a', '90 %'], ['Carga con', v(kw * 0.5, 'kW', 1)], ['Tope seguido', '6 h'], ['Descansa', '30 min']] as [string, string][] }] : []),
      ...(calle ? [{ t: 'Exportar a la red', filas: [['Permitido', 'Sí'], ['Tope', v(kw, 'kW', 1)]] as [string, string][] }] : []),
      { t: 'Paneles', filas: [['Trabaja entre', `${l.mppt[0]} y ${l.mppt[1]} V`], ['Aislamiento mínimo', v(w ? 100 : null, 'kΩ')], ['Busca sombras', si(w ? false : null)]] },
    ],
    red: calle ? { nominal: nom, cortes: [{ lado: 'baja', v: 120, ms: 160 }, { lado: 'baja', v: 211, ms: 2000 }, { lado: 'alta', v: 264, ms: 1000 }, { lado: 'alta', v: 288, ms: 160 }], hz: [59.3, 60.5], filas: [['Norma', w ? 'IEEE 1547' : '—'], ['Vuelve a conectar', '300 s'], ['Antiisla', 'Sí'], ['Factor de potencia', '1.00']] } : null,
  }
}
