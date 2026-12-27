/** El gemelo ficticio de `src/datos/catalogo.ts`: el prototipo solo sabe qué inversor lleva cada sistema. */
import type { Modelo } from '../../../datos/catalogo.ts'
import type { Item } from '../../../datos/flota.ts'
import { FLOTA } from './flota.ts'
const nombres = () => [...new Set(FLOTA.map((x) => x.inversor))]
export const modelos = (): Modelo[] | string | null => nombres().map((m): Modelo => { const n = FLOTA.filter((x) => x.inversor === m).length, [marca = '', ...r] = m.split(' '); return { id: m, tipo: 'inversor', marca, modelo: r.join(' ') || m, clase: 'Inversor', v: null, u: 'kW', sistemas: n, unidades: n, ficha: null, datos: [{ t: 'Eficiencia', v: '—' }, { t: 'Peso', v: '—' }] } })
export const dondeEsta = (id: string): { x: Item | undefined; sistema: string; nombre: string; n: number }[] | null => FLOTA.filter((x) => x.inversor === id).map((x) => ({ x: x as Item, sistema: x.id, nombre: x.nombre, n: 1 }))
