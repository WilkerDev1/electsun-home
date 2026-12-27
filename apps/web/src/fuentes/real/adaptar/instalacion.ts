/** Lo que el servidor guarda de una instalación → lo que pide el dibujo. Puro. */
import type { Api } from '@electsun/contratos'
import { plantilla, type Equipo, type Instalacion, type Modelo, type Pieza, type Valor } from '@electsun/instalacion'
import type { Disposicion, Forma } from '../../../instalacion/orden.ts'
import { deTs } from './tiempo.ts'

/** Lo que marcaba el medidor. No se corrige: se añade otra. `hace`: días. */
export interface Lectura { hace: number; kwh: number; entregado: number | null; quien: string }
export type Como = Pick<Modelo, 'tipo' | 'casa' | 'generador' | 'bypass' | 'pinza' | 'monitoreo'>
export interface Leida { como: Como; inst: Instalacion; lecturas: Lectura[]; /** Lo que debería marcar el medidor, según el servidor. Nulo: nadie ha anotado ninguna lectura. */ marca: Valor | null; disp: Record<Forma, Disposicion> }

const SUELTAS: Record<Forma, Disposicion> = { alta: {}, ancha: {}, montaje: {} }
/** Sin Link no hay pieza de monitoreo: se pone a trazos, para que se vea que falta. */
export function conMonitoreo(i: Instalacion): Instalacion {
  const inv = i.piezas.find((p) => p.clase === 'inversor'); if (!inv || i.piezas.some((p) => p.clase === 'monitoreo')) return i
  return { ...i, piezas: [...i.piezas, { id: 'monitoreo', clase: 'monitoreo', nombre: 'Monitoreo', anotado: null }], cables: [...i.cables, { id: `monitoreo>${inv.id}`, de: 'monitoreo', a: inv.id, puerto: 'datos', anotado: null }] }
}
const comoDe = (c: Api.ComoEs): Como => ({ tipo: c.tipo, casa: c.casa ?? undefined, generador: c.generador === 'no' ? null : c.generador, bypass: !!c.bypass, pinza: c.pinza, monitoreo: true })
export function leidaDe(r: Api.InstalacionSistema, hoy: number, zona: string): Leida {
  return {
    como: comoDe(r.como), inst: conMonitoreo({ servicio: r.servicio, piezas: r.piezas as Pieza[], cables: r.cables as Instalacion['cables'], equipos: r.equipos as Equipo[], strings: r.strings }),
    lecturas: r.medidor.lecturas.filter((l) => !l.cambiadaPor).map((l) => ({ hace: hoy - deTs(l.ts, zona).dia, kwh: l.kwh, entregado: l.entregado, quien: l.quien ?? '' })).reverse(),
    marca: (r.medidor.marca?.marca as Valor | undefined) ?? null, disp: { alta: r.dibujo.alta, ancha: r.dibujo.ancha, montaje: r.dibujo.montaje ?? {} },
  }
}
const VOLTAJE = [['120/240', 240, 120], ['120/208', 208, 120], ['277/480', 480, 277]] as const
/** Mientras no se pueda leer la guardada, el dibujo de partida con lo que dice la ficha. No lleva nada anotado, y así se ve. */
export function deLaFicha(f: Api.FichaSistema): Leida {
  const s = f.sistema, r = f.red, v = VOLTAJE.find(([, ff, fn]) => r?.tensionFasesV === ff && r.tensionNeutroV === fn)?.[0] ?? null, como: Como = { tipo: s.tipo, bypass: false, generador: null, pinza: null, monitoreo: true }
  const equipos = s.equipos.map((e, i): Equipo => ({ id: e.id, catalogoId: e.catalogoId, tipo: e.tipo, modelo: [e.marca, e.modelo].filter(Boolean).join(' '), cantidad: e.cantidad, tecnica: (f.equipos[i]?.tecnica ?? null) as Equipo['tecnica'] }))
  return { como, inst: conMonitoreo(plantilla({ ...como, servicio: r ? { voltaje: v, fases: r.fases, amperios: null, medicionNeta: null } : null, equipos, strings: s.strings.map(({ id, mppt, nombre, panelId, enSerie }) => ({ id, mppt, nombre, panelId, enSerie })) })), lecturas: [], marca: null, disp: SUELTAS }
}
/** Lo que se sabe de una hora que ya pasó, con las claves de una lectura. Lo que no quedó guardado no va: el paquete dirá que falta. */
export function valoresDe(m: { pv: number | null; casa: number | null; bateria: number | null; calle: number | null; sinLuz: boolean }, t: { strings: { mppt: number | null; kw: number | null; v: number | null; a: number | null }[]; bateriaV: number | null; bateriaA: number | null; calleV: number | null }, /** Lo guardado de cada línea, con sus claves. */ lineas: Readonly<Record<string, number>> = {}): Record<string, number> {
  const r: Record<string, number> = {}, pon = (k: string, v: number | null, f = 1) => { if (v !== null) r[k] = v * f }
  for (const s of t.strings) if (s.mppt !== null) { pon(`pv.${s.mppt}.potencia`, s.kw, 1000); pon(`pv.${s.mppt}.tension`, s.v); pon(`pv.${s.mppt}.corriente`, s.a) }
  pon('pv.potencia', m.pv, 1000); pon('carga.potencia', m.casa, 1000); pon('bateria.potencia', m.bateria, 1000); pon('bateria.tension', t.bateriaV); pon('bateria.corriente', t.bateriaA)
  for (const [k, v] of Object.entries(lineas)) if (!m.sinLuz || k.startsWith('crudo.respaldo.')) r[k] = v
  if (m.sinLuz) Object.assign(r, { 'red.potencia': 0, 'red.tension': 0 }); else { pon('red.potencia', m.calle, 1000); pon('red.tension', t.calleV) }
  return r
}
