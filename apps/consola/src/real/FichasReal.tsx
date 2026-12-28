import { metricaDe } from '@electsun/contratos'
import type { ReactNode } from 'react'
import type { Perfil } from '@electsun/contratos'
import type { Cinta } from '../bus/cinta'
import { Dudoso } from '../bus/Lecturas'
import type { Vista } from '../datos'
import { capasMedidor, Marca, piezaDe, vistaDe, type Manifiesto } from '../equipos/Equipo'
import { FASES, type LuzLink } from '../equipos/estado'
import { Avisos } from '../equipos/Avisos'
import { BateriaPorDentro, ciclosDe, reservaDe, type Cosa } from '../equipos/BateriaPorDentro'
import { Retrato, type Llamada } from '../equipos/Retrato'
import { Concepto, DatoRitmo, DatosEnlace, LaMaquina, PulsoLink, Senal } from '../equipos/LinkPorDentro'
import { energia } from '@/formato'
import { di, hace, haceTanto } from '../palabras'
import type { Pieza } from '../sala/Sala'
import { Hoja } from '../ui/Hoja'
import { Dato as Fila, DeVerdad } from '../ui/piezas'
import { dicho, lineas, nombreDe, type Dato, type Entrada, type Hoy, type Leido, type Linea } from './leido'

interface Props { mudo: boolean; /** kWh que le caben a su batería, si alguien lo dijo: no se lee. */ capacidad: number | null; /** Hasta qué % baja en un apagón, si alguien lo dijo: tampoco se lee. */ reserva: number | null; /** La curva del día, si no cabe fuera. */ curva?: ReactNode; hoy: Hoy; radio: boolean; perfil: Perfil | null; pieza: Pieza; v: Vista | null; l: Leido; e: readonly Entrada[]; m: Manifiesto | null; foto: string | null; luz: string | null; luzLink: LuzLink; cinta: Cinta; alCable: () => void; alCerrar: () => void }
const BARRAS: [Exclude<keyof Hoy, 'deducido'>, string, string][] = [['producido', 'Producido', 'sol'], ['gastado', 'Consumido', 'casa'], ['comprado', 'Importado', 'calle'], ['vendido', 'Exportado', 'calle'], ['cargado', 'Cargado en la batería', 'bateria'], ['usado', 'Usado de la batería', 'bateria']]

/** Todo lo que el inversor ha dicho de una pieza, con la hora de lo que ya no es de ahora. */
/** Lo que la ficha de la batería enseña a su manera, para no decirlo dos veces. */
const EN_LA_BATERIA = /^bateria\.(soc|soh|ciclos|tension|temperatura|celda\..*)$|^energia\.total\..*Bateria$/

export function FichaReal({ capacidad, reserva, mudo, curva, hoy, radio, perfil, pieza, v, l, e, m, foto, luz, luzLink, cinta, alCable, alCerrar }: Props) {
  const edad = (d: Dato) => (d.viejo ? <small className="edad">{haceTanto(new Date(d.ts).toISOString(), l.ahora)}</small> : null)
  const valor = (d: Dato): ReactNode => <><Dudoso si={!d.verificado}>{dicho(d, true)}</Dudoso>{edad(d)}</>
  const filas = (si: (k: string) => boolean) => { const x = l.todos.filter((d) => metricaDe(d.clave) && si(d.clave)); return x.length ? <dl className="datos">{x.map((d) => <Fila key={d.clave} nombre={nombreDe(d.clave)}>{valor(d)}</Fila>)}</dl> : null }
  const llama = (clave: string, ancla: Llamada['ancla'], lado: 'izq' | 'der', nombre: string, si_no?: readonly [number, number]): Llamada[] => { const d = l.de(clave); return d ? [{ ancla, lado, nombre, valor: dicho(d), ...(si_no && { si_no }), vivo: !d.viejo && metricaDe(clave)?.unidad === 'W' && Math.abs(Number(d.valor)) > 50 }] : [] }
  /** Los voltios, amperios y vatios de cada línea, en columnas. */
  const porLinea = (x: Linea[]) => (x.length ? <table className="lineas"><thead><tr><td /><th scope="col">Tensión</th><th scope="col">Corriente</th><th scope="col">Potencia</th></tr></thead><tbody>{x.map((y) => <tr key={y.k}><th scope="row">Línea {y.k}</th>{([['v', 'V', 1], ['a', 'A', 2], ['w', 'W', 0]] as const).map(([c, u, dec]) => { const d = y[c]; return <td key={c}>{d && typeof d.valor === 'number' ? <Dudoso si={!d.verificado}>{Math.abs(d.valor).toFixed(dec)} {u}</Dudoso> : '—'}</td> })}</tr>)}</tbody></table> : null)
  const nadaAun = <p className="nada-aun">Sin lecturas</p>

  if (pieza === 'link') return <FichaLinkReal {...{ mudo, v, l, m, luzLink, cinta, radio, alCable, alCerrar }} />
  if (pieza === 'inversor') {
    const q = v?.equipo, avisos = v?.avisos ?? [], modo = l.de('config.modoTrabajo')
    return (
      <Hoja titulo={<>{q?.marca ?? 'Inversor'}<small>{q?.modelo ?? 'Sin reconocer'}</small></>} alCerrar={alCerrar}>
        <div className="cuerpo">
          {foto ? <Retrato m={m} pieza={foto} capas={v?.fase === 'leyendo' && !mudo ? ['pantalla', luz] : []} llamadas={[...llama('inversor.estado', 'luz', 'izq', 'Estado'), ...llama('pv.potencia', 'paneles', 'izq', 'Paneles'), ...llama('bateria.potencia', 'bateria', 'izq', 'Batería'), ...llama(l.de('inversor.disipador.temperatura') ? 'inversor.disipador.temperatura' : 'inversor.temperatura', 'disipador', 'der', 'Radiador', [0.93, 0.2]), ...llama('carga.potencia', 'casa', 'der', 'Consumo'), ...llama('red.potencia', 'calle', 'der', 'Red')]} /> : null}
          <Avisos lista={avisos} />
          {filas((k) => /^(inversor|respaldo|generador)\./.test(k)) ?? nadaAun}
          {q ? <dl className="datos">{modo ? <Fila nombre="Modo de trabajo">{valor(modo)}</Fila> : null}{q.serie ? <Fila nombre="Serie">{q.serie}</Fila> : null}{q.firmware ? <Fila nombre="Firmware">{q.firmware}</Fila> : null}</dl> : null}
        </div>
      </Hoja>
    )
  }
  if (pieza === 'bateria') {
    const soc = l.n('bateria.soc'), id = piezaDe(m, { tipo: 'battery' })
    const x = (k: string): Cosa | null => { const d = l.de(k); return d && typeof d.valor === 'number' ? { n: d.valor, dudoso: !d.verificado, edad: edad(d) } : null }, amperios = (k: string) => { const y = x(k); return y && { n: `${y.n.toFixed(0)} A`, dudoso: !!y.dudoso } }
    const s = x('bateria.soc'), salud = x('bateria.soh'), casa = l.de('carga.potencia'), cabe: Cosa | null = capacidad ? { n: capacidad } : null, usado = x('energia.total.descargaBateria')
    return (
      <Hoja titulo="Batería" alCerrar={alCerrar}>
        <div className="cuerpo">
          {soc !== null ? <Retrato m={m} pieza={id} {...(vistaDe(m, id, 'abierta') && { estado: 'abierta' })} capas={['luz-bien']} nivel={soc / 100} llamadas={[...llama('bateria.soc', 'pantalla', 'izq', 'Carga', [0.3, 0.2]), ...llama('bateria.celda.max', 'celdas', 'izq', 'Celda más alta', [0.35, 0.6]), ...llama('bateria.tension', 'comunicacion', 'der', 'Tensión'), ...llama('bateria.potencia', 'inversor', 'der', 'Potencia')]} /> : null}
          <BateriaPorDentro b={{
            guardado: s && cabe ? { n: (cabe.n * s.n * (salud?.n ?? 100)) / 10_000, cuenta: true, edad: s.edad } : null, capacidad: cabe, reserva: reservaDe(cabe && (cabe.n * (salud?.n ?? 100)) / 100, reserva), gasta: casa && !casa.viejo && !mudo ? x('carga.potencia') : null,
            tension: x('bateria.tension'), corte: x('crudo.bateria.tensionMinima'), tope: x('crudo.bateria.tensionMaxima'), celdaMax: x('bateria.celda.max'), celdaMin: x('bateria.celda.min'),
            temperatura: x('bateria.temperatura'), temperaturaMax: x('crudo.bateria.celda.temperaturaMax'), temperaturaMin: x('crudo.bateria.celda.temperaturaMin'), salud, ciclos: ciclosDe(x('bateria.ciclos'), usado, cabe),
            cargado: x('energia.total.cargaBateria'), usado, admite: amperios('crudo.bateria.limiteCarga'), da: amperios('crudo.bateria.limiteDescarga'), horas: x('inversor.horas'),
          }} />
          {filas((k) => (k.startsWith('bateria.') || /^energia\..*Bateria$/.test(k)) && !EN_LA_BATERIA.test(k)) ?? (soc === null ? nadaAun : null)}
        </div>
      </Hoja>
    )
  }
  if (pieza === 'calle') {
    const t = l.n('red.tension') ?? l.n('red.1.tension'), w = l.n('red.potencia') ?? 0, corta = t === null || t < 50
    return (
      <Hoja titulo="Red eléctrica" alCerrar={alCerrar}>
        <div className="cuerpo">
          {t !== null ? <Retrato m={m} pieza="medidor" vista="frontal" capas={capasMedidor(corta)} encima={<Marca v={t.toFixed(0)} sentido={w > 20 ? 1 : w < -20 ? -1 : 0} corta={corta} />} alto={290} llamadas={[...llama('red.1.tension', [0.2, 0.75], 'izq', 'Línea 1'), ...llama('red.2.tension', [0.3, 0.77], 'izq', 'Línea 2'), ...llama('red.frecuencia', [0.24, 0.278], 'izq', 'Frecuencia'), ...llama('energia.hoy.importada', [0.5, 0.33], 'der', 'Importado hoy'), ...llama('energia.hoy.exportada', [0.5, 0.33], 'der', 'Exportado hoy'), ...llama('red.potencia', 'pinza', 'der', 'Ahora')]} /> : null}
          {porLinea(lineas(l, perfil, 'calle'))}
          {filas((k) => /^red\.(potencia|frecuencia)$/.test(k) || /^energia\..*(importada|exportada)$/.test(k)) ?? nadaAun}
        </div>
      </Hoja>
    )
  }
  if (pieza === 'casa') {
    const b = BARRAS.flatMap(([k, nombre, de]) => { const d = hoy[k]; return d ? [{ k, nombre, de, d, x: Number(d.valor) }] : [] }), tope = Math.max(0.1, ...b.map((x) => x.x)), ahora = l.de('carga.potencia'), suyas = lineas(l, perfil, 'casa')
    return (
      <Hoja titulo={<>La casa{ahora ? <small>{dicho(ahora)}</small> : null}</>} alCerrar={alCerrar}>
        <div className="cuerpo">
          {curva}{porLinea(suyas)}
          {b.length ? <div className="barras">{b.map(({ k, nombre, de, d, x }) => <div key={k}><span>{nombre}</span><b><Dudoso si={!d.verificado}>{k === 'gastado' && hoy.deducido ? '≈ ' : ''}{di(energia(x))}</Dudoso>{edad(d)}</b><i data-de={de} style={{ width: `${(x / tope) * 100}%` }} /></div>)}</div> : null}
          {filas((k) => (k.startsWith('carga.') && k !== 'carga.potencia') || /^energia\.total\.(pv|carga)$/.test(k)) ?? (b.length || suyas.length ? null : nadaAun)}
        </div>
      </Hoja>
    )
  }
  const x = e[Number(pieza.replace('string', ''))], k = x?.k
  return (
    <Hoja titulo={<>Paneles{k ? <small>Entrada {k}</small> : null}</>} alCerrar={alCerrar}>
      <div className="cuerpo">
        {k ? <Retrato m={m} pieza={piezaDe(m, { tipo: 'panel' })} alto={210} llamadas={[...llama(`pv.${k}.tension`, 'conexion', 'izq', 'Tensión'), ...llama(`pv.${k}.corriente`, 'marco', 'der', 'Corriente'), ...llama(`pv.${k}.potencia`, 'celdas', 'der', 'Potencia')]} /> : null}
        {filas((c) => (k ? c.startsWith(`pv.${k}.`) : c.startsWith('pv.')) || c === 'pv.potencia' || /^energia\..*\.pv$/.test(c)) ?? nadaAun}
      </div>
    </Hoja>
  )
}

/** Lo que hay montado de verdad, sin mandos: aquí solo se mira. */
function FichaLinkReal({ mudo, v, l, m, luzLink, cinta, radio, alCable, alCerrar }: Pick<Props, 'mudo' | 'v' | 'l' | 'm' | 'luzLink' | 'cinta' | 'radio' | 'alCable' | 'alCerrar'>) {
  const q = v?.equipo, p = q?.puerto, e = v?.enlace, z = v?.maquina, via = e?.via ?? (radio ? 'bluetooth' : v?.adaptador ? 'cable' : null)
  return (
    <Hoja titulo={<>Electsun Link<small>{!v ? 'Apagado' : v.fase === 'leyendo' && mudo ? 'Sin lecturas' : FASES[v.fase]}</small></>} cabecera={<DeVerdad />} alCerrar={alCerrar}>
      <div className="cuerpo">
        {v?.dice && v.fase !== 'leyendo' ? <p className="dice">{v.dice}</p> : null}
        {e ? <Senal e={e} ahora={l.ahora} /> : null}
        {v ? <PulsoLink enlace={e} cinta={cinta} voz={radio ? 'Ver el Bluetooth' : 'Ver el cable'} alAbrir={alCable} /> : null}
        {v ? (
          <dl className="datos">
            {v.ultima ? <Fila nombre="Última lectura">{hace(v.ultima.ts, l.ahora)}</Fila> : null}<DatoRitmo pedido={v.ritmoS} enlace={e} />
            {e ? <DatosEnlace e={e} leyendo={v.fase === 'leyendo' && !mudo} /> : <><Fila nombre="Lecturas buenas">{v.vueltas.buenas.toLocaleString('en-US')}</Fila><Fila nombre="Sin respuesta">{v.vueltas.mudas.toLocaleString('en-US')}</Fila></>}
            <Fila nombre="Servidor">{v.servidor.conectado ? 'Conectado' : 'Sin conexión'}</Fila><Fila nombre="En cola">{v.servidor.enCola}</Fila>
            {radio ? <Fila nombre="Por">Bluetooth</Fila> : v.adaptador ? <><Fila nombre="Puerto">{v.adaptador.ruta.replace(/^\/dev\//, '').split('/').slice(-2).join('/')}</Fila>{v.adaptador.chip ? <Fila nombre="Adaptador">{v.adaptador.chip}</Fila> : null}</> : <Fila nombre="Puerto">Sin adaptador</Fila>}
            {p ? <><Fila nombre="Velocidad">{p.baudios} 8{p.paridad}1</Fila><Fila nombre="Dirección">{p.idModbus}</Fila></> : null}
            {q ? <Fila nombre="Perfil">{q.perfil ?? 'Ninguno'}</Fila> : null}
            {q && v.fase !== 'leyendo' ? <Fila nombre="Visto por última vez">{hace(q.visto, l.ahora)}</Fila> : null}
            {v.vueltas.mezcladas ? <Fila nombre="Mezcladas con otro equipo">{v.vueltas.mezcladas}</Fila> : null}
            <Fila nombre="Versión">{v.version}</Fila>
          </dl>
        ) : null}
        {z ? <LaMaquina m={z} /> : null}
        <Concepto m={m} luz={luzLink} usa={via ? { via, internet: z?.red?.via ?? null, enchufado: z?.bateria?.enchufada ?? null } : null} />
      </div>
    </Hoja>
  )
}
