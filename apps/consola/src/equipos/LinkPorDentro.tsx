import { useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { horaEn } from '@/formato'
import { SANTO_DOMINGO } from '@/sol'
import { pulso, type Cinta } from '../bus/cinta'
import { Latidos } from '../bus/Latidos'
import type { Enlace, Maquina } from '../datos'
import { hace } from '../palabras'
import { Dato, Grupo, useCaja } from '../ui/piezas'
import { Signo, type NombreSigno } from '../ui/Signo'
import type { Manifiesto } from './Equipo'
import type { LuzLink } from './estado'
import { Retrato, type Llamada } from './Retrato'

const hora = (iso: string) => horaEn(iso, SANTO_DOMINGO.zonaHoraria), miles = (n: number) => n.toLocaleString('en-US')

/** Desde cuántos dBm es buena, regular y justa. El Bluetooth aguanta con menos que la Wi-Fi. */
const TRAMOS = { bluetooth: [-70, -85, -93], wifi: [-60, -70, -80] } as const, COMO = ['Buena', 'Regular', 'Justa', 'A punto de cortarse'] as const
export function calidad(por: keyof typeof TRAMOS, dbm: number): { barras: 1 | 2 | 3 | 4; dicho: string } { const i = TRAMOS[por].findIndex((x) => dbm >= x), k = i < 0 ? 3 : i; return { barras: (4 - k) as 1, dicho: COMO[k]! } }
export const Barras = ({ n, t = 40 }: { n: number; t?: number }) => <svg className="barras-senal" data-n={n} width={t} height={t * 0.8} viewBox="0 0 40 32" aria-hidden>{[0, 1, 2, 3].map((i) => <rect key={i} x={i * 10.4} y={24 - i * 8} width="8" height={8 + i * 8} rx="2.6" data-si={i < n || undefined} />)}</svg>

/** La señal con el inversor, para saber dónde colocar el aparato. Solo se puede medir al conectar: pasado un rato, se dice que es de entonces. */
export function Senal({ e, ahora }: { e: Enlace; ahora: number }) {
  if (e.via !== 'bluetooth') return null
  const s = e.senal, c = s && calidad('bluetooth', s.dbm), deAntes = !!s && ahora - Date.parse(s.ts) > 90_000
  return (
    <section className="senal" aria-label="Señal con el inversor" data-n={c?.barras} data-vieja={deAntes || undefined}>
      <Barras n={c?.barras ?? 0} t={54} />
      <span role="status"><b>{!c ? 'Sin medir' : deAntes && c.barras === 1 ? 'Mala' : c.dicho}</b><small>{deAntes ? 'Señal al conectar' : 'Señal con el inversor'}</small></span>
      {s ? <span className="dbm"><b>−{Math.abs(Math.round(s.dbm))}</b><small>dBm, {hace(s.ts, ahora)}</small></span> : null}
    </section>
  )
}

/** Cada vuelta de lectura: lo alto, lo que tardó; en rojo, lo que se quedó sin contestar. Al llegar una, las demás se apartan. */
function Vueltas({ r }: { r: Enlace['reciente'] }) {
  const [ref, { ancho: W }] = useCaja<HTMLDivElement>(), [mira, mirar] = useState<string | null>(null), paso = W > 460 ? 8 : 6, l = r.slice(-Math.max(1, Math.floor(W / paso))), tope = Math.max(400, ...l.map((x) => x.ms)), u = l.find((x) => x.ts === mira) ?? l.at(-1)
  const senala = (e: PointerEvent<HTMLDivElement>) => { const c = e.currentTarget.getBoundingClientRect(); mirar(l.at(-1 - Math.floor((c.right - e.clientX) / paso))?.ts ?? null) }
  return (
    <div className="vueltas">
      <div ref={ref} className="tira-vueltas" onPointerMove={senala} onPointerDown={senala} onPointerLeave={() => mirar(null)} role="img" aria-label={`Últimas ${l.length} vueltas, ${l.filter((x) => x.contestadas < x.hechas).length} con fallos`}>
        {l.map((x, i) => <i key={x.ts} data-mira={x.ts === mira || undefined} style={{ translate: `${-(l.length - 1 - i) * paso}px`, width: paso - 2, '--h': Math.max(0.06, x.ms / tope), '--mal': x.hechas ? 1 - x.contestadas / x.hechas : 1 } as CSSProperties} />)}
      </div>
      <small className="pie-vueltas"><span>{u ? hora(u.ts) : ''}</span>{u ? <span>{(u.ms / 1000).toFixed(1)} s, {u.contestadas} de {u.hechas}</span> : null}</small>
    </div>
  )
}

/** Cómo responde el inversor. Con un Link que no lo cuenta, lo que se ha visto pasar desde que se mira. */
export function PulsoLink({ enlace: e, cinta, voz, alAbrir }: { enlace: Enlace | undefined; cinta: Cinta; /** Cómo se llama lo que se abre. */ voz: string; alAbrir: () => void }) {
  if (!e?.reciente.length) { const x = pulso(cinta); return <button type="button" className="pulso" onClick={alAbrir} aria-label={voz}><Latidos cinta={cinta} cuantos={30} /><span><b>{x.ms ?? '—'}</b> ms</span><span><b>{x.bien ?? '—'}</b> %</span><Signo n="delante" t={16} /></button> }
  const hechas = e.reciente.reduce((s, x) => s + x.hechas, 0), bien = hechas ? (e.reciente.reduce((s, x) => s + x.contestadas, 0) / hechas) * 100 : null, m = e.msPregunta
  return (
    <section className="contesta" aria-label="Cómo responde">
      <Vueltas r={e.reciente} />
      <div className="cuentas">
        {m ? <span title={`Media ${Math.round(m.media)}, peor ${Math.round(m.peor)}`}><b>{Math.round(m.ultimo)}<i>ms</i></b><small>por pregunta</small></span> : null}
        {bien === null ? null : <span data-mal={bien < 95 || undefined}><b>{bien < 99.95 && bien > 99 ? bien.toFixed(1) : Math.round(bien)}<i>%</i></b><small>contestado</small></span>}
        <button type="button" className="ic chico claro" aria-label={voz} onClick={alAbrir}><Signo n="delante" t={18} /></button>
      </div>
    </section>
  )
}

/** Cada cuánto llega una lectura de verdad: lo de en medio de las últimas. Nulo mientras no haya con qué saberlo. */
export function ritmoLogrado(e: Enlace | undefined): number | null {
  const t = (e?.reciente ?? []).slice(-12).map((x) => Date.parse(x.ts)), d = t.slice(1).map((x, i) => (x - t[i]!) / 1000).sort((a, b) => a - b)
  return d.length < 3 ? null : d[Math.floor(d.length / 2)]!
}
/** El ritmo pedido y, si la vuelta no cabe en él, el que se consigue. */
export function DatoRitmo({ pedido, enlace }: { pedido: number; enlace: Enlace | undefined }) {
  const r = ritmoLogrado(enlace), cabe = r === null || r <= pedido * 1.1 + 0.2
  return <Dato nombre="Ritmo">{cabe ? `${pedido} s` : <span className="no-cabe">{r.toFixed(1)} s<small>pedido, {pedido} s</small></span>}</Dato>
}

/** Lo del enlace que no está ya en la gráfica. */
export const DatosEnlace = ({ e, leyendo = false }: { e: Enlace; /** Entre una lectura y otra puede soltarlo a propósito. */ leyendo?: boolean }) => (
  <>
    {e.desde ? <Dato nombre="Conectado desde">{hora(e.desde)}</Dato> : <Dato nombre="Conectado">{leyendo ? 'Al leer' : 'No'}</Dato>}
    <Dato nombre="Cortes">{miles(e.cortes)}</Dato>
    <Dato nombre="Preguntas">{miles(e.preguntas.hechas)}</Dato>
    {e.preguntas.hechas > e.preguntas.contestadas ? <Dato nombre="Sin respuesta">{miles(e.preguntas.hechas - e.preguntas.contestadas)}</Dato> : null}
    {e.preguntas.ilegibles ? <Dato nombre="Ilegibles">{miles(e.preguntas.ilegibles)}</Dato> : null}
    {e.msPregunta ? <Dato nombre="Tarda, de media">{Math.round(e.msPregunta.media)} ms</Dato> : null}{e.msPregunta ? <Dato nombre="La que más tardó">{Math.round(e.msPregunta.peor)} ms</Dato> : null}
  </>
)

/** El aparato que hace de Link. Lo que no puede medir no sale. `simulado`: el Link corre en este mismo ordenador, y lo que se ve es suyo. */
export function LaMaquina({ m, simulado = false }: { m: Maquina; simulado?: boolean }) {
  const gb = (mb: number) => (mb / 1024).toFixed(1), l = (n: NombreSigno | ReactNode, nombre: string, valor: ReactNode, lleno?: number, mal = false) => ({ n, nombre, valor, lleno, mal }), w = m.red?.via === 'wifi' && m.red.dbm !== null ? calidad('wifi', m.red.dbm) : null
  const losas = [
    m.cpuPct === null ? null : l('chip', 'Procesador', `${Math.round(m.cpuPct)}%`, m.cpuPct / 100, m.cpuPct > 90),
    m.tempC === null ? null : l('temperatura', 'Temperatura', `${Math.round(m.tempC)} °C`, undefined, m.tempC > 85),
    m.memoria && l('memoria', `Memoria, de ${gb(m.memoria.totalMb)} GB`, `${gb(m.memoria.usadaMb)} GB`, m.memoria.usadaMb / m.memoria.totalMb, m.memoria.usadaMb / m.memoria.totalMb > 0.92),
    m.discoLibreGb === null ? null : l('disco', 'Disco libre', `${m.discoLibreGb < 10 ? m.discoLibreGb.toFixed(1) : Math.round(m.discoLibreGb)} GB`, undefined, m.discoLibreGb < 2),
    m.bateria && l(m.bateria.enchufada ? 'enchufe' : 'bateria', m.bateria.enchufada ? 'Enchufado' : 'Con su batería', `${Math.round(m.bateria.pct)}%`, m.bateria.pct / 100, !m.bateria.enchufada && m.bateria.pct < 30),
    m.red && (w ? l(<Barras n={w.barras} t={18} />, `Wi-Fi, ${w.dicho.toLowerCase()}`, `−${Math.abs(m.red.dbm!)} dBm`, undefined, w.barras === 1) : l(m.red.via === 'wifi' ? 'siempre' : 'nodo', 'Internet', m.red.via === 'wifi' ? 'Wi-Fi' : 'Por cable')),
  ].filter((x) => !!x)
  return (
    <section className="maquina" aria-label={simulado ? 'Esta máquina' : 'El aparato que hace de Link'}>
      <h3>{simulado ? 'Esta máquina' : 'El aparato'}<small>encendido {hace(m.arranque)}</small></h3>
      <dl>{losas.map((x) => <div key={x.nombre} data-mal={x.mal || undefined}><dt>{typeof x.n === 'string' ? <Signo n={x.n as NombreSigno} t={16} /> : x.n}{x.nombre}</dt><dd>{x.valor}</dd>{x.lleno === undefined ? null : <i aria-hidden style={{ '--v': Math.min(1, x.lleno) } as CSSProperties} />}</div>)}</dl>
    </section>
  )
}

const VISTAS = [{ valor: 'normal', texto: 'De frente' }, { valor: 'despiece', texto: 'Por dentro' }, { valor: 'instalado', texto: 'Puesto' }] as const
type VistaLink = (typeof VISTAS)[number]['valor']
/** Por dónde habla este Link de verdad: con el inversor, con internet y de dónde come. */
export interface Usa { via: Enlace['via']; internet: 'wifi' | 'cable' | null; enchufado: boolean | null }
const parte = (ancla: string, lado: 'izq' | 'der', nombre: string, valor: string, si = true): Llamada => ({ ancla, lado, nombre, valor: si ? valor : 'Sin usar', ...(!si && { apagada: true }) })
function partes(v: VistaLink, u: Usa | null): Llamada[] {
  const cable = !u || u.via === 'cable', bt = u?.via === 'bluetooth', lte = !u
  if (v === 'despiece') return [
    parte('luz', 'izq', 'Estado', 'Luz'), parte('rs485', 'izq', 'Al inversor', 'RS485', cable), parte('esp32', 'izq', bt ? 'Al inversor' : 'Cerebro', bt ? 'Bluetooth' : 'ESP32'), parte('borna', 'izq', 'Se enchufa', 'Borna', cable),
    parte('antena', 'der', 'LTE', 'Antena', lte), parte('lte', 'der', 'LTE', 'Módem', lte), parte('sim', 'der', 'Tarjeta', 'SIM', lte), ...(u ? [] : [parte('garra', 'der', 'Al riel', 'Garra')]),
  ]
  if (v === 'instalado') return [parte('conexion', 'izq', 'Comunicación', 'Puerto', cable), parte('antena', 'der', 'LTE', 'Antena', lte), parte('link', 'der', 'Electsun', 'Link'), parte('cable', 'der', 'RS485', 'Cable', cable)]
  return [
    parte('luz', 'izq', 'Estado', 'Luz'), parte('alimentacion', 'izq', 'Corriente', u?.enchufado === false ? 'Su batería' : 'Enchufado'), parte('inversor', 'izq', cable ? 'Al inversor' : 'RS485', 'RS485', cable),
    ...(bt ? [parte('nombre', 'izq', 'Al inversor', 'Bluetooth')] : []), parte('antena', 'der', 'LTE', 'Antena', lte), ...(u?.internet === 'wifi' ? [parte('ventilacion', 'der', 'A internet', 'Wi-Fi')] : []),
    parte('red', 'der', u?.internet === 'cable' ? 'A internet' : 'Cable', u ? 'Cable' : 'Red', !u || u.internet === 'cable'), ...(u ? [] : [parte('boton', 'der', 'Vincular', 'Botón'), parte('qr', 'der', 'Vincular', 'QR')]),
  ]
}
/** Cómo sería el aparato. Es un concepto, y se dice; lo que este Link no usa sale apagado. */
export function Concepto({ m, luz, usa = null, alto = 280 }: { m: Manifiesto | null; luz: LuzLink; usa?: Usa | null; alto?: number }) {
  const [v, ver] = useState<VistaLink>('normal')
  return (
    <figure className="concepto">
      <span className="sello">Concepto</span>
      <Retrato m={m} pieza="electsun-link" estado={v} capas={[luz, v === 'instalado' && 'pantalla']} alto={alto} etiqueta="El Electsun Link, en concepto" llamadas={partes(v, usa)} />
      <Grupo nombre="Vista" opciones={VISTAS} valor={v} alElegir={ver} clase="bajo" />
    </figure>
  )
}
