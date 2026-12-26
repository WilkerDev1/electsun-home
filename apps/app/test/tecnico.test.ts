import { beforeAll, describe, expect, it } from 'vitest'
import { RUTAS, type Api, type NombreRuta } from '@electsun/contratos'
import { campos, PLANTILLA } from '@electsun/contratos/visita'
import { crearCola, type Pendiente } from '../src/datos/cola.ts'
import { fuenteDemo } from '../src/datos/demo/fuenteDemo.ts'
import { SEMILLAS, uuid } from '../src/datos/demo/semillas.ts'
import type { Fuente, Peticion } from '../src/datos/fuente.ts'
import { deNuevaLectura } from '../src/datos/lectura.ts'
import { garantiaAMedias, garantiasDe } from '../src/garantias.ts'
import { agendar, aMonto, BORRADOR_VACIO, coordenadas, delString, entradaDe, faltaEnBorrador, mpptCompartidos, paraLlevar, paraRevisar, pideMotivo, repartir, visitaDe, type Borrador } from '../src/pantallas/tecnico/logica.ts'
import { lecturas } from '../src/pantallas/tecnico/lecturas.ts'
import { unifilar } from '../src/pantallas/tecnico/unifilarDatos.ts'

let f: Fuente
beforeAll(() => { f = fuenteDemo({ espera: 0 }) })
const pedir = <N extends NombreRuta>(n: N, p: Peticion<N> = {}) => f.pedir(n, p)
const entrar = (rol: Api.Rol) => pedir('entrarDemo', { entrada: { rol } })

const resumen = (x: Partial<Api.VisitaResumen> & Pick<Api.VisitaResumen, 'id' | 'estado' | 'programada'>): Api.VisitaResumen => ({
  sistemaId: uuid(101), sistema: 'Casa', sector: 'Naco', tipo: 'preventiva', cerrada: null, tecnico: null, resumen: null, salud: null, portada: null, contacto: null, motivo: null, alertaId: null, solicitudId: null, hallazgoId: null, avance: 0, ...x,
})

describe('la agenda del día', () => {
  const dia = (iso: string) => iso.slice(0, 10)
  const a = agendar([
    resumen({ id: 'm', estado: 'programada', programada: '2026-12-28T10:00:00Z' }),
    resumen({ id: 'ayer', estado: 'programada', programada: '2026-12-25T10:00:00Z' }),
    resumen({ id: 'curso', estado: 'en_curso', programada: '2026-12-26T12:00:00Z' }),
    resumen({ id: 'hoy', estado: 'programada', programada: '2026-12-26T09:00:00Z' }),
    resumen({ id: 'enviada', estado: 'pendiente_validacion', programada: '2026-12-24T09:00:00Z' }),
    resumen({ id: 'no', estado: 'cancelada', programada: '2026-12-26T09:00:00Z' }),
  ], '2026-12-26', dia)
  it('separa lo que espera validación, lo empezado, hoy, lo atrasado y lo que viene', () => {
    expect([a.validar, a.aMedias, a.hoy, a.atrasadas].map((g) => g.map((v) => v.id))).toEqual([['enviada'], ['curso'], ['hoy'], ['ayer']])
    expect(a.proximas).toEqual([{ dia: '2026-12-28', visitas: [expect.objectContaining({ id: 'm' })] }])
  })
  it('lo que hay que llevar en el teléfono es lo empezado, lo atrasado y lo de hoy', () => expect(paraLlevar(a).map((v) => v.id)).toEqual(['curso', 'ayer', 'hoy']))
  it('una alerta con visita se abre, no se duplica; una visita cancelada no cuenta', () => {
    const l = [resumen({ id: 'x', estado: 'cancelada', programada: '', alertaId: 'a1' }), resumen({ id: 'y', estado: 'programada', programada: '', alertaId: 'a2' })]
    expect(visitaDe(l, { alertaId: 'a1' })).toBeUndefined()
    expect(visitaDe(l, { alertaId: 'a2' })?.id).toBe('y')
    expect(visitaDe(l, {})).toBeUndefined()
  })
})

describe('lo que el inversor ya sabe', () => {
  const s = SEMILLAS[0]!.sistema
  const huecos = campos(PLANTILLA, { tipo: s.tipo, string: s.strings.map((q) => ({ id: q.id, nombre: q.nombre })), bateria: [] })
  const lectura = (valores: Api.Lectura['valores'], antigua = false): Api.Lectura => ({ ts: new Date().toISOString(), origen: 'emulado', valores, fallidas: [], antigua })
  const marcas = (strings: typeof s.strings, l: Api.Lectura) => huecos.flatMap((h) => { const v = delString(h, strings, l); return v === null ? [] : [[h.campo.id, v]] })
  it('marca como leídas la corriente y la tensión de cada string desde su MPPT, y nada que no haya llegado', () => {
    expect(marcas(s.strings, lectura({ 'pv.potencia': 3000, 'pv.1.corriente': 8.125, 'pv.1.tension': 312.44 }))).toEqual([['string_corriente', 8.13], ['string_voltaje', 312.44]])
  })
  it('de noche un cero no dice nada del string', () => {
    expect(marcas(s.strings, lectura({ 'pv.potencia': 0, 'pv.1.corriente': 0, 'pv.1.tension': 0 }))).toEqual([])
  })
  it('con dos strings en un MPPT se sabe la tensión de cada uno, pero no su corriente', () => {
    const dos = s.strings.map((q) => ({ ...q, mppt: 1 }))
    expect(new Set(marcas(dos, lectura({ 'pv.potencia': 3000, 'pv.1.corriente': 8, 'pv.1.tension': 300 })).map(([id]) => id))).toEqual(new Set(['string_voltaje']))
    expect(mpptCompartidos(dos)).toEqual([{ mppt: 1, nombres: dos.map((q) => q.nombre) }])
    expect(mpptCompartidos(s.strings)).toEqual([])
  })
})

describe('las lecturas de la ficha y el unifilar', () => {
  const hibrido = SEMILLAS[0]!.sistema, inyeccion = SEMILLAS[1]!.sistema, aislado = SEMILLAS[2]!.sistema
  const de = (s: typeof hibrido, v: Api.Lectura['valores'] = {}) => lecturas(s, { ts: '', origen: 'emulado', valores: v, fallidas: [], antigua: false })
  it('cada tipo de sistema enseña sus partes', () => {
    expect(de(inyeccion).map((b) => b.titulo)).not.toContain('Batería')
    expect(de(aislado).map((b) => b.titulo)).not.toContain('La calle')
    expect(de(hibrido).map((b) => b.titulo)).toEqual(expect.arrayContaining(['Paneles', 'Batería', 'La calle', 'La casa', 'Inversor']))
  })
  it('lo que no se leyó es ausente, nunca cero', () => {
    const filas = de(hibrido, { 'bateria.soc': 0 }).flatMap((b) => b.filas)
    expect(filas.find((x) => x.clave === 'bateria.soc')?.valor).toBe('0%')
    expect(filas.find((x) => x.clave === 'bateria.soh')?.valor).toBeNull()
    expect(filas.find((x) => x.clave === 'pv.1.corriente')?.valor).toBeNull()
  })
  it('los códigos del inversor se señalan', () => {
    const codigos = de(hibrido, { 'falla.1': 'E08', 'alarma.2': 0 }).find((b) => b.parte === 'codigos')!
    expect(codigos.filas).toEqual([{ clave: 'falla.1', etiqueta: 'Falla', valor: 'E08', nivel: 'critica' }])
  })
  it('sin lectura, el unifilar no inventa cifras ni mueve cables', () => {
    const u = unifilar(hibrido, null, [])
    expect([...u.arriba, u.inversor, ...u.abajo].every((q) => q.principal.startsWith('—') && q.flujo === null)).toBe(true)
    expect(unifilar(inyeccion, null, []).abajo.map((q) => q.parte)).toEqual(['casa', 'calle'])
    expect(unifilar(aislado, null, []).abajo.map((q) => q.parte)).toEqual(['bateria', 'casa'])
  })
})

describe('el perfil de un cliente nuevo', () => {
  const b: Borrador = {
    ...BORRADOR_VACIO, cliente: { nombre: 'Lucía Prueba', correo: '', telefono: '' }, nombre: 'Casa', tipo: 'inyeccion', sector: 'Naco', ubicacion: '18.48, -69.93',
    panel: { catalogoId: 'p', cantidad: 11 }, inversor: { catalogoId: 'i', cantidad: 1, serie: ' ' }, bateria: { catalogoId: 'b', cantidad: 1, serie: '' }, strings: repartir(11, 2),
  }
  it('lee coordenadas sueltas o de un enlace de mapas', () => {
    expect(coordenadas('18.4861, -69.9312')).toEqual({ latitud: 18.4861, longitud: -69.9312 })
    expect(coordenadas('https://www.google.com/maps/@18.47,-69.91,17z')).toEqual({ latitud: 18.47, longitud: -69.91 })
    expect(coordenadas('Calle 3, número 5')).toBeNull()
    expect(coordenadas('95, 10')).toBeNull()
  })
  it('reparte los paneles en strings parejos', () => {
    expect(repartir(11, 2).map((s) => [s.mppt, s.enSerie])).toEqual([[1, 6], [2, 5]])
    expect(repartir(1, 3)).toHaveLength(1)
  })
  it('dice qué falta por paso y no crea nada a medias', () => {
    expect(faltaEnBorrador(BORRADOR_VACIO).map((x) => x.campo)).toEqual(['cliente', 'nombre', 'tipo', 'sector', 'ubicacion', 'inversor', 'panel'])
    expect(entradaDe(BORRADOR_VACIO)).toBeNull()
    expect(paraRevisar(BORRADOR_VACIO)).toBeNull()
  })
  it('lo que se guarda cumple el contrato y un sistema de inyección no lleva batería', () => {
    const x = entradaDe(b)!
    expect((RUTAS.crearSistema.entrada as { safeParse: (v: unknown) => { success: boolean } }).safeParse(x).success).toBe(true)
    expect(x.equipos.map((q) => q.catalogoId)).toEqual(['p', 'i'])
    expect(x.equipos[1]!.serie).toBeNull()
    expect(x.cliente.correo).toBeNull()
  })
})

describe('las garantías escritas a mano', () => {
  const g = { id: '1', concepto: ' Producto ', vence: '2031-03-14', condiciones: ' ' }, vacia = { id: '2', concepto: '', vence: null, condiciones: '' }
  it('no son obligatorias, una fila vacía no viaja y una a medias se termina o se quita', () => {
    expect(garantiasDe([g, vacia])).toEqual([{ concepto: 'Producto', vence: '2031-03-14', condiciones: null }])
    expect(garantiaAMedias([g, vacia])).toBe(false)
    expect(garantiaAMedias([{ ...g, vence: null }])).toBe(true)
  })
})

describe('validación y dinero', () => {
  it('cambiar la salud calculada pide motivo', () => { expect(pideMotivo(90, 90)).toBe(false); expect(pideMotivo(90, 85)).toBe(true); expect(pideMotivo(null, 85)).toBe(true); expect(pideMotivo(null, null)).toBe(false) })
  it('el monto se entiende con o sin comas, y lo raro no se adivina', () => { expect(aMonto('12,500')).toBe(12500); expect(aMonto('950.50')).toBe(950.5); expect(aMonto('RD$ 100')).toBeNull(); expect(aMonto('')).toBeNull() })
})

describe('sin señal', () => {
  it('de los cambios de equipo solo sale la última lista', async () => {
    const enviados: Pendiente[] = []
    let hayRed = false
    const cola = crearCola({ enviar: async (p) => { if (!hayRed) throw new Error('red'); enviados.push(p) }, guardar: async () => {}, leer: async () => ({ pendientes: [], rechazos: [] }) })
    cola.sesion('yo')
    const cambio = (nota: string): Api.CambioEquipo => ({ accion: 'retirado', equipoId: uuid(1), catalogoId: null, cantidad: 1, serie: null, nota, descripcion: nota })
    await cola.agregar({ tipo: 'cambios', visitaId: 'v', cambios: [cambio('uno')] })
    await cola.agregar({ tipo: 'cambios', visitaId: 'v', cambios: [cambio('uno'), cambio('dos')] })
    hayRed = true; await cola.vaciar(); cola.cerrar()
    expect(enviados).toHaveLength(1)
    expect(enviados[0]).toMatchObject({ tipo: 'cambios', cambios: [{ nota: 'uno' }, { nota: 'dos' }] })
  })
})

/** El dinero de Electsun: líneas, subtotales, ITBIS y totales. `tarifaKwh` y `ahorroEstimado` llegan del servidor y la app no se los enseña. */
const DINERO = new Set(['precio', 'subtotal', 'impuesto', 'total', 'lineas', 'moneda', 'monto'])
function conDinero(x: unknown, ruta = ''): string[] {
  if (typeof x === 'string') return /RD\$\s?\d|US\$\s?\d/.test(x) && !/Calculado a/.test(x) ? [`${ruta}: ${x}`] : []
  if (!x || typeof x !== 'object') return []
  return Object.entries(x).flatMap(([k, v]) => [...(DINERO.has(k) ? [`${ruta}.${k}`] : []), ...conDinero(v, `${ruta}.${k}`)])
}

describe('el técnico nunca recibe precios', () => {
  it('las rutas con precios le responden que no', async () => {
    await entrar('tecnico')
    for (const [n, p] of [['cotizaciones', { id: uuid(101) }], ['facturas', { id: uuid(101) }], ['cotizarHallazgo', { id: uuid(515), entrada: { lineas: [{ concepto: 'x', cantidad: 1, precio: 1 }] } }], ['cerrarVisita', { id: uuid(593), entrada: { resumen: 'x', salud: 1, motivo: 'x' } }]] as const)
      await expect(pedir(n, p as never)).rejects.toMatchObject({ estado: 403 })
    for (const n of ['cotizaciones', 'facturas'] as const) expect(RUTAS[n].roles).not.toContain('tecnico')
  })
  it('y en nada de lo que sí puede pedir viene dinero', async () => {
    await entrar('tecnico')
    const todo: [string, unknown][] = [['pendientes', await pedir('pendientes')], ['sistemas', await pedir('sistemas')], ['catalogo', await pedir('catalogo')]]
    for (const { sistema: { id } } of SEMILLAS) {
      for (const n of ['sistema', 'ahora', 'salud', 'alertas', 'solicitudes'] as const) todo.push([n, await pedir(n, { id })])
      const visitas = await pedir('visitas', { id })
      todo.push(['visitas', visitas])
      for (const v of visitas) {
        const entera = await pedir('visita', { id: v.id })
        todo.push(['visita', entera])
        for (const h of entera.hallazgos) todo.push(['cobertura', await pedir('coberturaHallazgo', { id: h.id })])
      }
    }
    expect(todo.flatMap(([n, x]) => conDinero(x, n))).toEqual([])
  }, 30_000)
})

describe('lo que la API hace sola, la demostración también', () => {
  const nueva = async (rol: Api.Rol) => { const g = fuenteDemo({ espera: 0 }); await g.pedir('entrarDemo', { entrada: { rol } }); return g }
  it('los cambios de equipo pasan a la ficha al cerrar la visita, no antes', async () => {
    const g = await nueva('administrador'), v = await g.pedir('visita', { id: uuid(591) })
    const sistema = () => g.pedir('sistema', { id: v.sistemaId })
    const inversor = (await sistema()).equipos.find((q) => q.tipo === 'inversor')!
    await g.pedir('guardarCambios', { id: v.id, entrada: [{ accion: 'retirado', equipoId: inversor.id, catalogoId: null, cantidad: inversor.cantidad }] })
    expect((await sistema()).equipos.map((q) => q.id)).toContain(inversor.id)
    await g.pedir('cerrarVisita', { id: v.id, entrada: { resumen: 'Se retiró el inversor.', salud: 60, motivo: 'Prueba' } })
    expect((await sistema()).equipos.map((q) => q.id)).not.toContain(inversor.id)
  })
  it('aceptar una cotización deja la reparación en la agenda; rechazarla reabre el hallazgo', async () => {
    const g = await nueva('administrador')
    const cotizar = (h: number) => g.pedir('cotizarHallazgo', { id: uuid(h), entrada: { moneda: 'DOP', lineas: [{ concepto: 'Cambio', cantidad: 1, precio: 100 }] } })
    const si = await cotizar(515), no = await cotizar(525)
    await g.pedir('entrarDemo', { entrada: { rol: 'cliente' } })
    await g.pedir('responderCotizacion', { id: si.id, entrada: { acepta: true } })
    await g.pedir('responderCotizacion', { id: no.id, entrada: { acepta: false } })
    await g.pedir('entrarDemo', { entrada: { rol: 'tecnico' } })
    const agenda = await g.pedir('pendientes')
    expect(agenda.filter((v) => v.hallazgoId === uuid(515))).toEqual([expect.objectContaining({ tipo: 'correctiva', estado: 'programada', motivo: si.motivo })])
    expect(agenda.some((v) => v.hallazgoId === uuid(525))).toBe(false)
    expect((await g.pedir('visita', { id: no.visitaId! })).hallazgos.find((h) => h.id === uuid(525))?.estado).toBe('abierto')
  })
  it('al empezar escribe lo que el inversor sabe, sin ceros de noche', async () => {
    const g = await nueva('tecnico')
    const agenda = await g.pedir('pendientes'), programada = agenda.find((v) => v.estado === 'programada')!
    const v = await g.pedir('empezarVisita', { id: programada.id })
    const porString = Object.entries(v.respuestas).filter(([k]) => k.includes('string_'))
    if (Number(v.lecturaInversor?.valores['pv.potencia']) > 50) expect(porString.every(([, n]) => Number(n) > 0)).toBe(true)
    else expect(porString).toEqual([])
  })
  it('lo enviado lo corrige solo el administrador, y la propuesta lo sigue', async () => {
    const g = await nueva('administrador'), id = uuid(593)
    const antes = await g.pedir('visita', { id })
    expect(antes.propuesta?.salud).toBe(antes.salud)
    const despues = await g.pedir('responder', { id, entrada: { respuestas: { resumen_cliente: 'Texto corregido.' } } })
    expect(despues.estado).toBe('pendiente_validacion')
    expect(despues.propuesta?.resumen).toBe('Texto corregido.')
    await g.pedir('entrarDemo', { entrada: { rol: 'tecnico' } })
    await expect(g.pedir('responder', { id, entrada: { respuestas: { resumen_cliente: 'Otro' } } })).rejects.toThrow()
  })
  it('las garantías de lo que entra quedan en la ficha al cerrar', async () => {
    const g = await nueva('administrador'), v = await g.pedir('visita', { id: uuid(591) })
    const catalogo = await g.pedir('catalogo'), bateria = catalogo.find((x) => x.type === 'battery')!
    await g.pedir('guardarCambios', { id: v.id, entrada: [{ accion: 'agregado', equipoId: null, catalogoId: bateria.id, cantidad: 1, serie: null, nota: null, garantias: [{ concepto: 'Producto', vence: '2036-01-01', condiciones: null }] }] })
    await g.pedir('cerrarVisita', { id: v.id, entrada: { resumen: 'Se agregó una batería.', salud: 90, motivo: 'Prueba' } })
    expect((await g.pedir('sistema', { id: v.sistemaId })).equipos.at(-1)!.garantias).toEqual([{ concepto: 'Producto', vence: '2036-01-01', condiciones: null, estado: 'vigente' }])
  })
})

describe('volver a leer el inversor durante la visita', () => {
  const s = SEMILLAS[0]!.sistema, uno = s.strings[0]!.id
  const huecos = campos(PLANTILLA, { tipo: s.tipo, string: s.strings.map((q) => ({ id: q.id, nombre: q.nombre })), bateria: [{ id: uuid(9), nombre: 'Batería' }] })
  const lectura = (valores: Api.Lectura['valores']): Api.Lectura => ({ ts: new Date().toISOString(), origen: 'emulado', valores, fallidas: [], antigua: false })
  const deNoche = lectura({ 'pv.potencia': 0, 'pv.1.corriente': 0, 'bateria.soc': 40 })
  const deDia = lectura({ 'pv.potencia': 3000, 'pv.1.corriente': 8, 'bateria.soc': 90 })
  const cambia = (r: Record<string, Api.Respuesta>, nueva = deDia, baterias = 1) => deNuevaLectura(huecos, r, [deNoche], nueva, { strings: s.strings, baterias })
  const corriente = `string_corriente#${uno}`, carga = `soc#${uuid(9)}`

  it('escribe lo que faltaba y lo que se dijo que no se pudo medir', () => {
    expect(cambia({})).toMatchObject({ [corriente]: 8, [carga]: 90 })
    expect(cambia({ [corriente]: { noMedido: 'Era de noche' } })).toMatchObject({ [corriente]: 8 })
  })
  it('actualiza lo que puso la lectura anterior y no pisa lo medido a mano', () => {
    expect(cambia({ [carga]: 40 })).toMatchObject({ [carga]: 90 })
    const a = cambia({ [carga]: 55, [corriente]: 7.4 })
    expect(a).not.toHaveProperty([carga]); expect(a).not.toHaveProperty([corriente])
  })
  it('de noche no escribe ceros en los strings, ni con varias baterías dice cuál es cuál', () => {
    expect(cambia({}, deNoche)).not.toHaveProperty([corriente])
    expect(cambia({}, deDia, 2)).not.toHaveProperty([carga])
  })
})
