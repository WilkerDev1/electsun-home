/** El juego completo de frases, como tabla: qué se dice en cada situación. */
import { describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { situacion, textoAlerta, type AlertaViva, type Entrada } from '../src/dominio/situacion.ts'
import { local } from './ayuda.ts'

const alerta = (asunto: Api.Asunto, gravedad: AlertaViva['gravedad'] = 'aviso', clase = 'equipo', codigo: string = asunto): AlertaViva =>
  ({ id: `id-${asunto}`, asunto, gravedad, clase, codigo })
const apagon = alerta('apagon', 'info', 'red')

interface Caso {
  tipo?: Api.TipoSistema
  bateria?: boolean
  reserva?: { pct: number; supuesta: boolean }
  hora?: string
  /** Minutos que lleva sin llegar nada. */
  hace?: number
  v?: Record<string, number | string> | null
  alertas?: AlertaViva[]
  dormido?: boolean
  averiado?: boolean
  monitoreo?: Entrada['monitoreo']
  escena?: Api.Escena
}

function de(c: Caso): Api.Situacion {
  const ahora = local('2026-12-26', c.hora ?? '12:00')
  const bateria = c.bateria ?? (c.tipo ?? 'hibrido') !== 'inyeccion'
  return situacion({
    tipo: c.tipo ?? 'hibrido', escena: c.escena ?? 'casa', zona: 'America/Santo_Domingo', ahora,
    bateria: bateria ? { kwh: 10, soh: 100 } : null,
    monitoreo: c.monitoreo === undefined ? { enLinea: true } : c.monitoreo,
    lectura: c.v === null ? null : { ts: new Date(ahora.getTime() - (c.hace ?? 0) * 60_000), antigua: (c.hace ?? 0) > 1, valores: c.v ?? {} },
    dormido: c.dormido ?? false, alertas: c.alertas ?? [], averiado: c.averiado ?? false, cielo: null,
    socBajo: 20, socMinimo: 10, reserva: c.reserva ?? { pct: 10, supuesta: true },
  })
}

const sobra = { 'pv.potencia': 4000, 'carga.potencia': 900, 'red.potencia': -3000, 'red.tension': 122, 'bateria.soc': 100, 'bateria.potencia': 0 }
const sinLuz = { 'red.tension': 0, 'red.potencia': 0 }
const suelto = alerta('suelto_de_calle', 'aviso', 'red', 'red.suelto')
const suelta = { 'inversor.estado': 'respaldo', 'red.tension': 126.4, 'red.2.tension': 126.4, 'red.frecuencia': 59.9, 'red.potencia': 0, 'pv.potencia': 95, 'carga.potencia': 260, 'bateria.potencia': 165, 'bateria.soc': 96 }

const TABLA: [string, Caso, string, Api.Situacion['tono'], Partial<Api.Situacion>?][] = [
  // Lo urgente manda, aunque el sol esté de sobra.
  ['falla crítica con sol de sobra', { v: sobra, alertas: [alerta('falla_equipo', 'critica')] }, 'El inversor reporta una falla. Escríbenos', 'urgente'],
  ['falla crítica de la batería', { v: sobra, alertas: [alerta('falla_equipo', 'critica', 'bateria')] }, 'La batería reporta una falla. Escríbenos', 'urgente'],
  ['averiado con sol de sobra', { v: sobra, averiado: true }, 'Tu sistema tiene una avería. Ya estamos al tanto', 'urgente'],
  // Sin datos no se dice «todo bien».
  ['sin monitoreo', { v: null, monitoreo: null }, 'Tu sistema aún no está conectado', 'sin_datos'],
  ['recién vinculado', { v: null }, 'Esperando los primeros datos', 'sin_datos'],
  ['nunca llegó nada y no está', { v: null, monitoreo: { enLinea: false } }, 'Sin conexión con tu sistema', 'sin_datos'],
  ['datos de hace rato', { v: sobra, hace: 40 }, 'Sin datos desde las 11:20 am', 'sin_datos', { casa: 'sin_dato', fuentes: [] }],
  ['datos de anoche', { v: sobra, hace: 15 * 60 }, 'Sin datos desde ayer a las 9:00 pm', 'sin_datos'],
  ['datos de hace días', { v: sobra, hace: 3 * 1440 }, 'Sin datos desde el 23 dic', 'sin_datos'],
  ['inversor dormido de noche', { tipo: 'inyeccion', hora: '21:00', v: sobra, hace: 180, dormido: true }, 'Es de noche. Inversor en reposo', 'descanso', { casa: 'sin_dato' }],
  // Apagón sin batería.
  ['apagón de día sin batería', { tipo: 'inyeccion', v: { ...sinLuz, 'pv.potencia': 0 }, alertas: [apagon] }, 'Sin red eléctrica. Tu casa está sin energía', 'aviso', { casa: 'apagada', fuentes: [], autonomiaMin: null }],
  ['apagón de noche sin batería', { tipo: 'inyeccion', hora: '21:00', v: sinLuz }, 'Sin red eléctrica. Tu casa está sin energía', 'aviso', { casa: 'apagada' }],
  // Apagón con respaldo.
  ['apagón con sol y batería', { v: { ...sinLuz, 'pv.potencia': 800, 'carga.potencia': 1800, 'bateria.potencia': 1000, 'bateria.soc': 80 } }, 'Sin red eléctrica. Con energía solar y la batería hasta las 7:00 pm', 'aviso', { fuentes: ['bateria', 'sol'], autonomiaMin: 420 }],
  ['apagón solo con batería', { hora: '21:00', v: { ...sinLuz, 'pv.potencia': 0, 'carga.potencia': 1000, 'bateria.potencia': 1000, 'bateria.soc': 60 } }, 'Sin red eléctrica. Con la batería hasta las 2:00 am', 'aviso', { autonomiaMin: 300 }],
  ['apagón con el sol sobrado', { v: { ...sinLuz, 'pv.potencia': 3000, 'carga.potencia': 900, 'bateria.potencia': -2000, 'bateria.soc': 70 } }, 'Sin red eléctrica. Con energía solar', 'aviso', { bateria: 'cargando', autonomiaMin: null }],
  // La reserva anotada es hasta donde se cuenta; sin anotar, la de siempre, y se dice que es supuesta.
  ['apagón con la reserva anotada', { hora: '21:00', reserva: { pct: 30, supuesta: false }, v: { ...sinLuz, 'pv.potencia': 0, 'carga.potencia': 1000, 'bateria.potencia': 1000, 'bateria.soc': 60 } }, 'Sin red eléctrica. Con la batería hasta las 12:00 am', 'aviso', { autonomiaMin: 180, reservaSupuesta: false }],
  ['apagón sin reserva anotada', { hora: '21:00', v: { ...sinLuz, 'pv.potencia': 0, 'carga.potencia': 1000, 'bateria.potencia': 1000, 'bateria.soc': 60 } }, 'Sin red eléctrica. Con la batería hasta las 2:00 am', 'aviso', { autonomiaMin: 300, reservaSupuesta: true }],
  ['en la reserva y ya no sale nada: se cortó', { hora: '23:00', reserva: { pct: 30, supuesta: false }, v: { ...sinLuz, 'carga.potencia': 0, 'bateria.potencia': 0, 'bateria.soc': 30, 'pv.potencia': 0 } }, 'Sin red eléctrica y batería agotada', 'urgente', { casa: 'apagada' }],
  ['por debajo de lo anotado pero aún da luz: manda lo medido', { hora: '23:00', reserva: { pct: 30, supuesta: false }, v: { ...sinLuz, 'carga.potencia': 500, 'bateria.potencia': 500, 'bateria.soc': 25, 'pv.potencia': 0 } }, 'Sin red eléctrica. Con la batería', 'aviso', { casa: 'encendida', autonomiaMin: 0 }],
  // El inversor puede seguir diciendo «en red»: manda la tensión.
  ['apagón con el inversor diciendo «en red»', { v: { ...sinLuz, 'inversor.estado': 'en_red', 'carga.potencia': 500, 'bateria.potencia': 500, 'bateria.soc': 90, 'pv.potencia': 0 }, hora: '21:00' }, 'Sin red eléctrica. Con la batería por muchas horas', 'aviso', { calle: 'sin_luz' }],
  ['apagón con poca batería', { hora: '21:00', v: { ...sinLuz, 'carga.potencia': 500, 'bateria.potencia': 500, 'bateria.soc': 18, 'pv.potencia': 0 } }, 'Sin red eléctrica y batería baja: te alcanza hasta las 10:40 pm', 'urgente'],
  ['apagón con poca batería pero el sol cargando', { v: { ...sinLuz, 'pv.potencia': 3000, 'carga.potencia': 500, 'bateria.potencia': -2400, 'bateria.soc': 15 } }, 'Sin red eléctrica. Con energía solar', 'aviso'],
  ['apagón y batería agotada', { hora: '23:00', v: { ...sinLuz, 'carga.potencia': 0, 'bateria.potencia': 0, 'bateria.soc': 10, 'pv.potencia': 0 } }, 'Sin red eléctrica y batería agotada', 'urgente', { casa: 'apagada', autonomiaMin: null }],
  // El inversor calla justo cuando la batería iba en las últimas: es que se apagó, no el internet.
  ['se agotó la batería y ya no contesta', { hora: '23:00', hace: 5, v: { ...sinLuz, 'carga.potencia': 1500, 'bateria.potencia': 1500, 'bateria.soc': 16, 'pv.potencia': 0 }, alertas: [apagon] }, 'Sin red eléctrica. Batería posiblemente agotada', 'urgente', { calle: 'sin_luz', casa: 'apagada', fuentes: [], autonomiaMin: null }],
  ['se agotó la batería de un aislado', { tipo: 'aislado', hora: '23:00', hace: 5, v: { 'carga.potencia': 600, 'bateria.potencia': 600, 'bateria.soc': 13, 'pv.potencia': 0 } }, 'Batería posiblemente agotada', 'urgente', { calle: 'no_tiene', casa: 'apagada' }],
  ['callado en un apagón con batería de sobra: no se deduce nada', { hora: '23:00', hace: 5, v: { ...sinLuz, 'carga.potencia': 900, 'bateria.potencia': 900, 'bateria.soc': 60 }, alertas: [apagon] }, 'Sin datos desde las 10:55 pm', 'sin_datos', { casa: 'sin_dato' }],
  ['callado con poca batería pero con calle', { hora: '23:00', hace: 5, v: { 'red.tension': 121, 'red.potencia': 900, 'bateria.potencia': 0, 'bateria.soc': 12 } }, 'Sin datos desde las 10:55 pm', 'sin_datos'],
  ['callado con poca batería, pero el sol la cargaba', { hace: 5, v: { ...sinLuz, 'pv.potencia': 3000, 'bateria.potencia': -2000, 'bateria.soc': 15 }, alertas: [apagon] }, 'Sin datos desde las 11:55 am', 'sin_datos'],
  ['al día siguiente ya no se deduce', { hora: '23:00', hace: 13 * 60, v: { ...sinLuz, 'bateria.potencia': 900, 'bateria.soc': 14 }, alertas: [apagon] }, 'Sin datos desde las 10:00 am', 'sin_datos'],
  ['apagón con planta eléctrica', { v: { ...sinLuz, 'generador.potencia': 2000, 'carga.potencia': 900, 'bateria.potencia': -900, 'bateria.soc': 40 } }, 'Sin red eléctrica. Con la planta eléctrica', 'aviso'],
  // Aislado: la batería es lo único.
  ['aislado de noche', { tipo: 'aislado', hora: '20:00', v: { 'carga.potencia': 600, 'bateria.potencia': 600, 'bateria.soc': 70, 'pv.potencia': 0 } }, 'Con la batería hasta las 6:00 am', 'bien', { calle: 'no_tiene' }],
  ['aislado con poca batería', { tipo: 'aislado', hora: '20:00', v: { 'carga.potencia': 600, 'bateria.potencia': 600, 'bateria.soc': 19, 'pv.potencia': 0 } }, 'Batería baja: te alcanza hasta las 9:30 pm', 'urgente'],
  ['aislado sin batería útil', { tipo: 'aislado', v: { 'carga.potencia': 0, 'bateria.potencia': 0, 'bateria.soc': 10, 'pv.potencia': 0 } }, 'Batería agotada', 'urgente'],
  ['poca batería pero con luz de la calle', { v: { 'red.tension': 121, 'red.potencia': 900, 'carga.potencia': 900, 'bateria.potencia': 0, 'bateria.soc': 12, 'pv.potencia': 0 } }, 'Con la red eléctrica', 'bien'],
  // Lo que conviene mirar.
  ['voltaje malo', { v: sobra, alertas: [alerta('voltaje_calle', 'info', 'red')] }, 'Tensión de red fuera de rango', 'aviso'],
  ['aviso del inversor', { v: sobra, alertas: [alerta('aviso_equipo')] }, 'El inversor reporta un aviso', 'aviso'],
  ['un aviso informativo no cambia el titular', { v: sobra, alertas: [alerta('aviso_equipo', 'info')] }, 'Con energía solar y exportando a la red', 'bien'],
  ['batería sin lectura', { v: sobra, alertas: [alerta('bateria_sin_lectura', 'aviso', 'bateria')] }, 'Sin lectura de la batería', 'aviso'],
  ['inversor caliente', { v: sobra, alertas: [alerta('inversor_caliente')] }, 'Temperatura alta en el inversor', 'aviso'],
  ['batería caliente', { v: sobra, alertas: [alerta('bateria_caliente', 'aviso', 'bateria')] }, 'Temperatura alta en la batería', 'aviso'],
  ['el Link no logra leer', { v: sobra, alertas: [alerta('sin_conexion', 'aviso', 'comunicacion')] }, 'Sin comunicación con el inversor', 'aviso'],
  // Hay calle y el inversor no la toma: la frase espera al aviso, y la batería se cuenta como en un apagón.
  ['suelto con sol y batería', { v: suelta, alertas: [suelto] }, 'Hay red, pero el inversor no está conectado. Con energía solar y la batería', 'aviso', { calle: 'con_luz', casa: 'encendida', fuentes: ['bateria', 'sol'], autonomiaMin: 3127, alertaId: 'id-suelto_de_calle' }],
  ['suelto de noche', { hora: '21:00', v: { ...suelta, 'pv.potencia': 0, 'carga.potencia': 1000, 'bateria.potencia': 1000, 'bateria.soc': 60 }, alertas: [suelto] }, 'Hay red, pero el inversor no está conectado. Con la batería', 'aviso', { autonomiaMin: 300 }],
  ['suelto con la reserva anotada', { hora: '21:00', reserva: { pct: 30, supuesta: false }, v: { ...suelta, 'pv.potencia': 0, 'carga.potencia': 1000, 'bateria.potencia': 1000, 'bateria.soc': 60 }, alertas: [suelto] }, 'Hay red, pero el inversor no está conectado. Con la batería', 'aviso', { autonomiaMin: 180, reservaSupuesta: false }],
  ['suelto y parte de la casa sigue con la calle', { hora: '21:00', v: { ...suelta, 'pv.potencia': 0, 'red.potencia': 400, 'carga.potencia': 1400, 'bateria.potencia': 1000, 'bateria.soc': 60 }, alertas: [suelto] }, 'Hay red, pero el inversor no está conectado', 'aviso', { autonomiaMin: 300 }],
  ['suelto y con poca batería', { hora: '21:00', v: { ...suelta, 'pv.potencia': 0, 'carga.potencia': 500, 'bateria.potencia': 500, 'bateria.soc': 18 }, alertas: [suelto] }, 'Desconectado de la red. Batería baja: te alcanza hasta las 10:40 pm', 'urgente'],
  ['suelto y sin batería', { hora: '23:00', v: { ...suelta, 'pv.potencia': 0, 'carga.potencia': 0, 'bateria.potencia': 0, 'bateria.soc': 10 }, alertas: [suelto] }, 'Desconectado de la red. Batería agotada', 'urgente', { calle: 'con_luz', casa: 'apagada' }],
  ['suelto con poca batería y el inversor calla', { hora: '23:00', hace: 5, v: { ...suelta, 'pv.potencia': 0, 'carga.potencia': 1500, 'bateria.potencia': 1500, 'bateria.soc': 13 }, alertas: [suelto] }, 'Batería posiblemente agotada', 'urgente', { calle: 'sin_dato', casa: 'apagada' }],
  ['las mismas medidas sin el aviso: aún no se dice', { v: suelta }, 'Con energía solar y la batería', 'bien', { autonomiaMin: null }],
  ['suelto y se va la luz: es un apagón', { v: { ...suelta, ...sinLuz, 'red.2.tension': 0, 'red.frecuencia': 0 }, alertas: [suelto] }, 'Sin red eléctrica. Con energía solar y la batería por muchas horas', 'aviso', { calle: 'sin_luz' }],
  ['suelto y se deja de leer la tensión: no se afirma', { v: { 'pv.potencia': 95, 'carga.potencia': 260, 'bateria.potencia': 165, 'bateria.soc': 96 }, alertas: [suelto] }, 'Con energía solar y la batería', 'bien', { calle: 'sin_dato', autonomiaMin: null }],
  ['suelto porque el voltaje llega mal: primero, con qué va la casa', { v: suelta, alertas: [alerta('voltaje_calle', 'info', 'red'), suelto] }, 'Hay red, pero el inversor no está conectado. Con energía solar y la batería', 'aviso'],
  // Todo en marcha.
  ['sol de sobra', { v: sobra }, 'Con energía solar y exportando a la red', 'bien'],
  ['el sol carga la batería', { v: { 'pv.potencia': 3000, 'carga.potencia': 800, 'red.potencia': 0, 'red.tension': 122, 'bateria.potencia': -2200, 'bateria.soc': 50 } }, 'Con energía solar y cargando la batería', 'bien'],
  ['la calle carga la batería', { hora: '02:00', v: { 'pv.potencia': 0, 'carga.potencia': 400, 'red.potencia': 2000, 'red.tension': 122, 'bateria.potencia': -1600, 'bateria.soc': 30 } }, 'Cargando la batería desde la red', 'bien'],
  ['sol y batería', { v: { 'pv.potencia': 900, 'carga.potencia': 1600, 'red.potencia': 0, 'red.tension': 122, 'bateria.potencia': 700, 'bateria.soc': 60 } }, 'Con energía solar y la batería', 'bien'],
  ['batería y calle', { hora: '21:00', v: { 'pv.potencia': 0, 'carga.potencia': 1600, 'red.potencia': 800, 'red.tension': 122, 'bateria.potencia': 800, 'bateria.soc': 60 } }, 'Con la batería y la red', 'bien'],
  ['solo batería con calle', { hora: '21:00', v: { 'pv.potencia': 0, 'carga.potencia': 800, 'red.potencia': 0, 'red.tension': 122, 'bateria.potencia': 800, 'bateria.soc': 60 } }, 'Con la batería', 'bien'],
  ['sol y calle', { v: { 'pv.potencia': 900, 'carga.potencia': 1600, 'red.potencia': 700, 'red.tension': 122 }, tipo: 'inyeccion' }, 'Con energía solar y la red', 'bien'],
  ['solo calle', { tipo: 'inyeccion', hora: '19:00', v: { 'pv.potencia': 0, 'carga.potencia': 700, 'red.potencia': 700, 'red.tension': 122 } }, 'Con la red eléctrica', 'bien'],
  ['conectado sin medidas', { v: { 'inversor.temperatura': 30 }, tipo: 'inyeccion' }, 'Conectado, sin lecturas por ahora', 'sin_datos'],
]

describe('situación', () => {
  it.each(TABLA)('%s', (_nombre, caso, frase, tono, resto) => {
    expect(de(caso)).toMatchObject({ frase, tono, ...resto })
  })

  it('las frases son cortas, sin punto final y sin «0 W», en los seis edificios y en las dos voces', () => {
    for (const escena of Api.Escena.options) {
      for (const [, caso] of TABLA) {
        const { frase, fraseCampo } = de({ ...caso, escena })
        for (const f of [frase, fraseCampo]) {
          expect(f.length).toBeLessThanOrEqual(75)
          expect(f).not.toMatch(/\.$|\b0 ?W\b|arrancan solos/)
          // Solo una casa se llama casa.
          if (escena !== 'casa') expect(f).not.toMatch(/\bcasa\b/i)
        }
        // Al técnico no se le tutea ni se le pide que escriba.
        expect(fraseCampo).not.toMatch(/\b(tu|tus|te|vas|mandas|tienes)\b|escríbenos|ya lo sabemos/i)
      }
    }
  })

  it.each<[string, Caso, string, string]>([
    ['fábrica de sobra', { escena: 'fabrica', v: sobra }, 'Con energía solar y exportando a la red', 'Con energía solar y exportando a la red'],
    ['negocio sin energía', { escena: 'comercio', tipo: 'inyeccion', v: sinLuz }, 'Sin red eléctrica. Tu negocio está sin energía', 'Sin red eléctrica. El negocio está sin energía'],
    ['finca con batería', { escena: 'finca', hora: '21:00', v: { ...sinLuz, 'pv.potencia': 0, 'carga.potencia': 1000, 'bateria.potencia': 1000, 'bateria.soc': 60 } }, 'Sin red eléctrica. Con la batería hasta las 2:00 am', 'Sin red eléctrica. Con la batería hasta las 2:00 am'],
    ['edificio a la calle', { escena: 'edificio', v: { ...sobra, 'pv.potencia': 0 } }, 'Exportando a la red', 'Exportando a la red'],
    ['falla crítica', { escena: 'villa', v: sobra, alertas: [alerta('falla_equipo', 'critica')] }, 'El inversor reporta una falla. Escríbenos', 'El inversor reporta una falla'],
    ['averiado', { v: sobra, averiado: true }, 'Tu sistema tiene una avería. Ya estamos al tanto', 'El sistema tiene una avería'],
    ['poca batería', { tipo: 'aislado', hora: '20:00', v: { 'carga.potencia': 600, 'bateria.potencia': 600, 'bateria.soc': 19, 'pv.potencia': 0 } }, 'Batería baja: te alcanza hasta las 9:30 pm', 'Batería baja: alcanza hasta las 9:30 pm'],
  ])('dos voces: %s', (_nombre, caso, frase, fraseCampo) => {
    expect(de(caso)).toMatchObject({ frase, fraseCampo })
  })

  it('la alerta del apagón dice lo mismo que el titular', () => {
    const con = (s: Api.Situacion) => textoAlerta(apagon, 'casa', { s, zona: 'America/Santo_Domingo', momento: local('2026-12-26', '21:00') })!
    expect(con(de({ tipo: 'inyeccion', hora: '21:00', v: sinLuz }))).toMatchObject({ titulo: 'Sin red eléctrica', detalle: 'Tu casa está sin energía hasta que vuelva. No tienes que hacer nada.' })
    expect(con(de({ hora: '21:00', v: { ...sinLuz, 'carga.potencia': 1000, 'bateria.potencia': 1000, 'bateria.soc': 60, 'pv.potencia': 0 } })).detalle)
      .toBe('Tu casa sigue con energía. Te alcanza hasta las 2:00 am.')
    const nave = de({ tipo: 'inyeccion', escena: 'fabrica', v: sinLuz })
    expect(textoAlerta(apagon, 'fabrica', { s: nave, zona: 'America/Santo_Domingo', momento: local('2026-12-26', '12:00') })!.detalle)
      .toBe('Tu fábrica está sin energía hasta que vuelva. No tienes que hacer nada.')
  })

  it('batería agotada: las tres alertas cuentan lo mismo, y ninguna manda a revisar el internet', () => {
    const s = de({ hora: '23:00', hace: 5, escena: 'finca', v: { ...sinLuz, 'bateria.potencia': 1500, 'bateria.soc': 16 }, alertas: [apagon] })
    const ahora = { s, zona: 'America/Santo_Domingo', momento: local('2026-12-26', '23:00') }
    const sin = alerta('sin_conexion', 'aviso', 'comunicacion', 'sin_comunicacion'), baja = alerta('bateria_baja', 'aviso', 'bateria')
    const hecho = 'Sin respuesta del inversor desde las 10:55 pm: tu finca debe de estar sin energía.'
    expect(textoAlerta(apagon, 'finca', ahora)!.detalle).toBe(`${hecho} Vuelve sola cuando regrese la red o salga el sol.`)
    expect(textoAlerta(baja, 'finca', ahora)).toMatchObject({ titulo: 'Batería posiblemente agotada', detalle: `${hecho} Vuelve sola cuando regrese la red o salga el sol.` })
    expect(textoAlerta(sin, 'finca', ahora)!.detalle).toBe(`${hecho} Los datos vuelven cuando regrese la red.`)
    expect(textoAlerta(sin, 'finca', ahora, true)!.detalle).toBe('Sin respuesta del inversor desde las 10:55 pm: la finca debe de estar sin energía.')
  })

  it('una falla dice si hay luz y que no se toque; al técnico, solo los hechos', () => {
    const falla = alerta('falla_equipo', 'critica'), momento = local('2026-12-26', '12:00'), zona = 'America/Santo_Domingo'
    const con = { s: de({ v: sobra, alertas: [falla] }), zona, momento }, sin = { s: de({ tipo: 'inyeccion', v: sinLuz, alertas: [falla] }), zona, momento }
    expect(textoAlerta(falla, 'casa', con)!.detalle).toBe('Tu casa sigue con energía. No lo toques: escríbenos y lo revisamos.')
    expect(textoAlerta(falla, 'comercio', sin)!.detalle).toBe('Tu negocio está sin energía. No lo toques: escríbenos y lo revisamos.')
    expect(textoAlerta(falla, 'casa', con, true)!.detalle).toBe('La casa sigue con energía.')
    // Ya terminada, no se habla de ahora.
    expect(textoAlerta(falla, 'casa')!.detalle).toBe('Si vuelve a pasar, escríbenos.')
  })

  it('el aviso de internet nombra el sitio, con «del» donde toca', () => {
    const sin = alerta('sin_conexion', 'aviso', 'comunicacion', 'sin_comunicacion')
    expect(Api.Escena.options.map((escena) => textoAlerta(sin, escena)!.detalle.split('internet ')[1])).toEqual(
      ['de la casa.', 'de la villa.', 'del edificio.', 'del negocio.', 'de la fábrica.', 'de la finca.'])
  })
})
