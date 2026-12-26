/** Días contados a mano. Es martes 12 de enero de 2027; Rafael, Ramona y Yeison trabajan de lunes a sábado, de 8 a 6. */
import { describe, expect, it } from 'vitest'
import { alrededor, decidir, aplicar, descartar, jornada, mensajeCliente, porAgendar, poner, proponer, remedios, TARDE, type Agenda } from '../src/index.ts'
import { viaje } from '../src/jornada.ts'
import { a, acepta, agenda, alas, avisos, enLinea, h, hecho, motivo, visita } from './ayuda.ts'

const HOY = '2027-01-12', MIE = '2027-01-13', JUE = '2027-01-14'
const si = { cuando: a('9:00', '2027-01-11'), quien: 'oficina' }
/** Rafael: Naco, Gazcue y Mella. Ramona: Haina. Yeison: libre. */
const martes = (hora = '7:30') => agenda(hora, [
  visita('Naco', 'rafael', HOY, 1), visita('Gazcue', 'rafael', HOY, 2, { dicho: alrededor(h('10:30')), confirmada: si }), visita('Mella', 'rafael', HOY, 3),
  visita('Haina', 'ramona', HOY, 1),
])
const casasDe = (x: Agenda, t: string, dia = HOY) => jornada(x, t, dia).paradas.map((p) => p.casa)
const razones = (x: { razon: string }[]) => x.map((o) => o.razon)

describe('un día normal', () => {
  it('se estima detrás de lo que va pasando', () => {
    let x = martes()
    expect(enLinea(x, 'rafael')).toBe('Naco 8:03, Gazcue 9:44, Mella 11:41')
    expect(jornada(x, 'rafael', HOY)).toMatchObject({ estimado: true, trabajo: 270, avisos: [] })
    // Salió tarde y llegó a las 8:40: lo de detrás se corre solo.
    x = alas(x, '8:45', hecho('salgo', 'Naco', '8:35'), hecho('llegue', 'Naco', '8:40'))
    expect(enLinea(x, 'rafael')).toBe('Naco 8:40, Gazcue 10:21, Mella 12:18')
    // Terminó antes de lo previsto.
    x = alas(x, '9:30', hecho('termine', 'Naco', '9:20'))
    expect(enLinea(x, 'rafael')).toBe('Naco 8:40, Gazcue 9:41, Mella 11:38')
    expect(jornada(x, 'rafael', HOY).paradas.map((p) => p.estado)).toEqual(['terminada', 'puesta', 'puesta'])
    expect(porAgendar(x)).toEqual([])
  })

  it('por la ciudad se va despacio y por carretera no', () => {
    // 4 km entre calles son 8 minutos; a 195 km, media hora de calles y el resto de carretera.
    expect([0, 4, 15, 90, 195].map(viaje)).toEqual([0, 8, 30, 90, 174])
    const x = agenda('7:30', [visita('Haina', 'rafael', HOY, 1), visita('Yamasa', 'rafael', HOY, 2)]), j = jornada(x, 'rafael', HOY), [a1, a2] = j.paradas.map((p) => p.km!)
    // El camino es la suma de los tramos, también el de vuelta: no lo que se tardaría en hacerlo todo seguido.
    expect(j.camino).toBe(viaje(a1!) + viaje(a2!) + viaje(j.km - a1! - a2!))
    expect(j.camino).toBeGreaterThan(viaje(j.km))
  })

  it('agendar lo que llega es un toque', () => {
    let x = agenda('9:00', [visita('Yamasa', 'yeison', MIE, 1)], { motivos: [motivo('s1', 'Mella'), motivo('mant', 'Mella', { desde: a('0:00', '2027-01-22'), tipo: 'mantenimiento' })] })
    const [fila, ...mas] = porAgendar(x)
    // Una casa, una visita: los dos motivos van juntos.
    expect(mas).toEqual([])
    expect(fila).toMatchObject({ casa: 'Mella', visita: null, minutos: 180, vuelve: null })
    const [primera] = proponer(x, 'Mella', 'nueva')
    expect(primera).toMatchObject({ razon: 'Yeison pasa cerca mañana, +1 km', consecuencia: { mueve: [], avisos: [], texto: 'A 1 se le llega a otra hora' } })
    x = acepta(x, primera!.decision).agenda
    expect(porAgendar(x)).toEqual([])
    expect(casasDe(x, 'yeison', MIE)).toContain('Mella')
  })
})

describe('el técnico está enfermo', () => {
  it('se reparte su día, y si al final viene se deshace de un toque', () => {
    const x = martes(), ausencia = { id: 'gripe', tecnico: 'rafael', desde: HOY, hasta: HOY }
    const [repartir, dejar, ...mas] = remedios(x, { que: 'no_viene', ausencia }, 'nueva')
    expect(mas).toEqual([])
    expect(repartir!.razon).toMatch(/^Repartir lo suyo: /)
    // Todos siguen siendo hoy, a la hora que se les dijo: solo cambia quién va.
    expect(repartir!.consecuencia).toMatchObject({ texto: 'A 3 les va otro técnico', avisos: [] })
    const { agenda: y, deshacer } = acepta(x, repartir!.decision)
    expect(casasDe(y, 'rafael')).toEqual([])
    expect([...casasDe(y, 'ramona'), ...casasDe(y, 'yeison')].sort()).toEqual(['Gazcue', 'Haina', 'Mella', 'Naco'])
    expect(y.visitas.find((v) => v.casa === 'Gazcue')!.confirmada).toEqual(si)
    expect(acepta(y, deshacer).agenda).toEqual(x)

    expect(dejar).toMatchObject({ razon: 'Dejarlo por agendar', consecuencia: { texto: 'Quedan 3 por agendar, 1 confirmada' } })
    expect(porAgendar(acepta(x, dejar!.decision).agenda).map((f) => f.casa).sort()).toEqual(['Gazcue', 'Mella', 'Naco'])
  })

  it('se va a media mañana: lo hecho, hecho está', () => {
    const x = alas(martes(), '10:00', hecho('llegue', 'Naco', '8:10'), hecho('termine', 'Naco', '9:30'))
    const [repartir] = remedios(x, { que: 'no_viene', ausencia: { id: 'g', tecnico: 'rafael', desde: HOY, hasta: HOY } }, 'nueva')
    expect(casasDe(acepta(x, repartir!.decision).agenda, 'rafael')).toEqual(['Naco'])
  })
})

describe('entra una urgencia a las 10', () => {
  const grave = motivo('fuego', 'Prados', { grave: true, desde: a('10:00'), tipo: 'alerta', texto: 'Batería a 70 °C' })
  it('dice quién llega antes y a quién le toca esperar', () => {
    const x = { ...alas(martes(), '10:00', hecho('llegue', 'Naco', '8:10')), motivos: [...martes().motivos, grave] }
    expect(porAgendar(x)[0]).toMatchObject({ casa: 'Prados', grave: true })
    const O = remedios(x, { que: 'urgencia', casa: 'Prados' }, 'nueva')
    expect(razones(O)).toEqual(['Rafael llega ≈ 10:05 am', 'Ramona llega ≈ 10:10 am', 'Yeison llega ≈ 10:30 am'])
    const [rafael, ramona] = O
    // Gazcue confirmó para las 10:30: no se toca, pero se dice que llegaría tarde.
    expect(rafael!.consecuencia).toMatchObject({ mueve: [], corre: [{ visita: 'v-Gazcue' }, { visita: 'v-Mella' }], texto: 'A 2 se les llega a otra hora, 1 llegaría tarde' })
    expect(casasDe(acepta(x, ramona!.decision).agenda, 'ramona')[0]).toBe('Prados')
  })
  it('con el técnico de camino a otra casa: al salir hacia la urgente, la otra vuelve a su sitio', () => {
    const x = { ...alas(martes(), '10:00', hecho('salgo', 'Naco', '9:55')), motivos: [...martes().motivos, grave] }
    const rafael = remedios(x, { que: 'urgencia', casa: 'Prados' }, 'v-Prados').find((o) => o.razon.startsWith('Rafael'))!
    // La agenda no lo desvía: cuenta con que termina en Naco. Desviarlo es llamarlo.
    expect(rafael.llega).toBeGreaterThan(h('11:30'))
    const y = alas(acepta(x, rafael.decision).agenda, '10:05', hecho('salgo', 'Prados', '10:05'))
    expect(casasDe(y, 'rafael')).toEqual(['Prados', 'Naco', 'Gazcue', 'Mella'])
    expect(jornada(y, 'rafael', HOY).paradas.map((p) => p.estado)).toEqual(['en_camino', 'puesta', 'puesta', 'puesta'])
  })
})

describe('algo grave en una casa con mucho más trabajo', () => {
  const alerta = motivo('alerta', 'Mella', { tipo: 'alerta', texto: 'Batería a 70 °C', grave: true, minutos: 60, desde: a('10:00') }), ampliar = motivo('ampliar', 'Mella', { tipo: 'cotizacion', texto: 'Ampliación', minutos: 960 })
  /** Todos tienen algo esta mañana: la ampliación solo cabe en un día vacío. */
  const x = agenda('10:00', [visita('Naco', 'rafael', HOY, 1), visita('Haina', 'ramona', HOY, 1), visita('Ozama', 'yeison', HOY, 1)], { motivos: [alerta, ampliar] })
  const ids = (M: { id: string }[]) => M.map((m) => m.id)
  it('se propone ir hoy solo por lo grave, y el resto espera sin perderse', () => {
    const O = proponer(x, 'Mella', 'n')
    expect(O[0]!.razon).toMatch(/^Lo antes posible: \w+, hoy, solo por lo grave \(1 h\)\. Lo demás, después$/)
    // Las demás opciones van por todo.
    expect(O[1]!.razon).toMatch(/^Por todo, lo antes posible: \w+, mañana/)
    expect(O.slice(1).map((o) => o.decision.visitas[0]!.despues!.motivos)).toEqual(O.slice(1).map(() => ['alerta', 'ampliar']))
    const y = acepta(x, O[0]!.decision).agenda, { tecnico } = y.visitas.find((v) => v.id === 'n')!, parada = (z: Agenda) => jornada(z, tecnico!, HOY).paradas.find((p) => p.visita === 'n')!
    expect([ids(parada(y).motivos), ids(parada(y).luego), parada(y).termina - parada(y).llega]).toEqual([['alerta'], ['ampliar'], 60])
    expect(porAgendar(y)).toEqual([])
    // Lo nuevo sí se suma; lo que se dejó, no.
    expect(ids(parada({ ...y, motivos: [...y.motivos, motivo('timbre', 'Mella')] }).motivos)).toEqual(['alerta', 'timbre'])
    // Al terminar, la ampliación está otra vez por agendar. Y si no había nadie, todo.
    const marca = (que: 'termine' | 'nadie') => alas(y, '15:00', { id: que, visita: 'n', tecnico: tecnico!, que, cuando: a('14:00'), ...(que === 'termine' ? { resueltos: ['alerta'] } : {}) })
    expect(porAgendar(marca('termine')).map((f) => [f.casa, ids(f.motivos)])).toEqual([['Mella', ['ampliar']]])
    expect(porAgendar(marca('nadie')).map((f) => [f.casa, ids(f.motivos)])).toEqual([['Mella', ['alerta', 'ampliar']]])
    expect(proponer(marca('nadie'), 'Mella', 'n')[0]!.decision.visitas[0]!.despues!.motivos).toEqual(['alerta', 'ampliar'])
  })
  it('una urgencia va por todo si no le cuesta a nadie; si no, solo por lo grave', () => {
    const urgente = (z: Agenda) => razones(remedios(z, { que: 'urgencia', casa: 'Mella' }, 'n'))
    expect(urgente(x).every((r) => r.endsWith(', solo por lo grave (1 h). Lo demás, después'))).toBe(true)
    // La solicitud que nació de la alerta es el mismo trabajo y no añade tiempo: va con ella.
    const con = { ...x, motivos: [...x.motivos, motivo('aviso-cliente', 'Mella', { minutos: 0 })] }
    expect(remedios(con, { que: 'urgencia', casa: 'Mella' }, 'n')[0]!.decision.visitas[0]!.despues).toMatchObject({ motivos: ['alerta', 'aviso-cliente'], deja: ['ampliar'] })
    // Si lo demás es corto, un solo viaje.
    expect(urgente({ ...x, motivos: x.motivos.map((m) => (m.id === 'ampliar' ? { ...m, minutos: 45 } : m)) }).every((r) => /^\w+ llega ≈ \S+ am$/.test(r))).toBe(true)
  })
})

describe('ya no hace falta ir', () => {
  const oficina = { quien: 'oficina', nota: 'Lo hace por su cuenta' }
  it('desde por agendar: se quita ese motivo, los demás siguen, y se deshace', () => {
    const x = agenda('9:00', [], { motivos: [motivo('s1', 'Naco'), motivo('mant', 'Naco', { tipo: 'mantenimiento', texto: 'Mantenimiento' })] })
    const o = descartar(x, 'Naco', ['mant'], oficina)!
    expect(o).toMatchObject({ razon: 'Ya no hace falta: Mantenimiento', consecuencia: { texto: 'No se mueve a nadie' } })
    const { agenda: y, deshacer } = acepta(x, o.decision)
    expect(y.descartes).toEqual([{ id: 'mant', casa: 'Naco', cuando: a('9:00'), ...oficina }])
    expect(porAgendar(y)[0]!.motivos.map((m) => m.id)).toEqual(['s1'])
    expect(acepta(y, deshacer).agenda).toEqual(x)
    // El mantenimiento siguiente es otro motivo, igual que una alerta que vuelve a saltar.
    const z = acepta(y, descartar(y, 'Naco', ['s1'], oficina)!.decision).agenda
    expect(porAgendar(z)).toEqual([])
    expect(porAgendar({ ...z, motivos: [...z.motivos, motivo('mant-2', 'Naco')] })).toHaveLength(1)
    // Lo que ya no está pendiente no se puede descartar otra vez, ni pisar a quien lo hizo antes.
    expect(descartar(z, 'Naco', ['s1'], oficina)).toBeNull()
    expect(aplicar(z, o.decision)).toEqual({ ok: false, porque: 'cambio' })
  })
  it('desde una visita puesta: si queda algo, se va por lo que queda; si no, se cancela con ella', () => {
    const x = { ...martes(), motivos: [...martes().motivos, motivo('mant', 'Naco', { minutos: 60 })] }
    const parte = descartar(x, 'Naco', ['mant'], oficina)!, y = acepta(x, parte.decision).agenda
    // La visita se acorta y las de detrás llegan antes: se dice.
    expect(parte.consecuencia).toMatchObject({ mueve: [], corre: [{ visita: 'v-Gazcue' }, { visita: 'v-Mella' }], texto: 'A 2 se les llega a otra hora' })
    expect(jornada(y, 'rafael', HOY).paradas[0]!.motivos.map((m) => m.id)).toEqual(['m-Naco'])
    const todo = descartar(x, 'Gazcue', ['m-Gazcue'], oficina)!, { agenda: z, deshacer } = acepta(x, todo.decision)
    expect(todo.consecuencia).toMatchObject({ mueve: [{ visita: 'v-Gazcue', cambia: ['cancelada'] }], texto: 'Se cancela 1, 1 confirmada, a 1 se le llega a otra hora' })
    expect(casasDe(z, 'rafael')).toEqual(['Naco', 'Mella'])
    expect(porAgendar(z)).toEqual([])
    expect(acepta(z, deshacer).agenda).toEqual(x)
  })
})

describe('soltar una visita en un sitio del día', () => {
  const casas = (x: Agenda) => casasDe(x, 'rafael', JUE), suelta = (x: Agenda, casa: string, antesDe: string | null) => acepta(x, poner(x, casa, { tecnico: 'rafael', dia: JUE, antesDe: antesDe && `v-${antesDe}` }, `v-${casa}`)!.decision).agenda
  it('cae ahí aunque las vecinas tengan el mismo número', () => {
    const x = agenda('9:00', ['Ozama', 'Gazcue', 'Prados'].map((c) => visita(c, 'rafael', JUE, 480)), { motivos: [motivo('m-Naco', 'Naco')] }), antes = casas(x)
    for (const [i, delante] of [...antes, null].entries()) expect(casas(suelta(x, 'Naco', delante))).toEqual([...antes.slice(0, i), 'Naco', ...antes.slice(i)])
  })
  it('y aunque ya no quede sitio entre las dos', () => {
    let x = agenda('9:00', [visita('Naco', 'rafael', JUE, 1), visita('Gazcue', 'rafael', JUE, 2), visita('Mella', 'rafael', JUE, 3)])
    for (let i = 0; i < 80; i++) {
      const [, segunda, ultima] = casas(x) as [string, string, string]
      x = suelta(x, ultima, segunda)
      expect(casas(x)).toEqual(['Naco', ultima, segunda])
    }
  })
  it('correr a las de detrás no desordena a quien va con otro', () => {
    // Ramona acompaña en Gazcue y después tiene Haina. Al hacer sitio en el día de Rafael, su orden no cambia.
    const x = agenda('7:30', [visita('Ozama', 'rafael', JUE, 5), visita('Gazcue', 'rafael', JUE, 5, { acompanan: ['ramona'] }), visita('Haina', 'ramona', JUE, 6)], { motivos: [motivo('m-Naco', 'Naco')] })
    expect([casas(x), casasDe(x, 'ramona', JUE)]).toEqual([['Gazcue', 'Ozama'], ['Gazcue', 'Haina']])
    const y = suelta(x, 'Naco', 'Ozama')
    expect([casas(y), casasDe(y, 'ramona', JUE)]).toEqual([['Gazcue', 'Naco', 'Ozama'], ['Gazcue', 'Haina']])
  })
})

describe('una visita se alarga', () => {
  it('nadie dice nada y se nota: primero lo que no molesta al cliente', () => {
    // A las 11:15 sigue en Naco y a Gazcue se le dijo ≈ 10:30.
    const x = alas(martes(), '11:15', hecho('llegue', 'Naco', '8:10'))
    expect(avisos(x, 'rafael')).toEqual([])
    const y = alas(x, '11:24')
    expect(jornada(y, 'rafael', HOY).avisos).toEqual([{ que: 'tarde', visita: 'v-Gazcue', texto: 'Llegaría ≈ 11:35 am y se le dijo ≈ 10:30 am' }])
    const O = remedios(y, { que: 'aviso', visita: 'v-Gazcue' }, 'nueva')
    expect(razones(O)).toEqual(['Avisar al cliente: ≈ 11:30 am', 'Dejarla para mañana con Rafael'])
    // Al avisarle cambia lo dicho, no el día, y tiene que volver a decir que sí.
    expect(O[0]!.consecuencia).toMatchObject({ texto: 'Se mueve 1, 1 confirmada' })
    const z = acepta(y, O[0]!.decision).agenda
    expect(z.visitas.find((v) => v.casa === 'Gazcue')).toMatchObject({ dia: HOY, dicho: alrededor(h('11:35')), confirmada: null })
    expect(avisos(z, 'rafael')).toEqual([])
  })
  it('si basta con cambiar el orden, es lo primero que se ofrece', () => {
    const x = agenda('8:00', [visita('Naco', 'rafael', HOY, 1, { minutos: 240 }), visita('Gazcue', 'rafael', HOY, 2, { dicho: alrededor(h('9:30')) })])
    expect(avisos(x, 'rafael')).toEqual(['tarde Gazcue'])
    const [orden] = remedios(x, { que: 'aviso', visita: 'v-Gazcue' }, 'nueva')
    expect(orden).toMatchObject({ razon: 'Cambiar el orden: llega ≈ 8:30 am', consecuencia: { mueve: [], avisos: [] } })
    expect(casasDe(acepta(x, orden!.decision).agenda, 'rafael')).toEqual(['Gazcue', 'Naco'])
  })
  it('avisar al cliente arregla la hora, no la lluvia: lo que queda se dice', () => {
    const x = agenda('9:00', [visita('Naco', 'rafael', HOY, 1, { minutos: 200 }), visita('Mella', 'rafael', HOY, 2, { dicho: alrededor(h('10:00')) })], { lluvia: [{ casa: 'Mella', dia: HOY }, { casa: 'Mella', dia: JUE }], motivos: [motivo('techo', 'Mella', { techo: true })] })
    expect(avisos(x, 'rafael')).toEqual(['tarde Mella', 'lluvia Mella'])
    const [avisar, ...otras] = remedios(x, { que: 'aviso', visita: 'v-Mella' }, 'nueva')
    expect(avisar).toMatchObject({ razon: 'Avisar al cliente: ≈ 1 pm', consecuencia: { avisos: [{ que: 'lluvia' }], texto: 'Se mueve 1, ninguna confirmada, con lluvia fuerte' } })
    // Las demás lo arreglan del todo.
    expect(otras.length).toBeGreaterThan(0)
    expect(otras.flatMap((o) => o.consecuencia.avisos)).toEqual([])
    // Y arrastrarla de un día de lluvia a otro también lo dice.
    expect(poner(x, 'Mella', { tecnico: 'yeison', dia: JUE, antesDe: null }, '')!.consecuencia.texto).toBe('Se mueve 1, ninguna confirmada, con lluvia fuerte')
  })
})

describe('no había nadie en la casa', () => {
  it('vuelve sola con lo anotado, y se ofrece otro día', () => {
    const x = alas(martes(), '8:30', hecho('llegue', 'Naco', '8:10'), hecho('nadie', 'Naco', '8:25'))
    expect(enLinea(x, 'rafael')).toMatch(/^Gazcue/)
    expect(porAgendar(x)).toMatchObject([{ casa: 'Naco', visita: 'v-Naco', vuelve: { dia: HOY, porque: 'nadie' } }])
    const O = remedios(x, { que: 'otro_dia', visita: 'v-Naco' }, 'nueva')
    expect(razones(O).slice(0, 4)).toEqual(['Mañana por la mañana', 'Mañana por la tarde', 'El jueves por la mañana', 'El jueves por la tarde'])
    const y = acepta(x, O[1]!.decision).agenda
    expect(y.visitas.find((v) => v.id === 'v-Naco')).toMatchObject({ dia: MIE, dicho: TARDE })
    expect(porAgendar(y)).toEqual([])
  })
  it('aunque sea grave, lo antes posible ya no es hoy', () => {
    const x = alas({ ...martes(), motivos: [motivo('m-Naco', 'Naco', { grave: true })] }, '8:30', hecho('llegue', 'Naco', '8:10'), hecho('nadie', 'Naco', '8:25'))
    expect(proponer(x, 'Naco', 'n')[0]!.razon).toBe('Lo antes posible: Rafael, mañana')
  })
  it('si el técnico vuelve por su cuenta esa tarde, la agenda lo cuenta', () => {
    const x = alas(martes(), '15:00', hecho('llegue', 'Naco', '8:10'), hecho('nadie', 'Naco', '8:25'), hecho('llegue', 'Naco', '14:50'))
    expect(jornada(x, 'rafael', HOY).paradas.find((p) => p.casa === 'Naco')).toMatchObject({ estado: 'en_curso', llega: h('14:50') })
    expect(porAgendar(x)).toEqual([])
  })
})

describe('falta una pieza', () => {
  it('lo que no se resolvió vuelve, y la segunda visita sabe de cuál viene', () => {
    const x = {
      ...alas(martes(), '9:30', hecho('llegue', 'Naco', '8:10'), hecho('termine', 'Naco', '9:20', 'rafael', { resueltos: ['m-Naco'] })),
      visitas: martes().visitas.map((v) => (v.casa === 'Naco' ? { ...v, motivos: ['m-Naco', 'breaker'] } : v)), motivos: [...martes().motivos, motivo('breaker', 'Naco')],
    }
    const [fila] = porAgendar(x)
    expect(fila).toMatchObject({ casa: 'Naco', visita: null, vuelve: { visita: 'v-Naco', dia: HOY, porque: 'a_medias' } })
    expect(fila!.motivos.map((m) => m.id)).toEqual(['breaker'])
    expect(proponer(x, 'Naco', 'segunda')[0]!.decision.visitas[0]!.despues).toMatchObject({ id: 'segunda', sigue: 'v-Naco', motivos: ['breaker'] })
  })
})

describe('los hechos llegan tarde y desordenados', () => {
  const hechos = [
    hecho('salgo', 'Naco', '7:55'), hecho('llegue', 'Naco', '8:10'), hecho('termine', 'Naco', '9:20'), hecho('salgo', 'Gazcue', '9:25'),
    hecho('llegue', 'Gazcue', '9:50'), hecho('termine', 'Gazcue', '11:00'), hecho('salgo', 'Mella', '11:05'),
  ]
  it('el resultado es el mismo, también repetidos', () => {
    const bien = alas(martes(), '11:10', ...hechos), mal = alas(martes(), '11:10', ...[...hechos].reverse(), ...hechos.slice(2, 5))
    expect(enLinea(bien, 'rafael')).toBe('Naco 8:10, Gazcue 9:50, Mella 11:32')
    expect(jornada(mal, 'rafael', HOY)).toEqual(jornada(bien, 'rafael', HOY))
  })
  it('sin saberlo, la oficina la movió a otro día: manda lo que pasó', () => {
    const v = martes().visitas[0]!, x = alas(martes(), '9:30'), y = acepta(x, decidir(x, [{ ...v, dia: JUE }])).agenda
    expect(casasDe(y, 'rafael', JUE)).toEqual(['Naco'])
    const z = alas(y, '11:10', ...hechos)
    expect(casasDe(z, 'rafael', JUE)).toEqual([])
    expect(casasDe(z, 'rafael')).toEqual(['Naco', 'Gazcue', 'Mella'])
    expect(porAgendar(z)).toEqual([])
  })
  it('olvidó marcar que terminaba: nadie está en dos sitios, y se le pregunta', () => {
    const x = alas(martes(), '11:10', hechos[1]!, hechos[3]!, hechos[4]!)
    const [naco, gazcue] = jornada(x, 'rafael', HOY).paradas
    expect([naco!.termina, naco!.estado, gazcue!.llega]).toEqual([h('9:25'), 'en_curso', h('9:50')])
    expect(avisos(x, 'rafael')).toEqual(['sin_cerrar Naco'])
  })
})

describe('dos oficinas a la vez', () => {
  it('la segunda se entera en vez de pisar a la primera', () => {
    const x = agenda('9:00', [], { motivos: [motivo('s1', 'Naco'), motivo('s2', 'Gazcue')] })
    const suya = proponer(x, 'Naco', 'n1')[0]!, otra = proponer(x, 'Naco', 'n2')[1]!
    const { agenda: y, deshacer } = acepta(x, suya.decision)
    // La misma casa, en otro sitio: ya tiene visita.
    expect(aplicar(y, otra.decision)).toEqual({ ok: false, porque: 'cambio' })
    // Otra casa, el mismo día de la misma persona: ese día ya no es el que vio.
    const { tecnico, dia } = suya.decision.visitas[0]!.despues!
    const mismoDia = decidir(x, [visita('Gazcue', tecnico!, dia!, 0, { motivos: ['s2'] })])
    expect(aplicar(y, mismoDia)).toEqual({ ok: false, porque: 'cambio' })
    // Y deshacer tampoco pisa lo que otro puso después.
    const z = acepta(y, decidir(y, [visita('Gazcue', tecnico!, dia!, 5, { motivos: ['s2'] })])).agenda
    expect(aplicar(z, deshacer)).toEqual({ ok: false, porque: 'cambio' })
  })
  it('no se acepta poner algo donde ya no puede ser', () => {
    // La oficina cambia el orden de hoy sin saber que ya se fue y no había nadie.
    const x = alas(martes(), '8:30'), d = decidir(x, [{ ...x.visitas[0]!, orden: 9 }]), y = alas(x, '8:31', hecho('nadie', 'Naco', '8:25'))
    expect(aplicar(y, d)).toEqual({ ok: false, porque: 'tarde' })
    // Y tampoco si ya se había puesto para mañana: traerla a hoy la dejaría sin poner.
    const z = acepta(y, poner(y, 'Naco', { tecnico: 'rafael', dia: MIE, antesDe: null }, '')!.decision)
    expect(poner(z.agenda, 'Naco', { tecnico: 'rafael', dia: HOY, antesDe: null }, '')).toBeNull()
    // Deshacer sí la devuelve a como estaba.
    expect(acepta(z.agenda, z.deshacer).agenda).toEqual(y)
  })
  it('lo que ya empezó no se mueve', () => {
    const x = martes(), d = decidir(x, [{ ...x.visitas[0]!, dia: JUE }]), y = alas(x, '8:15', hecho('llegue', 'Naco', '8:10'))
    expect(aplicar(y, d)).toEqual({ ok: false, porque: 'empezada' })
  })
})

describe('lo que cambia solo', () => {
  it('se suma un motivo, sobra otro, y se dice', () => {
    const x = martes(), y = { ...x, motivos: [...x.motivos.map((m) => (m.casa === 'Mella' ? { ...m, resuelto: true } : m)), motivo('nuevo', 'Naco')] }
    const [naco, , mella] = jornada(y, 'rafael', HOY).paradas
    expect([naco!.sumados.map((m) => m.id), naco!.termina - naco!.llega]).toEqual([['nuevo'], 180])
    expect([mella!.motivos, mella!.sobran.map((m) => m.id)]).toEqual([[], ['m-Mella']])
    expect(avisos(y, 'rafael')).toContain('sin_motivo Mella')
  })
  it('una semana sin tocar nada: lo que no se hizo vuelve y lo dice', () => {
    const x = { ...martes(), ahora: a('9:00', '2027-01-19') }
    expect(porAgendar(x).map((f) => [f.casa, f.vuelve])).toEqual(['Gazcue', 'Haina', 'Mella', 'Naco'].map((c) => [c, { visita: `v-${c}`, dia: HOY, porque: 'no_se_hizo' }]))
    expect(jornada(x, 'rafael', HOY).paradas).toEqual([])
  })
  it('feriado y lluvia en el techo avisan en las visitas afectadas', () => {
    const x = agenda('9:00', [visita('Naco', 'rafael', '2027-01-21', 1), visita('Mella', 'yeison', JUE, 1)], { lluvia: [{ casa: 'Mella', dia: JUE }], motivos: [motivo('paneles', 'Mella', { techo: true })] })
    expect(jornada(x, 'rafael', '2027-01-21').avisos).toEqual([{ que: 'no_trabaja', visita: 'v-Naco', texto: 'Es feriado: La Altagracia' }])
    expect(avisos(x, 'yeison', JUE)).toEqual(['lluvia Mella'])
    // Y no se proponen esos días.
    const dias = proponer(x, 'Mella', 'n').map((o) => o.decision.visitas[0]!.despues!.dia)
    expect(dias).not.toContain(JUE)
    expect(dias).not.toContain('2027-01-21')
  })
})

describe('el cliente cancela', () => {
  it('el hueco se ofrece a quien queda cerca', () => {
    const x = { ...martes(), motivos: [...martes().motivos, motivo('s1', 'Prados')] }
    const O = remedios(x, { que: 'cancela', visita: 'v-Naco', porque: 'Está de viaje' }, 'nueva')
    expect(razones(O)).toEqual(['Cancelar y dejar el hueco libre', expect.stringMatching(/^Cancelar y poner ahí Casa Prados, /)])
    const y = acepta(x, O[1]!.decision).agenda
    expect(casasDe(y, 'rafael')).toContain('Prados')
    // Lo que pedía la visita cancelada sigue sin resolver: no se pierde.
    expect(porAgendar(y)).toMatchObject([{ casa: 'Naco', vuelve: { porque: 'cancelada' } }])
  })
})

describe('va otro con él, que casi nunca pasa', () => {
  it('ocupa el tiempo de los dos, y se esperan', () => {
    const x = agenda('7:30', [visita('Naco', 'rafael', HOY, 1), visita('Haina', 'ramona', HOY, 2), visita('Mella', 'rafael', HOY, 3, { acompanan: ['ramona'] })])
    const [r, m] = ['rafael', 'ramona'].map((t) => jornada(x, t, HOY).paradas.at(-1)!)
    expect([r!.casa, m!.casa]).toEqual(['Mella', 'Mella'])
    expect(r!.llega).toBe(m!.llega)
  })
  it('si uno marca en otra casa, está en la otra', () => {
    const x = agenda('8:00', [visita('Naco', 'rafael', HOY, 1), visita('Mella', 'rafael', HOY, 2, { acompanan: ['ramona'] })])
    // Ramona llega sola a Mella y Rafael sigue en Naco.
    const y = alas(x, '10:00', hecho('llegue', 'Naco', '8:10'), hecho('llegue', 'Mella', '9:00', 'ramona'))
    expect([casasDe(y, 'rafael'), casasDe(y, 'ramona')]).toEqual([['Naco'], ['Mella']])
    // Si solo marca Rafael, Ramona iba con él.
    expect(casasDe(alas(x, '11:00', hecho('llegue', 'Mella', '10:00')), 'ramona')).toEqual(['Mella'])
    // Y si es ella quien sale hacia allá y llega tarde, el aviso y el mensaje son de ella.
    const z = alas({ ...x, visitas: x.visitas.map((v) => (v.casa === 'Mella' ? { ...v, dicho: alrededor(h('8:00')) } : v)) }, '9:30', hecho('llegue', 'Naco', '8:10'), hecho('salgo', 'Mella', '9:25', 'ramona'))
    expect(avisos(z, 'ramona')).toEqual(['tarde Mella'])
    expect(razones(remedios(z, { que: 'aviso', visita: 'v-Mella' }, ''))).toEqual([expect.stringMatching(/^Avisar al cliente/)])
    expect(mensajeCliente(z, 'v-Mella')).toMatch(/^Hola\. Ramona, de Electsun, va en camino/)
  })
})
