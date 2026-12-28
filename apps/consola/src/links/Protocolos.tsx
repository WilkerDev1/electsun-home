import type { Registro } from '@electsun/contratos'
import { useDeferredValue, useMemo, useState } from 'react'
import { GRUPOS, grupoDe, ORDEN, type Grupo } from '../bus/grupos'
import { Boton, Dato } from '../ui/piezas'
import { Signo } from '../ui/Signo'
import { emular, ir, useLinks, useProtocolo, useProtocolos, type FichaProtocolo, type ResumenProtocolo, type Via } from './datos'

const VIAS: Record<Via, string> = { rs485: 'RS485', bluetooth: 'Bluetooth', propia: 'Trama propia' }
const LUGARES: Record<string, string> = { villa: 'Villa', casa: 'Casa', finca: 'Finca' }
const CONFIANZA: Record<Registro['confianza'], string> = { equipo_real: 'Equipo real', varias: 'Varias fuentes', una: 'Una fuente', dudosa: 'Dudosa' }
const CLASES = { propio: 'Propio', fabricante: 'Del fabricante', abierto: 'Proyecto abierto', foro: 'Foro' } as const
const hexa = (n: number) => `0x${n.toString(16).toUpperCase().padStart(4, '0')}`
const fecha = (iso: string) => new Intl.DateTimeFormat('es-DO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))

const Visto = ({ p }: { p: ResumenProtocolo }) => {
  const n = Math.max(0, ...p.vistos.map((v) => v.cuantos))
  return <span className="visto" data-n={n > 0 || undefined}><i aria-hidden><b style={{ width: `${(n / p.registros) * 100}%` }} /></i>{n ? `${n} de ${p.registros}` : 'Solo en papeles'}{n ? <small>{p.vistos.map((v) => v.modelo).join(', ')}</small> : null}</span>
}

export function ListaProtocolos() {
  const { dato: d, error } = useProtocolos(), { dato: l } = useLinks()
  const usan = (id: string) => l?.links.filter((x) => x.esta && x.vista?.equipo?.perfil === id) ?? []
  return (
    <main className="hoja-app">
      <header className="cabeza"><h1>Protocolos</h1></header>
      {error ? <p role="alert" className="mal"><Signo n="falla" t={18} />El servidor de la app no responde</p> : null}
      {d ? <>
        <section className="celda-app"><h2>De los inversores</h2>
          <div className="tabla-app" tabIndex={0} role="region" aria-label="Protocolos de los inversores"><table>
            <thead><tr><th>Marca</th><th>Por dónde</th><th>Versión</th><th>Visto en un equipo real</th><th>Lo están usando</th></tr></thead>
            <tbody>{d.equipos.map((p) => <tr key={p.id}>
              <td><a href={`#/protocolos/${p.id}`}>{p.marca}</a><small>{p.familia}</small></td>
              <td>{p.vias.map((v) => VIAS[v]).join(', ')}</td><td>{p.version}</td><td><Visto p={p} /></td>
              <td>{usan(p.id).map((x) => x.nombre).join(', ') || '—'}</td>
            </tr>)}</tbody>
          </table></div>
        </section>
        <section className="celda-app"><h2>El nuestro</h2>
          <div className="celdas-app dos">
            <div><h3>Electsun Link {d.propio.version}, con esta app</h3><dl>{d.propio.servicio.map((x) => <Dato key={x.que} nombre={x.que}>{x.texto}</Dato>)}</dl></div>
            <div><h3>Con el servidor, por MQTT</h3><dl>{d.propio.servidor.map((x) => <Dato key={x.que} nombre={x.que}>{x.texto}</Dato>)}</dl></div>
          </div>
        </section>
      </> : null}
    </main>
  )
}

function Registros({ f }: { f: FichaProtocolo }) {
  const [texto, escribir] = useState(''), [grupo, elegir] = useState<Grupo | 'todo'>('todo'), busca = useDeferredValue(texto).trim().toLowerCase(), rs = f.perfil.registros
  const vistos = useMemo(() => new Set((f.perfil.variantes ?? []).flatMap((v) => v.vistos?.claves ?? [])), [f])
  const nombre = useMemo(() => new Map(f.fuentes.map((x) => [x.ruta, x.nombre])), [f])
  const filas = useMemo(() => rs.filter((r) => (grupo === 'todo' || grupoDe(r.clave) === grupo) && (!busca || `${r.clave} ${r.descripcion} ${r.direccion} ${hexa(r.direccion)}`.toLowerCase().includes(busca))).sort((a, b) => a.funcion - b.funcion || a.direccion - b.direccion), [rs, grupo, busca])
  return (
    <section className="celda-app">
      <header><h2>Registros<small>{filas.length === rs.length ? rs.length : `${filas.length} de ${rs.length}`}</small></h2><label className="buscar"><Signo n="buscar" t={18} /><span className="solo-voz">Buscar un registro</span><input type="search" value={texto} placeholder="Nombre o dirección" onChange={(e) => escribir(e.target.value)} /></label></header>
      <div className="filtros" role="group" aria-label="Qué registros"><button type="button" aria-pressed={grupo === 'todo'} onClick={() => elegir('todo')}>Todo</button>{ORDEN.filter((g) => rs.some((r) => grupoDe(r.clave) === g)).map((g) => <button key={g} type="button" data-grupo={g} aria-pressed={grupo === g} onClick={() => elegir(grupo === g ? 'todo' : g)}><Signo n={GRUPOS[g].signo} t={16} />{GRUPOS[g].nombre}</button>)}</div>
      <div className="tabla-app alta" tabIndex={0} role="region" aria-label="Registros"><table>
        <thead><tr><th>Dirección</th><th>Qué es</th><th>Tipo</th><th>Escala</th><th>Certeza</th><th>Fuentes</th></tr></thead>
        <tbody>{filas.map((r) => <tr key={r.clave}>
          <td className="num">{r.direccion}<small>{hexa(r.direccion)}, F{r.funcion}</small></td>
          <td>{r.descripcion}<small>{r.clave}</small>{r.notas ? <small className="nota">{r.notas}</small> : null}</td>
          <td>{r.tipo}{r.byte ? <small>{r.byte}</small> : null}</td>
          <td className="num">{r.tipo === 'ascii' || r.tipo === 'bits' || r.enums ? '—' : <>× {r.escala}{r.desplazamiento ? ` ${r.desplazamiento > 0 ? '+' : '−'} ${Math.abs(r.desplazamiento)}` : ''}{r.unidad ? ` ${r.unidad}` : ''}</>}</td>
          <td><span className="certeza" data-c={vistos.has(r.clave) ? 'equipo_real' : r.confianza}>{vistos.has(r.clave) ? CONFIANZA.equipo_real : CONFIANZA[r.confianza]}</span></td>
          <td><small>{r.fuentes.map((x) => nombre.get(x) ?? x).join(', ')}</small></td>
        </tr>)}</tbody>
      </table></div>
    </section>
  )
}

export function FichaDeProtocolo({ id }: { id: string }) {
  const { dato: f, error, traer } = useProtocolo(id), { dato: l } = useLinks(), [poniendo, ponerPoniendo] = useState<string | null>(null), [mal, ponerMal] = useState<string | null>(null)
  if (!f) return <main className="hoja-app"><header className="cabeza"><a className="ic claro" href="#/protocolos" aria-label="Volver a los protocolos"><Signo n="atras" /></a><h1>{error ? 'No está ese protocolo' : <span className="solo-voz">Abriendo</span>}</h1></header></main>
  const c = f.perfil.comunicacion, usan = l?.links.filter((x) => x.esta && x.vista?.equipo?.perfil === id) ?? []
  const poner = async (planta: string, combinacion: string) => {
    ponerPoniendo(`${planta}/${combinacion}`); ponerMal(null)
    try { await emular(planta, combinacion); await traer(); ir('links', planta) } catch (e) { ponerMal((e as Error).message) } finally { ponerPoniendo(null) }
  }
  const cuantos = (n: number, uno: string, varios: string) => (n ? `${n} ${n === 1 ? uno : varios}` : null)
  return (
    <main className="hoja-app">
      <header className="cabeza"><a className="ic claro" href="#/protocolos" aria-label="Volver a los protocolos"><Signo n="atras" /></a><h1>{f.marca}</h1><p className="fase">{f.id} {f.version}</p></header>
      <div className="celdas-app tres">
        <section className="celda-app"><h2>{f.familia}</h2>
          <dl>
            <Dato nombre="Modelos">{f.modelos.join(', ')}</Dato>
            {f.hereda ? <Dato nombre="Parte de"><a href={`#/protocolos/${f.hereda}`}>{f.hereda}</a></Dato> : null}
            <Dato nombre="Tipo">{f.tipoSistema === 'hibrido' ? 'Híbrido' : 'Inyección'}</Dato>
            <Dato nombre="Por dónde">{f.vias.map((v) => VIAS[v]).join(', ')}</Dato>
            <Dato nombre="Puerto">{c.baudios.join(' o ')} 8{c.paridad}{c.bitsParada}, ID {c.ids.join(', ')}</Dato>
            <Dato nombre="Pausa">{c.pausaMs} ms</Dato>
            <Dato nombre="En un equipo real"><Visto p={f} /></Dato>
            <Dato nombre="Lo están usando">{usan.length ? usan.map((x) => x.nombre).join(', ') : '—'}</Dato>
            {f.vedados.map((v) => <Dato key={v.desde} nombre="No se lee">{hexa(v.desde)} a {hexa(v.hasta)}<small>{v.que}</small></Dato>)}
          </dl>
        </section>
        <section className="celda-app"><h2>Emular</h2>
          {f.plantas.length ? <ul className="emular">{f.plantas.map((p) => { const k = `${p.planta}/${p.combinacion}`; return <li key={k}><span>{LUGARES[p.escena] ?? p.planta}<small>{p.modelo}</small></span>{p.puesta ? <a className="bt claro chico" href={`#/links/${p.planta}`}>Puesto<Signo n="delante" t={16} /></a> : <Boton clase="claro chico" disabled={poniendo !== null} alTocar={() => void poner(p.planta, p.combinacion)}>{poniendo === k ? 'Poniendo' : 'Poner'}</Boton>}</li> })}</ul>
            : <p className="nada">Ninguna planta lo lleva</p>}
          {mal ? <p role="alert" className="mal"><Signo n="falla" t={18} />{mal}</p> : null}
        </section>
        <section className="celda-app"><h2>De dónde salió</h2>
          <ul className="fuentes">{f.fuentes.map((x) => <li key={x.ruta}><span>{x.nombre}<small>{x.clase === 'propio' ? CLASES.propio : `${CLASES[x.clase]}, ${x.licencia ?? 'sin licencia'}`}</small></span>{x.confidencial ? <em className="sello">Confidencial</em> : null}<b>{x.registros}</b></li>)}</ul>
        </section>
      </div>
      {f.versiones.length ? <section className="celda-app"><h2>Versiones</h2><ol className="versiones">{f.versiones.map((v, i) => {
        const que = [cuantos(v.nuevos.length, 'nuevo', 'nuevos'), cuantos(v.quitados.length, 'quitado', 'quitados'), cuantos(v.cambiados.length, 'cambiado', 'cambiados'), cuantos(v.vistos.length, 'visto en real', 'vistos en real')].filter(Boolean).join(', ')
        const claves = [...v.nuevos.map((k) => `+ ${k}`), ...v.quitados.map((k) => `− ${k}`), ...v.cambiados]
        return <li key={v.version}><b>{v.version}</b><time dateTime={v.fecha}>{fecha(v.fecha)}</time>{claves.length ? <details><summary>{que}</summary><code>{claves.join('\n')}</code></details> : <span>{i === f.versiones.length - 1 ? `${v.registros} registros${que ? `, ${que}` : ''}` : que || 'Sin cambios en los registros'}</span>}</li>
      })}</ol></section> : null}
      <Registros f={f} />
    </main>
  )
}
