import { useEffect, useRef, type CSSProperties } from 'react'
import type { Astros } from '@/cielo/tipos'
import { energia, porciento } from '@/formato'
import { useReducedMotion, type SharedValue } from '../base/animado'
import { dormido, type Cinta } from '../bus/cinta'
import type { Detalle, Entrada } from '../datos'
import { Equipo, estadoDe, Medidor, modulosDe, piezaDe, Rosa, type Manifiesto } from '../equipos/Equipo'
import { Marcado } from '../equipos/Avisos'
import { diceDe, dichoLink, gravedadDe, luzBateria, luzDe, luzLink, TONO_LUZ } from '../equipos/estado'
import { estadoInversor } from '../estado'
import { di, haceBateria, haceCalle, pega, rumbo, vatios } from '../palabras'
import { Cifra } from '../ui/piezas'
import { Signo } from '../ui/Signo'
import { SIGNOS } from '../ui/signos'
import { corrientesDe, type Mezcla } from './corrientes'
import type { Caja, PlanoSala } from './plano'
import { Rios } from './Rios'

export type Pieza = `string${number}` | 'inversor' | 'bateria' | 'calle' | 'link' | 'casa'
export const en = (c: Caja): CSSProperties => ({ left: c.x, top: c.y, width: c.ancho, height: c.alto })

/** Los últimos intercambios, uno por barra: lo alto, lo que tardó; en rojo, el que falló. */
export function Latidos({ cinta, cuantos = 14, vueltas }: { cinta: Cinta; cuantos?: number; /** Las que cuenta el propio Link: están desde antes de abrir la consola. */ vueltas?: readonly { ts: string; ms: number; hechas: number; contestadas: number }[] | undefined }) {
  if (vueltas?.length) { const v = vueltas.slice(-cuantos), tope = Math.max(400, ...v.map((x) => x.ms)); return <span className="latidos" aria-hidden>{Array.from({ length: cuantos }, (_, k) => { const x = v[k - (cuantos - v.length)]; return <i key={x?.ts ?? `v${k}`} data-mal={(x && x.contestadas < x.hechas) || undefined} data-nada={!x || undefined} style={{ '--h': x ? 0.2 + (x.ms / tope) * 0.8 : 0.5 } as CSSProperties} /> })}</span> }
  const l = cinta.lista.filter((i) => i.cerrado).slice(0, cuantos).reverse()
  return <span className="latidos" aria-hidden>{Array.from({ length: cuantos }, (_, k) => { const i = l[k - (cuantos - l.length)]; return <i key={i?.n ?? `v${k}`} data-mal={(i?.fallo && !dormido(i)) || undefined} data-nada={!i || dormido(i) || undefined} style={{ '--h': i?.ms != null ? Math.min(1, 0.2 + i.ms / 420) : 0.5 } as CSSProperties} /> })}</span>
}

/** El par RS485, del inversor al Link: una luz por cada trama que pasa, de ida o de vuelta. */
export function HiloDatos({ de, a, cinta, suelto = false, camino, radio = false }: { /** Hablan por Bluetooth: no hay cable que pintar. */ radio?: boolean; de: readonly [number, number]; a: readonly [number, number]; cinta: Cinta; suelto?: boolean; /** Por dónde va, si no es derecho. */ camino?: string }) {
  const g = useRef<SVGGElement>(null), quieto = useReducedMotion(), u = cinta.lista[0], [x0, y0] = de, [x1, y1] = a, recta = Math.abs(y1 - y0) < 8
  const d = camino ?? (recta ? `M${x0} ${y0}H${x1}` : `M${x0} ${y0}C${x0} ${(y0 + y1) / 2 + 6} ${x1} ${(y0 + y1) / 2 - 6} ${x1} ${y1}`), vuelve = !!u?.responde, n = u?.n
  useEffect(() => {
    if (!n || quieto || document.hidden || !g.current) return
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    p.setAttribute('r', '3.6'); p.setAttribute('class', vuelve ? 'vuelve' : 'va'); p.style.offsetPath = `path('${d}')`
    g.current.append(p)
    // La pregunta sale del Link; la respuesta, del inversor.
    const x = p.animate(vuelve ? [{ offsetDistance: '0%' }, { offsetDistance: '100%' }] : [{ offsetDistance: '100%' }, { offsetDistance: '0%' }], { duration: 480, easing: 'cubic-bezier(.4,0,.3,1)' })
    x.onfinish = () => p.remove()
    return () => { if (x.playState !== 'running') p.remove() }
  }, [n, vuelve, quieto, d])
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2], giro = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI
  return (
    <svg className="hilo-datos" aria-hidden data-suelto={suelto || undefined} data-radio={radio || undefined}>
      {radio ? <g transform={`translate(${mx} ${my})`}><g className="arcos" transform={`rotate(${giro})`}><path d="M17 -9a13 13 0 0 1 0 18M25 -14a21 21 0 0 1 0 28M-17 -9a13 13 0 0 0 0 18M-25 -14a21 21 0 0 0 0 28" /></g><circle r="13" className="disco" /><path className="b" transform="translate(-8.5 -8.5) scale(.0664)" d={SIGNOS.bluetooth} /></g> : <path d={d} />}
      <g ref={g} />
    </svg>
  )
}

/** De dónde sale la luz que se gasta: sol, batería y calle. */
export const Mezclado = ({ m }: { m: Mezcla }) => <span className="mezclado" aria-hidden>{(['sol', 'bateria', 'calle'] as const).map((k, i) => <i key={k} data-de={k} style={{ flexGrow: m[i]! }} />)}</span>

export function Sala({ d, m, cinta, plano: p, astros, abierta, alAbrir, mandar }: { d: Detalle; m: Manifiesto | null; cinta: Cinta; plano: PlanoSala; astros: SharedValue<Astros>; abierta: Pieza | null; alAbrir: (p: Pieza) => void; mandar: (e: Entrada) => void }) {
  const b = d.bateria, corta = !d.red.presente, estado = estadoInversor(d), c = corrientesDe(d), sinLuz = d.casa.pide > 5 && d.casa.recibe < 1, ancha = p.forma === 'ancha', q = d.equipos, pb = q.bateria && piezaDe(m, q.bateria), eb = estadoDe(m, pb, q.bateria?.cantidad ?? 0)
  const boton = (k: Pieza, clase: string, caja: Caja, voz: string) => ({ type: 'button' as const, className: `pieza ${clase}`, 'data-pieza': k, 'aria-expanded': abierta === k, 'aria-label': voz, onClick: () => alAbrir(k), style: en(caja) })
  const luz = luzLink(d.link), radio = !!d.radio?.activa, suelto = !radio && (d.puerto?.suelto ?? false), I = p.inversor, L = p.link, alLado = L.y + L.alto / 2 > I.y && L.y < I.y + I.alto / 2
  return (
    <section className="sala" aria-label="La sala de máquinas" data-forma={p.forma} style={{ height: p.alto }}>
      <Rios c={c} plano={p} astros={astros} nubes={d.clima.nubes} corre={!d.pausado} />
      <HiloDatos radio={radio} cinta={cinta} suelto={suelto} de={alLado ? [I.x + 8, I.y + 22] : ancha ? [I.x + I.ancho * 0.86, I.y + I.alto - 6] : [I.x + 16, I.y + I.alto - 4]} a={alLado ? [L.x + L.ancho - 8, L.y + 22] : ancha ? [L.x + L.ancho * 0.36, L.y + 6] : [L.x + L.ancho * 0.7, L.y + 4]} />

      {d.strings.map((s, k) => {
        const le = d.sol.directaNormal > 20 ? Math.min(1, s.directa / d.sol.directaNormal) : 0, mal = pega(s, d), caido = s.perdidas.some((x) => x.motivo === 'string_caido')
        return (
          <button key={k} {...boton(`string${k}`, 'string', p.strings[k]!, `Paneles al ${rumbo(s.azimut).toLowerCase()}: ${di(vatios(s.potencia))}${mal ? `, ${mal}` : ''}`)} data-mal={caido || undefined}>
            <Equipo marco m={m} pieza={piezaDe(m, q.paneles[k]!)} style={{ '--luz': d.sol.elevacion > 0 ? 0.62 + 0.5 * le * (1 - d.clima.nubes * 0.4) : 0.34 } as CSSProperties} />
            <span className="dicho"><Cifra c={vatios(s.potencia)} /><small>{mal && ancha ? mal : <><Rosa azimut={s.azimut} sol={d.sol} luz={le} tamano={ancha ? 22 : 18} />{rumbo(s.azimut)}</>}</small></span>
            {caido ? <span className="chapa" data-tono="mal"><Signo n="suelta" t={14} /></span> : null}
          </button>
        )
      })}

      <button {...boton('inversor', 'inversor', I, `Inversor: ${estado.nombre}, ${di(vatios(d.inversor.potencia))}`)} data-mal={d.inversor.estado === 'falla' || undefined}>
        <Equipo marco m={m} pieza={piezaDe(m, q.inversor)} capas={[d.inversor.estado !== null && 'pantalla', luzDe(m, piezaDe(m, q.inversor), diceDe(d))]} />
        <span className="dicho">{ancha ? <small>{q.inversor.marca}</small> : null}{d.inversor.estado === null ? <b className="palabra">{estado.nombre}</b> : <><Cifra c={vatios(d.inversor.potencia)} /><small data-estado>{estado.nombre}</small></>}</span>
        <Marcado g={gravedadDe(diceDe(d))} />
      </button>

      {b && p.bateria ? (
        <button {...boton('bateria', 'bateria', p.bateria, `Batería: ${b.soc.toFixed(0)}%, ${haceBateria(d)}`)} data-mal={!b.comunica || undefined}>
          <Equipo marco m={m} pieza={pb} {...(eb && { estado: eb })} capas={['interior', luzBateria(d)]} nivel={b.comunica ? b.soc / 100 : 0} {...modulosDe(m, q.bateria)} />
          <span className="dicho">{ancha ? <small>{q.bateria!.marca}{q.bateria!.cantidad > 1 ? ` ×${q.bateria!.cantidad}` : ''}</small> : null}<Cifra c={porciento(b.soc)} /><small>{Math.abs(b.potencia) >= 50 ? <><Signo n={b.potencia > 0 ? 'delante' : 'atras'} t={11} />{di(vatios(b.potencia))}</> : haceBateria(d)}</small></span>
        </button>
      ) : null}

      <button {...boton('calle', 'calle', p.calle, `La calle: ${haceCalle(d)}${corta ? '' : `, ${di(vatios(d.red.potencia))}`}`)} data-mal={corta || undefined}>
        <Medidor m={m} v={corta ? '' : d.red.tension.toFixed(0)} sentido={d.red.potencia > 5 ? 1 : d.red.potencia < -5 ? -1 : 0} corta={corta} />
        <span className="dicho">{ancha ? <small>La calle</small> : null}{corta ? <b className="palabra">Sin luz</b> : <Cifra c={vatios(d.red.potencia)} />}<small>{corta ? <Signo n="sinLuz" t={14} /> : haceCalle(d)}</small></span>
      </button>

      <button {...boton('link', 'link', L, `Electsun Link: ${dichoLink(d)}`)} style={{ ...en(L), '--tono': luz ? TONO_LUZ[luz] : 'var(--calle)' } as CSSProperties} data-alto={L.alto > 100 || undefined}>
        <Equipo marco m={m} pieza="electsun-link" capas={[luz]} />
        <span className="dicho"><small><span>{!d.link && d.lector ? 'Consola' : dichoLink(d)}</span><Signo n={radio ? 'bluetooth' : d.link ? (d.link.servidor.conectado ? 'internet' : 'sinInternet') : 'cable'} t={14} /></small><Latidos cinta={cinta} cuantos={ancha ? 16 : 10} /></span>
        {suelto ? <span className="chapa" data-tono="mal"><Signo n="sueltoCable" t={14} /></span> : null}
      </button>

      {p.casa ? (
        <button {...boton('casa', 'casa', p.casa, sinLuz ? 'Casa sin luz' : `Casa: ${di(vatios(d.casa.recibe))}`)} data-mal={sinLuz || undefined}>
          <Signo n={sinLuz ? 'sinLuz' : 'casa'} t={26} />
          <span className="dicho">{sinLuz ? <b className="palabra">Sin luz</b> : <Cifra c={vatios(d.casa.recibe)} />}<Mezclado m={c.casa.w > 5 ? c.casa.mezcla : [0, 0, 0]} /></span>
          <small className="hoy">{di(energia(d.contadores.hoy.carga))}<em>hoy</em></small>
        </button>
      ) : null}

      {p.cuchilla ? (
        <button type="button" className="cuchilla" role="switch" aria-checked={!corta} aria-label="Luz de la calle" style={{ left: p.cuchilla.x, top: p.cuchilla.y }} onClick={() => mandar({ redPresente: corta })}>
          <svg width="44" height="44" viewBox="0 0 48 48" aria-hidden><circle cx={24} cy={34} r={3.4} fill="currentColor" /><circle cx={24} cy={14} r={3.4} fill={corta ? 'none' : 'currentColor'} stroke="currentColor" strokeWidth={1.6} /><line className="brazo" x1={24} y1={34} x2={24} y2={14} stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" data-abierta={corta || undefined} /></svg>
        </button>
      ) : null}
      {ancha ? (
        <>
          <button type="button" className="consumo" data-pieza="casa" aria-expanded={abierta === 'casa'} onClick={() => alAbrir('casa')} style={{ left: p.tablero.x, top: p.tablero.y - p.tope / 2 - 10 }}><Signo n={sinLuz ? 'sinLuz' : 'casa'} t={20} />{sinLuz ? <b className="palabra">Sin luz</b> : <Cifra c={vatios(d.casa.recibe)} />}</button>
          <div role="group" aria-label="Lo que gasta la casa">{d.casa.aparatos.map((a, k) => (
            <button key={a.clave} type="button" role="switch" aria-checked={a.w >= 1} aria-label={a.etiqueta} className="aparato" data-sinluz={sinLuz || undefined} style={en(p.aparatos[k]!)} onClick={() => mandar({ aparatos: { [a.clave]: a.w < 1 } })}>
              <span className="signo"><Signo n={a.clave} t={17} /></span><span className="nombre">{a.clave === 'siempre' ? 'Módem' : a.etiqueta}</span><b>{a.w >= 1 && !sinLuz ? di(vatios(a.w)) : ''}</b>
            </button>
          ))}</div>
        </>
      ) : null}
    </section>
  )
}

/** Los aparatos en losas: cuanto más gasta uno, más llena está la suya. */
export function Aparatos({ d, mandar }: { d: Detalle; mandar: (e: Entrada) => void }) {
  const sinLuz = d.casa.pide > 5 && d.casa.recibe < 1, mayor = Math.max(1500, ...d.casa.aparatos.map((a) => a.w)), manos = d.casa.aparatos.filter((a) => a.mano !== null)
  return (
    <div className="aparatos" role="group" aria-label="Lo que gasta la casa">
      {d.casa.aparatos.map((a) => (
        <button key={a.clave} type="button" role="switch" aria-checked={a.w >= 1} aria-label={a.etiqueta} data-sinluz={sinLuz || undefined} style={{ '--v': a.w >= 1 ? Math.sqrt(a.w / mayor) : 0 } as CSSProperties} onClick={() => mandar({ aparatos: { [a.clave]: a.w < 1 } })}>
          <i aria-hidden /><Signo n={a.clave} t={22} /><span>{a.clave === 'siempre' ? 'Módem' : a.etiqueta.replace(' de agua', '')}</span><b>{a.w >= 1 ? di(vatios(sinLuz ? 0 : a.w)) : ''}</b>
        </button>
      ))}
      <button type="button" className="soltar" disabled={!manos.length} aria-label="Que cada aparato siga su costumbre" onClick={() => mandar({ aparatos: Object.fromEntries(manos.map((a) => [a.clave, null])) })}><Signo n="normal" t={22} /><span>Solos</span></button>
    </div>
  )
}
