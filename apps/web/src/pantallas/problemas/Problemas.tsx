/** Lo que la gente de Electsun ha contado, de lo último a lo más viejo. Lo leen la oficina y los administradores. */
import { useState } from 'react'
import { usar, useRecuerdo } from '../../contexto'
import { contados, marcaArreglado, type Aviso, type Estado } from '../../datos/problemas.ts'
import { iniciales } from '../../datos/negocio.ts'
import { Icono } from '../../iconos'
import { Carga, Grupo } from '../../ui/base'
import { Marco, useSel } from '../admin/Pantallas'
import { Datos, Nada } from '../campo/comun'
import { FotoApi } from '../../ui/FotoApi.tsx'

const PANTALLAS: Record<string, string> = { '': 'Inicio', sistemas: 'Sistemas', taller: 'Taller', clientes: 'Clientes', cliente: 'Cliente', alta: 'Alta de cliente', agenda: 'Agenda', visita: 'Visita', visitas: 'Visitas', tecnicos: 'Técnicos', alertas: 'Alertas', links: 'Electsun Link', garantias: 'Por vencer', equipos: 'Catálogo', rendimiento: 'Rendimiento', solicitudes: 'Solicitudes', cotizaciones: 'Cotizaciones', cobros: 'Cobros', contratos: 'Contratos', ajustes: 'Ajustes', ayuda: 'Ayuda', problemas: 'Problemas' }
/** En palabras, con el sistema si era de uno: «Visita, Villa Naco». */
const donde = (a: Aviso) => { const [, p = '', de] = a.pantalla.split('/'), que = p === 'sistemas' && de ? 'Ficha' : PANTALLAS[p] ?? a.pantalla; return [que, a.sistema].filter(Boolean).join(', ') }
/** El sistema operativo y el navegador, de lo que el aparato dice de sí mismo. */
function aparato(t: string): string {
  const so = /iPad/.test(t) ? 'iPad' : /iPhone/.test(t) ? 'iPhone' : /Android/.test(t) ? 'Android' : /Windows/.test(t) ? 'Windows' : /Mac OS X/.test(t) ? 'Mac' : /Linux/.test(t) ? 'Linux' : ''
  const n = /(Edg|EdgA|EdgiOS)\/(\d+)/.exec(t) ?? /(SamsungBrowser)\/(\d+)/.exec(t) ?? /(Firefox|FxiOS)\/(\d+)/.exec(t) ?? /(CriOS|Chrome)\/(\d+)/.exec(t) ?? /(Version)\/(\d+).*Safari/.exec(t)
  const nombre = !n ? '' : n[1]!.startsWith('Edg') ? 'Edge' : n[1] === 'SamsungBrowser' ? 'Samsung' : n[1] === 'FxiOS' ? 'Firefox' : n[1] === 'CriOS' || n[1] === 'Chrome' ? 'Chrome' : n[1] === 'Version' ? 'Safari' : n[1]!
  return [so, nombre && `${nombre} ${n![2]}`].filter(Boolean).join(', ') || t.slice(0, 60) || '—'
}

export function Problemas() {
  const { ir, ancha } = usar()
  const [estado, poner] = useRecuerdo<Estado>('problemas.estado', 'abiertos'), [paginas, ver] = useState(1)
  const P = contados(estado, paginas), L = typeof P === 'object' && P ? P.L : []
  const [id, elegir, cerrar] = useSel(L[0]?.id ?? null), a = L.find((q) => q.id === id)
  const lista = <><Grupo v={estado} poner={(v) => { poner(v); ver(1) }} de={[['abiertos', typeof P === 'object' && P ? `Por arreglar (${P.quedan})` : 'Por arreglar'], ['arreglados', 'Arreglados']]} nombre="Cuáles" />
    <div className="bloque"><div className="celda cu-lista">{P === null ? <Carga /> : typeof P === 'string' ? <p className="cu-nota">{P}</p> : !L.length ? <p className="cu-nota tinta2">{estado === 'abiertos' ? 'Nada por arreglar.' : 'Ninguno arreglado.'}</p> : L.map((q) => <button type="button" key={q.id} className="cu-fila pb-fila" aria-pressed={id === q.id} onClick={() => elegir(q.id)}><span className="cu-letras" aria-hidden>{iniciales(q.quien)}</span><span className="crece"><b className="corta">{q.texto}</b><small className="tinta2 corta">{q.quien} · {q.cuando}</small><small className="tinta2 corta">{donde(q)}</small></span>{q.foto && <Icono n="foto" t={18} />}<Icono n="derecha" t={20} /></button>)}
      {typeof P === 'object' && P?.mas && <button type="button" className="ver-mas" onClick={() => ver(paginas + 1)}>Ver más<Icono n="abajo" t={18} /></button>}</div></div></>
  return <Marco titulo="Problemas" nombre="Problema" clase="cu pb" cerrar={cerrar} atras={() => ir({ id: 'ajustes' })} lista={lista} detalle={a ? <Uno key={a.id} a={a} cerrar={cerrar} /> : ancha && P && !L.length && typeof P === 'object' ? <Nada t="Nada que mirar" /> : null} />
}

function Uno({ a, cerrar }: { a: Aviso; cerrar: () => void }) {
  const { avisar, verSistema } = usar(), [va, ir] = useState(false)
  const marca = async () => {
    ir(true); const si = !a.arreglado, mal = await marcaArreglado(a.id, si); ir(false)
    if (mal) return avisar(mal)
    avisar(si ? 'Arreglado' : 'Vuelve a estar por arreglar', () => void marcaArreglado(a.id, !si).then((m) => { if (m) avisar(m) })); cerrar()
  }
  return <div className="bloque cu-una"><div className="celda cu-f">
    <div className="fila" style={{ gap: 12 }}><span className="cu-letras" aria-hidden>{iniciales(a.quien)}</span><span className="crece"><b className="subtitulo">{a.quien}</b><small className="etiqueta tinta2">{a.papel} · {a.cuando}</small></span></div>
    <p className="pb-texto">{a.texto}</p>
    {a.foto && <a className="pb-grande" href={a.foto} target="_blank" rel="noreferrer"><FotoApi src={a.foto} alt="La foto que mandó" loading="lazy" /></a>}
    <Datos d={[['Dónde', donde(a)], ['Dirección', a.pantalla], ['Aparato', aparato(a.agente)], ['Pantalla', `${a.tamano}, ${a.tema === 'noche' ? 'de noche' : 'de día'}`], ['Señal', a.conSenal ? 'Con señal' : 'Sin señal'], ['Versión', a.version]]} />
    <section className="pb-err" aria-label="Últimos errores"><h3 className="etiqueta tinta2">Últimos errores</h3>{a.errores.length ? <ul>{[...a.errores].reverse().map((e, i) => <li key={i}><code>{e.que}</code><small className="tinta2">{[e.codigo === null ? null : e.codigo === 0 ? 'sin respuesta' : e.codigo, e.veces > 1 ? `${e.veces} veces` : null, e.cuando].filter((q) => q !== null).join(' · ')}</small></li>)}</ul> : <p className="tinta2">Ninguno</p>}</section>
    {a.arreglado && <p className="pildora bien pb-quien"><Icono n="hecho" t={14} />Arreglado · {a.arreglado}</p>}
  </div>
  {/* Pegado abajo: se marca sin tener que bajar hasta el final. */}
  <div className="celda ad-acc"><div className="fila">{a.sistemaId && a.sistema && <button type="button" className="bt tono" onClick={() => verSistema(a.sistemaId!)}>Ver sistema</button>}<button type="button" className={`bt crece ${a.arreglado ? 'tono' : 'en-sol'}`} disabled={va} onClick={() => void marca()}>{a.arreglado ? 'Volver a abrir' : 'Arreglado'}</button></div></div></div>
}
