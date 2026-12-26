import { describe, expect, it, vi } from 'vitest'
import { claseDeFallo, conPendientes, crearCola, type Correo, type EnDisco, type Pendiente } from '../src/fuentes/real/cola.ts'
import { ErrorDatos } from '../src/fuentes/real/fuente.ts'
import type { Api } from '@electsun/contratos'

const r = (respuestas: Record<string, Api.Respuesta>, visitaId = 'v') => ({ tipo: 'respuestas' as const, visitaId, respuestas })
const foto = (clienteId: string) => ({ tipo: 'foto' as const, visitaId: 'v', foto: { uri: 'blob:x', tipo: 'antes' as const, rotulo: 'Paneles', campo: 'antes_paneles', clienteId } })
const hallazgo = { tipo: 'hallazgo' as const, visitaId: 'v', hallazgo: { tipo: 'averia' as const, severidad: 'alta' as const, titulo: 'x', descripcion: '', clienteId: 'h' } }
const sinRed = () => new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.')
const sinSesion = () => new ErrorDatos(401, 'sin_sesion', 'Inicia sesión.')

/** Un servidor de mentira: sabe quién está conectado, y no acepta campos que la visita no tiene. */
function montar(disco: EnDisco = { pendientes: [], rechazos: [] }) {
  let red = true, quien: string | null = 'ana', lleno = false
  const llegados: { por: string; que: Pendiente }[] = []
  const c: Correo = {
    enviar: async (p) => {
      await Promise.resolve()
      if (!red) throw sinRed()
      if (!quien) throw sinSesion()
      if (p.tipo === 'hallazgo') throw new ErrorDatos(403, 'sin_permiso', 'No vale.')
      if (p.tipo === 'respuestas') { const mala = Object.keys(p.respuestas).find((k) => k.startsWith('no-existe')); if (mala) throw new ErrorDatos(400, 'campo_desconocido', `La visita no tiene el campo ${mala}.`) }
      if (p.tipo === 'campo') { if (Object.keys(p.datos).some((k) => k.startsWith('mala'))) throw new ErrorDatos(400, 'datos_invalidos', 'Eso no vale.'); if (JSON.stringify(p.datos).length > 300) throw new ErrorDatos(413, 'no_cabe', 'No cabe.') }
      llegados.push({ por: quien, que: p })
    },
    guardar: async (d) => { if (lleno) throw new Error('QuotaExceededError'); disco = structuredClone(d) },
    leer: async () => structuredClone(disco),
  }
  const cola = crearCola(c)
  return {
    cola, llegados, disco: () => disco, red: (x: boolean) => { red = x }, servidor: (x: string | null) => { quien = x }, lleno: (x: boolean) => { lleno = x },
    respuestas: () => llegados.flatMap((x) => (x.que.tipo === 'respuestas' ? Object.keys(x.que.respuestas).map((k) => `${x.por}:${k}`) : [])),
  }
}
const quieto = async (m: ReturnType<typeof montar>) => { await vi.waitFor(() => { if (m.cola.estado().enviando) throw new Error('sigue') }) }

describe('guardado sin internet', () => {
  it('sin red queda guardado en el teléfono y sale entero al volver', async () => {
    const m = montar(); m.cola.sesion('ana'); m.red(false)
    await m.cola.agregar(r({ a: 1 })); await m.cola.agregar(r({ a: 2, b: true })); await m.cola.agregar(foto('f1')); await quieto(m)
    expect(m.cola.estado().sinInternet).toBe(true); expect(m.disco().pendientes).toHaveLength(m.cola.estado().pendientes.length); expect(m.llegados).toEqual([])
    m.red(true); await m.cola.vaciar(); await quieto(m)
    expect(m.disco().pendientes).toEqual([]); expect(Object.assign({}, ...m.llegados.flatMap((x) => (x.que.tipo === 'respuestas' ? [x.que.respuestas] : [])))).toEqual({ a: 2, b: true }); m.cola.cerrar()
  })
  it('recupera lo que quedó de otro día, y lo que no tenía dueño es de quien estaba', async () => {
    const m = montar({ pendientes: [r({ a: 1 })], rechazos: [] }); m.cola.sesion('ana')
    await vi.waitFor(() => expect(m.respuestas()).toEqual(['ana:a'])); m.cola.cerrar()
  })
  it('nada nuevo pisa lo que quedó antes de haberlo leído', async () => {
    const m = montar({ pendientes: [{ ...r({ vieja: 1 }), de: 'ana' }], rechazos: [] }); m.red(false); m.cola.sesion('ana')
    await m.cola.agregar(r({ nueva: 2 }, 'otra'))
    expect(m.disco().pendientes.map((p) => p.visitaId)).toEqual(['v', 'otra']); m.cola.cerrar()
  })
  it('una foto quitada antes de subir no sale', async () => {
    const m = montar(); m.cola.sesion('ana'); m.red(false)
    await m.cola.agregar(r({ a: 1 })); await quieto(m); await m.cola.agregar(foto('f1')); await quieto(m); await m.cola.agregar({ tipo: 'quitarFoto', visitaId: 'v', id: 'f1' }); await quieto(m)
    expect(m.disco().pendientes).toMatchObject([{ tipo: 'respuestas' }]); m.cola.cerrar()
  })
})

describe('C1: la sesión vence o el teléfono cambia de manos', () => {
  it('un 401 para la cola sin borrar nada; al entrar de nuevo, sale', async () => {
    const m = montar(); m.cola.sesion('ana'); m.red(false); await m.cola.agregar(r({ a: 1 })); await m.cola.agregar(foto('f1')); await quieto(m)
    m.servidor(null); m.red(true); await m.cola.vaciar(); await quieto(m)
    expect(m.cola.estado()).toMatchObject({ vencida: true, rechazos: [] }); expect(m.disco().pendientes).toHaveLength(2); expect(m.llegados).toEqual([])
    // Mientras siga vencida no se intenta otra vez, y lo nuevo se guarda igual.
    await m.cola.agregar(r({ b: 2 })); await quieto(m)
    expect(m.disco().pendientes).toHaveLength(3)
    m.servidor('ana'); m.cola.sesion('ana'); await quieto(m)
    await vi.waitFor(() => expect(m.llegados.map((x) => x.por)).toEqual(['ana', 'ana', 'ana'])); expect(m.cola.estado().vencida).toBe(false); expect(m.disco().pendientes).toEqual([]); m.cola.cerrar()
  })
  it('otra cuenta no ve ni manda lo ajeno, y lo suyo sale a su nombre', async () => {
    const m = montar(); m.cola.sesion('ana'); m.red(false); await m.cola.agregar(r({ deAna: 1 })); await quieto(m)
    m.cola.sesion(null); m.red(true); m.servidor('beto'); m.cola.sesion('beto'); await quieto(m)
    expect(m.cola.estado().pendientes).toEqual([]); expect(await m.cola.porSubirDe('ana')).toBe(1)
    await m.cola.agregar(r({ deBeto: 2 })); await quieto(m)
    await vi.waitFor(() => expect(m.respuestas()).toEqual(['beto:deBeto'])); expect(m.disco().pendientes).toMatchObject([{ de: 'ana' }])
    m.cola.sesion(null); m.servidor('ana'); m.cola.sesion('ana')
    await vi.waitFor(() => expect(m.respuestas()).toEqual(['beto:deBeto', 'ana:deAna'])); expect(m.disco().pendientes).toEqual([]); m.cola.cerrar()
  })
  it('sin nadie dentro no se guarda a nombre de nadie: falla a la vista', async () => {
    const m = montar(); await expect(m.cola.agregar(r({ a: 1 }))).rejects.toThrow(/Entra de nuevo/)
  })
  it('las respuestas de dos personas sobre la misma visita no se juntan', async () => {
    const m = montar(); m.red(false); m.cola.sesion('ana'); await m.cola.agregar(r({ a: 1 })); await quieto(m)
    m.cola.sesion('beto'); await m.cola.agregar(r({ b: 2 })); await quieto(m)
    expect(m.disco().pendientes).toMatchObject([{ de: 'ana', respuestas: { a: 1 } }, { de: 'beto', respuestas: { b: 2 } }]); m.cola.cerrar()
  })
  it('si la sesión cambia mientras algo sale, su fallo no lo descarta', async () => {
    let soltar = () => {}, intentos = 0
    const cola = crearCola({ enviar: async () => { if (++intentos === 1) { await new Promise<void>((s) => { soltar = s }); throw new ErrorDatos(404, 'no_existe', 'No existe.') } }, guardar: async () => {}, leer: async () => ({ pendientes: [], rechazos: [] }) })
    cola.sesion('ana'); await cola.agregar(r({ a: 1 })); await vi.waitFor(() => expect(intentos).toBe(1))
    cola.sesion('beto'); soltar()
    await vi.waitFor(() => expect(cola.estado().enviando).toBe(false)); expect(cola.estado().rechazos).toEqual([]); expect(await cola.porSubirDe('ana')).toBe(1)
  })
})

describe('lo anotado en la visita', () => {
  const campo = (datos: Record<string, unknown>, hecho = '2026-12-26T14:00:00.000Z', visitaId = 'v') => ({ tipo: 'campo' as const, visitaId, hecho, datos }), datos = (m: ReturnType<typeof montar>) => m.llegados.flatMap((x) => (x.que.tipo === 'campo' ? [x.que.datos] : []))
  it('sin señal solo espera lo último de cada dato, y sale junto', async () => {
    const m = montar(); m.cola.sesion('ana'); m.red(false); await m.cola.agregar(campo({ 'notas.tablero': 'a' })); await quieto(m); await m.cola.agregar(campo({ 'notas.tablero': 'ab', paso: 'dc' }, '2026-12-26T14:00:20.000Z')); await quieto(m); await m.cola.agregar(campo({ 'notas.tablero': 'abc' }, '2026-12-26T14:00:40.000Z')); await quieto(m)
    m.red(true); await m.cola.vaciar(); await vi.waitFor(() => expect(m.disco().pendientes).toEqual([])); expect(Object.assign({}, ...datos(m))).toEqual({ 'notas.tablero': 'abc', paso: 'dc' }); expect(datos(m).filter((d) => 'notas.tablero' in d)).toHaveLength(1); m.cola.cerrar()
  })
  it('si junto no cabe, se parte y entra dato a dato', async () => {
    const m = montar(); m.cola.sesion('ana'); m.red(false); await m.cola.agregar(campo({ 'manos.dc': 'x'.repeat(200), 'manos.ac': 'y'.repeat(200), firma: null })); await quieto(m)
    m.red(true); await m.cola.vaciar(); await vi.waitFor(() => expect(datos(m)).toHaveLength(3)); expect(m.cola.estado().rechazos).toEqual([]); m.cola.cerrar()
  })
  it('si un dato no vale, se aparta solo ese y se dice', async () => {
    const m = montar(); m.cola.sesion('ana'); m.red(false); await m.cola.agregar(campo({ mala: 1, 'notas.dc': 'bien' })); await quieto(m)
    m.red(true); await m.cola.vaciar(); await vi.waitFor(() => expect(datos(m)).toEqual([{ 'notas.dc': 'bien' }])); expect(m.cola.estado().rechazos).toMatchObject([{ motivo: 'Eso no vale.', que: { datos: { mala: 1 } } }]); m.cola.cerrar()
  })
  it('quitar una foto que no ha subido se lleva sus marcas, y nada más', async () => {
    const m = montar(); m.cola.sesion('ana'); m.red(false); await m.cola.agregar(foto('f1')); await quieto(m); await m.cola.agregar(campo({ 'marcas.f1': ['M0 0'], 'notas.dc': 'sigue' })); await quieto(m); await m.cola.agregar({ tipo: 'quitarFoto', visitaId: 'v', id: 'f1' } as never); await quieto(m)
    m.red(true); await m.cola.vaciar(); await vi.waitFor(() => expect(m.disco().pendientes).toEqual([])); expect(datos(m)).toEqual([{ 'notas.dc': 'sigue' }]); expect(m.llegados.some((x) => x.que.tipo === 'foto')).toBe(false); m.cola.cerrar()
  })
})

describe('I2: una respuesta que el servidor no acepta', () => {
  it('no arrastra a las demás del lote: se parte y solo se aparta la mala, con su motivo', async () => {
    const m = montar(); m.cola.sesion('ana'); m.red(false); await m.cola.agregar(r({ buena: 1 })); await quieto(m); await m.cola.agregar(r({ 'no-existe#1': 2, otra: 3 })); await quieto(m)
    m.red(true); await m.cola.vaciar(); await quieto(m)
    await vi.waitFor(() => expect(m.respuestas()).toEqual(['ana:buena', 'ana:otra']))
    expect(m.cola.estado().rechazos).toMatchObject([{ motivo: 'La visita no tiene el campo no-existe#1.', que: { respuestas: { 'no-existe#1': 2 } } }]); expect(m.disco().pendientes).toEqual([]); m.cola.cerrar()
  })
  it('lo apartado sobrevive a cerrar la app, es solo de su dueño y se va al darlo por visto', async () => {
    const m = montar(); m.cola.sesion('ana'); await m.cola.agregar(hallazgo); await m.cola.agregar(r({ a: 1 })); await quieto(m)
    await vi.waitFor(() => expect(m.respuestas()).toEqual(['ana:a']))
    const otra = montar(m.disco()); otra.cola.sesion('beto'); await quieto(otra); await otra.cola.vaciar()
    expect(otra.cola.estado().rechazos).toEqual([])
    otra.cola.sesion('ana'); await vi.waitFor(() => expect(otra.cola.estado().rechazos).toMatchObject([{ motivo: 'No vale.' }]))
    expect(await otra.cola.olvidarRechazo(otra.cola.estado().rechazos[0]!)).toBe(true); expect(otra.disco().rechazos).toEqual([])
  })
  it('descartar uno deja los demás, también en el disco', async () => {
    const m = montar(); m.cola.sesion('ana'); await m.cola.agregar(hallazgo); await m.cola.agregar(r({ 'no-existe': 1 })); await vi.waitFor(() => expect(m.cola.estado().rechazos).toHaveLength(2))
    const [a, b] = m.cola.estado().rechazos; expect(Date.parse(a!.cuando!)).not.toBeNaN(); expect(await m.cola.olvidarRechazo(a!)).toBe(true); expect(m.cola.estado().rechazos).toEqual([b]); expect(m.disco().rechazos).toHaveLength(1); expect(await m.cola.olvidarRechazo(a!)).toBe(false); m.cola.cerrar()
  })
  it('cada fallo, a su sitio', () => {
    expect([0, 408, 429, 500, 503].map((n) => claseDeFallo(new ErrorDatos(n, 'x', 'x')))).toEqual(['red', 'red', 'red', 'red', 'red'])
    expect([401, 400, 403, 404, 409].map((n) => claseDeFallo(new ErrorDatos(n, 'x', 'x')))).toEqual(['sesion', 'invalido', 'rechazo', 'rechazo', 'rechazo'])
    expect(claseDeFallo(new TypeError('x'))).toBe('red')
  })
})

describe('m3: el teléfono no puede escribir', () => {
  it('se dice, y al poder se guarda todo', async () => {
    const m = montar(); m.cola.sesion('ana'); m.red(false); m.lleno(true)
    await m.cola.agregar(r({ a: 1 })); await quieto(m)
    expect(m.cola.estado()).toMatchObject({ sinDisco: true }); expect(m.cola.estado().pendientes).toHaveLength(1)
    m.lleno(false); await m.cola.agregar(r({ b: 2 })); await quieto(m)
    expect(m.cola.estado().sinDisco).toBe(false); expect(m.disco().pendientes).toMatchObject([{ respuestas: { a: 1, b: 2 } }]); m.cola.cerrar()
  })
  it('una foto que no cupo se sigue avisando hasta que sube', async () => {
    const m = montar(); m.cola.sesion('ana'); m.red(false); m.cola.fotoSinDisco('f1'); await m.cola.agregar(foto('f1')); await quieto(m)
    expect(m.cola.estado().sinDisco).toBe(true)
    m.red(true); await m.cola.vaciar(); await quieto(m)
    await vi.waitFor(() => expect(m.cola.estado().sinDisco).toBe(false))
  })
})

describe('la visita que se ve', () => {
  it('con lo pendiente encima, y solo lo suyo', () => {
    const v = { id: 'v', respuestas: { a: 0, c: 3 }, fotos: [{ id: 'vieja' }], hallazgos: [], cambios: [] } as unknown as Api.Visita
    const x = conPendientes(v, [r({ a: 1 }), r({ a: 9 }, 'otra'), foto('f1'), { tipo: 'quitarFoto', visitaId: 'v', id: 'vieja' }], '2026-12-26T12:00:00Z')
    expect(x.respuestas).toEqual({ a: 1, c: 3 }); expect(x.fotos.map((f) => f.id)).toEqual(['f1'])
  })
})
