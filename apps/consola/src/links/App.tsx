import { useEffect } from 'react'
import { Signo, type NombreSigno } from '../ui/Signo'
import { useSitio } from './datos'
import { FichaLink } from './FichaLink'
import { Portada } from './Portada'
import { FichaDeProtocolo, ListaProtocolos } from './Protocolos'

const SITIOS: { a: string; nombre: string; n: NombreSigno }[] = [{ a: 'links', nombre: 'Links', n: 'nodo' }, { a: 'protocolos', nombre: 'Protocolos', n: 'lista' }, { a: 'plantas', nombre: 'Plantas', n: 'casa' }]

export function App() {
  const [donde = 'links', id, parte] = useSitio()
  useEffect(() => { document.title = SITIOS.find((s) => s.a === donde)?.nombre ?? 'Electsun Link' }, [donde])
  return (
    <div className="app-links" data-donde={donde}>
      <nav aria-label="Secciones">{SITIOS.map((s) => <a key={s.a} href={`#/${s.a}`} aria-current={donde === s.a ? 'page' : undefined}><span><Signo n={s.n} t={24} /></span>{s.nombre}</a>)}</nav>
      {donde === 'plantas' ? <iframe title="Plantas emuladas" src={id ? `/?planta=${encodeURIComponent(id)}` : '/'} />
        : donde === 'protocolos' ? (id ? <FichaDeProtocolo key={id} id={id} /> : <ListaProtocolos />)
        : id ? <FichaLink key={id} id={id} parte={parte} /> : <Portada />}
    </div>
  )
}
