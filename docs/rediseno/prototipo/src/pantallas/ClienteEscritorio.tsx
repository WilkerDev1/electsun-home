import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState, type ReactNode } from 'react'
import { muelles } from '../../../tokens'
import { usar, useResumen, type Foco } from '../contexto'
import { duracion, num } from '../datos/modelo.ts'
import { fechaHace } from '../datos/ficha.ts'
import { fabricaDe, hayDe } from '../datos/inicio.ts'
import { fecha } from '../datos/negocio.ts'
import { dinero } from '../datos/papeles.ts'
import { historiaDe, linkDe, type Sistema } from '../datos/sistemas.ts'
import { CasaViva } from '../escena/CasaViva'
import { Chispa } from '../graficas/comun'
import { Pistas } from '../graficas/Pistas'
import { Icono, type NombreIcono } from '../iconos'
import { quieto, useMedia } from '../movimiento'
import { Panel } from '../panel/Panel'
import { usePanel, type Tarjeta } from '../panel/usePanel'
import { BotonIcono, Cifra, Grupo, Insignia } from '../ui/base'
import { Escritorio } from '../ui/Escritorio'
import { irA } from '../ui/Navegacion'
import { AvisoEstado, CeldaAhorro, CeldaBalance, CeldaBateria, CeldaCalle, CeldaCalor, CeldaClima, CeldaCO2, CeldaContrato, CeldaMes, CeldaPendiente, CeldaGeneracion, CeldaIndependencia, CeldaPropia, CeldaHoras, CeldaRetorno, CeldaSalud, CeldasBateria, CeldasClima, CeldasHoy, CeldaSemana, CeldaTension, CeldaVisita } from './bloques'
import { FichaEquipo, ICONO, ImagenEquipo, lecturasDe, resumenEquipo, Senal } from './equipos'
import { FotoEstudio } from './estudio'
import { usePapeles } from './cliente/vivo.ts'

const AFOCO = { paneles: 'paneles', inversor: 'inversor', bateria: 'bateria', medidor: 'medidor', link: 'inversor' } as const, AEQUIPO: Record<Exclude<Foco, null>, string | null> = { paneles: 'paneles', inversor: 'inversor', bateria: 'bateria', medidor: 'medidor', red: 'medidor', casa: null }
/** Las cuatro corrientes de ahora. Su cifra y su punto siguen al cursor de las gráficas. */
function Ahora({ t = 0 }: { t?: number }) {
  const { m, dia, ahora, mirada, sistema: s, abrir, enfocar, estado } = usar(), { b, autonomia: dura } = useResumen(), hasta = Math.round((estado === 'sindatos' ? ahora - 0.95 : ahora) * 6)
  const alta = useMedia('(min-height: 1000px)')
  /** De respaldo y llena: su cifra es la carga, no un cero. */
  const quieta = s.usoBateria === 'respaldo' && Math.abs(m.bateria ?? 1) <= 0.05 && (m.soc ?? 0) >= 90
  const F: { id: Exclude<Foco, null>; n: NombreIcono; nombre: string; v: number | null; u?: string; serie: (number | null)[]; c: string; r?: string; hoy: number; tono: string; forma: 'galleta12' | 'pentagono' | 'cuadrado' | 'gema' }[] = [
    { id: 'paneles', n: 'sol', nombre: m.estimado ? 'Sol, previsto' : 'Sol', v: m.pv, serie: dia.pv, c: 'var(--sol)', hoy: b.sol, tono: 'var(--sol)', forma: 'galleta12' }, { id: 'casa', n: 'casa', nombre: 'Casa', v: m.casa, serie: dia.casa, c: 'var(--casa)', hoy: b.casa, tono: 'var(--casa)', forma: 'pentagono' },
    ...(s.tipo !== 'inyeccion' ? [{ id: 'bateria' as const, n: 'bateria' as const, nombre: (m.bateria ?? 0) < -0.05 ? 'Cargando' : (m.bateria ?? 0) > 0.05 ? 'De la batería' : quieta ? 'Batería, lista' : 'Batería', v: quieta ? m.soc : m.bateria === null ? null : Math.abs(m.bateria), u: quieta ? '%' : undefined, serie: quieta ? dia.soc : dia.bateria.map((x) => (x === null ? null : Math.abs(x))), c: 'var(--bateriaTrazo)', hoy: (m.bateria ?? 0) < 0 ? b.solBateria : b.bateriaSale, tono: 'var(--bateria)', forma: 'cuadrado' as const }] : []),
    ...(s.tipo !== 'aislado' ? [{ id: 'red' as const, n: (m.sinLuz ? 'sinluz' : 'poste') as NombreIcono, nombre: m.sinLuz ? 'Sin luz' : m.suelto ? 'Calle, con luz' : (m.calle ?? 0) < -0.05 ? 'A la calle' : 'De la calle', v: m.sinLuz ? null : m.calle === null ? null : Math.abs(m.calle), serie: dia.calle.map((x) => (x === null ? null : Math.abs(x))), c: 'var(--calle)', hoy: (m.calle ?? 0) < 0 ? b.solCalle : b.calleCasa, tono: m.sinLuz ? 'var(--fallaViva)' : 'var(--calle)', forma: 'gema' as const }] : []),
  ]
  return <div className={`bloque ahora a-${t}`}>{F.map((f) => <button type="button" key={f.id} className="celda" onClick={() => { enfocar(f.id); const e = AEQUIPO[f.id]; if (e) abrir({ tipo: 'equipo', id: e }) }}>
    <span className="fila"><Insignia n={f.n} de={f.forma} a="circulo" t={34} fondo={f.tono} tinta={f.id === 'casa' ? 'var(--celda)' : '#0A1B3D'} /><span className="etiqueta crece corta">{f.nombre}</span><span className="mini tinta2">{f.u ? (dura === null ? '' : dura >= 47 ? '+2 días' : `≈ ${duracion(Math.round(dura * 2) / 2)}`) : `${num(f.hoy, 1)} kWh`}</span></span>
    <span className="ah-b"><span className="cifra-m"><Cifra v={f.v} dec={f.u ? 0 : 1} u={f.u ?? 'kW'} /></span><span className="ah-g"><Chispa v={f.serie} esperado={f.id === 'paneles' ? dia.esperado : undefined} color={f.c} alto={t === 2 ? 34 : alta ? 70 : 40} hasta={hasta} marca={mirada ?? ahora} /></span></span></button>)}</div>
}
/** El tiempo, escrito sobre el propio cielo de la escena. */
function EnElCielo() {
  const { clima: c, b, previsto } = useResumen(), { h, foco, estado } = usar(), N = { despejado: 'Despejado', parcial: 'Sol y nubes', nublado: 'Nublado', lluvia: 'Lluvia', tormenta: 'Tormenta', noche: 'Despejado' }
  const bajo = h > 4 && h < 8.6
  return <div className={`en-cielo ${foco ? 'fuera' : ''} ${bajo ? 'der' : ''}`}><span className="n">{num(c.temp, 0)}°</span><span><b>{N[c.cielo]}</b><small>{previsto - b.sol > 0.2 && estado !== 'sindatos' ? `≈ ${num(previsto, 0)} kWh hoy` : `Viento ${num(c.viento, 0)} km/h`}</small></span></div>
}
type Orden = 'nombre' | 'garantia' | 'estado'
/** Tabla de equipos: se ordena, se recorre con el teclado y abre la ficha al lado sin perder el sitio. */
function TablaEquipos({ corta, justa }: { corta?: boolean; justa?: boolean }) {
  const c = usar(), { sistema: s, abrir, enfocar, panel, estado } = c, { b } = useResumen(), [o, ordenar] = useState<{ k: Orden; al: 1 | -1 }>({ k: 'nombre', al: 1 }), k = linkDe(s, estado), mal = (id: string) => (estado === 'falla' && id === (s.averia ?? 'paneles')) || (id === 'link' && !k.enLinea)
  const E = [...s.equipos].sort((a, z) => (o.k === 'garantia' ? a.garantia - z.garantia : o.k === 'estado' ? +mal(z.id) - +mal(a.id) : 0) * o.al), th = (id: Orden, t: string) => <th aria-sort={o.k === id ? (o.al > 0 ? 'ascending' : 'descending') : undefined}><button type="button" onClick={() => ordenar({ k: id, al: o.k === id ? (-o.al as 1 | -1) : 1 })}>{t}<Icono n={o.k === id && o.al < 0 ? 'arriba' : 'abajo'} t={14} style={{ opacity: o.k === id ? 1 : 0.25 }} /></button></th>
  const ver = (id: string) => { abrir({ tipo: 'equipo', id }); enfocar(AFOCO[id as 'link']); scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' }) }
  return <div className={`celda tabla-c ${justa ? 'justa' : ''}`}><div className="cabeza"><h2>Tus equipos</h2></div><table className="tabla"><thead><tr>{th('nombre', 'Equipo')}<th>Ahora</th><th className="ancha">Dentro de su límite</th>{!corta && th('garantia', 'Garantía')}{th('estado', 'Estado')}</tr></thead><tbody>{E.map((e) => { const r = resumenEquipo(e, c, b), l = lecturasDe(e.id, c).find((x) => x.rango && x.v !== null && x.v >= 0), g = l?.rango, x = g && l.v !== null ? Math.min(1, Math.max(0, Math.abs(l.v - Math.max(0, g.a)) / (g.bueno[1] - Math.max(0, g.a)))) : null; return (
    <tr key={e.id} tabIndex={0} aria-selected={panel?.id === e.id} onClick={() => ver(e.id)} onKeyDown={(t) => (t.key === 'Enter' || t.key === ' ') && (t.preventDefault(), ver(e.id))}>
      <td><span className="fila" style={{ gap: 14 }}><span className={`t-img ${e.id === 'link' ? 'mar' : ''}`}><ImagenEquipo id={e.id} alto={56} /></span><span className="corta"><b>{e.cantidad > 1 ? `${e.cantidad} × ` : ''}{e.modelo}</b><small className="tinta2">{e.nombre === e.modelo ? e.marca : `${e.nombre}, ${e.marca}`}</small></span></span></td>
      <td className="cifra-s">{e.id === 'link' ? <span className="fila">{k.via}<Senal n={k.barras} t={18} /></span> : <Cifra v={r.v} dec={r.dec} u={r.u} />}</td>
      <td className="ancha">{x !== null && l ? <span className="t-lim"><i><em style={{ width: `${x * 100}%`, background: e.id === 'link' ? 'var(--bien)' : x > 1 ? 'var(--fallaViva)' : x > 0.92 ? 'var(--sol)' : 'var(--bien)' }} /></i><small className="tinta2">{num(l.v, l.dec > 1 ? 1 : l.dec)} de {num(g!.bueno[1], 0)} {l.u}</small></span> : <span className="tinta2">—</span>}</td>
      {!corta && <td><span className="t-gar"><i style={{ ['--v' as string]: e.garantia / e.de }} />{num(e.garantia, 0)} {Math.round(e.garantia) === 1 ? 'año' : 'años'}</span></td>}
      <td><span className={`pildora ${mal(e.id) ? 'mal' : 'bien'}`}><Icono n={mal(e.id) ? 'alerta' : 'hecho'} t={15} />{mal(e.id) ? (e.id === 'link' ? 'Sin conexión' : 'Falla') : 'Bien'}</span></td></tr>) })}</tbody></table></div>
}
/** Lo último de cada cosa, lo que espera respuesta primero. Cada renglón abre el suyo. */
function Papeles({ justa }: { justa?: boolean }) {
  const { ir } = usar(), P = usePapeles(), [f, filtrar] = useState<'todo' | 'visitas' | 'dinero'>('todo')
  const T = useMemo((): { id: string; ve: string; de?: string; g: 'visitas' | 'dinero'; t: string; n: NombreIcono; d: string; dia: number; i: string; e: string; tono: string; pide: boolean }[] => [
    ...P.cotizaciones.filter((c) => c.pide || c.enviada > -90).map((c) => ({ id: c.id, ve: 'cotizaciones', de: c.id, g: 'dinero' as const, t: 'Cotización', n: 'factura' as const, d: c.motivo, dia: c.enviada, i: dinero(c.total, c.moneda), e: c.pide ? 'Espera tu respuesta' : c.estado === 'aceptada' ? 'Aceptada' : 'Cerrada', tono: c.pide ? 'aviso' : c.estado === 'aceptada' ? 'bien' : 'gris', pide: c.pide })),
    ...P.visitas.proximas.map((v) => ({ id: v.id, ve: 'visitas', g: 'visitas' as const, t: 'Visita', n: 'visita' as const, d: v.que, dia: v.dia, i: '', e: v.estado === 'confirmar' ? 'Por confirmar' : v.estado === 'camino' ? 'En curso' : 'Puesta', tono: v.estado === 'confirmar' ? 'aviso' : 'gris', pide: v.estado === 'confirmar' })),
    ...P.facturas.map((q) => ({ id: q.id, ve: 'facturas', de: q.id, g: 'dinero' as const, t: 'Factura', n: 'billete' as const, d: q.concepto, dia: q.emitida, i: dinero(q.total, q.moneda), e: q.estado === 'pendiente' ? 'Por pagar' : q.estado === 'pagada' ? 'Pagada' : 'Anulada', tono: q.estado === 'pendiente' ? 'aviso' : q.estado === 'pagada' ? 'bien' : 'gris', pide: q.estado === 'pendiente' })),
    ...P.visitas.hechas.map((v) => ({ id: v.id, ve: 'visitas', de: v.id, g: 'visitas' as const, t: 'Informe', n: 'documento' as const, d: v.que, dia: v.dia, i: '', e: v.pendientes ? `${v.pendientes} por hacer` : 'Listo', tono: v.pendientes ? 'aviso' : 'bien', pide: false })),
  ].sort((a, b) => +b.pide - +a.pide || b.dia - a.dia), [P]), L = T.filter((p) => f === 'todo' || p.g === f).slice(0, 5), abre = (p: (typeof T)[number]) => ir({ id: p.ve, de: p.de })
  return <div className={`celda tabla-c ${justa ? 'justa' : ''}`}><div className="cabeza"><h2>Servicio y papeles</h2><Grupo bajo nombre="Filtrar" v={f} poner={filtrar} de={[['todo', 'Todo'], ['visitas', 'Visitas'], ['dinero', 'Dinero']]} /></div><table className="tabla"><tbody>{L.map((p) => <tr key={p.id} tabIndex={0} onClick={() => abre(p)} onKeyDown={(e) => e.key === 'Enter' && abre(p)}><td><span className="fila" style={{ gap: 12 }}><Icono n={p.n} t={22} /><span className="corta"><b>{p.d}</b><small className="tinta2">{p.t}</small></span></span></td><td className="tinta2"><span className="junto">{fecha(p.dia)}</span></td><td className="cifra-s der">{p.i}</td><td><span className={`pildora ${p.tono}`}>{p.e}</span></td></tr>)}</tbody></table></div>
}
/** El Link de casa, en grande: si está en línea, por dónde y con qué señal. */
function CeldaLink({ alto = 150 }: { alto?: number }) {
  const { sistema: s, estado, abrir } = usar(), k = linkDe(s, estado)
  return <button type="button" className={`celda mar links-c c-link ${k.enLinea ? '' : 'callado'}`} onClick={() => abrir({ tipo: 'equipo', id: 'link' })}><span className="crece"><span className="subtitulo" style={{ display: 'block' }}>Electsun Link</span><span className="titular" style={{ display: 'block', margin: '6px 0 2px' }}>{k.enLinea ? 'En línea' : 'Sin conexión'}</span><span className="fila etiqueta tinta2">{k.via}<Senal n={k.barras} t={18} />hace {k.hace}</span></span><span className="links-d"><FotoEstudio id="link" alto={alto} luz={k.enLinea ? 'bien' : 'falla'} /></span></button>
}
/** El día que más dio de los últimos 30, y los que le siguen. */
function CeldaMejor() {
  const { sistema: s } = usar(), D = [...historiaDe(s).dias].sort((a, b) => b.pv - a.pv).slice(0, 5), top = D[0]!.pv
  return <div className="celda mejor"><div className="cabeza"><Insignia n="sol" de="soleada" a="galleta12" t={36} fondo="var(--sol)" tinta="#2B1700" /><h2>Tus mejores días</h2></div><ol>{D.map((d) => <li key={d.k}><span className="etiqueta tinta2">{fechaHace(d.k, false)}</span><i><em style={{ width: `${(d.pv / top) * 100}%` }} /></i><b>{num(d.pv, 1)}</b></li>)}</ol></div>
}
/** Sin tarifa no hay ahorro que enseñar: se pide la tarifa, y ya. */
function CeldaTarifa() { const { ir } = usar(); return <button type="button" className="celda mar pide-t" onClick={() => ir({ id: 'dinero' })}><Insignia n="billete" de="galleta7" a="galleta12" t={44} fondo="var(--sol)" tinta="#2B1700" /><span className="crece"><b className="subtitulo">¿A cuánto te sale el kWh?</b><span className="etiqueta tinta2">Con eso sale tu ahorro</span></span><Icono n="derecha" t={20} /></button> }
/** Una casa sin visitas ni papeles: una sola tarjeta para las dos cosas. */
function CeldaServicio() { const { avisar } = usar(); return <button type="button" className="celda pide-t" onClick={() => irA(avisar, 'pedir', 'Pedir servicio')}><Insignia n="llave" de="cuadrado" a="galleta4" t={44} /><span className="crece"><b className="subtitulo">Pedir servicio</b><span className="etiqueta tinta2">Sin visitas ni papeles</span></span><Icono n="derecha" t={20} /></button> }
/** Las tarjetas del cliente. La primera talla es la chica; la de fábrica se dice abajo. */
const tarjetasDe = (s: Sistema): Tarjeta[] => {
  const h = hayDe(s), bat = s.planta.bateriaKwh > 0, red = s.tipo !== 'aislado', B = (x: ReactNode, c = '') => <div className={`bloque llena ${c}`}>{x}</div>, E = 'Energía', D = 'Dinero', Q = 'Equipos', C = 'Clima', V = 'Servicio'
  return [
    { id: 'casa', nombre: 'Tu casa', n: 'casa', grupo: E, tallas: [{ w: 10, h: 7 }, { w: 14, h: 8 }, { w: 24, h: 9 }], pinta: () => <Casa /> },
    { id: 'ahora', nombre: 'Ahora mismo', n: 'pulso', grupo: E, tallas: [{ w: 6, h: 7 }, { w: 12, h: 4 }, { w: 24, h: 2 }], pinta: (m) => <Ahora t={m.t} /> },
    ...(bat ? [{ id: 'bateria', nombre: 'Batería', n: 'bateria', grupo: E, tallas: [{ w: 8, h: 5 }, { w: 8, h: 8 }, { w: 8, h: 7 }], pinta: (m) => B(<><CeldaBateria compacta />{m.t === 1 && <div className="tres apretada"><CeldasBateria /></div>}</>, 'arriba') } as Tarjeta, { id: 'batdatos', nombre: 'La batería en números', n: 'grafica', grupo: E, tallas: [{ w: 8, h: 3 }], pinta: () => B(<div className="tres apretada"><CeldasBateria /></div>) } as Tarjeta] : []),
    { id: 'balance', nombre: 'De dónde y adónde', n: 'equipos', grupo: E, tallas: [{ w: 8, h: 4 }, { w: 12, h: 6 }, { w: 8, h: 5 }], pinta: () => B(<CeldaBalance libre />) },
    { id: 'dia', nombre: 'El día', n: 'grafica', grupo: E, tallas: [{ w: 12, h: 5 }, { w: 16, h: 5 }, { w: 24, h: 7 }, { w: 16, h: 4 }], pinta: (m) => B(<Pistas libre sola={m.t === 3} />) },
    { id: 'mes', nombre: 'Este mes', n: 'calendario', grupo: E, tallas: [{ w: 8, h: 4 }, { w: 8, h: 7 }], pinta: () => B(<CeldaMes fuerte={!bat} />) },
    { id: 'generacion', nombre: 'Producción', n: 'sol', grupo: E, tallas: [{ w: 8, h: 5 }, { w: 10, h: 6 }, { w: 24, h: 6 }], pinta: () => B(<CeldaGeneracion libre />) },
    { id: 'calor', nombre: 'A qué hora produces más', n: 'reloj', grupo: E, tallas: [{ w: 8, h: 6 }, { w: 12, h: 7 }], pinta: () => B(<CeldaCalor libre />) },
    ...(h.tarifa ? [] : [{ id: 'tarifa', nombre: 'Tu tarifa', n: 'billete', grupo: D, tallas: [{ w: 6, h: 2 }, { w: 8, h: 2 }], pinta: () => B(<CeldaTarifa />) } as Tarjeta]),
    { id: 'ahorro', nombre: 'Ahorro', n: 'billete', grupo: D, tallas: [{ w: 6, h: 4 }, { w: 8, h: 5 }], pinta: () => B(<CeldaAhorro libre />) },
    { id: 'retorno', nombre: 'Tu inversión', n: 'hoja', grupo: D, tallas: [{ w: 6, h: 2 }], pinta: () => B(<CeldaRetorno />, 'medio-v') },
    { id: 'equipos', nombre: 'Tus equipos', n: 'equipos', grupo: Q, tallas: [{ w: 12, h: 7 }, { w: 16, h: 7 }, { w: 24, h: 7 }], pinta: (m) => B(<TablaEquipos corta={m.w < 640} justa={m.w < 610} />, 'rueda-v') },
    { id: 'salud', nombre: 'Salud del sistema', n: 'corazon', grupo: Q, tallas: [{ w: 8, h: 3 }, { w: 10, h: 4 }], pinta: (m) => B(<CeldaSalud aro={Math.min(148, m.h - 96)} />) },
    { id: 'link', nombre: 'Electsun Link', n: 'link', grupo: Q, tallas: [{ w: 8, h: 3 }, { w: 8, h: 5 }], pinta: (m) => B(<CeldaLink alto={Math.min(224, m.h - 48)} />) },
    { id: 'pendiente', nombre: 'Pendiente', n: 'campana', grupo: V, tallas: [{ w: 8, h: 4 }, { w: 8, h: 5 }, { w: 12, h: 5 }], pinta: () => B(<CeldaPendiente />, 'rueda-v') },
    { id: 'visita', nombre: 'Próxima visita', n: 'visita', grupo: V, tallas: [{ w: 8, h: 2 }], pinta: () => B(<CeldaVisita />) },
    ...(h.visita || h.papeles ? [] : [{ id: 'servicio', nombre: 'Servicio', n: 'llave', grupo: V, tallas: [{ w: 8, h: 2 }], pinta: () => B(<CeldaServicio />) } as Tarjeta]),
    { id: 'contrato', nombre: 'Tu plan', n: 'documento', grupo: V, tallas: [{ w: 4, h: 2 }], pinta: () => B(<CeldaContrato />) },
    { id: 'independencia', nombre: 'Sin la calle', n: 'escudo', grupo: E, tallas: [{ w: 4, h: 2 }, { w: 6, h: 3 }], pinta: (m) => B(<CeldaIndependencia alto={m.t ? 118 : 66} />) },
    { id: 'propia', nombre: 'Energía propia', n: 'escudo', grupo: E, tallas: [{ w: 8, h: 4 }, { w: 12, h: 5 }], pinta: () => B(<CeldaPropia />) },
    { id: 'clima', nombre: 'Clima', n: 'nube', grupo: C, tallas: [{ w: 7, h: 4 }, { w: 7, h: 6 }, { w: 10, h: 6 }], pinta: (m) => B(<><CeldaClima />{m.t > 0 && <div className="cuatro"><CeldasClima /></div>}</>, 'arriba') },
    { id: 'semana', nombre: 'Pronóstico de tu techo', n: 'sol', grupo: C, tallas: [{ w: 8, h: 6 }, { w: 12, h: 6 }, { w: 17, h: 6 }, { w: 8, h: 5 }, { w: 12, h: 5 }], pinta: () => B(<CeldaSemana />) },
    { id: 'horas', nombre: 'El clima por horas', n: 'termometro', grupo: C, tallas: [{ w: 8, h: 2 }, { w: 14, h: 2 }], pinta: () => B(<CeldaHoras />) },
    ...(red ? [{ id: 'calle', nombre: 'La calle', n: 'poste', grupo: E, tallas: [{ w: 9, h: 5 }, { w: 9, h: 6 }, { w: 17, h: 6 }], pinta: (m) => B(<><CeldaCalle libre />{m.t > 0 && <div className="dos"><CeldaTension /></div>}</>, 'arriba') } as Tarjeta] : []),
    { id: 'co2', nombre: 'CO₂ que evitas', n: 'hoja', grupo: D, tallas: [{ w: 4, h: 2 }], pinta: () => B(<CeldaCO2 />) },
    { id: 'hoy', nombre: 'Hoy en números', n: 'rayo', grupo: E, tallas: [{ w: 8, h: 2 }], pinta: () => B(<div className="tres"><CeldasHoy /></div>) },
    { id: 'mejor', nombre: 'Tus mejores días', n: 'sol', grupo: E, tallas: [{ w: 6, h: 4 }, { w: 8, h: 4 }], pinta: () => B(<CeldaMejor />) },
    { id: 'papeles', nombre: 'Servicio y papeles', n: 'factura', grupo: V, tallas: [{ w: 16, h: 3 }, { w: 12, h: 5 }, { w: 16, h: 5 }, { w: 24, h: 5 }], pinta: (m) => B(<Papeles justa={m.w < 610} />, 'rueda-v') },
  ]
}
function Casa() {
  const { sistema: s, abrir, enfocar, foco } = usar()
  return <section className="t-casa" aria-label="Tu casa ahora"><EnElCielo /><CasaViva modo="panel" alAbrir={(f) => { const e = AEQUIPO[f]; if (e && s.equipos.some((x) => x.id === e)) abrir({ tipo: 'equipo', id: e }); else abrir(null) }} />{foco && <BotonIcono n="cerrar" nombre="Ver la casa entera (Esc)" className="t-alejar" onClick={() => { abrir(null); enfocar(null) }} />}</section>
}
export function ClienteEscritorio() {
  const { sistema: s, panel, abrir, enfocar, estado } = usar(), cerrar = () => { abrir(null); enfocar(null) }, T = useMemo(() => tarjetasDe(s), [s]), F = useMemo(() => fabricaDe(hayDe(s)), [s]), P = usePanel(T, F)
  return <Escritorio titulo={s.nombre} panel={P}>
    {(estado !== 'normal' || s.suelto) && !P.editando && <div className="aviso-e"><AvisoEstado /></div>}
    <div className="tablero-p" onKeyDown={(e) => e.key === 'Escape' && !P.editando && cerrar()}>
      <Panel p={P} />
      <AnimatePresence initial={false}>{panel?.tipo === 'equipo' && !P.editando && <motion.aside key={'p' + panel.id} className="t-ficha sobre-p" aria-label="Ficha del equipo" initial={quieto() ? { opacity: 0 } : { x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ type: 'spring', ...muelles.espacio.normal }}><div className="fila entre t-ficha-c"><span className="fila subtitulo"><Icono n={ICONO[panel.id as 'link']} t={22} />{s.equipos.find((e) => e.id === panel.id)?.nombre}</span><BotonIcono n="cerrar" nombre="Cerrar la ficha (Esc)" chico claro onClick={cerrar} /></div><FichaEquipo id={panel.id as 'link'} /></motion.aside>}</AnimatePresence>
    </div>
  </Escritorio>
}
