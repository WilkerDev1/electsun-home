/** Auditoría interna 2: C1, I7, I8, m3 y m9 en la capa de datos. La cola está en `cola.test.ts`. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Api } from '@electsun/contratos'
import { fuenteApi } from '../src/datos/api.ts'
import { borradorDe } from '../src/datos/borrador.ts'
import { crearCola, type Rechazo } from '../src/datos/cola.ts'
import { borrarCopias, escribir, guardarCopia, leerCopia, purgarCopias } from '../src/datos/copias.ts'
import { fuenteDemo } from '../src/datos/demo/fuenteDemo.ts'
import { uuid } from '../src/datos/demo/semillas.ts'
import { correoAjeno, ErrorDatos, type Fuente } from '../src/datos/fuente.ts'
import { abrirSesion, cerrarPendientes, dejarSesion, recuperarSesion, reentrar, soltarSesion, type Partes } from '../src/datos/sesion.ts'

// El almacenamiento del teléfono, con un tope como el de verdad.
const tel = vi.hoisted(() => ({ m: new Map<string, string>(), tope: Infinity }))
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => tel.m.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      if ([...tel.m].reduce((a, [x, y]) => a + (x === k ? 0 : y.length), v.length) > tel.tope) throw new Error('QuotaExceededError')
      tel.m.set(k, v)
    },
    removeItem: async (k: string) => { tel.m.delete(k) },
    getAllKeys: async () => [...tel.m.keys()],
  },
}))
const http = vi.hoisted(() => ({ pedidos: [] as { url: string; init: RequestInit }[], antes: () => {} }))
vi.mock('expo/fetch', () => ({
  fetch: async (url: string, init: RequestInit) => {
    http.pedidos.push({ url, init }); http.antes()
    return new Response(JSON.stringify({ codigo: 'sin_sesion', mensaje: 'Inicia sesión.' }), { status: 401 })
  },
}))
beforeEach(() => { tel.m.clear(); tel.tope = Infinity; http.pedidos.length = 0; http.antes = () => {} })

const persona = (rol: Api.Rol, n: number): Api.Sesion => ({ token: `t-${n}`, vence: '2027-01-01T00:00:00Z', usuario: { id: uuid(n), nombre: `Persona ${n}`, correo: `p${n}@example.com`, rol } })
const ana = persona('tecnico', 1), beto = persona('tecnico', 2)
const sinRed = () => new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.')

function telefono() {
  let token: string | null = null, red = true
  const muertas = new Set<string>(), cerradas: string[] = [], enviadas: string[] = [], quienes = new Map([ana, beto].map((s) => [s.token, s.usuario]))
  const fuente = {
    ponerToken: (t: string | null) => { token = t }, alVencer() {},
    cerrarSesion: async (t: string) => { if (!red) throw sinRed(); cerradas.push(t) },
    pedir: async (nombre: string, p: { entrada?: { correo: string; clave: string } } = {}) => {
      if (!red) throw sinRed()
      if (nombre === 'entrar') {
        const s = [ana, beto].find((x) => x.usuario.correo === p.entrada!.correo)
        if (!s || p.entrada!.clave !== 'buena') throw new ErrorDatos(401, 'credenciales', 'Correo o clave incorrectos.')
        return { ...s, token: `${s.token}-nueva` }
      }
      if (!token || muertas.has(token)) throw new ErrorDatos(401, 'sin_sesion', 'Inicia sesión.')
      return quienes.get(token)
    },
  } as unknown as Fuente
  const nuevaCola = () => crearCola({
    enviar: async (x) => {
      if (!red) throw sinRed()
      if (!token || muertas.has(token)) throw new ErrorDatos(401, 'sin_sesion', 'Inicia sesión.')
      enviadas.push(`${x.tipo} ${token}`)
    },
    guardar: async ({ pendientes, rechazos }) => { await escribir('electsun.cola', JSON.stringify(pendientes)); await escribir('electsun.rechazos', JSON.stringify(rechazos)) },
    leer: async () => ({ pendientes: JSON.parse(tel.m.get('electsun.cola') ?? '[]'), rechazos: JSON.parse(tel.m.get('electsun.rechazos') ?? '[]') as Rechazo[] }),
  })
  const partes: Partes = { fuente, cola: nuevaCola() }
  return { partes, nuevaCola, cerradas, enviadas, red: (x: boolean) => { red = x }, matar: (t: string) => muertas.add(t), token: () => token }
}
const responder = (p: Partes) => p.cola.agregar({ tipo: 'respuestas', visitaId: 'v', respuestas: { a: 1 } })
const copiar = async () => { await guardarCopia('electsun.visita.v', { contacto: 'Cliente Ejemplo' }); await guardarCopia('electsun.copia.sistema.s', { direccion: 'Calle de ejemplo' }) }
const hayCopias = () => [...tel.m.keys()].filter((k) => k.startsWith('electsun.visita.') || k.startsWith('electsun.copia.')).length

describe('I7: al salir no quedan datos de clientes', () => {
  it('borra las copias, guarda lo pendiente para su dueño y lo esconde de los demás', async () => {
    const m = telefono(); m.red(false)
    await abrirSesion(m.partes, ana); await copiar(); await responder(m.partes)
    await dejarSesion(m.partes)
    expect(hayCopias()).toBe(0)
    expect(JSON.parse(tel.m.get('electsun.cola')!)).toMatchObject([{ de: ana.usuario.id }])
    expect(tel.m.has('electsun.sesion') || tel.m.has('electsun.usuario')).toBe(false)
    await abrirSesion(m.partes, beto)
    expect(m.partes.cola.estado().pendientes).toEqual([])
    m.partes.cola.cerrar()
  })
  it('sin señal el cierre queda apuntado y se hace al volver la red', async () => {
    const m = telefono(); await abrirSesion(m.partes, ana); m.red(false)
    await dejarSesion(m.partes); await cerrarPendientes(m.partes.fuente)
    expect(m.cerradas).toEqual([]); expect(m.token()).toBeNull(); expect(JSON.parse(tel.m.get('electsun.porCerrar')!)).toEqual(['t-1'])
    m.red(true); await cerrarPendientes(m.partes.fuente)
    expect(m.cerradas).toEqual(['t-1']); expect(JSON.parse(tel.m.get('electsun.porCerrar')!)).toEqual([])
  })
  it('una sesión que el servidor ya no conoce se da por cerrada', async () => {
    tel.m.set('electsun.porCerrar', '["vieja"]')
    await cerrarPendientes({ cerrarSesion: async () => { throw new ErrorDatos(401, 'sin_sesion', 'Inicia sesión.') } })
    expect(tel.m.get('electsun.porCerrar')).toBe('[]')
  })
  it('tras vencer, quien entra distinto no hereda las copias; la misma persona las conserva', async () => {
    const m = telefono(); await abrirSesion(m.partes, ana); await copiar()
    await soltarSesion(m.partes); await abrirSesion(m.partes, ana)
    expect(hayCopias()).toBe(2)
    await soltarSesion(m.partes); await abrirSesion(m.partes, beto)
    expect(hayCopias()).toBe(0); m.partes.cola.cerrar()
  })
})

describe('C1: abrir la app con la sesión vencida', () => {
  it('con cosas por subir sigue dentro, sin mandar nada', async () => {
    const m = telefono(); await abrirSesion(m.partes, ana); m.red(false); await responder(m.partes)
    m.red(true); m.matar('t-1')
    const otra = { ...m.partes, cola: m.nuevaCola() }, r = await recuperarSesion(otra)
    expect(r).toMatchObject({ vencida: true, usuario: { id: ana.usuario.id } })
    expect(otra.cola.estado()).toMatchObject({ vencida: true })
    await otra.cola.vaciar()
    expect(otra.cola.estado().pendientes).toHaveLength(1); m.partes.cola.cerrar(); otra.cola.cerrar()
  })
  it('sin nada pendiente tampoco se echa a nadie: pide la clave antes de enseñar nada', async () => {
    const m = telefono(); await abrirSesion(m.partes, ana); m.matar('t-1')
    expect(await recuperarSesion({ ...m.partes, cola: m.nuevaCola() })).toMatchObject({ usuario: { id: ana.usuario.id }, vencida: true, bloqueada: true })
  })
  it('sin señal no se echa a nadie', async () => {
    const m = telefono(); await abrirSesion(m.partes, ana); m.red(false)
    expect(await recuperarSesion({ ...m.partes, cola: m.nuevaCola() })).toMatchObject({ vencida: false, usuario: { id: ana.usuario.id } })
  })
  it('la API avisa del 401 de la sesión en uso, y de ningún otro', async () => {
    const f = fuenteApi('/api'), vencio = vi.fn()
    f.alVencer(vencio); f.ponerToken('t-1')
    await expect(f.pedir('entrar', { entrada: { correo: 'a@example.com', clave: 'x' } })).rejects.toThrow()
    http.antes = () => f.ponerToken('t-2')
    await expect(f.pedir('yo')).rejects.toMatchObject({ estado: 401 })
    expect(vencio).not.toHaveBeenCalled()
    http.antes = () => {}
    await expect(f.pedir('yo')).rejects.toMatchObject({ estado: 401 })
    expect(vencio).toHaveBeenCalledTimes(1)
  })
  it('cerrar una sesión apuntada no toca la galleta de quien está', async () => {
    const f = fuenteApi('/api'); f.ponerToken('t-2')
    await expect(f.cerrarSesion('t-1')).rejects.toMatchObject({ estado: 401 })
    expect(http.pedidos[0]).toMatchObject({ url: '/api/sesion', init: { method: 'DELETE', credentials: 'omit', headers: { authorization: 'Bearer t-1' } } })
  })
})

describe('I17: con la clave se sigue donde se estaba', () => {
  const foto = (p: Partes) => p.cola.agregar({ tipo: 'foto', visitaId: 'v', foto: { uri: 'blob:1', tipo: 'antes', rotulo: 'Paneles', campo: 'a', clienteId: uuid(9) } })

  it('sesión cerrada en el servidor con fotos y respuestas: la clave mala no toca nada y con la buena llega todo', async () => {
    const m = telefono(); await abrirSesion(m.partes, ana); await copiar(); m.red(false)
    await responder(m.partes); await foto(m.partes)
    m.red(true); m.matar('t-1'); await m.partes.cola.vaciar()
    expect(m.partes.cola.estado()).toMatchObject({ vencida: true })
    await expect(reentrar(m.partes, ana.usuario.correo, 'mala')).rejects.toMatchObject({ estado: 401 })
    expect(m.partes.cola.estado().pendientes).toHaveLength(2)
    await reentrar(m.partes, ana.usuario.correo, 'buena')
    // Entrar ya pone la cola en marcha.
    await vi.waitFor(() => expect(m.enviadas).toEqual(['respuestas t-1-nueva', 'foto t-1-nueva']))
    expect(hayCopias()).toBe(2)
    m.partes.cola.cerrar()
  })
  it('«Salir» con fotos pendientes: al volver a entrar llegan todas', async () => {
    const m = telefono(); await abrirSesion(m.partes, ana); m.red(false)
    await responder(m.partes); await foto(m.partes)
    await dejarSesion(m.partes)
    expect(await m.partes.cola.fotosEnEspera()).toEqual(new Set([uuid(9)]))
    m.red(true); await m.partes.cola.vaciar()
    expect(m.enviadas).toEqual([])
    await abrirSesion(m.partes, ana)
    await vi.waitFor(() => expect(m.enviadas).toEqual(['respuestas t-1', 'foto t-1']))
    m.partes.cola.cerrar()
  })
  it('el vivo vuelve a oír cuando se entra de nuevo', async () => {
    vi.useFakeTimers()
    try {
      const f = fuenteApi('/api'), vencio = vi.fn()
      f.alVencer(vencio); f.ponerToken('t-1')
      const cortar = f.escuchar('s', () => {})
      await vi.advanceTimersByTimeAsync(5000)
      expect([http.pedidos.length, vencio.mock.calls.length]).toEqual([1, 1])
      f.ponerToken('t-2'); await vi.advanceTimersByTimeAsync(2500)
      expect(http.pedidos.at(-1)!.init.headers).toMatchObject({ authorization: 'Bearer t-2' })
      cortar()
    } finally { vi.useRealTimers() }
  })
})

describe('m3: las copias viejas se van y lo que importa cabe', () => {
  it('borra las de más de dos semanas y las rotas; las que no tenían fecha empiezan a contar', async () => {
    const ahora = Date.now(), dia = 86_400_000
    tel.m.set('electsun.visita.vieja', JSON.stringify({ guardada: ahora - 15 * dia, dato: 1 }))
    tel.m.set('electsun.visita.nueva', JSON.stringify({ guardada: ahora - dia, dato: 2 }))
    tel.m.set('electsun.copia.de-antes', '{"nombre":"x"}'); tel.m.set('electsun.copia.rota', '{'); tel.m.set('electsun.cola', '[]')
    await purgarCopias(ahora)
    expect([...tel.m.keys()].sort()).toEqual(['electsun.cola', 'electsun.copia.de-antes', 'electsun.visita.nueva'])
    expect(await leerCopia('electsun.copia.de-antes')).toEqual({ nombre: 'x' })
    await borrarCopias(); expect([...tel.m.keys()]).toEqual(['electsun.cola'])
  })
  it('si no cabe lo pendiente, se tiran copias empezando por la más vieja', async () => {
    tel.m.set('electsun.visita.vieja', JSON.stringify({ guardada: 1, dato: 'x'.repeat(100) }))
    tel.m.set('electsun.visita.nueva', JSON.stringify({ guardada: 2, dato: 'x'.repeat(100) }))
    tel.tope = 300
    await escribir('electsun.cola', 'y'.repeat(100))
    expect([...tel.m.keys()].sort()).toEqual(['electsun.cola', 'electsun.visita.nueva'])
    await expect(escribir('electsun.cola', 'y'.repeat(400))).rejects.toThrow(/Quota/)
  })
})

describe('m9: la demostración decide como el servidor', () => {
  const entrar = async (f: Fuente, rol: Api.Rol) => { await f.pedir('entrarDemo', { entrada: { rol } }) }
  it('cobertura: el contrato no paga golpes ni averías de equipo sin garantía; la garantía sí', async () => {
    const f = fuenteDemo({ espera: 0 }), id = uuid(101)
    await entrar(f, 'tecnico')
    const v = (await f.pedir('visitas', { id })).find((x) => x.estado === 'programada')!
    await f.pedir('empezarVisita', { id: v.id })
    const de = async (tipo: Api.Hallazgo['tipo']) => (await f.pedir('anotarHallazgo', { id: v.id, entrada: { tipo, severidad: 'media', titulo: tipo, descripcion: '', clienteId: crypto.randomUUID() } })).id
    const ids = { golpe: await de('danio_fisico'), mejora: await de('mejora'), inversor: await de('inversor'), averia: await de('averia') }
    await entrar(f, 'administrador')
    const c = async (h: string) => f.pedir('coberturaHallazgo', { id: h })
    expect(await c(ids.golpe)).toEqual({ cubierto: null, explicacion: 'Un daño físico no lo cubre contrato ni garantía.' })
    expect(await c(ids.mejora)).toMatchObject({ cubierto: null })
    expect(await c(ids.inversor)).toMatchObject({ cubierto: 'garantia', explicacion: expect.stringContaining('Decide el fabricante.') })
    expect(await c(ids.averia)).toMatchObject({ cubierto: 'contrato', explicacion: expect.stringMatching(/^Cubierto por /) })
  })
  it('el cliente ve lo cerrado y solo la próxima, sin abrir lo que no se publicó', async () => {
    const f = fuenteDemo({ espera: 0 }), id = uuid(101)
    await entrar(f, 'tecnico')
    await f.pedir('crearVisita', { id, entrada: { tipo: 'preventiva', programada: '2027-03-01T14:00:00.000Z' } })
    await entrar(f, 'cliente')
    const suyas = await f.pedir('visitas', { id }), abiertas = suyas.filter((v) => v.estado !== 'cerrada')
    expect(abiertas).toMatchObject([{ estado: 'programada', programada: '2027-01-14T14:00:00.000Z', salud: null, resumen: null, avance: 0, portada: null }])
    await expect(f.pedir('visita', { id: abiertas[0]!.id })).rejects.toMatchObject({ estado: 404 })
  })
  it('lo enviado sale de la agenda del técnico y queda en la de administración', async () => {
    const f = fuenteDemo({ espera: 0 })
    await entrar(f, 'tecnico')
    expect((await f.pedir('pendientes')).map((v) => v.estado)).not.toContain('pendiente_validacion')
    await entrar(f, 'administrador')
    expect((await f.pedir('pendientes')).map((v) => v.estado)).toContain('pendiente_validacion')
  })
})

describe('I8: el correo de un cliente ajeno', () => {
  it('es el único 409 que va junto al correo, con el mensaje del servidor', () => {
    expect(correoAjeno(new ErrorDatos(409, 'correo_con_cuenta', 'Ese correo ya tiene cuenta.'))).toBe('Ese correo ya tiene cuenta.')
    expect(correoAjeno(new ErrorDatos(409, 'otro', 'x'))).toBeNull(); expect(correoAjeno(new Error('x'))).toBeNull()
  })
})

describe('I7: el alta a medias es de quien la escribe', () => {
  it('otra cuenta ni la ve ni la pisa', async () => {
    await borradorDe('alta', 'ana').guardar({ cliente: 'Cliente Ejemplo' })
    expect(await borradorDe('alta', 'beto').leer()).toBeNull()
    await borradorDe('alta', 'beto').guardar({ cliente: 'Otra Persona' })
    await borradorDe('alta', 'beto').borrar()
    expect(await borradorDe('alta', 'ana').leer()).toEqual({ cliente: 'Cliente Ejemplo' })
  })
  it('el de una versión anterior, sin dueño, lo recoge quien esté', async () => {
    tel.m.set('electsun.alta', JSON.stringify({ paso: 2 }))
    expect(await borradorDe('alta', 'ana').leer()).toEqual({ paso: 2 })
    expect(tel.m.has('electsun.alta')).toBe(false)
    expect(await borradorDe('alta', 'beto').leer()).toBeNull()
  })
  it('si no cabe, lo dice en vez de callar', async () => {
    tel.tope = 10
    await expect(borradorDe('alta', 'ana').guardar({ nota: 'x'.repeat(50) })).rejects.toThrow()
  })
})
