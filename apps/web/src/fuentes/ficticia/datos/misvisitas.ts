/** El gemelo ficticio de `src/datos/misvisitas.ts`. */
import type { MiVisita } from '../../../datos/misvisitas.ts'
import { reloj } from './modelo.ts'
import { cuando, estadoVisita, itemDe, lee, type Visita } from './negocio.ts'
const una = (v: Visita): MiVisita => { const x = itemDe(v.sistema), e = estadoVisita(v, 12); return { id: v.id, x: x as MiVisita['x'], sistema: x.id, nombre: x.nombre, sector: x.sector, tipo: v.tipo, motivo: null, estado: e === 'cerrada' ? 'hecha' : e === 'en_curso' ? 'curso' : 'falta', dia: v.dia, cuando: cuando(v.dia), hora: reloj(v.hora), salud: null, resumen: null, ts: v.dia * 24 + v.hora } }
const mias = () => lee().visitas.filter((v) => v.tecnico === 't1' && !v.cancelada).map(una)
export const porHacer = (): MiVisita[] | null => mias().filter((v) => v.estado !== 'hecha').sort((a, b) => a.ts - b.ts)
export const hechas = (q: string, _tandas = 1): { L: MiVisita[]; total: number; mas: boolean } | string | null => { const L = mias().filter((v) => v.estado === 'hecha' && v.nombre.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.ts - a.ts); return { L, total: L.length, mas: false } }
