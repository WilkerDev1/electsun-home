import { describe, expect, it } from 'vitest'
import { Atras } from '../src/ui/atras'
import { destino, paradasDe } from '../src/ui/paradas'

describe('a qué altura se queda una hoja', () => {
  const larga = paradasDe({ pantalla: 800, contenido: 1500 }), corta = paradasDe({ pantalla: 800, contenido: 380 })
  it('la larga se parte por la mitad y entera deja ver un poco de arriba; la corta sale como es', () => {
    expect(larga).toEqual({ alto: 752, media: 352, baja: 752 })
    expect(corta).toEqual({ alto: 380, media: null, baja: 380 })
  })
  it('despacio, a la más cercana; de un tirón, a la siguiente', () => {
    expect([destino(40, 0, larga), destino(300, 0, larga), destino(700, 0, larga)]).toEqual([0, 352, 752])
    expect([destino(352, -600, larga), destino(20, 600, larga), destino(360, 600, larga), destino(10, 3000, larga)]).toEqual([0, 352, 752, 752])
    expect([destino(60, 0, corta), destino(60, 600, corta)]).toEqual([0, 380])
  })
})

describe('el botón Atrás', () => {
  /** Un historial como el del navegador: volver atrás se nota más tarde. */
  function mundo(estado: unknown = null) {
    const pila: unknown[] = [null, ...(estado ? [estado] : [])], cola: (() => void)[] = []
    const h = { get state() { return pila.at(-1) }, pushState: (x: unknown) => void pila.push(x), back: () => void cola.push(() => { pila.pop(); a.volvio() }) }
    const a = new Atras(h, (f) => void cola.push(f)), corre = () => { while (cola.length) cola.shift()!() }
    corre()
    return { a, pila, corre, atras: () => { h.back(); corre() } }
  }
  it('cierra la hoja y no se va de la página', () => {
    const { a, pila, corre, atras } = mundo(); let cerrada = 0
    const deja = a.abre(() => { cerrada++; deja() })
    corre(); expect(pila).toHaveLength(2)
    atras(); expect([cerrada, pila.length]).toEqual([1, 1])
  })
  it('cerrada de otra manera, no deja rastro ni cierra nada más', () => {
    const { a, pila, corre } = mundo(); let cerrada = 0
    const deja = a.abre(() => cerrada++)
    corre(); deja(); corre()
    expect([cerrada, pila.length]).toEqual([0, 1])
  })
  it('cambiar una por otra no toca el historial, y con dos se cierra la de encima', () => {
    const { a, pila, corre, atras } = mundo(), dichas: string[] = []
    const uno = a.abre(() => dichas.push('uno')); corre(); uno()
    const dos = a.abre(() => { dichas.push('dos'); dos() }), tres = a.abre(() => { dichas.push('tres'); tres() })
    corre(); expect(pila).toHaveLength(2)
    atras(); expect([dichas, pila.length]).toEqual([['tres'], 2])
    atras(); expect([dichas, pila.length]).toEqual([['tres', 'dos'], 1])
  })
  it('abrir otra mientras se quita la entrada anterior no la cierra', () => {
    const { a, pila, corre } = mundo(); let cerrada = 0
    const uno = a.abre(() => {}); corre(); uno()
    // La orden de volver ya salió, y antes de que llegue se abre la segunda.
    const h = pila.length; expect(h).toBe(2)
    a.abre(() => cerrada++); corre()
    expect([cerrada, pila.length]).toEqual([0, 2])
  })
  it('tras recargar con una hoja abierta, quita la entrada que quedó', () => expect(mundo({ 'electsun-hoja': true }).pila).toHaveLength(1))
})
