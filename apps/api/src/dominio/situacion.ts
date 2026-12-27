/**
 * Qué está pasando en una casa. Puro, y el ÚNICO sitio que lo decide: el resumen, el vivo, cada punto de la historia,
 * las alertas, la salud, el WhatsApp y las visitas salen de aquí. Decide con medidas y códigos, nunca leyendo textos.
 */
import { Api } from '@electsun/contratos'
import { irradianciaClara, posicionSol } from '@electsun/sol'
import { CON_SU_TEXTO, DE_CAMPO, INVERSOR_CALLADO } from './entradas.ts'
import { aLas, diaLocal, fechaCorta, sumarDias } from './tiempo.ts'

/** Por debajo de esto no hay luz de la calle. */
export const SIN_CALLE_V = 50
/** Menos que esto es ruido de medida o consumo del propio equipo. */
export const RUIDO_W = 50
/** Sin sol suficiente, un inversor de inyección está apagado. */
export const ALTURA_DESPIERTO = 8

type Gravedad = Api.Alerta['gravedad']
/**
 * ¿Hay luz de la calle según las medidas? Nulo si no se puede decir. La tensión sola no basta: en algunos equipos es la
 * de una sola fase, así que con otra fase, frecuencia o potencia de la calle no se declara un apagón.
 */
export function calleSegun(valores: Record<string, number | string>): boolean | null {
  const n = (k: string) => (typeof valores[k] === 'number' ? (valores[k] as number) : null)
  const tension = n('red.tension')
  if (tension === null) return null
  if (tension >= SIN_CALLE_V) return true
  const llega = (n('red.2.tension') ?? 0) >= SIN_CALLE_V || (n('red.frecuencia') ?? 0) > 40 || Math.abs(n('red.potencia') ?? 0) > RUIDO_W
  return llega ? null : false
}

/**
 * ¿El inversor va por su cuenta habiendo luz en la calle? Nulo si no se puede decir: sin tensión o sin estado, y mientras
 * comprueba la calle, que es lo que hace cada vez que intenta volver.
 */
export function vaPorSuCuenta(valores: Record<string, number | string>): boolean | null {
  const calle = calleSegun(valores), estado = valores['inversor.estado']
  if (calle === false) return false
  if (calle === null || estado === undefined || estado === 'comprobando') return null
  // Según el equipo, y según de dónde salga la energía, el mismo modo se llama de una forma o de la otra.
  return estado === 'respaldo' || estado === 'aislado'
}

export interface AlertaViva { id: string; asunto: Api.Asunto; gravedad: Gravedad; clase: string; codigo: string; strings?: string[] | null; titulo?: string }

export interface Entrada {
  tipo: Api.TipoSistema
  /** El edificio: a una fábrica no se le dice «tu casa». Sin él, casa. */
  escena?: Api.Escena
  /** Nulo: no tiene batería. */
  bateria: { kwh: number | null; soh: number | null } | null
  monitoreo: { enLinea: boolean } | null
  /** `parcial`: falta algún inversor, y lo producido no es todo lo que hubo. */
  lectura: { ts: Date; valores: Record<string, number | string>; antigua: boolean; parcial?: boolean } | null
  /** El inversor no contesta porque es de noche, y así está previsto. */
  dormido: boolean
  alertas: AlertaViva[]
  averiado: boolean
  /** Para estimar las nubes; nulo en la historia. */
  cielo: { latitud: number; longitud: number; paneles: { kwp: number; azimut: number | null; inclinacion: number | null }[]; inversorKw: number | null } | null
  socBajo: number
  /** Donde corta el equipo. */
  socMinimo: number
  /** Lo que la batería se guarda en un apagón. `supuesta`: nadie lo anotó. Sin decirla, donde corta. */
  reserva?: { pct: number; supuesta: boolean }
  zona: string
  ahora: Date
}

type Fuente = Api.Situacion['fuentes'][number]

/** A quién se le habla: al dueño, de tú; al técnico y al administrador, del sitio. Cada frase se escribe una sola vez. */
interface Voz { tu: boolean; /** «tu casa» o «la casa». */ sitio: string; sistema: string }
const vozDe = (escena: Api.Escena, tu: boolean): Voz => ({ tu, sitio: Api.LUGAR[escena][tu ? 'suyo' : 'del'], sistema: tu ? 'tu sistema' : 'el sistema' })
const mayus = (x: string) => x[0]!.toUpperCase() + x.slice(1)
/** «de la fábrica», «del edificio». */
const deEl = (x: string) => `de ${x}`.replace(/^de el /, 'del ')

/** La frase que le toca a cada rol. */
export const fraseDe = (s: Api.Situacion, rol: Api.Rol) => (rol === 'cliente' ? s.frase : s.fraseCampo)

/** Más allá, una hora del reloj confundiría: no se sabe de qué día es. */
const LEJOS_MIN = 12 * 60

const reservaEn = (e: Entrada) => e.reserva ?? { pct: e.socMinimo, supuesta: true }

/** Minutos que aguanta la batería con lo que se gasta ahora; nulo si no se puede saber. */
function autonomia(e: Entrada, neta: number | null, soc: number | null): number | null {
  if (!e.bateria?.kwh || neta === null || soc === null || neta <= RUIDO_W) return null
  const util = (Math.max(0, soc - reservaEn(e).pct) / 100) * e.bateria.kwh * ((e.bateria.soh ?? 100) / 100)
  return Math.round(((util * 1000) / neta) * 60)
}

/** 0 despejado, 1 cubierto, comparando lo producido con un cielo claro. */
function nubes(e: Entrada, pv: number | null): number | null {
  if (!e.cielo || pv === null || e.lectura?.parcial) return null
  const sol = posicionSol(e.ahora.getTime(), e.cielo.latitud, e.cielo.longitud)
  if (sol.altura < 15) return null
  // Si el equipo está recortando, producir poco no dice nada del cielo.
  if (e.cielo.inversorKw !== null && pv >= e.cielo.inversorKw * 950) return null
  const claro = e.cielo.paneles.reduce((s, p) => s + p.kwp * irradianciaClara(sol, p.azimut, p.inclinacion) * 0.82, 0)
  if (claro < 300) return null
  return Math.round(Math.min(1, Math.max(0, 1 - pv / claro)) * 100) / 100
}

/** Cuánto queda, dicho como una hora. */
function alcanza(e: Entrada, minutos: number | null, prefijo = ' hasta '): string {
  if (minutos === null || minutos <= 0) return ''
  if (minutos > LEJOS_MIN) return ' por muchas horas'
  // De diez en diez: es una estimación.
  const fin = new Date(Math.round((e.ahora.getTime() + minutos * 60_000) / 600_000) * 600_000)
  return `${prefijo}${aLas(fin, e.zona)}`
}

function desde(e: { zona: string; ahora: Date }, t: Date): string {
  const dia = diaLocal(t, e.zona), hoy = diaLocal(e.ahora, e.zona)
  if (dia === hoy) return `desde ${aLas(t, e.zona)}`
  if (dia === sumarDias(hoy, -1)) return `desde ayer a ${aLas(t, e.zona)}`
  return `desde el ${fechaCorta(dia)}`
}

/** Con varios inversores, los strings se nombran con el suyo delante; y si son más de estos, se cuentan. */
export const DE_INVERSOR = ' · ', MUCHOS = 3

/** Un aviso que nombra strings se dice igual en la lista, la ficha, la campana y el titular. Lo crítico del equipo conserva su frase. */
const porStrings = (a: { gravedad: Gravedad; strings?: string[] | null }, campo: boolean): string | null =>
  a.gravedad === 'critica' || !a.strings?.length ? null : campo ? `${a.strings.length > MUCHOS && a.strings[0]!.includes(DE_INVERSOR) ? `${a.strings.length} strings` : a.strings.join(', ')} sin corriente` : 'Parte de tus paneles no produce'

const quienDe = (a: { clase: string }) => (a.clase === 'bateria' ? 'La batería' : 'El inversor')

/** El equipo está en falla o hay que avisar de algo: la frase de cada asunto. */
const AVISOS: Partial<Record<Api.Asunto, (a: AlertaViva, v: Voz) => string>> = {
  falla_equipo: (a, v) => `${quienDe(a)} reporta una falla${v.tu ? '. Escríbenos' : ''}`,
  aviso_equipo: (a) => `${quienDe(a)} reporta un aviso`,
  bateria_sin_lectura: () => 'El inversor no lee la batería',
  inversor_caliente: () => 'El inversor está muy caliente',
  bateria_caliente: () => 'La batería está muy caliente',
  voltaje_calle: () => 'La luz de la calle llega mal',
  sin_conexion: () => 'No podemos leer el inversor',
}
const PRIORIDAD: Api.Asunto[] = ['voltaje_calle', 'falla_equipo', 'inversor_caliente', 'bateria_caliente', 'bateria_sin_lectura', 'aviso_equipo', 'sin_conexion']

export function situacion(dada: Entrada): Api.Situacion {
  // Un grupo que nunca se ha visto puede ser solo un dato mal anotado, y uno flojo sigue dando: no cambian lo que se dice del sistema.
  const e: Entrada = { ...dada, alertas: dada.alertas.filter((a) => !DE_CAMPO.has(a.codigo)) }
  const l = e.lectura && !e.lectura.antigua ? e.lectura : null
  const n = (k: string): number | null => (l && typeof l.valores[k] === 'number' ? (l.valores[k] as number) : null)
  const pv = n('pv.potencia'), carga = n('carga.potencia'), red = n('red.potencia'), bat = n('bateria.potencia'), soc = n('bateria.soc')
  const generador = n('generador.potencia'), respaldo = n('respaldo.potencia')
  const segun = l ? calleSegun(l.valores) : null
  const hay = (v: number | null) => v !== null && v > RUIDO_W
  const apagon = e.alertas.find((a) => a.asunto === 'apagon')

  const calle: Api.Situacion['calle'] = e.tipo === 'aislado' ? 'no_tiene'
    : !l ? 'sin_dato'
    // El estado del inversor no basta (algunos siguen diciendo «en red»): mandan las medidas de la calle.
    : segun !== null ? (segun ? 'con_luz' : 'sin_luz')
    : apagon ? 'sin_luz'
    : red !== null && Math.abs(red) > RUIDO_W ? 'con_luz' : 'sin_dato'
  // Hay calle, pero el inversor no la toma: para la batería es como si no la hubiera. Lo dice el aviso, que espera a que dure.
  const suelto = calle === 'con_luz' ? e.alertas.find((a) => a.asunto === 'suelto_de_calle') : undefined
  const sinCalle = calle === 'sin_luz' || calle === 'no_tiene' || !!suelto
  const agotada = !!e.bateria && soc !== null && soc <= e.socMinimo + 1
  // En la reserva y sin que salga nada, se cortó. Si aún da luz, manda lo que se mide: la reserva pudo anotarse mal.
  const enReserva = !!e.bateria && soc !== null && (carga !== null || bat !== null) && soc <= reservaEn(e).pct + 1

  const casa: Api.Situacion['casa'] = !l ? 'sin_dato'
    // Suelto, la casa sigue encendida mientras no se vea que la batería se acabó y ya no sale nada.
    : suelto && (agotada || enReserva) && (carga !== null || bat !== null) && ![pv, carga, bat, red, generador].some(hay) ? 'apagada'
    : calle === 'con_luz' ? 'encendida'
    : calle === 'sin_luz' && !e.bateria ? (hay(generador) ? 'encendida' : 'apagada')
    : hay(generador) || hay(pv) || hay(respaldo) || hay(carga) || hay(bat) ? (agotada && !hay(pv) && !hay(generador) ? 'apagada' : 'encendida')
    : agotada || enReserva ? 'apagada'
    : sinCalle && soc !== null ? 'encendida'
    : 'sin_dato'

  // De dónde sale lo que gasta la casa, de más a menos.
  const reparto: [Fuente, number][] = [
    ['sol', Math.min(Math.max(pv ?? 0, 0), carga ?? Infinity)],
    ['bateria', Math.max(bat ?? 0, 0)],
    ['calle', calle === 'con_luz' ? Math.max(red ?? 0, 0) : 0],
    ['generador', generador ?? 0],
  ]
  const fuentes = casa === 'encendida' ? reparto.filter(([, w]) => w > RUIDO_W).sort((a, b) => b[1] - a[1]).map(([f]) => f) : []

  // Lo que sale de la batería si nada más entra: solo importa cuando no hay calle que la releve.
  const neta = suelto && hay(red) && bat !== null ? bat : carga !== null ? carga - (pv ?? 0) - (generador ?? 0) : bat
  const autonomiaMin = sinCalle && casa !== 'apagada' ? autonomia(e, neta, soc) : null

  const base: Api.Situacion = {
    frase: '', fraseCampo: '', tono: 'bien', calle, casa, fuentes, autonomiaMin, ...(e.bateria && e.reserva && { reservaSupuesta: reservaEn(e).supuesta }),
    bateria: !e.bateria ? 'no_tiene' : bat === null ? 'sin_dato' : bat < -RUIDO_W ? 'cargando' : bat > RUIDO_W ? 'en_uso' : 'en_reposo',
    nubosidad: casa === 'sin_dato' || (calle === 'sin_luz' && !e.bateria) || (!!e.bateria && soc !== null && soc >= 98 && (red ?? 0) > -RUIDO_W) ? null : nubes(e, pv),
    alertaId: null,
  }
  const di = (frase: string | ((v: Voz) => string), tono: Api.Situacion['tono'] = 'bien', alerta?: AlertaViva): Api.Situacion => {
    const decir = (tu: boolean) => (typeof frase === 'string' ? frase : frase(vozDe(e.escena ?? 'casa', tu)))
    return { ...base, frase: decir(true), fraseCampo: decir(false), tono, alertaId: alerta?.id ?? null }
  }

  // 1. Lo grave, aunque los datos sean viejos.
  const critica = e.alertas.find((a) => a.gravedad === 'critica')
  if (critica) return di((v) => AVISOS[critica.asunto]?.(critica, v) ?? `${mayus(v.sistema)} reporta una falla${v.tu ? '. Escríbenos' : ''}`, 'urgente', critica)
  if (e.averiado) return di((v) => `${mayus(v.sistema)} está averiado${v.tu ? '. Ya lo sabemos' : ''}`, 'urgente')

  // 2. Se fue la luz con la batería en las últimas y el inversor se calló: no es el internet, es que se apagó.
  const antes = e.lectura?.antigua && e.bateria && e.monitoreo ? e.lectura : null
  if (antes && e.ahora.getTime() - antes.ts.getTime() < LEJOS_MIN * 60_000) {
    const v = antes.valores, suya = v['bateria.soc'], flujo = v['bateria.potencia']
    const solo = e.alertas.find((a) => a.asunto === 'suelto_de_calle' && calleSegun(v))
    const sinQuien = !!solo || e.tipo === 'aislado' || (calleSegun(v) ?? !apagon) === false
    if (sinQuien && typeof suya === 'number' && suya <= e.socBajo && !(typeof flujo === 'number' && flujo < -RUIDO_W)) {
      const r = di(e.tipo === 'aislado' || solo ? 'Parece que se acabó la batería' : 'Se fue la luz y parece que se acabó la batería', 'urgente', e.alertas.find((a) => a.asunto === 'bateria_baja') ?? apagon ?? solo)
      return { ...r, calle: e.tipo === 'aislado' ? 'no_tiene' : solo ? 'sin_dato' : 'sin_luz', casa: 'apagada', deducida: antes.ts.toISOString() }
    }
  }

  // 3. Sin datos no se afirma nada.
  if (!e.monitoreo) return di((v) => `${mayus(v.sistema)} aún no está conectado`, 'sin_datos')
  const descansa = () => di('Es de noche. El inversor descansa', 'descanso')
  if (!e.lectura) return e.dormido ? descansa() : di(e.monitoreo.enLinea ? 'Esperando los primeros datos' : (v) => `Sin conexión con ${v.sistema}`, 'sin_datos')
  const sinConexion = e.alertas.find((a) => a.codigo === 'sin_comunicacion')
  if (e.lectura.antigua) return e.dormido ? descansa() : di(`Sin datos ${desde(e, e.lectura.ts)}`, 'sin_datos', sinConexion)

  // 4. La batería que se acaba sin calle que la releve.
  const baja = e.alertas.find((a) => a.asunto === 'bateria_baja')
  if (e.bateria && sinCalle) {
    if (casa === 'apagada') return di(calle === 'sin_luz' ? 'Se fue la luz y no queda batería' : suelto ? 'Hay luz en la calle, pero no queda batería' : 'Se acabó la batería', 'urgente', baja ?? apagon ?? suelto)
    // Si el sol ya la está cargando, no hay urgencia que contar.
    if ((baja || (soc !== null && soc <= e.socBajo)) && !(bat !== null && bat < -RUIDO_W)) {
      const cuanto = alcanza(e, autonomiaMin)
      return di((v) => `${calle === 'sin_luz' ? 'Se fue la luz y queda' : suelto ? 'Hay luz en la calle, pero queda' : 'Queda'} poca batería${cuanto && `: ${v.tu ? 'te ' : ''}alcanza${cuanto}`}`, 'urgente', baja ?? apagon ?? suelto)
    }
  }

  // 5. El apagón.
  if (calle === 'sin_luz') {
    if (casa === 'apagada') return di((v) => `Se fue la luz. ${mayus(v.sitio)} está sin energía`, 'aviso', apagon)
    const sol = fuentes.includes('sol'), bateria = fuentes.includes('bateria')
    return di((v) => {
      const vas = v.tu ? 'Vas' : 'Va'
      const con = fuentes.includes('generador') ? `${vas} con la planta eléctrica`
        : sol && bateria ? `${vas} con el sol y la batería${alcanza(e, autonomiaMin)}`
        : bateria ? `${vas} con la batería${alcanza(e, autonomiaMin)}`
        : sol ? `${mayus(v.sitio)} sigue con el sol`
        : casa === 'encendida' ? `${mayus(v.sitio)} sigue con energía` : ''
      return `Se fue la luz${con && `. ${con}`}`
    }, 'aviso', apagon)
  }

  // 6. Hay calle y no la toma. Solo si se sigue viendo: sin leer la tensión no se afirma.
  if (suelto) return di((v) => conLoSuyo(fuentes, v.sitio), 'aviso', suelto)

  // 7. Lo que conviene mirar.
  const aviso = e.alertas.filter((a) => a.gravedad === 'aviso' && AVISOS[a.asunto]).concat(e.alertas.filter((a) => a.asunto === 'voltaje_calle'))
    .sort((a, b) => PRIORIDAD.indexOf(a.asunto) - PRIORIDAD.indexOf(b.asunto))[0]
  if (aviso) return di((v) => (aviso.codigo === INVERSOR_CALLADO && aviso.titulo) || (porStrings(aviso, !v.tu) ?? AVISOS[aviso.asunto]!(aviso, v)), 'aviso', aviso)

  // 8. Todo en marcha.
  if (casa === 'sin_dato') return di('Conectado, sin lecturas por ahora', 'sin_datos')
  const sol = fuentes.includes('sol'), bateria = fuentes.includes('bateria'), deCalle = fuentes.includes('calle'), planta = fuentes.includes('generador')
  const va = (con: string) => (v: Voz) => `${mayus(v.sitio)} va con ${con}`
  if (red !== null && red < -150) {
    return di((v) => (hay(pv) ? `El sol cubre ${v.sitio} y sobra` : v.tu ? 'Le mandas luz a la calle' : `${mayus(v.sitio)} le manda luz a la calle`))
  }
  if (bat !== null && bat < -150) {
    if (!deCalle && hay(pv)) return di((v) => `El sol cubre ${v.sitio} y carga la batería`)
    if (deCalle && !hay(pv)) return di('Cargando la batería con la luz de la calle')
  }
  if (planta) return di(va(sol ? 'el sol y la planta eléctrica' : 'la planta eléctrica'))
  if (sol && bateria) return di((v) => `El sol y la batería mueven ${v.sitio}`)
  if (bateria) return di(va(deCalle ? 'la batería y la calle' : `la batería${calle === 'no_tiene' ? alcanza(e, autonomiaMin) : ''}`))
  if (sol) return di(va(deCalle ? 'el sol y la calle' : 'el sol'))
  return di(deCalle ? va('la luz de la calle') : 'Todo tranquilo')
}

/** Solo mirar: ni se abre, ni se corta, ni se cambia nada. */
const QUE_MIRAR = 'Mira la tensión y la frecuencia en la entrada, las alarmas del inversor y los límites de red que tiene puestos.'
/** Si algo le llega de la calle, no toda la casa va con lo suyo: se dice solo lo del inversor. */
function conLoSuyo(fuentes: readonly Fuente[], sitio: string): string {
  const hay = (f: Fuente) => fuentes.includes(f)
  const con = hay('calle') ? null : hay('generador') ? 'la planta eléctrica' : hay('sol') && hay('bateria') ? 'el sol y la batería' : hay('bateria') ? 'la batería' : hay('sol') ? 'el sol' : null
  return `Hay luz en la calle, pero ${con ? `${sitio} va con ${con}` : 'el inversor va por su cuenta'}`
}

/** Lo que dice una alerta. Si sigue abierta, con la situación de `ahora`, para que no contradiga al titular. */
export function textoAlerta(
  a: { asunto: Api.Asunto; gravedad: Gravedad; clase: string; codigo: string; strings?: string[] | null; desde?: Date; episodios?: [string, string | null][] | null },
  escena: Api.Escena = 'casa',
  ahora?: { s: Api.Situacion; zona: string; momento: Date },
  campo = false,
): { titulo: string; detalle: string; accion: Api.Alerta['accion'] } | null {
  const t = (titulo: string, detalle: string, accion: Api.Alerta['accion'] = 'ninguna') => ({ titulo, detalle, accion })
  const quien = quienDe(a), casa = ahora?.s.casa
  const sitio = mayus(campo ? Api.LUGAR[escena].del : Api.LUGAR[escena].suyo)
  /** Lo primero que se pregunta quien ve un aviso: si sigue habiendo luz. */
  const supuesto = ahora?.s.deducida ? `Desde ${aLas(new Date(ahora.s.deducida), ahora.zona)} no contesta el inversor: ${sitio[0]!.toLowerCase()}${sitio.slice(1)} debe de estar sin energía.` : ''
  const conLuz = supuesto || (casa === 'encendida' ? `${sitio} sigue con energía.` : casa === 'apagada' ? `${sitio} está sin energía.` : '')
  /** Al dueño se le dice además qué hacer; el técnico ya lo sabe. */
  const y = (hecho: string, consejo: string) => (campo ? hecho : `${hecho} ${consejo}`).trim()
  const nada = 'No tienes que hacer nada.'
  const min = ahora?.s.autonomiaMin ?? null
  const hasta = ahora && min !== null && min > 0 && min <= LEJOS_MIN ? `${campo ? 'Alcanza' : 'Te alcanza'} hasta ${aLas(new Date(Math.round((ahora.momento.getTime() + min * 60_000) / 600_000) * 600_000), ahora.zona)}.` : ''
  const la = a.clase === 'bateria' ? 'la' : 'lo'
  // Lleva escrito lo suyo: cuántos paneles hay anotados y cuántos grupos se ven.
  if (CON_SU_TEXTO.has(a.codigo)) return null
  const caidos = porStrings(a, campo)
  if (caidos) return t(caidos, y('Los demás sí producen.', 'Escríbenos y lo revisamos.'), 'contactar')
  if (a.codigo === 'equipo.distinto') {
    return campo ? t('El equipo detectado no es el registrado', 'Revisa cuál está instalado y corrige la ficha.')
      : t('Detectamos un inversor distinto', 'No es el que tenemos anotado. Escríbenos para actualizarlo.', 'contactar')
  }
  switch (a.asunto) {
    case 'apagon': return t('Se fue la luz', casa === 'encendida' && hasta ? `${conLuz} ${hasta}` : supuesto ? y(supuesto, 'Vuelve sola cuando llegue la luz o salga el sol.') : y(casa === 'apagada' ? `${sitio} está sin energía hasta que vuelva.` : conLuz, nada))
    case 'voltaje_calle': return t('La luz de la calle llega mal', y('El voltaje está fuera de lo normal.', nada))
    case 'suelto_de_calle': {
      // Si volvió y se soltó otra vez el mismo día, cuenta desde esta última.
      const inicio = a.episodios?.length ? new Date(a.episodios.at(-1)![0]) : a.desde
      const cuando = ahora && inicio ? `Va así ${desde({ zona: ahora.zona, ahora: ahora.momento }, inicio)}.` : ''
      return t(conLoSuyo(ahora?.s.fuentes ?? [], Api.LUGAR[escena][campo ? 'del' : 'suyo']),
        y([cuando, casa === 'apagada' ? conLuz : hasta, campo ? QUE_MIRAR : ''].filter(Boolean).join(' '), 'Si sigue así, escríbenos.'), 'contactar')
    }
    case 'sin_conexion': return supuesto ? t(campo ? 'Sin conexión con el sistema' : 'Sin conexión con tu sistema', y(supuesto, 'Los datos vuelven con la luz.'))
      : a.codigo === 'sin_comunicacion'
      ? t(campo ? 'Sin conexión con el sistema' : 'Sin conexión con tu sistema', campo ? `No llegan datos. Puede ser el internet ${deEl(Api.LUGAR[escena].del)}.` : `No nos llegan datos. Revisa el internet ${deEl(Api.LUGAR[escena].del)}.`, 'revisar_breaker')
      : t('No podemos leer el inversor', 'Suele resolverse solo.', 'esperar')
    case 'bateria_baja': return supuesto ? t('Parece que se acabó la batería', y(supuesto, 'Vuelve sola cuando llegue la luz o salga el sol.')) : t('Queda poca batería', y(hasta, 'Apaga lo que no necesites.'))
    case 'bateria_caliente': return t('La batería está muy caliente', y('', 'Que tenga aire y no le dé el sol.'))
    case 'bateria_sin_lectura': return t('El inversor no lee la batería', y('', 'Si sigue así, escríbenos.'), 'contactar')
    case 'inversor_caliente': return t('El inversor está muy caliente', y('', 'Revisa que tenga aire libre.'))
    case 'falla_equipo': return t(`${quien} reporta una falla`, y(conLuz, ahora ? `No ${la} toques: escríbenos y ${la} revisamos.` : 'Si vuelve a pasar, escríbenos.'), 'contactar')
    case 'aviso_equipo': return a.gravedad === 'info'
      ? t(`Aviso ${a.clase === 'bateria' ? 'de la batería' : a.clase === 'red' ? 'sobre la calle' : 'del inversor'}`, y('', nada))
      : t(`${quien} reporta un aviso`, y('', 'Lo estamos vigilando. Si sigue, escríbenos.'), 'contactar')
    default: return null
  }
}
