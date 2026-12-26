import { SIGNOS, type NombreSigno } from './signos'

/** Un signo de la consola. Toma el color de lo que lo rodea. */
export const Signo = ({ n, t = 22, className }: { n: NombreSigno; t?: number; className?: string }) => (
  <svg className={className} width={t} height={t} viewBox="0 0 256 256" aria-hidden style={{ flex: 'none' }}><path d={SIGNOS[n]} fill="currentColor" /></svg>
)
export type { NombreSigno }
