/** Mientras nadie revise el corte, sus tablas no viajan en lo publicado. Lo compilado se mira en `publicado.test.ts`. */
import { describe, expect, it } from 'vitest'
import * as Cerrado from '../src/cerrado/corte.ts'
import * as HojaCerrada from '../src/cerrado/Corte.tsx'
import * as Real from '../src/datos/corte.ts'
import * as Hoja from '../src/pantallas/visita/Corte.tsx'

describe('el corte cerrado', () => {
  // Los tipos también: si `corte.ts` cambia, `pnpm tipos` lo dice aquí.
  it('tiene las mismas puertas que el de verdad', () => { const x: typeof Real = Cerrado; expect(Object.keys(x).sort()).toEqual(Object.keys(Real).sort()); expect(Object.keys(HojaCerrada).sort()).toEqual(Object.keys(Hoja).sort()) })
  it('deja para otra visita las mismas preguntas', () => { expect([...Cerrado.TOCAN].sort()).toEqual([...Real.TOCAN].sort()); expect([...Cerrado.EN_VIVO].sort()).toEqual([...Real.EN_VIVO].sort()) })
  it('nunca dice que algo esté en cero ni da un plan', () => { expect(Cerrado.planDe(['terminales_ok'], {} as never)).toBeNull(); expect(Cerrado.enCero({ sitios: ['calle'] } as never, {} as never, 'calle')).toBe(false); expect(Cerrado.impide('terminales_ok', { sitios: ['calle', 'bat'] } as never, {} as never)).toEqual(['calle', 'bat']); expect(Cerrado.estadoCorte(undefined, {} as never, 0)).toBe('puesto') })
})
