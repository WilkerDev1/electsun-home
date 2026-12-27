import { AnimatePresence, motion } from 'motion/react'
import { ponPedido } from '../datos/vinculo.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { muelles } from '../../tokens'
import { demo, HORAS, usarQuieto } from '../contexto'
import { FLOTA, JORNADA, NOMBRE_ESTADO } from '../datos/flota.ts'
import { SISTEMAS } from '../datos/sistemas.ts'
import { reloj } from '../datos/modelo.ts'
import { Vista } from '../escena/Escena'
import { Icono, type NombreIcono } from '../iconos'
import { quieto } from '../movimiento'
import { filasClientes } from '../datos/clientes.ts'
import { useNegocio } from '../pantallas/admin/comun'
import { bajarCsv } from './csv'
import { cabeEnMenu, enBuscador, navega } from './Navegacion'
import { useAtras } from './atras.ts'

interface Hallado { id: string; grupo: string; n: NombreIcono; t: string; d?: string; mal?: boolean; vista?: React.ReactNode; al: () => void; busca: string }
const llano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
/** Buscador global: sistemas, clientes, equipos, visitas, pantallas y acciones. Ctrl K o /. Todo con el teclado. */
export function Buscador() {
  const c = usarQuieto(), S = useNegocio(), { buscador, ponerBuscador, papel } = c, [q, poner] = useState(''), [i, elegir] = useState(0), lista = useRef<HTMLDivElement>(null), vez = useRef(0), abierto = useRef(false), antes = useRef<Element | null>(null)
  const caja = useRef<HTMLDivElement>(null); useAtras(buscador, () => ponerBuscador(false), { nodo: caja, que: 'hoja' })
  // Cada apertura es una pieza nueva: si se reabre mientras la anterior aún se va, entra limpia y con el foco.
  if (buscador !== abierto.current) { abierto.current = buscador; if (buscador) { vez.current++; antes.current = document.activeElement } }
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ponerBuscador(true) } else if (e.key === '/' && !(e.target as Element).matches('input,textarea')) { e.preventDefault(); ponerBuscador(true) } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [ponerBuscador])
  useEffect(() => { poner(''); elegir(0); if (!buscador) return; return () => { const a = antes.current as HTMLElement | null; (a && a !== document.body && a.isConnected ? a : document.querySelector<HTMLElement>('.e-busca'))?.focus({ preventScroll: true }) } }, [buscador])
  const todo = useMemo<Hallado[]>(() => {
    const r: Omit<Hallado, 'busca'>[] = []
    if (papel === 'cliente') { for (const s of SISTEMAS) r.push({ id: s.id, grupo: 'Tus sistemas', n: 'casa', t: s.nombre, d: s.sector, vista: <Vista escena={s.escena} tipo={s.tipo} hora={c.ahora} ancho={360} zoom={1.4} />, al: () => c.ponerSistema(s.id) }); for (const e of c.sistema.equipos) r.push({ id: 'e' + e.id, grupo: 'Equipos', n: e.id === 'paneles' ? 'panel' : e.id, t: e.nombre, d: `${e.marca} ${e.modelo}`, al: () => { c.abrir({ tipo: 'equipo', id: e.id }); c.enfocar(e.id === 'medidor' ? 'medidor' : e.id === 'link' ? null : e.id) } }) }
    else { for (const x of FLOTA) r.push({ id: x.id, grupo: 'Sistemas', n: x.estado === 'bien' ? 'casa' : 'alerta', mal: x.estado !== 'bien', t: x.nombre, d: `${[x.cliente, x.sector].filter(Boolean).join(', ')}${x.estado === 'bien' ? '' : `. ${x.asunto ?? NOMBRE_ESTADO[x.estado]}`}`, al: () => (document.querySelector('.t-lado') ? c.abrir({ tipo: 'sistema', id: x.id }) : c.verSistema(x.id)) }); for (const p of JORNADA) r.push({ id: 'v' + (p.visita ?? p.item.id), grupo: 'Visitas de hoy', n: 'visita', t: p.item.nombre, d: `${reloj(p.hora)}, ${p.tipo.toLowerCase()}`, al: () => c.abrir({ tipo: 'sistema', id: p.item.id }) }); if (papel === 'admin') r.push({ id: 'nuevo', grupo: 'Acciones', n: 'mas', t: 'Nuevo sistema', al: () => c.ir({ id: 'alta' }) }); r.push({ id: 'vincular', grupo: 'Acciones', n: 'link', t: 'Vincular un Electsun Link', al: () => ponPedido({}) }) }
    if (papel === 'admin' && buscador) for (const k of filasClientes(S, () => '') ?? []) r.push({ id: k.id, grupo: 'Clientes', n: 'cliente', t: k.nombre, d: [k.contacto?.nombre, k.telefono].filter(Boolean).join(', '), al: () => c.ir({ id: 'cliente', de: k.id }) })
    r.push({ id: 'csv', grupo: 'Acciones', n: 'descargar', t: papel === 'cliente' ? 'Descargar las lecturas de hoy' : 'Descargar la lista de sistemas', d: 'CSV', al: () => bajarCsv(papel === 'cliente' ? 'cliente' : 'tecnico', c) }); if (demo) r.push({ id: 'noche', grupo: 'Acciones', n: c.tema === 'dia' ? 'luna' : 'sol', t: c.tema === 'dia' ? 'Ver la noche' : 'Ver el día', al: () => c.ponerAhora(c.tema === 'dia' ? HORAS.noche : HORAS.dia) })
    for (const d of enBuscador(papel)) if (papel !== 'cliente' || cabeEnMenu(d.id, c.sistema)) r.push({ id: 'n' + d.id, grupo: 'Ir a', n: d.n, t: d.nombre, al: () => navega(c, d.id) })
    return r.map((x) => ({ ...x, busca: llano(`${x.t} ${x.d ?? ''} ${x.grupo}`) }))
  }, [papel, c.sistema, c.tema, c.ahora, buscador, S]) // eslint-disable-line
  const p = llano(q).split(/\s+/).filter(Boolean), va = (x: Hallado) => +!(q && x.grupo === 'Ir a' && x.busca.startsWith(llano(q).trim())), /* La pantalla que se escribe por su nombre va primero: con cientos de sistemas quedaba fuera. */ r = todo.filter((x) => p.every((w) => x.busca.includes(w))).sort((x, y) => va(x) - va(y)).slice(0, q ? 9 : 40).filter((x, k, a) => q || a.filter((y) => y.grupo === x.grupo).indexOf(x) < (x.grupo === 'Ir a' ? 3 : 4)), v = Math.min(i, r.length - 1)
  const lanzar = (x?: Hallado) => { if (x) { ponerBuscador(false); x.al() } }
  return <AnimatePresence>{buscador && <div className="sobre" key={vez.current}><motion.div className="velo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onClick={() => ponerBuscador(false)} />
    <motion.div ref={caja} role="dialog" aria-modal="true" aria-label="Buscar" className="buscador" initial={quieto() ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.1 } }} transition={{ type: 'spring', ...muelles.espacio.rapido, damping: 40 }}>
      <label className="b-caja"><Icono n="buscar" /><input autoFocus value={q} placeholder={papel === 'cliente' ? 'Equipo, pantalla o acción' : 'Sistema, cliente, visita o acción'} role="combobox" aria-expanded="true" aria-controls="b-lista" aria-activedescendant={r[v] ? 'b-' + r[v].id : undefined} onChange={(e) => { poner(e.target.value); elegir(0) }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = (v + (e.key === 'ArrowDown' ? 1 : -1) + r.length) % r.length; elegir(n); lista.current?.querySelectorAll('[role=option]')[n]?.scrollIntoView({ block: 'nearest' }) } else if (e.key === 'Enter') lanzar(r[v]); else if (e.key === 'Escape') ponerBuscador(false); else if (e.key === 'Tab') e.preventDefault() }} /><kbd>Esc</kbd></label>
      <div className="b-lista" id="b-lista" role="listbox" aria-label="Resultados" ref={lista}>{r.length ? r.map((x, k) => <div key={x.id}>{(k === 0 || r[k - 1]!.grupo !== x.grupo) && <p className="etiqueta tinta2 b-g">{x.grupo}</p>}<div role="option" id={'b-' + x.id} aria-selected={k === v} className="b-i" onPointerMove={() => elegir(k)} onClick={() => lanzar(x)}><span className={`b-ic ${x.mal ? 'mal' : ''}`}>{x.vista ?? <Icono n={x.n} t={22} />}</span><span className="crece corta"><b>{x.t}</b>{x.d && <span className="tinta2 etiqueta"> {x.d}</span>}</span>{k === v && <kbd>↵</kbd>}</div></div>) : <p className="b-nada"><Icono n="buscar" t={28} />Nada con «{q}»</p>}</div>
    </motion.div></div>}</AnimatePresence>
}
