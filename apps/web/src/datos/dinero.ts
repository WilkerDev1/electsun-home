/**
 * Lo que enseña Ahorro. Todo sale de `/sistemas/:id/ahorro`: este mes, y los doce meses corridos para los kWh.
 * Sin una tarifa que alguien haya dicho no sale ni un peso, y sin el costo no se habla de recuperarlo. Con los tramos de su
 * distribuidora, el ahorro lo dice el servidor: aquí no se vuelve a multiplicar.
 */
import type { Api } from '@electsun/contratos'
import { corta, diaDe, nombreMes, partes } from '../fuentes/real/adaptar/tiempo.ts'
import { caduca, falloDe, hora, leer, mandar, retocar } from '../fuentes/real/tienda.ts'
import { faltaTarifa, haLeido } from './hogar.ts'
import { huellaDe, type HuellaV } from './historial.ts'
import type { Dia } from './modelo.ts'
import { sinEllo, type Falta } from './secciones.ts'
import type { Sistema } from './sistemas.ts'

export interface Tarifa { /** Con tramos, lo que sale de media; nulo si aún no hay de qué sacarla. */ v: number | null; /** `dinero.fuenteTarifa`. */ quien: 'cliente' | 'oficina'; nota: string | null; /** Fecha en corto. */ anotada: string }
export interface MesD { k: number; t: string; largo: string; /** Nulo: no se sabe lo de ese mes. */ ahorro: number | null; acumulado: number | null; /** kWh que la casa sacó de sus paneles y su batería. */ propio: number | null; calle: number | null; /** Lo pagado a la red, en RD$. */ pago: number | null; /** Hay cuenta que abrir de ese mes: su `mes`. */ cuenta: string | null }
export type Distribuidora = Api.Distribuidora
export type CuentaMes = Api.CuentaMes
export type Prueba = NonNullable<Api.FacturaLuz['prueba']>
/** Quién le cobra la luz y lo que sale de ello. */
export interface Luz {
  /** Nulo: con un precio escrito, o sin nada. */ tarifa: { distribuidora: Distribuidora; codigo: string; potencia: boolean } | null; neta: boolean | null; propuesta: Distribuidora | null; prueba: Prueba | null; /** Del más viejo al de ahora. */ cuentas: CuentaMes[]
  /** `cierre`: solo en diciembre. `pago` nulo: ese precio no está publicado. */ credito: { ahora: number; cierre: { kwh: number; pago: number | null } | null } | null
  /** Lo que mandó este mes, hasta hoy, y lo que le costó. */ manda: number | null; cargo: { precio: number; desde: string | null; ya: boolean } | null
}
export interface VistaDinero {
  tarifa: Tarifa | null; /** Una guardada que nadie ha confirmado: se ofrece, no se usa. */ antigua: number | null
  /** Nulo en un aislado: nadie le cobra. */ luz: Luz | null
  costo: number | null; /** Días desde que se cuenta. */ dias: number; haycalle: boolean
  /** Lo que va de mes. */ mes: Origen & { nombre: string; ahorro: number | null; calle: number | null; comprado: number | null }
  /** `t`: desde cuándo. `kwh`: los de los paneles desde el primer día (`propia.siempre`). */ total: { v: number | null; kwh: number | null; t: string }
  /** Nulo con menos de un mes de días enteros. */ anual: number | null
  meses: MesD[]
  /** Con menos de dos meses, los días. */ porDia: { t: string; largo: string; propio: number | null; calle: number | null; ahorro: number | null; pago: number | null }[] | null
  recupera: { parte: number; fecha: string; /** Con poca historia, entre qué fechas. */ entre: string | null; ya: boolean; faltan: number } | { parte: number | null; falta: 'costo' | 'historia' | 'origen' } | null
  /** Desde el primer día. Nulo: no se sabe, o no ha llegado. */ huella: HuellaV | null
  /** Lo ahorrado al acabar cada mes, en años desde el primero. */ medido: { a: number; v: number }[]
}
/** De dónde salió lo que la casa gastó este mes, en kWh. `enBateria`: de la calle o la planta y pasado por la batería, que no es ahorro. Nulo: no se sabe. */
export interface Origen { propio: number | null; enBateria: number | null; sinSaber: number | null }
/** Los topes del servidor (`editarDinero`). */
export const TOPE_TARIFA = 1000
/** «11.50», «11,50», «RD$ 11.5» o «1,250,000». Con una sola coma y dos cifras detrás, la coma es decimal. */
export function leePesos(t: string): number | null {
  let q = t.replace(/[^\d.,]/g, ''); if (!q) return null
  if (/^\d+,\d{1,2}$/.test(q)) q = q.replace(',', '.'); q = q.replace(/,/g, '')
  const v = Number(q); return Number.isFinite(v) && v > 0 ? v : null
}
const NOMBRES: Record<Distribuidora, string> = { EDESUR: 'Edesur', EDENORTE: 'Edenorte', EDEESTE: 'Edeeste', CEPM: 'CEPM' }
export const DISTRIBUIDORAS = Object.keys(NOMBRES) as Distribuidora[]
export const nombreD = (d: Distribuidora) => NOMBRES[d]
/** «BTS1» como sale en la factura: BTS-1. */
export const codigoD = (c: string) => c.replace(/^([A-Z]+)(\d)$/, '$1-$2')
export const mesLargo = (mes: string) => { const [a, m] = mes.split('-').map(Number) as [number, number]; return `${MESES[m - 1]!}${a === partes(hora.dia).anio ? '' : ` ${a}`}` }
/** De «2028-04-10» a «abr 2028». */
export const mesCorto = (dia: string) => mesDe(diaDe(dia))
export const esEsteMes = (mes: string) => { const h = partes(hora.dia); return mes === `${h.anio}-${String(h.mes + 1).padStart(2, '0')}` }

const RATO = 30 * 60_000, MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'], ANIO = 365.25
const vale = (d: Api.Dato | null | undefined) => d?.valor ?? null, MES = { periodo: 'mes' as const }, DOCE = { periodo: 'anio' as const, corridos: 'true' as const }
const suma = (L: (number | null)[]) => { const V = L.filter((v): v is number => v !== null); return V.length ? V.reduce((a, b) => a + b, 0) : null }
const desdeEl = (dia: number) => `Desde el ${corta(dia, partes(dia).anio !== partes(hora.dia).anio)}`

const origen = (a: Api.Ahorro['actual']): Origen => ({ propio: vale(a.propioKwh), enBateria: vale(a.calleEnBateriaKwh), sinSaber: vale(a.sinSaberKwh) })
export function origenDe(s: Sistema): Origen | null { const a = s.id ? leer('ahorro', { id: s.id, consulta: MES }, RATO)?.actual : undefined; return a ? origen(a) : null }
export function verDinero(s: Sistema, _dia: Dia, _ahora: number): { d: VistaDinero | null; falta: Falta } {
  if (!s.id) return { d: null, falta: 'cargando' }
  if (!haLeido(s)) return { d: null, falta: 'nada' }
  const de = { id: s.id, consulta: MES }, A = leer('ahorro', de, RATO), doce = { id: s.id, consulta: DOCE }, B = leer('ahorro', doce, RATO), D = A?.dinero
  if (!A || !B || !D) return { d: null, falta: sinEllo(falloEn(!A ? de : doce)) }
  const h = partes(hora.dia), F = D.factura, porTramos = !!F?.tarifa, tarifa: Tarifa | null = D.fuenteTarifa && (porTramos || vale(D.tarifaKwh) !== null) ? { v: vale(D.tarifaKwh), quien: D.fuenteTarifa.quien === 'cliente' ? 'cliente' : 'oficina', nota: D.fuenteTarifa.nota, anotada: anotada(D.fuenteTarifa.anotada) } : null
  const suyo = new Map(D.porMes.map((m) => [m.mes, m])), cuentas = new Map((F?.meses ?? []).map((m) => [m.mes, m])), este = A.actual, enRd = (kwh: number | null) => (tarifa && tarifa.v !== null && kwh !== null ? kwh * tarifa.v : null), P = B.puntos.map((p) => ({ p, dia: diaDe(p.fecha), propio: vale(p.propioKwh), calle: vale(p.compradoKwh) })), i0 = P.findIndex((q) => q.propio !== null || q.calle !== null)
  const meses = (i0 < 0 ? P.slice(-1) : P.slice(i0)).map(({ p, dia, propio, calle }): MesD => { const f = partes(dia), mes = p.fecha.slice(0, 7), m = suyo.get(mes), c = cuentas.get(mes), ahora = f.anio === h.anio && f.mes === h.mes; return { cuenta: c ? mes : null, pago: !porTramos ? enRd(calle) : ahora ? vale(este.costoCalle) : c && c.leidos >= c.de - 0.5 ? c.con.total : null, k: (h.anio - f.anio) * 12 + h.mes - f.mes, t: nombreMes(f.mes), largo: `${MESES[f.mes]}${f.anio === h.anio ? '' : ` ${f.anio}`}`, propio, calle: s.tipo === 'aislado' ? null : calle, ahorro: tarifa ? m?.ahorro ?? null : null, acumulado: tarifa ? m?.acumulado ?? null : null } })
  const inicio = D.desde ? diaDe(D.desde) : hora.dia, dias = Math.max(1, hora.dia - inicio + 1), v = tarifa ? vale(D.ahorroAcumulado) : null, dentro = !P[0] || partes(inicio).anio * 12 + partes(inicio).mes >= partes(P[0].dia).anio * 12 + partes(P[0].dia).mes, kwh = v !== null && !porTramos ? v / tarifa!.v! : suma(meses.map((m) => m.propio)), costo = vale(D.costo), r = D.recuperacion, parte = vale(D.retorno)
  // Lo que se le paga a la calle es todo lo que entró, también lo que fue a la batería: la misma cuenta que la de cada mes.
  const compra = vale(A.actual.compradoKwh)
  // Desde el primer día lo dice el servidor. Sin ese dato (uno anterior), los pesos entre la tarifa o los doce meses.
  const desdeSiempre = A.propia?.siempre.propioKwh
  // Cada mes se cierra en su último día; el de ahora, hoy.
  const medido = D.porMes.map((m) => { const [a, q] = m.mes.split('-').map(Number) as [number, number]; return { a: (Math.min(hora.dia, Math.round(Date.UTC(a, q, 1) / 864e5)) - inicio) / ANIO, v: m.acumulado } })
  const cierre = F?.credito && vale(F.credito.alCierreKwh) !== null ? { kwh: vale(F.credito.alCierreKwh)!, pago: vale(F.credito.pago) } : null
  const luz: Luz | null = !F ? null : { tarifa: F.tarifa, neta: F.medicionNeta, propuesta: F.propuesta, prueba: F.prueba, cuentas: F.meses, credito: F.credito && { ahora: F.credito.ahoraKwh, cierre }, manda: vale(este.entregadoKwh), cargo: F.cargo && { precio: F.cargo.precio, desde: F.cargo.desde, ya: F.cargo.yaLoPaga } }
  return { falta: null, d: {
    tarifa, luz, antigua: tarifa ? null : faltaTarifa(s)?.vieja ?? null, costo, dias, haycalle: s.tipo !== 'aislado',
    mes: { nombre: MESES[h.mes]!, ahorro: tarifa ? vale(A.actual.ahorro) : null, calle: tarifa ? compra === null || porTramos ? vale(A.actual.costoCalle) : enRd(compra) : null, ...origen(A.actual), comprado: compra },
    total: { v, kwh: desdeSiempre ? vale(desdeSiempre) : kwh, t: desdeSiempre || dentro || v !== null ? desdeEl(inicio) : 'En 12 meses' }, anual: tarifa ? vale(D.ahorroAnual) : null, meses, medido,
    porDia: meses.length > 1 ? null : A.puntos.filter((p) => diaDe(p.fecha) >= inicio).map((p) => { const dia = diaDe(p.fecha), k = hora.dia - dia; return { t: String(partes(dia).n), largo: k === 0 ? 'Hoy' : k === 1 ? 'Ayer' : corta(dia, false), propio: vale(p.propioKwh), calle: s.tipo === 'aislado' ? null : vale(p.compradoKwh), ahorro: porTramos ? vale(p.ahorro) : enRd(vale(p.propioKwh)), pago: porTramos ? null : enRd(vale(p.compradoKwh)) } }),
    recupera: !tarifa ? null : costo === null ? { parte: null, falta: 'costo' } : r.fecha === null || parte === null ? { parte, falta: r.fecha === null && r.motivo === 'sin_origen' ? 'origen' : 'historia' } : { parte, fecha: mesDe(diaDe(r.fecha)), entre: D.recuperacionEntre ? entreDe(diaDe(D.recuperacionEntre.desde), diaDe(D.recuperacionEntre.hasta)) : null, ya: r.yaRecuperado, faltan: (diaDe(r.fecha) - hora.dia) / ANIO },
    huella: huellaDe(s),
  } }
}
const falloEn = (p: Parameters<typeof leer<'ahorro'>>[1]) => falloDe('ahorro', p)
const mesDe = (dia: number) => `${nombreMes(partes(dia).mes)} ${partes(dia).anio}`
/** «entre 2029 y 2030»; dentro del mismo año, con sus meses. */
const entreDe = (a: number, b: number) => { const x = partes(a), y = partes(b); return x.anio !== y.anio ? `entre ${x.anio} y ${y.anio}` : x.mes === y.mes ? mesDe(a) : `entre ${nombreMes(x.mes)} y ${nombreMes(y.mes)} ${y.anio}` }
const anotada = (t: string) => { const d = diaDe(t.slice(0, 10)); return d === hora.dia ? 'hoy' : corta(d, partes(d).anio !== partes(hora.dia).anio) }
/** El camino hasta recuperar la inversión, en años desde que se cuenta: lo ya ahorrado y, desde hoy, al paso que lleva. */
export function caminoDe(d: VistaDinero): { medido: { a: number; v: number }[]; hoy: number; fin: number; costo: number } | null {
  if (!d.costo || d.anual === null || d.total.v === null || !d.recupera || !('fecha' in d.recupera)) return null
  const hoy = d.dias / ANIO, v = d.total.v; return { medido: [{ a: 0, v: 0 }, ...d.medido.filter((q) => q.a > 0 && q.a < hoy - 0.01), { a: hoy, v }], hoy, fin: d.recupera.ya ? Math.max(0.01, hoy + d.recupera.faltan) : hoy + Math.max(0, d.recupera.faltan), costo: d.costo }
}
/** De los años de ese camino a «mar 2029». */
export const fechaEn = (d: Pick<VistaDinero, 'dias'>, a: number) => mesDe(Math.round(hora.dia + (a - d.dias / ANIO) * ANIO))

const motivo = (e: unknown) => (e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.')
async function manda(s: Sistema, entrada: Api.EntradaDinero): Promise<string | null> {
  try { const dinero = await mandar('editarDinero', { id: s.id, entrada }); retocar('ahorro', { id: s.id, consulta: MES }, (a) => ({ ...a, dinero })) } catch (e) { return motivo(e) }
  for (const r of ['ahorro', 'fichaSistema', 'sistema', ...('medicionNeta' in entrada ? ['instalacion' as const] : [])] as const) caduca(r, s.id); return null
}
/**
 * Guarda el precio o el costo. `deshace` es nulo cuando no se puede dejar como estaba: un precio que puso la oficina, o uno de
 * antes sin confirmar, volvería firmado por el cliente. Los tramos que puso la oficina, igual.
 */
export async function anota(s: Sistema, c: { tarifa: { v: number; nota: string | null } } | { costo: number | null } | { luz: { distribuidora: Distribuidora; codigo: string } | null; neta?: boolean | null } | { neta: boolean }): Promise<{ mal: string } | { deshace: (() => Promise<string | null>) | null }> {
  const D = leer('ahorro', { id: s.id, consulta: MES }, RATO)?.dinero, vieja = faltaTarifa(s)?.vieja ?? null
  if ('costo' in c) { const era = vale(D?.costo), mal = await manda(s, { costoInstalacion: c.costo }); return mal ? { mal } : { deshace: () => manda(s, { costoInstalacion: era }) } }
  const F = D?.factura, suya = F?.tarifa && { distribuidora: F.tarifa.distribuidora, codigo: F.tarifa.codigo }, deOficina = D?.fuenteTarifa?.quien === 'oficina'
  if (!('tarifa' in c)) {
    const neta = c.neta === undefined || c.neta === F?.medicionNeta ? {} : { medicionNeta: c.neta }, factura = 'luz' in c ? { factura: c.luz } : {}, mal = await manda(s, { ...factura, ...neta }); if (mal) return { mal }
    if (!F || ('luz' in c && suya && deOficina)) return { deshace: null }
    return { deshace: () => manda(s, { ...('luz' in c && { factura: suya ?? null }), ...('medicionNeta' in neta && { medicionNeta: F.medicionNeta }) }) }
  }
  // Un precio escrito quita los tramos; deshacerlo los devuelve, y el precio de antes sigue guardado.
  if (suya) { const mal = await manda(s, { tarifaKwh: c.tarifa.v }); return mal ? { mal } : { deshace: deOficina ? null : () => manda(s, { factura: suya }) } }
  const f = D?.fuenteTarifa, era = vale(D?.tarifaKwh), mal = await manda(s, { tarifaKwh: c.tarifa.v, ...(c.tarifa.nota ? { notaTarifa: c.tarifa.nota } : {}) }); if (mal) return { mal }
  if (!D || (f ? f.quien !== 'cliente' : vieja !== null)) return { deshace: null }
  return { deshace: () => manda(s, { tarifaKwh: f ? era : null, ...(f?.nota && era !== null ? { notaTarifa: f.nota } : {}) }) }
}
