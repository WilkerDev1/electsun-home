/** Al volver a la app está lo que estaba: lo que se veía no se borra por haber estado oculta, y se pone al día sola. */
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alDiaDe, sinRedDe } from '../src/datos/app.ts'
import { ErrorDatos } from '../src/fuentes/real/fuente.ts'
import { arrancar, hora, leer, oir, parar, red } from '../src/fuentes/real/tienda.ts'
import { vuelta } from '../src/ui/dejada.ts'

const YO = { id: 'u1', nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' } as never, MIN = 60_000
let oculta = false, avisos: (() => void)[] = [], contesta: (n: string) => Promise<unknown>, pedidas: string[] = [], deja = () => {}
const pon = (v: boolean) => { oculta = v; avisos.forEach((f) => f()) }, pasa = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const lee = (n: string) => JSON.parse(fs.readFileSync(new URL(`./respuestas/${n}.json`, import.meta.url), 'utf8')) as object
const DE: Record<string, object> = { flota: lee('tecnico-flota'), miAgenda: lee('mi-agenda'), tecnicos: lee('admin-tecnicos') }
/** Lo demás no está: contesta, pero sin nada. */
const responde = async (n: string) => { if (!DE[n]) throw new ErrorDatos(404, 'no_existe', 'x'); return n === 'flota' ? { ...DE[n], ts: new Date().toISOString() } : DE[n] }
beforeEach(async () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-20T15:00:00Z') }); hora.ms = 0; oculta = false; avisos = []; pedidas = []; contesta = responde
  vi.stubGlobal('document', { get hidden() { return oculta }, addEventListener: (_: string, f: () => void) => { avisos.push(f) }, removeEventListener: (_: string, f: () => void) => { avisos = avisos.filter((g) => g !== f) } })
  vi.stubGlobal('addEventListener', () => {}); vi.stubGlobal('removeEventListener', () => {})
  arrancar({ pedir: (n: string) => { pedidas.push(n); return contesta(n) } } as never, YO)
  // Una pantalla que mira la flota en cada repintado, como la de verdad.
  deja = oir(() => { leer('flota') }); leer('flota'); await pasa(100)
})
afterEach(() => { deja(); parar(); vi.useRealTimers(); vi.unstubAllGlobals() })
const hay = () => leer('flota', {}, Infinity) !== undefined

describe('volver tras un rato con la app oculta', () => {
  it('once minutos después sigue lo que se veía, dice de cuándo es y se pide otra vez', async () => {
    const antes = hora.h; expect(hay()).toBe(true); pon(true); await pasa(11 * MIN); pedidas = []
    const esperan: (() => void)[] = []; contesta = (n) => new Promise((r) => { esperan.push(() => r(responde(n))) })
    let falto = false; const mira = oir(() => { falto ||= !hay() })
    pon(false); await pasa(50); expect(hay()).toBe(true); expect(pedidas).toContain('flota')
    expect(alDiaDe()).toMatch(/^las 11:00/); expect(hora.h).toBeCloseTo(antes, 2)
    contesta = responde; esperan.forEach((f) => f()); await pasa(100); mira(); expect(falto).toBe(false)
    expect(alDiaDe()).toBeNull(); expect(hora.h).toBeCloseTo(antes + 11 / 60, 1)
  })
  it('con el aparato dormido y la app delante, igual', async () => {
    vi.setSystemTime(Date.now() + 8 * 60 * MIN); let falto = false; const mira = oir(() => { falto ||= !hay() })
    await pasa(15_000); mira(); expect(falto).toBe(false); expect(hay()).toBe(true)
  })
  it('sin señal al volver, lo dice como siempre, con la hora de antes', async () => {
    pon(true); await pasa(11 * MIN); contesta = async () => { throw new ErrorDatos(0, 'sin_internet', 'x') }
    pon(false); await pasa(100); expect(hay()).toBe(true); expect(red.vuelve).toBeNull(); expect(sinRedDe()).toMatch(/^las 11:00/)
  })
  it('un momento fuera no dice nada', async () => { pon(true); await pasa(20_000); pon(false); expect(alDiaDe()).toBeNull() })
  it('si no había nada que pedir, no se queda diciéndolo', async () => {
    deja(); pon(true); await pasa(5 * MIN); pon(false); expect(alDiaDe()).not.toBeNull(); await pasa(16_000); expect(alDiaDe()).toBeNull()
  })
  it('lo que nadie mira se sigue soltando, contado con la app a la vista', async () => {
    leer('tecnicos'); await pasa(100); expect(leer('tecnicos', {}, Infinity)).toBeDefined(); pon(true); await pasa(11 * MIN); pon(false); await pasa(MIN)
    expect(leer('tecnicos', {}, Infinity)).toBeDefined()
    await pasa(11 * MIN); expect(leer('tecnicos', {}, Infinity)).toBeUndefined(); expect(hay()).toBe(true)
  })
})

describe('Android la cerró', () => {
  const d = { dir: '/visita/v1', en: 1000, quien: 'u1 tecnico' }, H = 3_600_000
  it('se vuelve a donde se estaba, menos de una hora después', () => { expect(vuelta(d, 'u1 tecnico', 1000 + H - 1)).toBe('/visita/v1'); expect(vuelta(d, 'u1 tecnico', 1000 + H)).toBeNull() })
  it('otra persona, u otro rol, empieza por el inicio', () => { expect(vuelta(d, 'u2 tecnico', 2000)).toBeNull(); expect(vuelta(d, 'u1 administrador', 2000)).toBeNull() })
  it('un reloj hacia atrás, el inicio o algo roto no valen', () => { expect(vuelta(d, 'u1 tecnico', 0)).toBeNull(); for (const dir of ['/', '//malo.example', 'x', 3]) expect(vuelta({ ...d, dir: dir as string }, 'u1 tecnico', 2000)).toBeNull(); expect(vuelta(null, 'u1 tecnico', 0)).toBeNull() })
})
