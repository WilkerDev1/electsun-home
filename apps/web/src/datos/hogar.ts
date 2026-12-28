/** Lo que enseña el inicio del cliente además de su sistema: qué pasa, dinero, calle, papeles y avisos. Lo que no se sabe es nulo. */
import { mirando } from '../ui/mirar.ts'
import type { Api } from '@electsun/contratos'
import type { NombreIcono } from '../iconos'
import { rato } from '../fuentes/real/adaptar/historial.ts'
import { conHora, deTs, diaDe, partes, cuandoFue } from '../fuentes/real/adaptar/tiempo.ts'
import { caduca, hora, leer, mandar } from '../fuentes/real/tienda.ts'
import { DATOS, estadoDe, itemPor } from './flota.ts'
import { bandaCalle, fechaHace } from './ficha.ts'
import { duracion, N, num, reloj, sol, type Apagon, type Dia, type Van } from './modelo.ts'
import { caidoDe, calleDe, diaDeSistema, diasDeEnergia, fichaDe, limiteDe, mesesDe, panelDe, stringsDe, ultimaDe, variosInversores, type Equipo, type Estado, type Sistema } from './sistemas.ts'

const SEM = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], RATO = 30 * 60_000
const vale = (d: Api.Dato | undefined) => d?.valor ?? null
/** Hace `k` días: el día del mes, el de la semana y la fecha corta. */
export const diaAtras = (k: number) => { const p = partes(hora.dia - k); return { n: p.n, sem: SEM[p.semana]!, corta: fechaHace(k, false) } }

// ── Qué pasa ──
/** El estado del sistema del cliente lo dice el servidor, no la pantalla. */
export const estadoPropio = (s: Sistema, _estado: Estado): Estado => { const x = itemPor(s.id); return x ? estadoDe(x) : 'normal' }
/** ¿Ha leído alguna vez? Si no, las tarjetas de energía no tienen nada que decir y no salen. */
export const haLeido = (s: Sistema) => !s.sinLink && s.desde !== Infinity
/** El equipo que falla. Nulo: la falla no es de uno que se pueda señalar. */
export function malo(s: Sistema, estado: Estado): Equipo['id'] | null {
  if (estado !== 'falla') return null
  if (s.averia) return s.averia
  if (caidoDe(s) >= 0) return 'paneles'
  return fichaDe(s.id)?.casos.some((c) => c.clave?.startsWith('bateria')) ? 'bateria' : null
}
export interface AvisoCasa {
  tono: 'mal' | 'cal'; icono: NombreIcono; titulo: string; detalle: string
  /** Al lado: lo que dura la batería, o una frase con su botón. */
  lado: 'dura' | { t: string; boton: string; hace: 'pedir' | 'mirar' } | null
  /** Tiene consejos que enseñar. */
  consejos: boolean; /** La que se abre al tocarlo. */ alerta?: string; /** Es leve: se puede quitar de la portada. */ cierra?: boolean
}
const cuando = (ts: string | null | undefined) => (ts ? { lleva: cuandoTexto(ts) } : null)
const junta = (...L: (string | undefined)[]) => L.map((q) => q?.trim().replace(/\.$/, '')).filter(Boolean).join('. ')
export const abiertas = (id: string): Api.Alerta[] => (DATOS?.alertas ?? []).filter((a) => a.sistemaId === id && !a.alerta.hasta).map((a) => a.alerta)
/** La que manda en el titular. */
const principal = (id: string) => { const L = abiertas(id), q = fichaDe(id)?.sistema.situacion.alertaId; return L.find((a) => a.id === q) ?? L.find((a) => a.gravedad === 'critica') ?? null }
const PEDIR = { t: 'Pide la revisión y va con las lecturas de hoy.', boton: 'Pedir revisión', hace: 'pedir' } as const
export function avisoDe(s: Sistema, estado: Estado, _ahora: number): AvisoCasa | null {
  const L = abiertas(s.id), a = principal(s.id)
  if (estado === 'sinluz') { const q = L.find((x) => x.asunto === 'apagon'), c = cuando(q?.desde); return { alerta: q?.id, tono: 'mal', icono: 'sinluz', titulo: 'Sin red eléctrica', detalle: c ? c.lleva : '', lado: s.planta.bateriaKwh > 0 ? 'dura' : null, consejos: false } }
  if (estado === 'falla') {
    const i = caidoDe(s), c = cuando(a?.desde), n = stringsDe(s).length, lado = pedida(s.id) ? null : PEDIR
    if (s.averia) return { alerta: a?.id, tono: 'mal', icono: 'inversor', titulo: 'Inversor detenido', detalle: c?.lleva ?? '', lado, consejos: false }
    if (i >= 0) return { alerta: a?.id, tono: 'mal', icono: 'panel', titulo: n === 1 ? 'Los paneles no producen' : n === 2 ? 'La mitad de los paneles no produce' : 'Parte de los paneles no produce', detalle: c ? `Es el string ${i + 1}. ${c.lleva}` : `El string ${i + 1} no da corriente`, lado, consejos: false }
    return { alerta: a?.id, tono: 'mal', icono: 'alerta', titulo: a?.titulo ?? 'Tu sistema necesita una revisión', detalle: junta(a?.detalle, c?.lleva), lado, consejos: false }
  }
  if (estado === 'sindatos') {
    const u = ultimaDe(s.id)?.l.ts ?? itemUltima(s.id); if (!u) return { tono: 'cal', icono: 'sindatos', titulo: s.sinLink ? 'Aún sin Electsun Link' : 'Esperando la primera lectura', detalle: '', lado: null, consejos: false }
    // El Link contesta y el inversor no: mirar el wifi no arregla nada.
    const m = fichaDe(s.id)?.sistema.monitoreo, q = L.find((x) => x.asunto === 'sin_conexion'); if (q && m?.enLinea) return { tono: 'cal', icono: 'sindatos', titulo: q.titulo, detalle: cuandoTexto(u), lado: q.accion === 'contactar' && !pedida(s.id) ? PEDIR : null, consejos: false }
    // Acaba de perderse, o el que faltó fue el servidor: vuelve solo.
    if (m?.enLinea || m?.volviendo) return { tono: 'cal', icono: 'sindatos', titulo: m.enLinea ? 'Esperando lecturas' : 'Volviendo a conectar', detalle: cuandoTexto(u), lado: null, consejos: false }
    return { tono: 'cal', icono: 'sindatos', titulo: 'Tu Link no responde', detalle: cuandoTexto(u), lado: { t: `Revisa el Wi-Fi de ${s.nombre}.`, boton: 'Reconectar', hace: 'mirar' }, consejos: false }
  }
  if (s.suelto !== undefined) { const c = cuando(L.find((q) => q.asunto === 'suelto_de_calle')?.desde), bat = s.planta.bateriaKwh > 0; return { tono: 'cal', icono: 'poste', titulo: `Hay red, pero el inversor no está conectado. Con energía solar${bat ? ' y la batería' : ''}`, detalle: c?.lleva ?? '', lado: bat ? 'dura' : null, consejos: false } }
  // Lo que no llega a falla pero el cliente debe saber: batería baja, calor.
  const q = L.find((x) => x.gravedad !== 'info' && !(x.oculta && x.gravedad !== 'critica') && x.asunto !== 'garantia' && x.asunto !== 'contrato'); if (!q) return null
  return { tono: 'cal', icono: 'alerta', titulo: q.titulo, detalle: junta(q.detalle, cuandoTexto(q.desde)), lado: q.accion === 'contactar' && !pedida(s.id) ? PEDIR : null, consejos: false, alerta: q.id, ...(q.gravedad !== 'critica' && { cierra: true }) }
}
const itemUltima = (id: string) => DATOS?.sistemas.find((q) => q.id === id)?.ultimaLectura ?? null
/** Ya hay una petición abierta de este sistema: no se ofrece otra. */
export const pedida = (id: string) => !!leer('solicitudes', { id }, RATO)?.some((q) => q.estado !== 'cerrada' && (q.tipo === 'problema' || q.tipo === 'revision'))
const motivo = (e: unknown) => (e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.')
/** Pide la revisión con el aviso que está activo. Devuelve el motivo si no se pudo. */
export const pedirRevision = (s: Sistema): Promise<string | null> => mandar('solicitar', { id: s.id, entrada: { tipo: 'problema', detalle: '', ...(principal(s.id) ? { alertaId: principal(s.id)!.id } : {}) } }).then(() => { caduca('solicitudes', s.id); return null }, motivo)
/** Una solicitud del cliente con sus palabras. Devuelve el motivo si no se pudo. */
export const pedirServicio = (s: Sistema, tipo: 'problema' | 'mantenimiento' | 'expansion' | 'otro', detalle: string): Promise<string | null> => mandar('solicitar', { id: s.id, entrada: { tipo, detalle } }).then(() => { caduca('solicitudes', s.id); return null }, motivo)
/** Vuelve a preguntar al servidor si el Link contesta. */
export const mirarLink = (s: Sistema) => { caduca('flota'); caduca('fichaSistema', s.id) }

// ── Avisos ──
export interface AvisoLista { id: string; titulo: string; detalle: string; cuando: string; icono: NombreIcono; mal: boolean; pedir: boolean; sistema: string }
/** Se resuelven con la oficina, no con una revisión. */
const PAPELEO = new Set<Api.Alerta['asunto']>(['garantia', 'contrato'])
const ICONOS: Partial<Record<Api.Alerta['asunto'], NombreIcono>> = { apagon: 'sinluz', sin_conexion: 'sindatos', garantia: 'escudo', contrato: 'documento' }
/** Lo que sigue abierto en los sistemas de quien mira, lo más grave primero. */
export const avisosAbiertos = (): AvisoLista[] => { const G = { critica: 0, aviso: 1, info: 2 } as const; return [...(DATOS?.alertas ?? [])].filter((a) => !a.alerta.hasta).sort((a, b) => G[a.alerta.gravedad] - G[b.alerta.gravedad] || b.alerta.desde.localeCompare(a.alerta.desde)).map(({ alerta: a, sistemaId }) => ({ id: a.id, titulo: a.titulo, detalle: a.detalle, cuando: cuandoTexto(a.desde), icono: ICONOS[a.asunto] ?? 'alerta', mal: a.gravedad === 'critica', pedir: a.accion === 'contactar' && !PAPELEO.has(a.asunto) && !pedida(sistemaId), sistema: itemPor(sistemaId)?.nombre ?? '' })) }
/** «Hoy, 9:40 am, lleva 1 h 56». */
const cuandoTexto = (ts: string) => `${conHora(deTs(ts, hora.zona), hora.dia)}, lleva ${rato(Math.max(0, hora.ms - Date.parse(ts)))}`
export const sistemaDelAviso = (id: string) => DATOS?.alertas.find((a) => a.alerta.id === id)?.sistemaId ?? null

// ── Dinero ──
const ahorroDe = (s: Sistema) => (s.id ? leer('ahorro', { id: s.id, consulta: { periodo: 'mes' } }, RATO) : undefined)
/** Qué hay que anotar para poder hablar de pesos. `vieja`: una tarifa guardada que nadie ha confirmado. Nulo: no falta, o aún no se sabe. */
export function faltaTarifa(s: Sistema): { vieja: number | null } | null { if (mirando?.sinDinero) return null /* la tarifa la hay: es que no llega */; const d = ahorroDe(s)?.dinero; return d && !d.fuenteTarifa ? { vieja: fichaDe(s.id)?.sistema.tarifaKwh ?? leer('sistema', { id: s.id }, RATO)?.tarifaKwh ?? null } : null }
export interface Inversion { parte: number | null; anios: number | null; falta: 'tarifa' | 'costo' | null }
export function inversionDe(s: Sistema): Inversion {
  const d = ahorroDe(s)?.dinero; if (!d) return { parte: null, anios: null, falta: null }
  return { parte: vale(d.retorno), anios: vale(d.recuperacionAnios), falta: !d.fuenteTarifa ? 'tarifa' : vale(d.costo) === null ? 'costo' : null }
}
/** Kilos de CO₂ de este mes. */
export const co2De = (s: Sistema): number | null => vale(ahorroDe(s)?.actual.co2EvitadoKg)

// ── Producción ──
/** `e`: lo esperado de ese día o mes entero. `rinde`: qué parte se cumplió, según el servidor; nulo si ese día va por la mitad, le faltan lecturas o no se puede juzgar. */
export interface Barra { t: string; largo: string; v: number | null; e: number | null; rinde: number | null; /** Faltó algún inversor: `v` es lo que sumaron los demás. */ van?: Van | null }
/** Las barras de un periodo y qué parte de lo esperado suman. La parte la dice el servidor, que sabe qué días están enteros; si no la dice, no hay. */
export function produccionDe(s: Sistema, p: 'sem' | 'mes' | 'anio', hoy: { v: number | null; e: number | null; van?: Van | null }): { d: Barra[]; total: number | null; parte: number | null; /** En cuántos días faltó algún inversor: el total lleva lo que se supo. */ faltan: number } {
  const F = s.id && p !== 'anio' ? leer('rendimientoFlota', { consulta: { dias: 30 } }, RATO) : undefined, mio = F?.sistemas.find((q) => q.sistemaId === s.id), R = new Map((F?.dias ?? []).map((f, i) => [diaDe(f), mio?.rinde[i] ?? null]))
  const d: Barra[] = p === 'anio' ? mesesDe(s).map((x) => ({ t: x.mes[0]!, largo: x.mes, v: x.kwh, e: x.esperado, rinde: null }))
    : [...diasDeEnergia(s.id).slice(p === 'sem' ? -6 : -29).map((x) => { const f = diaAtras(x.k); return { t: p === 'sem' ? f.sem : String(f.n), largo: f.corta, v: x.pv ?? x.van?.v ?? null, e: x.esperado, rinde: R.get(hora.dia - x.k) ?? null, van: x.van } }), { t: p === 'sem' ? 'hoy' : String(partes(hora.dia).n), largo: 'Hoy', ...hoy, rinde: null }]
  // Antes de la primera lectura no se esperaba nada: no había quien lo contara.
  const primera = d.findIndex((x) => x.v !== null); d.forEach((x, i) => { if (primera < 0 || i < primera) x.e = null })
  const V = d.filter((x) => x.v !== null), r = s.id ? leer('rendimiento', { id: s.id, consulta: { periodo: ({ sem: 'semana', mes: 'mes', anio: 'anio' } as const)[p], corridos: 'true' } }, RATO) : undefined
  return { d, total: V.length ? V.reduce((a, x) => a + x.v!, 0) : null, parte: V.length ? vale(r?.frenteALoEsperado) : null, faltan: p === 'anio' ? incompletosDelAnio(s) : d.filter((x) => x.van).length }
}
/** Con un solo inversor no hay días a medias, y no se pregunta. */
const incompletosDelAnio = (s: Sistema) => (s.id && variosInversores(s.id) ? leer('historia', { id: s.id, consulta: { periodo: 'anio', corridos: 'true' } }, RATO)?.totales.diasIncompletos ?? 0 : 0)
/** Energía de cada hora en los últimos `dias`. Una fila nula: ese día aún no se leía. */
export function calorDe(s: Sistema, dias: number): { t: string; horas: (number | null)[] }[] {
  const q = s.id ? leer('calor', { id: s.id, consulta: { dato: 'pv' } }, RATO) : undefined, M = new Map((q?.dias ?? []).map((x) => [diaDe(x.fecha), x.horas]))
  return Array.from({ length: dias }, (_, j) => { const k = dias - 1 - j; return { t: String(diaAtras(k).n), horas: M.get(hora.dia - k) ?? Array<null>(24).fill(null) } })
}

// ── La calle ──
export interface SemanaCalle { cortes: Apagon[]; horas: number | null; veces: number | null; /** Los tapó la batería; nulo si no hubo o no se sabe. */ cubrio: string | null; todos: boolean; dias: { n: number; t: string; /** Falso: ese día no se leyó, y no se sabe si hubo luz. */ leido: boolean; /** Las horas de ese día en que hubo lecturas. */ tramos: [number, number][] }[]; /** De cuántos de los siete días sale. */ leidos: number; /** De cuánto sale la cifra. Nulo: de la semana entera. */ dice: string | null; hoy: number }
/** Las horas de hoy con lecturas. Un rato suelto sin ellas no es un hueco. */
function tramosDeHoy(s: Sistema, ahora: number): [number, number][] {
  const d = diaDeSistema(s.id), T: [number, number][] = [], n = Math.min(N - 1, Math.floor(ahora * 6))
  for (let i = 0; i <= n; i++) if ([d.pv, d.casa, d.calle, d.bateria, d.soc].some((c) => c[i] != null)) { const u = T.at(-1), h = i / 6; if (u && h - u[1] <= 0.5) u[1] = h; else T.push([h, h]) }
  for (const t of T) { if (t[0] < 0.5) t[0] = 0; if (ahora - t[1] < 0.5) t[1] = 24 }
  return T
}
/** Los ratos leídos de un día que dice el servidor, en horas. Un hueco de menos de media hora no es un hueco. */
export function tramosDe(L: readonly { desde: string; hasta: string }[], dia: number, noche: boolean): [number, number][] {
  const h = (ts: string) => { const t = deTs(ts, hora.zona); return (t.dia - dia) * 24 + t.h }, T: [number, number][] = L.map((q) => [Math.max(0, h(q.desde)), Math.min(24, h(q.hasta))])
  // El inversor de solo inyección duerme de noche: su silencio no dice nada de la luz, y no se juzga. Tarda en arrancar y se duerme antes de que el sol se ponga.
  if (noche) { const H = Array.from({ length: 145 }, (_, i) => i / 6).filter((q) => sol(q, dia).altura > 10); T.push([0, H[0] ?? 24], [H.at(-1) ?? 0, 24]) }
  return T.sort((a, b) => a[0] - b[0]).reduce<[number, number][]>((r, [a, b]) => { const u = r.at(-1); if (u && a - u[1] <= 0.5) u[1] = Math.max(u[1], b); else r.push([a, b]); return r }, []).map(([a, b], i, R): [number, number] => [!i && a < 0.5 ? 0 : a, i === R.length - 1 && 24 - b < 0.5 ? 24 : b])
}
export function calleSemana(s: Sistema, estado: Estado, ahora: number): SemanaCalle {
  const q = s.id && s.tipo !== 'aislado' ? leer('calle', { id: s.id, consulta: { periodo: 'semana', corridos: 'true' } }, estado === 'sinluz' ? 60_000 : RATO) : undefined, cortes: Apagon[] = []
  for (const c of q?.cortes ?? []) { const a = deTs(c.desde, hora.zona), b = c.hasta ? deTs(c.hasta, hora.zona) : { dia: hora.dia, h: 24 }; for (let d = a.dia; d <= b.dia; d++) cortes.push({ dia: d, desde: d === a.dia ? a.h : 0, hasta: d === b.dia ? b.h : 24 }) }
  const ini = estado === 'sinluz' && !q?.cortes.some((c) => !c.hasta) ? abiertas(s.id).find((a) => a.asunto === 'apagon')?.desde : undefined, t = ini ? deTs(ini, hora.zona) : null
  if (t) cortes.push({ dia: hora.dia, desde: t.dia === hora.dia ? t.h : 0, hasta: 24 })
  const L = new Set((q?.puntos ?? []).filter((p) => p.minutosSinLuz !== null && (!p.leido || p.leido.length > 0)).map((p) => diaDe(p.fecha))); for (const x of cortes) L.add(x.dia)
  // El inversor de solo inyección duerme de noche: su silencio no dice nada de la luz.
  const p = s.id ? fichaDe(s.id)?.puesta?.primeraLectura : undefined, primera = p ? deTs(p, hora.zona) : null, deHoy = s.id && s.tipo !== 'inyeccion' ? tramosDeHoy(s, ahora) : []
  const dicho = new Map((q?.puntos ?? []).flatMap((x) => (x.leido?.length ? [[diaDe(x.fecha), x.leido] as const] : [])))
  /** Lo que dice el servidor; la cuenta propia, solo si no lo dice. Hoy, lo último que se sabe vale hasta ahora. */
  const suyas = (n: number): [number, number][] | null => { const L = dicho.get(n); if (!L) return null; const T = tramosDe(L, n, s.tipo === 'inyeccion'), u = T.at(-1)!; return n === hora.dia && ahora - u[1] < 0.75 ? [...T.slice(0, -1), [u[0], 24]] : T }
  const leidas = (n: number): [number, number][] => { const de = primera?.dia === n ? primera.h : 0; return (n === hora.dia && deHoy.length ? deHoy : [[0, 24] as [number, number]]).flatMap(([a, b]): [number, number][] => (b > de ? [[Math.max(a, de), b]] : [])) }
  const dias = Array.from({ length: 7 }, (_, i) => ({ n: hora.dia - 6 + i, t: i === 6 ? 'Hoy' : diaAtras(6 - i).sem, leido: L.has(hora.dia - 6 + i), tramos: suyas(hora.dia - 6 + i) ?? leidas(hora.dia - 6 + i) })), leidos = dias.filter((x) => x.leido).length
  const c = q?.cubrio, n = c ? c.si + c.no + c.noSeSabe : 0, todos = !!c && c.si > 0 && !c.no && !c.noSeSabe
  return { cortes, horas: q && leidos ? cortes.reduce((a, x) => a + (x.dia === hora.dia ? Math.min(ahora, x.hasta) : x.hasta) - x.desde, 0) : null, veces: q && leidos ? q.cortes.length + (t ? 1 : 0) : null, cubrio: todos ? (n === 1 ? 'Lo cubrió' : 'Los cubrió todos') : c && c.si ? `Cubrió ${c.si} de ${n}` : null, todos, dias, leidos, hoy: hora.dia,
    dice: !leidos ? null : q?.leidas ? `en ${q.leidas.horas < 1 ? 'menos de 1 h leída' : q.leidas.horas < 1.5 ? '1 h leída' : `${num(q.leidas.horas, 0)} h leídas`}${q.leidas.diasSinTramos ? ` y ${q.leidas.diasSinTramos} ${q.leidas.diasSinTramos === 1 ? 'día' : 'días'} sin horas` : ''}` : leidos < 7 ? `en ${leidos === 1 ? 'el único día leído' : `los ${leidos} días leídos`}` : null }
}
/** Entre qué tensiones está bien su calle, según la red anotada. Sin red, ni franja ni juicio. */
export const rangoRed = (s: Sistema, h = hora.h): { a?: number; b?: number; bueno?: [number, number] } => { const q = bandaCalle(calleDe(s, h, false).nominal ?? null); return q ? { a: q.a, b: q.b, bueno: q.ok } : { bueno: undefined, a: 100, b: 270 } }
/** La tensión de la calle de hoy, en tramos de 10 minutos. */
export const serieCalle = (s: Sistema, d: Dia): (number | null)[] => { const r = calleDe(s, hora.h, false).serie; return Array.from({ length: N }, (_, i) => (d.sinLuz[i] ? 0 : r[i] ?? null)) }

// ── Equipos ──
/** Hasta dónde puede calentarse el inversor y cuánta corriente da cada string: de sus fichas. */
export const topesDe = (s: Sistema): { temperatura: number | null; disipador: number | null; corriente: (i: number) => number | null } => ({ temperatura: limiteDe(s.id, 'inversor.temperatura')?.max ?? null, disipador: limiteDe(s.id, 'inversor.disipador.temperatura')?.max ?? null, corriente: (i) => { const p = panelDe(s, i), n = s.entradas?.[i]?.ids.length || 1; return p?.isc ? p.isc * n : null } })
export function puestoDe(s: Sistema, id: Equipo['id']): { serie: string | null; puesto: string | null } {
  const e = fichaDe(s.id)?.sistema.equipos.find((q) => q.id === s.equipos.find((x) => x.id === id)?.uuid)
  return { serie: e?.serie ?? null, puesto: e?.instalado ? fechaHace(hora.dia - diaDe(e.instalado)) : null }
}
/** La salud, con lo que falte en nulo. */
export const saludDe = (s: Sistema, _estado: Estado): { total: number | null; partes: { id: string; nombre: string; valor: number | null }[] } => ({ total: Number.isFinite(s.salud.total) ? s.salud.total : null, partes: s.salud.partes.map((p) => ({ ...p, valor: Number.isFinite(p.valor) ? p.valor : null })) })

// ── Servicio ──
export interface Cita { mes: string; dia: string; titulo: string; detalle: string; /** Espera que diga si le viene bien. */ confirma: boolean }
const MAY = (t: string) => t[0]!.toUpperCase() + t.slice(1)
/** La próxima visita o, sin ninguna puesta, cuándo toca el mantenimiento. Nulo: ni una cosa ni la otra. */
export function citaDe(s: Sistema): Cita | null {
  const q = s.id ? leer('proximaVisita', { id: s.id }, 5 * 60_000) : undefined, de = (f: string) => { const p = partes(diaDe(f)); return { mes: fechaHace(hora.dia - diaDe(f), false).split(' ')[1]!, dia: String(p.n), sem: MAY(['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][p.semana]!) } }
  if (q?.visita) { const v = q.visita, f = de(v.dia), t = v.llega !== null ? `≈ ${reloj(v.llega / 60)}` : v.dicho; return { mes: f.mes, dia: f.dia, titulo: `${f.sem}${tramo(t)}`, detalle: `${v.motivos[0] ?? 'Visita'}${v.tecnico ? `, con ${v.tecnico}` : ''}`, confirma: v.estado === 'puesta' && !v.confirmada } }
  if (q?.toca) { const f = de(q.toca); return { mes: f.mes, dia: f.dia, titulo: 'Toca mantenimiento', detalle: 'Aún sin día', confirma: false } }
  return null
}
const QUE: Record<string, string> = { preventiva: 'Mantenimiento', correctiva: 'Reparación', puesta_en_marcha: 'Puesta en marcha' }
const tramo = (t: string | Api.TramoDelDia | null | undefined) => (!t ? '' : typeof t === 'string' ? `, ${t}` : `, ${dicho(t)}`)
const dicho = (t: Api.TramoDelDia) => { const a = t.desde / 60, b = t.hasta / 60; return a <= 0.01 && b <= 12.01 ? 'por la mañana' : a >= 11.99 && b >= 23.9 ? 'por la tarde' : b - a <= 0.5 ? `a las ${reloj(a)}` : `entre ${reloj(a)} y ${reloj(b)}` }
export interface Papel { id: string; t: string; n: NombreIcono; d: string; f: string; i: string | null; e: string; tono: 'aviso' | 'gris' | 'bien' | 'mal'; de: 'visitas' | 'dinero' }
const pesos = (v: number, m: 'DOP' | 'USD') => `${m === 'USD' ? 'US$' : 'RD$'} ${num(v, 0)}`
/** Visitas, cotizaciones, facturas y documentos, lo más reciente primero. */
export function papelesDe(s: Sistema): Papel[] | null {
  if (!s.id) return null
  const V = leer('visitas', { id: s.id }, RATO), C = leer('cotizaciones', { id: s.id }, RATO), F = leer('facturas', { id: s.id }, RATO), D = leer('documentos', { id: s.id }, RATO); if (!V && !C && !F && !D) return null
  const hoy = hora.dia, corta = (d: number) => fechaHace(hoy - d, false), r: (Papel & { k: number })[] = []
  for (const v of V ?? []) { if (v.estado === 'cancelada') continue; const hecha = v.estado === 'cerrada', d = hecha && v.cerrada ? deTs(v.cerrada, hora.zona).dia : v.dia ? diaDe(v.dia) : null; r.push({ k: d ?? hoy, id: v.id, t: hecha ? 'Informe' : 'Visita', n: hecha ? 'documento' : 'visita', d: QUE[v.tipo] ?? 'Visita', f: d === null ? '' : corta(d), i: null, e: hecha ? 'Listo' : v.estado === 'en_curso' ? 'En tu casa' : d === null ? 'Por poner día' : 'Programada', tono: hecha ? 'bien' : 'gris', de: 'visitas' }) }
  for (const c of C ?? []) { const d = c.enviada ? deTs(c.enviada, hora.zona).dia : hoy; r.push({ k: d, id: c.id, t: 'Cotización', n: 'factura', d: c.motivo, f: corta(d), i: c.cubierto ? null : pesos(c.total, c.moneda), de: 'dinero', ...COT(c.estado) }) }
  for (const f of F ?? []) { if (f.anulada) continue; const d = diaDe(f.emitida); r.push({ k: d, id: f.id, t: 'Factura', n: 'billete', d: f.concepto || f.numero, f: corta(d), i: pesos(f.total, f.moneda), e: f.estado === 'pagada' ? 'Pagada' : f.estado === 'cubierta' ? 'Cubierta' : 'Por pagar', tono: f.estado === 'pendiente' ? 'aviso' : 'bien', de: 'dinero' }) }
  for (const q of D ?? []) { const d = deTs(q.subido, hora.zona).dia; r.push({ k: d, id: q.id, t: 'Documento', n: 'documento', d: q.nombre, f: corta(d), i: null, e: 'Listo', tono: 'bien', de: 'visitas' }) }
  // Primero lo que espera algo de quien mira.
  return r.sort((a, b) => +(b.tono === 'aviso') - +(a.tono === 'aviso') || b.k - a.k)
}
const COT = (e: Api.Cotizacion['estado']): Pick<Papel, 'e' | 'tono'> => (e === 'enviada' ? { e: 'Espera tu respuesta', tono: 'aviso' } : e === 'aceptada' ? { e: 'Aceptada', tono: 'bien' } : e === 'vencida' ? { e: 'Vencida', tono: 'gris' } : { e: 'No aceptada', tono: 'gris' })

// ── Clima ──
/** Quién firma el pronóstico, si pide que se diga. */
export const firmaClima = (s: Sistema): string | null => (s.id ? leer('clima', { id: s.id }, RATO)?.atribucion ?? null : null)
/** ¿Se sabe ya si hay pronóstico? `false`: no lo hay. */
export const hayClima = (s: Sistema): boolean => { const q = s.id ? leer('clima', { id: s.id }, RATO) : undefined; return !q || !q.motivo }
