/**
 * La factura de la luz de un mes, calculada: la que habría llegado sin paneles y la que llega con ellos. El ahorro es la
 * diferencia. Reglas del art. 19 del SIE-007-2026-REG: lo que se manda descuenta kWh por kWh, lo que sobra pasa al mes siguiente
 * y el cargo fijo se paga siempre. Puro: ni base ni reloj. Lo supuesto está en `docs/investigacion/tarifas.md`.
 */
import type { Api } from '@electsun/contratos'
import { redondo } from './dato.ts'
import type { Cuadro, EstadoCuadro } from './tarifas.ts'
import { rangoDias, sumarDias, sumarMeses } from './tiempo.ts'

export type Linea = Api.LineaTramo
export interface Factura {
  /** Lo que se cobra: lo comprado menos lo mandado y el crédito. */
  neto: number
  /** Lo que le quita a lo comprado: lo mandado y el crédito, sin pasar de lo comprado. */
  descontado: number
  /** El crédito que pasa al mes siguiente. */
  sobra: number
  energia: Linea[]
  /** Nulo: no está publicado, y no suma. */
  fijo: number | null
  usoDeRed: number
  total: number
}

/** Los kWh repartidos en sus rangos. La distribuidora cobra kWh enteros: 700.4 son 700. */
export function energiaDe(c: Cuadro, medidos: number): Linea[] {
  const kwh = Math.round(medidos)
  if (!(kwh > 0)) return []
  const linea = (k: number, precio: number): Linea => ({ kwh: redondo(k), precio, rd: redondo(k * precio) }), topes = c.energia.map((x) => x.hasta ?? Infinity)
  if (c.todoAlUltimo && c.energia.length > 1 && kwh > topes.at(-2)!) return [linea(kwh, c.energia.at(-1)!.precio)]
  return c.energia.flatMap((x, i) => { const de = topes[i - 1] ?? 0, k = Math.min(kwh, topes[i]!) - de; return k > 0 ? [linea(k, x.precio)] : [] })
}

/** El rango del cargo fijo lo elige lo comprado, no el neto: es la lectura que da la factura más alta, y nadie la ha confirmado. */
export function facturaDe(c: Cuadro, x: { compra: number; manda?: number; credito?: number; usoDeRed?: number }): Factura {
  const { compra, manda = 0, credito = 0 } = x, saldo = compra - manda - credito, neto = Math.max(0, redondo(saldo, 6)), sobra = Math.max(0, redondo(-saldo, 6))
  const energia = energiaDe(c, neto), fijo = c.fijo?.find((f) => Math.round(compra) <= (f.hasta ?? Infinity))!.rd ?? null, usoDeRed = redondo(manda * (x.usoDeRed ?? 0))
  return { neto, sobra, descontado: compra - neto, energia, fijo, usoDeRed, total: redondo(energia.reduce((a, l) => a + l.rd, 0) + (fijo ?? 0) + usoDeRed) }
}

/** Un día con todo lo que hace falta medido. */
export interface DiaFactura {
  dia: string
  /** Lo que la casa habría comprado sin paneles, lo que compró y lo que mandó, en kWh. */
  gasto: number; compra: number; manda: number
  /** Qué parte del día es: 1, y la que haya pasado del de hoy. */
  parte: number
}
export interface Reglas {
  cuadro: (dia: string) => { fila: Cuadro; estado: EstadoCuadro }
  /** Sin medición neta, o sin saberlo, lo que se manda a la red ni descuenta ni cuesta. */
  neta: boolean
  /** RD$ por kWh mandado ese mes. Cero: no se lo cobran. */
  cargo: (dia: string) => number
}
export interface MesFactura {
  mes: string
  cuadro: Cuadro; estado: EstadoCuadro
  /** Días leídos (con su parte) y los que tiene el mes. */
  leidos: number; de: number
  /** El mes entero: con días sin leer o por venir, al paso de los que se conocen. */
  gasto: number; compra: number; manda: number; creditoAntes: number; creditoDespues: number
  cargo: number
  /** Lo mandado menos lo comprado en los días leídos, sin nada de lo que falta. */
  saldo: number
  sin: Factura; con: Factura
  /** Lo que sale de los días leídos. */
  ahorro: number; pagado: number
  /** Lo que vale cada kWh del mes: el que la casa usó de lo suyo y el que mandó a la red. */
  casa: number | null; red: number | null
  /** Cuánto ahorró y cuánto se pagó por un día de este mes. La suma de los leídos es la del mes. */
  delDia: (d: Pick<DiaFactura, 'gasto' | 'compra' | 'manda' | 'parte'>) => { ahorro: number; pagado: number }
}

/** Con menos días que estos, el paso del mes se completa con los de antes: los primeros del mes no dicen en qué rango acabará. */
const POCOS = 10, HASTA_JUNTAR = 30

/**
 * Mes a mes, con el crédito que pasa de uno a otro. Con días sin leer la factura se calcula sobre el mes entero, porque el precio
 * depende de cuánto se gaste en todo él; y de ese ahorro solo se cuenta lo de los días leídos. En enero el crédito empieza de cero.
 */
export function facturar(dias: DiaFactura[], r: Reglas): MesFactura[] {
  if (!dias.length) return []
  const primero = dias[0]!.dia, porMes = Map.groupBy(dias, (d) => d.dia.slice(0, 7)), salida: MesFactura[] = []
  let credito = 0
  for (let uno = `${primero.slice(0, 7)}-01`; uno <= dias.at(-1)!.dia; uno = sumarMeses(uno, 1)) {
    const mes = uno.slice(0, 7), suyos = porMes.get(mes)
    if (mes.endsWith('-01')) credito = 0
    // De un mes sin leer no se sabe ni el crédito que dejó.
    if (!suyos) { credito = 0; continue }
    const de = rangoDias(uno, sumarDias(sumarMeses(uno, 1), -1)).length, suma = (L: DiaFactura[], k: 'gasto' | 'compra' | 'manda' | 'parte') => L.reduce((a, d) => a + d[k], 0)
    const leidos = suma(suyos, 'parte'), previos = leidos < POCOS ? dias.filter((d) => d.dia < uno && d.dia >= sumarDias(uno, -HASTA_JUNTAR)) : [], base = [...previos, ...suyos], pesan = suma(base, 'parte')
    const faltan = Math.max(0, de - leidos), crudo = (k: 'gasto' | 'compra' | 'manda', dias = faltan) => suma(suyos, k) + (pesan > 0 ? (suma(base, k) / pesan) * dias : 0), entero = (k: 'gasto' | 'compra' | 'manda', dias: number) => Math.round(crudo(k, dias))
    const gasto = entero('gasto', faltan), compra = entero('compra', faltan), manda = r.neta ? entero('manda', faltan) : 0
    const { fila: cuadro, estado } = r.cuadro(uno), cargo = r.neta ? r.cargo(uno) : 0
    const sin = facturaDe(cuadro, { compra: gasto }), con = facturaDe(cuadro, { compra, manda, credito, usoDeRed: cargo })
    // Lo evitado se reparte por igual entre los kWh que no se compraron y los que se descontaron: entre usarlo en casa y mandarlo solo hay el cargo.
    const evitados = Math.max(0, gasto - compra) + con.descontado, total = sin.total - con.total, vale = evitados > 0 ? (total + con.usoDeRed) / evitados : 0
    const red = manda > 0 ? (vale * con.descontado - con.usoDeRed) / manda : null
    // Lo que no cuelga de ningún kWh de este mes: un cargo fijo distinto, el crédito de antes y lo que la factura redondea. Así los días de un mes entero suman su cuenta al céntimo.
    const resto = (total - vale * (crudo('gasto') - crudo('compra')) - (r.neta ? (red ?? 0) * crudo('manda') : 0)) / de
    // Lo que habría costado un día va con lo que gastó; en un mes sin gastar nada queda el cargo fijo, igual cada día.
    const sinDe = (d: Pick<DiaFactura, 'gasto' | 'parte'>) => (crudo('gasto') > 0 ? (sin.total / crudo('gasto')) * d.gasto : (sin.total / de) * d.parte)
    const delDia: MesFactura['delDia'] = (d) => { const ahorro = vale * (d.gasto - d.compra) + (r.neta ? (red ?? 0) * d.manda : 0) + resto * d.parte; return { ahorro, pagado: sinDe(d) - ahorro } }
    const cada = suyos.map(delDia), antes = credito
    // El primer mes, antes de encenderse no se mandaba nada: ese rato no deja crédito.
    const vivos = mes === primero.slice(0, 7) ? Math.max(0, faltan - (Number(primero.slice(8)) - 1)) : faltan
    credito = r.neta ? Math.max(0, entero('manda', vivos) + credito - entero('compra', vivos)) : 0
    salida.push({
      mes, cuadro, estado, leidos, de, gasto, compra, manda, creditoAntes: antes, creditoDespues: credito, cargo, saldo: r.neta ? suma(suyos, 'manda') - suma(suyos, 'compra') : 0, sin, con,
      ahorro: cada.reduce((a, x) => a + x.ahorro, 0), pagado: cada.reduce((a, x) => a + x.pagado, 0),
      casa: gasto > compra ? vale : null, red, delDia,
    })
  }
  return salida
}

/** El crédito que queda en diciembre se paga en enero. En el reglamento nuevo, a un precio de la CNE que no está publicado; en el de antes, al 75 % del primer rango residencial. */
export const PARTE_AL_CIERRE = 0.75

/** El cargo por usar la red que aún no se paga. El mes en que cumple se cobra entero, así que en ese ya no está por venir. */
export const cargoPorVenir = (c: { rd: number; desde: string | null } | null, hoy: string) => {
  const uno = c?.desde && `${c.desde.slice(0, 7)}-01`
  return c && uno && uno > hoy ? { enDias: rangoDias(hoy, uno).length - 1, rd: c.rd } : null
}

/** Lo que falta para llegar a `resta` a tanto por año, en días. `cambio`: desde ese día, otro tanto. */
export function tardaEn(resta: number, anual: number, cambio?: { enDias: number; anual: number } | null): number | null {
  const dia = anual / 365.25
  if (cambio && cambio.enDias > 0 && dia * cambio.enDias < resta) return cambio.anual > 0 ? cambio.enDias + (resta - dia * cambio.enDias) / (cambio.anual / 365.25) : null
  const suyo = cambio && cambio.enDias <= 0 ? cambio.anual / 365.25 : dia
  return suyo > 0 ? resta / suyo : null
}
