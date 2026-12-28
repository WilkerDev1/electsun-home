/**
 * Una visita que ya se envió, tal como quedó guardada: el informe que recibe el cliente y, debajo, lo anotado.
 * Cada quien ve lo que la API le manda; lo que no llega no sale.
 */
import type { Api } from '@electsun/contratos'
import { useMemo } from 'react'
import { TIPO } from '../fuentes/real/adaptar/flota.ts'
import { corta, diaDe, local } from '../fuentes/real/adaptar/tiempo.ts'
import { falloDe, hora, leer, quien } from '../fuentes/real/tienda.ts'
import { dDe, type Trazo } from '../lapiz.ts'
import { sistemaDe } from './flota.ts'
import { informeDe, type DatosInforme } from './informe.ts'
import { iniciales } from './negocio.ts'
import { abiertaDe, cambioV, campoDe, SIN, SUMADO, useTrabajos, type Abierta } from './trabajos.ts'
import { COMUNES } from './visitaActiva.ts'
import { camposDe, deNota, esMala, noMedido, nuevo, puestosDe, vacia, type Campo, type FotoV, type HallazgoV, type Respuesta, type Trabajo } from './visita.ts'

export interface DatoCerrado { k: string; t: string; v: string | null; mal: boolean; nota: string | null }
export interface DichoCerrado { /** Falso: nadie lo dijo, y se supone que quedó todo aquello por lo que se iba. */ dicho: boolean; quien: string | null; resueltos: { t: string }[]; pendientes: { t: string; porque: string | null }[]; nota: string | null }
export interface DatosCerrada {
  id: string
  sistema: { id: string; nombre: string }
  /** El técnico la envió y la oficina aún no la ha dado por buena. */
  porValidar: boolean
  informe: DatosInforme
  medido: { t: string; datos: DatoCerrado[] }[]
  notas: { k: string; t: string; texto: string | null; mano: Trazo[] | null }[]
  fotos: { t: string; f: FotoV }[]
  /** Averías que la oficina descartó, con su porqué. */
  descartadas: { k: string; t: string; porque: string }[]
  /** Qué quedó de aquello por lo que se iba: lo del último en irse y, si fueron varios, lo de cada uno. */
  dicho: DichoCerrado[]
  /** Lo que se envió sin contestar, o sin poderse hacer. */
  sinHacer: string[]
  /** Lo que sigue abierto y se puede cotizar. Solo de una visita ya dada por buena: antes el servidor no deja. */
  porCotizar: { id: string; titulo: string }[]
  /** Las otras visitas del mismo viaje. */
  aparte: { id: string; tecnico: string | null; seVe: boolean }[]
  /** Lo anotado fuera de la hoja no se pudo traer: notas, firma y marcas faltan, no es que no las haya. */
  sinAnotado: string | null
}
export type Cerrada = { d: DatosCerrada } | { mal: string } | null

const EQUIPO: Record<string, string> = { panel: 'paneles', inversor: 'inversor', bateria: 'bateria', monitoreo: 'link' }, DE_TIPO: Partial<Record<Api.Hallazgo['tipo'], string>> = { inversor: 'inversor', bateria: 'bateria', monitoreo: 'link' }
/** Las respuestas que ya salen arriba, en el informe. */
const EN_EL_INFORME = new Set(['resumen_cliente', 'proxima_visita'])
const mayuscula = (t: string) => (t ? t[0]!.toUpperCase() + t.slice(1) : t)
const cifra = (v: number) => v.toLocaleString('es-DO', { maximumFractionDigits: 2 }).replace('-', '−')
/** Lo contestado, en palabras. Nulo: no se contestó. */
export function enPalabras(campo: Campo, v: Respuesta | undefined): string | null {
  if (vacia(v)) return null
  if (noMedido(v)) return `No se ${campo.tipo === 'numero' || campo.tipo === 'medicion_inversor' ? 'midió' : 'revisó'}: ${v.noMedido.toLowerCase()}`
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  if (typeof v === 'number') return `${cifra(v)}${campo.unidad ? ` ${campo.unidad}` : ''}`
  return campo.opciones?.find((o) => o.valor === v)?.etiqueta ?? String(v)
}

/** La visita y lo anotado, con la forma que pide la pantalla. */
export function armaCerrada(a: Abierta, C: Api.CampoVisita, sinAnotado: string | null): DatosCerrada {
  const { v, x, P, c, aplazado, strings } = a, r = v.respuestas as Trabajo['r'], H = P.flatMap((p) => camposDe(p, c))
  const texto = (k: string) => { const q = r[k]; return typeof q === 'string' && q.trim() ? q.trim() : null }
  // Las averías. Una que salió de una pregunta lleva en su nota cómo quedó; la que se anotó aparte lo dice ella.
  const propias = v.hallazgos.filter((h) => h.tipo !== 'mejora' && h.tipo !== 'expansion')
  const equipoDe = (h: Api.Hallazgo) => EQUIPO[a.equipos.find((e) => e.id === h.equipoId)?.tipo ?? ''] ?? DE_TIPO[h.tipo] ?? ''
  const campoDeH = (h: Api.Hallazgo) => h.campo ?? `+${equipoDe(h)}:${h.id}`
  const averias = propias.filter((h) => h.estado !== 'descartado').map((h): HallazgoV => {
    const t = h.campo ? texto(`${h.campo}:nota`) : null, z = t ? deNota(t) : null
    return { id: h.id, campo: campoDeH(h), tipo: h.tipo, severidad: z?.severidad ?? h.severidad, titulo: h.titulo, nota: z ? z.nota : h.descripcion, eq: equipoDe(h), queda: z?.queda ?? h.queda ?? (h.estado === 'resuelto' ? 'aqui' : 'pendiente') }
  })
  const deAveria = (k: string | null) => { if (!k?.startsWith('hallazgo:')) return k; const h = v.hallazgos.find((q) => q.id === k.slice(9).replace('@', '')); return h ? campoDeH(h) : k }
  const n = new Map<string, number>(), fotos = v.fotos.map((f): FotoV & { rotulo: string } => { const campo = deAveria(f.campo) ?? '+', i = n.get(campo) ?? 0; n.set(campo, i + 1); return { id: f.id, campo, h: local(Date.parse(f.tomada), hora.zona).h, n: i, marcas: C.marcas[f.id], url: f.url, rotulo: f.rotulo } })
  const puestos = puestosDe(P, c), puesto = (k: string) => puestos.find((q) => q.id === k)?.nombre ?? mayuscula(k)
  const deFoto = (f: FotoV & { rotulo: string }) => H.find((h) => h.clave === f.campo)?.etiqueta ?? averias.find((h) => h.campo === f.campo)?.titulo ?? (f.rotulo || (f.campo.startsWith('+') ? puesto(f.campo.slice(1).split(':')[0]!) : '') || 'Foto')

  // Lo que la oficina descartó ya no se recomienda, aunque siga anotado en la visita.
  const fuera = new Set(v.hallazgos.filter((h) => h.estado === 'descartado').map((h) => h.titulo)), propuestas = Object.entries(C.propuestas).map(([k, q]) => ({ id: k, ...q })).filter((p) => !fuera.has(p.que))
  for (const h of v.hallazgos) if ((h.tipo === 'mejora' || h.tipo === 'expansion') && h.estado !== 'descartado' && !propuestas.some((p) => p.que === h.titulo)) propuestas.push({ id: h.id, tipo: h.tipo, que: h.titulo, n: 1, por: h.descripcion === h.titulo ? '' : h.descripcion })
  const nombres = [...(v.llevar ?? []).map((l) => [l.id, l.nombre] as const), ...COMUNES], piezas = Object.keys(C.piezas).map((valor) => ({ valor, etiqueta: C.piezasNombres?.[valor] ?? nombres.find(([k]) => k === valor)?.[1] ?? mayuscula(valor) }))
  const F = C.firma, dia = v.dia ? diaDe(v.dia) : local(Date.parse(v.programada), hora.zona).dia
  const t: Trabajo = {
    ...nuevo(v.id), fase: 'enviada', r: { ...r, proxima_visita: null }, fotos, hallazgos: averias, propuestas, piezas: C.piezas, apagado: C.corte.apagado ?? undefined, cambios: v.cambios.map((q) => cambioV(q, a)),
    firma: !F ? undefined : 'ausente' in F ? { ausente: true, h: local(Date.parse(F.cuando), hora.zona).h } : { trazo: F.trazos.map(dDe).join('|'), nombre: F.nombre, h: local(Date.parse(F.cuando), hora.zona).h },
  }
  const informe = informeDe({ t, P, c, item: x, equipos: sistemaDe(x).equipos, tipo: TIPO[v.tipo], fecha: corta(dia), tecnico: { nombre: v.tecnico ?? '—', ini: v.tecnico ? iniciales(v.tecnico) : '' }, resumen: texto('resumen_cliente') ?? v.resumen ?? '', piezas, proxima: (q) => q, aplazado })

  const medido = P.flatMap((p) => {
    const datos = camposDe(p, c).filter((h) => !EN_EL_INFORME.has(h.campo.id)).flatMap((h): DatoCerrado[] => {
      // Una foto ya está en sus fotos: aquí solo si no se pudo tomar.
      const q = r[h.clave], dice = h.campo.tipo === 'foto' && !noMedido(q) ? null : enPalabras(h.campo, q), nota = texto(`${h.clave}:nota`)
      return dice === null && nota === null ? [] : [{ k: h.clave, t: h.etiqueta, v: dice, mal: esMala(h.campo, q), nota: nota && (deNota(nota).nota || null) }]
    })
    return datos.length ? [{ t: p.titulo, datos }] : []
  })
  const notas = [...new Set([...Object.keys(C.notas), ...Object.keys(C.manos)])].filter((k) => !k.startsWith(SIN) && !k.startsWith(SUMADO)).flatMap((k) => { const q = C.notas[k]?.trim() || null, mano = C.manos[k]?.length ? (C.manos[k] as Trazo[]) : null; return q || mano ? [{ k, t: puesto(k), texto: q, mano }] : [] })
  const Q = v.cierre, dicho = (Q ? [Q, ...(Q.otros ?? []).map((q) => ({ ...q, dicho: true }))] : []).map((q): DichoCerrado => ({ dicho: q.dicho, quien: q.quien, nota: q.nota, resueltos: q.resueltos.map((m) => ({ t: m.texto })), pendientes: q.pendientes.map((m) => ({ t: m.texto, porque: C.notas[`${SIN}${m.id}`]?.trim() || null })) })).filter((q) => q.resueltos.length || q.pendientes.length || q.nota)
  return {
    id: v.id, sistema: { id: v.sistemaId, nombre: x.nombre === '—' ? v.sistema : x.nombre }, porValidar: v.estado === 'pendiente_validacion', informe: { ...informe, strings: strings.length ? informe.strings : [], proxima: v.proxima ? corta(diaDe(v.proxima)) : null },
    medido, notas, fotos: fotos.map((f) => ({ t: deFoto(f), f })), descartadas: v.hallazgos.flatMap((h) => (h.estado === 'descartado' && h.motivoDescarte ? [{ k: h.id, t: h.titulo, porque: h.motivoDescarte }] : [])),
    dicho, porCotizar: v.estado === 'cerrada' ? v.hallazgos.flatMap((h) => (h.estado === 'abierto' || h.estado === 'en_cotizacion' ? [{ id: h.id, titulo: h.titulo }] : [])) : [], sinHacer: [...(v.faltan ?? []), ...(aplazado ?? []).flatMap((q) => q.que)], aparte: (v.aparte ?? []).map((q) => ({ id: q.id, tecnico: q.tecnico, seVe: q.estado === 'cerrada' || q.estado === 'pendiente_validacion' })), sinAnotado,
  }
}

const SIN_SENAL = 'Sin señal, y esta visita no se había abierto en este aparato.'
function cerradaDe(id: string): Cerrada {
  const v = leer('visita', { id }, 5 * 60_000), fallo = falloDe('visita', { id })
  if (!v) return !fallo ? null : { mal: fallo.estado === 0 ? SIN_SENAL : fallo.estado === 404 && quien.yo?.rol === 'cliente' ? 'El informe de esa visita todavía no está publicado.' : fallo.message }
  if (v.estado !== 'cerrada' && v.estado !== 'pendiente_validacion') return { mal: 'Esa visita todavía no se ha enviado.' }
  const a = abiertaDe(id)
  if (!a) { const e = falloDe('fichaSistema', { id: v.sistemaId }); return e ? { mal: e.estado === 0 ? SIN_SENAL : e.message } : null }
  const hay = leer('campoVisita', { id }, 5 * 60_000), e = hay ? null : falloDe('campoVisita', { id })
  if (!hay && !e) return null
  return { d: armaCerrada(a, campoDe(id), e ? (e.estado === 0 ? 'Sin señal: faltan la firma, las notas y las marcas.' : `La firma, las notas y las marcas no cargaron. ${e.message}`) : null) }
}
/** Nula mientras llega. */
export function useCerrada(id: string): Cerrada {
  const T = useTrabajos()
  return useMemo(() => cerradaDe(id), [id, T]) // eslint-disable-line react/exhaustive-deps
}
