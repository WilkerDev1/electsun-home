/** Una alerta por dentro. Es la misma en la hoja, en Alertas y donde se toque: qué fue, qué significa, su prueba, qué hacer y las otras veces. */
import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { claveMomento, fichaDeAlerta, marcasDe, puedeOcultar, reintentarFicha, type FichaA, type Gravedad, type OtraVez, type PruebaA, type SerieA } from '../../datos/alerta.ts'
import { QUE } from '../../datos/alertas.ts'
import { avisosAbiertos, pedirRevision } from '../../datos/hogar.ts'
import { num } from '../../datos/modelo.ts'
import { SISTEMAS } from '../../datos/sistemas.ts'
import { colorRato, decDe, Rato, valorA } from '../../graficas/Rato'
import { NOMBRE_TONO } from '../../graficas/tono.ts'
import { BotonGrande } from '../../graficas/Zoom'
import { Icono, type NombreIcono } from '../../iconos'
import { useAncho } from '../../movimiento'
import { Carga } from '../../ui/base'
import { Acciones, Datos, Marca, type Tono } from '../campo/comun'
import { abreAlerta, cierraAlerta, ICONO_CARRIL } from './abre.ts'
import { useOcultar } from './Sucesos'

const TONO: Record<Gravedad, Tono> = { critica: 'mal', aviso: 'sol', info: 'cal' }
const QUIEN: Record<FichaA['hacer']['quien'], [NombreIcono, string]> = { nadie: ['hecho', ''], cliente: ['casa', ''], oficina: ['personas', 'La oficina'], tecnico: ['llave', 'Un técnico'] }
const NOMBRE_U: Record<string, string> = { V: 'Tensión', kW: 'Potencia', A: 'Corriente', '%': 'Batería', '°C': 'Temperatura' }

/** `dentro`: va en una pantalla que ya dice de qué casa es y lleva sus botones. */
export function Ficha({ sistema, id, elegir, dentro }: { sistema: string; id: string; elegir: (id: string) => void; dentro?: boolean }) {
  const f = fichaDeAlerta(sistema, id), c = usar(), ocultar = useOcultar()
  if (!f) return <div className="alt-f"><div className="celda ca-nada"><Carga /></div></div>
  if (typeof f === 'string') return <div className="alt-f"><div className="celda ca-nada"><Icono n="sindatos" t={32} /><b className="subtitulo">{f}</b><button type="button" className="bt chico tono" onClick={() => reintentarFicha(sistema, id)}>Probar otra vez</button></div></div>
  const alMomento = () => { cierraAlerta(); c.ir({ id: 'momento', de: sistema, eq: claveMomento(f.desde, sistema, id) }) }, [icono, quien] = QUIEN[f.hacer.quien], campo = c.papel !== 'cliente'
  return <div className={`alt-f alt-g ${f.g}`}>
    <div className="bloque"><div className={`celda ${f.abierta && f.g !== 'info' ? TONO[f.g] : ''} alt-t`}><div className="fila"><Marca viva={f.abierta} n={/_equipo$/.test(f.asunto) ? ICONO_CARRIL[f.carril] : QUE[f.asunto as keyof typeof QUE]?.n ?? 'info'} tono={TONO[f.g]} de={f.g === 'critica' ? 'estallido' : f.g === 'aviso' ? 'pentagono' : 'galleta6'} t={48} /><div className="crece"><h2 className="titular">{f.titulo}</h2><p className="etiqueta tinta2">{f.cuando}, {f.lapso}</p></div></div>
        <p className="alt-q"><span className="alt-p">{NOMBRE_TONO[f.g]}</span>{!f.abierta && <span>Ya pasó</span>}{f.veces.length > 0 && <span>{f.veces.length} veces ese día</span>}{!dentro && <span className="tinta2">{f.casa}</span>}</p></div>
      <div className="celda alt-s"><p>{f.significa}</p><p className="alt-h"><Icono n={icono} t={20} /><span>{quien && <b>{quien}. </b>}{f.hacer.texto}</span></p>{!campo && <Pide id={f.id} sistema={sistema} />}</div>
      {f.prueba && <Prueba f={f} p={f.prueba} />}
      <div className="celda alt-b"><button type="button" className="bt en-sol crece" onClick={alMomento}><Icono n="grafica" t={20} />Ver en la gráfica</button>{puedeOcultar() && <button type="button" className="bt tono" onClick={() => ocultar(sistema, f.id, !f.oculta)}><Icono n={f.oculta ? 'ojo' : 'ojono'} t={18} />{f.oculta ? 'Volver a mostrar' : 'Ocultar'}</button>}</div></div>
    {f.veces.length > 0 && <Veces f={f} />}
    {f.tecnico && <Tecnico t={f.tecnico} abierto={c.papel === 'tecnico'} />}
    <Otras f={f} elegir={elegir} />
    {campo && f.x && <Acciones x={f.x} visita={f.abierta} />}
  </div>
}
/** Lo mismo en corto, para la tarjeta del Historial: qué significa, su curva y por dónde seguir. */
export function Corta({ sistema, id }: { sistema: string; id: string }) {
  const f = fichaDeAlerta(sistema, id), { ir } = usar(), [mira, mirar] = useState<number | null>(null)
  if (!f) return <div className="celda ht-c espera"><Carga t={36} /></div>
  if (typeof f === 'string') return <div className="celda ht-c"><p>{f}</p><div className="ht-b"><button type="button" className="bt chico tono" onClick={() => reintentarFicha(sistema, id)}>Probar otra vez</button></div></div>
  const p = f.prueba?.hay ? f.prueba : null, u = p?.series[0]?.u, S = p?.series.filter((s) => s.u === u) ?? []
  return <div className={`celda ht-c alt-g ${f.g}`}><p>{f.significa}</p>
    {p && u && <div className="alt-u"><span className="mini tinta2">{NOMBRE_U[u] ?? S[0]!.nombre}, {u}{S.length > 1 ? ` (${S.map((s) => s.nombre).join(', ')})` : ''}</span><Rato S={S} p={p} u={u} zona={f.zona} desde={f.desde} hasta={f.hasta} alto={112} mira={mira} mirar={mirar} nombre={`${NOMBRE_U[u] ?? S[0]!.nombre}, ${f.titulo}`} /></div>}
    <div className="ht-b"><button type="button" className="bt chico en-sol" onClick={() => abreAlerta(sistema, id)}>Ver detalles</button><button type="button" className="bt chico tono" onClick={() => ir({ id: 'momento', de: sistema, eq: claveMomento(f.desde, sistema, id) })}><Icono n="grafica" t={18} />Ver en la gráfica</button></div></div>
}
/** Al cliente, pedir la revisión desde aquí, si toca y no la ha pedido. */
function Pide({ id, sistema }: { id: string; sistema: string }) {
  const { avisar } = usar(), [va, ir] = useState(false), s = SISTEMAS.find((q) => q.id === sistema); if (!s || !avisosAbiertos().some((a) => a.id === id && a.pedir)) return null
  return <button type="button" className="bt chico en-sol" disabled={va} onClick={() => { ir(true); void pedirRevision(s).then((mal) => { ir(false); avisar(mal ?? 'Revisión pedida') }) }}>Pedir revisión</button>
}
/** Las curvas, una por unidad, con la misma raya. */
function Prueba({ f, p }: { f: FichaA; p: PruebaA }) {
  const [mira, mirar] = useState<number | null>(null), G = useMemo(() => { const M = new Map<string, SerieA[]>(); for (const s of p.series) M.set(s.u, [...(M.get(s.u) ?? []), s]); return [...M] }, [p.series])
  if (!p.hay) return <div className="celda alt-n"><Icono n="sindatos" t={22} /><span>No quedan lecturas de ese rato</span></div>
  const m = p.hay, [a, b] = [m.de, m.a].map((t) => hora(t, p, f.zona))
  return <div className="celda pru alt-c">{G.map(([u, S], i) => { const nombre = NOMBRE_U[u] ?? S[0]!.nombre, leyenda = <div className="leyenda">{S.map((s) => <span key={s.id}><svg width="18" height="10" aria-hidden><path d="M2 5h14" stroke={colorRato(s, p)} strokeWidth="3.5" strokeLinecap="round" /></svg>{s.nombre}<b>{num(valorA(s, mira ?? p.puntos.find((q) => q.id === s.id)?.t ?? f.desde), decDe(u))}<span className="u"> {u}</span></b></span>)}</div>
      const pinta = (alto: number) => <Rato S={S} p={p} u={u} zona={f.zona} desde={f.desde} hasta={f.hasta} alto={alto} mira={mira} mirar={mirar} nombre={`${nombre}, ${f.titulo}`} />
      return <div key={u} className="alt-u"><div className="fila entre"><h3 className="etiqueta tinta2">{nombre}{i === 0 && p.inversor ? `, ${p.inversor}` : ''}</h3><BotonGrande titulo={nombre} lectura={leyenda}>{(h) => <div className={`alt-g ${f.g}`}>{pinta(h)}</div>}</BotonGrande></div>{leyenda}{pinta(i ? 96 : 150)}</div> })}
    <p className="mini tinta2">{p.banda && `Lo normal, en verde: ${p.banda.aprox ? '≈ ' : ''}${num(p.banda.min, 0)} a ${num(p.banda.max, 0)} V. `}{m.cada}{m.entero ? '' : `, de ${a} a ${b}`}.</p></div>
}
const hora = (ms: number, p: PruebaA, zona: string) => { const [m] = marcasDe(ms - 1, ms + 6e4, 1, zona), [d] = marcasDe(ms - 864e5, ms, 1, zona); return p.hasta - p.desde > 36 * 36e5 ? d?.t ?? '' : m?.t ?? '' }

function Veces({ f }: { f: FichaA }) {
  const [todas, ver] = useState(false), L = todas ? f.veces : f.veces.slice(-4)
  return <div className="bloque"><div className="celda ca-ant"><div className="cabeza"><h3>Cada vez</h3></div><ul>{L.map((q) => <li key={q.cuando + q.lapso}><Icono n="reloj" t={16} /><span className="crece">{q.cuando}</span><span className="tinta2">{q.lapso.replace(/^duró /, '')}</span></li>)}</ul>{f.veces.length > L.length && <button type="button" className="ver-mas" onClick={() => ver(true)}>Ver las {f.veces.length}<Icono n="abajo" t={18} /></button>}</div></div>
}
function Tecnico({ t, abierto }: { t: NonNullable<FichaA['tecnico']>; abierto: boolean }) {
  return <details className="bloque alt-d" open={abierto}><summary className="celda"><h3 className="subtitulo crece">Detalle técnico</h3><Icono n="abajo" t={18} /></summary><div className="celda"><Datos d={[['Regla', t.regla], ['Código', <code key="c">{t.codigo}</code>], ...(t.fabricante ? [['Registro', t.fabricante] as [string, string]] : []), ...t.valores.map((v) => [v.que, v.valor] as [string, string])]} /></div></details>
}
/** Doce meses de la misma alerta, en una línea que se toca, y las últimas en lista. */
function Otras({ f, elegir }: { f: FichaA; elegir: (id: string) => void }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(320), { total, L } = f.otras, [ini] = useState(() => f.hoy - 365 * 864e5), X = (ms: number) => 10 + Math.max(0, (ms - ini) / (f.hoy - ini)) * (w - 20)
  // Las que caen juntas son un solo punto, con cuántas son; al tocarlo se abre la última.
  const G = useMemo(() => { const R: { x: number; Q: OtraVez[] }[] = []; for (const q of [...L].reverse()) { const u = R.at(-1), x = X(q.ms); if (u && x - u.x < 22) u.Q.push(q); else R.push({ x, Q: [q] }) } return R }, [L, w]) // eslint-disable-line
  if (!total) return <div className="bloque"><div className="celda ca-ant"><p className="etiqueta tinta2">Es la primera vez en doce meses</p></div></div>
  return <div className="bloque"><div className="celda ca-ant"><div className="cabeza"><h3>Otras veces</h3><span className="etiqueta tinta2">{total === 1 ? 'una en doce meses' : `${total} en doce meses`}</span></div>
    <div ref={ref} className="alt-o"><svg width={w} height="58" aria-hidden><path d={`M10 22H${w - 10}`} stroke="var(--rejilla)" strokeWidth="3" strokeLinecap="round" />{marcasDe(ini, f.hoy, Math.max(3, Math.floor(w / 74)), f.zona).filter((m) => X(m.ms) > 16 && X(m.ms) < w - 24).map((m) => <text key={m.ms} x={X(m.ms)} y="52" textAnchor="middle" className="eje">{m.t}</text>)}<circle cx={X(Math.max(ini, f.desde))} cy="22" r="9" fill="none" stroke="var(--g)" strokeWidth="2.5" /><circle cx={X(Math.max(ini, f.desde))} cy="22" r="4" fill="var(--g)" /></svg>
      {G.map(({ x, Q }) => { const q = Q.at(-1)!; return <button type="button" key={q.id} className={`alt-g ${Q.reduce<Gravedad>((g, z) => (g === 'critica' || z.g === 'critica' ? 'critica' : g === 'aviso' || z.g === 'aviso' ? 'aviso' : 'info'), 'info')}`} style={{ left: x }} title={Q.length > 1 ? `${Q.length} veces, la última ${q.cuando}` : q.cuando} aria-label={Q.length > 1 ? `${Q.length} veces, la última ${q.cuando}` : `${q.cuando}, ${q.lapso}`} onClick={() => elegir(q.id)}><i>{Q.length > 1 ? Q.length : ''}</i></button> })}</div>
    <ul className="alt-l">{L.slice(0, 3).map((q) => <li key={q.id}><button type="button" onClick={() => elegir(q.id)}><span className="crece">{q.cuando}</span><span className="tinta2">{q.lapso.replace(/^duró /, '')}</span><Icono n="derecha" t={16} /></button></li>)}</ul></div></div>
}
