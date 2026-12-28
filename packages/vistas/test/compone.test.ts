import { describe, expect, it } from 'vitest'
import {
  abre, CATALOGO, conInicio, conoce, conserva, deBloques, deInicio, dePrimero, disponiblesDe, excede, fabricaVista, FICHA, funde, limpia, marca, ordena, pon, quita, recoge, recorta, tarjetaDe,
  VISTAS_CLIENTE, type Cambios, type ConfigGrafica, type Vista,
} from '../src/index.ts'
import { HAY, ids, pide } from './ayuda.ts'

const VISTAS: Vista[] = [...VISTAS_CLIENTE, 'inicio-tecnico', 'inicio-admin', 'sistema-tecnico', 'sistema-admin']
const G: ConfigGrafica = { medidas: ['pv.potencia', 'carga.potencia'], periodo: 'semana', forma: 'barras' }

describe('el catálogo y lo de fábrica', () => {
  it('no repite ids y la fábrica solo nombra lo que cabe en esa vista', () => {
    expect(new Set(CATALOGO.map((x) => x.id)).size).toBe(CATALOGO.length)
    for (const vista of VISTAS) for (const forma of ['movil', 'ancho'] as const) for (const bateria of [true, false]) for (const dias of [0, 3, 30]) {
      const F = fabricaVista(vista, forma, { ...HAY, bateria, dias }).map((q) => q.id)
      expect(new Set(F).size, `${vista} ${forma}`).toBe(F.length)
      for (const id of F) expect(tarjetaDe(id)?.vistas, `${id} en ${vista}`).toContain(vista)
    }
  })

  it('al cliente, lo de fábrica es libre', () => {
    for (const vista of VISTAS_CLIENTE) for (const q of pide(vista).cartas) expect(tarjetaDe(q.id)!.nivel).toBe('libre')
  })

  it('el inicio del cliente sale como salía', () => {
    expect(pide('inicio-cliente').cartas.map((q) => [q.id, q.t])).toEqual([['ahora', 0], ['casa', 0], ['bateria', 2], ['dia', 3], ['mes', 0], ['semana', 3], ['balance', 2], ['pendiente', 1]])
    expect(ids('inicio-cliente', { forma: 'movil' })).toEqual(['dia', 'pendiente', 'bateria', 'mes', 'semana'])
    expect(ids('inicio-cliente', { forma: 'movil', hay: { ...HAY, bateria: false } })).toEqual(['dia', 'pendiente', 'mes', 'semana', 'balance'])
    expect(ids('inicio-cliente', { forma: 'movil', hay: { ...HAY, dias: 0 } })).toEqual(['pendiente', 'equipos', 'clima'])
  })

  it('la galería del inicio del cliente es la de antes, más las nuevas', () => {
    // La regla que tenía la pantalla: sin batería, sin red o sin Link no están; sin lecturas quedan la casa, los equipos, el clima y el servicio.
    const viejas = 'casa ahora bateria batdatos balance dia mes generacion calor ahorro retorno equipos salud link pendiente visita contrato independencia propia clima semana horas calle co2 hoy mejor papeles'.split(' ')
    const nuevas = ['historico', 'records', 'comparar', 'huella', 'cortes', 'picos', 'autonomia', 'grafica']
    for (const bateria of [true, false]) for (const calle of [true, false]) for (const link of [true, false]) for (const dias of [0, 40]) {
      const hay = { ...HAY, bateria, calle, link, dias }, { cartas, libres } = pide('inicio-cliente', { hay })
      const hoy = [...new Set([...cartas.map((q) => q.tarjeta), ...libres])].filter((id) => !nuevas.includes(id)).sort()
      const antes = viejas.filter((id) => (bateria || !['bateria', 'batdatos'].includes(id)) && (calle || id !== 'calle') && (link || id !== 'link') && (dias > 0 || ['casa', 'equipos', 'clima', 'semana', 'horas', 'pendiente', 'visita', 'contrato', 'papeles'].includes(id)))
      expect(hoy, JSON.stringify(hay)).toEqual(antes.sort())
    }
  })

  it('el cliente ve lo que le sirve según lo que tiene', () => {
    const movil = (hay: object) => ids('inicio-cliente', { forma: 'movil', hay: { ...HAY, ...hay } }), energia = (hay: object) => ids('energia-cliente', { hay: { ...HAY, ...hay } })
    // Un local mira cómo va el mes contra el otro; una casa, lo que viene.
    expect(movil({ negocio: true, bateria: false })).toEqual(['dia', 'pendiente', 'mes', 'comparar', 'balance'])
    expect(ids('inicio-cliente', { hay: { ...HAY, negocio: true } })).toContain('comparar')
    // Sin nada que contestar, pedir servicio va al final.
    expect(movil({ espera: false }).at(-1)).toBe('pendiente')
    expect(energia({})).toEqual(['energia', 'balance', 'historico', 'picos', 'propia'])
    expect(energia({ calle: false })).toEqual(['energia', 'balance', 'historico', 'picos', 'autonomia'])
    expect(energia({ negocio: true })).toEqual(['energia', 'balance', 'historico', 'picos', 'comparar'])
    // Recién puesto, un histórico de tres días es un marco vacío.
    expect(energia({ dias: 3 })).toEqual(['energia', 'balance', 'picos'])
  })

  it('la ficha abre lo de cada quien y recoge lo demás, con el diagrama arriba', () => {
    const abiertas = (vista: Vista, hay: object = {}) => pide(vista, { hay: { ...HAY, ...hay } }).cartas.filter((q) => !q.recogida).map((q) => q.id)
    expect(abiertas('sistema-admin')).toEqual(['diagrama', 'diagnostico', 'cliente', 'hallazgos', 'cotizaciones', 'historico'])
    expect(abiertas('sistema-tecnico')).toEqual(['diagrama', 'diagnostico', 'analisis', 'strings', 'vatios', 'hallazgos'])
    // Nada se ha perdido: lo que no está abierto está recogido.
    for (const v of ['sistema-admin', 'sistema-tecnico'] as const) expect(ids(v).sort()).toEqual([...FICHA].sort())
    // Sin Link y sin lecturas, lo primero es que lleguen; lo que se lee va a la galería.
    const sin = pide('sistema-tecnico', { hay: { ...HAY, dias: 0, link: false, bateria: false } })
    expect(sin.cartas.slice(0, 3).map((q) => q.id)).toEqual(['diagrama', 'diagnostico', 'link'])
    expect(sin.libres).toEqual(expect.arrayContaining(['analisis', 'historico', 'llegada']))
  })
})

describe('las capas', () => {
  it('la de la oficina añade y le llega a quien ya ordenó lo suyo, junto a su vecina y como nueva', () => {
    const mio = conoce(ordena({}, 'ancho', [{ id: 'dia' }, { id: 'casa', t: 1 }, { id: 'ahora' }]), ids('inicio-cliente'))
    const antes = ids('inicio-cliente', { capas: { mio } })
    const fabrica = [...fabricaVista('inicio-cliente', 'ancho', HAY)]
    fabrica.splice(1, 0, { id: 'huella', t: 0 })
    const r = pide('inicio-cliente', { capas: { sistema: { puestas: [{ id: 'records' }] }, mio }, fabrica })
    // `huella` está en la fábrica detrás de `ahora`: allí entra. `records` la añade la oficina: al final, y nueva.
    expect(r.cartas.map((q) => q.id).filter((id) => id !== 'huella' && id !== 'records')).toEqual(antes)
    expect(r.cartas.findIndex((q) => q.id === 'huella')).toBe(r.cartas.findIndex((q) => q.id === 'ahora') + 1)
    expect(r.cartas.find((q) => q.id === 'records')).toMatchObject({ nueva: true, capa: 'sistema' })
    expect(r.cartas.filter((q) => q.nueva).map((q) => q.id)).toEqual(['records'])
    // Quien no ha guardado nada no ve «Nueva» en ningún sitio.
    expect(pide('inicio-cliente', { capas: { sistema: { puestas: [{ id: 'records' }] } } }).cartas.some((q) => q.nueva)).toBe(false)
  })

  it('la del sistema manda sobre la plantilla, y lo mío sobre las dos', () => {
    const plantilla: Cambios = { puestas: [{ id: 'huella' }, { id: 'records' }], quitadas: ['mes'] }
    const sistema: Cambios = { puestas: [{ id: 'mes' }], quitadas: ['records'], recogidas: ['huella'] }
    const L = pide('inicio-cliente', { capas: { plantilla, sistema, mio: { quitadas: ['ahora'], puestas: [{ id: 'records' }], abiertas: ['huella'] } } }).cartas
    expect(L.map((q) => q.id)).toEqual(expect.arrayContaining(['mes', 'records', 'huella']))
    expect(L.map((q) => q.id)).not.toContain('ahora')
    expect(L.find((q) => q.id === 'huella')!.recogida).toBe(false)
  })

  it('«Original» quita solo la mía', () => {
    const sistema = pon({}, 'records'), mio = quita(pon({}, 'huella'), 'casa')
    expect(ids('inicio-cliente', { capas: { sistema, mio } })).not.toEqual(ids('inicio-cliente', { capas: { sistema } }))
    expect(ids('inicio-cliente', { capas: { sistema, mio: {} } })).toContain('records')
  })

  it('lo fijado no lo quita el cliente; la oficina sí', () => {
    const sistema = marca({}, 'records', 'fijas', true), mio = quita(recoge({}, 'records', true), 'records')
    const r = pide('inicio-cliente', { capas: { sistema, mio } }).cartas.find((q) => q.id === 'records')!
    expect(r).toMatchObject({ fija: true, quitable: false, recogida: true })
    expect(ids('inicio-cliente', { capas: { plantilla: sistema, sistema: { quitadas: ['records'] } } })).not.toContain('records')
  })

  it('lo imprescindible no se quita, ni se recoge, ni se oculta', () => {
    const malo: Cambios = { quitadas: ['diagrama', 'diagnostico'], recogidas: ['diagnostico'], ocultas: ['diagnostico'] }
    const L = pide('sistema-admin', { capas: { sistema: malo, todos: malo, mio: malo } }).cartas
    for (const id of ['diagrama', 'diagnostico']) expect(L.find((q) => q.id === id)).toMatchObject({ recogida: false, quitable: false })
  })

  it('lo que hoy no aplica guarda su sitio', () => {
    // Como lo manda la pantalla: todo lo que se ve, en su orden.
    const mio = ordena({}, 'ancho', ['casa', 'bateria', 'ahora', 'dia', 'mes', 'semana', 'balance', 'pendiente'].map((id) => ({ id })))
    const sin = { ...HAY, bateria: false }, vistas = ids('inicio-cliente', { capas: { mio }, hay: sin })
    expect(vistas.slice(0, 2)).toEqual(['casa', 'ahora'])
    // Se ordena otra cosa sin batería, y al volver sigue en su sitio.
    const luego = ordena(mio, 'ancho', ['ahora', ...vistas.filter((id) => id !== 'ahora')].map((id) => ({ id })))
    expect(ids('inicio-cliente', { capas: { mio: luego } }).slice(0, 3)).toEqual(['ahora', 'casa', 'bateria'])
  })

  it('una función apagada no sale ni en la galería, y al encenderla vuelve a su sitio', () => {
    const mio = ordena({}, 'ancho', ['cotizaciones', 'contrato', ...FICHA.filter((id) => id !== 'cotizaciones' && id !== 'contrato')].map((id) => ({ id })))
    const apagada = pide('sistema-admin', { capas: { mio }, apagadas: ['cotizaciones', 'planes'] })
    expect([...apagada.cartas.map((q) => q.id), ...apagada.libres]).not.toContain('cotizaciones')
    expect([...apagada.cartas.map((q) => q.id), ...apagada.libres]).not.toContain('contrato')
    expect(ids('sistema-admin', { capas: { mio } }).slice(0, 3)).toEqual(['cotizaciones', 'contrato', 'diagrama'])
    // El ahorro del cliente no es de ninguna.
    const sin = pide('inicio-cliente', { apagadas: ['cotizaciones', 'cobros', 'planes', 'hoja'] })
    expect(sin.libres).toEqual(expect.arrayContaining(['ahorro', 'retorno', 'huella', 'co2']))
  })

  it('una oculta no sale ni se ofrece, y una de oficina solo si se ofrece', () => {
    expect(pide('energia-cliente').libres).not.toContain('analisis')
    const abierta = { ofrecidas: ['analisis'] }
    expect(pide('energia-cliente', { capas: { plantilla: abierta } }).libres).toContain('analisis')
    expect(pide('energia-cliente', { capas: { plantilla: abierta, sistema: { ocultas: ['analisis', 'balance'] } } }).libres).not.toContain('analisis')
    expect(ids('energia-cliente', { capas: { sistema: { ocultas: ['balance'] }, mio: pon({}, 'balance') } })).not.toContain('balance')
    expect(ids('energia-cliente', { capas: { sistema: { puestas: [{ id: 'strings' }] } } })).toContain('strings')
  })

  it('las gráficas propias se repiten y cada una con lo suyo', () => {
    const mio = pon(pon({}, 'grafica:a', G), 'grafica:b', { ...G, forma: 'linea' })
    const L = pide('energia-cliente', { capas: { mio } }).cartas.filter((q) => q.tarjeta === 'grafica')
    expect(L.map((q) => q.config!.forma)).toEqual(['barras', 'linea'])
    expect(pide('energia-cliente', { capas: { mio } }).libres).toContain('grafica')
    // Cambiarla no la duplica; quitarla se la lleva entera.
    expect(ids('energia-cliente', { capas: { mio: pon(mio, 'grafica:a', { ...G, periodo: 'mes' }) } }).filter((x) => x.startsWith('grafica'))).toEqual(['grafica:b', 'grafica:a'])
    expect(quita(mio, 'grafica:a')).toEqual({ puestas: [{ id: 'grafica:b', config: { ...G, forma: 'linea' } }], quitadas: ['grafica:a'] })
    // La misma está en todas mis casas o la puso la oficina, y aquí solo le cambié lo que mide: al quitarla no vuelve la de abajo.
    const aqui = pon({}, 'grafica:a', { ...G, periodo: 'mes' })
    for (const abajo of ['todos', 'sistema', 'plantilla'] as const) expect(ids('energia-cliente', { capas: { [abajo]: mio, mio: quita(aqui, 'grafica:a') } }).filter((x) => x.startsWith('grafica'))).toEqual(['grafica:b'])
    // Y las quitadas no crecen sin fin.
    let muchas: Cambios = { quitadas: ['mes'] }
    for (let i = 0; i < 300; i++) muchas = quita(pon(muchas, `grafica:n${i}`, G), `grafica:n${i}`)
    expect(muchas.quitadas).toHaveLength(41); expect(muchas.quitadas).toEqual(expect.arrayContaining(['mes', 'grafica:n299']))
    // Añadirla en el teléfono la pone también en la computadora, sin mover lo que había.
    const orden = ordena(mio, 'ancho', [{ id: 'picos' }, { id: 'energia' }])
    expect(ids('energia-cliente', { capas: { mio: pon(orden, 'grafica:c', G) } }).filter((x) => x !== 'grafica:c')).toEqual(ids('energia-cliente', { capas: { mio: orden } }))
  })

  it('un id que ya no existe o mal formado se ignora', () => {
    const roto: Cambios = { puestas: [{ id: 'no-existe' }, { id: 'grafica' }, { id: 'mes:2' }, { id: 'grafica:x' }], quitadas: ['otra'], orden: { ancho: [{ id: 'fantasma', t: 3 }] }, fijas: ['nada'], ocultas: ['nada'] }
    expect(ids('inicio-cliente', { capas: { sistema: roto, mio: roto } })).toEqual(ids('inicio-cliente'))
  })
})

describe('lo que se acepta guardar', () => {
  it('a un cliente no se le cuela una interna ni mide lo que no le toca', () => {
    const r = limpia({ puestas: [{ id: 'diagnostico' }, { id: 'huella' }, { id: 'no-existe' }, { id: 'grafica:a', config: { ...G, medidas: ['inversor.bus.tension'] } }], fijas: ['huella'], ocultas: ['mes'] }, { vista: 'energia-cliente', papel: 'cliente' })
    expect(r.cambios).toEqual({ puestas: [{ id: 'huella' }] })
    // `diagnostico` no cabe en esa vista: se cae. En una ficha no hay vista de cliente.
    expect(r.medidas).toEqual(['grafica:a'])
    expect(limpia({ puestas: [{ id: 'grafica:a', config: { ...G, medidas: ['inversor.bus.tension'] } }] }, { vista: 'sistema-tecnico', papel: 'tecnico' }).medidas).toEqual([])
    expect(limpia({ puestas: [{ id: 'grafica:a' }] }, { vista: 'energia-cliente', papel: 'cliente' }).medidas).toEqual(['grafica:a'])
  })

  it('la de oficina no ofrece lo interno ni oculta lo imprescindible', () => {
    const r = limpia({ ofrecidas: ['analisis', 'diagnostico'], ocultas: ['mes'], fijas: ['balance'], conocidas: ['mes'] }, { vista: 'energia-cliente', papel: 'admin', oficina: true })
    expect(r.cambios).toEqual({ ofrecidas: ['analisis'], ocultas: ['mes'], fijas: ['balance'] })
  })

  it('tiene topes', () => {
    expect(excede({ puestas: Array.from({ length: 8 }, (_, i) => ({ id: `grafica:${i}`, config: G })) })).toBeNull()
    expect(excede({ puestas: Array.from({ length: 9 }, (_, i) => ({ id: `grafica:${i}`, config: G })) })?.codigo).toBe('demasiadas_graficas')
    // Las de un solo aparato también cuentan, con las generales y sin contar dos veces la misma.
    const nueve = Array.from({ length: 9 }, (_, i) => ({ id: `grafica:${i}`, config: G }))
    expect(excede({ en: { movil: { puestas: nueve } } })?.codigo).toBe('demasiadas_graficas')
    expect(excede({ puestas: nueve.slice(0, 5), en: { ancho: { puestas: nueve.slice(4) } } })?.codigo).toBe('demasiadas_graficas')
    expect(excede({ puestas: nueve.slice(0, 8), en: { movil: { puestas: nueve.slice(0, 8) }, ancho: { puestas: nueve.slice(2, 8) } } })).toBeNull()
    expect(excede({ puestas: nueve.slice(0, 4), en: { movil: { puestas: nueve.slice(4, 8) }, ancho: { puestas: nueve.slice(5) } } })).toBeNull()
    expect(excede({ puestas: CATALOGO.slice(0, 41).map((x) => ({ id: x.id })) })?.codigo).toBe('demasiadas_tarjetas')
  })

  it('lo que el cliente no ve ahora se le guarda, salvo que vuelva a «Original»', () => {
    const habia: Cambios = { orden: { movil: ['mes', 'analisis', 'balance'] }, recogidas: ['analisis'] }, D = disponiblesDe('energia-cliente', 'cliente')
    expect(recorta(habia, D)).toEqual({ orden: { movil: ['mes', 'balance'] } })
    expect(conserva({ orden: { movil: ['balance', 'mes'] } }, habia, D)).toEqual({ orden: { movil: ['balance', 'mes', 'analisis'] }, recogidas: ['analisis'] })
    expect(conserva({}, habia, D)).toEqual({})
  })

  it('en un sistema se le retira lo que su plantilla ofrece y se le devuelve lo que oculta', () => {
    const plantilla: Cambios = { ofrecidas: ['strings'], ocultas: ['huella'] }, V = 'energia-cliente' as const
    const puede = (c: Cambios) => { const D = disponiblesDe(V, 'cliente', [plantilla, limpia(c, { vista: V, papel: 'admin', oficina: true }).cambios]); return [D.has('strings'), D.has('huella')] }
    expect(puede({})).toEqual([true, false])
    const c = abre(abre({}, plantilla, V, 'strings', false), plantilla, V, 'huella', true)
    expect(puede(c)).toEqual([false, true])
    // Y de vuelta no queda nada apuntado: es lo de la plantilla.
    expect(abre(abre(c, plantilla, V, 'strings', true), plantilla, V, 'huella', false)).toEqual({})
    // Sin plantilla, lo de siempre.
    expect([abre({}, null, V, 'strings', true), abre({}, null, V, 'huella', false)]).toEqual([{ ofrecidas: ['strings'] }, { ocultas: ['huella'] }])
  })

  it('una fija que se quitó en un sistema no vuelve al pasar lo suyo a la plantilla', () => {
    const c = funde({}, quita({}, 'balance'), { fijas: ['balance', 'energia'] })
    expect(c).toEqual({ quitadas: ['balance'], fijas: ['energia'] })
    expect(ids('energia-cliente', { capas: { plantilla: c } })).not.toContain('balance')
    // Y al revés, fijarla la devuelve.
    expect(funde({}, marca(pon({}, 'balance'), 'balance', 'fijas', true), { quitadas: ['balance'] })).toEqual({ puestas: [{ id: 'balance' }], fijas: ['balance'] })
  })

  it('dos aparatos a la vez: cada gesto se conserva', () => {
    const base = pon({}, 'huella'), mio = pon(quita(base, 'mes'), 'records'), suyo = recoge(ordena(base, 'ancho', [{ id: 'dia' }, { id: 'mes' }]), 'dia', true)
    expect(funde(base, mio, suyo)).toEqual({ puestas: [{ id: 'huella' }, { id: 'records' }], quitadas: ['mes'], recogidas: ['dia'], orden: suyo.orden })
    expect(funde(base, base, suyo)).toEqual(suyo)
    // Aquí le cambié el periodo y allí la quitaron: sigue, con lo mío. Al revés, se va.
    const g = pon({}, 'grafica:a', { ...G, periodo: 'dia' }), mes = pon(g, 'grafica:a', { ...G, periodo: 'mes' })
    expect(funde(g, mes, quita(g, 'grafica:a'))).toEqual(mes); expect(funde(g, quita(g, 'grafica:a'), mes)).toEqual({ quitadas: ['grafica:a'] })
    expect(funde(base, {}, suyo)).toEqual({ recogidas: ['dia'], orden: suyo.orden })
  })
})

describe('lo que ya se había ordenado', () => {
  const fabrica = fabricaVista('inicio-cliente', 'ancho', HAY)

  it('el inicio de la computadora queda igual, con sus tallas, y el teléfono no se entera', () => {
    const viejo = [{ id: 'mes', t: 1 }, { id: 'casa', t: 2 }, { id: 'calor', t: 1 }, { id: 'ahora', t: 0 }]
    const todos = deInicio('cliente', viejo)
    expect(pide('inicio-cliente', { capas: { todos } }).cartas.map((q) => ({ id: q.id, t: q.t }))).toEqual(viejo)
    expect(ids('inicio-cliente', { capas: { todos }, forma: 'movil' })).toEqual(ids('inicio-cliente', { forma: 'movil' }))
    expect(deInicio('cliente', null)).toEqual({})
    expect(ids('inicio-cliente', { capas: { todos: deInicio('cliente', []) } })).toEqual([])
    expect(fabrica.length).toBeGreaterThan(0)
  })

  it('a quien ya ordenó le llega lo que la oficina añada', () => {
    const todos = deInicio('cliente', [{ id: 'mes', t: 0 }])
    const r = pide('inicio-cliente', { capas: { sistema: { puestas: [{ id: 'records' }] }, todos } })
    expect(r.cartas.map((q) => [q.id, q.nueva])).toEqual([['mes', false], ['records', true]])
  })

  it('la app de antes vuelve a ordenar: cambia la computadora y lo demás sigue', () => {
    const nuevo = pon(quita(deInicio('cliente', [{ id: 'mes', t: 0 }]), 'balance'), 'grafica:a', G)
    const r = conInicio(nuevo, 'cliente', [{ id: 'balance', t: 0 }, { id: 'mes', t: 1 }])
    expect(ids('inicio-cliente', { capas: { todos: r } })).toEqual(['balance', 'mes', 'grafica:a'])
  })

  it('el teléfono: el mismo orden y lo mismo fuera, con los nombres de ahora', () => {
    // Como lo guardaba la app: todos sus bloques en orden y cuáles no.
    const g = { orden: ['pendiente', 'hoy', 'historia', 'bateria', 'mes', 'semana', 'balance', 'equipos', 'propia', 'ahorro', 'clima', 'calle', 'servicio'], fuera: ['mes', 'balance', 'equipos', 'propia', 'ahorro', 'clima', 'calle'] }
    const todos = deBloques('cliente', g)
    expect(ids('inicio-cliente', { capas: { todos }, forma: 'movil' })).toEqual(['pendiente', 'dia', 'generacion', 'bateria', 'semana', 'salud'])
    expect(ids('inicio-cliente', { capas: { todos } })).toEqual(ids('inicio-cliente'))
    const suyo = deBloques('tecnico', { orden: ['sistemas', 'visita', 'ruta', 'necesitan', 'atajos', 'flota', 'links', 'vence', 'actividad'], fuera: [] })
    expect(ids('inicio-tecnico', { capas: { todos: suyo }, forma: 'movil' }).slice(0, 2)).toEqual(['tabla', 'agenda'])
  })

  it('las secciones primero siguen primero, en los dos', () => {
    const todos = dePrimero(['servicio', 'energia'])
    for (const forma of ['movil', 'ancho'] as const) expect(ids('sistema-admin', { capas: { todos }, forma }).slice(0, 9)).toEqual(['diagrama', 'diagnostico', 'contrato', 'cliente', 'cotizaciones', 'hallazgos', 'documentos', 'historico', 'analisis'])
    expect(pide('sistema-admin', { capas: { todos } }).cartas.slice(0, 8).some((q) => q.recogida)).toBe(false)
    expect(dePrimero(null)).toEqual({})
  })
})
