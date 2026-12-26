import { useEffect, useRef, type CSSProperties } from 'react'
import { useAnimatedReaction, useReducedMotion, type SharedValue } from 'react-native-reanimated'
import { cieloDe, esOscura, rgb, temaDe } from '@electsun/tokens'
import type { Astros } from '@/cielo/tipos'
import { porciento } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { alturaEn } from '@/reloj/sol'
import { useFase } from '@/tema/Tema'
import { Cifra, Icono, Texto } from '@/ui/base'
import type { Detalle, Entrada } from '../datos'
import { di, estadoInversor, haceBateria, haceCalle, parado, porque, rumbo, vatios } from '../palabras'
import { Signo } from '../ui/Signo'
import { abrirAgua, type Agua } from './agua'
import { calorDe, corrientesDe } from './corrientes'
import type { Caja, PlanoSala } from './plano'
import { Rosa } from './Rosa'

export type Pieza = `string${number}` | 'inversor' | 'bateria' | 'calle' | 'fallas'
const en = (c: Caja): CSSProperties => ({ left: c.x, top: c.y, width: c.ancho, height: c.alto })

/** Los ríos y la tierra. Se dibujan aparte de React: solo se le dice hacia dónde ir. */
function Rios({ d, plano, astros }: { d: Detalle; plano: PlanoSala; astros: SharedValue<Astros> }) {
  const lona = useRef<HTMLCanvasElement>(null), agua = useRef<Agua | null>(null), quieto = useReducedMotion(), fase = useFase()
  const { luz, jornada, lugar } = useReloj()
  const c = corrientesDe(d), clave = JSON.stringify(c, (_, x: unknown) => (typeof x === 'number' ? Number(x.toPrecision(3)) : x))
  const ref = useRef({ c, plano }); ref.current = { c, plano }
  useEffect(() => { agua.current = abrirAgua(lona.current!, quieto); return () => { agua.current?.cerrar(); agua.current = null } }, [quieto])
  const nubes = d.clima.nubes
  const ambiente = useRef<(m: number, x: number) => void>(() => {})
  ambiente.current = (m, x) => {
    const h = alturaEn(jornada, m, lugar), cielo = cieloDe(h), t = temaDe(fase), oscura = esOscura(fase)
    document.documentElement.style.setProperty('--suelo', `rgb(${cielo.suelo.map(Math.round).join()})`)
    const hondo = oscura ? [0.5, 0.54, 0.62] : [0.8, 0.845, 0.9] // el mismo fondo al que llega la tierra dibujada
    document.documentElement.style.setProperty('--hondo', `rgb(${cielo.suelo.map((n, i) => Math.round(n * hondo[i]!)).join()})`)
    agua.current?.ambiente({ suelo: cielo.suelo, halo: cielo.halo, sol: rgb(t.luz), bateria: rgb(oscura ? '#31B6EF' : t.bateria), calle: rgb(oscura ? '#C3CFE6' : '#7C8AA6'), noche: oscura ? 1 : 0, solX: x, brillo: Math.max(0, Math.min(1, (h + 2) / 14)) * (1 - 0.7 * nubes) })
  }
  useEffect(() => { ambiente.current(luz.value, astros.value.x); agua.current?.poner(ref.current.c, ref.current.plano) }, [clave, plano, fase, quieto, nubes, luz, astros])
  useEffect(() => agua.current?.correr(!d.pausado), [d.pausado, quieto])
  useAnimatedReaction(() => ({ m: luz.value, x: astros.value.x }), ({ m, x }) => ambiente.current(m, x), [astros, luz])
  return <canvas ref={lona} aria-hidden style={{ position: 'absolute', left: 0, top: 0, width: plano.ancho, height: plano.alto }} />
}

/** La cuchilla de la calle: cerrada deja pasar la luz, abierta la corta. */
function Cuchilla({ x, y, abierta, alTocar }: { x: number; y: number; abierta: boolean; alTocar: () => void }) {
  return (
    <button type="button" className="cuchilla" role="switch" aria-checked={!abierta} aria-label="Luz de la calle" style={{ left: x, top: y }} onClick={alTocar}>
      <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden>
        <circle cx={24} cy={34} r={3} fill="var(--tinta)" /><circle cx={24} cy={14} r={3} fill={abierta ? 'none' : 'var(--tinta)'} stroke="var(--tinta)" strokeWidth={1.5} />
        <line className="brazo" x1={24} y1={34} x2={24} y2={14} stroke="var(--tinta)" strokeWidth={3} strokeLinecap="round" data-abierta={abierta || undefined} />
      </svg>
      <Texto tipo="nota" numberOfLines={1}>{abierta ? 'Devolver la luz' : 'Cortar la luz'}</Texto>
    </button>
  )
}

export function Sala({ d, plano: p, astros, abierta, alAbrir, mandar }: { d: Detalle; plano: PlanoSala; astros: SharedValue<Astros>; abierta: Pieza | null; alAbrir: (p: Pieza) => void; mandar: (e: Entrada) => void }) {
  const b = d.bateria, i = d.inversor, calor = calorDe(d), corta = !d.red.presente, quieto = parado(d)
  const boton = (k: Pieza) => ({ type: 'button' as const, 'data-pieza': k, 'aria-expanded': abierta === k, onClick: () => alAbrir(k) })
  const sinLuz = d.casa.pide > 5 && d.casa.recibe < 1
  return (
    <section className="sala" aria-label="La sala de máquinas" data-forma={p.forma} style={{ height: p.alto }}>
      <Rios d={d} plano={p} astros={astros} />
      {d.strings.map((s, k) => (
        <button key={k} {...boton(`string${k}`)} className="string" style={en(p.strings[k]!)}>
          <Rosa azimut={s.azimut} sol={d.sol} luz={d.sol.directaNormal > 20 ? Math.min(1, s.directa / d.sol.directaNormal) : 0} tamano={p.forma === 'alta' ? 40 : 52} />
          <span className="dicho">
            <Texto tipo="nota" color="tinta2" numberOfLines={1}>{rumbo(s.azimut)}</Texto>
            <Cifra c={vatios(s.potencia)} />
            <Texto tipo="minima" color="tinta2" numberOfLines={p.forma === 'alta' ? 2 : 1} centro={p.forma === 'alta'}>{porque(s, d)}</Texto>
          </span>
        </button>
      ))}

      <button {...boton('inversor')} className="vidrio inversor" style={en(p.inversor)} data-mal={d.fallas.some((f) => f === 'aislamiento' || f === 'sobretemperatura') || undefined}>
        <span className="linea"><Icono n="inversor" tamano={18} /><Texto tipo="nota" numberOfLines={1}>Inversor</Texto><span className="fin"><Texto tipo="nota" color="tinta2" tabular>{`${Math.round(i.disipador)} °C`}</Texto></span></span>
        {i.rendimiento === null ? <Texto tipo="cifra" numberOfLines={1}>{quieto[0]}</Texto> : <Cifra c={porciento(i.rendimiento * 100)} />}
        <Texto tipo="minima" color="tinta2" numberOfLines={1}>{i.rendimiento === null ? quieto[1] : estadoInversor(d) === 'Trabajando' ? `pierde ${di(vatios(calor))}` : estadoInversor(d)}</Texto>
      </button>

      {b && p.bateria ? (
        <button {...boton('bateria')} className="vidrio bateria" style={en(p.bateria)} data-callada={!b.comunica || undefined}>
          <span className="nivel" aria-hidden style={{ height: `${b.soc}%` }} /><span className="reserva" aria-hidden style={{ bottom: `${b.reserva}%` }} />
          <span className="linea"><Icono n="bateria" tamano={18} /><Texto tipo="nota" numberOfLines={1}>Batería</Texto></span>
          <Cifra c={porciento(b.soc)} />
          <Texto tipo="minima" numberOfLines={1}>{Math.abs(b.potencia) >= 5 ? `${haceBateria(d)}, ${di(vatios(b.potencia))}` : haceBateria(d)}</Texto>
        </button>
      ) : null}

      <button {...boton('calle')} className="vidrio calle" style={en(p.calle)} data-corta={corta || undefined}>
        <span className="linea"><Icono n="torre" tamano={18} /><Texto tipo="nota" numberOfLines={1}>La calle</Texto></span>
        {corta ? <Texto tipo="cifra">Sin luz</Texto> : <Cifra c={vatios(d.red.potencia)} />}
        <Texto tipo="minima" color="tinta2" numberOfLines={1}>{haceCalle(d)}</Texto>
      </button>
      <Cuchilla {...p.cuchilla} abierta={corta} alTocar={() => mandar({ redPresente: corta })} />

      <div className="consumo" data-forma={p.forma} style={p.forma === 'ancha' ? { left: p.tablero.x, top: p.tablero.y - p.tope / 2 - 12 } : { left: p.aparatos[0]!.x, top: p.aparatos[0]!.y - 36 }}>
        <Icono n="casa" tamano={18} color="tinta2" /><Texto tipo="cifraChica" tabular numberOfLines={1}>{sinLuz ? 'Casa sin luz' : `Casa ${di(vatios(d.casa.recibe))}`}</Texto>
      </div>
      <div role="group" aria-label="Lo que gasta la casa">
        {d.casa.aparatos.map((a, k) => (
          <button key={a.clave} type="button" role="switch" aria-checked={a.w >= 1} aria-label={`${a.etiqueta}, ${a.w < 1 ? 'apagado' : sinLuz ? 'sin luz' : di(vatios(a.w))}`} className="aparato" data-si={a.w >= 1 || undefined} data-sinluz={sinLuz || undefined} style={en(p.aparatos[k]!)}
            onClick={() => mandar({ aparatos: { [a.clave]: a.w < 1 } })}>
            <span className="signo"><Signo n={a.clave} tamano={18} color={a.w >= 1 ? 'tinta' : 'tinta2'} /></span>
            <Texto tipo="nota" color={a.w >= 1 ? 'tinta' : 'tinta2'} numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{a.clave === 'siempre' ? 'Módem y demás' : a.etiqueta}</Texto>
            <Texto tipo="nota" tabular color={a.w >= 1 ? 'tinta' : 'tinta2'}>{sinLuz && a.w >= 1 ? '' : a.w >= 1 ? di(vatios(a.w)) : 'Encender'}</Texto>
          </button>
        ))}
      </div>
    </section>
  )
}
