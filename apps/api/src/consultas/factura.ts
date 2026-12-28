/** Lo que vale en pesos la energía de un sistema: con los tramos de su distribuidora o con el precio que alguien escribió. */
import type { Api } from '@electsun/contratos'
import type { Ctx } from '../contexto.ts'
import { estimado, falta, redondo } from '../dominio/dato.ts'
import type { DiaGuardado } from '../dominio/energia.ts'
import { facturar, PARTE_AL_CIERRE, type DiaFactura, type MesFactura, type Reglas } from '../dominio/factura.ts'
import { tarifaDe } from '../dominio/tarifa.ts'
import { cargoDesde, cuadroDe, elegibles, proponer, TARIFAS, vigente, type Tarifas } from '../dominio/tarifas.ts'
import { diaLocal, inicioDia, sumarMeses } from '../dominio/tiempo.ts'
import { medicionNetaDe } from './instalacion.ts'
import type { Sistema } from './sistemas.ts'

/** Lo propio de un día: el sol directo y lo que la batería devolvió del sol. Nulo si no se sabe de dónde salió lo gastado. */
export const propioDelDia = (d: DiaGuardado) => (d.origenSolar === null || d.origenBateria === null ? null : Math.max(0, d.origenSolar + d.origenBateria - (d.bateriaAjena ?? 0) - (d.bateriaSinSaber ?? 0)))

/**
 * El día visto por la factura. Sin paneles, la casa habría comprado lo que gastó; lo que dio la planta eléctrica no se compró nunca,
 * y de lo que no se sabe de dónde salió no se cuenta ahorro. Nulo si falta alguna de las medidas.
 */
export function diaFactura(d: DiaGuardado, neta: boolean, parte = 1): DiaFactura | null {
  const propio = propioDelDia(d)
  if (propio === null || d.carga === null || d.origenRed === null || d.importada === null || (neta && d.exportada === null)) return null
  const deLaPlanta = Math.min(d.bateriaAjena ?? 0, Math.max(0, (d.generador ?? 0) - (d.origenGenerador ?? 0)))
  return { dia: d.dia, gasto: propio + d.origenRed + (d.bateriaAjena ?? 0) - deLaPlanta, compra: d.importada, manda: d.exportada ?? 0, parte }
}

export interface Valor { ahorro: number | null; pagado: number | null }
export interface Valoracion {
  /** `precio`: lo propio por lo que cuesta un kWh. `tramos`: la diferencia entre las dos facturas. Nulo: no hay con qué. */
  modo: 'precio' | 'tramos' | null
  precio: number | null
  neta: boolean | null
  meses: MesFactura[]
  /** Los mismos meses con lo que se cobra hoy: para lo que viene. */
  comoHoy: MesFactura[]
  /** Desde cuándo paga el cargo por usar la red, y cuánto es ahora. Nulo sin medición neta o en una tarifa con potencia. */
  cargo: { rd: number; desde: string | null } | null
  de(d: DiaGuardado, comoHoy?: boolean): Valor
}

const suma = (filas: Valor[], k: keyof Valor) => { const v = filas.flatMap((x) => x[k] ?? []); return v.length ? v.reduce((a, b) => a + b, 0) : null }
/** Lo de varios días: suman los que se saben. */
export const valorDe = (v: Valoracion, filas: DiaGuardado[]): Valor => { const L = filas.map((d) => v.de(d)); return { ahorro: suma(L, 'ahorro'), pagado: suma(L, 'pagado') } }

function reglasDe(t: Tarifas, s: Sistema, f: { distribuidora: Api.Distribuidora; codigo: string }, neta: boolean, fijas?: string): { reglas: Reglas; cargo: Valoracion['cargo'] } | null {
  if (!cuadroDe(t, f.distribuidora, f.codigo, '2026-01-01')) return null
  // En las que cobran por potencia, el reglamento no pone cargo por lo que se manda.
  const potencia = elegibles(t).find((c) => c.distribuidora === f.distribuidora && c.codigo === f.codigo)?.clase === 'potencia'
  const usos = t.usoDeRed.filter((u) => u.distribuidora === f.distribuidora), desde = cargoDesde(t, f.distribuidora, s.instalado), rd = (dia: string) => (potencia ? 0 : vigente(usos, dia)?.fila.rd ?? 0)
  return {
    reglas: {
      neta, cuadro: (dia) => cuadroDe(t, f.distribuidora, f.codigo, fijas ?? dia)!,
      // Se mira a fin de mes: el que empieza a mitad se cobra entero.
      cargo: (dia) => { const d = fijas ?? dia; return desde && desde.slice(0, 7) <= d.slice(0, 7) ? rd(d) : 0 },
    },
    cargo: neta && !potencia && fijas ? { rd: rd(fijas), desde } : null,
  }
}

export async function valorar(ctx: Ctx, s: Sistema, historia: DiaGuardado[]): Promise<Valoracion> {
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria), precio = tarifaDe(s), neta = s.tipo === 'aislado' ? null : await medicionNetaDe(ctx, s), f = s.tipo === 'aislado' ? null : s.facturaLuz
  const nada = { precio, neta, meses: [], comoHoy: [], cargo: null }
  if (f) {
    const suyas = reglasDe(TARIFAS, s, f, neta ?? false), deHoy = reglasDe(TARIFAS, s, f, neta ?? false, hoy)
    if (suyas && deHoy) {
      const parteDeHoy = Math.min(1, (ctx.ahora().getTime() - inicioDia(hoy, s.zonaHoraria).getTime()) / 86_400_000)
      const dias = historia.flatMap((d) => diaFactura(d, neta ?? false, d.dia === hoy ? parteDeHoy : 1) ?? [])
      const meses = facturar(dias, suyas.reglas), comoHoy = facturar(dias, deHoy.reglas), M = new Map(meses.map((m) => [m.mes, m])), H = new Map(comoHoy.map((m) => [m.mes, m]))
      return {
        ...nada, modo: 'tramos', meses, comoHoy, cargo: deHoy.cargo,
        de: (d, hoyMismo) => { const x = diaFactura(d, neta ?? false, d.dia === hoy ? parteDeHoy : 1), m = (hoyMismo ? H : M).get(d.dia.slice(0, 7)); return x && m ? m.delDia(x) : { ahorro: null, pagado: null } },
      }
    }
  }
  return {
    ...nada, modo: precio === null ? null : 'precio',
    de: (d) => { const p = propioDelDia(d); return precio === null ? { ahorro: null, pagado: null } : { ahorro: p === null ? null : p * precio, pagado: d.importada === null ? null : d.importada * precio } },
  }
}

const TRECE = 13
const cuentaDe = (m: MesFactura): Api.CuentaMes => ({
  mes: m.mes, leidos: redondo(m.leidos, 1), de: m.de, gastoKwh: m.gasto, compraKwh: m.compra, mandaKwh: m.manda, creditoAntesKwh: redondo(m.creditoAntes), netoKwh: redondo(m.con.neto), creditoDespuesKwh: redondo(m.creditoDespues),
  sin: { energia: m.sin.energia, fijo: m.sin.fijo, total: m.sin.total },
  con: { energia: m.con.energia, fijo: m.con.fijo, total: m.con.total, usoDeRed: m.cargo > 0 && m.manda > 0 ? { precio: m.cargo, rd: m.con.usoDeRed } : null },
  ahorro: redondo(m.sin.total - m.con.total), casaKwh: m.casa === null ? null : redondo(m.casa), redKwh: m.red === null ? null : redondo(m.red),
  cuadro: { desde: m.cuadro.desde, hasta: m.cuadro.hasta, resolucion: m.cuadro.resolucion, estado: m.estado },
})

/** El crédito que habrá al acabar el año, si sigue mandando y comprando como hasta ahora, y lo que pagan por él. */
function creditoDe(s: Sistema, v: Valoracion, hoy: string): Api.FacturaLuz['credito'] {
  const m = v.meses.at(-1)
  if (!v.neta || !m || m.mes !== hoy.slice(0, 7)) return null
  const leido = v.meses.at(-1)!, faltan = leido.de - leido.leidos
  // Lo que lleva hoy: lo del mes al paso que va, sin lo que falta por venir.
  const alDia = leido.leidos > 0 ? Math.max(0, m.creditoAntes + (m.manda - m.compra) * (faltan > 0 ? leido.leidos / leido.de : 1)) : m.creditoAntes
  // Solo en diciembre se ve el cierre: antes, lo que venga pesa más que lo que hay.
  const cierra = m.mes.endsWith('-12'), kwh = Math.round(m.creditoDespues), nuevo = !!v.cargo?.desde && v.cargo.desde.slice(0, 7) <= m.mes
  const residencial = cuadroDe(TARIFAS, s.facturaLuz!.distribuidora, 'BTS1', hoy)?.fila.energia[0]?.precio
  return {
    ahoraKwh: Math.round(alDia), alCierreKwh: cierra ? estimado(kwh, 'sin_datos', 0) : falta('sin_historia'),
    // El precio de la CNE del reglamento nuevo no está publicado: no se dice ninguno.
    pago: !cierra ? falta('sin_historia') : kwh === 0 ? estimado(0) : nuevo || !residencial ? falta('sin_tarifa') : estimado(kwh * residencial * PARTE_AL_CIERRE),
  }
}

/** Con cada tarifa, lo que habría ahorrado en el último mes acabado; sin ninguno, en el que corre. */
function pruebaDe(s: Sistema, historia: DiaGuardado[], hoy: string, precio: number | null): Api.FacturaLuz['prueba'] {
  const este = hoy.slice(0, 7), pasado = sumarMeses(`${este}-01`, -1).slice(0, 7), enteros = (mes: string) => historia.filter((d) => d.dia.startsWith(mes) && d.dia < hoy && diaFactura(d, true)).length
  const mes = enteros(pasado) >= 20 ? pasado : este, dias = historia.filter((d) => d.dia.startsWith(mes) && (d.dia < hoy || mes === este))
  const leidos = (neta: boolean) => dias.flatMap((d) => diaFactura(d, neta) ?? []), sinNeta = leidos(false), conNeta = leidos(true)
  if (!sinNeta.length) return null
  // Sin saber cuánto mandó a la red, o sabiéndolo de unos pocos días, no hay con qué comparar: no es un ahorro de cero.
  const sabeManda = conNeta.length >= sinNeta.length * 0.9
  const con = (c: { distribuidora: Api.Distribuidora; codigo: string }, neta: boolean) => redondo(facturar(neta ? conNeta : sinNeta, reglasDe(TARIFAS, s, c, neta)!.reglas)[0]!.ahorro, 0)
  return {
    mes, entero: mes === pasado, precio: precio === null ? null : redondo(dias.reduce((a, d) => a + (propioDelDia(d) ?? 0), 0) * precio, 0), mandaKwh: sabeManda ? Math.round(dias.reduce((a, d) => a + (d.exportada ?? 0), 0)) : null,
    opciones: elegibles(TARIFAS).map((c) => ({ distribuidora: c.distribuidora, codigo: c.codigo, clase: c.clase, sin: con(c, false), con: sabeManda ? con(c, true) : null })),
  }
}

export function facturaLuzDe(ctx: Ctx, s: Sistema, v: Valoracion, historia: DiaGuardado[]): Api.FacturaLuz {
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria), f = v.modo === 'tramos' ? s.facturaLuz : null
  return {
    tarifa: f && { distribuidora: f.distribuidora, codigo: f.codigo, potencia: v.meses.at(-1)?.cuadro.clase === 'potencia' }, medicionNeta: v.neta, propuesta: proponer(s),
    prueba: pruebaDe(s, historia, hoy, v.precio ?? (s.tarifaFuente ? s.tarifaKwh : null)), meses: f ? v.meses.slice(-TRECE).map(cuentaDe) : [], credito: f ? creditoDe(s, v, hoy) : null,
    cargo: v.cargo && { precio: v.cargo.rd, desde: v.cargo.desde, yaLoPaga: !!v.cargo.desde && v.cargo.desde.slice(0, 7) <= hoy.slice(0, 7) },
  }
}
