/** Solo para el prototipo: respuestas verosímiles para recorrer una visita sin escribirla entera, y las visitas que el reloj de la demo da por hechas. */
import { ANTES, corteHecho } from './corte.ts'
import type { Item } from './flota.ts'
import { sistemaDe } from './flota.ts'
import { PANEL, stringsDe } from './sistemas.ts'
import { alFinal, bloqueado, borradorDe, camposDe, conLectura, contextoDe, corteDePlantilla, corteEn, deLaLectura, esMala, irradianciaDe, leerInversor, nuevo, pasosDe, plantillaDe, puestosDe, vacia, visible, type Campo, type Hueco, type PasoV, type Puesto, type Respuesta, type Trabajo } from './visita.ts'

const TIPICO: Record<string, number> = { v_l1_l2: 241, v_l1_n: 120.4, v_l2_n: 120.8, v_respaldo: 240, v_medidor: 0, pico_potencia: 0, diferencia_celdas: 12, dbm: -84, carga_bat: 96, dif_bornes: 9, limite: 100, string_aislamiento: 40 }
export function tipico(h: Hueco, x: Item, ahora: number, r: Record<string, Respuesta>): number | null {
  const s = sistemaDe(x), n = h.de ? +h.de.id.slice(1) : 0, l = leerInversor(x, ahora), m = deLaLectura(h, contextoDe(x), l), c = h.campo
  if (m !== null) return m
  if (c.id === 'irradiancia') return irradianciaDe(ahora, r.cielo)
  if (c.id === 'string_voc') return Math.round(stringsDe(s)[n]! * PANEL.voc * 0.985)
  if (c.id === 'voc_3') return Math.round(stringsDe(s)[2]! * PANEL.voc * 0.975)
  if (c.id === 'string_aislamiento') return 38 + ((n * 7) % 9)
  if (c.id === 'pico_potencia') return +(x.kwp * 0.86).toFixed(1)
  if (c.id === 'v_l1_l2' && (c.min ?? 0) > 400) return 482
  if ((c.id === 'v_l1_n' || c.id === 'v_l2_n') && (c.min ?? 0) > 200) return 278
  return TIPICO[c.id] ?? (c.min !== undefined && c.max !== undefined && c.max < 1000 ? +((c.min + c.max) / 2).toFixed(1) : null)
}
/** Lo que se encuentra en cada demo: en la nave, el conector del string 3 quemado; en Los Prados, un borne de la batería flojo. */
const HISTORIA: Record<string, Record<string, Respuesta>> = { 'Nave Haina': { mc4_3: false }, 'Casa Los Prados': { bornes_ok: false, suciedad: 'polvo', reporte_cliente: 'Se va la luz y no entra' } }
const CIRCULO = 'M44 26C30 24 24 40 33 50S62 56 66 42 56 22 42 25'
const deOpcion = (c: Campo) => c.opciones?.find((o) => !c.fallaCon?.includes(o.valor))?.valor ?? c.opciones?.[0]?.valor ?? null
/** Contesta lo que falte de un paso. */
export function rellena(p: PasoV, P: PasoV[], t0: Trabajo, x: Item, ahora: number, solo?: (h: Hueco) => boolean): Trabajo {
  const c = contextoDe(x); let t = t0
  if (p.clase === 'corta') return { ...corteHecho(t, p.plan!, ahora, Date.now()), seguro: ANTES.map((q) => q[0]) }
  if (p.clase === 'enciende') { const k = corteDePlantilla(P), l = leerInversor(x, ahora, true); t = { ...t, cerrado: Object.fromEntries((k?.plan?.enciende ?? []).map((a, i) => [a.id, ahora + i * 0.02])), pruebas: [] }; return l && corteEn(k, t) === 'encendido' ? { ...t, lecturas: [...t.lecturas, l] } : t }
  if (p.campos.some((q) => q.metrica)) { const l = leerInversor(x, ahora); if (l && !t.lecturas.length) t = conLectura(t, P, c, l) }
  for (const h of camposDe(p, c)) {
    if (!visible(h, t.r) || (solo && !solo(h)) || bloqueado(h.campo, P, t)) continue
    if (h.campo.tipo === 'foto') { const ya = t.fotos.filter((f) => f.campo === h.clave).length; if (ya < (h.campo.minimo ?? 1)) t = { ...t, fotos: [...t.fotos, { id: `${h.clave}-${ya}`, campo: h.clave, h: ahora, n: ya }] }; continue }
    if (!vacia(t.r[h.clave])) continue
    const v: Respuesta = HISTORIA[x.nombre]?.[h.clave] !== undefined ? HISTORIA[x.nombre]![h.clave]! : h.campo.tipo === 'si_no' ? true : h.campo.tipo === 'opcion' ? deOpcion(h.campo) : h.campo.tipo === 'texto' ? null : tipico(h, x, ahora, t.r)
    if (v === null) continue
    t = { ...t, r: { ...t.r, [h.clave]: v } }
    if (!esMala(h.campo, v)) continue
    if (h.campo.siFalla!.includes('nota')) t = { ...t, r: { ...t.r, [`${h.clave}:nota`]: h.campo.id === 'v_medidor' ? 'Sin luz en el sector' : 'Se revisa en la próxima visita' } }
    if (h.campo.siFalla!.some((q) => q !== 'nota')) t = { ...t, fotos: [...t.fotos, { id: `${h.clave}-0`, campo: h.clave, h: ahora, n: 0, marcas: h.campo.siFalla!.includes('hallazgo') ? [CIRCULO] : undefined }] }
    if (h.campo.siFalla!.includes('hallazgo')) t = { ...t, hallazgos: [...t.hallazgos.filter((q) => q.campo !== h.clave), { id: `h-${h.clave}`, campo: h.clave, tipo: h.campo.hallazgo!.tipo, severidad: h.campo.hallazgo!.severidad, titulo: h.campo.hallazgo!.titulo ?? h.etiqueta, nota: h.campo.id === 'mc4_3' ? 'Quemado' : 'Borne flojo', eq: h.clave.startsWith('mc4') ? 'paneles' : 'bateria', queda: 'aqui' }] }
  }
  return t
}
/** Una visita entera, ya enviada: la de esta mañana. */
export function deMuestra(id: string, x: Item, tipo: string, llego: number, termino: number): Trabajo {
  const P = pasosDe(plantillaDe(x, tipo, llego), contextoDe(x)); let t: Trabajo = { ...nuevo(id), salio: llego - 0.4, llego, termino, fase: 'enviada' }
  P.forEach((p, i) => { t = rellena(p, P, t, x, llego + ((termino - llego) * (i + 1)) / (P.length + 1)) })
  return { ...t, resumen: borradorDe(x, t, tipo === 'Correctiva'), firma: { trazo: 'M12 52C28 18 44 14 40 40S62 66 74 34 92 22 96 46s22 10 34-10 20-2 26 8 22 4 30-8', nombre: x.cliente, h: termino } }
}
export type Punto = 'llegada' | 'medias' | 'cortado' | 'firma' | 'enviada'
/** Deja una visita en un punto concreto, para enseñarla sin recorrerla: recién llegado, a medias, con el corte hecho o solo con la firma por delante. */
export function hastaPunto(id: string, x: Item, tipo: string, ahora: number, punto: Punto): Trabajo {
  const c = contextoDe(x), P = pasosDe(plantillaDe(x, tipo, ahora), c), L = puestosDe(P, c, x), l = leerInversor(x, ahora - 0.7), llego = +(ahora - (punto === 'llegada' ? 0 : 0.7)).toFixed(3); let t: Trabajo = { ...nuevo(id), fase: 'sitio', salio: llego - 0.4, llego, paso: 'llegada' }
  if (l) t = conLectura(t, P, c, { ...l, h: llego })
  const de = (q: Puesto, k: 'H' | 'V' | 'K', h: number) => { const C = new Set(q[k].filter((z) => k !== 'H' || punto !== 'medias' || !alFinal(z)).map((z) => z.clave)); for (const p of P) if (!p.clase && camposDe(p, c).some((z) => C.has(z.clave))) t = rellena(p, P, t, x, h, (z) => C.has(z.clave)) }
  if (punto === 'llegada') return t
  L.forEach((q, i) => { if (q.id !== 'corte' && q.id !== 'cierre' && (punto !== 'medias' || i < 4)) de(q, 'H', llego + 0.05 * (i + 1)) })
  if (punto === 'medias') return { ...t, paso: L[4]!.id }
  const corta = P.find((p) => p.clase === 'corta'); if (corta) t = rellena(corta, P, t, x, ahora - 0.25); if (punto === 'cortado') return { ...t, paso: L.find((q) => q.id === 'bateria' && q.K.length)?.id ?? L.find((q) => q.K.length)?.id ?? 'cierre' }
  L.forEach((q) => { de(q, 'V', ahora - 0.2); de(q, 'K', ahora - 0.15) }); if (corta) t = rellena(P.find((p) => p.clase === 'enciende')!, P, t, x, ahora - 0.08); de(L.find((q) => q.id === 'cierre')!, 'H', ahora - 0.05)
  t = { ...t, paso: 'cierre', piezas: x.estado === 'falla' ? { mc4: 2 } : {}, propuestas: [{ id: 'p1', tipo: 'mejora', que: 'Protector de sobretensión', n: 1, por: 'Cuida el inversor de los picos de la calle' }] }
  return punto === 'enviada' ? { ...t, fase: 'enviada', termino: ahora, resumen: borradorDe(x, t, tipo === 'Correctiva'), firma: { trazo: 'M12 52C28 18 44 14 40 40S62 66 74 34 92 22 96 46s22 10 34-10 20-2 26 8 22 4 30-8', nombre: x.cliente, h: ahora } } : t
}
