import { readFileSync } from 'node:fs'
import { ESTADOS_INVERSOR, metricaDe } from '@electsun/contratos'
import { describe, expect, it } from 'vitest'
import { cargarPerfiles, deModelo, heredar, presentar } from '../src/index.ts'

const perfiles = cargarPerfiles()
it('están las marcas que pide el proyecto', () => {
  expect(perfiles.map((p) => p.id)).toEqual(expect.arrayContaining(['deye', 'huawei-sun2000', 'luxpower-lxp', 'luxpower-sna', 'senergy', 'solis-s6-gr1p', 'weco-xt', 'weco-xts']))
})

describe.each(perfiles.map((p) => [p.id, p] as const))('%s', (_, p) => {
  it('no presume de haberse probado con un equipo real: eso solo se dice de un modelo', () => {
    expect(p.estado).toBe('documentado')
    expect(p.registros.filter((r) => r.confianza === 'equipo_real')).toEqual([])
    // Lo que falta por comprobar no se cuela, y el consumo del día no lo da el equipo: lo calcula la API y lo dice.
    if (p.id === 'weco-xts') {
      expect(p.registros.find((r) => r.clave === 'energia.hoy.descargaBateria')!.notas).toMatch(/solo se ha visto pasar de 0 a 0,01/)
      for (const k of ['bateria.potencia', 'bateria.corriente']) expect(p.registros.find((r) => r.clave === k)!.notas).toMatch(/Vista cargando \(negativa\) y descargando \(positiva\)/)
      expect([...p.registros, ...p.derivados].filter((r) => /^energia\.(hoy|total)\.carga$/.test(r.clave))).toEqual([])
    }
    // 0x1037 es solo lo que va a la calle: con ese nombre se leía «161 W» con la casa gastando 1,6 kW. La potencia del inversor es la suma, y un 0 justo no es una medida.
    if (p.id === 'weco-xts') {
      expect(p.registros.filter((r) => r.direccion === 0x1037).map((r) => r.clave)).toEqual(['crudo.inversor.calle.potencia'])
      expect(p.registros.some((r) => r.clave === 'inversor.potencia')).toBe(false)
      const suma = (k: string) => { const d = p.derivados.find((x) => x.clave === k)!; return [d.ceroSinMedir, d.terminos.map((t) => [p.registros.find((r) => r.clave === t.clave)!.direccion, t.factor])] }
      // Paneles, inversor, casa y calle se preguntan seguidos.
      expect(p.bloques.slice(0, 5).map((b) => b.direccion)).toEqual([0x1001, 0x1037, 0x134e, 0x1300, 0x2000])
      expect(suma('inversor.potencia')).toEqual([true, [[0x1037, 1], [0x1353, 1], [0x1359, 1]]])
      // Del lado de la calle también hay dos líneas: contar solo la primera dejaba fuera media casa.
      expect(suma('carga.potencia')).toEqual([true, [[0x130a, 1], [0x130c, 1], [0x1353, 1], [0x1359, 1]]])
    }
  })
  it('«byte» solo acompaña a los tipos que lo usan', () => {
    for (const r of p.registros) {
      if (r.byte === 'alto' || r.byte === 'bajo') expect([r.clave, r.tipo]).toEqual([r.clave, expect.stringMatching(/^[us]8$/)])
      if (r.byte === 'intercambiado') expect([r.clave, r.tipo]).toEqual([r.clave, 'ascii'])
      if (/^[us]8$/.test(r.tipo)) expect([r.clave, r.byte]).toEqual([r.clave, expect.stringMatching(/alto|bajo/)])
    }
  })
  it('nunca pregunta al ID 0', () => expect(p.comunicacion.ids).not.toContain(0))
  it('el estado solo usa palabras del diccionario', () => {
    const e = p.registros.find((r) => r.clave === 'inversor.estado')!
    expect(Object.values(e.enums!).filter((x) => !(ESTADOS_INVERSOR as readonly string[]).includes(x))).toEqual([])
  })
  it('las unidades son las del diccionario', () => {
    for (const r of p.registros) { const m = metricaDe(r.clave); if (m) expect([r.clave, r.unidad]).toEqual([r.clave, m.unidad]) }
  })
  it('los términos de un derivado se leen en la misma vuelta', () => {
    for (const d of p.derivados) expect([d.clave, new Set(d.terminos.map((t) => p.registros.find((r) => r.clave === t.clave)!.ritmo)).size]).toEqual([d.clave, 1])
  })
  it('las pruebas positivas pueden alcanzar el umbral y los patrones compilan', () => {
    const { umbral, pruebas } = p.identificacion
    expect(pruebas.reduce((a, x) => a + Math.max(0, x.puntos), 0)).toBeGreaterThanOrEqual(umbral)
    for (const x of pruebas) if (x.regla.tipo === 'ascii') expect(() => new RegExp((x.regla as { patron: string }).patron)).not.toThrow()
    for (const x of pruebas) expect(x.cantidad).toBeLessThanOrEqual(p.comunicacion.maxRegistros)
  })
  it('trae lo que la app necesita', () => {
    const claves = new Set([...p.registros, ...p.derivados].map((r) => r.clave))
    const pide = ['inversor.estado', 'pv.potencia', 'red.tension', 'energia.hoy.pv', ...(p.tipoSistema === 'hibrido' ? ['bateria.soc', 'bateria.potencia', 'bateria.tension', 'red.potencia', 'carga.potencia'] : ['inversor.potencia'])]
    expect(pide.filter((c) => !claves.has(c))).toEqual([])
  })
})

/** Cada aviso documentado, venga de un bit o de un código, con su texto y lo que el perfil declara de él. */
const avisos = (p: (typeof perfiles)[number]) => p.registros.filter((r) => /^(alarma|falla)\./.test(r.clave)).flatMap((r) => [
  ...Object.values(r.bits ?? {}),
  ...Object.entries(r.porCodigo ?? {}).map(([codigo, s]) => ({ codigo, texto: r.enums![codigo]!, gravedad: null, ...s })),
])

describe.each(perfiles.map((p) => [p.id, p] as const))('%s: avisos y ritmos', (id, p) => {
  const de = (patron: RegExp) => avisos(p).filter((a) => patron.test(a.texto))
  const son = (patron: RegExp, clase: string, asunto: string) => expect(de(patron).map((a) => [a.texto, a.clase, a.asunto])).toEqual(de(patron).map((a) => [a.texto, clase, asunto]))

  it('un apagón y el voltaje de la calle son de la calle, no una avería', () => {
    son(/sin red/i, 'red', 'apagon')
    son(/tensión de (la )?(red|línea)|sobretensión transitoria/i, 'red', 'voltaje_calle')
    for (const a of avisos(p).filter((x) => x.asunto === 'apagon' || x.asunto === 'voltaje_calle')) expect([a.texto, a.clase]).toEqual([a.texto, 'red'])
    for (const a of de(/frecuencia.*(de red|AC)|(sobre|sub)frecuencia|red desequilibrada|anti-isla/i)) expect([a.texto, a.clase]).toEqual([a.texto, 'red'])
    // El XT solo avisa por voltaje.
    if (id !== 'weco-xt') expect(de(/sin red/i).length).toBeGreaterThan(0)
  })
  it('lo de la batería es de la batería, y se sabe cuándo el inversor no la lee', () => {
    son(/comunicaci[oó]n con (el )?(bms|la batería)|batería (perdida|no conectada|en circuito abierto)/i, 'bateria', 'bateria_sin_lectura')
    // «AFCI alto o batería fría» y «MOS inverso de batería» son piezas del inversor, por eso se mira cómo empieza.
    for (const a of de(/^(sin comunicación con (la batería|el BMS)|(la )?batería|celdas|capacidad de (descarga de )?bater|(sobretensión|baja tensión|sobrecorriente|retención activa) de bater|comunicación con BMS|error del sistema BMS)/i)) expect([a.texto, a.clase]).toEqual([a.texto, 'bateria'])
  })
  it('lo que cambia al instante se lee en cada vuelta: nada de corrientes que aparecen y desaparecen', () => {
    const lentas = p.registros.filter((r) => r.ritmo === 'lenta' && metricaDe(r.clave)).map((r) => r.clave)
    // La frecuencia del XTS cuesta una pregunta para ella sola, y por su Bluetooth se cuentan.
    expect(lentas.filter((k) => !/^energia\.|temperatura(Max|Min)?$|horas$|^bateria\.(soh|ciclos|celda)/.test(k))).toEqual((p.hereda ?? id) === 'senergy' ? ['red.frecuencia'] : [])
  })
  it('ninguna lectura toca la clave del Wi-Fi ni la red del módulo de Senergy', () => {
    if ((p.hereda ?? id) !== 'senergy') return
    const lecturas = [...p.registros.map((r) => [r.direccion, r.palabras]), ...p.bloques.map((b) => [b.direccion, b.cantidad]), ...p.identificacion.pruebas.map((x) => [x.direccion, x.cantidad])] as [number, number][]
    for (const [d, n] of lecturas) expect([d, d + n - 1 < 0x3060 || d > 0x310f]).toEqual([d, true])
    expect(p.comunicacion.funciones).toEqual([3])
  })
  it('fallas de Senergy: el código del manual en su bit, y lo que no coincide entre documentos se queda sin nombre', () => {
    if ((p.hereda ?? id) !== 'senergy') return
    const donde = Object.fromEntries(p.registros.filter((r) => r.bits).flatMap((r) => Object.entries(r.bits!).map(([b, a]) => [a.codigo, [r.direccion, Number(b)]])))
    expect(donde).toMatchObject({ A2: [0x101f, 2], B1: [0x101f, 6], C5: [0x101e, 3], CD: [0x101e, 12], CJ: [0x1020, 6], D1: [0x2013, 0], D8: [0x2013, 8], DC: [0x2013, 14] })
    expect(Object.keys(donde)).toHaveLength(avisos(p).length)
    const r3 = p.registros.find((r) => r.direccion === 0x1020)!
    expect(['0', '2', '15'].filter((b) => r3.bits![b])).toEqual([])
    // Con poco sol salen cada día: informan, no son una avería.
    const bits = p.registros.flatMap((r) => Object.values(r.bits ?? {}))
    for (const c of ['B4', 'B5']) expect(bits.find((a) => a.codigo === c)!.gravedad).toBe('info')
    // Encendida solo se ha visto A6, con luz en la calle: ni ella ni el estado «respaldo» son un apagón.
    for (const r of p.registros.filter((x) => x.bits)) expect([r.confianza, r.notas]).toEqual(['varias', expect.stringMatching(r.direccion === 0x101f ? /solo se ha visto encendido A6/ : /ninguno se ha visto encendido/)])
    expect(r3 && bits.find((a) => a.codigo === 'A6')).toMatchObject({ clase: 'red', asunto: 'otro', gravedad: 'aviso' })
  })
  it('en los Senergy una entrada sin tensión no cuenta, y lo de la batería por dentro no va en la vuelta rápida', () => {
    if ((p.hereda ?? id) !== 'senergy') return
    expect([1, 2, 3].map((i) => p.registros.find((r) => r.clave === `pv.${i}.potencia`)!.soloCon)).toEqual([1, 2, 3].map((i) => `pv.${i}.tension`))
    expect(p.registros.filter((r) => r.direccion >= 0x2017 && r.direccion <= 0x2035 && r.ritmo !== 'lenta').map((r) => r.clave)).toEqual([])
    // Lo que sale por BACKUP no es el consumo de la casa: en total le falta un cuarto.
    expect([...p.registros, ...p.derivados].some((r) => r.clave === 'energia.hoy.carga')).toBe(false)
  })
  it('los ajustes del inversor se leen, pero solo en el escaneo del técnico', () => {
    if (id !== 'weco-xts') return
    const ajustes = p.registros.filter((r) => r.clave.startsWith('config.'))
    expect(ajustes.length).toBeGreaterThan(100)
    expect(ajustes.filter((r) => r.ritmo !== 'profunda' || !((r.direccion >= 0x2100 && r.direccion <= 0x217f) || (r.direccion >= 0x5000 && r.direccion <= 0x511f)))).toEqual([])
    // Probados solo los cuatro que dan lo que dice la ficha del XTS-8K, y el modo, que se ve en Noor.
    const ocho = deModelo(perfiles, p, { 'identidad.modelo': 'XTS-8K' }).perfil
    expect(ocho.registros.filter((r) => r.clave.startsWith('config.') && r.confianza === 'equipo_real').map((r) => r.direccion).sort()).toEqual([0x2100, 0x2118, 0x211a, 0x2120, 0x2121])
    // De las protecciones de red ninguna se ha comparado con una pantalla.
    expect(ocho.registros.filter((r) => r.direccion >= 0x5000 && r.confianza === 'equipo_real')).toEqual([])
    // Lo que el BMS dice en bruto no enciende avisos: nadie ha visto uno.
    for (const k of ['crudo.bateria.estadoBms', 'crudo.bateria.avisosBms', 'crudo.bateria.permisos']) { const r = p.registros.find((x) => x.clave === k)!; expect([k, r.bits, r.confianza]).toEqual([k, undefined, 'dudosa']) }
    // 0x209C-0x20A0 parecía la batería con decimales y no se movió al cargar: sin nombre, y fuera de las vueltas del Link.
    expect(p.registros.find((r) => r.clave === 'bateria.potencia')!.direccion).toBe(0x2009)
    for (const r of p.registros.filter((x) => x.direccion >= 0x209c && x.direccion <= 0x20a0)) expect([r.descripcion, r.unidad, r.ritmo]).toEqual([expect.stringMatching(/sin interpretar/), null, 'profunda'])
  })
  it('de una protección que no cuadra no se dice nada: el número y ya', () => {
    if ((p.hereda ?? id) !== 'senergy') return
    // 0x5117 y 0x5118 leen 0, «desactivada» según los documentos, y la ficha dice que el equipo las tiene. 40 y 70 Hz se salen de lo que admiten. 0x211B y 0x214A: no se sabe cuál es con red y cuál sin ella.
    for (const d of [0x5002, 0x5003, 0x5006, 0x5007, 0x5117, 0x5118, 0x211b, 0x214a]) {
      const r = p.registros.filter((x) => x.direccion === d), n = `0x${d.toString(16).toUpperCase()}`
      expect(r.map((x) => [x.clave.startsWith('crudo.'), x.descripcion, x.unidad, x.escala, x.enums, x.bits, x.confianza, x.ritmo])).toEqual([[true, `Registro ${n}, sin interpretar`, null, 1, undefined, undefined, 'dudosa', 'profunda']])
    }
    // El umbral de tensión alta no se enseña sin decir si está en marcha: en el visto, no.
    expect(p.registros.find((r) => r.direccion === 0x511d)!.enums).toEqual({ 0: 'No', 1: 'Sí' })
    // Sin tercera línea no hay tercera frecuencia, y lo de los trifásicos no se enseña.
    expect(p.registros.filter((r) => [0x100f, 0x5112, 0x5115].includes(r.direccion))).toEqual([])
  })
  it('el de inyección declara que sin sol se apaga', () => expect(p.comunicacion.duermeSinSol).toBe(p.tipoSistema === 'inyeccion'))
  it('lo que es de la calle no pone el estado en falla', () => {
    const estado = p.registros.find((r) => r.clave === 'inversor.estado')!
    for (const r of p.registros) for (const [codigo, s] of Object.entries(r.porCodigo ?? {})) if (s.clase === 'red' && r.direccion === estado.direccion) expect([codigo, estado.enums![codigo]]).not.toEqual([codigo, 'falla'])
  })
})

// I13: cada perfil enlaza con el catálogo; el escaneo no tiene que adivinar por el nombre.
describe('catálogo', () => {
  const catalogo = JSON.parse(readFileSync(new URL('../../catalog/data/equipment.json', import.meta.url), 'utf8')) as { id: string; type: string; brand: string }[]
  const perfiles = cargarPerfiles()
  const enlazados = perfiles.flatMap((p) => p.catalogo.map((e) => ({ perfil: p, ...e })))

  it('todo enlace existe y es un inversor', () => {
    for (const e of enlazados) expect(catalogo.find((c) => c.id === e.id)?.type, e.id).toBe('inverter')
    // La base de una familia no es ningún equipo: es lo que comparten.
    expect(perfiles.filter((p) => !p.catalogo.length).map((p) => p.id)).toEqual(['senergy'])
  })
  it('todo inversor del catálogo con perfil está enlazado', () => {
    const marcas = ['Deye', 'Huawei', 'LuxpowerTek', 'Ion Energy', 'Solis', 'WeCo']
    // Los trifásicos grandes de Huawei no tienen perfil comprobado.
    const sueltos = catalogo.filter((c) => c.type === 'inverter' && marcas.includes(c.brand) && !enlazados.some((e) => e.id === c.id)).map((c) => c.id)
    expect(sueltos).toEqual(['eq-inv-huawei-sun2000-80k-mgl0'])
  })
  it('los tipos citados son de los que el perfil sabe leer', () => {
    for (const e of enlazados) if (e.tipo) expect(Object.values(e.perfil.registros.find((r) => r.clave === 'identidad.tipoEquipo')?.enums ?? {}), e.id).toContain(e.tipo)
  })
})

describe('una familia y sus modelos', () => {
  const xts = perfiles.find((p) => p.id === 'weco-xts')!, base = perfiles.find((p) => p.id === 'senergy')!
  const vistas = (p: (typeof perfiles)[number]) => p.registros.filter((r) => r.confianza === 'equipo_real')
  const OCHO = { 'identidad.modelo': 'XTS-8K', 'identidad.potenciaNominal': 8000, 'identidad.fases': 2, 'identidad.mppt': 3 }
  const de = (l: Record<string, string | number>, desde = base) => { const m = deModelo(perfiles, desde, l); return [m.perfil.id, m.modelo, m.perfil.catalogo.map((c) => c.id), vistas(m.perfil).length > 0, presentar(m, l['identidad.modelo'])] }

  it('solo el XTS-8K tiene registros vistos en un equipo real, los de su bitácora', () => {
    const { perfil } = deModelo(perfiles, base, OCHO)
    expect(vistas(perfil).map((r) => r.clave).sort()).toEqual([
      'bateria.celda.max', 'bateria.celda.min', 'bateria.corriente', 'bateria.potencia', 'bateria.soc', 'bateria.soh', 'config.bateria.corrienteCarga', 'config.bateria.corrienteDescarga',
      'config.bateria.potenciaCarga', 'config.bateria.potenciaDescarga', 'config.modoTrabajo', 'crudo.bateria.capacidad', 'crudo.carga.calle.1.tension', 'crudo.carga.calle.2.tension', 'crudo.energia.hoy.autoconsumo',
      'crudo.energia.hoy.autosuficiencia', 'crudo.energia.hoy.pvEnteros', 'crudo.energia.hoy.respaldo', 'crudo.energia.total.autoconsumo', 'crudo.energia.total.autosuficiencia',
      'crudo.energia.total.pvDecimales', 'crudo.inversor.1.corriente', 'crudo.inversor.1.potencia', 'crudo.inversor.1.tension', 'crudo.inversor.2.frecuencia', 'crudo.inversor.calle.potencia',
      'crudo.inversor.estadoDetalle', 'crudo.inversor.frecuencia', 'crudo.inversor.potenciaReactiva', 'crudo.nominal.frecuencia', 'crudo.nominal.mppt.tensionMaxima', 'crudo.nominal.mppt.tensionMinima', 'crudo.nominal.mppt1.corriente',
      'crudo.nominal.mppt2.corriente', 'crudo.nominal.mppt3.corriente', 'crudo.nominal.potenciaAparente', 'crudo.nominal.potenciaPv', 'crudo.nominal.pv.tensionMaxima',
      'crudo.pv.aCasa.potencia', 'crudo.pv.potenciaTotal', 'crudo.red.1.corriente', 'crudo.red.1.potencia', 'crudo.red.2.corriente', 'crudo.red.2.potencia', 'crudo.red.frecuenciaRepetida', 'crudo.respaldo.1.corriente',
      'crudo.respaldo.1.potencia', 'crudo.respaldo.2.corriente', 'crudo.respaldo.2.potencia', 'crudo.respaldo.2.tension', 'energia.hoy.cargaBateria',
      'energia.hoy.exportada', 'energia.hoy.importada', 'energia.hoy.pv', 'identidad.fases', 'identidad.firmware.principal', 'identidad.firmware.secundario',
      'identidad.modelo', 'identidad.mppt', 'identidad.potenciaNominal', 'identidad.serie', 'identidad.tensionNominal', 'inversor.estado', 'pv.1.corriente', 'pv.1.potencia',
      'pv.1.tension', 'pv.2.corriente', 'pv.2.potencia', 'pv.2.tension', 'red.1.tension', 'red.2.tension', 'red.tension', 'respaldo.frecuencia', 'respaldo.tension',
    ])
    for (const r of vistas(perfil)) expect(r.fuentes[0]).toMatch(/^docs\/investigacion\/.*bitacora\.md$/)
    // Es el mismo mapa: lo único que cambia es de cuánto se fía uno.
    const sin = (p: typeof perfil) => p.registros.map(({ confianza: _, fuentes: _f, ...r }) => r)
    expect([sin(perfil), perfil.bloques, perfil.derivados]).toEqual([sin(xts), xts.bloques, xts.derivados])
  })
  it('elige el modelo por lo que dice de sí mismo', () => {
    expect(de(OCHO)).toEqual(['weco-xts', 'XTS-8K', ['eq-inv-weco-xts-8k'], true, 'WeCo XTS-8K'])
    expect(de(OCHO, xts)).toEqual(de(OCHO))
    // Los otros tamaños no heredan la confianza.
    expect(de({ ...OCHO, 'identidad.modelo': 'XTS-10K', 'identidad.potenciaNominal': 10000 })).toEqual(['weco-xts', 'XTS-10K', ['eq-inv-weco-xts-10k'], false, 'WeCo XTS-10K'])
    // Con el nombre escrito de otra forma basta la potencia; sin potencia, el nombre.
    expect(de({ 'identidad.modelo': 'XTS 12KW LA', 'identidad.potenciaNominal': 12000 })[1]).toBe('XTS-12K')
    expect(de({ 'identidad.modelo': 'XTS-12K' })[1]).toBe('XTS-12K')
  })
  it.each([
    ['un tamaño que no conozco', { ...OCHO, 'identidad.modelo': 'XTS-15K', 'identidad.potenciaNominal': 15000 }, 'weco-xts', 'WeCo, modelo sin confirmar (dice «XTS-15K»)'],
    ['el nombre dice una cosa y la potencia otra', { ...OCHO, 'identidad.modelo': 'XTS-10K' }, 'weco-xts', 'WeCo, modelo sin confirmar (dice «XTS-10K»)'],
    ['es trifásico', { ...OCHO, 'identidad.fases': 3 }, 'weco-xts', 'WeCo, modelo sin confirmar (dice «XTS-8K»)'],
    ['solo dice la serie de modelos', { 'identidad.modelo': 'XTS' }, 'weco-xts', 'WeCo, modelo sin confirmar (dice «XTS»)'],
    ['un gemelo de otra marca, aunque tenga la misma potencia', { ...OCHO, 'identidad.modelo': 'SE 8KHB' }, 'senergy', 'familia Senergy, modelo sin confirmar (dice «SE 8KHB»)'],
    ['no dice su nombre', { 'identidad.potenciaNominal': 8000 }, 'senergy', 'familia Senergy, modelo sin confirmar'],
    ['no dice nada', {}, 'senergy', 'familia Senergy, modelo sin confirmar'],
  ] as [string, Record<string, string | number>, string, string][])('si no consta, no se inventa ni se da nada por visto: %s', (_, l, id, texto) => {
    const m = deModelo(perfiles, base, l)
    expect([m.perfil.id, m.modelo, vistas(m.perfil), presentar(m, l['identidad.modelo'])]).toEqual([id, null, [], texto])
  })
  it('los que no son de una familia se quedan como estaban', () => {
    for (const p of perfiles.filter((x) => (x.hereda ?? x.id) !== 'senergy')) expect([deModelo(perfiles, p, OCHO), presentar(deModelo(perfiles, p, OCHO))]).toEqual([{ perfil: p, modelo: null, deFamilia: false }, p.marca])
  })
  it('el archivo del modelo solo dice lo suyo: ni repite registros ni se atribuye nada visto', () => {
    const crudo = (id: string) => JSON.parse(readFileSync(new URL(`../perfiles/${id}.json`, import.meta.url), 'utf8')) as { registros: { clave: string }[]; bloques?: unknown; derivados?: unknown }
    for (const p of perfiles) expect([p.id, JSON.stringify(crudo(p.id)).includes('equipo_real')]).toEqual([p.id, false])
    expect(crudo('weco-xts').derivados).toBeUndefined()
    const suyos = new Set(base.registros.map((r) => r.clave)), propios = crudo('weco-xts').registros
    for (const r of propios.filter((x) => suyos.has(x.clave))) expect(Object.keys(r).filter((k) => k !== 'calculada')).toEqual(['clave', 'notas'])
    expect(propios.filter((x) => !suyos.has(x.clave)).map((r) => r.clave)).toEqual(['crudo.respaldo.potenciaAparente', 'crudo.respaldo.1.potenciaAparente', 'crudo.respaldo.2.potenciaAparente'])
  })
  it('la tercera fase es de la familia y no del XTS: sale de los registros, de las sumas y de las preguntas', () => {
    const tres = (p: typeof base) => p.registros.filter((r) => /\.3\./.test(r.clave) && !/^(pv|config)\./.test(r.clave)).length
    const fases = (p: typeof base, k: string) => p.derivados.find((d) => d.clave === k)!.terminos.length
    expect([tres(base), fases(base, 'red.potencia'), fases(base, 'carga.potencia'), base.bloques.some((b) => b.direccion === 0x135b)]).toEqual([6, 3, 6, true])
    expect([tres(xts), fases(xts, 'red.potencia'), fases(xts, 'carga.potencia'), xts.bloques.some((b) => b.direccion === 0x135b)]).toEqual([0, 2, 4, false])
  })
  it('los VA son del XTS: van dentro de preguntas que ya se hacían, y a su familia no se le piden', () => {
    const donde = (p: typeof base) => p.registros.filter((r) => /respaldo.*potenciaAparente$/.test(r.clave)).map((r) => [r.direccion, r.ritmo, r.unidad, r.confianza])
    expect([donde(xts), donde(base)]).toEqual([[[0x134e, 'rapida', 'VA', 'una'], [0x1380, 'lenta', 'VA', 'una'], [0x1382, 'lenta', 'VA', 'una']], []])
    const b = (p: typeof base) => p.bloques.filter((x) => x.direccion >= 0x134e && x.direccion < 0x1390).map((x) => [x.direccion, x.cantidad])
    expect([b(xts), b(base)]).toEqual([[[0x134e, 13], [0x1360, 36]], [[0x1350, 11], [0x135b, 5], [0x1360, 10]]])
    // Las mismas preguntas que su familia, menos la de la tercera fase.
    expect(xts.bloques.length).toBe(base.bloques.length - 1)
  })
  it('los amperios de la calle y de la casa se marcan: son W entre V, no lo que pasa por el cable', () => {
    expect(xts.registros.filter((r) => r.calculada === 'W/V').map((r) => r.direccion).sort()).toEqual([0x131d, 0x131f, 0x1351, 0x1357])
    expect(base.registros.filter((r) => r.calculada)).toEqual([])
  })
  it('un bloque propio ocupa el sitio del heredado que cubre, y el que no cubre ninguno se suma', () => {
    const b = (direccion: number, cantidad: number) => ({ funcion: 3 as const, direccion, cantidad }), reg = (direccion: number) => ({ clave: `crudo.r${direccion}`, funcion: 3, direccion, palabras: 1 })
    expect(heredar({ registros: [reg(1), reg(10), reg(20)], bloques: [b(1, 2), b(10, 2), b(20, 2)] }, { registros: [reg(9), reg(30)], bloques: [b(9, 3), b(30, 1)] }).bloques).toEqual([b(1, 2), b(9, 3), b(20, 2), b(30, 1)])
  })
  it('heredar algo que no existe se nota al cargar', () => {
    expect(() => heredar({ registros: [] }, { sin: ['pv.9.potencia'] })).toThrow(/quita pv\.9\.potencia/)
  })
})
