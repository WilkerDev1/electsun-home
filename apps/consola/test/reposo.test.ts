import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { alDespertar, REPOSO, reposa } from '../src/reposo'

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', new EventTarget()) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('sin tocar nada, descansa; al tocar, vuelve y avisa una vez', () => {
  const f = vi.fn(), dejar = alDespertar(f)
  vi.advanceTimersByTime(REPOSO - 1000); expect(reposa()).toBe(false)
  window.dispatchEvent(new Event('pointermove'))
  vi.advanceTimersByTime(REPOSO - 1000); expect(reposa()).toBe(false)
  expect(f).not.toHaveBeenCalled()
  vi.advanceTimersByTime(2000); expect(reposa()).toBe(true)
  window.dispatchEvent(new Event('keydown')); window.dispatchEvent(new Event('keydown'))
  expect(f).toHaveBeenCalledTimes(1); expect(reposa()).toBe(false)
  dejar()
  vi.advanceTimersByTime(REPOSO + 1000); reposa(); window.dispatchEvent(new Event('keydown'))
  expect(f).toHaveBeenCalledTimes(1)
})
