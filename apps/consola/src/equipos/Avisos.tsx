import { Signo } from '../ui/Signo'

/** Un triángulo es un aviso y un círculo tachado una falla: se distinguen sin mirar el color. */
export const SIGNO_DE = { aviso: 'alerta', falla: 'falla' } as const
/** Lo que el inversor tiene encendido, con sus palabras y su código. */
export const Avisos = ({ lista }: { lista: readonly { codigo: string; texto: string; gravedad: string }[] }) => (lista.length ? (
  <ul className="avisos" aria-label="Avisos del inversor">{lista.map((a) => <li key={a.codigo} data-gravedad={a.gravedad}><Signo n={a.gravedad === 'critica' ? 'falla' : a.gravedad === 'info' ? 'aviso' : 'alerta'} t={20} /><span>{a.texto}</span><small>{a.codigo.replace(/^\w+\.(?=\w+$)/, '')}</small></li>)}</ul>
) : null)
/** La marca de la tarjeta. */
export const Marcado = ({ g }: { g: 'falla' | 'aviso' | null }) => (g ? <span className="chapa" data-tono={g === 'falla' ? 'mal' : 'aviso'}><Signo n={SIGNO_DE[g]} t={16} /></span> : null)
