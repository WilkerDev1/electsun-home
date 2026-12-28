import { AnimatePresence, motion } from 'motion/react'
import { DeElCliente, tapado } from '../ui/DeElCliente.tsx'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { muelles } from '../../tokens'
import { usar, usarQuieto, useResumen, type Foco } from '../contexto'
import { encendida } from '../datos/funciones.ts'
import { siSeVaLaLuz, usoDe } from '../datos/bateria.ts'
import { duracion, num, roza, type Van } from '../datos/modelo.ts'
import { fechaHace } from '../datos/ficha.ts'
import { historiaDe, linkDe, type Sistema } from '../datos/sistemas.ts'
import { haLeido, inversionDe, malo, papelesDe } from '../datos/hogar.ts'
import { esNoche } from '../escena/Escena'
import { CasaViva, cieloALaDerecha } from '../escena/CasaViva'
import { Chispa } from '../graficas/comun'
import { Pistas } from '../graficas/Pistas'
import { Icono, type NombreIcono } from '../iconos'
import { quieto, useMedia } from '../movimiento'
import { Panel } from '../panel/Panel'
import { useVistaCliente } from '../panel/vivas'
import { GRAFICA } from '../panel/useEditor'
import { usePanel, type Tarjeta } from '../panel/usePanel'
import { BotonIcono, Cifra, Grupo, Insignia, Faltan } from '../ui/base'
import { Escritorio } from '../ui/Escritorio'
import { AvisoEstado, CeldaAhorro, CeldaBalance, CeldaBateria, CeldaCalle, CeldaCalor, CeldaClima, CeldaCO2, CeldaContrato, CeldaMes, CeldaPendiente, CeldaGeneracion, CeldaIndependencia, CeldaPropia, CeldaHoras, CeldaRetorno, CeldaSalud, CeldasBateria, CeldasClima, CeldasHoy, CeldaSemana, CeldaTension, CeldaVisita } from './bloques'
import { Capas } from './cliente/Capas'
import { CeldaAutonomia, CeldaComparar, CeldaCortes, CeldaHistorico, CeldaHuella, CeldaPicos, CeldaRecords, GraficaPropia } from './cliente/Nuevas'
import { Tecnica } from './cliente/Tecnicas'
import { FichaEquipo, garantia, ICONO, ImagenEquipo, lecturasDe, resumenEquipo, Senal } from './equipos'
import { FotoEstudio } from './estudio'

const AFOCO = { paneles: 'paneles', inversor: 'inversor', bateria: 'bateria', medidor: 'medidor', link: 'inversor' } as const, AEQUIPO: Record<Exclude<Foco, null>, string | null> = { paneles: 'paneles', inversor: 'inversor', bateria: 'bateria', medidor: 'medidor', red: 'medidor', casa: null }
/** Las cuatro corrientes de ahora. Su cifra y su punto siguen al cursor de las gráficas. */
function Ahora({ t = 0 }: { t?: number }) {
  const { m, dia, ahora, mirada, sistema: s, abrir, enfocar, fin } = usar(), { b } = useResumen(), hasta = Math.round(fin * 6)
  const alta = useMedia('(min-height: 1000px)')
  /** De respaldo y llena: su cifra es la carga, no un cero. */
  const lista = usoDe(s) === 'respaldo' && m.bateria !== null && Math.abs(m.bateria) <= 0.05 && (m.soc ?? 0) >= 90, luz = lista ? siSeVaLaLuz(s) : null
  const F: { id: Exclude<Foco, null>; n: NombreIcono; nombre: string; v: number | null; u?: string; serie: (number | null)[]; c: string; r?: string; hoy: number | null; van?: Van | null; vanHoy?: Van | null; tono: string; forma: 'galleta12' | 'pentagono' | 'cuadrado' | 'gema' }[] = [
    { id: 'paneles', n: 'sol', nombre: m.estimado ? 'Sol, previsto' : 'Sol', v: m.pv, van: m.van?.pv, serie: dia.pv, c: 'var(--sol)', hoy: b.sol, vanHoy: b.van, tono: 'var(--sol)', forma: 'galleta12' }, { id: 'casa', n: 'casa', nombre: 'Consumo', v: m.casa, van: m.van?.casa, serie: dia.casa, c: 'var(--casa)', hoy: b.casa, tono: 'var(--casa)', forma: 'pentagono' },
    ...(s.tipo !== 'inyeccion' ? [{ id: 'bateria' as const, n: 'bateria' as const, nombre: (m.bateria ?? 0) < -0.05 ? 'Cargando' : (m.bateria ?? 0) > 0.05 ? 'De la batería' : lista ? 'Batería, lista' : 'Batería', v: lista ? m.soc : m.bateria === null ? null : Math.abs(m.bateria), u: lista ? '%' : undefined, van: m.van?.bateria, serie: lista ? dia.soc : dia.bateria.map((x) => (x === null ? null : Math.abs(x))), c: 'var(--bateriaTrazo)', hoy: (m.bateria ?? 0) < 0 ? b.solBateria : b.bateriaSale, tono: 'var(--bateria)', forma: 'cuadrado' as const }] : []),
    ...(s.tipo !== 'aislado' ? [{ id: 'red' as const, n: (m.sinLuz ? 'sinluz' : 'poste') as NombreIcono, nombre: m.sinLuz ? 'Sin red eléctrica' : m.suelto ? 'Red sin conectar' : roza(m.calle) ? 'Red' : (m.calle ?? 0) < 0 ? 'Exportando' : 'Importando', v: m.sinLuz ? null : m.calle === null ? null : Math.abs(m.calle), serie: dia.calle.map((x) => (x === null ? null : Math.abs(x))), c: 'var(--calle)', hoy: (m.calle ?? 0) < 0 ? b.solCalle : b.comprada, tono: m.sinLuz ? 'var(--fallaViva)' : 'var(--calle)', forma: 'gema' as const }] : []),
  ]
  return <div className={`bloque ahora a-${t}`}>{F.map((f) => <button type="button" key={f.id} className="celda" onClick={() => { enfocar(f.id); const e = AEQUIPO[f.id]; if (e && s.equipos.some((x) => x.id === e)) abrir({ tipo: 'equipo', id: e }) }}>
    <span className="fila"><Insignia n={f.n} de={f.forma} a="circulo" t={34} fondo={f.tono} tinta={f.id === 'casa' ? 'var(--celda)' : '#0A1B3D'} /><span className="etiqueta crece corta">{f.nombre}</span><span className="mini tinta2">{f.u ? luz && (luz.horas >= 47 ? '+2 días' : `≈ ${duracion(Math.round(luz.horas * 2) / 2)}`) : <>{num(f.hoy, (f.hoy ?? 0) >= 1000 ? 0 : 1)} kWh<Faltan van={f.vanHoy} /></>}</span></span>
    <span className="ah-b"><span className="cifra-m"><Cifra v={f.v} roza={f.id === 'red'} dec={f.u ? 0 : 1} u={f.van && f.v === null ? undefined : f.u ?? 'kW'} van={f.van} /></span><span className="ah-g"><Chispa v={f.serie} esperado={f.id === 'paneles' ? dia.esperado : undefined} color={f.c} alto={t === 2 ? 34 : alta ? 70 : 40} hasta={hasta} marca={mirada ?? ahora} /></span></span></button>)}</div>
}
/** El tiempo, escrito sobre el propio cielo de la escena. */
function EnElCielo() {
  const { clima: c, b, previsto } = useResumen(), { h, foco, estado } = usar(), falta = previsto !== null && b.sol !== null && previsto - b.sol > 0.2 && estado !== 'sindatos', N = { despejado: 'Despejado', parcial: 'Sol y nubes', nublado: 'Nublado', lluvia: 'Lluvia', tormenta: 'Tormenta', noche: 'Despejado' }
  const bajo = cieloALaDerecha(h)
  if (c.temp === null) return falta ? <div data-noche={esNoche(h)} className={`en-cielo ${foco ? 'fuera' : ''} ${bajo ? 'der' : ''}`}><span><b>Hoy</b><small>≈ {num(previsto, 0)} kWh</small></span></div> : null
  return <div data-noche={esNoche(h)} className={`en-cielo ${foco ? 'fuera' : ''} ${bajo ? 'der' : ''}`}><span className="n">{num(c.temp, 0)}°</span><span><b>{N[c.cielo]}</b><small>{falta ? `≈ ${num(previsto, 0)} kWh hoy` : `Viento ${num(c.viento, 0)} km/h`}</small></span></div>
}
type Orden = 'nombre' | 'garantia' | 'estado'
/** Tabla de equipos: se ordena, se recorre con el teclado y abre la ficha al lado sin perder el sitio. */
export function TablaEquipos({ corta, justa, por = 'nombre' }: { corta?: boolean; justa?: boolean; por?: Orden }) {
  const c = usar(), { sistema: s, abrir, enfocar, panel, estado } = c, { b } = useResumen(), [o, ordenar] = useState<{ k: Orden; al: 1 | -1 }>({ k: por, al: 1 }), k = linkDe(s, estado), mal = (id: string) => id === malo(s, estado) || (id === 'link' && !k.enLinea)
  const E = [...s.equipos].sort((a, z) => (o.k === 'garantia' ? (Number.isFinite(a.garantia) ? a.garantia : 999) - (Number.isFinite(z.garantia) ? z.garantia : 999) : o.k === 'estado' ? +mal(z.id) - +mal(a.id) : 0) * o.al), th = (id: Orden, t: string) => <th aria-sort={o.k === id ? (o.al > 0 ? 'ascending' : 'descending') : undefined}><button type="button" onClick={() => ordenar({ k: id, al: o.k === id ? (-o.al as 1 | -1) : 1 })}>{t}<Icono n={o.k === id && o.al < 0 ? 'arriba' : 'abajo'} t={14} style={{ opacity: o.k === id ? 1 : 0.25 }} /></button></th>
  const ver = (id: string) => { abrir({ tipo: 'equipo', id }); enfocar(AFOCO[id as 'link']); scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' }) }
  return <div className={`celda tabla-c ${justa ? 'justa' : ''}`}><div className="cabeza"><h2>Tus equipos</h2></div><table className="tabla"><thead><tr>{th('nombre', 'Equipo')}<th>Ahora</th><th className="ancha">Dentro de su límite</th>{!corta && th('garantia', 'Garantía')}{th('estado', 'Estado')}</tr></thead><tbody>{E.map((e) => { const r = resumenEquipo(e, c, b), l = lecturasDe(e.id, c).find((x) => x.rango?.bueno && x.v !== null && x.v >= 0), g = l?.rango, x = g?.bueno && l && l.v !== null ? Math.min(1, Math.max(0, (l.v - Math.max(0, g.a)) / (g.bueno[1] - Math.max(0, g.a)))) : null; return (
    <tr key={e.id} tabIndex={0} aria-selected={panel?.id === e.id} onClick={() => ver(e.id)} onKeyDown={(t) => (t.key === 'Enter' || t.key === ' ') && (t.preventDefault(), ver(e.id))}>
      <td><span className="fila" style={{ gap: 14 }}><span className={`t-img ${e.id === 'link' ? 'mar' : ''}`}><ImagenEquipo id={e.id} alto={56} /></span><span className="corta">{e.modelos ? e.modelos.map((q, i) => <b key={i}>{q.n > 1 ? `${q.n} × ` : ''}{q.modelo}</b>) : <b>{e.cantidad > 1 ? `${e.cantidad} × ` : ''}{e.modelo}</b>}<small className="tinta2">{e.modelos ? e.nombre : e.nombre === e.modelo ? e.marca : `${e.nombre}, ${e.marca}`}</small></span></span></td>
      <td className="cifra-s">{e.id === 'link' ? <span className="fila">{k.enLinea ? k.via ?? 'En línea' : '—'}<Senal n={k.barras} t={18} /></span> : <Cifra v={r.v} dec={r.dec} u={r.u} van={r.van} />}</td>
      <td className="ancha">{x !== null && l ? <span className="t-lim"><i><em style={{ width: `${x * 100}%`, background: e.id === 'link' && l.v! < g!.bueno![0] ? 'var(--sol)' : e.id === 'link' || e.id === 'bateria' ? 'var(--bien)' : x > 1 ? 'var(--fallaViva)' : x > 0.92 ? 'var(--sol)' : 'var(--bien)' }} /></i><small className="tinta2">{num(l.v, l.dec > 1 ? 1 : l.dec)} de {num(g!.bueno![1], 0)} {l.u}</small></span> : <span className="tinta2">—</span>}</td>
      {!corta && <td><span className="t-gar"><i style={{ ['--v' as string]: Math.max(0, e.garantia / e.de) || 0 }} />{garantia(e)}</span></td>}
      <td>{estado === 'sindatos' && e.id !== 'link' ? <span className="pildora">Sin lectura</span> : <span className={`pildora ${mal(e.id) ? 'mal' : 'bien'}`}><Icono n={mal(e.id) ? 'alerta' : 'hecho'} t={15} />{mal(e.id) ? (e.id === 'link' ? 'Sin conexión' : 'Falla') : 'Bien'}</span>}</td></tr>) })}</tbody></table></div>
}
/** En qué página vive cada papel. */
const PAGINA: Record<string, string> = { Cotización: 'cotizaciones', Factura: 'facturas', Visita: 'visitas', Informe: 'visitas', Documento: 'documentos' }
function Papeles({ justa }: { justa?: boolean }) {
  const c = usar(), [f, filtrar] = useState<'todo' | 'visitas' | 'dinero'>('todo'), { sistema: s } = c, va = (p: { t: string; id: string }) => c.ir({ id: PAGINA[p.t] ?? 'documentos', ...(p.t !== 'Visita' && p.t !== 'Documento' && { de: p.id }) }), T = papelesDe(s), L = (T ?? []).filter((p) => f === 'todo' || f === p.de)
  return <div className={`celda tabla-c ${justa ? 'justa' : ''}`}><div className="cabeza"><h2>Servicio y papeles</h2><Grupo bajo nombre="Filtrar" v={f} poner={filtrar} de={(encendida('cotizaciones') || encendida('cobros') ? [['todo', 'Todo'], ['visitas', 'Visitas'], ['dinero', 'Dinero']] : [['todo', 'Todo'], ['visitas', 'Visitas']]) as ['todo' | 'visitas' | 'dinero', string][]} /></div><table className="tabla"><tbody>{tapado() && f !== 'visitas' && <tr><td colSpan={4}><DeElCliente /></td></tr>}{L.map((p) => <tr key={p.id} tabIndex={0} onClick={() => va(p)} onKeyDown={(e) => e.key === 'Enter' && va(p)}><td><span className="fila" style={{ gap: 12 }}><Icono n={p.n} t={22} /><span className="corta"><b>{p.d}</b><small className="tinta2">{p.t}</small></span></span></td><td className="tinta2"><span className="junto">{p.f}</span></td><td className="cifra-s der">{p.i}</td><td><span className={`pildora ${p.tono}`}>{p.e}</span></td></tr>)}</tbody></table>{T && !L.length && <p className="etiqueta tinta2" style={{ padding: '10px 8px' }}>Nada todavía</p>}</div>
}
/** El Link de casa, en grande: si está en línea, por dónde y con qué señal. */
function CeldaLink({ alto = 150 }: { alto?: number }) {
  const { sistema: s, estado, abrir } = usarQuieto(), k = linkDe(s, estado)
  return <button type="button" className={`celda mar links-c c-link ${k.enLinea ? '' : 'callado'}`} onClick={() => abrir({ tipo: 'equipo', id: 'link' })}><span className="crece"><span className="subtitulo" style={{ display: 'block' }}>Electsun Link</span><span className="titular" style={{ display: 'block', margin: '6px 0 2px' }}>{k.enLinea ? 'En línea' : 'Sin conexión'}</span><span className="fila etiqueta tinta2">{k.via}<Senal n={k.barras} t={18} />{k.hace === '—' ? 'Sin lecturas aún' : `hace ${k.hace}`}</span></span><span className="links-d"><FotoEstudio id="link" alto={alto} luz={k.enLinea ? 'bien' : 'falla'} /></span></button>
}
/** El día que más dio de los últimos 30, y los que le siguen. */
function CeldaMejor() {
  const { sistema: s } = usarQuieto(), D = historiaDe(s).dias.filter((d): d is typeof d & { pv: number } => !!d.pv).sort((a, b) => b.pv - a.pv).slice(0, 5), top = D[0]?.pv ?? 1
  return <div className="celda mejor"><div className="cabeza"><Insignia n="sol" de="soleada" a="galleta12" t={36} fondo="var(--sol)" tinta="#2B1700" /><h2>Tus mejores días</h2></div><ol>{D.map((d) => <li key={d.k}><span className="etiqueta tinta2">{fechaHace(d.k, false)}</span><i><em style={{ width: `${(d.pv / top) * 100}%` }} /></i><b>{num(d.pv, 1)}</b></li>)}</ol>{!D.length && <p className="etiqueta tinta2">Falta un día entero de lecturas</p>}</div>
}
/** Las tarjetas del cliente. La primera talla es la chica; la de fábrica se dice abajo. */
export const tarjetasDe = (s: Sistema): Tarjeta[] => {
  const bat = s.planta.bateriaKwh > 0, red = s.tipo !== 'aislado', link = s.equipos.some((e) => e.id === 'link'), B = (x: ReactNode, c = '') => <div className={`bloque llena ${c}`}>{x}</div>, E = 'Energía', D = 'Dinero', Q = 'Equipos', C = 'Clima', V = 'Servicio'
  const T: Tarjeta[] = [
    { id: 'casa', nombre: 'Tu casa', n: 'casa', grupo: E, tallas: [{ w: 10, h: 7 }, { w: 14, h: 8 }, { w: 24, h: 9 }], pinta: () => <Casa /> },
    { id: 'ahora', nombre: 'Ahora mismo', n: 'pulso', grupo: E, tallas: [{ w: 6, h: 7 }, { w: 12, h: 4 }, { w: 24, h: 2 }], pinta: (m) => <Ahora t={m.t} /> },
    ...(bat ? [{ id: 'bateria', nombre: 'Batería', n: 'bateria', grupo: E, tallas: [{ w: 8, h: 5 }, { w: 8, h: 8 }, { w: 8, h: 7 }], pinta: (m) => B(<><CeldaBateria compacta />{m.t === 1 && <div className="tres apretada"><CeldasBateria /></div>}</>, 'arriba') } as Tarjeta, { id: 'batdatos', nombre: 'La batería en números', n: 'grafica', grupo: E, tallas: [{ w: 8, h: 3 }], pinta: () => B(<div className="tres apretada"><CeldasBateria /></div>) } as Tarjeta] : []),
    { id: 'balance', nombre: 'De dónde y adónde', n: 'equipos', grupo: E, tallas: [{ w: 8, h: 4 }, { w: 12, h: 6 }, { w: 8, h: 5 }], pinta: () => B(<CeldaBalance libre />) },
    { id: 'dia', nombre: 'El día', n: 'grafica', grupo: E, tallas: [{ w: 12, h: 5 }, { w: 16, h: 5 }, { w: 24, h: 7 }, { w: 16, h: 4 }], pinta: (m) => B(<Pistas libre sola={m.t === 3} />) },
    { id: 'mes', nombre: 'Este mes', n: 'calendario', grupo: E, tallas: [{ w: 8, h: 4 }, { w: 8, h: 7 }], pinta: () => B(<CeldaMes libre fuerte={!bat} />) },
    { id: 'generacion', nombre: 'Producción', n: 'sol', grupo: E, tallas: [{ w: 8, h: 5 }, { w: 10, h: 6 }, { w: 24, h: 6 }], pinta: () => B(<CeldaGeneracion libre />) },
    { id: 'calor', nombre: 'Producción por hora', n: 'reloj', grupo: E, tallas: [{ w: 8, h: 6 }, { w: 12, h: 7 }], pinta: () => B(<CeldaCalor libre />) },
    { id: 'ahorro', nombre: 'Ahorro', n: 'billete', grupo: D, tallas: [{ w: 6, h: 4 }, { w: 8, h: 5 }], pinta: () => B(<CeldaAhorro libre />) },
    { id: 'retorno', nombre: 'Tu inversión', n: 'hoja', grupo: D, tallas: [{ w: 6, h: 2 }], pinta: () => B(<CeldaRetorno />, 'medio-v') },
    { id: 'equipos', nombre: 'Tus equipos', n: 'equipos', grupo: Q, tallas: [{ w: 12, h: 7 }, { w: 16, h: 7 }, { w: 24, h: 7 }], pinta: (m) => B(<TablaEquipos corta={m.w < 640} justa={m.w < 610} />, 'rueda-v') },
    { id: 'salud', nombre: 'Salud del sistema', n: 'corazon', grupo: Q, tallas: [{ w: 8, h: 3 }, { w: 10, h: 4 }], pinta: (m) => B(<CeldaSalud aro={Math.min(148, m.h - 96)} />) },
    ...(link ? [{ id: 'link', nombre: 'Electsun Link', n: 'link', grupo: Q, tallas: [{ w: 8, h: 3 }, { w: 8, h: 5 }], pinta: (m) => B(<CeldaLink alto={Math.min(224, m.h - 48)} />) } as Tarjeta] : []),
    { id: 'pendiente', nombre: 'Pendiente', n: 'campana', grupo: V, tallas: [{ w: 8, h: 4 }, { w: 8, h: 5 }, { w: 12, h: 5 }], pinta: () => B(<CeldaPendiente />, 'rueda-v') },
    { id: 'visita', nombre: 'Próxima visita', n: 'visita', grupo: V, tallas: [{ w: 8, h: 2 }], pinta: () => B(<CeldaVisita />) },
    { id: 'contrato', nombre: 'Tu plan', n: 'documento', grupo: V, tallas: [{ w: 4, h: 2 }], pinta: () => B(<CeldaContrato />) },
    { id: 'independencia', nombre: 'Sin la red', n: 'escudo', grupo: E, tallas: [{ w: 4, h: 2 }, { w: 6, h: 3 }], pinta: (m) => B(<CeldaIndependencia alto={m.t ? 118 : 66} />) },
    { id: 'propia', nombre: 'Energía propia', n: 'escudo', grupo: E, tallas: [{ w: 8, h: 4 }, { w: 12, h: 5 }], pinta: () => B(<CeldaPropia />) },
    { id: 'clima', nombre: 'Clima', n: 'nube', grupo: C, tallas: [{ w: 7, h: 4 }, { w: 7, h: 6 }, { w: 10, h: 6 }], pinta: (m) => B(<><CeldaClima />{m.t > 0 && <div className="cuatro"><CeldasClima /></div>}</>, 'arriba') },
    { id: 'semana', nombre: 'Pronóstico de producción', n: 'sol', grupo: C, tallas: [{ w: 8, h: 6 }, { w: 12, h: 6 }, { w: 17, h: 6 }, { w: 8, h: 5 }, { w: 12, h: 5 }], pinta: () => B(<CeldaSemana />) },
    { id: 'horas', nombre: 'El clima por horas', n: 'termometro', grupo: C, tallas: [{ w: 8, h: 2 }, { w: 14, h: 2 }], pinta: () => B(<CeldaHoras />) },
    ...(red ? [{ id: 'calle', nombre: 'Red eléctrica', n: 'poste', grupo: E, tallas: [{ w: 9, h: 5 }, { w: 9, h: 6 }], pinta: (m) => B(<><CeldaCalle libre />{m.t > 0 && <div className="dos"><CeldaTension /></div>}</>, 'arriba') } as Tarjeta] : []),
    { id: 'co2', nombre: 'CO₂ que evitas', n: 'hoja', grupo: D, tallas: [{ w: 4, h: 2 }], pinta: () => B(<CeldaCO2 />) },
    { id: 'hoy', nombre: 'Hoy en números', n: 'rayo', grupo: E, tallas: [{ w: 8, h: 2 }], pinta: () => B(<div className="tres"><CeldasHoy /></div>) },
    { id: 'mejor', nombre: 'Tus mejores días', n: 'sol', grupo: E, tallas: [{ w: 6, h: 4 }, { w: 8, h: 4 }], pinta: () => B(<CeldaMejor />) },
    { id: 'historico', nombre: 'Histórico', n: 'calendario', grupo: E, tallas: [{ w: 16, h: 9 }, { w: 24, h: 9 }], pinta: () => <CeldaHistorico /> },
    { id: 'records', nombre: 'Récords', n: 'sol', grupo: E, tallas: [{ w: 8, h: 5 }, { w: 10, h: 6 }], pinta: () => B(<CeldaRecords />, 'rueda-v') },
    { id: 'comparar', nombre: 'Comparar', n: 'comparar', grupo: E, tallas: [{ w: 8, h: 5 }, { w: 12, h: 5 }], pinta: () => B(<CeldaComparar libre />) },
    { id: 'huella', nombre: 'Tu huella', n: 'hoja', grupo: D, tallas: [{ w: 10, h: 3 }], pinta: () => B(<CeldaHuella />) },
    { id: 'picos', nombre: 'Consumo por hora', n: 'reloj', grupo: E, tallas: [{ w: 9, h: 5 }], pinta: () => B(<CeldaPicos libre />) },
    ...(red ? [{ id: 'cortes', nombre: 'Cortes de la red', n: 'sinluz', grupo: E, tallas: [{ w: 12, h: 5 }, { w: 16, h: 6 }], pinta: () => B(<CeldaCortes libre />) } as Tarjeta] : []),
    ...(bat ? [{ id: 'autonomia', nombre: 'Autonomía', n: 'bateria', grupo: E, tallas: [{ w: 7, h: 5 }], pinta: () => B(<CeldaAutonomia />) } as Tarjeta] : []),
    { id: 'grafica', nombre: 'Gráfica propia', n: 'curva', grupo: E, tallas: [{ w: 8, h: 5 }, { w: 12, h: 5 }, { w: 24, h: 6 }], pinta: (m) => B(<GraficaPropia config={m.config ?? GRAFICA} libre />) },
    // Estas cuatro solo le llegan si la oficina se las ofrece.
    { id: 'analisis', nombre: 'Análisis', n: 'grafica', grupo: E, tallas: [{ w: 24, h: 10 }], pinta: () => <Tecnica que="analisis" /> },
    { id: 'strings', nombre: 'Strings, hora a hora', n: 'panel', grupo: Q, tallas: [{ w: 12, h: 5 }, { w: 16, h: 6 }], pinta: () => <Tecnica que="strings" /> },
    { id: 'vatios', nombre: 'Vatios por panel', n: 'puntos', grupo: Q, tallas: [{ w: 8, h: 4 }, { w: 12, h: 4 }], pinta: () => <Tecnica que="vatios" /> },
    { id: 'llegada', nombre: 'Lecturas de 14 días', n: 'pulso', grupo: Q, tallas: [{ w: 12, h: 6 }], pinta: () => <Tecnica que="llegada" /> },
    { id: 'papeles', nombre: 'Servicio y papeles', n: 'factura', grupo: V, tallas: [{ w: 12, h: 5 }, { w: 16, h: 5 }, { w: 24, h: 5 }], pinta: (m) => B(<Papeles justa={m.w < 610} />, 'rueda-v') },
  ]
  // Sin una sola lectura quedan la casa, los equipos, el clima y el servicio.
  const V0 = !tapado() && inversionDe(s).falta === 'tarifa' ? T.filter((q) => q.id !== 'retorno') : T // la tarifa la pide «Ahorro»
  return haLeido(s) ? V0 : V0.filter((q) => q.grupo === C || q.grupo === V || ['casa', 'equipos'].includes(q.id))
}
function Casa() {
  const { sistema: s, abrir, enfocar, foco } = usarQuieto()
  return <section className="t-casa" aria-label="Tu casa ahora"><EnElCielo /><CasaViva modo="panel" alAbrir={(f) => { const e = AEQUIPO[f]; if (e && s.equipos.some((x) => x.id === e)) abrir({ tipo: 'equipo', id: e }); else abrir(null) }} />{foco && <BotonIcono n="cerrar" nombre="Ver la casa entera (Esc)" className="t-alejar" onClick={() => { abrir(null); enfocar(null) }} />}</section>
}
/** La ficha del equipo elegido, sobre la derecha de lo que haya. */
export function FichaAlLado() {
  const { sistema: s, panel, abrir, enfocar } = usarQuieto(), cerrar = () => { abrir(null); enfocar(null) }
  // Escape la cierra esté donde esté el foco: la fila que la abrió puede no tenerlo.
  const abierta = panel?.tipo === 'equipo'
  useEffect(() => { if (!abierta) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) { abrir(null); enfocar(null) } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [abierta]) // eslint-disable-line -- abrir y enfocar no cambian de oficio
  return <AnimatePresence initial={false}>{panel?.tipo === 'equipo' && <motion.aside key={'p' + panel.id} className="t-ficha sobre-p" aria-label="Ficha del equipo" initial={quieto() ? { opacity: 0 } : { x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ type: 'spring', ...muelles.espacio.normal }}><div className="fila entre t-ficha-c"><span className="fila subtitulo"><Icono n={ICONO[panel.id as 'link']} t={22} />{s.equipos.find((e) => e.id === panel.id)?.nombre}</span><BotonIcono n="cerrar" nombre="Cerrar la ficha (Esc)" chico claro onClick={cerrar} /></div><FichaEquipo id={panel.id as 'link'} /></motion.aside>}</AnimatePresence>
}
export function ClienteEscritorio() {
  const { sistema: s } = usarQuieto(), T = useMemo(() => tarjetasDe(s), [s.id, s.tipo, s.planta.bateriaKwh > 0, s.equipos.length, haLeido(s), inversionDe(s).falta]), P = usePanel(T, useVistaCliente('inicio-cliente', true)) // eslint-disable-line -- las tarjetas leen lo suyo: solo cambian si cambia lo que hay instalado
  return <Escritorio titulo={s.nombre} panel={P}>
    <Capas />
    {!P.editando && <div className="aviso-e"><AvisoEstado /></div>}
    <div className="tablero-p">
      <Panel p={P} />
      {!P.editando && <FichaAlLado />}
    </div>
  </Escritorio>
}
