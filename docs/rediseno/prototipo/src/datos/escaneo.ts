// Lo que contesta un escaneo: secciones con filas. La misma forma que `Escaneo` en `packages/contracts`.
import { ajustesDe, extraDe, propiaDe } from './equipo.ts'
import { cambiadosDe } from './ficha.ts'
import type { Item } from './flota.ts'
import { balance, en, num, type Dia } from './modelo.ts'
import { lecturas, type Estado, type Sistema } from './sistemas.ts'

export interface FilaE { clave: string; etiqueta: string; /** Nulo: el inversor no contestó ese registro. */ valor: string | null; nivel: 'normal' | 'aviso' | 'critica'; /** Lo que decía el escaneo anterior, si cambió. */ antes?: string }
export interface SeccionE { titulo: string; filas: FilaE[] }
export function escaneoDe(x: Item, s: Sistema, d: Dia, h: number, estado: Estado): SeccionE[] {
  const L = lecturas(s, d, h, estado), a = ajustesDe(s), e = extraDe(s, d, h, estado, 800), b = balance(d, Math.round(h * 6)), bat = s.planta.bateriaKwh > 0, calle = en(d.calle, h), P = propiaDe(s, b)
  const f = (clave: string, etiqueta: string, v: number | string | null, u = '', dec = 1, nivel: FilaE['nivel'] = 'normal'): FilaE => ({ clave, etiqueta, valor: v === null ? null : typeof v === 'string' ? v : `${num(v, dec)}${u && ` ${u}`}`, nivel }), pct = (v: number | null) => (v === null ? null : v * 100)
  const de = (p: string, F: [string, string][]) => F.map(([t, v], i) => f(`${p}.${i}`, t, v === '—' ? null : v))
  const S: SeccionE[] = [
    { titulo: 'Inversor', filas: [f('inversor.estado', 'Estado', estado === 'falla' ? 'Falla' : 'En marcha', '', 0, estado === 'falla' ? 'critica' : 'normal'), f('inversor.temperatura', 'Temperatura', L.inversorTemp, '°C', 0, L.inversorTemp > 65 ? 'aviso' : 'normal'), f('inversor.horas', 'Horas de trabajo', e.horas, 'h', 0), f('inversor.pico', 'Pico de hoy', e.pico?.kw ?? null, 'kW'), f('inversor.fp', 'Factor de potencia', 0.99, '', 2), f('inversor.potenciaReactiva', 'Potencia reactiva', null)] },
    { titulo: 'Paneles', filas: L.strings.flatMap((q, i) => [f(`pv.${i + 1}.tension`, `${q.nombre}, tensión`, q.mudo ? null : q.v, 'V', 0, q.caido ? 'critica' : 'normal'), f(`pv.${i + 1}.corriente`, `${q.nombre}, corriente`, q.mudo ? null : q.a, 'A', 1, q.caido ? 'critica' : 'normal')]) },
    ...(bat ? [{ titulo: 'Batería', filas: [f('bateria.soc', 'Carga', en(d.soc, h), '%', 0), f('bateria.tension', 'Tensión', L.bateriaV, 'V'), f('bateria.corriente', 'Corriente', L.bateriaA, 'A', 0), f('bateria.temperatura', 'Temperatura', L.bateriaTemp, '°C', 0, L.bateriaTemp > 45 ? 'aviso' : 'normal'), f('bateria.celda.max', 'Celda más alta', L.celdaMax, 'V', 3), f('bateria.celda.min', 'Celda más baja', L.celdaMin, 'V', 3), f('bateria.celdaT.max', 'Celda más caliente', e.celdaT?.[1] ?? null, '°C', 0), f('bateria.celdaT.min', 'Celda más fría', e.celdaT?.[0] ?? null, '°C', 0), f('bateria.soh', 'Salud', s.soh, '%', 0), f('bateria.limite.carga', 'Admite', e.bms?.carga ?? null, 'A', 0), f('bateria.limite.descarga', 'Entrega hasta', e.bms?.descarga ?? null, 'A', 0)] }] : []),
    ...(calle === null || s.tipo === 'aislado' ? [] : [{ titulo: 'La calle', filas: [f('red.1.tension', 'L1', 119.6, 'V'), f('red.2.tension', 'L2', 120.4, 'V'), f('red.3.tension', 'L3', null), f('red.frecuencia', 'Frecuencia', 60.01, 'Hz', 2), f('red.potencia', calle < 0 ? 'Entregando' : 'Comprando', Math.abs(calle), 'kW')] }]),
    { titulo: 'Energía', filas: [f('energia.hoy.pv', 'Producido hoy', b.sol, 'kWh'), f('energia.hoy.importada', 'Comprado hoy', b.calleCasa, 'kWh'), f('energia.hoy.exportada', 'Vendido hoy', b.solCalle, 'kWh'), ...P.flatMap((q) => [f(`propia.${q.t}.casa`, `Consumo sin la calle, ${q.t.toLowerCase()}`, pct(q.casa), '%', 0), f(`propia.${q.t}.sol`, `Sol que se queda, ${q.t.toLowerCase()}`, pct(q.sol), '%', 0)])] },
    { titulo: 'Ajustes', filas: [f('config.modo', 'Modo de trabajo', a.modo), ...de('config.bateria', a.bateria?.filas ?? []), ...a.grupos.flatMap((g) => de(`config.${g.t}`, g.filas.map(([t, v]) => [`${g.t}, ${t.toLowerCase()}`, v]))), ...de('config.red', a.red?.filas ?? [])] },
  ]
  const C = cambiadosDe(x, h); if (C.length) S.unshift({ titulo: 'Cambió', filas: C.map((c) => ({ clave: `r${c.r}`, etiqueta: c.t, valor: String(c.b), antes: String(c.a), nivel: 'aviso' })) })
  return S
}
