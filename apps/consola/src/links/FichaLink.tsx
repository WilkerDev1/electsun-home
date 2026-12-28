import { metricaDe, type Perfil, type VistaLink } from '@electsun/contratos'
import { useEffect, useState, type ReactNode } from 'react'
import { horaEn } from '@/formato'
import { SANTO_DOMINGO } from '@/sol'
import type { Cinta } from '../bus/cinta'
import { GRUPOS, grupoDe, ORDEN } from '../bus/grupos'
import { Instrumento } from '../bus/Instrumento'
import { Dudoso } from '../bus/Lecturas'
import { copiar } from '../datos'
import { DatoRitmo, DatosEnlace, LaMaquina, PulsoLink, Senal } from '../equipos/LinkPorDentro'
import { hace } from '../palabras'
import { dicho, leer, type Dato as Dato_ } from '../real/leido'
import { Boton, Dato, useCaja } from '../ui/piezas'
import { Signo, type NombreSigno } from '../ui/Signo'
import { como, inversorDe, Sello } from './comun'
import { ir, probar, quitar, useLink, type Apunte, type Ficha } from './datos'

const PARTES = [
  { id: 'conexion', nombre: 'Conexión' }, { id: 'inversor', nombre: 'Inversor' }, { id: 'cable', nombre: 'Cable' }, { id: 'registro', nombre: 'Registro' }, { id: 'pruebas', nombre: 'Pruebas' }, { id: 'version', nombre: 'Versión' },
] as const
type Parte = (typeof PARTES)[number]['id']
const hora = (iso: string) => horaEn(iso, SANTO_DOMINGO.zonaHoraria)
const Celda = ({ titulo, children, ancha }: { titulo: string; children: ReactNode; ancha?: boolean }) => <section className="celda-app" data-ancha={ancha || undefined}><h2>{titulo}</h2>{children}</section>

function Conexion({ f, v, cinta }: { f: Ficha; v: VistaLink; cinta: Cinta }) {
  const e = v.enlace, b = v.busqueda
  return (
    <div className="celdas-app">
      <Celda titulo="Con el inversor">
        {e ? <Senal e={e} ahora={Date.parse(v.ts)} /> : null}
        <PulsoLink enlace={e} cinta={cinta} voz="Ver el cable" alAbrir={() => ir('links', f.id, 'cable')} />
        {b ? <ol className="busqueda" aria-label="Lo que prueba">{b.lista.map((x, i) => <li key={i} data-ahora={i === b.van || undefined} data-hecho={i < b.van || undefined}>{x.baudios}<small>{x.id === null ? 'Luxpower' : `ID ${x.id}`}</small></li>)}</ol> : null}
        <dl>
          <Dato nombre="Por">{e ? { bluetooth: 'Bluetooth', cable: 'RS485', red: 'Red' }[e.via] : '—'}</Dato>
          <DatoRitmo pedido={v.ritmoS} enlace={e} />
          {e ? <DatosEnlace e={e} leyendo={v.fase === 'leyendo'} /> : null}
        </dl>
      </Celda>
      <Celda titulo="El Link">
        <dl>
          <Dato nombre="Está así desde">{hora(v.desde)}</Dato>
          <Dato nombre="Reloj">{v.reloj?.enHora === false ? 'Sin hora' : 'En hora'}</Dato>
          <Dato nombre="Servidor">{v.servidor.conectado ? 'Conectado' : f.camino === 'emulado' ? 'No usa' : 'Sin conexión'}</Dato>
          {v.servidor.enCola ? <Dato nombre="Por enviar">{v.servidor.enCola.toLocaleString('en-US')}</Dato> : null}
          <Dato nombre="Lecturas">{v.vueltas.buenas.toLocaleString('en-US')}</Dato>
          {v.vueltas.mudas ? <Dato nombre="Sin respuesta">{v.vueltas.mudas.toLocaleString('en-US')}</Dato> : null}
          {v.vueltas.mezcladas ? <Dato nombre="De otro equipo">{v.vueltas.mezcladas.toLocaleString('en-US')}</Dato> : null}
        </dl>
        {v.maquina ? <LaMaquina m={v.maquina} simulado={f.camino === 'emulado' || v.origen === 'emulado'} /> : null}
      </Celda>
    </div>
  )
}

function Inversor({ v, perfil }: { v: VistaLink; perfil: Perfil | null }) {
  const q = v.equipo, l = leer(v, perfil, Date.parse(v.ts)), nombres = new Map([...(perfil?.registros ?? []), ...(perfil?.derivados ?? [])].map((r) => [r.clave, r.descripcion])), unidades = new Map(perfil?.registros.map((r) => [r.clave, r.unidad]))
  // Lo que solo vive en este protocolo no está entre las métricas: su unidad la dice el registro.
  const conUnidad = (d: Dato_) => { const u = unidades.get(d.clave); return dicho(d) + (u && u !== 'hora' && typeof d.valor === 'number' && !metricaDe(d.clave)?.unidad ? (u === '%' ? '%' : ` ${u}`) : '') }
  if (!q) return <p className="nada">Aún no se ha reconocido ningún inversor</p>
  return (
    <div className="celdas-app">
      <Celda titulo={inversorDe(v)!}>
        <dl>
          <Dato nombre="Protocolo">{q.perfil ? <a href={`#/protocolos/${q.perfil}`}>{q.perfil} {q.perfilVersion}</a> : 'Ninguno'}</Dato>
          <Dato nombre="Serie">{q.serie ?? '—'}</Dato>
          <Dato nombre="Firmware">{q.firmware ?? '—'}</Dato>
          <Dato nombre="Puerto">{q.puerto ? `${q.puerto.baudios} 8${q.puerto.paridad}, ID ${q.puerto.idModbus}` : '—'}</Dato>
          <Dato nombre="Último dato">{hace(q.visto, Date.parse(v.ts))}</Dato>
        </dl>
        {v.avisos.length ? <ul className="avisos-app">{v.avisos.map((a) => <li key={`${a.tipo}${a.codigo}`} data-grave={a.gravedad}><Signo n={a.gravedad === 'critica' ? 'falla' : 'alerta'} t={18} /><span>{a.texto}<small>{a.codigo}, desde {hora(a.ts)}</small></span></li>)}</ul> : null}
        {q.candidatos.length > 1 ? <><h3>Por qué este</h3><dl>{[...q.candidatos].sort((a, b) => b.puntos - a.puntos).map((c) => <Dato key={c.perfil} nombre={c.perfil}>{c.puntos}</Dato>)}</dl></> : null}
      </Celda>
      <div className="grupos">
        {ORDEN.map((g) => ({ g, suyos: l.todos.filter((d) => grupoDe(d.clave) === g) })).filter((x) => x.suyos.length).map(({ g, suyos }) => (
          <Celda key={g} titulo={GRUPOS[g].nombre}><dl>{suyos.map((d) => <div key={d.clave} className="dato" data-viejo={d.viejo || undefined}><dt>{nombres.get(d.clave) ?? d.clave}</dt><dd><Dudoso si={v.origen === 'real' && !d.verificado}>{conUnidad(d)}</Dudoso>{d.viejo ? <small>{hace(new Date(d.ts).toISOString(), l.ahora)}</small> : null}</dd></div>)}</dl></Celda>
        ))}
      </div>
    </div>
  )
}

function Cable({ v, cinta, perfil }: { v: VistaLink; cinta: Cinta; perfil: Perfil | null }) {
  const [ref, { ancho }] = useCaja<HTMLDivElement>()
  return <div ref={ref} className="cable-app" data-forma={ancho > 1040 ? 'columnas' : 'pila'}><Instrumento cinta={cinta} perfil={perfil} real={v.origen === 'real'} formas={ancho > 1040 ? 'columnas' : 'pila'} nadie={<p className="nada">No pasa nada por el cable</p>} /></div>
}

const SIGNO: Record<Apunte['que'], NombreSigno> = { fase: 'ahora', dice: 'nodo', conexion: 'enchufe' }
function Registro({ x }: { x: readonly Apunte[] }) {
  const [copiado, poner] = useState(false)
  useEffect(() => { if (!copiado) return; const t = setTimeout(() => poner(false), 2000); return () => clearTimeout(t) }, [copiado])
  return (
    <section className="celda-app registro">
      <header><h2>Desde que se abrió la app</h2><Boton n={copiado ? 'listo' : 'copiar'} clase="claro chico" alTocar={() => void copiar(x.map((a) => `${a.ts}  ${a.texto}`).join('\n')).then(poner)}>{copiado ? 'Copiado' : 'Copiar'}</Boton></header>
      <ol>{[...x].reverse().map((a) => <li key={a.n} data-mal={a.mal}><time dateTime={a.ts}>{hora(a.ts)}</time><Signo n={a.mal ? 'falla' : SIGNO[a.que]} t={18} /><span>{a.texto}</span></li>)}</ol>
    </section>
  )
}

function Pruebas({ f }: { f: Ficha }) {
  const [mal, ponerMal] = useState<string | null>(null), r = f.pruebas ?? [], malas = r.filter((x) => x.bien === false).length, dudas = r.filter((x) => x.bien === null).length
  return (
    <section className="celda-app pruebas">
      <header>
        <h2 role="status">{f.probando ? 'Probando' : !f.pruebas ? 'Sin probar' : malas ? 'No pasa' : dudas ? 'Sin terminar' : 'Pasa'}</h2>
        <Boton n="seguir" clase="principal chico" disabled={f.probando || !f.esta} alTocar={() => { ponerMal(null); void probar(f.id).catch((e: Error) => ponerMal(e.message)) }}>{f.pruebas ? 'Repetir' : 'Probar'}</Boton>
      </header>
      {f.camino === 'emulado' ? <p className="nota">Suelta el cable unos segundos para ver si vuelve</p> : null}
      {mal ? <p role="alert" className="mal">{mal}</p> : null}
      <ul>{r.map((x) => <li key={x.que} data-bien={x.bien === null ? 'nose' : x.bien}><Signo n={x.bien === null ? 'menos' : x.bien ? 'listo' : 'falla'} t={20} /><b>{x.que}</b><span>{x.dato}</span></li>)}{f.probando ? <li className="en-curso"><i aria-hidden /></li> : null}</ul>
    </section>
  )
}

const SABE: Record<string, string> = { estado: 'Contar cómo está', perfil: 'Dar su protocolo', vivo: 'Avisar en vivo' }
function Version({ f, v }: { f: Ficha; v: VistaLink }) {
  const [mal, ponerMal] = useState(false)
  return (
    <div className="celdas-app">
      <Celda titulo={v.link}>
        <dl>
          <Dato nombre="Versión del Link">{v.version}</Dato>
          <Dato nombre="Habla">Electsun Link {v.v}</Dato>
          <Dato nombre="Sabe">{v.sabe?.map((s) => SABE[s] ?? s).join(', ') ?? 'No lo dice'}</Dato>
          <Dato nombre="Protocolo del inversor">{v.equipo?.perfil ? <a href={`#/protocolos/${v.equipo.perfil}`}>{v.equipo.perfil} {v.equipo.perfilVersion}</a> : '—'}</Dato>
          {f.puerto ? <Dato nombre="Ventana">127.0.0.1:{f.puerto}</Dato> : null}
        </dl>
        {f.camino === 'ventana' ? <Boton clase="claro" n="cerrar" alTocar={() => void quitar(f.id).then(() => ir('links'), () => ponerMal(true))}>Quitar de la lista</Boton> : null}
        {mal ? <p role="alert" className="mal">No se pudo quitar</p> : null}
      </Celda>
    </div>
  )
}

export function FichaLink({ id, parte }: { id: string; parte: string | undefined }) {
  const { ficha: f, apuntes, cinta, perfil, cortada } = useLink(id), p: Parte = PARTES.find((x) => x.id === parte)?.id ?? 'conexion'
  if (!f) return <main className="hoja-app"><header className="cabeza"><a className="ic claro" href="#/links" aria-label="Volver a los Links"><Signo n="atras" /></a><h1>{cortada ? 'No está ese Link' : <span className="solo-voz">Abriendo</span>}</h1></header></main>
  const v = f.vista, c = como(f)
  return (
    <main className="hoja-app" data-parte={p}>
      <header className="cabeza">
        <a className="ic claro" href="#/links" aria-label="Volver a los Links"><Signo n="atras" /></a>
        <h1>{f.nombre}</h1><Sello o={v?.origen} />
        <p className="fase" data-tono={c.tono} role="status">{c.signo ? <Signo n={c.signo} t={18} /> : null}{cortada ? 'La app perdió su servidor' : c.texto}</p>
        {f.planta ? <a className="bt claro chico" href={`#/plantas/${f.planta}`}><Signo n="casa" t={18} />Ver la planta</a> : null}
      </header>
      <nav className="partes" aria-label="Partes del Link">{PARTES.map((x) => <a key={x.id} href={`#/links/${encodeURIComponent(id)}/${x.id}`} aria-current={x.id === p ? 'page' : undefined}>{x.nombre}</a>)}</nav>
      {p === 'registro' ? <Registro x={apuntes} /> : p === 'pruebas' ? <Pruebas f={f} /> : !v ? <><p className="nada">{c.texto}</p>{f.camino === 'ventana' ? <Boton clase="claro" n="cerrar" alTocar={() => void quitar(f.id).then(() => ir('links'))}>Quitar de la lista</Boton> : null}</>
        : <div className="contenido" data-vieja={!f.esta || undefined}>{p === 'conexion' ? <Conexion f={f} v={v} cinta={cinta} /> : p === 'inversor' ? <Inversor v={v} perfil={perfil} /> : p === 'cable' ? <Cable v={v} cinta={cinta} perfil={perfil} /> : <Version f={f} v={v} />}</div>}
    </main>
  )
}
