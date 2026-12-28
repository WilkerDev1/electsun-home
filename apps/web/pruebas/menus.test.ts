/** Los menús de los tres papeles: ninguna entrada sin pantalla, y lo que se cuenta es lo que se enseña. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { alertasAhora, alertasPasadas, antesDe, cuantasAlertas, junta, visitaPara, type Suceso } from '../src/datos/alertas.ts'
import { cuentasMenu } from '../src/datos/app.ts'
import { modelos } from '../src/datos/catalogo.ts'
import { visitasDe } from '../src/datos/flota.ts'
import { linksFlota } from '../src/datos/links.ts'
import { hechas, porHacer } from '../src/datos/misvisitas.ts'
import { cuantoVence, porVencer } from '../src/datos/vencer.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'
import { pantallaDe } from '../src/pantallas/mapa.tsx'
import { enBuscador, menuDe, NAV, OTROS, RUTAS } from '../src/ui/Navegacion.tsx'
import { apagadas } from '../src/datos/funciones.ts'

const PAPELES = ['cliente', 'tecnico', 'admin'] as const, SRC = path.join(import.meta.dirname, '../src')
const FUENTES = (fs.readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.split(path.sep).join('/')).filter((f) => /\.tsx?$/.test(f)).map((f) => ({ f, t: fs.readFileSync(path.join(SRC, f), 'utf8') }))

/** Lo que diga el servidor que está apagado, como si acabara de llegar. */
const conApagadas = (a: Api.Funciones['apagadas']) => { poner('funciones', {}, { apagadas: a }); apagadas() }
beforeAll(() => conApagadas([]))

describe.each(PAPELES)('el menú de %s', (papel) => {
  const menu = [...NAV[papel].flatMap((g) => g.de), ...OTROS[papel]].map((d) => d.id).filter((id) => id !== 'inicio')
  it('cada entrada tiene su ruta y su pantalla, en ancho y en el teléfono', () => { expect(menu.length).toBeGreaterThan(5); expect(menu.filter((id) => !RUTAS[papel].includes(id) || !pantallaDe(papel, id, true) || !pantallaDe(papel, id, false))).toEqual([]) })
  it('cada ruta tiene pantalla, y ninguna entrada sale dos veces', () => { expect(RUTAS[papel].filter((id) => !pantallaDe(papel, id, true) || !pantallaDe(papel, id, false))).toEqual([]); expect(new Set(menu).size).toBe(menu.length) })
  it('el buscador ofrece lo mismo que el menú', () => expect(enBuscador(papel).map((d) => d.id)).toEqual(menu))
})
describe('con todas las funciones en prueba apagadas', () => {
  const ids = (p: (typeof PAPELES)[number]) => menuDe(p).flatMap((g) => g.de.map((d) => d.id))
  afterEach(() => conApagadas([]))
  it('nada suyo sale en el menú, en el buscador ni como pantalla', () => {
    conApagadas(['cotizaciones', 'cobros', 'planes', 'hoja'])
    for (const p of PAPELES) {
      expect([...ids(p), ...enBuscador(p).map((d) => d.id)].filter((id) => ['cotizaciones', 'cobros', 'facturas', 'contratos'].includes(id))).toEqual([])
      expect(['cotizaciones', 'cobros', 'facturas', 'contratos'].filter((id) => pantallaDe(p, id, true) || pantallaDe(p, id, false))).toEqual([])
    }
  })
  it('a la oficina no le queda un grupo de dos: se reparte, sin perder nada de lo que sigue', () => {
    const antes = ids('admin')
    conApagadas(['cotizaciones', 'cobros', 'planes'])
    expect(menuDe('admin').map((g) => g.de.length >= 3)).toEqual([true, true])
    expect(ids('admin').sort()).toEqual(antes.filter((id) => !['cotizaciones', 'cobros', 'contratos'].includes(id)).sort())
  })
  it('con una sola encendida de negocio, los grupos se quedan como estaban', () => { conApagadas(['cotizaciones', 'planes']); expect(menuDe('admin').map((g) => g.grupo)).toEqual(NAV.admin.map((g) => g.grupo)) })
})
it('una dirección de otro papel no pinta nada', () => { expect(pantallaDe('tecnico', 'cobros', true)).toBeUndefined(); expect(pantallaDe('cliente', 'alertas', true)).toBeUndefined() })
it('los atajos escritos en el código van a algo que existe', () => {
  const hay = new Set(['inicio', 'sistema', 'pedir', 'cuenta', 'avisos', ...PAPELES.flatMap((p) => RUTAS[p])])
  expect(FUENTES.flatMap(({ f, t }) => [...t.matchAll(/(?:navega\(c, |irA\(|\bir\(\{ id: )'(\w+)'/g)].filter((m) => !hay.has(m[1]!)).map((m) => `${f}: ${m[1]}`))).toEqual([])
})
it('nada dice «próxima entrega»', () => expect(FUENTES.filter(({ t }) => /próxima entrega|nosVemos/i.test(t)).map((q) => q.f)).toEqual([]))

// ── Los datos ──
const J = (n: string) => Api.Flota.parse(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8')))
const quieta = { pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente
function entra(rol: 'administrador' | 'tecnico', cambia: (f: Api.Flota) => Api.Flota = (f) => f) {
  const f = cambia(J(rol === 'tecnico' ? 'tecnico-flota' : 'admin-flota')); arrancar(quieta, { id: '00000000-0000-4000-8000-000000000001', nombre: 'Persona', correo: 'p@example.com', rol }); poner('flota', {}, f); ponerAhora(Date.parse(f.ts) + 1000); return f
}
afterEach(parar)
const MIN = 60_000, sale = (s: Partial<Suceso>): Suceso => ({ id: 'a', sistema: 'a', x: undefined, nombre: 'Casa', sector: 'Naco', provincia: 'Distrito Nacional', tecnico: null, que: 'apagon', titulo: 'Se fue la luz', detalle: '', codigo: null, gravedad: 'aviso', desde: 0, hasta: null, cuando: '', lapso: '', ...s })

describe('Alertas', () => {
  it('un apagón que toca a varios de la zona es una sola línea', () => {
    const L = junta([sale({}), sale({ id: 'b', sistema: 'b', desde: 4 * MIN }), sale({ id: 'c', sistema: 'c', desde: 9 * MIN, gravedad: 'critica' })])
    expect(L.map((a) => [a.S.length, a.gravedad, a.donde])).toEqual([[3, 'critica', 'Naco']])
  })
  it('no se juntan: otra zona, otro rato, lo que ya acabó, ni lo que es del equipo', () => {
    expect(junta([sale({}), sale({ id: 'b', sistema: 'b', sector: 'Gurabo', provincia: 'Santiago' }), sale({ id: 'c', sistema: 'c', desde: 90 * MIN }), sale({ id: 'd', sistema: 'd', hasta: 5 * MIN })])).toHaveLength(4)
    expect(junta([sale({ que: 'falla_equipo' }), sale({ id: 'b', sistema: 'b', que: 'falla_equipo' })])).toHaveLength(2)
    expect(junta([sale({ sector: '' }), sale({ id: 'b', sistema: 'b', sector: '' })])).toHaveLength(2)
  })
  it.each(['administrador', 'tecnico'] as const)('%s: el número del menú es el de la lista, y lo grave va arriba', (rol) => {
    entra(rol); const L = alertasAhora()!, peso = { critica: 0, aviso: 1, info: 2 }; expect(L.length).toBeGreaterThan(0)
    expect(cuentasMenu(rol === 'tecnico' ? 'tecnico' : 'admin', 0).alertas).toBe(L.length); expect(cuantasAlertas()).toBe(L.length); expect(L.map((a) => peso[a.gravedad])).toEqual(L.map((a) => peso[a.gravedad]).sort())
    expect(L.flatMap((a) => a.S).some((s) => ['garantia', 'contrato'].includes(s.que))).toBe(false)
  })
  it('marcado como averiado sale siempre, con su motivo y desde cuándo, aunque tenga otro aviso o no tenga Link', () => {
    const f0 = J('admin-flota'), conAviso = f0.alertas.find((a) => a.alerta.gravedad !== 'critica' && !['garantia', 'contrato'].includes(a.alerta.asunto) && !f0.alertas.some((b) => b.sistemaId === a.sistemaId && b.alerta.gravedad === 'critica'))!.sistemaId, sano = f0.sistemas.find((s) => s.id !== conAviso && s.estado === 'bien')!.id
    const desde = new Date(Date.parse(f0.ts) - 3 * 36e5).toISOString()
    entra('administrador', (f) => ({ ...f, sistemas: f.sistemas.map((s) => (s.id === conAviso || s.id === sano ? { ...s, estado: 'falla' as const, averiado: { motivo: 'Inversor apagado', desde }, ...(s.id === sano && { monitoreo: null, ultimaLectura: null }) } : { ...s, averiado: null })) }))
    const M = alertasAhora()!.flatMap((a) => a.S).filter((s) => s.que === 'averiado'); expect(M.map((s) => s.sistema).sort()).toEqual([conAviso, sano].sort())
    for (const s of M) expect([s.gravedad, s.detalle, s.lapso]).toEqual(['critica', 'Inversor apagado', 'lleva 3 h'])
    expect(alertasAhora()!.flatMap((a) => a.S).filter((s) => s.sistema === conAviso).length).toBeGreaterThan(1)
  })
  it('con una crítica del mismo sistema se dice en ella: una línea y no dos', () => {
    const id = J('admin-flota').alertas.find((a) => a.alerta.gravedad === 'critica')!.sistemaId
    entra('administrador', (f) => ({ ...f, sistemas: f.sistemas.map((s) => (s.id === id ? { ...s, averiado: { motivo: 'Huele a quemado', desde: f.ts } } : s)) }))
    const L = alertasAhora()!.flatMap((a) => a.S).filter((s) => s.sistema === id); expect([L.some((s) => s.que === 'averiado'), L.find((s) => s.gravedad === 'critica')!.marcado]).toEqual([false, 'Huele a quemado'])
  })
  it('una falla que nadie marcó no dice que la marcaron', () => {
    const id = J('admin-flota').sistemas.find((s) => s.estado === 'bien' && s.ultimaLectura && s.monitoreo)!.id
    entra('administrador', (f) => ({ ...f, alertas: f.alertas.filter((a) => a.sistemaId !== id), sistemas: f.sistemas.map((s) => (s.id === id ? { ...s, estado: 'falla' as const, averiado: null, situacion: { ...s.situacion, tono: 'urgente' as const, fraseCampo: 'Queda poca batería' } } : s)) }))
    expect(alertasAhora()!.flatMap((a) => a.S).filter((s) => s.sistema === id).map((s) => [s.que, s.titulo, s.gravedad])).toEqual([['bateria_baja', 'Queda poca batería', 'critica']])
  })
  it('«Antes» pregunta por las de antes de esa, no por las últimas: una de hace meses no dice «es la primera vez»', () => {
    const f = entra('administrador'), a = f.alertas[0]!, desde = Date.parse('2026-03-01T12:00:00Z'), s = sale({ sistema: a.sistemaId, que: 'apagon', desde })
    const vieja = { sistemaId: a.sistemaId, sistema: a.sistema, provincia: null, alerta: { ...a.alerta, id: '00000000-0000-4000-8000-0000000000aa', asunto: 'apagon' as const, desde: '2026-02-01T12:00:00Z', hasta: '2026-02-01T13:00:00Z' } }
    expect(antesDe(s)).toBeNull()
    poner('listaAlertas', { consulta: { sistema: a.sistemaId, asunto: 'apagon', orden: '-desde', porPagina: 5, antes: '2026-03-01T12:00:00.000Z' } }, { filas: [vieja], totalFilas: 9 } as unknown as Api.PaginaAlertas)
    expect([antesDe(s)!.total, antesDe(s)!.L.map((q) => q.lapso)]).toEqual([9, ['duró 1 h']])
  })
  it('sin nada malo son cero líneas; sin haber llegado, no se sabe', () => {
    entra('administrador', (f) => ({ ...f, alertas: [], sistemas: f.sistemas.map((s) => ({ ...s, estado: 'bien', asunto: null })) as Api.Flota['sistemas'] })); expect(alertasAhora()).toEqual([])
    parar(); arrancar(quieta, { id: '00000000-0000-4000-8000-000000000002', nombre: 'Otra', correo: 'o@example.com', rol: 'tecnico' }); expect(alertasAhora()).toBeNull(); expect(cuantasAlertas()).toBe(0); expect(alertasPasadas({})).toBeNull()
  })
  it('la visita que se ofrece es una abierta de ese sistema', () => { const f = entra('administrador'); for (const s of f.sistemas) { const v = visitaPara(s.id), suya = visitasDe(f).filter((q) => q.sistemaId === s.id && (q.estado === 'programada' || q.estado === 'en_curso')).map((q) => q.id); expect(v ? suya.includes(v.id) : suya.length === 0).toBe(true) } })
})

describe('Por vencer', () => {
  const G = (f: Api.Flota, vence: string) => ({ ...f, vencimientos: { garantias: [{ ...f.vencimientos.garantias[0]!, equipoId: f.sistemas[0]!.id, sistemaId: f.sistemas[0]!.id, sistema: f.sistemas[0]!.nombre, equipo: 'Inversor', concepto: 'Producto', vence }], contratos: [], mantenimientos: [] } }) as Api.Flota
  const en = (f: Api.Flota, d: number) => new Date(Date.parse(f.ts) + d * 864e5).toISOString().slice(0, 10)
  it('va por fecha, y el menú cuenta lo que pide algo', () => { entra('tecnico'); const L = porVencer()!; expect(L.map((v) => v.dias)).toEqual(L.map((v) => v.dias).sort((a, b) => a - b)); expect(cuantoVence()).toBe(L.filter((v) => v.pide).length) })
  it('lo vencido y lo de este mes cuentan; lo de dentro de un año, no', () => { entra('administrador', (f) => G(f, en(f, -10))); expect([porVencer()![0]!.dias < 0, cuantoVence()]).toEqual([true, 1]); parar(); entra('administrador', (f) => G(f, en(f, 365))); expect([porVencer()!.length, cuantoVence()]).toEqual([1, 0]) })
  it('sin fechas anotadas no hay nada vencido', () => { entra('administrador', (f) => ({ ...f, vencimientos: { garantias: [], contratos: [], mantenimientos: [] } })); expect(porVencer()).toEqual([]) })
})

describe('lo demás', () => {
  it('Visitas hechas: las que esperan revisión también van por tandas', () => {
    const f = entra('tecnico'), v = visitasDe(f)[0]!, yo = '00000000-0000-4000-8000-000000000001'
    const pon = (estado: 'cerrada' | 'pendiente_validacion', pagina: number, n: number, totalFilas: number) => poner('listaVisitas', { consulta: { tecnico: yo, estado, orden: '-programada', porPagina: 100, pagina } }, { filas: Array.from({ length: n }, (_, i) => ({ ...v, id: `${estado}-${pagina}-${i}`, estado })), totalFilas } as unknown as Api.PaginaVisitas)
    pon('pendiente_validacion', 1, 100, 130); pon('cerrada', 1, 0, 0)
    const a = hechas('') as Exclude<ReturnType<typeof hechas>, string | null>; expect([a.L.length, a.total, a.mas]).toEqual([100, 130, true])
    pon('pendiente_validacion', 2, 30, 130)
    const b = hechas('', 2) as typeof a; expect([b.L.length, b.mas]).toEqual([130, false])
  })
  it('Links: uno por sistema que lo tenga, sin claves ni códigos, y sin saber la cola no es cero', () => {
    entra('tecnico', (f) => ({ ...f, sistemas: f.sistemas.map((s) => (s.monitoreo ? { ...s, monitoreo: { ...s.monitoreo, enCola: null } } : s)) })); const L = linksFlota()!
    expect(L.length).toBeGreaterThan(0); expect(L.every((k) => k.cola === null)).toBe(true); expect(JSON.stringify(L.map(({ x: _, ...k }) => k))).not.toMatch(/clave|codigo|secreto|token/i)
  })
  it('sin haber llegado, ninguna pantalla se inventa una lista vacía', () => { arrancar(quieta, { id: '00000000-0000-4000-8000-000000000003', nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' }); expect([porVencer(), linksFlota(), porHacer(), modelos()]).toEqual([null, null, null, null]) })
})
