/** Un cambio que espera por si vienen más toques: va siempre al equipo que se estaba tocando. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Demora } from '../src/ui/demora.ts'

describe('un cambio que espera', () => {
  let hechos: string[], d: Demora<number>
  const de = (q: string) => (n: number) => { hechos.push(`${q}:${n}`) }, nada = () => {}
  beforeEach(() => { vi.useFakeTimers(); hechos = []; d = new Demora() })
  afterEach(() => { Demora.olvidaTodo(); vi.useRealTimers() })
  it('varios toques son uno solo', () => { d.mira(de('a'), 'a'); d.pon(7, 'a', nada); vi.advanceTimersByTime(400); d.pon(8, 'a', nada); vi.advanceTimersByTime(400); expect(hechos).toEqual([]); vi.advanceTimersByTime(300); expect(hechos).toEqual(['a:8']) })
  it('al pasar a otro equipo va al suyo, no al nuevo', () => {
    d.mira(de('a'), 'a'); d.pon(8, 'a', nada); d.mira(de('b'), 'b')
    expect(d.ajeno('b')).toBe(true); expect(d.suelta()).toBe(true); expect(hechos).toEqual(['a:8'])
    d.mira(de('b'), 'b'); d.pon(3, 'b', nada); vi.runAllTimers(); expect(hechos).toEqual(['a:8', 'b:3'])
  })
  it('y si nadie lo suelta, el reloj también lo lleva al suyo', () => { d.mira(de('a'), 'a'); d.pon(8, 'a', nada); d.mira(de('b'), 'b'); vi.runAllTimers(); expect(hechos).toEqual(['a:8']) })
  it('usa lo último que sabe de ese equipo', () => { d.mira(de('viejo'), 'a'); d.pon(8, 'a', nada); d.mira(de('nuevo'), 'a'); vi.runAllTimers(); expect(hechos).toEqual(['nuevo:8']) })
  it('si el equipo se quita, lo que esperaba no se manda', () => { d.mira(de('a'), 'a'); d.pon(8, 'a', nada); Demora.olvidaTodo(); vi.runAllTimers(); expect(d.suelta()).toBe(false); expect(hechos).toEqual([]) })
})
