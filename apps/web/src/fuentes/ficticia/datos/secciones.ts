import { azar, balance, duracion, N, num, PONE, reloj, SALE, suma, type Dia } from './modelo.ts'
import { CASO } from './casos.ts'
import { calleDe, climaDe, cortesCalle, diaPasado, HOY, type Cielo, type Estado, type Sistema } from './sistemas.ts'
import { climaCliente, diaCorto, diaLargo, energiaDe, relojCasa, sumaBal, type Bal, type HoraCasa, type Periodo } from './cliente.ts'
import { propiaDe, type Parte } from './equipo.ts'

/**
 * Lo que enseñan Energía, La calle y Clima, cada una en un solo objeto. Las pantallas no calculan nada: lo reciben hecho.
 * Junto a cada dato va la ruta de la API de la que sale (`docs/api-cambios-15.md`). Lo que no se sabe es nulo.
 * Aquí se arma con el simulador; en la app, un adaptador devuelve estos mismos tipos.
 */

/** Por qué no hay nada que enseñar: aún llega, o no hay conexión y ese periodo no se guardó. */
export type Falta = 'cargando' | 'sinred' | 'fallo' | 'nada' | null
/** Días desde que se encendió. */
export const edadDe = (s: Sistema) => (CASO === 'estreno' ? 0 : CASO === 'nuevo' ? 1 : Math.round((25 - (s.equipos.find((e) => e.id === 'paneles')?.garantia ?? 24)) * 365))
const bat = (s: Sistema) => s.planta.bateriaKwh > 0, red = (s: Sistema) => s.tipo !== 'aislado'

// ── Energía ──
export interface TramoE {
  id: string; /** Días o meses que hace. */ k: number; /** Bajo la barra. */ t: string; largo: string
  /** `/historia` → `puntos`. Nulo: no se midió. */ pv: number | null; casa: number | null
  /** `puntos[].cargaCalculada`: lleva «≈». */ calculada: boolean
  /** `puntos[].origen`. */ origen: { sol: number; bateria: number; calle: number; planta: number; sin: number } | null
  /** `/rendimiento` → `puntos[].esperadoKwh`. */ esperado: number | null
  /** `/ahorro` → `puntos[].compradoKwh` y `entregadoKwh`. */ comprado: number | null; vendido: number | null
}
/** Una rejilla de día por hora: `/calor?dato=pv` y `?dato=carga`. */
export interface Rejilla { filas: { t: string; largo: string; horas: (number | null)[] }[]; max: number; leyendo?: boolean }
export interface VistaEnergia {
  periodo: Periodo; paso: number; titulo: string; hayAntes: boolean; bateria: boolean; calle: boolean
  /** `/historia` → `totales`: `pv`, `carga`, `importada`, `exportada`. */
  total: { pv: number | null; casa: number | null; comprado: number | null; vendido: number | null; calculada: boolean }
  /** `/ahorro` → `cambio.generacion` y `cambio.consumo`, como fracción. */
  cambio: { pv: number | null; casa: number | null; con: string } | null
  /** Solo hoy: `/pronostico` → `hoy.esperadoKwh`. */ previsto: number | null
  /** `/rendimiento` → `frenteALoEsperado`. */ frente: number | null
  /** `/historia` → `repartoEnergia` (API 17). `perdida` es la columna `resto`. */ balance: Bal | null
  /** Solo en un día: `/historia?periodo=dia` → `puntos`. */ curvas: Dia | null
  tramos: TramoE[]
  /** `/rendimiento` → `pico`, `kwhPorKwp` y `record`. */
  pico: { kw: number; cuando: string } | null; pleno: number | null; record: { kwh: number; cuando: string } | null
  /** `/ahorro` → `propia`. */ propia: Parte[]; /** Lo dice el propio inversor; si no, lleva «≈». */ dicho: boolean
  /** `/reloj?dias=14`. `dias`: los que entran en la cuenta. */ reloj: { dias: number; horas: (HoraCasa | null)[]; leyendo?: boolean }
  calor: { pv: Rejilla; casa: Rejilla }
}
const records = new Map<string, VistaEnergia['record']>()
/** El pico de un año entero: el mejor instante de cada día. */
const picoDe = (s: Sistema, edad: number, hoy: Dia, i: number) => { let r: VistaEnergia['pico'] = null; for (let k = Math.min(edad, 344); k >= 0; k--) (k ? diaPasado(s, k).pv : hoy.pv.slice(0, i)).forEach((v) => { if (v !== null && v > (r?.kw ?? 0.2)) r = { kw: v, cuando: k ? diaCorto(k) : 'hoy' } }); return r as VistaEnergia['pico'] }
const recordDe = (s: Sistema, edad: number) => { const c = `${s.id}${edad}`; if (!records.has(c)) { let r: VistaEnergia['record'] = null; for (let k = 1; k <= Math.min(edad, 344); k++) { const v = suma(diaPasado(s, k).pv); if (v > (r?.kwh ?? 0.5)) r = { kwh: v, cuando: diaCorto(k) } } records.set(c, r) } return records.get(c)! }
const FILAS = 14
export const relojDeCasa = (s: Sistema): VistaEnergia['reloj'] => { const edad = edadDe(s); return { dias: Math.min(14, edad), horas: edad ? relojCasa(s, Math.min(14, edad)) : Array<null>(24).fill(null) } }
/** Los ratos de un día con lecturas. Solo el caso `huecos` tiene días a medias. */
const leidoDe = (k: number, fin: number) => (CASO === 'huecos' && k === 9 ? [{ desde: 0, hasta: 9.5 }, { desde: 15, hasta: 24 }] : CASO === 'huecos' && (k === 2 || k === 5) ? [{ desde: 6.5, hasta: 19 }] : [{ desde: 0, hasta: k ? 24 : fin }])
export function vistaEnergia(s: Sistema, hoy: Dia, ahora: number, estado: Estado, periodo: Periodo, paso: number): VistaEnergia {
  const edad = edadDe(s), q = energiaDe(s, hoy, ahora, periodo, paso, edad), corte = estado === 'sindatos' ? ahora - 0.95 : ahora, sinHoy = !hoy.pv.some((v) => v !== null), kwp = s.planta.kwp, calculada = s.equipos.find((e) => e.id === 'inversor')?.marca !== 'WeCo'
  const tramos = q.tramos.map((x): TramoE => ({ id: x.id, k: x.k, t: x.t, largo: x.largo, pv: x.b.sol, casa: x.b.casa, calculada, origen: { sol: x.b.solCasa, bateria: x.b.bateriaCasa, calle: x.b.calleCasa, planta: 0, sin: 0 }, esperado: x.esperado, comprado: red(s) ? x.b.calleCasa : null, vendido: red(s) ? x.b.solCalle : null }))
  // Los días de antes de encenderse se quedan en su sitio, vacíos: el periodo no cambia de forma.
  const faltan = periodo === 'semana' ? 7 - tramos.length : periodo === 'anio' ? 12 - tramos.length : 0, primero = tramos[0]
  const vacios = primero ? Array.from({ length: Math.max(0, faltan) }, (_, i): TramoE => { const k = primero.k + faltan - i; return { id: `v${k}`, k, t: periodo === 'semana' ? diaLargo(k).slice(0, 3).toLowerCase() : ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'][(12 - k + 12) % 12]!, largo: periodo === 'semana' ? diaLargo(k) : '', pv: null, casa: null, calculada: false, origen: null, esperado: null, comprado: null, vendido: null } }) : []
  const deMes = periodo === 'mes' && primero && +primero.t > 1 ? Array.from({ length: +primero.t - 1 }, (_, i): TramoE => ({ id: `v${i}`, k: primero.k + +primero.t - 1 - i, t: String(i + 1), largo: diaLargo(primero.k + +primero.t - 1 - i), pv: null, casa: null, calculada: false, origen: null, esperado: null, comprado: null, vendido: null })) : []
  const b = q.total, rel = relojCasa(s, Math.min(14, edad)), n = Math.min(FILAS, edad + 1)
  const rejilla = (que: 'pv' | 'casa'): Rejilla => { const filas = Array.from({ length: n }, (_, i) => { const k = n - 1 - i, d = k ? diaPasado(s, k) : hoy; return { t: k ? diaCorto(k).split(' ')[0]! : 'Hoy', largo: diaLargo(k), horas: Array.from({ length: 24 }, (_, h) => (!leidoDe(k, corte).some((r) => h + 0.5 > r.desde && h + (k ? 0.5 : 1) <= r.hasta) ? null : suma(d[que].slice(h * 6, h * 6 + 6)))) } }); return { filas, max: Math.max(0.1, ...filas.flatMap((f) => f.horas.map((v) => v ?? 0))) } }
  return {
    periodo, paso, titulo: q.titulo, hayAntes: q.hayAntes, bateria: bat(s), calle: red(s),
    total: { pv: b.sol, casa: b.casa, comprado: red(s) ? b.calleCasa : null, vendido: red(s) ? b.solCalle : null, calculada },
    cambio: q.antes && q.antes.sol > 1 ? { pv: b.sol / q.antes.sol - 1, casa: q.antes.casa > 0.5 ? b.casa / q.antes.casa - 1 : null, con: q.antes.nombre.replace(/ de (\S{3})\S*$/, ' $1') } : null,
    previsto: periodo === 'dia' && !paso && !sinHoy ? b.sol + suma(hoy.esperado.slice(Math.round(corte * 6))) : null, frente: q.esperado > 1 ? b.sol / q.esperado : null, balance: b.casa > 0.05 ? b : null,
    curvas: q.dia, tramos: [...vacios, ...deMes, ...tramos], pico: q.pico ? { kw: q.pico.kw, cuando: periodo === 'dia' ? reloj(q.pico.h) : q.pico.cuando.toLowerCase().replace(/^(\S{3})\S* (\d+)( de (\S{3})\S*)?.*/, (_, d: string, n: string, _m, m?: string) => (m ? `${n} ${m}` : `${d} ${n}`)) } : periodo === 'anio' ? picoDe(s, edad, hoy, Math.round(corte * 6)) : null, pleno: b.sol > 0.05 ? b.sol / kwp : null, record: edad > 6 ? recordDe(s, edad) : null,
    propia: CASO === 'estreno' ? propiaDe(s, balance(hoy, Math.round(corte * 6)), sinHoy).slice(0, 1) : CASO === 'nuevo' ? propiaDe(s, balance(hoy, Math.round(corte * 6)), sinHoy).map((p, i) => (i ? { ...propiaDe(s, sumaBal([balance(hoy, Math.round(corte * 6)), balance(diaPasado(s, 1))]), sinHoy)[0]!, t: p.t } : p)) : propiaDe(s, balance(hoy, Math.round(corte * 6)), sinHoy), dicho: !calculada,
    reloj: { dias: Math.min(14, edad), horas: edad ? rel : Array<null>(24).fill(null) }, calor: { pv: rejilla('pv'), casa: rejilla('casa') },
  }
}

// ── La calle ──
export interface CorteV { id: string; /** Días que hace que empezó. */ k: number; desde: number; hasta: number; /** Sigue sin luz. */ abierto: boolean; /** Si la casa siguió con luz. Nulo: no se sabe. Sin batería, `no`. Pedido a la API: hoy solo viene la cuenta (`cubrio`). */ cubrio: 'si' | 'no' | null; cuando: string; dura: string }
/** Un rato con luz en la calle en que el inversor se soltó de ella: la casa fue por su cuenta. No es un corte y no cuenta como tal. */
export interface SueltoV { id: string; k: number; desde: number; hasta: number; abierto: boolean; cuando: string; dura: string; /** El aviso junta varias veces: va de la primera a la última, y no se dibuja. */ varias: boolean }
export interface ColumnaC { id: string; /** Días o meses que hace. */ k: number; t: string; largo: string; /** `/calle` → `puntos[].minutosSinLuz`. Nulo: no se leyó. */ min: number | null; cortes: number | null; /** `/calle` → `puntos[].leido`: los ratos del día con lecturas; lo demás va vacío, porque ahí no se sabe. Nulo: no consta a qué horas se leyó. */ leido: { desde: number; hasta: number }[] | null }
export type PeriodoC = 'semana' | 'mes' | 'anio'
export interface VistaCalle {
  periodo: PeriodoC; titulo: string; bateria: boolean
  /** `/calle` → `leidas`: de cada 100 horas del periodo, cuántas se leyeron. Nulo: no consta. */ leido: number | null
  /** `situacion.calle` y `/ahora`. `suelto`: hay luz, pero el inversor va por su cuenta. No es un corte. */
  ahora: { estado: 'conluz' | 'sinluz' | 'suelto' | 'sindato'; desde: string | null; dura: string | null; v: number | null; hz: number | null }
  /** `/calle?corridos=true` → `horasSinLuz`, `apagones`, `masLargoMin`, `cubrio`. */
  horas: number | null; cuantos: number | null; largo: number | null; cubrio: { si: number; no: number; noSeSabe: number } | null
  /** `/calle` → `cortes`, del más nuevo al más viejo. */ cortes: CorteV[]
  /** `/alertas` → `suelto_de_calle`, del más nuevo al más viejo. */ sueltos: SueltoV[]
  columnas: ColumnaC[]; /** Cortes que tocaron cada hora del día, sacados de `cortes`. */ porHora: number[]; /** Solo en el año: cuántos por mes y hora. */ rejilla: number[][] | null
  /** `/series?claves=red.tension,red.frecuencia`, con `/calle?periodo=dia` para los extremos. `bueno`: solo con la red de la casa confirmada. */
  tension: { v: (number | null)[]; min: number | null; max: number | null; a: number; b: number; bueno: [number, number] | null }; hz: { v: (number | null)[]; min: number | null; max: number | null; a: number; b: number; bueno: [number, number] | null }
  /** `/ahorro` → `puntos[].compradoKwh` y `entregadoKwh`. */ compra: { id: string; t: string; largo: string; de: number | null; a: number | null }[]; comprado: number | null; vendido: number | null
}
export function vistaCalle(s: Sistema, hoy: Dia, ahora: number, estado: Estado, periodo: PeriodoC): VistaCalle {
  const edad = edadDe(s), dias = periodo === 'semana' ? 7 : periodo === 'mes' ? 30 : 345, bateria = bat(s), sinLuz = estado === 'sinluz', suelto = !!s.suelto && estado === 'normal', sin = estado === 'sindatos', fin = sin ? ahora - 0.95 : ahora
  const C = [...cortesCalle(s).map((a) => ({ k: HOY - a.dia, desde: a.desde, hasta: a.hasta, abierto: false })), ...(sinLuz ? [{ k: 0, desde: ahora - 0.783, hasta: ahora, abierto: true }] : [])].filter((c) => c.k < dias && c.k <= edad && (c.k || c.desde < fin)).sort((a, b) => a.k - b.k || b.desde - a.desde)
  const cubre = (c: { k: number; desde: number; hasta: number }): CorteV['cubrio'] => { if (!bateria) return 'no'; if (c.hasta - c.desde < 0.084 || (c.k > 6 && azar(c.k * 7.7) > 0.86)) return null; if (s.id === 'colmado' && c.hasta - c.desde > 2.4) return 'no'; const d = c.k ? diaPasado(s, c.k) : hoy; return d.casa.slice(Math.ceil(c.desde * 6), Math.floor(c.hasta * 6)).every((v) => (v ?? 1) > 0.03) ? 'si' : 'no' }
  const cortes = C.map((c): CorteV => ({ ...c, id: `${c.k}-${c.desde.toFixed(2)}`, cubrio: cubre(c), cuando: `${diaLargo(c.k).replace(/ de .*/, '')}, ${reloj(c.desde)}${c.abierto ? '' : ` a ${reloj(c.hasta)}`}`.replace(/\s(am|pm)( a \S+\s\1)$/, '$2'), dura: duracion(c.hasta - c.desde) })), mins = (L: CorteV[]) => Math.round(L.reduce((a, c) => a + (c.hasta - c.desde) * 60, 0))
  const mes = (k: number) => { const f = new Date(Date.UTC(2027, 0, HOY - k)); return (2027 - f.getUTCFullYear()) * 12 - f.getUTCMonth() }, MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
  const columnas: ColumnaC[] = periodo === 'anio'
    ? Array.from({ length: 12 }, (_, i) => { const m = 11 - i, L = cortes.filter((c) => mes(c.k) === m), n = MESES[(12 - m) % 12]!, hay = mes(Math.min(edad, 344)) >= m; return { id: `m${m}`, k: m, t: n[0]!.toUpperCase(), largo: `${n[0]!.toUpperCase()}${n.slice(1)}${m ? ' 2026' : ''}`, min: hay ? mins(L) : null, cortes: hay ? L.length : null, leido: null } })
    : Array.from({ length: dias }, (_, i) => { const k = dias - 1 - i, L = cortes.filter((c) => c.k === k), hay = k <= edad; return { id: `d${k}`, k, t: periodo === 'semana' ? (k ? diaLargo(k + 7).slice(0, 3).toLowerCase() : 'hoy') : diaCorto(k).split(' ')[0]!, largo: diaLargo(k), min: hay ? mins(L) : null, cortes: hay ? L.length : null, leido: hay ? leidoDe(k, fin) : [] } }).filter((c) => c.k <= Math.max(6, edad))
  const porHora = Array.from({ length: 24 }, (_, h) => cortes.filter((c) => c.desde < h + 1 && c.hasta > h).length), r = calleDe(s, ahora, sinLuz, suelto), i = Math.floor(fin * 6)
  const enSerie = (f: (h: number) => number | null) => Array.from({ length: N }, (_, j) => (j > i ? null : f(j / 6))), apagado = (h: number) => sinLuz && h >= ahora - 0.783
  const V = enSerie((h) => (apagado(h) ? null : calleDe(s, h, false, suelto && h >= ahora - s.suelto!).tension)), H = enSerie((h) => (apagado(h) ? null : calleDe(s, h, false).frecuencia)), ext = (L: (number | null)[], f: typeof Math.min) => { const q = L.filter((v): v is number => v !== null); return q.length ? f(...q) : null }
  const e = energiaDe(s, hoy, ahora, periodo === 'anio' ? 'anio' : 'dia', 0, edad), D = periodo === 'anio' ? e.tramos.map((t) => ({ id: t.id, t: t.t, largo: t.largo, de: t.b.calleCasa as number | null, a: t.b.solCalle as number | null })) : columnas.map((c) => { if (c.min === null) return { id: c.id, t: c.t, largo: c.largo, de: null, a: null }; const b = c.k ? balance(diaPasado(s, c.k)) : balance(hoy, Math.round(fin * 6)); return { id: c.id, t: c.t, largo: c.largo, de: b.calleCasa as number | null, a: b.solCalle as number | null } })
  const S = CASO === 'suelto' ? [{ k: 0, desde: ahora - (s.suelto ?? 0.185), hasta: ahora, abierto: suelto }, { k: 9, desde: 15.2, hasta: 15.95, abierto: false }].filter((c) => c.k < dias) : []
  const sueltos = S.map((c): SueltoV => ({ ...c, id: `s${c.k}`, varias: false, cuando: `${diaLargo(c.k).replace(/ de .*/, '')}, ${reloj(c.desde)}${c.abierto ? '' : ` a ${reloj(c.hasta)}`}`.replace(/\s(am|pm)( a \S+\s\1)$/, '$2'), dura: duracion(c.hasta - c.desde) }))
  const mas = cortes.reduce((a, c) => Math.max(a, c.hasta - c.desde), 0)
  return {
    periodo, titulo: periodo !== 'anio' && edad < (periodo === 'semana' ? 6 : 29) ? (edad ? `Desde el ${diaLargo(edad + 7).toLowerCase()}` : 'Desde hoy') : periodo === 'semana' ? 'Últimos 7 días' : periodo === 'mes' ? 'Últimos 30 días' : 'Últimos 12 meses', bateria, leido: periodo === 'anio' ? null : (columnas.flatMap((c) => c.leido ?? []).reduce((a, r) => a + r.hasta - r.desde, 0) / (Math.min(dias - 1, edad) * 24 + ahora)) * 100,
    ahora: { estado: sin ? 'sindato' : sinLuz ? 'sinluz' : suelto ? 'suelto' : 'conluz', desde: sinLuz ? `Hoy, ${reloj(ahora - 0.783)}` : suelto ? `Hoy, ${reloj(ahora - s.suelto!)}` : null, dura: sinLuz ? '47 min' : suelto ? duracion(s.suelto!) : null, v: sin || sinLuz ? null : r.tension, hz: sin || sinLuz ? null : r.frecuencia },
    horas: mins(cortes) / 60, cuantos: cortes.length, largo: cortes.length ? mas : null, cubrio: bateria ? { si: cortes.filter((c) => c.cubrio === 'si').length, no: cortes.filter((c) => c.cubrio === 'no').length, noSeSabe: cortes.filter((c) => !c.cubrio).length } : null,
    cortes, sueltos, columnas, porHora, rejilla: periodo === 'anio' ? columnas.map((c) => Array.from({ length: 24 }, (_, h) => cortes.filter((q) => mes(q.k) === c.k && q.desde < h + 1 && q.hasta > h).length)) : null,
    tension: { v: V, min: ext(V, Math.min), max: ext(V, Math.max), a: 195, b: 275, bueno: [216, 254] }, hz: { v: H, min: ext(H, Math.min), max: ext(H, Math.max), a: 58.4, b: 61.4, bueno: [59.3, 60.5] },
    compra: D, comprado: D.reduce((a, q) => a + (q.de ?? 0), 0), vendido: D.reduce((a, q) => a + (q.a ?? 0), 0),
  }
}

// ── Clima ──
export interface HoraV { /** Horas desde las 12 am de hoy: mañana a las 3 pm es 39. */ q: number; temp: number | null; /** De 0 a 1. */ nubes: number | null; mm: number | null; cielo: Cielo | null; /** `/pronostico` → `horas`: hoy y mañana. */ kwh: number | null; bajo: number | null; alto: number | null; /** Lo que la casa suele gastar a esa hora: `/reloj`. */ casa: number | null }
export interface DiaV { id: string; t: string; largo: string; /** Días que faltan; negativo, ya pasó. */ en: number; kwh: number | null; bajo: number | null; alto: number | null; /** Lo que dio. Hoy, lo que lleva. */ fue: number | null; /** Lo que se dijo antes de que pasara: `/pronostico` → `pasados`. */ dicho: number | null; cielo: Cielo | null; min: number | null; max: number | null; mm: number | null }
export interface VistaClima {
  sector: string
  /** `/clima` → `ahora`. La fuente no mide el sol: `sol` lleva «≈». */
  ahora: { temp: number; sensacion: number | null; humedad: number | null; nubes: number | null; viento: number | null; rumbo: number | null; de: string; uv: number | null; sol: number | null; cielo: Cielo } | null
  sale: number; pone: number; horas: HoraV[]
  /** Cuándo el techo dará más de lo que la casa suele gastar: `/pronostico` → `horas` menos `/reloj`. */ sobra: { t: string; desde: number; hasta: number; kwh: number }[]
  /** Lo que pasó, hoy y los seis que vienen. `/pronostico` → `pasados` y `dias`; temperatura y lluvia, `/clima` → `dias`. */ dias: DiaV[]
  /** `/pronostico` → `margen`, como fracción, y los días de los que sale (`base.diasDeError`). */ margen: number | null; deDias: number
  /** `/clima` → `atribucion`: va siempre a la vista. */ fuente: string; /** Hora de lo último que llegó, si está atrasado. */ atrasado: string | null
}
const RUMBOS = ['norte', 'nordeste', 'este', 'sudeste', 'sur', 'sudoeste', 'oeste', 'noroeste']
export function vistaClima(s: Sistema, hoy: Dia, ahora: number, estado: Estado, senal: boolean): VistaClima {
  const edad = edadDe(s), c = climaDe(s, ahora), q = climaCliente(s, hoy, ahora), ini = Math.floor(ahora), corte = estado === 'sindatos' ? ahora - 0.95 : ahora, gasto = edad >= 1 ? q.gasto : null, van = balance(hoy, Math.round(corte * 6)).sol, resta = suma(hoy.esperado.slice(Math.round(corte * 6)))
  const horas = Array.from({ length: 48 - ini }, (_, i): HoraV => { const x = ini + i, h = x % 24, D = q.dias[x < 24 ? 0 : 1]!, w = climaDe(s, x < 24 ? x : h), cielo = i ? c.horas[i - 1]?.cielo ?? climaDe(s, ahora + 23).horas[i - 24]?.cielo ?? null : c.cielo, nubes = cielo === 'lluvia' ? 0.9 : cielo === 'nublado' ? 0.75 : cielo === 'parcial' ? 0.4 : 0.1 + 0.1 * azar(x), k = D.curva[h] ?? 0, m = D.margen / Math.max(1, D.kwh); return { q: x, temp: i ? w.temp + (x < 24 ? 0 : 0.6) : c.temp, nubes, mm: cielo === 'lluvia' ? 0.6 + 2.6 * azar(x * 3) : 0, cielo, kwh: k, bajo: k * (1 - m * 1.4), alto: k * (1 + m * 1.4), casa: gasto?.[h] ?? null } })
  const pasados = q.acierto.filter((a) => a.k <= edad && CASO !== 'nuevo'), dias: DiaV[] = [
    ...pasados.map((a): DiaV => ({ id: `p${a.k}`, t: diaLargo(a.k + 7).slice(0, 3), largo: diaLargo(a.k), en: -a.k, kwh: null, bajo: null, alto: null, fue: a.fue, dicho: a.dicho, cielo: null, min: null, max: null, mm: null })),
    ...q.dias.map((d, i): DiaV => { const kwh = i ? d.kwh : van + resta, m = i ? d.margen : resta * 0.12; return { id: `d${i}`, t: d.nombre, largo: d.largo, en: i, kwh, bajo: kwh - m, alto: kwh + m, fue: i ? null : van, dicho: null, cielo: d.cielo, min: d.min, max: d.max, mm: d.cielo === 'lluvia' ? 9 + 6 * azar(i) : d.cielo === 'nublado' ? 1.2 : 0 } })]
  const sobra = [0, 1].flatMap((d) => { const L = horas.filter((q) => Math.floor(q.q / 24) === d && q.kwh !== null && q.casa !== null && q.kwh - q.casa > 0.3); return L.length > 1 ? [{ t: d ? 'Mañana' : 'Hoy', desde: L[0]!.q % 24, hasta: (L.at(-1)!.q % 24) + 1, kwh: L.reduce((a, q) => a + q.kwh! - q.casa!, 0) }] : [] })
  return { sobra, sector: s.sector, ahora: { temp: c.temp, sensacion: c.sensacion, humedad: c.humedad, nubes: c.nubes, viento: c.viento, rumbo: c.rumbo, de: RUMBOS[Math.round(c.rumbo / 45) % 8]!, uv: c.uv, sol: c.irradiancia, cielo: c.cielo }, sale: SALE, pone: PONE, horas, dias, margen: pasados.length ? q.error : null, deDias: pasados.length, fuente: 'MET Norway', atrasado: senal ? null : reloj(ahora - 1.2) }
}
export { num, type Bal, type HoraCasa, type Periodo }
/** Los trozos de un corte, uno por cada día que tocó. Aquí ninguno pasa de medianoche. */
export const trozosDe = (c: Pick<CorteV, 'k' | 'desde' | 'hasta'>) => [{ k: c.k, desde: c.desde, hasta: c.hasta }]
/** El simulador siempre lo sabe todo. */
export const faltaEnergia = (_s: Sistema, _p: Periodo, _n: number): Falta => null, faltaCalle = (_s: Sistema, _e: Estado, _p: PeriodoC): Falta => null, faltaClima = (_s: Sistema): Falta => null
