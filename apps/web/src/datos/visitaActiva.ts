import { useMemo, useState } from 'react'
import { usar, type Papel } from '../contexto'
import type { Trazo } from '../lapiz.ts'
import { deTs, diaDe as diaDeFecha } from '../fuentes/real/adaptar/tiempo.ts'
import { falloDe, hora, leer, mandar, quien, recibir } from '../fuentes/real/tienda.ts'
import { TIPO } from '../fuentes/real/adaptar/flota.ts'
import { uuid } from '../fuentes/real/uuid.ts'
import { alAbrir, alCerrar, alPrevio, alProbar, vivoCerca, vivosDe, type Donde, type Vivo } from './corte.ts'
import { casoDe, fechaHace, historialDe, type Caso } from './ficha.ts'
import { linkDeItem, sistemaDe, type Item } from './flota.ts'
import { efectos, tocaDe, type CasoProblema, type Efecto, type ParadaDia } from './jornada.ts'
import { num, reloj } from './modelo.ts'
import { cuando, mediaRinde, rindeDe } from './negocio.ts'
import { diasDeEnergia, fichaDe, ultimaDe, type Equipo } from './sistemas.ts'
import { abiertaDe, ahora as ahoraMismo, cambia, cambiaEquipo, diaDe, diaVisita, diasPara, dura, empieza, entraEn, envia, guardaFoto, marcaHecho, noPuedo, pasaA, porQueVa, sumadosA, quitaCambio, quitaFoto, saleDe, SIN, SUMADO, suelta, supon, suponDejada, trabajoDe, useSenal, useTrabajos, type Abierta, type DiaPosible } from './trabajos.ts'
import { avance, borradorDe, camposDe, contesta, corteDePlantilla, corteEn, cuentaDe, propuestasPara, puestosCon, sugiere, type Aplazado, type CambioV, type Contexto, type Cuenta, type EstadoCorte, type Falta, type HallazgoV, type PasoV, type PropuestaV, type Puesto, type PuestoId, type Respuesta, type Trabajo } from './visita.ts'

/** Todo lo que enseña una visita, en un solo objeto. La pantalla no llama a nadie más. */
export interface DatosVisita {
  /** Nadie ha revisado el corte: lo que lo necesita se queda para otra visita, y aquí está qué es. Nulo: revisado, o no hay nada que tocar. */
  aplazado: Aplazado[] | null
  id: string; item: Item; tipo: string; motivo: string; titulo: string; tecnico: string
  /** Hora de ahora, en decimales. La de verdad: sin señal también corre. */
  ahora: number
  dia: ParadaDia[]; yo: ParadaDia | null; sigue: ParadaDia | null; /** Otra visita abierta que hay que cerrar antes. */ otra: ParadaDia | null
  /** Si aún no toca, qué día es: «Mañana», «Jueves 14». */
  otroDia: string | null
  caso: Caso | null; equipos: Equipo[]
  P: PasoV[]; c: Contexto; t: Trabajo; corte: PasoV | undefined; estadoCorte: EstadoCorte; avance: number
  /** Los cables que tienen tensión con lo que hay abierto ahora mismo, y dónde probar el multímetro. */
  vivos: Vivo[]; cerca: { u: 'CA' | 'CC'; donde: string; v: number | null }[]
  /** Los puestos de esta visita, cuánto lleva cada uno y cuál conviene ahora. `faltan`: todo lo que impide cerrar, con su puesto. */
  L: Puesto[]; cuentas: Record<string, Cuenta>; puesto: Puesto; sigueP: Puesto | null; faltan: (Falta & { puesto: PuestoId })[]
  /** Lo que ya se sabe de cada puesto antes de mirarlo: lo que dijo el cliente, la vez pasada y lo que da el Link. */
  sabe: Partial<Record<PuestoId, { frase?: { de: string; t: string }[]; datos?: [nombre: string, valor: string][] }>>
  /** Lo que se midió la vez pasada, por clave. */
  antes: Record<string, { v: number; t: string }>
  /** El inversor contesta: hay Link y señal. */
  lee: 'si' | 'sin-senal' | 'sin-link'; leyendo: boolean
  /** Por qué se va. Con `sin`, no quedó resuelto; dentro, qué faltó. */
  motivos: { id: string; texto: string; sin: string | null }[]
  /** Lo que se sumó después de ponerla. `quedo` nulo: sin contestar, y así no se puede enviar. */
  sumados: { id: string; texto: string; quedo: boolean | null }[]
  propuestas: { tipo: 'mejora' | 'expansion'; que: string; por: string }[]; piezas: { valor: string; etiqueta: string }[]; borrador: string
  senal: boolean; cola: number
}
export interface AccionesVisita {
  salgo: () => void; llegue: () => void; envia: () => void
  /** Los días a los que se puede pasar, con lo que ya tienen. */ otrosDias: () => DiaPosible[]; /** Solo antes de ir. */ mover: (dia: number) => void
  paso: (id: string) => void; responde: (clave: string, v: Respuesta) => void; leer: (arreglado?: boolean) => void
  foto: (campo: string, /** La imagen; el prototipo la dibuja. */ url?: string) => void; quitaFoto: (id: string) => void
  previo: (id: string, si: boolean) => void; corta: (id: string, si: boolean) => void; enciende: (id: string, si: boolean) => void
  /** El multímetro marca, o no, en algo vivo. */
  prueba: (ok: boolean) => void; mide: (d: Donde, v: number) => void; /** Los minutos que dice la etiqueta. */ espera: (min: number | undefined) => void; /** Solo para la demo del prototipo. */ adelanta: () => void
  /** Entrar y salir de la visita: al salir, lo medido deja de valer. */
  aqui: (si: boolean) => void; apagado: (motivo: string | undefined) => void
  seguro: (id: string) => void; cambio: (c: CambioV) => void; quitaCambio: (id: string) => void; nota: (puesto: string, t: string) => void; marca: (foto: string, trazos: Trazo[]) => void; aMano: (puesto: string, trazos: Trazo[]) => void; entra: (en: Trabajo['en']) => void
  hallazgo: (h: HallazgoV) => void; quitaHallazgo: (id: string) => void; propone: (p: PropuestaV) => void; quitaPropuesta: (id: string) => void
  pieza: (id: string, n: number) => void; lleva: (id: string) => void; resumen: (t: string | undefined) => void; firma: (f: Trabajo['firma']) => void
  /** Cómo quedaría el día antes de aceptar el remedio. */
  prevee: (caso: CasoProblema, o?: { extra?: number; suelta?: string[] }) => Efecto[]
  problema: (caso: CasoProblema, detalle: string, o?: { extra?: number; suelta?: string[] }) => void
  /** Solo para la demo del prototipo. */
  rellena: (puesto: string) => void
}
/** El identificador nace aquí y es el mismo en el servidor. */
export const nuevoId = (_que: string) => uuid()

/** Las de siempre, y las que se cargaron para esta visita. */
export const COMUNES: [string, string][] = [['mc4', 'Conector MC4'], ['fusibles', 'Fusible gPV 15 A'], ['protector', 'Protector de sobretensión']]
const piezasDe = (a: Abierta) => { const L = (a.v.llevar ?? []).filter((l) => l.tipo === 'pieza').map((l) => ({ valor: l.id, etiqueta: l.nombre })); return [...L, ...COMUNES.filter(([k]) => !L.some((l) => l.valor === k)).map(([valor, etiqueta]) => ({ valor, etiqueta }))] }
/** Lo que se midió en la última visita a ese sistema. Los equipos llevan el mismo nombre de una a otra. */
function anteriores(a: Abierta): Record<string, { v: number; t: string }> {
  const h = historialDe(a.x).find((q) => q.que === 'visita' && q.visita && q.visita !== a.v.id), v = h?.visita ? leer('visita', { id: h.visita }, 6 * 3_600_000) : undefined
  return v ? Object.fromEntries(Object.entries(v.respuestas).flatMap(([k, x]) => (typeof x === 'number' ? [[k, { v: x, t: fechaHace(h!.hace, false) }]] : []))) : {}
}
/** Por qué aún no se puede enseñar una visita: falta que llegue, o no se pudo. */
export function esperaDe(id: string): { t: string } | null { if (!id) return { t: 'Esa visita no está en tu agenda.' }; const e = falloDe('visita', { id }); return e ? { t: e.estado === 0 ? 'Sin señal, y esta visita no se había abierto en este aparato.' : e.message } : null }

export function usarVisita(id: string): { d: DatosVisita; hacer: AccionesVisita } | null {
  const { ahora: cada, avisar } = usar(), T = useTrabajos(), S = useSenal(), [leyendo, lee] = useState(false), a = abiertaDe(id), t = trabajoDe(id), ahora = ahoraMismo().h
  const fijo = useMemo(() => { if (!a) return null; const { x, P, c, titulo, aplazado } = a, k = diasDeEnergia(x.id).find((q) => q.k === 0); const L = puestosCon(P, c, aplazado); return { c, P, L, titulo, aplazado, caso: casoDe(x, cada), sabe: conPendiente(sabeDe(a, cada), a, L), equipos: sistemaDe(x).equipos, propuestas: propuestasPara(x, { solCalle: k?.entregada ?? null, comprada: k?.comprada ?? null }), antes: anteriores(a), piezas: piezasDe(a) } }, [a, cada])
  const cuentas = useMemo(() => (fijo && t ? Object.fromEntries(fijo.L.map((q) => [q.id, q.id === 'corte' && fijo.aplazado ? { hecho: 0, de: 1, ojo: false, candado: true, F: [] } : cuentaDe(q, fijo.P, t)])) : {}), [fijo, t])
  const dia = useMemo(() => diaDe(diaVisita(id)), [id, T]) // eslint-disable-line
  if (!a || !t || !fijo) return null
  const { v, x: item } = a, cual = diaVisita(id), yo = dia.find((p) => p.id === id) ?? null, toca = tocaDe(dia), i = yo ? dia.indexOf(yo) : -1, sigue = dia.slice(i + 1).find((p) => p.estado === 'falta') ?? null
  const corte = corteDePlantilla(fijo.P), puesto = fijo.L.find((q) => q.id === t.paso) ?? fijo.L[0]!, conLink = !!fichaDe(item.id)?.sistema.monitoreo || t.lecturas.length > 0, tipo = TIPO[v.tipo]
  const motivos = porQueVa(id).map((q) => ({ ...q, sin: t.notas[SIN + q.id] ?? null })), faltan = motivos.filter((q) => q.sin !== null)
  const sumados = sumadosA(id).map((q) => ({ ...q, quedo: t.notas[SUMADO + q.id] === 'si' ? true : t.notas[SUMADO + q.id] === 'no' ? false : null })), noQuedo = sumados.filter((q) => q.quedo === false)
  // Cada una sin contestar falta como cualquier otra pregunta del cierre: sin ella no se envía.
  const sinDecir = sumados.filter((q) => q.quedo === null).map((q) => ({ paso: 'cierre', clave: SUMADO + q.id, texto: `¿Quedó hecho? ${q.texto}` })), cierre = cuentas.cierre
  const C = sumados.length && cierre ? { ...cuentas, cierre: { ...cierre, de: cierre.de + sumados.length, hecho: cierre.hecho + sumados.length - sinDecir.length, F: [...sinDecir, ...cierre.F] } } : cuentas
  const queda = [...faltan, ...noQuedo].map((q) => q.texto.toLowerCase())
  const d: DatosVisita = { motivos, id, item, tipo, sumados, motivo: [v.motivo, ...sumados.map((q) => q.texto)].filter(Boolean).join('. '), ...fijo, tecnico: quien.yo?.nombre ?? '', ahora, dia, yo, sigue, otra: toca && toca.id !== id && (toca.estado === 'sitio' || toca.estado === 'camino') ? toca : null, otroDia: cual > 0 ? cuando(cual) : null, t, corte, estadoCorte: corteEn(corte, t), vivos: corte ? vivosDe(item, t.abierto, t.cerrado, ahora) : [], cerca: corte?.plan ? vivoCerca(item, corte.plan, ahora) : [], cuentas: C, puesto, sigueP: sugiere(fijo.L, fijo.P, t, puesto.id), faltan: fijo.L.flatMap((q) => C[q.id]!.F.map((f) => ({ ...f, puesto: q.id }))), avance: avance(fijo.P, fijo.c, t), lee: !conLink ? 'sin-link' : S.senal ? 'si' : 'sin-senal', leyendo, borrador: [borradorDe(fijo.c, t, fijo.aplazado), queda.length && `Queda sin resolver: ${queda.join('; ')}.`].filter(Boolean).join(' '), senal: S.senal, cola: S.cola }
  const pon = (f: (t: Trabajo) => Trabajo) => cambia(id, f), P = fijo.P, rotulo = (campo: string) => P.flatMap((p) => camposDe(p, fijo.c)).find((h) => h.clave === campo)?.etiqueta ?? fijo.L.find((q) => campo.startsWith(`+${q.id}`))?.nombre ?? 'Foto'
  const lectura = async () => { if (d.lee !== 'si' || leyendo) return; lee(true); try { recibir('visita', { id }, await mandar('releerVisita', { id })) } catch (e) { avisar(e instanceof Error ? e.message : 'El inversor no responde') } finally { lee(false) } }
  const hacer: AccionesVisita = {
    otrosDias: () => diasPara(id),
    mover: (n) => { const q = diasPara(id).find((x) => x.dia === n), u = pasaA(id, n); if (u && q) avisar(`${item.nombre} pasa a${n === 1 ? ' ' : 'l '}${q.nombre.toLowerCase()}`, u) },
    salgo: () => avisar(`En camino a ${item.nombre}`, marcaHecho(id, 'salgo')),
    // Al empezar, el servidor pone solo lo que ya dice el inversor.
    llegue: () => { const u = marcaHecho(id, 'llegue'); empieza(id); pon((q) => ({ ...q, paso: 'llegada' })); avisar(`Llegada a las ${reloj(ahora)}`, u) },
    envia: () => { if (!sinDecir.length) void envia(id, { resumen: t.resumen || d.borrador, resueltos: [...motivos.filter((q) => q.sin === null), ...sumados.filter((q) => q.quedo)].map((q) => q.id), nota: [...faltan.map((q) => [q.texto, q.sin?.trim()].filter(Boolean).join(': ')), ...noQuedo.map((q) => `${q.texto}: no quedó hecho`)].join('. ') }) },
    paso: (p) => { pon((q) => ({ ...q, paso: p })) },
    responde: (k, x) => { pon((q) => contesta(q, P, k, x)) },
    leer: () => void lectura(),
    foto: (campo, url) => { if (url) void guardaFoto(id, campo, rotulo(campo), url) },
    quitaFoto: (f) => avisar('Foto borrada', quitaFoto(id, f)),
    previo: (k, si) => { pon((q) => alPrevio(q, k, si, ahora)) },
    corta: (k, si) => { if (corte?.plan) pon((q) => alAbrir(q, corte.plan!, k, si, ahora, Date.now())) },
    enciende: (k, si) => { pon((q) => ({ ...alCerrar(q, k, si, ahora, Date.now()), apagado: undefined })) },
    prueba: (ok) => { pon((q) => alProbar(q, { q: 'vivo', ok, h: ahora, ms: Date.now() })) },
    mide: (en, x) => { pon((q) => alProbar(q, { q: 'mide', en, v: x, h: ahora, ms: Date.now() })) },
    espera: (m) => { pon((q) => ({ ...q, esperaMin: m })) },
    adelanta: () => {},
    aqui: (si) => (si ? entraEn(id) : saleDe(id)),
    apagado: (m) => { pon((q) => ({ ...q, apagado: m })) },
    seguro: (k) => { pon((q) => ({ ...q, seguro: q.seguro.includes(k) ? q.seguro.filter((z) => z !== k) : [...q.seguro, k] })) },
    cambio: (x) => cambiaEquipo(id, x),
    quitaCambio: (x) => avisar('Cambio quitado', quitaCambio(id, x)),
    nota: (k, x) => { pon((q) => { const n = { ...q.notas }; x ? (n[k] = x) : delete n[k]; return { ...q, notas: n } }) },
    marca: (f, M) => { pon((q) => ({ ...q, fotos: q.fotos.map((z) => (z.id === f ? { ...z, marcas: M.length ? M : undefined } : z)) })) },
    aMano: (k, M) => { pon((q) => { const m = { ...q.manos }; M.length ? (m[k] = M) : delete m[k]; return { ...q, manos: m } }) },
    // En qué aparato se tocó por última vez no lo guarda la API: no se dice.
    entra: () => {},
    hallazgo: (h) => { pon((q) => ({ ...q, hallazgos: [...q.hallazgos.filter((z) => z.id !== h.id && (!h.campo || z.campo !== h.campo)), h] })) },
    quitaHallazgo: (h) => avisar('Avería quitada', pon((q) => ({ ...q, hallazgos: q.hallazgos.filter((z) => z.id !== h) }))),
    propone: (p) => { pon((q) => ({ ...q, propuestas: [...q.propuestas.filter((z) => z.id !== p.id), p] })) },
    quitaPropuesta: (p) => { pon((q) => ({ ...q, propuestas: q.propuestas.filter((z) => z.id !== p) })) },
    pieza: (k, n) => { pon((q) => { const z = { ...q.piezas }; n > 0 ? (z[k] = n) : delete z[k]; return { ...q, piezas: z } }) },
    lleva: (k) => { pon((q) => ({ ...q, lleva: q.lleva.includes(k) ? q.lleva.filter((z) => z !== k) : [...q.lleva, k] })) },
    resumen: (x) => { pon((q) => ({ ...q, resumen: x })) },
    firma: (f) => { pon((q) => ({ ...q, firma: f })) },
    prevee: (caso, o = {}) => efectos(dia, caso === 'tiempo' ? supon(id, { minutos: ((yo?.dura ?? 2) + (o.extra ?? 0)) * 60, sin: o.suelta }) : caso === 'no_puedo' ? supon(id, { deja: true }) : suponDejada(id, caso === 'nadie' ? 'nadie' : 'termine')),
    problema: (caso, detalle, o = {}) => {
      const U: (() => void)[] = []
      if (caso === 'tiempo') { const antes = (yo?.dura ?? 2) * 60; dura(id, antes + (o.extra ?? 0) * 60); U.push(() => dura(id, antes)); for (const s of o.suelta ?? []) { const f = suelta(s, `Se alarga la visita a ${item.nombre}`); if (f) U.push(f) } }
      else { if (caso === 'nadie') U.push(marcaHecho(id, 'nadie', { nota: detalle })); else if (caso === 'pieza' || t.llego !== undefined) U.push(marcaHecho(id, 'termine', { resueltos: [], nota: detalle || 'No pudo seguir' })); if (caso === 'no_puedo') U.push(noPuedo(id, detalle)) }
      avisar(caso === 'tiempo' ? (o.suelta?.length ? (o.suelta.length === 1 ? 'Una visita vuelve a la oficina' : `${o.suelta.length} visitas vuelven a la oficina`) : 'La oficina ya lo ve') : 'La visita vuelve a la oficina', () => [...U].reverse().forEach((f) => f()))
    },
    rellena: () => {},
  }
  return { d, hacer }
}
const sabeDe = (a: Abierta, ahora: number): DatosVisita['sabe'] => {
  const { x, v } = a, f = fichaDe(x.id), s = sistemaDe(x), k = linkDeItem(x), u = ultimaDe(x.id), l = u?.vale ? u.l.valores : {}, h = historialDe(x).find((z) => z.que === 'visita' && z.visita !== v.id), W = l['pv.potencia'], m = mediaRinde(rindeDe(x, ahora))
  const g = (id: string): [string, string][] => { const e = s.equipos.find((z) => z.id === id); return e && Number.isFinite(e.garantia) ? [['Garantía', e.garantia > 0 ? (e.garantia * 365 < 90 ? `${Math.ceil(e.garantia * 365)} ${e.garantia * 365 <= 1 ? 'día' : 'días'}` : e.garantia < 2 ? `${Math.round(e.garantia * 12)} meses` : `${num(e.garantia, 0)} años`) : 'Vencida']] : [] }
  const dato = (n: string, q: unknown, w: string, dec = 0): [string, string][] => (typeof q !== 'number' || !Number.isFinite(q) ? [] : [[n, `${num(q, dec)}${w ? ` ${w}` : ''}`]])
  return {
    llegada: { frase: [...(v.motivo ? [{ de: v.solicitudId ? x.cliente : 'Motivo', t: v.motivo }] : []), ...(h?.detalle ? [{ de: `Visita anterior, ${fechaHace(h.hace, false)}`, t: h.detalle }] : [])], datos: h && !h.detalle ? [['Visita anterior', fechaHace(h.hace, false)]] : [] },
    paneles: { datos: [...dato('Rinden, 7 días', m === null ? null : m * 100, '%'), ...g('paneles')] },
    inversor: { datos: [...dato('Ahora', typeof W === 'number' ? W / 1000 : null, 'kW', 1), ...dato('Temperatura', l['inversor.temperatura'], '°C'), ...g('inversor')] },
    bateria: { datos: [...dato('Carga', l['bateria.soc'], '%'), ...dato('Salud', l['bateria.soh'], '%'), ...dato('Ciclos', l['bateria.ciclos'], ''), ...g('bateria')] },
    link: { datos: !f?.sistema.monitoreo ? [] : k.enLinea ? [...dato('Señal', k.dbm, 'dBm'), ...dato('Lecturas que llegan', k.llegan, '%', 1), ...(k.hace === '—' ? [] : [['Última', `hace ${k.hace}`] as [string, string]])] : f.sistema.monitoreo.ultimaLectura ? [['Última lectura', `el ${fechaHace(hora.dia - deTs(f.sistema.monitoreo.ultimaLectura, hora.zona).dia, false)}`]] : [] },
  }
}
/** Lo que las visitas anteriores dejaron sin mirar, en su puesto y con su porqué. */
function conPendiente(S: DatosVisita['sabe'], a: Abierta, L: Puesto[]): DatosVisita['sabe'] {
  const r = { ...S }
  for (const p of L) {
    const suyo = (a.v.porRevisar ?? []).filter((q) => [...p.H, ...p.V, ...p.K].some((h) => h.clave === q.clave))
    const frase = [...new Set(suyo.map((q) => q.fecha))].map((f) => ({ de: `Sin revisar, ${fechaHace(hora.dia - diaDeFecha(f), false)}`, t: suyo.filter((q) => q.fecha === f).map((q) => `${q.campo}: ${q.motivo.charAt(0).toLowerCase()}${q.motivo.slice(1)}`).join('. ') }))
    if (frase.length) r[p.id] = { ...r[p.id], frase: [...(r[p.id]?.frase ?? []), ...frase] }
  }
  return r
}
/** La visita de hoy de un sistema para este técnico, si la hay. Es lo que abre «Visitar» desde la ficha. */
export function visitaHoy(papel: Papel, sistema: string, _ahora: number): string | null { return papel !== 'tecnico' ? null : diaDe(0).find((p) => p.item.id === sistema && p.estado !== 'hecha' && p.estado !== 'no')?.id ?? null }
