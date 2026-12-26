/**
 * El botón Atrás del teléfono cierra lo que está abierto encima, en vez de irse de la consola. Mientras haya algo abierto hay una sola
 * entrada de más en el historial; al cerrarlo de otra manera, se quita.
 */
interface Historial { state: unknown; pushState: (x: unknown, titulo: string) => void; back: () => void }
const MARCA = 'electsun-hoja'
const marcada = (x: unknown) => typeof x === 'object' && x !== null && MARCA in x

export class Atras {
  private readonly abiertas: (() => void)[] = []
  private readonly h: Historial
  private readonly luego: (f: () => void) => void
  /** Entrada de más puesta, y si se está quitando sola: esa vuelta atrás no la ha pedido nadie. */
  private puesta: boolean
  private quitando = false
  private pedido = false
  constructor(h: Historial, luego: (f: () => void) => void) {
    this.h = h; this.luego = luego
    // Tras recargar con una hoja abierta, su entrada sigue ahí y la hoja no.
    this.puesta = marcada(h.state)
    this.cuadrar()
  }
  /** Devuelve cómo dejar de escuchar: se llama al cerrar la hoja, sea como sea. */
  abre(cerrar: () => void): () => void {
    this.abiertas.push(cerrar); this.cuadrar()
    return () => { const i = this.abiertas.indexOf(cerrar); if (i >= 0) this.abiertas.splice(i, 1); this.cuadrar() }
  }
  /** Alguien, o este mismo código, ha vuelto atrás. */
  volvio() {
    this.puesta = marcada(this.h.state)
    if (this.quitando) this.quitando = false
    else if (!this.puesta) this.abiertas.at(-1)?.()
    this.cuadrar()
  }
  /** Se espera a que acabe lo que está pasando: cambiar una hoja por otra no toca el historial. */
  private cuadrar() {
    if (this.pedido) return
    this.pedido = true
    this.luego(() => {
      this.pedido = false
      if (this.quitando) return
      if (this.abiertas.length && !this.puesta) { this.h.pushState({ [MARCA]: true }, ''); this.puesta = true } else if (!this.abiertas.length && this.puesta) { this.quitando = true; this.h.back() }
    })
  }
}

let uno: Atras | null = null
export function alVolverAtras(cerrar: () => void): () => void {
  if (!uno) { uno = new Atras(history, (f) => setTimeout(f, 0)); addEventListener('popstate', () => uno!.volvio()) }
  return uno.abre(cerrar)
}
