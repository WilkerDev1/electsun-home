/** Las explicaciones de las alertas: ninguna sin la suya, ninguna a medias, y a quien no es técnico no se le manda a tocar nada. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { DE_CAMPO } from '../src/dominio/entradas.ts'
import { explicar, huecosDe, llenar, POR_ASUNTO, POR_CODIGO } from '../src/dominio/explica.ts'
import { deUna, ratosDe, RATOS, type DeAlerta } from '../src/dominio/ratos.ts'

const FUENTES = join(import.meta.dirname, '../src')
const texto = (readdirSync(FUENTES, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts') && !f.startsWith('datos/')).map((f) => readFileSync(join(FUENTES, f), 'utf8')).join('\n')
/** Cada código propio con el que se abre una alerta: `codigo: X, clase: …`. */
function codigosPropios(): Set<string> {
  const constantes = new Map([...texto.matchAll(/const ([A-Z_]+)(?::[^=]+)? = '([^']+)'/g)].map((m) => [m[1]!, m[2]!]))
  return new Set([...texto.matchAll(/codigo: ([^\n]*?),\s*clase:/g)].flatMap((m) => [
    ...[...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!),
    ...[...m[1]!.matchAll(/\b[A-Z][A-Z_]+\b/g)].map((x) => constantes.get(x[0]) ?? `sin constante: ${x[0]}`),
  ]))
}
const todas = [...Object.entries(POR_CODIGO), ...Object.entries(POR_ASUNTO)]
const formas = (f: string | readonly string[]) => (typeof f === 'string' ? [f] : f)

describe('las explicaciones', () => {
  it('no hay código propio sin la suya', () => {
    const propios = codigosPropios()
    expect(propios.size).toBeGreaterThanOrEqual(12)
    // Las garantías y el contrato se explican por su asunto.
    expect([...propios].filter((c) => !POR_CODIGO[c] && c !== 'contrato')).toEqual([])
    expect(Object.keys(POR_ASUNTO).sort()).toEqual([...Api.Asunto.options].sort())
  })
  it.each(todas)('%s dice algo aunque no quede ni una lectura', (codigo, x) => {
    for (const L of [x.dice, x.cliente]) {
      if (!L) continue
      expect(llenar(L[0]!, {}) ?? llenar(L[0]!, { umbral: '20', hay: 'Había', esta: 'estaba', equipo: 'El inversor' }), codigo).toBeTruthy()
    }
    expect(x.regla).toBeTruthy()
  })
  it('un hueco sin llenar no se enseña nunca', () => {
    for (const [codigo, x] of todas) {
      for (const rol of ['tecnico', 'administrador', 'cliente'] as const) {
        const r = explicar({ codigo, asunto: codigo as Api.Asunto }, rol, {}, true)
        if (r) expect(`${r.significa} ${r.hacer.texto}`).not.toMatch(/[{}]|undefined|null/)
      }
      expect(x.dice.flatMap(formas).flatMap(huecosDe).every((h) => /^\w+$/.test(h))).toBe(true)
    }
  })
  it('lo que es solo de Electsun no tiene texto para el cliente', () => {
    for (const c of DE_CAMPO) {
      expect(POR_CODIGO[c]!.cliente).toBeNull()
      expect(explicar({ codigo: c, asunto: 'aviso_equipo' }, 'cliente', {}, true)).toBeNull()
    }
  })
  it('ni al cliente ni a la oficina se les manda a abrir, medir, apagar equipos ni tocar cables', () => {
    const PELIGRO = /\b(abre|abrir|mide|medir|mida|multímetro|breaker|cable|conector|desconect\w+ el|desarma|tapa|bornes?|aprieta)\b/i
    for (const [codigo, x] of todas) {
      for (const c of [x.oficina, x.duenio]) for (const h of [c?.ahora, c?.luego]) if (h) expect(h.texto, codigo).not.toMatch(PELIGRO)
      for (const f of (x.cliente ?? []).flatMap(formas)) expect(f, codigo).not.toMatch(PELIGRO)
    }
  })
  it('lo que ya pasó no pide nada, salvo que lo diga', () => {
    expect(explicar({ codigo: 'bateria_caliente', asunto: 'bateria_caliente' }, 'cliente', {}, false)!.hacer).toEqual({ texto: 'Ya pasó. No tienes que hacer nada.', quien: 'nadie' })
    expect(explicar({ codigo: 'x.F12', asunto: 'falla_equipo' }, 'cliente', {}, false)!.hacer.texto).toBe('Ya pasó. Si se repite, escríbenos.')
  })
})

describe('las lecturas que se conservan', () => {
  const AHORA = Date.parse('2026-12-27T16:00:00Z'), MIN = 60_000, H = 60 * MIN
  const alerta = (haceH: number, duraMin: number | null, x: Partial<DeAlerta> = {}): DeAlerta => ({ gravedad: 'info', asunto: 'aviso_equipo', desde: new Date(AHORA - haceH * H), hasta: duraMin === null ? null : new Date(AHORA - haceH * H + duraMin * MIN), episodios: null, ...x })
  const largo = (T: [number, number][]) => T.reduce((s, [a, b]) => s + b - a, 0) / MIN
  it('una corta, entera y con su margen; una de tres semanas, cómo empezó y cómo acabó', () => {
    const t = AHORA - 100 * H
    expect(deUna(alerta(100, 2), AHORA)).toEqual([[t - RATOS.margenMs, t + 2 * MIN + RATOS.margenMs]])
    const larga = deUna(alerta(24 * 25, 21 * 24 * 60), AHORA)
    expect(larga).toHaveLength(2)
    expect(largo(larga)).toBe(90)
  })
  it('con tope por alerta y por sistema: primero lo grave y, a igual gravedad, lo último', () => {
    const veces = Array.from({ length: 30 }, (_, i): [string, string] => [new Date(AHORA - 200 * H + i * 40 * MIN).toISOString(), new Date(AHORA - 200 * H + (i * 40 + 5) * MIN).toISOString()])
    expect(largo(deUna(alerta(200, 1200, { episodios: veces }), AHORA))).toBeLessThanOrEqual(180)
    const muchas = Array.from({ length: 200 }, (_, i) => alerta(100 + i * 3, 1)), grave = alerta(5000, 1, { gravedad: 'critica' })
    const R = ratosDe([...muchas, grave], AHORA)
    expect(largo(R)).toBeLessThanOrEqual(24 * 60)
    expect(R[0]![0]).toBe(grave.desde.getTime() - RATOS.margenMs)
    expect(R.at(-1)![1]).toBe(muchas[0]!.hasta!.getTime() + RATOS.margenMs)
    expect(largo(ratosDe(muchas, AHORA, 6))).toBeLessThanOrEqual(4 * 60)
  })
  it('dos a la vez se guardan una sola vez', () => {
    expect(largo(ratosDe([alerta(100, 10), alerta(100, 5, { gravedad: 'aviso' })], AHORA))).toBe(40)
  })
})
