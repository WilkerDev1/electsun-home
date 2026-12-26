import { metricaDe } from '@electsun/contratos'
import type { ReactNode } from 'react'
import { pulso, type Cinta } from '../bus/cinta'
import { Dudoso } from '../bus/Lecturas'
import type { Vista } from '../datos'
import { capasMedidor, Marca, piezaDe, vistaDe, type Manifiesto } from '../equipos/Equipo'
import { FASES, type LuzLink } from '../equipos/estado'
import { Retrato, type Llamada } from '../equipos/Retrato'
import { Concepto } from '../planta/Fichas'
import { haceTanto } from '../palabras'
import { Latidos, type Pieza } from '../sala/Sala'
import { Dato as Fila, Hoja } from '../ui/piezas'
import { Signo } from '../ui/Signo'
import { dicho, nombreDe, type Dato, type Entrada, type Leido } from './leido'

interface Props { pieza: Pieza; v: Vista | null; l: Leido; e: readonly Entrada[]; m: Manifiesto | null; foto: string | null; luz: string | null; luzLink: LuzLink; cinta: Cinta; alCable: () => void; alCerrar: () => void }
const VENTAJA: [string, string][] = [['energia.hoy.pv', 'sol'], ['energia.hoy.carga', 'casa'], ['energia.hoy.importada', 'calle'], ['energia.hoy.exportada', 'calle'], ['energia.hoy.cargaBateria', 'bateria'], ['energia.hoy.descargaBateria', 'bateria']]

/** Todo lo que el inversor ha dicho de una pieza, con la hora de lo que ya no es de ahora. */
export function FichaReal({ pieza, v, l, e, m, foto, luz, luzLink, cinta, alCable, alCerrar }: Props) {
  const edad = (d: Dato) => (d.viejo ? <small className="edad">{haceTanto(new Date(d.ts).toISOString(), l.ahora)}</small> : null)
  const valor = (d: Dato): ReactNode => <><Dudoso si={!d.verificado}>{dicho(d, true)}</Dudoso>{edad(d)}</>
  const filas = (si: (k: string) => boolean) => { const x = l.todos.filter((d) => metricaDe(d.clave) && si(d.clave)); return x.length ? <dl className="datos">{x.map((d) => <Fila key={d.clave} nombre={nombreDe(d.clave)}>{valor(d)}</Fila>)}</dl> : null }
  const llama = (clave: string, ancla: Llamada['ancla'], lado: 'izq' | 'der', nombre: string, si_no?: readonly [number, number]): Llamada[] => { const d = l.de(clave); return d ? [{ ancla, lado, nombre, valor: dicho(d), ...(si_no && { si_no }), vivo: !d.viejo && metricaDe(clave)?.unidad === 'W' && Math.abs(Number(d.valor)) > 50 }] : [] }
  const nadaAun = <p className="nada-aun">Sin lecturas</p>

  if (pieza === 'link') return <FichaLinkReal {...{ v, m, luzLink, cinta, alCable, alCerrar }} />
  if (pieza === 'inversor') {
    const q = v?.equipo, avisos = v?.avisos ?? []
    return (
      <Hoja titulo={<>{q?.marca ?? 'Inversor'}<small>{q?.modelo ?? 'Sin reconocer'}</small></>} alCerrar={alCerrar}>
        <div className="cuerpo">
          {foto ? <Retrato m={m} pieza={foto} capas={v?.fase === 'leyendo' ? ['pantalla', luz] : []} llamadas={[...llama('inversor.estado', 'luz', 'izq', 'Estado'), ...llama('pv.potencia', 'paneles', 'izq', 'Paneles'), ...llama('bateria.potencia', 'bateria', 'izq', 'Batería'), ...llama(l.de('inversor.disipador.temperatura') ? 'inversor.disipador.temperatura' : 'inversor.temperatura', 'disipador', 'der', 'Radiador', [0.93, 0.2]), ...llama('carga.potencia', 'casa', 'der', 'Casa'), ...llama('red.potencia', 'calle', 'der', 'Calle')]} /> : null}
          {avisos.length ? <ul className="avisos">{avisos.map((a) => <li key={a.codigo} data-gravedad={a.gravedad}><Signo n="aviso" t={18} />{a.texto}</li>)}</ul> : null}
          {filas((k) => /^(inversor|respaldo|generador)\./.test(k)) ?? nadaAun}
          {q ? <dl className="datos">{q.serie ? <Fila nombre="Serie">{q.serie}</Fila> : null}{q.firmware ? <Fila nombre="Firmware">{q.firmware}</Fila> : null}</dl> : null}
        </div>
      </Hoja>
    )
  }
  if (pieza === 'bateria') {
    const soc = l.n('bateria.soc'), id = piezaDe(m, { tipo: 'battery' })
    return (
      <Hoja titulo="Batería" alCerrar={alCerrar}>
        <div className="cuerpo">
          {soc !== null ? <Retrato m={m} pieza={id} {...(vistaDe(m, id, 'abierta') && { estado: 'abierta' })} capas={['luz-bien']} nivel={soc / 100} llamadas={[...llama('bateria.soc', 'pantalla', 'izq', 'Carga', [0.3, 0.2]), ...llama('bateria.celda.max', 'celdas', 'izq', 'Celda más alta', [0.35, 0.6]), ...llama('bateria.tension', 'comunicacion', 'der', 'Tensión'), ...llama('bateria.potencia', 'inversor', 'der', 'Potencia')]} /> : null}
          {filas((k) => k.startsWith('bateria.') || /^energia\..*Bateria$/.test(k)) ?? nadaAun}
        </div>
      </Hoja>
    )
  }
  if (pieza === 'calle') {
    const t = l.n('red.tension') ?? l.n('red.1.tension'), w = l.n('red.potencia') ?? 0, corta = t === null || t < 50
    return (
      <Hoja titulo="La calle" alCerrar={alCerrar}>
        <div className="cuerpo">
          {t !== null ? <Retrato m={m} pieza="medidor" vista="frontal" capas={capasMedidor(corta)} encima={<Marca v={t.toFixed(0)} sentido={w > 20 ? -1 : w < -20 ? 1 : 0} corta={corta} />} alto={290} llamadas={[...llama('red.1.tension', [0.2, 0.75], 'izq', 'Línea 1'), ...llama('red.2.tension', [0.3, 0.77], 'izq', 'Línea 2'), ...llama('red.frecuencia', [0.24, 0.278], 'izq', 'Frecuencia'), ...llama('energia.hoy.importada', [0.5, 0.33], 'der', 'Comprado hoy'), ...llama('energia.hoy.exportada', [0.5, 0.33], 'der', 'Mandado hoy'), ...llama('red.potencia', 'pinza', 'der', 'Ahora')]} /> : null}
          {filas((k) => k.startsWith('red.') || /^energia\..*(importada|exportada)$/.test(k)) ?? nadaAun}
        </div>
      </Hoja>
    )
  }
  if (pieza === 'casa') {
    const b = VENTAJA.flatMap(([k, de]) => { const d = l.de(k); return d && typeof d.valor === 'number' ? [{ d, de, x: d.valor }] : [] }), tope = Math.max(0.1, ...b.map((x) => x.x)), ahora = l.de('carga.potencia')
    return (
      <Hoja titulo={<>La casa{ahora ? <small>{dicho(ahora)}</small> : null}</>} alCerrar={alCerrar}>
        <div className="cuerpo">
          {b.length ? <div className="barras">{b.map(({ d, de, x }) => <div key={d.clave}><span>{nombreDe(d.clave)}</span><b>{valor(d)}</b><i data-de={de} style={{ width: `${(x / tope) * 100}%` }} /></div>)}</div> : null}
          {filas((k) => k.startsWith('carga.') || /^energia\.total\.(pv|carga)$/.test(k)) ?? (b.length ? null : nadaAun)}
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
function FichaLinkReal({ v, m, luzLink, cinta, alCable, alCerrar }: Pick<Props, 'v' | 'm' | 'luzLink' | 'cinta' | 'alCable' | 'alCerrar'>) {
  const q = v?.equipo, x = pulso(cinta), p = q?.puerto
  return (
    <Hoja titulo={<>Electsun Link<small>{v ? FASES[v.fase] : 'Apagado'}</small></>} cabecera={<span className="sello">Concepto</span>} alCerrar={alCerrar}>
      <div className="cuerpo">
        <Concepto m={m} luz={luzLink} />
        {v?.dice && v.fase !== 'leyendo' ? <p className="dice">{v.dice}</p> : null}
        {v ? <button type="button" className="pulso" onClick={alCable} aria-label="Ver el cable"><Latidos cinta={cinta} cuantos={30} /><span><b>{x.ms ?? '—'}</b> ms</span><span><b>{x.bien ?? '—'}</b> %</span><Signo n="delante" t={16} /></button> : null}
        {v ? (
          <dl className="datos">
            {v.adaptador ? <><Fila nombre="Puerto">{v.adaptador.ruta.replace(/^\/dev\//, '').split('/').slice(-2).join('/')}</Fila>{v.adaptador.chip ? <Fila nombre="Adaptador">{v.adaptador.chip}</Fila> : null}</> : <Fila nombre="Puerto">Sin adaptador</Fila>}
            {p ? <><Fila nombre="Velocidad">{p.baudios} 8{p.paridad}1</Fila><Fila nombre="Dirección">{p.idModbus}</Fila></> : null}
            {q ? <Fila nombre="Perfil">{q.perfil ?? 'Ninguno'}</Fila> : null}
            {q && v.fase !== 'leyendo' ? <Fila nombre="Visto por última vez">{haceTanto(q.visto)}</Fila> : null}
            {v.ultima ? <Fila nombre="Última lectura">{haceTanto(v.ultima.ts)}</Fila> : null}
            <Fila nombre="Ritmo">{v.ritmoS} s</Fila><Fila nombre="Lecturas buenas">{v.vueltas.buenas.toLocaleString('en-US')}</Fila><Fila nombre="Sin respuesta">{v.vueltas.mudas.toLocaleString('en-US')}</Fila>
            {v.vueltas.mezcladas ? <Fila nombre="Mezcladas con otro equipo">{v.vueltas.mezcladas}</Fila> : null}
            <Fila nombre="Servidor">{v.servidor.conectado ? 'Conectado' : 'Sin conexión'}</Fila><Fila nombre="En cola">{v.servidor.enCola}</Fila><Fila nombre="Versión">{v.version}</Fila>
          </dl>
        ) : null}
      </div>
    </Hoja>
  )
}
