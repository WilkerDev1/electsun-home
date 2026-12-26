import { beforeAll, describe, expect, it } from 'vitest'
import { POR_ADOPTAR, RUTAS, type Api, type NombreRuta } from '@electsun/contratos'
import { campos, PLANTILLA } from '@electsun/contratos/visita'
import { fuenteDemo } from '../src/datos/demo/fuenteDemo.ts'
import { SEMILLAS, uuid } from '../src/datos/demo/semillas.ts'
import type { Fuente, Peticion } from '../src/datos/fuente.ts'

// Cada respuesta de la demostración se valida con el mismo esquema que la API: lo que se diseña con ella funciona con el servidor.
let f: Fuente
const probadas = new Set<NombreRuta>()
async function pedir<N extends NombreRuta>(n: N, p: Peticion<N> = {}) {
  probadas.add(n)
  const r = await f.pedir(n, p), v = (RUTAS[n].salida as { safeParse: (x: unknown) => { success: boolean; error?: { message: string } } }).safeParse(r)
  if (!v.success) throw new Error(`${n}: ${v.error!.message.slice(0, 600)}`)
  return r
}
const entrar = (rol: Api.Rol) => pedir('entrarDemo', { entrada: { rol } })
beforeAll(() => { f = fuenteDemo({ espera: 0 }) })

describe('la demostración cumple el contrato', () => {
  it('sesión y lista de cada rol', async () => {
    await entrar('cliente'); expect((await pedir('sistemas')).every((s) => s.cliente === null)).toBe(true)
    await entrar('tecnico'); expect((await pedir('sistemas')).length).toBeGreaterThan(3)
    expect((await pedir('yo')).rol).toBe('tecnico')
    await pedir('soporte')
    const { enlace } = await pedir('crearAcceso', { id: SEMILLAS[0]!.sistema.id })
    await expect(f.pedir('usarAcceso', { entrada: { codigo: 'otro', clave: 'clave-de-prueba' } })).rejects.toMatchObject({ estado: 410 })
    expect((await pedir('usarAcceso', { entrada: { codigo: new URL(enlace).searchParams.get('c')!, clave: 'clave-de-prueba' } })).usuario.rol).toBe('cliente')
    await expect(f.pedir('entrar', { entrada: { correo: 'a@example.com', clave: 'x' } })).rejects.toThrow()
  })
  it('todo lo que se lee de cada sistema', async () => {
    await entrar('administrador') // los precios no son para el técnico
    await Promise.all(SEMILLAS.map(async ({ sistema: { id } }) => {
      await Promise.all([pedir('sistema', { id }), pedir('ahora', { id }), pedir('salud', { id }), pedir('alertas', { id }), pedir('visitas', { id }), pedir('cotizaciones', { id }), pedir('facturas', { id }), pedir('solicitudes', { id }), pedir('emulador', { id }), ...(['dia', 'semana', 'mes', 'anio'] as const).map((periodo) => pedir('historia', { id, consulta: { periodo } }))])
    }))
  }, 20_000)
  it('una visita de principio a fin, sin duplicar lo que se manda dos veces', async () => {
    await entrar('tecnico')
    const pend = await pedir('pendientes'), id = pend.find((v) => v.estado === 'programada')!.id, v = await pedir('empezarVisita', { id })
    expect(v.contacto).not.toBeNull()
    await expect(pedir('enviarVisita', { id })).rejects.toMatchObject({ codigo: 'incompleta' })
    const s = await pedir('sistema', { id: v.sistemaId }), hs = campos(PLANTILLA, { tipo: s.tipo, string: s.strings, bateria: s.equipos.filter((q) => q.tipo === 'bateria').map((q) => ({ id: q.id, nombre: q.modelo })) })
    const respuestas = Object.fromEntries(hs.filter((h) => h.campo.tipo !== 'foto').map((h) => [h.clave, h.campo.tipo === 'si_no' ? true : h.campo.tipo === 'opcion' ? h.campo.opciones![0]!.valor : h.campo.tipo === 'texto' ? 'Bien' : h.campo.min !== undefined && h.campo.max !== undefined ? (h.campo.min + h.campo.max) / 2 : 5]))
    await pedir('responder', { id, entrada: { respuestas } })
    for (const h of hs.filter((x) => x.campo.tipo === 'foto')) {
      const n = { uri: 'blob:x', tipo: 'antes' as const, rotulo: h.etiqueta, campo: h.clave, clienteId: crypto.randomUUID() }, a = await f.subirFoto(id, n), b = await f.subirFoto(id, n)
      expect(RUTAS.subirFoto.salida.parse(a)).toEqual(b)
    }
    probadas.add('subirFoto')
    const h = { tipo: 'mejora', severidad: 'baja', titulo: 'Una mejora', descripcion: '', clienteId: crypto.randomUUID() } as const
    expect((await pedir('anotarHallazgo', { id, entrada: h })).id).toBe((await pedir('anotarHallazgo', { id, entrada: h })).id)
    await pedir('guardarCambios', { id, entrada: [{ accion: 'retirado', equipoId: s.equipos[0]!.id, catalogoId: null }] })
    const de = await pedir('visita', { id }), extra = await f.subirFoto(id, { uri: 'blob:y', tipo: 'otro', rotulo: 'x', campo: 'x', clienteId: crypto.randomUUID() })
    await pedir('borrarFoto', { id: extra.id })
    expect((await pedir('visita', { id })).fotos).toHaveLength(de.fotos.length)
    expect(de.avance).toBe(1)
    expect((await pedir('enviarVisita', { id })).estado).toBe('pendiente_validacion')
    await entrar('administrador')
    const hid = de.hallazgos[0]!.id
    await pedir('coberturaHallazgo', { id: hid }); await pedir('cotizarHallazgo', { id: hid, entrada: { lineas: [{ concepto: 'x', cantidad: 2, precio: 100 }] } })
    expect((await pedir('cerrarVisita', { id, entrada: { resumen: 'Listo', salud: 90, motivo: null } })).estado).toBe('cerrada')
  }, 20_000)
  it('servicios, vinculación, escaneo, averías, alta y emulador', async () => {
    const id = SEMILLAS[0]!.sistema.id, sin = uuid(106), cat = await pedir('catalogo', { consulta: { tipo: 'inverter' } })
    expect((await pedir('catalogo', { consulta: { q: 'zzzz' } }))).toHaveLength(0)
    await pedir('solicitar', { id, entrada: { tipo: 'problema' } })
    await entrar('cliente'); await pedir('responderCotizacion', { id: uuid(8001), entrada: { acepta: true } }); await entrar('administrador')
    await pedir('cambiarEscena', { id, entrada: { escena: 'villa' } })
    expect((await pedir('marcarAveria', { id, entrada: { averiado: true, motivo: 'Prueba' } })).averiado?.motivo).toBe('Prueba')
    expect((await pedir('salud', { id })).estado).toBe('averiado')
    const [l] = await pedir('linksCercanos')
    await expect(pedir('vincular', { id: sin, entrada: { linkId: l!.linkId, codigo: '000000', metodo: 'wifi' } })).rejects.toThrow()
    await pedir('vincular', { id: sin, entrada: { linkId: l!.linkId, codigo: '123456', metodo: 'wifi' } })
    expect(await pedir('ahora', { id: sin })).not.toBeNull()
    const e = await pedir('escanear', { id }); await new Promise((r) => setTimeout(r, 2600))
    expect((await pedir('escaneo', { id: e.id })).estado).toBe('listo')
    await pedir('aplicarEscaneo', { id: e.id, entrada: { campos: ['Serie del inversor'] } })
    await pedir('desvincular', { id: sin }); await pedir('ajustarEmulador', { id, entrada: { nubes: 0.8 } })
    const alta = { cliente: { nombre: 'Prueba', correo: null, telefono: null }, nombre: 'Casa de prueba', tipo: 'inyeccion' as const, sector: 'Naco', latitud: 18.5, longitud: -69.9, equipos: [{ catalogoId: cat[0]!.id, cantidad: 1 }], direccion: 'Calle inventada 1', contrato: { nombre: 'Plan de prueba', vence: '2027-01-01', cubreMantenimiento: true } }
    await pedir('revisarSistema', { entrada: alta })
    const { sistema } = await pedir('crearSistema', { entrada: alta })
    expect((await pedir('sistema', { id: sistema.id })).contrato).toEqual(alta.contrato)
    // La dirección del alta es la que ve quien va a la visita.
    const nueva = await pedir('crearVisita', { id: sistema.id, entrada: { tipo: 'puesta_en_marcha', programada: new Date().toISOString() } })
    expect((await pedir('visita', { id: nueva.id })).contacto?.direccion).toBe(alta.direccion)
    await pedir('salir')
  }, 30_000)
  it('no queda ninguna ruta sin cubrir', () => { probadas.add('entrar'); expect(Object.keys(RUTAS).filter((r) => !probadas.has(r as NombreRuta) && !POR_ADOPTAR.some((x) => x === r))).toEqual([]) })
})
