import type { Forma, Hay, Pedido, Vista } from '../src/index.ts'
import { compone } from '../src/index.ts'

export const HAY: Hay = { dias: 345, clima: true, bateria: true, calle: true, link: true, tarifa: true, plan: true, visita: true, papeles: 5 }
export const pide = (vista: Vista, x: Partial<Pedido> = {}) => compone({ vista, forma: 'ancho' as Forma, papel: vista.endsWith('-cliente') ? 'cliente' : vista.endsWith('-admin') ? 'admin' : 'tecnico', hay: HAY, ...x })
export const ids = (vista: Vista, x: Partial<Pedido> = {}) => pide(vista, x).cartas.map((q) => q.id)
