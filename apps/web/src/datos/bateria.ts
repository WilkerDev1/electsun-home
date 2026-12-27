import type { Api } from '@electsun/contratos'
import { caduca, cambiar, hora, leer, mandar } from '../fuentes/real/tienda.ts'
import { HAY, type Dia } from './modelo.ts'
import { deTs } from '../fuentes/real/adaptar/tiempo.ts'
import { fichaDe, limiteDe, ultimaDe, type L, type Sistema } from './sistemas.ts'

/** Los límites de una barra: desde dónde se dibuja y qué trozo es bueno. */
export interface Barra { a: number; b: number; bueno: [number, number] }
/** Lo que se sabe de una batería. Nulo o ausente, lo que su equipo no da y no se puede sacar de lo que da. */
export interface Bateria {
  /** Lo que cabe hoy: la de la placa por la salud. */
  cabe: number | null
  /** Lo que tiene dentro a la hora que se mira. Siempre es una cuenta. */
  guardada: number | null
  /** Cuánto dura con el consumo de ahora, en horas. No depende de la hora que se mira. */
  dura: number | null
  /** A dónde llega si sigue como ahora: cuántas horas faltan y a qué hora será. */
  rumbo: { que: 'llena' | 'minimo'; falta: number; a: number } | null
  tension: Barra | undefined; corriente: Barra | undefined
  /** La celda más fría y la más caliente. */
  calorCeldas: [number, number] | null
  /** Lo que la batería admite ahora mismo, en amperios: lo cambia ella según cómo esté. */
  admite: { carga: number | null; descarga: number | null }
  salud: number | null
  /** `cuenta`: el equipo no los lleva y salen de lo usado entre lo que cabe. `de`: los que promete su ficha. */
  ciclos: { v: number; cuenta: boolean; de: number | null } | null
  siempre: { guardado: number | null; dado: number | null }
}

const finito = (v: number | null | undefined) => (v !== null && v !== undefined && Number.isFinite(v) ? v : null)
/** Entre el corte de descarga y el tope de carga, con sitio a los lados para ver si se sale. */
export const barraTension = (corte: number | null, tope: number | null): Barra | undefined => { if (corte === null || tope === null || tope <= corte) return undefined; const m = (tope - corte) * 0.15; return { a: corte - m, b: tope + m, bueno: [corte, tope] } }
/** Ciclos completos: lo que ha dado desde siempre entre lo que cabe. */
export const ciclosDe = (dado: number | null, cabe: number | null) => (dado === null || !cabe ? null : dado / cabe)

/** Hasta dónde baja en un apagón, en %. `supuesta`: nadie la anotó y la cuenta usa la de siempre. Nula si no se sabe. */
export function reservaDe(s: Sistema): { pct: number; supuesta: boolean } | null {
  const pct = s.id ? fichaDe(s.id)?.sistema.reservaPct : undefined; if (typeof pct === 'number') return { pct, supuesta: false }
  const r = s.id && s.planta.bateriaKwh > 0 ? leer('bateria', { id: s.id, consulta: { periodo: 'dia' } }, 60_000)?.ahora.reserva : undefined; return r ? { pct: r.pct, supuesta: r.supuesta } : null
}
/** Lo que dura la batería se calculó con una reserva que nadie anotó. */
export const respaldoSupuesto = (s: Sistema): boolean => !!s.id && s.planta.bateriaKwh > 0 && fichaDe(s.id)?.sistema.situacion.reservaSupuesta === true
/** Para qué se usa la batería: está para los apagones, o se carga y se gasta cada día. Nadie lo supone: nulo, no se sabe. */
export type Uso = 'respaldo' | 'diario'
export const usoDe = (s: Sistema): Uso | null => (s.id && s.planta.bateriaKwh > 0 ? fichaDe(s.id)?.sistema.usoBateria ?? null : null)
/** Cuánto aguantaría la casa si se va la luz ahora, en horas, con lo que gasta un día normal. Nulo si no se sabe. */
export function siSeVaLaLuz(s: Sistema): { horas: number; supuesto: boolean } | null {
  const q = s.id && s.planta.bateriaKwh > 0 ? leer('bateria', { id: s.id, consulta: { periodo: 'dia' } }, 60_000)?.ahora.siSeVaLaLuz : undefined, h = q?.horas.valor
  return h == null ? null : { horas: h, supuesto: !!q!.supuesto }
}
/** Lo mismo que `anotaReserva`, para qué se usa. */
export function anotaUso(s: Sistema, uso: Uso | null, falla: (t: string) => void): () => void { const antes = usoDe(s); ponEnFicha(s, { usoBateria: uso }, (q) => { const { usoBateria: _, ...resto } = q; return uso ? { ...resto, usoBateria: uso } : resto }, falla); return () => { ponEnFicha(s, { usoBateria: antes }, (q) => { const { usoBateria: _, ...resto } = q; return antes ? { ...resto, usoBateria: antes } : resto }, falla) } }
/** Se ve al momento; si el servidor no lo acepta, vuelve a como estaba y `falla` dice por qué. */
function ponEnFicha(s: Sistema, entrada: Api.EditarSistema, f: (q: Api.FichaSistema['sistema']) => Api.FichaSistema['sistema'], falla: (t: string) => void) {
  const atras = cambiar('fichaSistema', { id: s.id }, (q) => ({ ...q, sistema: f(q.sistema) }))
  void mandar('editarSistema', { id: s.id, entrada }).then(() => { for (const r of ['fichaSistema', 'sistema', 'bateria'] as const) caduca(r, s.id); caduca('flota') }, (e: unknown) => { atras(); falla(e instanceof Error ? e.message : 'No se pudo guardar.') })
}
/** Se ve al momento; si el servidor no la acepta, vuelve a como estaba y `falla` dice por qué. Nulo la borra. Devuelve cómo dejarla igual que antes. */
export function anotaReserva(s: Sistema, pct: number | null, falla: (t: string) => void): () => void {
  const antes = fichaDe(s.id)?.sistema.reservaPct ?? null
  const pon = (v: number | null) => ponEnFicha(s, { reservaPct: v }, (q) => ({ ...q, reservaPct: v }), falla)
  pon(pct); return () => pon(antes)
}

/** `soc`: la carga a la hora que se mira. */
export function bateriaDe(s: Sistema, l: L, soc: number | null, _dia: Dia, _ahora: number): Bateria {
  const f = fichaDe(s.id), V = ultimaDe(s.id)?.l.valores ?? {}, lee = (k: string) => { const v = V[k]; return typeof v === 'number' ? finito(v) : null }
  const placa = s.planta.bateriaKwh > HAY ? finito(s.planta.bateriaKwh) : null, salud = finito(s.soh), cabe = placa === null ? null : placa * ((salud ?? 100) / 100)
  const r = s.id && f ? leer('bateria', { id: s.id, consulta: { periodo: 'dia' } }, 60_000)?.ahora : undefined, e = r?.estimacion, falta = e?.tipo ? (Date.parse(e.ts) - hora.ms) / 3_600_000 : 0
  const guardado = lee('energia.total.cargaBateria'), dado = lee('energia.total.descargaBateria'), suyos = finito(s.ciclos), v = suyos ?? ciclosDe(dado, cabe), prometidos = limiteDe(s.id, 'bateria.ciclos')?.max ?? Number.parseFloat(f?.sistema.equipos.find((q) => q.tipo === 'bateria')?.ficha.find((q) => q.etiqueta === 'Ciclos')?.valor.replace(/[^\d.]/g, '') ?? ''), A = limiteDe(s.id, 'bateria.corriente')
  return {
    cabe, guardada: cabe === null || soc === null ? null : (soc / 100) * cabe, dura: r?.autonomiaMin.valor == null ? null : r.autonomiaMin.valor / 60,
    rumbo: e?.tipo && falta > 0 ? { que: e.tipo === 'llena' ? 'llena' : 'minimo', falta, a: deTs(e.ts, hora.zona).h } : null,
    tension: barraTension(lee('crudo.bateria.tensionMinima'), lee('crudo.bateria.tensionMaxima')), corriente: A?.min != null && A.max != null ? { a: A.min * 1.2, b: A.max * 1.2, bueno: [A.min, A.max] } : undefined,
    calorCeldas: l.celdaFria == null || l.celdaCaliente == null ? null : [l.celdaFria, l.celdaCaliente],
    admite: { carga: lee('crudo.bateria.limiteCarga'), descarga: lee('crudo.bateria.limiteDescarga') }, salud,
    ciclos: v === null ? null : { v, cuenta: suyos === null, de: finito(prometidos) }, siempre: { guardado, dado },
  }
}
/** Cuánto lleva encendido el inversor, en horas. Nulo si no lo dice. */
export const enMarcha = (s: Sistema) => { const v = ultimaDe(s.id)?.l.valores['inversor.horas']; return typeof v === 'number' ? v : null }
