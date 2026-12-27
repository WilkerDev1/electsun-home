/**
 * Un cambio que espera un momento por si vienen más: varios toques seguidos son uno solo. Lo que espera lleva a quién era (`de`):
 * si antes de guardarse se pasa a otro equipo, va al suyo y no al que se está mirando.
 */
export class Demora<T> {
  private t: { v: T; de: string } | null = null
  private guarda: ((v: T) => void) | null = null
  private reloj: ReturnType<typeof setTimeout> | undefined
  private static vivas = new Set<Demora<unknown>>()
  /** Cómo se guarda ahora. Mientras espere algo de otro, sigue valiendo lo suyo. */
  mira(guarda: (v: T) => void, de: string) { if (!this.t || this.t.de === de) this.guarda = guarda }
  /** Lo que espera es de otro. */
  ajeno(de: string) { return !!this.t && this.t.de !== de }
  pon(v: T, de: string, luego: () => void, ms = 650) {
    this.t = { v, de }; Demora.vivas.add(this as Demora<unknown>); clearTimeout(this.reloj)
    this.reloj = setTimeout(() => { this.suelta(); luego() }, ms)
  }
  /** Lo guarda ya. Falso: no había nada esperando. */
  suelta(): boolean { const q = this.t; this.olvida(); if (q) this.guarda?.(q.v); return !!q }
  olvida() { clearTimeout(this.reloj); this.t = null; Demora.vivas.delete(this as Demora<unknown>) }
  /** Se quita el equipo: lo que esperaba de él ya no va a ningún sitio. */
  static olvidaTodo() { for (const d of [...Demora.vivas]) d.olvida() }
}
