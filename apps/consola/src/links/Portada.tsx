import { useRef, useState, type FormEvent } from 'react'
import { Latidos } from '../bus/Latidos'
import { CINTA_VACIA } from '../bus/cinta'
import { hace } from '../palabras'
import { Boton, Dato } from '../ui/piezas'
import { Signo } from '../ui/Signo'
import { como, inversorDe, Sello } from './comun'
import { anadir, ir, useLinks, type Ficha, type ListaLinks } from './datos'

function Tarjeta({ f }: { f: Ficha }) {
  const v = f.vista, c = como(f), visto = v?.equipo?.visto
  return (
    <a className="tarjeta-link" href={`#/links/${f.id}`} data-tono={c.tono}>
      <header><h2>{f.nombre}</h2><Sello o={v?.origen} /></header>
      <p className="fase">{c.signo ? <Signo n={c.signo} t={18} /> : null}{c.texto}</p>
      <Latidos cinta={CINTA_VACIA} vueltas={f.esta ? v?.enlace?.reciente : undefined} cuantos={28} />
      <dl>
        <Dato nombre="Inversor">{inversorDe(v) ?? '—'}</Dato>
        <Dato nombre="Último dato">{visto ? hace(visto) : '—'}</Dato>
        <Dato nombre="Link">{v?.link ?? '—'}</Dato>
        <Dato nombre="Versión">{v?.version ?? '—'}</Dato>
      </dl>
    </a>
  )
}

function Anadir({ caminos, alAnadir }: { caminos: ListaLinks['caminos']; alAnadir: () => void }) {
  const d = useRef<HTMLDialogElement>(null), [puerto, ponerPuerto] = useState('8092'), [nombre, ponerNombre] = useState(''), [mal, ponerMal] = useState<string | null>(null)
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    try { const f = await anadir(Number(puerto), nombre); d.current?.close(); alAnadir(); ir('links', f.id) } catch (x) { ponerMal((x as Error).message) }
  }
  return (
    <>
      <Boton n="mas" clase="principal" alTocar={() => { ponerMal(null); d.current?.showModal() }}>Añadir</Boton>
      <dialog ref={d} className="anadir" aria-labelledby="anadir-t" onClick={(e) => { if (e.target === d.current) d.current?.close() }}>
        <form onSubmit={(e) => void enviar(e)}>
          <header><h2 id="anadir-t">Añadir un Link</h2><Boton n="cerrar" etiqueta="Cerrar" clase="claro chico" alTocar={() => d.current?.close()} /></header>
          <fieldset>
            <legend>En este ordenador</legend>
            <label>Puerto<input inputMode="numeric" pattern="\d{4,5}" required value={puerto} onChange={(e) => ponerPuerto(e.target.value)} /></label>
            <label>Nombre<input maxLength={40} value={nombre} placeholder="Opcional" onChange={(e) => ponerNombre(e.target.value)} /></label>
            <button type="submit" className="bt principal">Añadir</button>
          </fieldset>
          {mal ? <p role="alert" className="mal"><Signo n="falla" t={18} />{mal}</p> : null}
          <ul className="otros-caminos" aria-label="Todavía no">{caminos.filter((c) => !c.hecho).map((c) => <li key={c.id}><Signo n={c.id === 'usb' ? 'usb' : c.id === 'bluetooth' ? 'bluetooth' : 'internet'} t={20} />{c.nombre}<small>Todavía no</small></li>)}</ul>
        </form>
      </dialog>
    </>
  )
}

export function Portada() {
  const { dato: l, error, traer } = useLinks()
  return (
    <main className="hoja-app">
      <header className="cabeza"><h1>Links</h1>{l ? <Anadir caminos={l.caminos} alAnadir={() => void traer()} /> : null}</header>
      {error ? <p role="alert" className="mal"><Signo n="falla" t={18} />El servidor de la app no responde</p> : null}
      {l?.sinEmular ? <p role="alert" className="mal"><Signo n="alerta" t={18} />Sin Links emulados: {l.sinEmular}</p> : null}
      <div className="tarjetas">{l?.links.map((f) => <Tarjeta key={f.id} f={f} />)}</div>
    </main>
  )
}
