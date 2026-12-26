import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { muelles } from '../../../tokens'
import { usar, useResumen, type Foco } from '../contexto'
import { num } from '../datos/modelo.ts'
import { linkDe } from '../datos/sistemas.ts'
import { CasaViva } from '../escena/CasaViva'
import { Chispa } from '../graficas/comun'
import { Pistas } from '../graficas/Pistas'
import { Icono, type NombreIcono } from '../iconos'
import { quieto, useMedia } from '../movimiento'
import { BotonIcono, Brota, Cifra, Grupo, Insignia } from '../ui/base'
import { Escritorio } from '../ui/Escritorio'
import { irA } from '../ui/Navegacion'
import { AvisoEstado, CeldaAhorro, CeldaBalance, CeldaBateria, CeldaCalle, CeldaCalor, CeldaClima, CeldaCO2, CeldaContrato, CeldaGeneracion, CeldaIndependencia, CeldaRetorno, CeldaSalud, CeldasBateria, CeldasClima, CeldaSemana, CeldaTension, CeldaVisita } from './bloques'
import { FichaEquipo, ICONO, ImagenEquipo, lecturasDe, resumenEquipo, Senal } from './equipos'

const AFOCO = { paneles: 'paneles', inversor: 'inversor', bateria: 'bateria', medidor: 'medidor', link: 'inversor' } as const, AEQUIPO: Record<Exclude<Foco, null>, string | null> = { paneles: 'paneles', inversor: 'inversor', bateria: 'bateria', medidor: 'medidor', red: 'medidor', casa: null }
/** Las cuatro corrientes de ahora. Su cifra y su punto siguen al cursor de las gráficas. */
function Ahora() {
  const { m, dia, ahora, mirada, sistema: s, abrir, enfocar, estado } = usar(), { b } = useResumen(), hasta = Math.round((estado === 'sindatos' ? ahora - 0.95 : ahora) * 6)
  const alta = useMedia('(min-height: 1000px)')
  const F: { id: Exclude<Foco, null>; n: NombreIcono; nombre: string; v: number | null; serie: (number | null)[]; c: string; r?: string; hoy: number; tono: string; forma: 'galleta12' | 'pentagono' | 'cuadrado' | 'gema' }[] = [
    { id: 'paneles', n: 'sol', nombre: m.estimado ? 'Sol, previsto' : 'Sol', v: m.pv, serie: dia.pv, c: 'var(--sol)', hoy: b.sol, tono: 'var(--sol)', forma: 'galleta12' }, { id: 'casa', n: 'casa', nombre: 'Casa', v: m.casa, serie: dia.casa, c: 'var(--casa)', hoy: b.casa, tono: 'var(--casa)', forma: 'pentagono' },
    ...(s.tipo !== 'inyeccion' ? [{ id: 'bateria' as const, n: 'bateria' as const, nombre: (m.bateria ?? 0) < -0.05 ? 'Cargando' : (m.bateria ?? 0) > 0.05 ? 'De la batería' : 'Batería', v: m.bateria === null ? null : Math.abs(m.bateria), serie: dia.bateria.map((x) => (x === null ? null : Math.abs(x))), c: 'var(--bateriaTrazo)', hoy: (m.bateria ?? 0) < 0 ? b.solBateria : b.bateriaCasa, tono: 'var(--bateria)', forma: 'cuadrado' as const }] : []),
    ...(s.tipo !== 'aislado' ? [{ id: 'red' as const, n: (m.sinLuz ? 'sinluz' : 'poste') as NombreIcono, nombre: m.sinLuz ? 'Sin luz' : (m.calle ?? 0) < -0.05 ? 'A la calle' : 'De la calle', v: m.sinLuz ? null : m.calle === null ? null : Math.abs(m.calle), serie: dia.calle.map((x) => (x === null ? null : Math.abs(x))), c: 'var(--calle)', hoy: (m.calle ?? 0) < 0 ? b.solCalle : b.calleCasa, tono: m.sinLuz ? 'var(--fallaViva)' : 'var(--calle)', forma: 'gema' as const }] : []),
  ]
  return <div className="bloque ahora">{F.map((f) => <button type="button" key={f.id} className="celda" onClick={() => { enfocar(f.id); const e = AEQUIPO[f.id]; if (e) abrir({ tipo: 'equipo', id: e }) }}>
    <span className="fila"><Insignia n={f.n} de={f.forma} a="circulo" t={34} fondo={f.tono} tinta={f.id === 'casa' ? 'var(--celda)' : '#0A1B3D'} /><span className="etiqueta crece corta">{f.nombre}</span><span className="mini tinta2">{num(f.hoy, 1)} kWh</span></span>
    <span className="ah-b"><span className="cifra-m"><Cifra v={f.v} u="kW" /></span><span className="ah-g"><Chispa v={f.serie} esperado={f.id === 'paneles' ? dia.esperado : undefined} color={f.c} alto={alta ? 58 : 40} hasta={hasta} marca={mirada ?? ahora} /></span></span></button>)}</div>
}
/** El tiempo, escrito sobre el propio cielo de la escena. */
function EnElCielo() {
  const { clima: c, b, previsto } = useResumen(), { h, foco, estado } = usar(), N = { despejado: 'Despejado', parcial: 'Sol y nubes', nublado: 'Nublado', lluvia: 'Lluvia', tormenta: 'Tormenta', noche: 'Despejado' }
  const bajo = h > 4 && h < 8.6
  return <div className={`en-cielo ${foco ? 'fuera' : ''} ${bajo ? 'der' : ''}`}><span className="n">{num(c.temp, 0)}°</span><span><b>{N[c.cielo]}</b><small>{previsto - b.sol > 0.2 && estado !== 'sindatos' ? `≈ ${num(previsto, 0)} kWh hoy` : `Viento ${num(c.viento, 0)} km/h`}</small></span></div>
}
type Orden = 'nombre' | 'garantia' | 'estado'
/** Tabla de equipos: se ordena, se recorre con el teclado y abre la ficha al lado sin perder el sitio. */
function TablaEquipos() {
  const c = usar(), { sistema: s, abrir, enfocar, panel, estado } = c, { b } = useResumen(), [o, ordenar] = useState<{ k: Orden; al: 1 | -1 }>({ k: 'nombre', al: 1 }), k = linkDe(s, estado), mal = (id: string) => (estado === 'falla' && id === 'paneles') || (id === 'link' && !k.enLinea)
  const E = [...s.equipos].sort((a, z) => (o.k === 'garantia' ? a.garantia - z.garantia : o.k === 'estado' ? +mal(z.id) - +mal(a.id) : 0) * o.al), th = (id: Orden, t: string) => <th aria-sort={o.k === id ? (o.al > 0 ? 'ascending' : 'descending') : undefined}><button type="button" onClick={() => ordenar({ k: id, al: o.k === id ? (-o.al as 1 | -1) : 1 })}>{t}<Icono n={o.k === id && o.al < 0 ? 'arriba' : 'abajo'} t={14} style={{ opacity: o.k === id ? 1 : 0.25 }} /></button></th>
  const ver = (id: string) => { abrir({ tipo: 'equipo', id }); enfocar(AFOCO[id as 'link']); scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' }) }
  return <div className="celda tabla-c"><div className="cabeza"><h2>Tus equipos</h2></div><table className="tabla"><thead><tr>{th('nombre', 'Equipo')}<th>Ahora</th><th className="ancha">Dentro de su límite</th>{th('garantia', 'Garantía')}{th('estado', 'Estado')}</tr></thead><tbody>{E.map((e) => { const r = resumenEquipo(e, c, b), l = lecturasDe(e.id, c).find((x) => x.rango && x.v !== null && x.v >= 0), g = l?.rango, x = g && l.v !== null ? Math.min(1, Math.max(0, Math.abs(l.v - Math.max(0, g.a)) / (g.bueno[1] - Math.max(0, g.a)))) : null; return (
    <tr key={e.id} tabIndex={0} aria-selected={panel?.id === e.id} onClick={() => ver(e.id)} onKeyDown={(t) => (t.key === 'Enter' || t.key === ' ') && (t.preventDefault(), ver(e.id))}>
      <td><span className="fila" style={{ gap: 14 }}><span className={`t-img ${e.id === 'link' ? 'mar' : ''}`}><ImagenEquipo id={e.id} alto={56} /></span><span className="corta"><b>{e.cantidad > 1 ? `${e.cantidad} × ` : ''}{e.modelo}</b><small className="tinta2">{e.nombre === e.modelo ? e.marca : `${e.nombre}, ${e.marca}`}</small></span></span></td>
      <td className="cifra-s">{e.id === 'link' ? <span className="fila">{k.via}<Senal n={k.barras} t={18} /></span> : <Cifra v={r.v} dec={r.dec} u={r.u} />}</td>
      <td className="ancha">{x !== null && l ? <span className="t-lim"><i><em style={{ width: `${x * 100}%`, background: e.id === 'link' ? 'var(--bien)' : x > 1 ? 'var(--fallaViva)' : x > 0.92 ? 'var(--sol)' : 'var(--bien)' }} /></i><small className="tinta2">{num(l.v, l.dec > 1 ? 1 : l.dec)} de {num(g!.bueno[1], 0)} {l.u}</small></span> : <span className="tinta2">—</span>}</td>
      <td><span className="t-gar"><i style={{ ['--v' as string]: e.garantia / e.de }} />{num(e.garantia, 0)} años</span></td>
      <td><span className={`pildora ${mal(e.id) ? 'mal' : 'bien'}`}><Icono n={mal(e.id) ? 'alerta' : 'hecho'} t={15} />{mal(e.id) ? (e.id === 'link' ? 'Sin conexión' : 'Falla') : 'Bien'}</span></td></tr>) })}</tbody></table></div>
}
const PAPELES = [
  { t: 'Cotización', n: 'factura', d: 'Protector de sobretensión', f: '8 ene', i: 10620, e: 'Espera tu respuesta', tono: 'aviso' }, { t: 'Visita', n: 'visita', d: 'Mantenimiento preventivo', f: '28 ene', i: null, e: 'Programada', tono: 'gris' }, { t: 'Factura', n: 'billete', d: 'Plan Cuidado, enero', f: '2 ene', i: 2400, e: 'Pagada', tono: 'bien' },
  { t: 'Informe', n: 'documento', d: 'Puesta en marcha', f: '15 dic', i: null, e: 'Listo', tono: 'bien' }, { t: 'Factura', n: 'billete', d: 'Plan Cuidado, diciembre', f: '2 dic', i: 2400, e: 'Pagada', tono: 'bien' },
] as const
function Papeles() {
  const { avisar } = usar(), [f, filtrar] = useState<'todo' | 'visitas' | 'dinero'>('todo'), L = PAPELES.filter((p) => f === 'todo' || (f === 'visitas' ? ['Visita', 'Informe'] : ['Cotización', 'Factura']).includes(p.t))
  return <div className="celda tabla-c"><div className="cabeza"><h2>Servicio y papeles</h2><Grupo bajo nombre="Filtrar" v={f} poner={filtrar} de={[['todo', 'Todo'], ['visitas', 'Visitas'], ['dinero', 'Dinero']]} /></div><table className="tabla"><tbody>{L.map((p) => <tr key={p.t + p.f} tabIndex={0} onClick={() => irA(avisar, p.t, p.t)} onKeyDown={(e) => e.key === 'Enter' && irA(avisar, p.t, p.t)}><td><span className="fila" style={{ gap: 12 }}><Icono n={p.n} t={22} /><span className="corta"><b>{p.d}</b><small className="tinta2">{p.t}</small></span></span></td><td className="tinta2">{p.f}</td><td className="cifra-s der">{p.i === null ? '' : `RD$ ${num(p.i, 0)}`}</td><td><span className={`pildora ${p.tono}`}>{p.e}</span></td></tr>)}</tbody></table></div>
}
export function ClienteEscritorio() {
  const { sistema: s, panel, abrir, enfocar, foco, estado } = usar(), cerrar = () => { abrir(null); enfocar(null) }
  return <Escritorio titulo={s.nombre}>
    {estado !== 'normal' && <div className="aviso-e"><AvisoEstado /></div>}
    <div className="tablero cli" onKeyDown={(e) => e.key === 'Escape' && cerrar()}>
      <Ahora />
      <section className="t-casa" aria-label="Tu casa ahora"><EnElCielo /><CasaViva modo="panel" alAbrir={(f) => { const e = AEQUIPO[f]; if (e && s.equipos.some((x) => x.id === e)) abrir({ tipo: 'equipo', id: e }); else abrir(null) }} />{foco && <BotonIcono n="cerrar" nombre="Ver la casa entera (Esc)" className="t-alejar" onClick={cerrar} />}</section>
      <div className="t-der"><AnimatePresence initial={false} mode="popLayout">{panel?.tipo === 'equipo' ? <motion.aside key={'p' + panel.id} className="t-ficha" aria-label="Ficha del equipo" initial={quieto() ? { opacity: 0 } : { x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ type: 'spring', ...muelles.espacio.normal }}><div className="fila entre t-ficha-c"><span className="fila subtitulo"><Icono n={ICONO[panel.id as 'link']} t={22} />{s.equipos.find((e) => e.id === panel.id)?.nombre}</span><BotonIcono n="cerrar" nombre="Cerrar la ficha (Esc)" chico claro onClick={cerrar} /></div><FichaEquipo id={panel.id as 'link'} /></motion.aside>
        : <motion.div key="fijo" className="t-fijo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}><div className="bloque llena"><CeldaBateria compacta /><div className="tres apretada"><CeldasBateria /></div></div><div className="bloque llena"><CeldaBalance alto={184} /></div></motion.div>}</AnimatePresence></div>
      <section className="bloque t-pistas"><Pistas alto={176} /></section>
    </div>
    <div className="filas">
      <Brota className="f12 a"><section className="bloque llena"><CeldaGeneracion alto={262} /></section><section className="bloque llena"><CeldaCalor alto={304} /></section><section className="bloque llena partida"><CeldaAhorro alto={92} /><div className="dos"><CeldaRetorno /><CeldaCO2 /></div></section></Brota>
      <Brota className="f12 b"><section className="bloque llena"><TablaEquipos /></section><section className="bloque llena partida"><CeldaSalud /><CeldaVisita /><div className="dos"><CeldaContrato /><CeldaIndependencia alto={86} /></div></section></Brota>
      <Brota className="f12 c"><section className="bloque llena partida"><CeldaClima /><div className="cuatro"><CeldasClima /></div></section><section className="bloque llena"><CeldaSemana /></section>{s.tipo !== 'aislado' && <section className="bloque llena partida"><CeldaCalle alto={186} /><div className="dos"><CeldaTension /></div></section>}</Brota>
      <Brota><section className="bloque"><Papeles /></section></Brota>
    </div>
  </Escritorio>
}
