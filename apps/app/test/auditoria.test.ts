import { afterEach, describe, expect, it, vi } from 'vitest'
import { importesDe, type Api } from '@electsun/contratos'
import { campos, PLANTILLA, sugeridos } from '@electsun/contratos/visita'
import * as servidor from '../../api/src/dominio/indice.ts'
import { situacion as situacionDelServidor, textoAlerta as delServidor } from '../../api/src/dominio/situacion.ts'
import { fuenteDemo } from '../src/datos/demo/fuenteDemo.ts'
import { componentes, indice } from '../src/datos/demo/salud.ts'
import { SEMILLAS, uuid } from '../src/datos/demo/semillas.ts'
import { escaneado } from '../src/datos/demo/servicios.ts'
import { descansa, textoAlerta } from '../src/datos/demo/situacion.ts'
import { lecturas } from '../src/pantallas/tecnico/lecturas.ts'
import { agendar, codigoDe, opcionesSiNo, paraCampo, paraLlevar, precaucionDe } from '../src/pantallas/tecnico/logica.ts'
import { unifilar } from '../src/pantallas/tecnico/unifilarDatos.ts'
import { inicioDe, SANTO_DOMINGO } from '../src/reloj/sol.ts'

const ZONA = SANTO_DOMINGO.zonaHoraria, DIA = inicioDe('2026-12-26', ZONA)
const aLas = (minuto: number) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(DIA + minuto * 60_000) }
afterEach(() => vi.useRealTimers())
const entrar = async (rol: Api.Rol) => { const f = fuenteDemo({ espera: 0 }); await f.pedir('entrarDemo', { entrada: { rol } }); return f }
const sinDuros = (x: string) => x.replaceAll('\u00a0', ' ')

describe('en falla, la ficha, todas las lecturas y el escaneo dicen lo mismo', () => {
  it.each([['de día', 720], ['de noche', 1320]])('%s', async (_, minuto) => {
    aLas(minuto)
    const f = await entrar('tecnico'), id = uuid(107)
    const [s, l, alertas] = [await f.pedir('sistema', { id }), await f.pedir('ahora', { id }), await f.pedir('alertas', { id })]
    const ficha = unifilar(s, l, alertas.map(paraCampo)), todas = lecturas(s, l), escaneo = escaneado(l, SEMILLAS[6]!)

    // La falla E08 sale en las tres.
    expect(ficha.inversor.datos.map(sinDuros)).toEqual(['En falla', '1 código activo'])
    expect(ficha.inversor.alerta?.titulo).toBe('Falla de aislamiento (E08)')
    expect(todas.find((b) => b.parte === 'codigos')!.filas).toMatchObject([{ valor: 'E08', nivel: 'critica' }])
    expect(escaneo.secciones.find((x) => x.titulo === 'Inversor')!.filas.at(-1)).toMatchObject({ valor: 'E08', nivel: 'critica' })

    // Y las mismas cifras de cada entrada de paneles.
    const enTodas = (k: string) => todas.flatMap((b) => b.filas).find((x) => x.clave === k)?.valor
    const enEscaneo = (k: string) => escaneo.secciones.flatMap((x) => x.filas).find((x) => x.clave === k)?.valor
    for (const [i, mppt] of [...new Set(s.strings.map((q) => q.mppt))].entries()) {
      expect(sinDuros(ficha.arriba[i]!.principal)).toBe(`${Number(l!.valores[`pv.${mppt}.corriente`]).toFixed(1)} A`)
      for (const k of [`pv.${mppt}.tension`, `pv.${mppt}.corriente`]) expect(enEscaneo(k)).toBe(enTodas(k))
    }
    for (const k of ['bateria.soc', 'bateria.tension', 'red.tension', 'inversor.temperatura']) expect(enEscaneo(k)).toBe(enTodas(k))
  })
  it('los paneles cuadran con los strings en todos los sistemas', () => {
    for (const { sistema: s } of SEMILLAS) {
      const paneles = s.equipos.filter((q) => q.tipo === 'panel').reduce((a, q) => a + q.cantidad, 0)
      expect([s.nombre, s.strings.reduce((a, q) => a + q.enSerie, 0)]).toEqual([s.nombre, paneles])
    }
  })
  it('hay un sistema con tres strings, batería y generador, para probar la ficha llena', async () => {
    const f = await entrar('tecnico'), id = uuid(104), [s, l] = [await f.pedir('sistema', { id }), await f.pedir('ahora', { id })]
    const u = unifilar(s, l, [])
    expect(u.arriba).toHaveLength(3)
    expect(u.abajo.map((q) => q.parte)).toEqual(['bateria', 'casa', 'calle', 'generador'])
  })
})

describe('los textos de las alertas son los del servidor', () => {
  const ASUNTOS: Api.Asunto[] = ['apagon', 'voltaje_calle', 'sin_conexion', 'bateria_baja', 'bateria_caliente', 'bateria_sin_lectura', 'inversor_caliente', 'falla_equipo', 'aviso_equipo']
  it.each(ASUNTOS)('%s', (asunto) => {
    for (const campo of [false, true]) for (const casa of ['encendida', 'apagada', 'sin_dato', null] as const) for (const escena of ['casa', 'comercio'] as const)
      for (const autonomiaMin of [null, 300]) for (const [gravedad, clase, codigo] of [['critica', 'equipo', 'x'], ['info', 'bateria', 'x'], ['aviso', 'comunicacion', 'sin_comunicacion']] as const) {
        const a = { asunto, gravedad, clase, codigo }, s = casa && ({ casa, autonomiaMin } as Api.Situacion)
        const de = s ? { s, zona: ZONA, momento: new Date(DIA + 1265 * 60_000) } : undefined
        expect(textoAlerta(a, escena, s ? { s, minuto: 1265 } : undefined, campo)).toEqual(delServidor(a, escena, de, campo))
      }
  })
  it('al dueño se le dice si hay luz y qué no tocar; en el campo, sin tuteo', async () => {
    aLas(720)
    const id = uuid(107), cliente = (await (await entrar('administrador')).pedir('alertas', { id }))[0]!
    expect(cliente).toMatchObject({ titulo: 'El inversor reporta una falla', detalle: 'La casa sigue con energía.', tecnico: 'E08: Falla de aislamiento' })
    const dueno = (await (await entrar('cliente')).pedir('alertas', { id: uuid(101) })).at(-1)!
    expect(dueno).toMatchObject({ titulo: 'La luz de la calle llega mal', tecnico: null })
  })
})

describe('de noche el inversor de inyección descansa', () => {
  it('igual que el servidor', () => {
    for (const [tipo, bateria] of [['inyeccion', false], ['hibrido', true]] as const) {
      const suyo = situacionDelServidor({ tipo, bateria: bateria ? { kwh: 15, soh: null } : null, monitoreo: { enLinea: true }, lectura: null, dormido: true, alertas: [], averiado: false, cielo: null, socBajo: 20, socMinimo: 10, zona: ZONA, ahora: new Date(DIA) })
      expect(descansa(tipo, bateria)).toEqual(suyo)
    }
  })
  it('a las 10 pm no es «sin datos»: la última lectura es la de la tarde', async () => {
    aLas(1320)
    const f = await entrar('tecnico'), id = uuid(102), [s, l] = [await f.pedir('sistema', { id }), await f.pedir('ahora', { id })]
    expect(s.situacion).toMatchObject({ tono: 'descanso', fraseCampo: 'Es de noche. El inversor descansa' })
    expect(l).toMatchObject({ antigua: true })
    expect(new Date(l!.ts).getTime()).toBeLessThan(DIA + 19 * 3_600_000)
    expect(await f.pedir('alertas', { id, consulta: { activas: '1' } })).toEqual([])
  })
  it('de madrugada, la de ayer; a mediodía, despierto', async () => {
    aLas(180)
    expect((await (await entrar('tecnico')).pedir('ahora', { id: uuid(102) }))).toMatchObject({ antigua: true })
    aLas(720)
    expect((await (await entrar('tecnico')).pedir('sistema', { id: uuid(102) })).situacion.tono).toBe('bien')
  })
})

describe('la salud de la demostración se calcula como la del servidor', () => {
  it.each([['bien', 96, true, null], ['sin batería', 97, false, null], ['baja', 71, true, null], ['en falla', 92, true, 'critica'], ['con aviso', 96, true, 'aviso']] as const)('%s', (_, nota, conBateria, peor) => {
    const razon = 0.5 + (0.4 * Math.min(100, Math.max(0, (nota * (conBateria ? 100 : 85) - (conBateria ? 6000 : 4500)) / 40))) / 100
    const suyos = [servidor.produccion(Array.from({ length: 30 }, () => ({ real: razon, esperado: 1 }))), servidor.equipos(true, peor), ...(conBateria ? [servidor.bateria(98, false)] : []), servidor.mantenimiento('2027-01-14', '2026-12-26')]
    expect(indice(componentes({ nota, conBateria, sinDatos: false, peor }), peor === 'critica')).toEqual(servidor.indice(suyos, peor === 'critica'))
  })
  it('sin monitoreo no se inventa una nota', () => expect(indice(componentes({ nota: 90, conBateria: true, sinDatos: true, peor: null }), false)).toMatchObject({ puntaje: null, resumen: 'Sin datos suficientes.' }))
  it('una falla de hace un rato no cambia los meses de atrás', async () => {
    aLas(720)
    const s = await (await entrar('administrador')).pedir('salud', { id: uuid(107) })
    expect(s.puntaje).toBeLessThanOrEqual(74)
    expect(s.historial.slice(0, -1).every((p) => p.puntaje > 80)).toBe(true)
    expect(s.historial.at(-1)).toEqual({ fecha: '2026-12-26', puntaje: s.puntaje })
  })
})

describe('las medidas de ejemplo son creíbles', () => {
  it('cada visita cerrada trae cifras dentro de su rango, no la mitad de cada escala', async () => {
    const f = await entrar('administrador'), v = await f.pedir('visita', { id: uuid(501) })
    const numeros = campos(v.plantilla, { tipo: 'hibrido', string: SEMILLAS[0]!.sistema.strings.map((q) => ({ id: q.id, nombre: q.nombre })), bateria: [{ id: uuid(1013), nombre: 'Batería' }] })
      .flatMap((h) => { const x = v.respuestas[h.clave]; return typeof x === 'number' ? [[h.campo, x] as const] : [] })
    expect(numeros.length).toBeGreaterThan(10)
    for (const [c, x] of numeros) expect([c.id, x >= (c.min ?? -Infinity) && x <= (c.max ?? Infinity)]).toEqual([c.id, true])
    expect(numeros.filter(([, x]) => x === 50)).toEqual([])
  })
})

describe('«Mal» es siempre la respuesta que la plantilla da por mala', () => {
  const preguntas = PLANTILLA.pasos.flatMap((p) => p.campos).filter((c) => c.tipo === 'si_no')
  it('en las revisiones se contesta Bien o Mal, y Mal pide lo que pide una respuesta mala', () => {
    const revisiones = preguntas.filter((c) => c.siFalla.some((x) => x === 'hallazgo' || x === 'foto'))
    expect(revisiones.length).toBeGreaterThan(10)
    for (const c of revisiones) {
      const [bien, mal] = opcionesSiNo(c)
      expect([bien!.etiqueta, mal!.etiqueta, c.fallaCon]).toEqual(['Bien', 'Mal', [mal!.valor]])
    }
    const contexto = { tipo: 'hibrido' as const, string: [], bateria: [{ id: 'b', nombre: 'B' }] }
    const conHallazgo = campos(PLANTILLA, contexto).filter((h) => h.campo.tipo === 'si_no' && h.campo.siFalla.includes('hallazgo'))
    const respuestas = (mal: boolean) => Object.fromEntries(conHallazgo.map((h) => [h.clave, opcionesSiNo(h.campo)[mal ? 1 : 0]!.valor === 'si']))
    expect(sugeridos(PLANTILLA, contexto, respuestas(false))).toEqual([])
    expect(sugeridos(PLANTILLA, contexto, respuestas(true)).map((x) => x.campo)).toEqual(conHallazgo.map((h) => h.clave))
  })
  it('lo demás son preguntas, con Sí y No, y ninguna revisión queda en negativo', () => {
    for (const c of preguntas) {
      const etiquetas = opcionesSiNo(c).map((o) => o.etiqueta)
      if (etiquetas[0] === 'Sí') expect([c.id, /^Sin |\bni\b/.test(c.etiqueta)]).toEqual([c.id, false])
    }
  })
})

describe('la falla, dicha para el campo', () => {
  it('el código del equipo encabeza la alerta; las reglas propias no son códigos', () => {
    expect(codigoDe('E019: Sobretensión del bus')).toEqual({ codigo: 'E019', falla: 'Sobretensión del bus' })
    expect([codigoDe('red.tension = 0'), codigoDe(null), codigoDe('inversor_sin_respuesta: nada')]).toEqual([null, null, null])
    expect(precaucionDe('Falla de aislamiento')).toContain('Riesgo de descarga')
    expect(precaucionDe('Sobretensión del bus')).toBeNull()
  })
})

describe('la avería va arriba aunque haya un mantenimiento a medias', () => {
  const v = (id: string, x: Partial<Api.VisitaResumen>) => ({ id, tipo: 'preventiva', estado: 'programada', programada: '2026-12-26T13:00:00.000Z', ...x }) as Api.VisitaResumen
  it('las reparaciones de hoy o atrasadas van aparte y también quedan en el teléfono', () => {
    const a = agendar([
      v('medias', { estado: 'en_curso', programada: '2026-12-26T17:30:00.000Z' }), v('averia', { tipo: 'correctiva' }),
      v('vieja', { tipo: 'correctiva', programada: '2026-12-24T13:00:00.000Z' }), v('futura', { tipo: 'correctiva', programada: '2026-12-29T13:00:00.000Z' }),
    ], '2026-12-26', (iso) => iso.slice(0, 10))
    expect(a.urgentes.map((x) => x.id)).toEqual(['vieja', 'averia'])
    expect(a.aMedias.map((x) => x.id)).toEqual(['medias'])
    expect([a.hoy, a.atrasadas]).toEqual([[], []])
    expect(paraLlevar(a).map((x) => x.id)).toEqual(['vieja', 'averia', 'medias'])
  })
})

describe('cotizar', () => {
  it('lo que se enseña antes de enviar es lo que queda en la cotización', async () => {
    const f = await entrar('administrador'), lineas = [{ concepto: 'Protector', cantidad: 1, precio: 8555.55 }, { concepto: 'Instalación', cantidad: 2, precio: 1200 }]
    const c = await f.pedir('cotizarHallazgo', { id: uuid(515), entrada: { lineas } })
    expect(c).toMatchObject(importesDe(lineas, !!c.cubierto))
  })
})
