import { describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { situacion as delServidor, type AlertaViva } from '../../api/src/dominio/situacion.ts'
import { sitio } from '../src/casa/formato.ts'
import { situar } from '../src/casa/situacion.ts'
import { inicioDe, SANTO_DOMINGO } from '../src/casa/sol.ts'

// La consola dice de una planta lo mismo que el servidor. Aquí se comparan las dos, sin que ella dependa de él.
const ZONA = SANTO_DOMINGO.zonaHoraria, DIA = inicioDe('2026-12-26', ZONA)
const viva = (asunto: Api.Asunto, gravedad: Api.Alerta['gravedad'], clase = 'equipo'): AlertaViva => ({ id: asunto, asunto, gravedad, clase, codigo: asunto })
type Caso = [string, { tipo: Api.TipoSistema; kwh?: number; sinLuz?: boolean; falla?: boolean; averiado?: boolean; escena?: Api.Escena }, [pv: number, carga: number, red: number, bateria: number, soc: number], minuto: number]
const CASOS: Caso[] = [
  ['sol y sobra', { tipo: 'hibrido', kwh: 15 }, [6900, 1800, -2100, -3000, 78], 720], ['sol y carga', { tipo: 'hibrido', kwh: 15 }, [5000, 1400, 0, -3600, 85], 720],
  ['de noche con batería', { tipo: 'hibrido', kwh: 15 }, [0, 1600, 0, 1600, 71], 1320], ['batería y calle', { tipo: 'hibrido', kwh: 15 }, [0, 3000, 900, 2100, 40], 1320],
  ['sol y batería', { tipo: 'hibrido', kwh: 15 }, [900, 2000, 0, 1100, 60], 1050], ['carga con la calle', { tipo: 'hibrido', kwh: 15 }, [0, 800, 1800, -1000, 30], 200],
  ['solo calle', { tipo: 'inyeccion' }, [0, 900, 900, 0, 0], 1300], ['sol y calle', { tipo: 'inyeccion' }, [1200, 2000, 800, 0, 0], 600], ['justo con el sol', { tipo: 'inyeccion' }, [1200, 1200, 0, 0, 0], 600],
  ['apagón con batería', { tipo: 'hibrido', kwh: 15, sinLuz: true }, [0, 1400, 0, 1400, 64], 1260], ['apagón a la 1', { tipo: 'hibrido', kwh: 10, sinLuz: true }, [0, 1000, 0, 1000, 50], 1262],
  ['apagón con sol', { tipo: 'hibrido', kwh: 15, sinLuz: true }, [4000, 1000, 0, -3000, 70], 700], ['apagón, sol y batería', { tipo: 'hibrido', kwh: 15, sinLuz: true }, [600, 1500, 0, 900, 70], 1000],
  ['apagón y poca', { tipo: 'hibrido', kwh: 15, sinLuz: true }, [0, 1400, 0, 1400, 17], 1300], ['apagón y se acabó', { tipo: 'hibrido', kwh: 15, sinLuz: true }, [0, 0, 0, 0, 10], 1300], ['apagón y falla', { tipo: 'hibrido', kwh: 15, sinLuz: true, falla: true }, [0, 900, 0, 900, 60], 1300],
  ['aislado de noche', { tipo: 'aislado', kwh: 20 }, [0, 900, 0, 900, 60], 1300], ['aislado y poca', { tipo: 'aislado', kwh: 20 }, [0, 900, 0, 900, 18], 330], ['aislado, poca y cargando', { tipo: 'aislado', kwh: 20 }, [2900, 900, 0, -2000, 18], 480], ['aislado de sobra', { tipo: 'aislado', kwh: 40 }, [0, 300, 0, 300, 95], 1200],
  ['negocio sin luz', { tipo: 'hibrido', kwh: 15, sinLuz: true, escena: 'comercio' }, [600, 1500, 0, 900, 70], 1000], ['fábrica con sol y calle', { tipo: 'inyeccion', escena: 'fabrica' }, [1200, 2000, 800, 0, 0], 600], ['finca que manda', { tipo: 'inyeccion', escena: 'finca' }, [0, 900, -600, 0, 0], 700],
  ['falla', { tipo: 'hibrido', kwh: 15, falla: true }, [5000, 900, -4100, 0, 98], 720], ['averiado', { tipo: 'hibrido', kwh: 15, averiado: true }, [5000, 900, -4100, 0, 98], 720],
]
describe('la consola decide como el servidor', () => {
  it.each(CASOS)('%s', (_, o, [pv, carga, red, bateria, soc], minuto) => {
    const con = !!o.kwh, isla = o.tipo === 'aislado' || !!o.sinLuz, baja = con && isla && soc <= 20, ts = new Date(DIA + minuto * 60_000)
    const alertas = [...(o.falla ? [viva('falla_equipo', 'critica')] : []), ...(o.sinLuz ? [viva('apagon', 'info', 'red')] : []), ...(baja ? [viva('bateria_baja', 'aviso', 'bateria')] : [])]
    const s = delServidor({
      tipo: o.tipo, escena: o.escena, bateria: con ? { kwh: o.kwh!, soh: null } : null, monitoreo: { enLinea: true }, dormido: false, alertas, averiado: !!o.averiado, cielo: null, socBajo: 20, socMinimo: 10, zona: ZONA, ahora: ts,
      lectura: { ts, antigua: false, valores: { 'pv.potencia': pv, 'carga.potencia': carga, ...(o.tipo === 'aislado' ? {} : { 'red.potencia': red, 'red.tension': o.sinLuz ? 0 : 240 }), ...(con ? { 'bateria.potencia': bateria, 'bateria.soc': soc } : {}) } },
    })
    const d = situar({ pv, carga, red: o.tipo === 'aislado' ? null : red, bateria: con ? bateria : null, soc: con ? soc : null },
      { tipo: o.tipo, escena: o.escena, sinLuz: !!o.sinLuz, bateriaKwh: o.kwh ?? 0, nube: null, minuto, falla: o.falla, averiado: o.averiado, alertas: { apagon: 'apagon', falla: 'falla_equipo', ...(baja ? { baja: 'bateria_baja' } : {}) } })
    expect(d).toEqual(s)
    expect(d.fraseCampo).not.toMatch(/\b([Tt]u|[Tt]e|[Vv]as|Escríbenos)\b/)
  })
  it('apagón sin batería: ni encendida ni en cero', () => {
    const s = situar({ pv: null, carga: null, red: null, bateria: null, soc: null }, { tipo: 'inyeccion', sinLuz: true, bateriaKwh: 0, nube: null, minuto: 700 })
    expect(s).toMatchObject({ casa: 'apagada', calle: 'sin_luz', fuentes: [], tono: 'aviso' }); expect(s.frase).toContain('sin energía')
  })
})
describe('cada sitio por su nombre', () => {
  it('a un negocio no se le dice «tu casa»', () => {
    const s = situar({ pv: 900, carga: 2000, red: 1100, bateria: null, soc: null }, { tipo: 'inyeccion', sinLuz: false, bateriaKwh: 0, nube: null, minuto: 700, escena: 'comercio' })
    expect([s.frase, s.fraseCampo]).toEqual(['Con energía solar y la red', 'Con energía solar y la red'])
    const sin = situar({ pv: 0, carga: 0, red: 0, bateria: null, soc: null }, { tipo: 'inyeccion', sinLuz: true, bateriaKwh: 0, nube: null, minuto: 700, escena: 'comercio' })
    expect([sin.frase, sin.fraseCampo]).toEqual(['Sin red eléctrica. Tu negocio está sin energía', 'Sin red eléctrica. El negocio está sin energía'])
    expect([sitio('comercio').deEl, sitio('comercio').conectado, sitio('fabrica').deEl, sitio('fabrica').conectado]).toEqual(['del negocio', 'conectado', 'de la fábrica', 'conectada'])
  })
})
