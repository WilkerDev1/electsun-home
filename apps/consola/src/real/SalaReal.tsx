import type { CSSProperties, ReactNode } from 'react'
import type { Astros } from '@/cielo/tipos'
import { energia, porciento } from '@/formato'
import type { SharedValue } from '../base/animado'
import type { Cinta } from '../bus/cinta'
import { Dudoso } from '../bus/Lecturas'
import type { Vista } from '../datos'
import { Equipo, Medidor, piezaDe, type Manifiesto } from '../equipos/Equipo'
import { Marcado } from '../equipos/Avisos'
import { FASES, gravedadDe, TONO_LUZ, type LuzLink } from '../equipos/estado'
import { di, haceTanto, vatios } from '../palabras'
import { mezclar } from '../sala/corrientes'
import type { Caja, PlanoSala } from '../sala/plano'
import { Rios } from '../sala/Rios'
import { Latidos } from '../bus/Latidos'
import { en, HiloDatos, Mezclado, type Pieza } from '../sala/Sala'
import { Cifra } from '../ui/piezas'
import { Signo } from '../ui/Signo'
import type { NombreSigno } from '../ui/signos'
import { Totales } from './Dia'
import { dicho, type Dato, type Entrada, type Hoy, type Leido } from './leido'

interface Props { /** Lo que está contando el inversor, además de su luz. */ marca: ReturnType<typeof gravedadDe>; /** Hace demasiado que no llega una lectura. */ mudo: boolean; hoy: Hoy; radio: boolean; /** Lo más que se ha visto dar a los paneles, en W. */ mayor: number; v: Vista | null; l: Leido; e: readonly Entrada[]; m: Manifiesto | null; cinta: Cinta; plano: PlanoSala; astros: SharedValue<Astros>; pieza: string | null; luz: string | null; luzLink: LuzLink; hayBateria: boolean; abierta: Pieza | null; alAbrir: (p: Pieza) => void }

/** La misma sala que la emulada, con lo que el inversor ha dicho de verdad. Lo que no ha dicho queda en hueco. */
export function SalaReal({ marca, mudo, hoy, radio, mayor, hayBateria, v, l, e, m, cinta, plano: p, astros, pieza, luz, luzLink, abierta, alAbrir }: Props) {
  const ancha = p.forma === 'ancha', I = p.inversor, L = p.link, lee = v?.fase === 'leyendo' && !mudo, hace = !v ? 'Apagado' : v.fase === 'leyendo' && mudo ? 'Sin lecturas' : FASES[v.fase], alLado = L.y + L.alto / 2 > I.y && L.y < I.y + I.alto / 2
  const soc = l.de('bateria.soc'), bat = l.de('bateria.potencia'), red = l.de('red.potencia'), casa = l.de('carga.potencia'), estado = l.de('inversor.estado'), sale = l.de('inversor.potencia'), volt = l.de('red.tension') ?? l.de('red.1.tension')
  const num = (d: Dato | null) => (typeof d?.valor === 'number' ? d.valor : null), W = (d: Dato | null) => (d && !d.viejo ? num(d) ?? 0 : 0), sinLuz = volt && !volt.viejo ? (num(volt) ?? 999) < 50 : false
  // Al agua solo va lo que se sabe y es de ahora.
  const c = mezclar({ strings: e.length ? e.map((x) => ({ w: x.dato?.viejo ? 0 : x.w ?? 0, perdido: 0 })) : p.strings.map(() => ({ w: W(l.de('pv.potencia')), perdido: 0 })), bat: W(bat), red: W(red), recibe: W(casa), ac: casa && red ? W(casa) - W(red) : W(sale), aparatos: ancha ? [W(casa)] : [], calor: 0 })
  const carta = (k: Pieza, clase: string, caja: Caja, d: Dato | null, voz: string) => ({ type: 'button' as const, className: `pieza ${clase}`, 'data-pieza': k, 'data-espera': !d || undefined, 'data-vieja': d?.viejo || undefined, 'aria-expanded': abierta === k, 'aria-label': `${voz}: ${d ? dicho(d) + (d.viejo ? `, hace ${haceTanto(new Date(d.ts).toISOString(), l.ahora)}` : '') : 'sin dato'}`, onClick: () => alAbrir(k), style: en(caja) })
  const pie = (d: Dato | null, x: ReactNode) => (d?.viejo ? <><Signo n="reloj" t={13} />{haceTanto(new Date(d.ts).toISOString(), l.ahora)}</> : x)
  const cifra = (d: Dato | null, f: (n: number) => { valor: string; unidad: string } = vatios) => { const n = num(d); return n === null ? <b className="palabra nada">—</b> : <Dudoso si={!d!.verificado}>{d!.deducido ? <i className="cerca" title="Calculado">≈</i> : null}<Cifra c={f(n)} /></Dudoso> }
  const hueco = (n: NombreSigno) => <span className="marco"><Signo n={n} t={26} /></span>
  const pv = l.de('pv.potencia'), porEntrada = mayor / Math.max(1, e.length)
  // Tantos voltios y amperios como diga el inversor de esa entrada.
  const electrico = (k: number) => { const t = l.de(`pv.${k}.tension`), a = l.de(`pv.${k}.corriente`); return t || a ? <small className="va">{t ? <span>{Number(t.valor).toFixed(0)} V</span> : null}{a ? <span>{Number(a.valor).toFixed(1)} A</span> : null}</small> : null }
  return (
    <section className="sala real" aria-label="Lo que dice el inversor" data-forma={p.forma} style={{ height: p.alto }}>
      <Rios c={c} plano={p} astros={astros} nubes={0} corre={lee} />
      {v ? <HiloDatos radio={radio} cinta={cinta} suelto={v.fase === 'sin_adaptador'} de={alLado ? [I.x + 8, I.y + 22] : ancha ? [I.x + I.ancho * 0.86, I.y + I.alto - 6] : [I.x + 16, I.y + I.alto - 4]} a={alLado ? [L.x + L.ancho - 8, L.y + 22] : ancha ? [L.x + L.ancho * 0.36, L.y + 6] : [L.x + L.ancho * 0.7, L.y + 4]} /> : null}

      {p.strings.map((caja, i) => {
        const x = e[i], d = x?.dato ?? pv, w = x ? x.w : num(pv)
        return (
          <button key={i} {...carta(`string${i}`, 'string', caja, d, x ? `Entrada ${x.k}` : 'Paneles')}>
            {d ? <Equipo marco m={m} pieza={piezaDe(m, { tipo: 'panel' })} style={{ '--luz': d.viejo || !w ? 0.5 : 0.62 + 0.5 * Math.min(1, w / porEntrada) } as CSSProperties} /> : hueco('panel')}
            <span className="dicho">{w === null || !d ? <b className="palabra nada">—</b> : <Dudoso si={!d.verificado}><Cifra c={vatios(w)} /></Dudoso>}<small>{pie(d, x ? `Entrada ${x.k}` : 'Paneles')}</small>{x ? electrico(x.k) : null}</span>
          </button>
        )
      })}

      <button {...carta('inversor', 'inversor', I, estado ?? sale, 'Inversor')}>
        {pieza ? <Equipo marco m={m} pieza={pieza} capas={lee ? ['pantalla', luz] : []} /> : hueco('chip')}
        <span className="dicho">{ancha && v?.equipo?.marca ? <small>{v.equipo.marca}</small> : null}{sale ? cifra(sale) : <b className="palabra nada">{pieza ? '' : '—'}</b>}<small data-estado>{pie(estado ?? sale, estado ? dicho(estado) : 'Inversor')}</small></span>
        {lee ? <Marcado g={marca} /> : null}
      </button>

      {p.bateria ? (
        <button {...carta('bateria', 'bateria', p.bateria, soc ?? bat, 'Batería')}>
          {soc ? <Equipo marco m={m} pieza={piezaDe(m, { tipo: 'battery' })} capas={['interior', soc.viejo ? null : 'luz-bien']} nivel={(num(soc) ?? 0) / 100} /> : hueco('bateria')}
          <span className="dicho">{ancha ? <small>Batería</small> : null}{cifra(soc, porciento)}<small>{pie(soc ?? bat, bat ? Math.abs(num(bat) ?? 0) >= 50 ? <><Signo n={num(bat)! > 0 ? 'delante' : 'atras'} t={11} />{di(vatios(num(bat)!))}</> : 'en reposo' : ancha ? null : 'Batería')}</small></span>
        </button>
      ) : null}

      <button {...carta('calle', 'calle', p.calle, red ?? volt, 'Red eléctrica')} data-mal={sinLuz || undefined}>
        {red || volt ? <Medidor m={m} v={volt ? num(volt)!.toFixed(0) : ''} sentido={W(red) > 20 ? 1 : W(red) < -20 ? -1 : 0} corta={sinLuz || !volt} /> : hueco('calle')}
        <span className="dicho">{ancha ? <small>Red</small> : null}{sinLuz ? <b className="palabra">Sin red</b> : cifra(red)}<small>{sinLuz ? <Signo n="sinLuz" t={14} /> : pie(red ?? volt, red ? (num(red)! > 20 ? 'importando' : num(red)! < -20 ? 'exportando' : 'sin uso') : volt ? dicho(volt) : ancha ? null : 'Red')}</small></span>
      </button>

      <button type="button" className="pieza link" data-pieza="link" data-alto={L.alto > 100 || undefined} data-espera={!v || undefined} aria-expanded={abierta === 'link'} aria-label={`Electsun Link: ${hace}`} onClick={() => alAbrir('link')} style={{ ...en(L), '--tono': luzLink && !mudo ? TONO_LUZ[luzLink] : 'var(--calle)' } as CSSProperties}>
        <Equipo marco m={m} pieza="electsun-link" capas={[luzLink]} />
        <span className="dicho"><small><span>{hace}</span>{v ? <Signo n={v.servidor.conectado ? 'internet' : 'sinInternet'} t={14} /> : null}</small><Latidos cinta={cinta} vueltas={v?.enlace?.reciente} cuantos={ancha ? 16 : 10} /></span>
      </button>

      {(ancha ? p.aparatos[0] : p.casa) ? (
        <button {...carta('casa', 'casa', (ancha ? p.aparatos[0] : p.casa)!, casa, 'Consumo')}>
          <Signo n="casa" t={26} />
          <span className="dicho">{cifra(casa)}{casa && !casa.viejo ? <Mezclado m={c.casa.w > 5 ? c.casa.mezcla : [0, 0, 0]} /> : <small>{pie(casa, 'Consumo')}</small>}</span>
          {hoy.gastado && !ancha ? <small className="hoy">{hoy.deducido ? '≈ ' : ''}{di(energia(Number(hoy.gastado.valor)))}<em>hoy</em></small> : null}
        </button>
      ) : null}
      {ancha && p.aparatos[1] ? <section className="pieza hoy-ancha" aria-label="Hoy" style={en(p.aparatos[1])}><Totales h={hoy} hayBateria={hayBateria} /></section> : null}
    </section>
  )
}
