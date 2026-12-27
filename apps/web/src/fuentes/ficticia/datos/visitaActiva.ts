import { CASO } from './casos.ts'
import { useEffect, useMemo, useState } from 'react'
import { usar, type Papel } from '../../../contexto'
import { alAbrir, alCerrar, alPrevio, alProbar, minutosDe, quedaEspera, vivoCerca, vivosDe, type Donde, type Vivo } from './corte.ts'
import { calladoHace, FLOTA, linkDeItem, sistemaDe, type Item } from './flota.ts'
import { caidoDe, stringsDe, type Equipo } from './sistemas.ts'
import { casoDe, fechaHace, historialDe, type Caso } from './ficha.ts'
import { efectos, jornadaDe, tocaDe, type CasoProblema, type Efecto, type ParadaDia } from './jornada.ts'
import { num, reloj } from './modelo.ts'
import { cuando, itemDe, lee as negocio, mediaRinde, mover as pasa, rindeDe, tecnico } from './negocio.ts'
import { anteriorDe, avance, borradorDe, camposDe, conLectura, contesta, contextoDe, corteDePlantilla, corteEn, leerInversor, nuevo, pasosDe, plantillaDe, propuestasPara, puestosDe, cuentaDe, sugiere, type CambioV, type Cuenta, type Puesto, type PuestoId, type Contexto, type EstadoCorte, type Falta, type FotoV, type HallazgoV, type PasoV, type PropuestaV, type Respuesta, type Trabajo } from './visita.ts'
import { rellena } from './visitaDemo.ts'
import type { Trazo } from '../../../lapiz.ts'
import { cambia, diaDe, diaVisita, entraEn, hechosDe, saleDe, trabajoDe, useSenal, useTrabajos, visitasDe, YO } from './trabajos.ts'

/** Todo lo que enseña una visita, en un solo objeto. La pantalla no llama a nadie más: en la app, esto lo arma `useVisitaActiva`. */
export interface DatosVisita {
  id: string; item: Item; tipo: string; motivo: string; titulo: string; tecnico: string
  /** Hora de ahora, en decimales. */
  ahora: number
  dia: ParadaDia[]; yo: ParadaDia | null; sigue: ParadaDia | null; /** Otra visita abierta que hay que cerrar antes. */ otra: ParadaDia | null
  /** Si aún no toca, qué día es: «Mañana», «Jueves 14». */
  otroDia: string | null
  caso: Caso | null; equipos: Equipo[]
  /** Nadie ha revisado el corte de este sistema: lo que lo necesita se queda para otra visita, y aquí está qué es. Nulo, que es lo normal: revisado. */
  aplazado: { puesto: PuestoId; nombre: string; que: string[] }[] | null
  P: PasoV[]; c: Contexto; t: Trabajo; corte: PasoV | undefined; estadoCorte: EstadoCorte; avance: number
  /** Los cables que tienen tensión con lo que hay abierto ahora mismo, y dónde probar el multímetro. */
  vivos: Vivo[]; cerca: { u: 'CA' | 'CC'; donde: string; v: number }[]
  /** Los puestos de esta visita, cuánto lleva cada uno y cuál conviene ahora. `faltan`: todo lo que impide cerrar, con su puesto. */
  L: Puesto[]; cuentas: Record<string, Cuenta>; puesto: Puesto; sigueP: Puesto | null; faltan: (Falta & { puesto: PuestoId })[]
  /** Lo que ya se sabe de cada puesto antes de mirarlo: lo que dijo el cliente, la vez pasada y lo que da el Link. */
  sabe: Partial<Record<PuestoId, { frase?: { de: string; t: string }[]; datos?: [nombre: string, valor: string][] }>>
  /** Lo que se midió la vez pasada, por clave. */
  antes: Record<string, { v: number; t: string }>
  /** El inversor contesta: hay Link en línea y señal. */
  lee: 'si' | 'sin-senal' | 'sin-link'; leyendo: boolean
  /** En la app, por qué se va y qué no quedó. Aquí no se pregunta. */
  motivos: { id: string; texto: string; sin: string | null }[]
  sumados: { id: string; texto: string; quedo: boolean | null }[]
  propuestas: { tipo: 'mejora' | 'expansion'; que: string; por: string }[]; piezas: { valor: string; etiqueta: string }[]; borrador: string
  senal: boolean; cola: number
}
export interface AccionesVisita {
  salgo: () => void; llegue: () => void; envia: () => void
  /** Los días a los que se puede pasar, con lo que ya tienen. */ otrosDias: () => { dia: number; nombre: string; hay: number; h: number | null; noCabe: boolean }[]; /** Solo antes de ir. */ mover: (dia: number) => void
  paso: (id: string) => void; responde: (clave: string, v: Respuesta) => void; leer: (arreglado?: boolean) => void
  foto: (campo: string) => void; quitaFoto: (id: string) => void
  previo: (id: string, si: boolean) => void; corta: (id: string, si: boolean) => void; enciende: (id: string, si: boolean) => void
  /** El multímetro marca, o no, en algo vivo. */
  prueba: (ok: boolean) => void; mide: (d: Donde, v: number) => void; /** Los minutos que dice la etiqueta. */ espera: (min: number | undefined) => void; /** Solo para la demo. */ adelanta: () => void
  /** Entrar y salir de la visita: al salir, lo medido deja de valer. */
  aqui: (si: boolean) => void; apagado: (motivo: string | undefined) => void
  seguro: (id: string) => void; cambio: (c: CambioV) => void; quitaCambio: (id: string) => void; nota: (puesto: string, t: string) => void; marca: (foto: string, trazos: Trazo[]) => void; aMano: (puesto: string, trazos: Trazo[]) => void; entra: (en: Trabajo['en']) => void
  hallazgo: (h: HallazgoV) => void; quitaHallazgo: (id: string) => void; propone: (p: PropuestaV) => void; quitaPropuesta: (id: string) => void
  pieza: (id: string, n: number) => void; lleva: (id: string) => void; resumen: (t: string | undefined) => void; firma: (f: Trabajo['firma']) => void
  /** Cómo quedaría el día antes de aceptar el remedio. */
  prevee: (caso: CasoProblema, o?: { extra?: number; suelta?: string[] }) => Efecto[]
  problema: (caso: CasoProblema, detalle: string, o?: { extra?: number; suelta?: string[] }) => void
  /** Solo para la demo: contesta lo que falte de un puesto. */
  rellena: (puesto: string) => void
}
const uno = (() => { let n = 0; return (p: string) => `${p}${Date.now().toString(36)}${n++}` })()
export const nuevoId = uno

export function usarVisita(id: string): { d: DatosVisita; hacer: AccionesVisita } | null {
  const { ahora, avisar } = usar(), T = useTrabajos(), S = useSenal(), [leyendo, lee] = useState(false)
  const v = negocio().visitas.find((q) => q.id === id), item = v ? itemDe(v.sistema) : undefined
  const t = useMemo(() => trabajoDe(id, ahora), [id, ahora, T]) // eslint-disable-line
  const entero = useMemo(() => { if (!v || !item) return null; const c = contextoDe(item), pl = plantillaDe(item, v.tipo, t.llego ?? ahora), P = pasosDe(pl, c); return { c, P, L: puestosDe(P, c, item), titulo: pl.titulo.replace(/ \(demo\)$/, ''), caso: casoDe(item, ahora), sabe: sabeDe(item, ahora), equipos: sistemaDe(item).equipos, propuestas: propuestasPara(item, ahora), antes: Object.fromEntries(P.flatMap((p) => camposDe(p, c)).flatMap((h) => { const a = anteriorDe(item, h.clave); return a ? [[h.clave, a]] : [] })), piezas: P.find((p) => p.id === 'arreglo')?.campos.find((q) => q.id === 'piezas')?.opciones ?? [{ valor: 'mc4', etiqueta: 'Conector MC4' }, { valor: 'fusible', etiqueta: 'Fusible gPV 15 A' }, { valor: 'protector', etiqueta: 'Protector de sobretensión' }] } }, [id, t.llego]) // eslint-disable-line
  const aplazado = useMemo(() => (CASO !== 'sinrevisar' || !entero ? null : entero.L.filter((q) => q.id !== 'corte' && q.K.length).map((q) => ({ puesto: q.id, nombre: q.nombre, que: [...new Set(q.K.map((h) => h.campo.etiqueta))] }))), [entero])
  const fijo = useMemo(() => (entero && aplazado ? { ...entero, L: entero.L.map((q) => (q.id === 'corte' ? { ...q, H: [], V: [], K: [] } : { ...q, K: [] })) } : entero), [entero, aplazado])
  const plan = fijo && corteDePlantilla(fijo.P)?.plan, espera = !!plan && corteEn(corteDePlantilla(fijo!.P), t) === 'espera', [, tic] = useState(0)
  // Se mira la hora de verdad cada segundo: un temporizador largo se para si la tableta se duerme.
  useEffect(() => { if (!espera || !plan) return; const r = setInterval(() => { if (quedaEspera(plan, t, Date.now()) === 0) tic((n) => n + 1) }, 1000); return () => clearInterval(r) }, [espera, plan, t]) // eslint-disable-line
  if (!v || !item || !fijo) return null
  const dia = diaDe(diaVisita(v), ahora), yo = dia.find((p) => p.id === id) ?? null, toca = tocaDe(dia), i = yo ? dia.indexOf(yo) : -1, sigue = dia.slice(i + 1).find((p) => p.estado === 'falta') ?? null
  const corte = corteDePlantilla(fijo.P), cuentas = Object.fromEntries(fijo.L.map((q) => [q.id, q.id === 'corte' && aplazado ? { hecho: 0, de: 1, ojo: false, candado: true, F: [] } : cuentaDe(q, fijo.P, t)])), puesto = fijo.L.find((q) => q.id === t.paso) ?? fijo.L[0]!, conLink = item.estado !== 'sindatos' || t.lecturas.length > 0
  const d: DatosVisita = { motivos: [], sumados: [], id, item, tipo: v.tipo, motivo: v.motivo, aplazado, ...fijo, tecnico: tecnico(YO).nombre, ahora, dia, yo, sigue, otra: toca && toca.id !== id && (toca.estado === 'sitio' || toca.estado === 'camino') ? toca : null, otroDia: diaVisita(v) > 0 ? cuando(v.dia) : null, t, corte, estadoCorte: corteEn(corte, t), vivos: vivosDe(item, t.abierto, t.cerrado, ahora), cerca: corte?.plan ? vivoCerca(item, corte.plan, ahora) : [], cuentas, puesto, sigueP: sugiere(fijo.L, fijo.P, t, puesto.id), faltan: fijo.L.flatMap((q) => cuentas[q.id]!.F.map((f) => ({ ...f, puesto: q.id }))), avance: avance(fijo.P, fijo.c, t), lee: !conLink ? 'sin-link' : S.senal ? 'si' : 'sin-senal', leyendo, borrador: borradorDe(item, t, v.tipo === 'Correctiva' && item.estado !== 'bien'), senal: S.senal, cola: S.cola }
  const pon = (f: (t: Trabajo) => Trabajo) => cambia(id, f, t), P = fijo.P, c = fijo.c
  /** Volver a leer no pisa lo escrito a mano; en correctivas, la segunda lectura es la del arreglo. */
  const lectura = (arreglado = false) => { const l = leerInversor(item, ahora, arreglado); if (l) pon((q) => conLectura(q, P, c, l)) }
  const hechosCon = (caso: CasoProblema, o: { extra?: number; suelta?: string[] } = {}) => { const H = { ...hechosDe(0, ahora) }; if (caso === 'tiempo') { H[id] = { ...H[id], extra: (o.extra ?? 0) + (t.extra ?? 0) } } else H[id] = { ...H[id], problema: { caso, h: ahora, detalle: '' } }; for (const s of caso === 'no_puedo' ? dia.filter((p) => p.estado === 'falta').map((p) => p.id) : (o.suelta ?? [])) H[s] = { ...H[s], problema: { caso, h: ahora, detalle: '' } }; return H }
  const hacer: AccionesVisita = {
    otrosDias: () => [1, 2, 3, 4, 5, 6].map((n) => { const L = diaDe(n, ahora).filter((p) => p.id !== id), h = L.length ? Math.min(17, L.at(-1)!.fin + 0.5) : 8; return { dia: n, nombre: cuando(n), hay: L.length, h, noCabe: false } }),
    mover: (n) => { const r = pasa(id, { tecnico: YO, dia: n, hora: 9 }, ahora); avisar(r ? `${item.nombre} pasa a ${cuando(n).toLowerCase()}` : 'Ese día no cabe', r?.deshacer) },
    salgo: () => avisar(`En camino a ${item.nombre}`, pon((q) => ({ ...q, fase: 'camino', salio: ahora }))),
    llegue: () => { const u = pon((q) => ({ ...q, fase: 'sitio', salio: q.salio ?? ahora, llego: ahora, paso: 'llegada' })); if (d.lee === 'si') lectura(); avisar(`Llegada a las ${reloj(ahora)}`, u) },
    envia: () => { pon((q) => ({ ...q, fase: 'enviada', termino: Math.max(ahora, (q.llego ?? ahora) + 0.01), resumen: q.resumen ?? d.borrador })) },
    paso: (p) => { pon((q) => ({ ...q, paso: p })) },
    responde: (k, x) => { pon((q) => contesta(q, P, k, x)) },
    leer: (arreglado) => { if (d.lee !== 'si' || leyendo) return; lee(true); setTimeout(() => { lectura(arreglado); lee(false) }, 900) },
    foto: (campo) => { pon((q) => ({ ...q, fotos: [...q.fotos, { id: uno('f'), campo, h: ahora, n: q.fotos.filter((f) => f.campo === campo).length } satisfies FotoV] })) },
    quitaFoto: (f) => avisar('Foto borrada', pon((q) => ({ ...q, fotos: q.fotos.filter((z) => z.id !== f) }))),
    previo: (k, si) => { pon((q) => alPrevio(q, k, si, ahora)) },
    corta: (k, si) => { pon((q) => alAbrir(q, corte!.plan!, k, si, ahora, Date.now())) },
    enciende: (k, si) => { pon((q) => ({ ...alCerrar(q, k, si, ahora, Date.now()), apagado: undefined })) },
    prueba: (ok) => { pon((q) => alProbar(q, { q: 'vivo', ok, h: ahora, ms: Date.now() })) },
    mide: (en, x) => { pon((q) => alProbar(q, { q: 'mide', en, v: x, h: ahora, ms: Date.now() })) },
    espera: (m) => { pon((q) => ({ ...q, esperaMin: m })) },
    adelanta: () => { pon((q) => ({ ...q, abiertoMs: Date.now() - ((corte?.plan && minutosDe(corte.plan, q)) ?? 5) * 60e3 - 1000, esperaMin: q.esperaMin ?? (corte?.plan?.espera?.min === null ? 5 : undefined) })) },
    aqui: (si) => (si ? entraEn(id) : saleDe(id)),
    apagado: (m) => { pon((q) => ({ ...q, apagado: m })) },
    seguro: (k) => { pon((q) => ({ ...q, seguro: q.seguro.includes(k) ? q.seguro.filter((z) => z !== k) : [...q.seguro, k] })) },
    cambio: (x) => { pon((q) => ({ ...q, cambios: [...q.cambios.filter((z) => z.id !== x.id), x] })) },
    quitaCambio: (x) => avisar('Cambio quitado', pon((q) => ({ ...q, cambios: q.cambios.filter((z) => z.id !== x) }))),
    nota: (k, x) => { pon((q) => { const n = { ...q.notas }; x ? (n[k] = x) : delete n[k]; return { ...q, notas: n } }) },
    marca: (f, M) => { pon((q) => ({ ...q, fotos: q.fotos.map((z) => (z.id === f ? { ...z, marcas: M.length ? M : undefined } : z)) })) },
    aMano: (k, M) => { pon((q) => { const m = { ...q.manos }; M.length ? (m[k] = M) : delete m[k]; return { ...q, manos: m } }) },
    entra: (en) => { if (t.en !== en) pon((q) => ({ ...q, en })) },
    hallazgo: (h) => { pon((q) => ({ ...q, hallazgos: [...q.hallazgos.filter((z) => z.id !== h.id), h] })) },
    quitaHallazgo: (h) => avisar('Avería quitada', pon((q) => ({ ...q, hallazgos: q.hallazgos.filter((z) => z.id !== h) }))),
    propone: (p) => { pon((q) => ({ ...q, propuestas: [...q.propuestas.filter((z) => z.id !== p.id), p] })) },
    quitaPropuesta: (p) => { pon((q) => ({ ...q, propuestas: q.propuestas.filter((z) => z.id !== p) })) },
    pieza: (k, n) => { pon((q) => { const a = { ...q.piezas }; n > 0 ? (a[k] = n) : delete a[k]; return { ...q, piezas: a } }) },
    lleva: (k) => { pon((q) => ({ ...q, lleva: q.lleva.includes(k) ? q.lleva.filter((z) => z !== k) : [...q.lleva, k] })) },
    resumen: (x) => { pon((q) => ({ ...q, resumen: x })) },
    firma: (f) => { pon((q) => ({ ...q, firma: f })) },
    prevee: (caso, o) => efectos(dia, jornadaDe(visitasDe(0), hechosCon(caso, o), ahora, tecnico(YO).base)),
    problema: (caso, detalle, o = {}) => {
      const suelta = caso === 'no_puedo' ? dia.filter((p) => p.estado === 'falta').map((p) => p.id) : (o.suelta ?? []), U: (() => void)[] = []
      if (caso === 'tiempo') { if (o.extra) U.push(pon((q) => ({ ...q, extra: (q.extra ?? 0) + o.extra! }))) } else U.push(pon((q) => ({ ...q, problema: { caso, h: ahora, detalle } })))
      for (const s of suelta) if (s !== id) U.push(cambia(s, (q) => ({ ...q, problema: { caso, h: ahora, detalle } }), nuevo(s)))
      avisar(caso === 'tiempo' ? 'La oficina ya lo ve' : 'La visita vuelve a la oficina', () => [...U].reverse().forEach((f) => f()))
    },
    rellena: (id) => pon((z) => { const q = fijo.L.find((w) => w.id === id)!; if (id === 'corte') return /^(cortado|encendi)/.test(corteEn(corte, z)) ? rellena(P.find((p) => p.clase === 'enciende')!, P, z, item, ahora) : rellena(corte!, P, z, item, ahora); const de = new Set([...q.H, ...q.V, ...q.K].map((h) => h.clave)); return P.filter((p) => !p.clase).reduce((a, p) => (camposDe(p, c).some((h) => de.has(h.clave)) ? rellena(p, P, a, item, ahora, (h) => de.has(h.clave)) : a), z) }),
  }
  return { d, hacer }
}
const sabeDe = (x: Item, ahora: number): DatosVisita['sabe'] => {
  const s = sistemaDe(x), k = linkDeItem(x), l = leerInversor(x, ahora)?.valores ?? {}, q = negocio().solicitudes.filter((z) => z.sistema === x.id && z.estado !== 'cerrada'), h = historialDe(x).find((z) => z.que === 'visita'), g = (id: string): [string, string][] => { const e = s.equipos.find((z) => z.id === id); return e ? [['Garantía', e.garantia > 0 ? (e.garantia < 1 ? `${Math.round(e.garantia * 12)} meses` : `${num(e.garantia, 0)} años`) : 'Vencida']] : [] }, m = mediaRinde(rindeDe(x, ahora)), dato = (n: string, v: number | undefined | null, u: string, dec = 0): [string, string][] => (v === undefined || v === null ? [] : [[n, `${num(v, dec)}${u ? ` ${u}` : ''}`]])
  return {
    llegada: { frase: [...q.map((z) => ({ de: x.cliente, t: z.detalle })), ...(h?.detalle ? [{ de: `Visita anterior, ${fechaHace(h.hace, false)}`, t: [h.titulo, h.detalle].filter(Boolean).join('. ') }] : [])], datos: h && !h.detalle ? [['Visita anterior', fechaHace(h.hace, false)]] : [] },
    paneles: { datos: [...dato('Rinden, 7 días', m === null ? null : m * 100, '%'), ...g('paneles')] },
    inversor: { datos: [...dato('Ahora', l['pv.potencia'], 'kW', 1), ...dato('Temperatura', l['inversor.temperatura'], '°C'), ...g('inversor')] },
    bateria: { datos: [...dato('Carga', l['bateria.soc'], '%'), ...dato('Salud', l['bateria.soh'], '%'), ...dato('Ciclos', l['bateria.ciclos'], ''), ...g('bateria')] },
    link: { datos: k.enLinea ? [...dato('Señal', k.dbm, 'dBm'), ['Lecturas que llegan', `${num(k.llegan, 1)} %`], ['Última', `hace ${k.hace}`]] : [['Última lectura', `hace ${num(calladoHace(ahora), 0)} h`]] },
  }
}
/** La visita de hoy de un sistema para este técnico, si la hay. Es lo que abre «Visitar» desde la ficha. */
export function visitaHoy(papel: Papel, sistema: string, ahora: number): string | null { return papel !== 'tecnico' ? null : diaDe(0, ahora).find((p) => p.item.id === sistema && p.estado !== 'hecha' && p.estado !== 'no')?.id ?? null }
export { FLOTA, caidoDe, stringsDe }
