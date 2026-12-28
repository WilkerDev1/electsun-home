import { useEffect, useRef, useState } from 'react'
import { usar } from '../contexto'
import { avisosDe, donde, sinVisita, tituloDia } from '../datos/app.ts'
import { agendaDe } from '../datos/flota.ts'
import { horaParada } from '../datos/jornada.ts'
import { duracion, fraccionDia, num, sol } from '../datos/modelo.ts'
import { Cielo, suelo } from '../escena/Cielo'
import { Luces, temaDe, usePaquete } from '../escena/Escena'
import { copa } from '../escena/perfiles'
import { Icono } from '../iconos'
import { quieto, useAncho } from '../movimiento'
import { Corrida } from '../panel/Corrida'
import { delTablero, type Piezas as Mapa } from '../panel/piezas'
import { useVistaFlota } from '../panel/vivas'
import { useOperacion } from './TecnicoEscritorio'
import { BotonIcono, Carga, Insignia } from '../ui/base'
import { refrescar } from '../fuentes/motor.ts'
import { ponPedido } from '../datos/vinculo.ts'
import { abreAvisos, navega } from '../ui/Navegacion'
import type { Item } from '../datos/flota.ts'
import { useTirar } from './ClienteMovil'
import { EnPausa } from './visita/Boton'
import { Guardado } from './visita/Guardado'
import { ArcoJornada, Atajos, CeldaActividad, CeldaFlota, CeldasLinks, CeldasVisita, CeldaVence, DiaFlota, Empezar, enArco, Lleva, Piezas, Ruta, Sistemas, TeNecesitan } from './tecnico'
import { cieloArriba, useBarra } from '../nativo/barras.ts'
import { useBajado, Velo } from '../ui/Velo'
import { aumento } from '../nativo/letra.ts'

/** Cielo, jornada y el edificio de la visita que toca, con el problema señalado donde está. */
export function HeroeTecnico({ alto, compacto }: { alto: number; compacto?: boolean }) {
  const { ahora, tocarSistema } = usar(), [ref, { w }] = useAncho<HTMLDivElement>(390), { p: toca, faltan, enCurso, manana, cuando, lista, nada } = agendaDe(ahora), p = toca ?? sinVisita(), pq = usePaquete(p.item.escena), noche = sol(ahora).altura < -0.6
  const c = pq?.caja ?? [0.15, 0.3, 0.92, 0.85], arco = compacto ? 176 : 204, arriba = compacto ? 62 : 140, altoA = compacto ? 130 : 142, Wtope = Math.min((w * 0.99) / (c[2]! - c[0]!), ((alto - arco - (compacto ? 20 : 78)) * 1.2) / (c[3]! - c[1]!)), pone = (W: number) => { const H = (W * 1250) / 1500; return { W, H, ox: w / 2 - ((c[0]! + c[2]!) / 2) * W, oy: alto - 16 - c[3]! * H } }, choca = (q: ReturnType<typeof pone>) => lista.some((v) => { const a = enArco(v.hora, w, altoA); return q.oy + copa(p.item.escena, (a.x - 26 - q.ox) / q.W, (a.x + 26 - q.ox) / q.W) * q.H < arriba + a.y + 20 }), { W, H, ox, oy } = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.66].map((k) => pone(Wtope * k)).find((q) => !choca(q)) ?? pone(Wtope * 0.66), d = donde(p.item), a = d && pq ? pq.anclajes[d[0]] : null, ax = a ? ox + a.x * W : 0, ay = a ? oy + a.y * H : 0, izq = ax > w / 2 && p.hora > 11, techo = oy + c[1]! * H, tono = p.item.estado === 'aviso' ? 'var(--sol)' : 'var(--fallaViva)'
  const dice = p.item.sinLink ? 'Sin Electsun Link' : p.item.estado === 'sindatos' ? 'Link sin respuesta' : (p.item.asunto ?? '')
  // El aviso va sobre el techo, y más abajo si ahí caería encima de una parada del arco.
  const g = aumento(), wa = Math.min(w - 16, Math.max(196, 72 + dice.length * 7.4) * g), xa = izq ? Math.max(ax, Math.min(w - 36, (64 + dice.length * 7.4) * g)) : Math.max(8, Math.min(w - wa, Math.max(40, ax))), [x1, x2] = izq ? [xa - wa, xa] : [xa, xa + wa]
  const libre = lista.map((v) => enArco(v.hora, w, altoA)).filter((q) => q.x > x1 - 24 && q.x < x2 + 24).map((q) => arriba + q.y + 26), ya = Math.max(120, techo - 40, Math.min(ay - 56, Math.max(...libre, 0)))
  if (nada) return <section ref={ref} className="t-heroe nada" style={{ height: compacto ? alto : 330 }} data-noche={noche} data-tema={temaDe(ahora)} aria-label="Tu próxima visita"><Cielo h={ahora} nubes={0.25} corte={compacto ? 122 : 97} hasta={compacto ? suelo(ahora) : undefined} /><div className="t-cuenta"><span className="cifra-l">Sin visitas</span><span>La oficina no te ha puesto ninguna</span></div><div className="t-arco" style={{ top: compacto ? Math.max(arriba, alto - altoA - 16) : arriba }}><ArcoJornada w={w} alto={altoA} /></div></section>
  return <section ref={ref} className="t-heroe" style={{ height: alto }} data-noche={noche} data-tema={temaDe(ahora)} aria-label="Tu próxima visita"><Cielo h={ahora} nubes={0.25} corte={compacto ? 122 : 97} hasta={compacto ? suelo(ahora) : undefined} />
    <div className="t-cuenta"><span className="cifra-xl">{!toca ? 'Sin visitas' : enCurso ? 'Ahora' : manana || p.estado === 'camino' || faltan <= 0 ? horaParada(p.hora, p.real) : duracion(Math.max(1 / 12, Math.round(faltan * 12) / 12))}</span><span>{!toca || enCurso ? p.item.nombre : manana || faltan <= 0 ? `${cuando ?? 'mañana'}, ${p.item.nombre}` : p.estado === 'camino' ? `llegas a ${p.item.nombre}` : `para ${p.item.nombre}`}</span></div>
    <div className="t-arco" style={{ top: arriba }}><ArcoJornada w={w} alto={altoA} /></div>
    <button type="button" className="t-edif" data-mini aria-label={`Abrir ${p.item.nombre}`} style={{ left: ox, top: oy, width: W, height: H }} onClick={(e) => tocarSistema(p.item.id, e.currentTarget)}><Luces escena={p.item.escena} tipo={p.item.tipo} d={fraccionDia(ahora)} nubes={0.2} gris={p.item.estado === 'sindatos' ? 0.6 : 0} /></button>
    {a && d && <><svg className="capa" width={w} height={alto} aria-hidden><path d={`M${ax} ${ay}V${Math.max(techo - 2, 120)}`} stroke={noche ? '#fff' : '#0A1B3D'} strokeOpacity=".6" strokeWidth="1.500" strokeDasharray="1 4.500" strokeLinecap="round" /><circle cx={ax} cy={ay} r="9" fill={tono} className="late" opacity=".5" /><circle cx={ax} cy={ay} r="6" fill={tono} stroke="#fff" strokeWidth="2.200" /></svg>
      <button type="button" className={`llamada mini t-mal ${p.item.estado === 'aviso' ? 'ojo' : 'mal'} ${izq ? 'izq' : ''}`} style={{ left: xa, top: ya }} onClick={(e) => tocarSistema(p.item.id, e.currentTarget)}><span className="llam-ic" style={{ background: tono, color: '#1A0300' }}><Icono n={p.item.estado === 'sinluz' ? 'sinluz' : p.item.sinLink ? 'link' : p.item.estado === 'sindatos' ? 'sindatos' : p.item.averia ? 'inversor' : 'panel'} t={18} /></span><span className="llam-t"><b>{dice}</b></span></button></>}
  </section>
}
export function TecnicoMovil() {
  const c = usar(), { ponerMenu, avisar, ahora } = c, tirar = useTirar(() => { refrescar(); avisar('Al día') }), [baja, bajar] = useState(false), antes = useRef(0), ag = agendaDe(ahora), [pieza, elegir] = useState<string | null>(null), bajado = useBajado()
  useBarra(bajado ? null : cieloArriba(ahora, 0.25))
  useEffect(() => { const f = () => { const y = scrollY; if (Math.abs(y - antes.current) > 8) { bajar(y > antes.current && y > 240); antes.current = y } }; addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [])
  const E = useVistaFlota('inicio-tecnico', false, (t) => !['mapa', 'ficha'].includes(t)), { tarjetas } = useOperacion(false), P: Mapa = { ...delTablero(tarjetas),
    agenda: { w: 6, alto: 380, sin: ag.nada ? 'Sin visitas' : null, ve: () => <section className="bloque" aria-label="La visita">{ag.p ? <><CeldasVisita {...ag} p={ag.p} boton={ag.p.id && <div className="celda"><Empezar p={ag.p} mapa={false} /></div>} />{!ag.enCurso && <div className="celda"><Lleva p={ag.p} /></div>}</> : <p className="celda b-nada"><Icono n="calendario" t={26} />Sin visitas</p>}</section> },
    ruta: { w: 6, alto: 260, sin: ag.nada || !ag.lista.length ? 'Sin visitas' : null, ve: () => <section className="bloque"><div className="celda"><div className="cabeza"><h2>{ag.manana ? `Ruta ${(ag.cuando ?? 'mañana').replace(/^(hoy|mañana)$/, 'de $1').replace(/^(?!de )(el )?/, 'del ')}`  : 'Ruta de hoy'}</h2><span className="etiqueta tinta2">{ag.lista.some((p) => p.km !== null) && `${num(ag.lista.reduce((a, p) => a + (p.km ?? 0), 0), 0)} km`}</span></div><Ruta /></div></section> },
    necesitan: { w: 6, alto: 260, ve: () => <section aria-label="Te necesitan"><h2 className="titular m-t">Te necesitan</h2><TeNecesitan /></section> },
    atajos: { w: 6, alto: 180, ve: () => <Atajos /> },
    flota: { w: 6, alto: 460, ve: () => <section className="bloque" aria-label="La flota"><CeldaFlota /><DiaFlota /><div className="celda"><Piezas sel={pieza} elegir={elegir} /></div></section> },
    tabla: { alto: 520, ve: () => <Sistemas /> },
    links: { w: 6, alto: 220, ve: () => <section className="bloque" aria-label="Electsun Link"><CeldasLinks /></section> },
    vence: { w: 6, alto: 260, ve: () => <section className="bloque"><CeldaVence /></section> },
    actividad: { w: 6, alto: 320, ve: () => <section className="bloque"><CeldaActividad /></section> } }
  return (
    <div className="movil" {...tirar.eventos}>
      <Velo />
      <header className="m-barra"><BotonIcono n="menu" nombre="Abrir el menú" onClick={() => ponerMenu(true)} /><span className="m-sis dia"><span>{tituloDia()}</span><span>{tituloDia().replace(/^(\p{L}{3})\p{L}*/u, '$1')}</span></span><Guardado /><BotonIcono n="campana" nombre={`Avisos: ${avisosDe('tecnico')}`} aviso={avisosDe('tecnico')} onClick={() => abreAvisos(c)} /></header>
      {(tirar.y > 2 || tirar.cargando) && <div className="m-tirar" style={{ translate: `-50% ${tirar.y}px`, opacity: Math.min(1, tirar.y / 40) }}><Carga gira avance={tirar.cargando ? undefined : tirar.y / 110} /></div>}
      <main style={{ translate: `0 ${tirar.y * 0.5}px`, transition: tirar.y && !tirar.cargando ? 'none' : 'translate var(--espacio)' }}>
        <h1 className="oculto">Inicio del técnico</h1>
        <HeroeTecnico alto={510} />
        <div className="m-cuerpo">
          <EnPausa />
          <Corrida E={E} piezas={P} donde="Tu inicio" />
        </div>
      </main>
      <nav className={`flota ${baja ? 'corta-b' : ''}`} aria-label="Principal"><div className="flota-b">{([['inicio', 'inicio', 'Inicio'], ['calendario', 'agenda', 'Agenda'], ['casa', 'sistemas', 'Sistemas']] as const).map(([n, id, t]) => <button type="button" key={id} aria-current={id === 'inicio' ? 'page' : undefined} aria-label={t} onClick={() => (id === 'inicio' ? scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' }) : navega(c, id, t))}><Icono n={n} /><span>{t}</span></button>)}</div>
        <button type="button" className="flota-f" onClick={() => ponPedido({})} aria-label="Vincular un Electsun Link"><Insignia n="link" de="cuadrado" a="galleta4" t={64} fondo="var(--sol)" tinta="#2B1700" icono={28} /></button></nav>
    </div>
  )
}
