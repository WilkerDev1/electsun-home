/** El gemelo ficticio de `fuentes/motor.ts`: la hora, el papel y el estado salen de la dirección, como en el prototipo. */
import { useSyncExternalStore } from 'react'
import type { Estado } from './datos/sistemas.ts'
import { alNegar, encierra, mirando } from '../../ui/mirar.ts'
import './mirar.ts'
import type { Entrada, Mal, Motor, Papel, Ver } from '../motor.ts'

export type { Motor, Papel }
const HORAS: Record<string, number> = { dia: 11.6, atardecer: 17.65, noche: 20.9 }
const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search), v = q.get('hora')
let E: Motor = { ahora: v ? HORAS[v] ?? +v : HORAS.dia!, papel: mirando?.como ?? (q.get('papel') as Papel) ?? 'cliente', estado: (q.get('estado') as Estado) ?? 'normal', sinRed: null }
const oyen = new Set<() => void>(), pon = (n: Partial<Motor>) => { E = { ...E, ...n }; oyen.forEach((f) => f()) }, oye = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
export const useMotor = () => useSyncExternalStore(oye, () => E)
export const ponerAhora = (ahora: number) => pon({ ahora }), ponerPapel = (papel: Papel) => pon({ papel }), ponerEstado = (estado: Estado) => pon({ estado })
export const refrescar = () => {}, seguir = (_id: string | null) => {}
const DENTRO: Entrada = { fase: 'dentro', usuario: null, vencida: false, bloqueada: false, demo: false, whatsapp: null, acceso: null }
export const useEntrada = () => DENTRO
export const mirarServicio = async (): Promise<'internet' | 'servidor' | null> => null, entrarComo = async (_p: Papel): Promise<Mal | null> => null
export const mirarAcceso = async (): Promise<{ nombre: string | null } | { gastado: true } | { corte: 'internet' | 'servidor' }> => ({ nombre: null })
export const abrir = async () => {}, entrar = async (_c: string, _k: string): Promise<Mal | null> => null, salir = async () => {}, otraCuenta = async () => {}
export const atiendeEnlace = (_d: URL) => false
export const ponerClave = async (_k: string): Promise<{ mal: Mal; gastado: boolean } | null> => null, dejarEnlace = () => {}
/** Las direcciones del prototipo: todo va en la consulta. */
const leeDir = (d: { search: string }): Ver => { const p = new URLSearchParams(d.search); return { id: p.get('ver') ?? 'inicio', de: p.get('de') ?? undefined, eq: p.get('eq') ?? undefined } }
export const verDe = (d: { search: string }): Ver => encierra(leeDir(d)) ?? { id: 'sistema', de: mirando!.sistema }
export const dirDe = (v: Ver) => { const p = new URLSearchParams(location.search); for (const [k, x] of [['ver', v.id === 'inicio' ? undefined : v.id], ['de', v.de], ['eq', v.eq]] as const) x ? p.set(k, x) : p.delete(k); return `?${p}` }
let queja: (t: string) => void = () => {}
export const alFallar = (f: (t: string) => void) => { queja = f }, decir = (t: string) => queja(t)
alNegar(decir)
export { dejarDeMirar, verComo } from './mirar.ts'
export const demo = q.get('demo') !== '0'
