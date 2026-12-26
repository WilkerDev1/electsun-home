/** Lo que dicen los manuales y el catálogo no trae: cuánto admite cada entrada y qué lleva dentro cada inversor. Sin equipo aquí, no se sabe. */
import type { Clase, Equipo, Fuente, Puerto } from './tipos.ts'

export interface Lleva {
  clase: Extract<Clase, 'breaker' | 'seccionador' | 'protector'>
  /** En qué borne va. Nulo: el manual no lo dice. */
  puerto: Puerto | 'pv' | null
  amperios: number | null
  cuantos: number
  nota?: string
}
export interface DelManual {
  fuente: Fuente
  /** Amperios que aprovecha cada entrada y los de cortocircuito que admite, en orden. */
  entradaA: number[]
  cortoA: number[]
  dentro: Lleva[]
}

const interruptor: Lleva = { clase: 'seccionador', puerto: 'pv', amperios: null, cuantos: 1 }
const rayos: Lleva = { clase: 'protector', puerto: null, amperios: null, cuantos: 1, nota: 'Tipo II en continua y en alterna' }
const xts: DelManual = {
  fuente: { titulo: 'WeCo XTS-8K/10K/12K, manual para Latinoamérica 2026-07-10, apéndice C', url: 'https://wecobatteries.com/wp-content/uploads/weco-docs/4323/5a2ee239f396f9fd66436a4b19884560.pdf' },
  entradaA: [30, 22, 22], cortoA: [40, 30, 30],
  dentro: [
    interruptor, rayos, { clase: 'breaker', puerto: 'bateria', amperios: 300, cuantos: 1 },
    { clase: 'breaker', puerto: null, amperios: 70, cuantos: 1, nota: 'De alterna. El manual no dice en qué borne' },
  ],
}
const deyeSg03: DelManual = { fuente: { titulo: 'Deye SUN-3.6/5/6K-SG03LP1-EU, ficha 2024-10-21' }, entradaA: [13, 13], cortoA: [17, 17], dentro: [interruptor, rayos] }
const deyeSg05: DelManual = { fuente: { titulo: 'Deye SUN-7/7.6/8K-SG05LP1-EU-SM2, ficha 2024-10-21' }, entradaA: [26, 26], cortoA: [34, 34], dentro: [interruptor, rayos] }

/** Por identificador del catálogo. */
export const MANUALES: Record<string, DelManual> = {
  'eq-inv-luxpowertek-lxp-lb-us-12k': {
    fuente: { titulo: 'Luxpower LXP-LB-US 12K, manual 2025-10-11, páginas 10, 11 y 52', url: 'https://luxpowertek.com/wp-content/uploads/2025/10/LXP-LB-US-12K说明书-2025.10.11.pdf' },
    entradaA: [25, 15, 15], cortoA: [31, 19, 19],
    dentro: [interruptor, { clase: 'breaker', puerto: 'bateria', amperios: 200, cuantos: 2 }, { clase: 'breaker', puerto: 'respaldo', amperios: 200, cuantos: 1 }],
  },
  'eq-inv-weco-xts-8k': xts, 'eq-inv-weco-xts-10k': xts, 'eq-inv-weco-xts-12k': xts,
  'eq-inv-deye-sun-3-6k-sg03lp1-eu': deyeSg03, 'eq-inv-deye-sun-5k-sg03lp1-eu': deyeSg03, 'eq-inv-deye-sun-6k-sg03lp1-eu': deyeSg03,
  'eq-inv-deye-sun-7k-sg05lp1-eu-sm2': deyeSg05, 'eq-inv-deye-sun-7-6k-sg05lp1-eu-sm2': deyeSg05, 'eq-inv-deye-sun-8k-sg05lp1-eu-sm2': deyeSg05,
  'eq-inv-huawei-sun2000-20ktl-m3': { fuente: { titulo: 'Huawei SUN2000-20KTL-M3, ficha' }, entradaA: [26, 26, 26, 26], cortoA: [40, 40, 40, 40], dentro: [rayos] },
}
export const delManual = (e: Equipo | undefined): DelManual | undefined => (e?.catalogoId ? MANUALES[e.catalogoId] : undefined)
