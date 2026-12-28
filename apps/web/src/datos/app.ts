/**
 * Lo que las vistas del prototipo traían escrito a mano: la fecha, quién está dentro, los contadores, qué va con cada problema.
 * Tiene un gemelo en `src/fuentes/ficticia/datos/app.ts` que devuelve lo del prototipo. No llega por parche: es nuestro.
 */
import { mirando } from '../ui/mirar.ts'
import { alertaDe, corto } from '../fuentes/real/adaptar/flota.ts'
import { bateriaDeFicha, loQueHabla } from '../fuentes/real/adaptar/sistema.ts'
import { rato } from '../fuentes/real/adaptar/historial.ts'
import { conHora, corta, cuandoFue, deTs, diaDe, local, larga, nombreMes, partes } from '../fuentes/real/adaptar/tiempo.ts'
import { ahoraMs, caduca, cambiar, falloDe, fallos, type Vacio, hora, leer, mandar, oir, publicar, quien, red, reintentar } from '../fuentes/real/tienda.ts'
import type { NombreEquipo } from '../dibujos/equipos'
import type { NombreIcono } from '../iconos'
import { cuantasAlertas } from './alertas.ts'
import { cuantoVence } from './vencer.ts'
import { apagonesDe, averiaDe, bandaCalle, casoDe, historialDe, linkDatos, llegadasDe, saludDesde, type Caso } from './ficha.ts'
import { calladoHace, DATOS, diaFlota, FLOTA, marcarLleva, SIN_ITEM, sistemaDe, vivoDe, type Item, type Parada } from './flota.ts'
import { abiertaDe, diaVisita, hayAgenda, modelosDe, ponPuesto, porBajar, quedanHoy } from './trabajos.ts'
import type { Instancia } from './visita.ts'
import { duracion, irradianciaLimpia, num, reloj, sol, vivaDe, type Apagon, type Dia } from './modelo.ts'
import { abre, fijo, iniciales, lee, llego, lunes, PUEDE, TECNICOS, type Cotizacion, type Visita } from './negocio.ts'
import { caidoDe, calleDe, diaDeSistema, entradasDeSistema, fichaDe, finDe, limiteDe, nombresDe, panelDe, SISTEMAS, textoPaneles, ultimaDe, type Estado, type Sistema } from './sistemas.ts'

// ── La fecha ──
export const tituloDia = (mes = false) => larga(hora.dia, mes)
/** Del más largo al más corto, para usar el que quepa: «Domingo 27 de diciembre», «Domingo 27 dic», «Dom 27 dic». */
export const titulosDia = () => { const k = `${larga(hora.dia)} ${corta(hora.dia, false).split(' ')[1]}`; return [larga(hora.dia, true), k, k.replace(/^(\p{L}{3})\p{L}*/u, '$1')] }
/** «12 ene», de aquí a `d` días. */
export const fechaEn = (d: number | null) => (d === null || !Number.isFinite(d) ? '—' : corta(hora.dia + Math.round(d), Math.abs(d) > 330))
export const anioEn = (d: number) => partes(hora.dia + d).anio
/** El primero de cada mes que cae en los próximos `n` días, para las marcas de un eje. */
export function mesesPorVenir(n = 90): { v: number; t: string }[] {
  const r: { v: number; t: string }[] = []; for (let d = 14; d <= n; d++) { const p = partes(hora.dia + d); if (p.n === 1) r.push({ v: d, t: nombreMes(p.mes) }) } return r
}
/** Última hora con lecturas del sistema que se ve: hasta ahí hay curva. */
export const finDeSistema = (s: Sistema, estado: Estado, ahora: number) => (s.id ? finDe(s.id, estado) : ahora)

// ── Quién está dentro ──
type Papel = 'cliente' | 'tecnico' | 'admin'
const DE: Record<Papel, string> = { cliente: 'Cliente', tecnico: 'Técnico', admin: 'Administración' }
/** La oficina y los administradores entran igual: cuál es quien está dentro lo dice su cuenta. Sin haberla leído, «Administración». */
const deLaCasa = (id: string) => { const c = leer('cuentas', {}, 60_000)?.find((q) => q.id === id); return !c ? DE.admin : c.daAccesos ? 'Administrador' : 'Oficina' }
export const cuentaDe = (papel: Papel) => { const u = quien.yo; return { nombre: u?.nombre ?? '', ini: u ? iniciales(u.nombre) : '', de: papel === 'admin' && u?.rol === 'administrador' ? deLaCasa(u.id) : DE[papel], correo: u?.correo ?? null } }
export const yoId = () => quien.yo?.id ?? ''
/** Lo que se cuenta en el menú. Cero no se enseña. */
export function cuentasMenu(papel: Papel, _ahora: number): Record<string, number> {
  const f = DATOS; if (papel === 'cliente') {
    const S = SISTEMAS.filter((s) => s.id), cuantas = (de: (id: string) => number) => S.reduce((n, s) => n + de(s.id), 0)
    return { visitas: cuantas((id) => { const v = leer('proximaVisita', { id }, 5 * 60_000)?.visita; return +(v?.estado === 'puesta' && !v.confirmada) }), cotizaciones: cuantas((id) => (leer('cotizaciones', { id }, 30 * 60_000) ?? []).filter((c) => c.estado === 'enviada').length), facturas: cuantas((id) => (leer('facturas', { id }, 30 * 60_000) ?? []).filter((f) => f.estado === 'pendiente' && !f.anulada).length) }
  }
  if (!f) return { visitas: 0, cotizaciones: 0 }
  return { agenda: papel === 'tecnico' ? quedanHoy() : 0, alertas: cuantasAlertas(), garantias: cuantoVence() }
}
/** Alertas abiertas. La API no lleva la cuenta de las leídas. */
const sinLeer = () => (DATOS?.alertas ?? []).filter((a) => a.alerta.gravedad !== 'info' && a.leido !== true)
/** Los avisos que quien está dentro no ha visto. */
export const avisosDe = (_papel: Papel) => sinLeer().length
/** Al abrir la campana quedan vistos. Si el servidor no lo acepta, vuelven a contar. */
export function verAvisos() {
  // Mirando como otro no se le marca nada como visto.
  if (mirando) return
  const ids = sinLeer().map((a) => a.alerta.id).slice(0, 200); if (!ids.length) return
  const atras = cambiar('flota', {}, (f) => ({ ...f, alertas: f.alertas.map((a) => (ids.includes(a.alerta.id) ? { ...a, leido: true } : a)) }))
  void mandar('avisosLeidos', { entrada: { ids } }).catch(atras)
}
/** El primer sistema del cliente. */
export const SISTEMA_INICIAL = () => SISTEMAS[0]!.id

/** Un número fijo por sistema: decide el encuadre de su miniatura. */
export const nDe = (x: Item) => x.planta.semilla

// ── Te necesitan ──
const GRAVE = { falla: 0, sinluz: 1, sindatos: 3, aviso: 2, bien: 4 }
export const necesitan = (): Item[] => FLOTA.filter((x) => x.estado !== 'bien').sort((a, b) => GRAVE[a.estado] - GRAVE[b.estado]).slice(0, 5)
export interface Necesidad { visual: 'strings' | 'inversor' | 'apagon' | 'mudo' | 'sinlink' | 'calor' | 'dias' | 'suelto'; icono: NombreIcono; detalle: [string, string] }
const clase = (x: Item, c: Caso | null): Necesidad['visual'] => (x.averia ? 'inversor' : x.estado !== 'sinluz' && sistemaDe(x).suelto !== undefined ? 'suelto' : x.sinLink ? 'sinlink' : x.estado === 'sinluz' ? 'apagon' : x.estado === 'sindatos' ? 'mudo' : c?.prueba === 'strings' && caidoDe(sistemaDe(x)) >= 0 ? 'strings' : calorDe(x) ? 'calor' : 'dias')
/** Qué se dibuja en su tarjeta y las dos frases de abajo. Lo que no se sabe va en blanco. */
export function necesidad(x: Item, ahora: number, mediodia: boolean): Necesidad {
  const c = casoDe(x, ahora), v = vivoDe(x, ahora), visual = clase(x, c), a = DATOS && alertaDe(DATOS, x.id), av = averiaDe(x), t = av && x.estado === 'falla' && c?.clave === 'averiado' ? av.desde : a?.desde ?? null, h = t ? (hora.ms - Date.parse(t)) / 36e5 : NaN
  const lleva = (ts: number) => `${conHora(local(ts, hora.zona), hora.dia)}, lleva ${rato(Math.max(0, hora.ms - ts))}`, hace = Number.isFinite(h) ? lleva(Date.parse(t!)) : '', d = c?.datos[0], baja = v.pv === 0 && sol(ahora).altura > 12 ? 'sin producir' : v.rinde !== null && v.rinde < 0.97 ? `−${num((1 - v.rinde) * 100, 0)} %` : d ? `${d.v}${d.u ? ` ${d.u}` : ''}` : '', q = calorDe(x)
  if (visual === 'inversor') return { visual, icono: 'inversor', detalle: [hace, 'sin producir'] }
  if (visual === 'suelto') return { visual, icono: 'poste', detalle: [lleva(hora.ms - (sistemaDe(x).suelto ?? 0) * 36e5), x.planta.bateriaKwh ? 'con solar y batería' : 'con energía solar'] }
  if (visual === 'sinlink') return { visual, icono: 'link', detalle: ['Sin monitoreo', ''] }
  if (visual === 'strings') return { visual, icono: 'panel', detalle: [mediodia ? 'A las 12 pm' : hace, baja] }
  if (visual === 'apagon') return { visual, icono: 'sinluz', detalle: [hace, x.planta.bateriaKwh ? ((v.soc ?? 100) > 10 ? 'le queda batería' : 'batería baja') : 'sin batería'] }
  if (visual === 'mudo') { const s = calladoHace(ahora, x), k = linkDatos(x).cola(ahora); return { visual, icono: 'sindatos', detalle: [Number.isFinite(s) ? lleva(hora.ms - s * 36e5) : 'Nunca ha leído', k ? `${num(k, 0)} en cola` : ''] } }
  if (visual === 'calor') return { visual, icono: 'termometro', detalle: [`Límite, ${num(q!.limite, 0)} °C`, hace.toLowerCase()] }
  return { visual, icono: x.estado === 'falla' ? 'inversor' : 'sol', detalle: [hace, baja] }
}
/** La temperatura que motivó el aviso, y su límite. */
export function calorDe(x: Item): { v: number; limite: number; tope: number } | null {
  const c = fichaDe(x.id)?.casos.find((q) => q.clave === 'bateria_caliente' || q.clave === 'inversor_caliente'), p = c?.pruebas.find((q) => q.unidad === '°C' && q.valor.valor !== null && q.limite?.max != null)
  return p ? { v: p.valor.valor!, limite: p.limite!.max!, tope: Math.ceil((p.limite!.max! + 15) / 10) * 10 } : null
}
/** Cuánto aguanta la batería sin calle, en horas; nulo si no se sabe. */
export const aguanta = (x: Item, _dia: Dia, _ahora: number) => { const m = fichaDe(x.id)?.sistema.situacion.autonomiaMin; return m === null || m === undefined ? null : m / 60 }
/** Dónde está el problema en el edificio, y qué se escribe. */
export function donde(x: Item): ['paneles' | 'red' | 'inversor' | 'bateria', string] | null {
  if (x.estado === 'bien') return null
  const c = casoDe(x, hora.h), t = c?.titulo ?? (DATOS && alertaDe(DATOS, x.id) ? corto(alertaDe(DATOS, x.id)!) : x.asunto ?? '')
  if (x.estado === 'sinluz') return ['red', 'Sin red eléctrica']
  if (x.sinLink) return ['inversor', 'Sin Electsun Link']
  if (x.estado === 'sindatos') return ['inversor', 'Link sin respuesta']
  const sitio = c?.prueba === 'strings' || c?.prueba === 'dias' ? 'paneles' : c?.clave === 'voltaje_calle' || c?.clave === 'suelto_de_calle' ? 'red' : c?.clave?.startsWith('bateria') && x.planta.bateriaKwh ? 'bateria' : 'inversor'
  return t ? [sitio, t] : null
}
const DIBUJO: Record<string, NombreEquipo> = { multimetro: 'multimetro', pinza: 'multimetro', candado: 'candado', guantes: 'guantes', mc4: 'mc4', cepillo: 'cepillo', limpieza: 'cepillo', 'link-repuesto': 'link', link: 'link', panel: 'panel', protector: 'protector', bateria: 'bateria', inversor: 'inversor', medidor: 'medidor' }
/** El dibujo de una herramienta o una pieza; las que el diseñador aún no ha dibujado llevan un icono. */
export const dibujoDe = (l: Parada['lleva'][number]): { d: NombreEquipo } | { i: NombreIcono } => (DIBUJO[l.id] ? { d: DIBUJO[l.id]! } : { i: l.pieza ? 'equipos' : 'llave' })
/** De estas, con una basta para todas las visitas del día. */
export const unaBasta = (l: Parada['lleva'][number]) => !l.pieza

// ── La visita ──
/** El número de un string o una batería en su lista, desde 1. */
export const ordenDe = (i: Instancia) => i.n
/** El técnico puede soltar una visita que ya no le cabe: vuelve a la oficina. */
export const SUELTA = true
/** Qué se dice al dejarla en pausa. */
export const AL_PAUSAR = 'Sigue donde la dejaste, en este aparato'
/** El día de la visita, para el informe. */
export const fechaVisita = (id: string) => { const d = abiertaDe(id)?.v.dia; return corta(d ? Math.min(diaDe(d), hora.dia + diaVisita(id)) : hora.dia, false) }
/** «6_meses» → «jun 2027». */
export const proximaEn = (v: string) => { const p = partes(hora.dia), m = p.mes + (parseInt(v) || 0); return `${nombreMes(m)} ${p.anio + Math.floor(m / 12)}` }
/** Por qué no se puede enseñar esa visita; nulo mientras llega. */
export const sinVisitaDe = (id: string): string | null => { const e = id ? falloDe('visita', { id }) : null; return !id ? 'Esa visita no está en tu agenda.' : !e ? null : e.estado === 0 ? 'Sin señal, y esta visita aún no se había abierto en este aparato.' : e.message }
/** El problema está en la batería: qué pieza se enseña donde aún no hay foto. */
export const fallaEnBateria = (x: Item) => casoDe(x, hora.h)?.clave?.startsWith('bateria') ?? false
/** Lo que se dice al llamar si no hay a dónde. */
export const sinTelefono = (x: Item) => `${x.cliente || 'El cliente'} no tiene teléfono anotado`
/** Abre WhatsApp con el mensaje escrito; sin teléfono, se elige a quién. */
export const avisaCliente = (x: Item, texto: string) => { open(`https://wa.me/${telefonoDe(x) ?? ''}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener') }
/** Cuando no hay ninguna visita por delante, la casa que se enseña arriba: la que más lo necesita. */
export const sinVisita = (): Parada => ({ item: necesitan()[0] ?? FLOTA[0] ?? SIN_ITEM, hora: NaN, dura: NaN, tipo: 'Preventiva', km: null, lleva: [] })
/** ¿Ya se sabe algo de la flota? Mientras no, las listas vacías no quieren decir «ninguno». */
export const hayFlota = () => !!DATOS
/** Por qué no se pudo cargar la flota, si aún no hay ninguna que enseñar. */
export const falloFlota = () => (DATOS ? null : falloDe('flota')?.message ?? null)
/** Sin conexión: de cuándo es lo que se ve. «las 3:20 pm» o «el 24 dic». */
export function sinRedDe(): string | null { return red.sinDesde === null ? null : deCuando(red.sinDesde) }
/** Recién vuelta la app y poniéndose al día: de cuándo es lo que aún se ve. */
export const alDiaDe = (): string | null => (red.vuelve === null ? null : deCuando(red.vuelve))
const deCuando = (ms: number) => { const t = local(ms, hora.zona); return t.dia === local(ahoraMs(), hora.zona).dia ? `las ${reloj(t.h)}` : `el ${corta(t.dia, false)}` }
/** Algo que se está esperando y no va a llegar: por qué. Lo dice el indicador de carga. */
export const atasco = (): Vacio | null => fallos().vacio
/** El servidor falla, con señal: qué se dice arriba. */
export function servidorMal(): string | null { const f = fallos(); return red.sinDesde !== null || !f.caido ? null : f.viejo === null ? 'No se pudo cargar' : `Sin actualizar, datos de ${deCuando(f.viejo)}` }
export { oir as oyeDatos, reintentar }
/** Sin hablar con el servidor, lo que toca decir según quién falle: el teléfono o Electsun. */
export const segunFalla = (telefono: string, electsun = 'Electsun no responde') => (red.porque === 'servidor' ? electsun : telefono)
/** Atiende el servidor de respaldo: qué puede faltar. Nulo: es el de siempre. */
export function respaldo(): string | null {
  const r = leer('soporte', {}, 5 * 60_000)?.respaldo; if (!r) return null
  if (!r.copia) return 'Puede faltar lo último'
  const t = local(Date.parse(r.copia), hora.zona), hoy = local(ahoraMs(), hora.zona).dia
  return `Puede faltar lo de después de las ${reloj(t.h)}${t.dia === hoy ? '' : ` del ${corta(t.dia, false)}`}`
}
/** Garantías que vencen en los próximos 90 días. */
export const garantiasCerca = (): { x: Item; v: number; que: string }[] => (DATOS?.vencimientos.garantias ?? []).filter((g) => g.dias >= 0 && g.dias <= 90).flatMap((g) => { const x = FLOTA.find((q) => q.id === g.sistemaId); return x ? [{ x, v: g.dias, que: g.equipo }] : [] })
/** La ventana de una batería de 48 V. Las de alta tensión no la llevan. */
export const rangoV = (v: number | null): { a: number; b: number; bueno: [number, number] } | undefined => (v === null || (v > 40 && v < 62) ? { a: 44, b: 58, bueno: [48, 56] } : undefined)

// ── La ficha ──
/** ¿Llegó ya la ficha? Si no, el motivo o nada. Antes de eso no se dibuja un circuito que no es el suyo. */
export const fichaLista = (x: Item): true | string | null => (fichaDe(x.id) ? true : falloDe('fichaSistema', { id: x.id })?.message ?? null)
export const esNueva = (v: Visita) => !!v.nueva
/** Quien lleva ese sistema, para la visita que aún no tiene fecha. */
export const encargadoDe = (x: Item) => DATOS?.sistemas.find((s) => s.id === x.id)?.tecnico?.nombre ?? TECNICOS.find((t) => t.id === yoId())?.nombre ?? '—'
/** Teléfono del cliente, solo cifras y con código de país; nulo si no está anotado. */
export function telefonoDe(x: Item): string | null { const t = fichaDe(x.id)?.sistema.contacto?.telefono?.replace(/\D/g, ''); return !t ? null : t.length === 10 ? `1${t}` : t }
/** Marca o quita «averiado». Devuelve el motivo si no se pudo. */
export const marcarAveria = (x: Item, averiado: boolean): Promise<string | null> => mandar('marcarAveria', { id: x.id, entrada: { averiado, motivo: '' } }).then(() => { caduca('fichaSistema', x.id); caduca('flota'); return null }, (e: unknown) => (e instanceof Error ? e.message : 'No se pudo guardar.'))
/** La rejilla de 14 días: qué pasó con las lecturas de cada media hora. */
export const rejillaDe = (x: Item, ahora: number) => llegadasDe(x, ahora)

/** Los cortes de la calle de los últimos días, con el que sigue abierto. */
export const cortesCalle = (s: Sistema, _estado: Estado, _ahora: number): Apagon[] => apagonesDe(s)
export interface Conductor { calibre: string | null; tipo: string | null; proteccion: number | null }
const TRAMO = { bateria: 'bateria', calle: 'calle', casa: 'casa', inversor: 'salida', generador: 'generador', datos: 'datos' } as const
/** Los cables como se anotaron al instalar: nunca se calculan. Devuelve cómo buscar uno; `s0`, `s1`… son los strings. */
export function conductoresDe(s: Sistema): ((id: string) => Conductor | null) | null {
  const C = fichaDe(s.id)?.circuito ?? [], E = entradasDeSistema(s)
  return (id) => { const i = /^s(\d+)$/.exec(id)?.[1], q = i === undefined ? C.find((c) => c.tramo === TRAMO[id as 'casa']) : C.find((c) => c.tramo === 'string' && (c.stringId === null || E[+i]?.ids.includes(c.stringId))); return q ? { calibre: q.calibre, tipo: q.tipo, proteccion: q.proteccionA } : null }
}
/** «10 AWG, 20 A», o nada si no se anotó. */
export const textoConductor = (c: Conductor | null) => (c ? [c.calibre, c.proteccion === null ? null : `${num(c.proteccion, 0)} A`].filter(Boolean).join(', ') : '')
/** Lo que se toca con tensión en este caso, para avisarlo. */
export const TOCA = { continua: 'Continua, sigue viva con el breaker abierto', alterna: 'Alterna', bateria: 'Batería, corriente muy alta' } as const
/** El generador, si el inversor lo mide. */
export const generadorDe = (s: Sistema) => { const g = fichaDe(s.id)?.generador; return g ? { kw: g.potenciaW.valor === null ? null : g.potenciaW.valor / 1000, v: g.tensionV.valor } : null }

/** Lo que se lee en alterna, tal como lo da el inversor. La corriente no la mide ninguno de los que hay: se queda ausente. */
export const alternaDe = (s: Sistema, tension: number | null): { v: number | null; kw: number | null } | null => { const q = ultimaDe(s.id), u = q?.vale ? q.l.valores['inversor.potencia'] : null; return { v: tension, kw: typeof u === 'number' ? u / 1000 : null } }
const redDe = (s: Sistema) => fichaDe(s.id)?.red ?? null
/** El modo en que el equipo dice que trabaja, con sus palabras. Nulo si no se leyó: no se deduce de por dónde va la corriente. `undefined`: que lo diga el dibujo. */
export const modoDe = (s: Sistema, h: number): string | null | undefined => { const v = Math.abs(h - hora.h) < 0.02 ? (ultimaDe(s.id)?.l.valores['config.modoTrabajo'] ?? fichaDe(s.id)?.lectura?.valores['config.modoTrabajo']) : null; return typeof v === 'string' && v ? v : null }
/** Tres fases, según lo anotado. */
export const tension480 = (s: Sistema) => { const r = redDe(s); return r?.origen === 'anotada' && r.fases === 3 }
/** Amperios de ahora por conductor, calculados por el servidor con la potencia y la tensión de la misma lectura. Nulo: no los da. */
export const amperiosDe = (s: Sistema, h: number): { calle: number | null; casa: number | null; inversor: number | null } | null => { const q = ultimaDe(s.id); return q?.vale && Math.abs(h - hora.h) < 0.02 ? q.l.corrientesCalculadas ?? null : null }
export const nominalTexto = (s: Sistema, _tri: boolean) => { const r = redDe(s), v = r && `${[r.tensionNeutroV, r.tensionFasesV].filter((q) => q !== null).join('/')} V`; return !r ? 'Red sin anotar' : r.origen === 'propuesta' ? `Sin confirmar, ≈ ${v}` : `${r.fases === 3 ? 'Trifásica, ' : ''}${v} nominales` }
/** Tensión nominal del banco, según su ficha. */
export const nominalBateria = (s: Sistema) => { const f = fichaDe(s.id), v = f && bateriaDeFicha(f)?.tensionV; return v ? `${num(v, v % 1 ? 1 : 0)} V` : null }
export const limiteBateria = (s: Sistema) => limiteDe(s.id, 'bateria.temperatura')?.max ?? 45
/** De cada entrada: cuántos paneles en serie y cuántas filas en paralelo. */
export const filasDe = (s: Sistema, i: number) => { const e = entradasDeSistema(s)[i]; return { serie: e?.serie ?? 1, paralelo: Math.max(1, e?.ids.length ?? 1) } }
/** El sol que está cayendo, en W/m², por lo que da la mediana de los strings; con uno solo, por el cielo despejado. Estimado: no hay sensor. */
export function solDe(s: Sistema, A: (number | null)[], h: number): number {
  const L = A.flatMap((a, i) => { const imp = panelDe(s, i)?.imp; return a === null || a <= 0.2 || !imp ? [] : [(a / filasDe(s, i).paralelo / imp) * 1000] }).sort((a, b) => a - b)
  return L.length > 1 ? L[Math.floor(L.length / 2)]! : irradianciaLimpia(h) * (1 - 0.7 * (s.planta.nubes ?? 0.2))
}

/** El eje y el tramo bueno de una temperatura, con el límite del fabricante. Sin límite conocido no hay tramo que pintar. */
export function rangoTemp(s: Sistema, k: 'inversor.temperatura' | 'inversor.disipador.temperatura' | 'bateria.temperatura'): { a: number; b: number; bueno: [number, number] } | undefined { const m = limiteDe(s.id, k)?.max; return m == null ? undefined : { a: 0, b: Math.ceil((m + 15) / 10) * 10, bueno: [0, m] } }
/** Los datos eléctricos del panel de una entrada, si la ficha técnica los trae todos: sin uno no hay curva que dibujar. */
export function electricoDe(s: Sistema, i: number): { voc: number; isc: number; vmp: number; imp: number } | null { const p = panelDe(s, i); return p && p.voc && p.isc && p.vmp && p.imp ? { voc: p.voc, isc: p.isc, vmp: p.vmp, imp: p.imp } : null }
/** Lo corto de un string, para un eje: «3» de «String 3», «1 y 2» de «Strings 1 y 2»; si el nombre no lleva número, su orden. */
export const numeroDe = (nombre: string | undefined, i: number) => { const t = nombre?.replace(/^Strings? /, '') ?? ''; return t && t.length < 6 ? t : `${i + 1}` }
export const haceDe = (t: string) => (t === '—' ? t : `hace ${t}`)
/** Puerto del Link hacia el inversor. */
export const puertoDe = (x: Item) => linkDatos(x).puerto
/** Cómo habla el Link con el inversor. Mientras no lo diga, no se supone un cable. */
export const enlaceDe = (s: Sistema): string => loQueHabla(fichaDe(s.id)) ?? 'Datos'
/** Lo que daba antes de pararse: el último tramo con sol del día antes del cero. */
export const dabaAntes = (x: Item): number | null => { const P = diaFlota(x, 0).pv, i = P.findLastIndex((v) => v !== null && v > 0.3); return i < 0 ? null : P[i]! }
export const datosGenerador = (s: Sistema): [string, string][] => { const g = generadorDe(s); return [['Estado', !g || g.kw === null ? '—' : g.kw > 0.05 ? 'En marcha' : 'Parado'], ['Potencia', `${num(g?.kw)} kW`], ['Tensión', `${num(g?.v, 0)} V`]] }

/** ¿Está marcado a mano como averiado? */
export const averiadoDe = (x: Item) => !!averiaDe(x)
/** La correctiva más reciente, para abrirla desde «También el…». */
export const correctivaDe = (x: Item) => { const L = historialDe(x).filter((q) => q.que === 'visita'); return (L.find((q) => /correctiva/i.test(q.titulo)) ?? L[0])?.id ?? null }
/** Abre WhatsApp con el cliente. Devuelve lo que hay que decir, si hay algo. */
export function escribeA(x: Item): string | null { const t = telefonoDe(x); if (!t) return `${x.cliente} no tiene teléfono anotado`; open(`https://wa.me/${t}`, '_blank', 'noopener'); return null }

// ── Escáner ──
/** `total`: cuántos valores dio la última lectura completa. `distintos`: lo que no coincide con la ficha; `r` es el registro, si se sabe. */
export interface FilaE { clave: string; etiqueta: string; /** Nulo: el inversor no contestó ese registro. */ valor: string | null; nivel: 'normal' | 'aviso' | 'critica'; /** Lo que decía el escaneo anterior, si cambió. */ antes?: string }
export interface SeccionE { titulo: string; filas: FilaE[] }
export interface Escaneo { va: boolean; /** Lo que contestó, por secciones; lo que cambió, primero. */ secciones: SeccionE[]; total: number; malos: number[]; distintos: { r: string; t: string; a: string; b: string }[]; /** Cuándo fue el último; nulo si nunca. */ cuando: string | null; error: string | null }
/** El que se acaba de pedir, hasta que salga en la lista. */
const pedidos = new Map<string, string>()
/** Una fila de `linksDe`: la que se lee. */
export type Fila = { id: string; clave: string; idModbus: number | null; inversorId: string | null }
/** Los de una fila: los de su inversor. Sin saber cuál es, los de su dirección que tampoco tienen dueño. */
export const deFila = (q: { inversorId?: string | null; idModbus?: number | null }, f: Fila) => (f.inversorId ? q.inversorId === f.inversorId || (!q.inversorId && f.idModbus !== null && q.idModbus === f.idModbus) : !q.inversorId && (q.idModbus ?? null) === f.idModbus)
/** `uno`: con varios inversores, cuál. */
export function escaneoDe(x: Item, uno?: Fila | null): Escaneo {
  const clave = x.id + (uno?.clave ?? ''), L = leer('escaneos', { id: x.id }, 60_000)?.filter((q) => !uno || deFila(q, uno)), p = pedidos.get(clave), id = p ?? (L?.[0]?.estado === 'pendiente' ? L[0].id : null)
  // Mientras lee, se pregunta seguido por ese escaneo.
  const e = id ? leer('escaneo', { id }, 1500) ?? L?.find((q) => q.id === id) : undefined, va = !!id && (!e || e.estado === 'pendiente'), u = e && !va ? e : L?.find((q) => q.estado !== 'pendiente'), listo = u?.estado === 'listo' ? u : L?.find((q) => q.estado === 'listo')
  if (id && !va) { pedidos.delete(clave); if (L?.[0]?.id !== id || L[0].estado === 'pendiente') caduca('escaneos', x.id) }
  const F = (listo?.secciones ?? []).flatMap((s) => s.filas)
  // Lo que se mueve solo no es un cambio: solo los ajustes y lo que identifica al equipo. Lo que admite la batería lo dice ella, y cambia con la carga.
  const cambio = F.filter((f) => /^(config|equipo)\.(?!.*limite\w*Bms$)/.test(f.clave) && f.antes != null && f.antes !== f.valor).map((f): FilaE => ({ clave: f.clave, etiqueta: f.etiqueta, valor: f.valor, antes: f.antes!, nivel: 'aviso' })), noCuadra = (listo?.deducido ?? []).filter((d) => d.coincide === false).map((d): FilaE => ({ clave: `ficha.${d.campo}`, etiqueta: d.campo, valor: d.valor, antes: d.ficha ?? undefined, nivel: 'aviso' }))
  const secciones: SeccionE[] = [...(cambio.length ? [{ titulo: 'Cambió', filas: cambio }] : []), ...(noCuadra.length ? [{ titulo: 'No es lo de la ficha', filas: noCuadra }] : []), ...(listo?.secciones ?? []).filter((s) => s.filas.length).map((s) => ({ titulo: s.titulo, filas: s.filas.map(({ clave, etiqueta, valor, nivel }) => ({ clave, etiqueta, valor, nivel })) }))]
  return { va, secciones, total: F.length, malos: F.flatMap((f, i) => (f.nivel === 'normal' ? [] : [i])), distintos: [...cambio, ...noCuadra].map((f) => ({ r: '', t: f.etiqueta, a: f.antes ?? '', b: f.valor ?? '—' })), cuando: listo ? corta(deTs(listo.pedido, hora.zona).dia, false) : null, error: u?.estado === 'error' ? u.error ?? 'El inversor no respondió' : null }
}
/** Pide al Link que lea el inversor entero. Solo lectura. Devuelve el motivo si no se pudo. */
export const escanea = (x: Item, uno?: Fila | null): Promise<string | null> => mandar('escanear', { id: x.id, ...(uno && { consulta: { link: uno.id, ...(uno.idModbus && { idModbus: uno.idModbus }) } }) }).then((e) => { pedidos.set(x.id + (uno?.clave ?? ''), e.id); caduca('escaneos', x.id); return null }, (e: unknown) => (e instanceof Error ? e.message : 'No se pudo escanear.'))
/** Vuelve a mirar ya, sin esperar al latido: mientras se escanea. */
export const pulsa = () => publicar()
/** Si lo último que llegó no es de hoy: ese día, hasta qué hora y cuál es. */
export function ultimoDia(x: Item): { d: Dia; fin: number; t: string; /** Número del día. */ n: number } | null { const u = ultimaDe(x.id); if (!u) return null; const t = deTs(u.l.ts, hora.zona); return t.dia === hora.dia ? null : { d: diaDeSistema(x.id, t.dia), fin: t.h, t: corta(t.dia, false), n: t.dia } }
/** Muchos inversores de inyección se apagan al ponerse el sol: no contestar es lo normal, y el servidor lo dice. */
export const duerme = (s: Sistema) => fichaDe(s.id)?.sistema.situacion.tono === 'descanso' && !ultimaDe(s.id)?.vale
/** Sin una lectura de ahora no se puede decir que todo esté bien: qué se dice en su lugar. Nulo: hay lectura. */
export function sinAhora(x: Item): { t: string; d: string; n: NombreIcono } | null {
  const u = ultimaDe(x.id), s = sistemaDe(x); if (u?.vale) return null
  const d = u ? `La última, ${cuandoFue(deTs(u.l.ts, hora.zona), hora.dia)}` : 'Aún no ha llegado ninguna'
  return duerme(s) ? { t: 'Descansa', d, n: 'luna' } : estaSinLink(s) ? { t: 'Sin monitoreo', d: 'No tiene Electsun Link', n: 'link' } : { t: 'Sin lectura reciente', d, n: 'sindatos' }
}
/** Hoy no ha llegado nada, así que tampoco se puede decir que no pasó nada. */
export const sinLecturas = (x: Item) => { const d = diaFlota(x, 0); return d.pv.every((v) => v === null) && d.casa.every((v) => v === null) }
export const estaSinLink = (s: Sistema) => { const f = fichaDe(s.id); return !!f && !f.sistema.monitoreo }

// ── La oficina ──
/** La agenda del equipo está en el menú de la oficina, y una visita se abre en ella. */
export const AGENDA = true
export const mesDeHoy = () => larga(hora.dia, true).split(' de ')[1]!
/** Quién lleva ese sistema. */
export const tecnicoDeItem = (x: Item): string | null => DATOS?.sistemas.find((s) => s.id === x.id)?.tecnico?.id ?? null
export const suyosDe = (t: string): Item[] => FLOTA.filter((x) => tecnicoDeItem(x) === t)
/** Qué mide el porcentaje de cada sistema en «Rendimiento». */
/** Por qué falta el rendimiento de la semana. */
const SIN_RENDIR: Record<string, string> = { averiado: 'averiado', sin_datos: 'sin lecturas', sin_historia: 'pocos días', sin_potencia: 'falta la potencia' }
export const porQueNoRinde = (x: Item): string | null => { const r = DATOS?.sistemas.find((s) => s.id === x.id)?.rendimiento; return r && r.valor === null ? SIN_RENDIR[r.motivo] ?? null : null }
/** Con qué se compara el rendimiento. El esperado es el del servidor (`apps/api/src/dominio/produccion.ts`): el sol de cada día, sus kWp y su orientación. */
export const rindeQue = () => 'de lo esperado'
export const conQueCompara = (): string | null => 'En los sistemas reales, cada día contra el sol que hubo; sin ese dato, contra el promedio de su mes en la zona. NASA POWER (CC BY 4.0).'
export { esNuevo, huecoDe, sinRinde } from './negocio.ts'
/** Lo que sale abierto en escritorio al entrar en cada pantalla. */
export const elegidoDe = (que: 'tecnico' | 'cotizacion' | 'rinde'): string | null => (que === 'tecnico' ? TECNICOS[0]?.id : que === 'cotizacion' ? (lee().cotizaciones.find((c) => c.estado === 'enviada') ?? lee().cotizaciones[0])?.id : FLOTA.filter((x) => vivoDe(x, 0).rinde !== null).sort((a, b) => vivoDe(a, 0).rinde! - vivoDe(b, 0).rinde!)[0]?.id) ?? null
/** Solo se ofrece «Deshacer» si de verdad se puede. */
export const seDeshace = (d: () => void) => (d === fijo ? undefined : d)
/** «≈ 12 km»; nada si no se sabe de dónde sale. */
export const kmTexto = (km: number | null) => (km === null ? '' : `≈ ${num(km, 0)} km`)
const manda = (t: string, texto: string) => { open(`https://wa.me/${t}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener'); return null }
const escribe = (x: Item, texto: string): string | null => { const t = telefonoDe(x); if (!t) return fichaLista(x) === true ? `${x.cliente} no tiene teléfono anotado` : 'Un momento, aún se carga su teléfono'; return manda(t, texto) }
const recordatorio = (q: Cotizacion, nombre: string) => `Hola, ${nombre}. Le recordamos la cotización ${q.numero}, ${q.motivo}, por ${q.moneda === 'USD' ? 'US$' : 'RD$'} ${num(q.total, 2)}. Vence el ${fechaEn(q.vence)}.`
/** Abre WhatsApp con el recordatorio escrito. Devuelve lo que hay que decir, si hay algo. */
export const recuerda = (q: Cotizacion, x: Item) => escribe(x, recordatorio(q, x.cliente))
/** A quien aún no tiene sistema: con el teléfono de su ficha de cliente. */
export const recuerdaA = (q: Cotizacion, nombre: string, telefono: string | null): string | null => { const c = telefono?.replace(/\D/g, ''); return c ? manda(c.length === 10 ? `1${c}` : c, recordatorio(q, nombre)) : `${nombre} no tiene teléfono anotado` }
export const ofrecePlan = (x: Item) => escribe(x, `Hola, ${x.cliente}. Le escribimos de Electsun por el mantenimiento de ${x.nombre}.`)
export { abre, hayAgenda, llego, lunes, modelosDe, ponPuesto, porBajar, PUEDE }
export { marcarLleva, nombresDe, panelDe, saludDesde, SIN_ITEM, textoPaneles, vivaDe }

/** Con qué nombre se ve lo que se acaba de anotar, mientras el servidor contesta. */
export const quienAnota = (_papel: Papel) => quien.yo?.nombre ?? ''
