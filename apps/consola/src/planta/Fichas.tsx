import { energia, horaEn, porciento } from '@/formato'
import type { Cinta } from '../bus/cinta'
import type { Detalle, Entrada, Vista } from '../datos'
import { capasMedidor, estadoDe, huecosDe, Marca, modulosDe, piezaDe, Rosa, vistaDe, type Manifiesto } from '../equipos/Equipo'
import { Avisos } from '../equipos/Avisos'
import { BateriaPorDentro, reservaDe } from '../equipos/BateriaPorDentro'
import { diceDe, dichoLink, luzBateria, luzDe, luzLink } from '../equipos/estado'
import { calidad, Concepto, DatoRitmo, DatosEnlace, LaMaquina, PulsoLink, Senal } from '../equipos/LinkPorDentro'
import { Retrato, type Llamada } from '../equipos/Retrato'
import { estadoInversor } from '../estado'
import { bateriaAhora, DENTRO, di, FALLAS, haceTanto, MODOS, ORDEN_ACHAQUES, PERDIDAS, rumbo, sinDestino, vatios } from '../palabras'
import { corrientesDe, perdidasDe } from '../sala/corrientes'
import { Mezclado, type Pieza } from '../sala/Sala'
import { LosaBateria } from './Mandos'
import { Hoja } from '../ui/Hoja'
import { Barra, Boton, Cascada, Dato, Grupo, Losa, Simulada } from '../ui/piezas'
import { Signo } from '../ui/Signo'

type Falla = Detalle['fallas'][number]
interface Props { pieza: Pieza; d: Detalle; m: Manifiesto | null; cinta: Cinta; mandar: (e: Entrada) => void; preguntar: (si: boolean) => void; alCable: () => void; alCerrar: () => void }
const kw = (w: number) => `${w < 0 ? '+' : '−'}${di(vatios(w))}`

export function FichaDe({ pieza, d, m, cinta, mandar, preguntar, alCable, alCerrar }: Props) {
  const falla = (f: Falla) => <Losa key={f} n={FALLAS[f].signo} nombre={FALLAS[f].nombre} si={d.fallas.includes(f)} tono="mal" alCambiar={(si) => mandar({ fallas: si ? [...d.fallas, f] : d.fallas.filter((x) => x !== f) })} />
  const q = d.equipos, pv = d.strings.reduce((s, x) => s + x.potencia, 0), hora = (t: string) => horaEn(t, d.lugar.zonaHoraria)

  if (pieza === 'inversor') {
    const { inversor: i } = d, p = perdidasDe(d), entra = pv + Math.max(0, d.bateria?.potencia ?? 0) + Math.max(0, -i.potencia), pierde = Object.values(p).reduce((a, b) => a + b, 0), v = (w: number) => di(vatios(w))
    const pasos = (Object.keys(DENTRO) as (keyof typeof p)[]).filter((k) => p[k] >= 0.5).map((k) => ({ nombre: DENTRO[k], w: p[k], texto: kw(p[k]) }))
    return (
      <Hoja titulo={<>{q.inversor.marca}<small>{q.inversor.nombre}</small></>} alCerrar={alCerrar}>
        <div className="cuerpo">
          <Retrato m={m} pieza={piezaDe(m, q.inversor)} capas={[i.estado !== null && 'pantalla', luzDe(m, piezaDe(m, q.inversor), diceDe(d))]} llamadas={[
            { ancla: 'luz', lado: 'izq', nombre: 'Estado', valor: estadoInversor(d).nombre }, { ancla: 'paneles', lado: 'izq', nombre: 'Paneles', valor: v(pv), vivo: pv > 50 },
            ...(d.bateria ? [{ ancla: 'bateria', lado: 'izq', nombre: 'Batería', valor: v(d.bateria.potencia), vivo: Math.abs(d.bateria.potencia) > 50 } as Llamada] : []),
            { ancla: 'disipador', si_no: [0.93, 0.2], lado: 'der', nombre: 'Radiador', valor: `${i.disipador.toFixed(0)} °C` }, { ancla: 'casa', lado: 'der', nombre: 'Consumo', valor: v(d.casa.recibe), vivo: d.casa.recibe > 50 }, { ancla: 'calle', lado: 'der', nombre: 'Red', valor: d.red.presente ? v(d.red.potencia) : 'Sin red', vivo: Math.abs(d.red.potencia) > 50 },
          ]} />
          <Avisos lista={d.codigos} />
          {d.modo ? <div className="ajuste apilado"><span>Modo de trabajo</span><Grupo nombre="Modo de trabajo" opciones={(Object.keys(MODOS) as (keyof typeof MODOS)[]).map((valor) => ({ valor, texto: MODOS[valor] }))} valor={d.modo.puesto} alElegir={(modo) => mandar({ modo })} clase="bajo" /></div> : null}
          {entra > 5 ? <Cascada de={{ nombre: 'Entra', w: entra, texto: v(entra) }} pasos={pasos} a={{ nombre: 'Sale', w: Math.max(0, entra - pierde), texto: v(Math.max(0, entra - pierde)) }} /> : null}
          <dl className="datos">
            {i.comprobando !== null ? <Dato nombre="Espera a la red">{i.comprobando} s</Dato> : null}
            <Dato nombre="Puede dar">{v(i.limite)}</Dato>{i.rendimiento !== null ? <Dato nombre="Rendimiento">{(i.rendimiento * 100).toFixed(1)}%</Dato> : null}
          </dl>
          <div className="losas">{falla('sobretemperatura')}{falla('aislamiento')}</div>
        </div>
      </Hoja>
    )
  }
  if (pieza === 'bateria' && d.bateria && q.bateria) {
    const b = d.bateria, id = piezaDe(m, q.bateria), pila = estadoDe(m, id, q.bateria.cantidad), estado = pila ?? (vistaDe(m, id, 'abierta') ? 'abierta' : undefined)
    const [baja, alta] = [b.celdaMin.toFixed(2), b.celdaMax.toFixed(2)], modulo = huecosDe(vistaDe(m, id, estado)).at(-1)
    return (
      <Hoja titulo={<>{q.bateria.marca}<small>{q.bateria.nombre}{q.bateria.cantidad > 1 ? ` ×${q.bateria.cantidad}` : ''}</small></>} alCerrar={alCerrar}>
        <div className="cuerpo">
          <Retrato m={m} pieza={id} {...(estado && { estado })} capas={[luzBateria(d)]} nivel={b.comunica ? b.soc / 100 : 0} {...modulosDe(m, q.bateria)} llamadas={[
            { ancla: 'pantalla', si_no: [0.3, 0.2], lado: 'izq', nombre: 'Carga', valor: di(porciento(b.soc)) }, { ancla: 'celdas', si_no: modulo ? [(modulo[0][0] + modulo[2][0]) / 2, (modulo[0][1] + modulo[2][1]) / 2] : [0.35, 0.6], lado: 'izq', nombre: baja === alta ? 'Celdas' : 'Celdas, V', valor: baja === alta ? `${baja} V` : `${baja}–${alta}` },
            { ancla: 'comunicacion', lado: 'der', nombre: 'Habla', valor: b.comunica ? 'Sí' : 'No' }, { ancla: 'inversor', lado: 'der', nombre: `${b.tension.toFixed(1)} V`, valor: `${Math.abs(b.corriente).toFixed(0)} A`, vivo: Math.abs(b.potencia) > 50 },
          ]} />
          <BateriaPorDentro b={{
            guardado: { n: b.guardado }, capacidad: { n: b.capacidad }, reserva: reservaDe(b.capacidad, b.minimo), gasta: { n: d.casa.recibe }, tension: { n: b.tension }, corte: { n: b.tensionCorte }, tope: { n: b.tensionTope }, celdaMax: { n: b.celdaMax }, celdaMin: { n: b.celdaMin }, celdas: b.celdas,
            temperatura: { n: b.temperatura }, temperaturaMax: { n: b.temperaturaMax }, temperaturaMin: { n: b.temperaturaMin }, salud: { n: b.soh }, ciclos: { n: b.ciclos }, cargado: { n: d.contadores.total.cargaBateria }, usado: { n: d.contadores.total.descargaBateria },
            admite: { n: di(vatios(b.limiteCarga)) }, da: b.limiteDescarga > 0 ? { n: di(vatios(b.limiteDescarga)) } : null, horas: { n: d.inversor.horas },
          }} />
          <dl className="datos"><Dato nombre="Ahora">{bateriaAhora(d)}</Dato><Dato nombre="Para cortes de red">{b.reserva}%</Dato></dl>
          <div className="losas">{ORDEN_ACHAQUES.map((a) => <LosaBateria key={a} a={a} d={d} mandar={mandar} />)}{falla('bms_sin_comunicacion')}</div>
        </div>
      </Hoja>
    )
  }
  if (pieza === 'calle') {
    const r = d.red, h = d.contadores.hoy
    return (
      <Hoja titulo="Red eléctrica" alCerrar={alCerrar}>
        <div className="cuerpo">
          <Retrato m={m} pieza="medidor" vista="frontal" capas={capasMedidor(!r.presente)} encima={<Marca v={r.tension.toFixed(0)} sentido={r.potencia > 5 ? 1 : r.potencia < -5 ? -1 : 0} corta={!r.presente} />} alto={290} llamadas={[
            { ancla: [0.2, 0.75], lado: 'izq', nombre: 'Línea 1', valor: r.presente ? `${r.l1.toFixed(0)} V` : '0 V' }, { ancla: [0.3, 0.77], lado: 'izq', nombre: 'Línea 2', valor: r.presente ? `${r.l2.toFixed(0)} V` : '0 V' },
            { ancla: [0.5, 0.33], lado: 'der', nombre: 'Importado hoy', valor: di(energia(h.importada)) }, { ancla: [0.5, 0.33], lado: 'der', nombre: 'Exportado hoy', valor: di(energia(h.exportada)) },
            { ancla: [0.24, 0.278], lado: 'izq', nombre: 'Frecuencia', valor: r.presente ? `${r.frecuencia.toFixed(2)} Hz` : '0 Hz' }, { ancla: 'pinza', lado: 'der', nombre: 'Ahora', valor: r.presente ? di(vatios(r.potencia)) : 'Sin red', vivo: Math.abs(r.potencia) > 50 },
          ]} />
          {r.apagones.length ? <ol className="apagones" aria-label="Últimos cortes de red">{r.apagones.slice(0, 4).map((a) => { const min = Math.round((Date.parse(a.hasta ?? d.hora) - Date.parse(a.desde)) / 60_000); return <li key={a.desde}><small>{new Date(a.desde).toLocaleDateString('es-DO', { timeZone: d.lugar.zonaHoraria, day: 'numeric', month: 'short' })}</small><span><i style={{ width: `${Math.min(100, 6 + min / 3)}%` }} data-sigue={!a.hasta || undefined} /></span><b>{hora(a.desde)}</b><small>{min < 90 ? `${min} min` : `${(min / 60).toFixed(1)} h`}</small></li> })}</ol> : null}
          <div className="losas"><Losa n="sinLuz" nombre="Sin red" si={!r.presente} tono="mal" alCambiar={(si) => mandar({ redPresente: !si })} /></div>
        </div>
      </Hoja>
    )
  }
  if (pieza === 'casa') {
    const h = d.contadores.hoy, c = corrientesDe(d), filas = ([['Los paneles', h.pv, 'sol'], ['Consumo', h.carga, 'casa'], ['Importado', h.importada, 'calle'], ['Exportado', h.exportada, 'calle'], ['Cargó la batería', h.cargaBateria, 'bateria'], ['Dio la batería', h.descargaBateria, 'bateria']] as const).filter(([, x], i) => i < 2 || x > 0.05), tope = Math.max(0.1, ...filas.map(([, x]) => x))
    return (
      <Hoja titulo={<>Consumo<small>{di(vatios(d.casa.recibe))}</small></>} alCerrar={alCerrar}>
        <div className="cuerpo">
          <Mezclado m={c.casa.w > 5 ? c.casa.mezcla : [0, 0, 0]} />
          <div className="barras">{filas.map(([k, x, de]) => <div key={k}><span>{k}</span><b>{di(energia(x))}</b><i data-de={de} style={{ width: `${(x / tope) * 100}%` }} /></div>)}</div>
        </div>
      </Hoja>
    )
  }
  if (pieza === 'link') return <FichaLink d={d} m={m} cinta={cinta} mandar={mandar} preguntar={preguntar} alCable={alCable} alCerrar={alCerrar} />

  const k = Number(pieza.replace('string', '')), s = d.strings[k], panel = q.paneles[k]
  if (!s || !panel) return null
  const le = d.sol.directaNormal > 20 ? Math.min(1, s.directa / d.sol.directaNormal) : 0
  return (
    <Hoja titulo={<>{panel.marca}<small>{panel.nombre}</small></>} alCerrar={alCerrar}>
      <div className="cuerpo">
        <Retrato m={m} pieza={piezaDe(m, panel)} llamadas={[
          { ancla: 'celdas', lado: 'der', nombre: 'Celda', valor: `${s.celda.toFixed(0)} °C` }, { ancla: 'paneles', lado: 'izq', nombre: `${Math.round(s.potenciaPico / s.paneles)} W`, valor: `×${s.paneles}` },
          { ancla: 'conexion', lado: 'izq', nombre: `${s.tension.toFixed(0)} V`, valor: `${s.corriente.toFixed(1)} A`, vivo: s.potencia > 50 }, { ancla: 'marco', lado: 'der', nombre: rumbo(s.azimut), valor: <Rosa azimut={s.azimut} sol={d.sol} luz={le} tamano={34} /> },
        ]} />
        {s.ideal > 5 ? <Cascada de={{ nombre: 'Con esta luz', w: s.ideal, texto: di(vatios(s.ideal)) }} pasos={s.perdidas.filter((p) => Math.abs(p.w) >= Math.max(5, s.ideal * 0.004)).map((p) => ({ nombre: p.motivo === 'temperatura' && p.w < 0 ? 'Panel fresco' : p.motivo === 'sin_destino' ? sinDestino(d) : PERDIDAS[p.motivo], w: p.w, texto: kw(p.w) }))} a={{ nombre: 'Dan', w: s.potencia, texto: di(vatios(s.potencia)) }} /> : null}
        {k === 0 || k === d.strings.length - 1 ? <div className="losas">{k === 0 ? falla('panel_sucio') : null}{k === d.strings.length - 1 ? falla('string_caido') : null}</div> : null}
      </div>
    </Hoja>
  )
}

function FichaLink({ d, m, cinta, mandar, preguntar, alCable, alCerrar }: Omit<Props, 'pieza'>) {
  const { link: l, internet: r, radio: rd } = d, porRadio = !!rd?.activa, p = porRadio ? null : d.puerto, luz = luzLink(l), z = l as (typeof l & Pick<Vista, 'enlace' | 'maquina'>) | null, e = l?.equipo
  return (
    <Hoja titulo={<>Electsun Link<small>{dichoLink(d)}</small></>} cabecera={<Simulada dicho="Simulado" />} alCerrar={alCerrar}>
      <div className="cuerpo">
        {rd ? <Grupo nombre="Cómo se lee" opciones={[{ valor: 'cable', texto: <><Signo n="cable" t={18} />Cable</>, voz: 'Cable' }, { valor: 'bluetooth', texto: <><Signo n="bluetooth" t={18} />Bluetooth</>, voz: 'Bluetooth' }]} valor={porRadio ? 'bluetooth' : 'cable'} alElegir={(v) => mandar({ radio: { activa: v === 'bluetooth' } })} clase="con-signo" /> : null}
        {z?.enlace ? <Senal e={z.enlace} ahora={Date.now()} /> : null}
        <PulsoLink enlace={z?.enlace} cinta={cinta} voz={porRadio ? 'Ver el Bluetooth' : 'Ver el cable'} alAbrir={alCable} />
        {!l && !d.lector ? <Boton n="oir" alTocar={() => preguntar(true)}>Leer desde aquí</Boton> : !l ? <Boton n="pausa" clase="tono" alTocar={() => preguntar(false)}>Dejar de leer</Boton> : null}
        {rd && porRadio ? (
          <section className="ajustes" aria-label="El Bluetooth">
            <Barra nombre="Señal del Bluetooth" valor={rd.senal} min={rd.peor} max={rd.mejor} voz={`menos ${-rd.senal} decibelios, ${calidad('bluetooth', rd.senal).dicho.toLowerCase()}`} antes="Señal" despues={`−${-rd.senal} dBm`} alCambiar={(senal) => mandar({ radio: { senal } })} />
            <Boton n="suelta" clase="tono" disabled={!rd.conectada} alTocar={() => mandar({ radio: { cortar: true } })}>Cortar la conexión</Boton>
          </section>
        ) : null}
        {p ? (
          <section className="ajustes" aria-label="El cable">
            <div className="ajuste"><span>Velocidad</span>{p.velocidades.length > 1 ? <Grupo nombre="Velocidad del cable" opciones={p.velocidades.map((b) => ({ valor: b, texto: String(b) }))} valor={p.baudios} alElegir={(baudios) => mandar({ cable: { baudios } })} clase="bajo" /> : <b>{p.baudios}</b>}</div>
            <div className="ajuste"><span>Dirección</span><span className="contador"><Boton n="menos" etiqueta="Dirección anterior" clase="chico" disabled={p.idModbus <= 1} alTocar={() => mandar({ cable: { id: p.idModbus - 1 } })} /><b aria-live="polite">{p.idModbus}</b><Boton n="mas" etiqueta="Dirección siguiente" clase="chico" disabled={p.idModbus >= 247} alTocar={() => mandar({ cable: { id: p.idModbus + 1 } })} /></span></div>
            <Barra nombre="Ruido en el cable" valor={Math.round(p.ruido * 100)} max={50} antes="Ruido" despues={`${Math.round(p.ruido * 100)}%`} alCambiar={(n) => mandar({ cable: { ruido: n / 100 } })} />
            <Barra nombre="Respuestas perdidas" valor={Math.round(p.perdidas * 100)} max={50} antes="Pérdidas" despues={`${Math.round(p.perdidas * 100)}%`} alCambiar={(n) => mandar({ cable: { perdidas: n / 100 } })} />
            <div className="losas"><Losa n="sueltoCable" nombre="Cable desconectado" si={p.suelto} tono="mal" alCambiar={(suelto) => mandar({ cable: { suelto } })} />{r ? <Losa n="sinInternet" nombre="Sin internet" si={r.cortado} tono="mal" alCambiar={(si) => mandar({ internet: !si })} /> : null}</div>
          </section>
        ) : null}
        <dl className="datos">
          {e ? <><Dato nombre="Reconocido">{e.marca} {e.modelo}</Dato><Dato nombre="Perfil">{e.perfil}</Dato></> : <Dato nombre="Perfil">{d.perfil}</Dato>}
          {l?.ultima ? <Dato nombre="Última lectura">{haceTanto(l.ultima.ts)}</Dato> : null}
          {l ? <DatoRitmo pedido={l.ritmoS} enlace={z?.enlace} /> : p?.cuentas.vueltaMs ? <Dato nombre="Ritmo">{(p.cuentas.vueltaMs / 1000).toFixed(1)} s</Dato> : null}
          {/* Con un Link leyendo, las cuentas son las suyas: las del emulador incluyen lo que preguntó buscando y no cuadran. */}
          {z?.enlace ? null : l ? <><Dato nombre="Lecturas buenas">{l.vueltas.buenas.toLocaleString('en-US')}</Dato><Dato nombre="Sin respuesta">{l.vueltas.mudas.toLocaleString('en-US')}</Dato></> : p ? <><Dato nombre="Lecturas buenas">{p.cuentas.buenas.toLocaleString('en-US')}</Dato><Dato nombre="Perdidas">{p.cuentas.perdidas.toLocaleString('en-US')}</Dato></> : null}
          {p?.cuentas.escrituras ? <Dato nombre="Escrituras rechazadas">{p.cuentas.escrituras}</Dato> : null}
          {l && !porRadio ? <><Dato nombre="Sale por">{r ? (r.cortado ? 'Cortado' : 'Router de la casa') : 'Red de esta máquina'}</Dato><Dato nombre="Servidor">{l.servidor.conectado ? 'Conectado' : 'Sin conexión'}</Dato><Dato nombre="En cola">{l.servidor.enCola}</Dato><Dato nombre="Versión">{l.version}</Dato></> : null}
          {p ? <Dato nombre="Puerto">{p.ruta.split('/').slice(-2).join('/')}</Dato> : null}
          {z?.enlace ? <DatosEnlace e={z.enlace} /> : null}
        </dl>
        {z?.maquina ? <LaMaquina m={z.maquina} simulado /> : null}
        <Concepto m={m} luz={luz} usa={z?.enlace ? { via: z.enlace.via, internet: z.maquina?.red?.via ?? null, enchufado: z.maquina?.bateria?.enchufada ?? null } : null} />
      </div>
    </Hoja>
  )
}
