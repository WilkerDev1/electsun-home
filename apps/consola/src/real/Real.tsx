import type { Perfil } from '@electsun/contratos'
import { esOscura } from '@electsun/tokens'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Cielo } from '@/cielo/Cielo'
import { situar } from '@/situacion'
import { EDIFICIOS } from '@/escena/catalogo'
import { flujosDe } from '@/escena/flujos'
import { energia, fechaCorta, fechaLarga, horaDe, porciento } from '@/formato'
import { SANTO_DOMINGO } from '@/sol'
import { useReducedMotion } from '../base/animado'
import { useReloj } from '../base/reloj'
import { dormido, type Cinta } from '../bus/cinta'
import { Instrumento } from '../bus/Instrumento'
import { Astro } from '../cielo/Mando'
import { copiar, REAL, useDiaReal, useReal, type Lugares, type Vista } from '../datos'
import { paraLaFrase } from '../equipos/BateriaPorDentro'
import type { Manifiesto } from '../equipos/Equipo'
import { FASES, gravedadDe, luzDe, luzLink, TONO_LUZ, type LuzLink } from '../equipos/estado'
import { esEstado } from '../estado'
import { hace, haceTanto, vatios } from '../palabras'
import { Elegir } from '../planta/Elegir'
import { Paisaje, useCielo } from '../planta/Heroe'
import { PanelCable, useSitioCable } from '../planta/PanelCable'
import { etapaDe, repartir, useApartado, useMedidas } from '../planta/Planta'
import { RelojEmulado } from '../reloj'
import { planoSala, type PlanoSala } from '../sala/plano'
import { Latidos } from '../bus/Latidos'
import type { Pieza } from '../sala/Sala'
import { Hoja } from '../ui/Hoja'
import { Cifra, DeVerdad } from '../ui/piezas'
import { Signo } from '../ui/Signo'
import { Banco, Dial, type Paso } from './Banco'
import { DiaLeido, Totales } from './Dia'
import { FichaReal } from './FichasReal'
import { entradas, hoyDe, leer, paciencia, probadas, ratos, usada } from './leido'
import { SalaReal } from './SalaReal'

const TITULO: Record<Paso, string> = {
  sin_link: 'El Link está apagado', arrancando: 'Arrancando', sin_adaptador: 'Falta el adaptador', oyendo: 'Oyendo el cable', cable_ocupado: 'Cable ocupado', buscando: 'Buscando el inversor',
  leyendo: 'Leyendo', no_contesta: 'Sin respuesta', dormido: 'En reposo hasta que salga el sol', desconocido: 'Equipo no reconocido',
}
/** Por Bluetooth no hay cable que oír ni adaptador que enchufar. */
const POR_RADIO: Partial<Record<Paso, string>> = { sin_adaptador: 'El Bluetooth está apagado', oyendo: 'Buscando el inversor', no_contesta: 'El inversor no responde' }
const ORDEN = 'pnpm run link --origen real'

/** La hora de verdad: al volver de segundo plano se pone otra vez, que el teléfono para sus relojes. */
function useAhora() {
  const [d, poner] = useState(() => ({ nombre: REAL, lugar: SANTO_DOMINGO as never, hora: new Date().toISOString(), velocidad: 1, pausado: false }))
  useEffect(() => { const f = () => { if (!document.hidden) poner((a) => ({ ...a, hora: new Date().toISOString() })) }, t = setInterval(f, 60_000); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) } }, [])
  return d
}
const NADA = () => {}
interface Fuera { lugares: Lugares; m: Manifiesto | null; alIr: (planta: string, combinacion?: string) => void }

export function Real(x: Fuera) {
  const real = useReal(true), hora = useAhora()
  return <RelojEmulado detalle={hora} alMover={NADA}><Dentro {...x} {...real} /></RelojEmulado>
}

/** De cuándo es lo que se ve. El aro se llena hasta la siguiente lectura; si no llega, se pone ámbar. */
const Edad = ({ iso, ahora, ritmoS, mudo, largo = false }: { largo?: boolean; iso: string; ahora: number; ritmoS: number; mudo: boolean }) => (
  <span className="edad-viva" data-mudo={mudo || undefined} aria-label={`Leído ${hace(iso, ahora)}`}>
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden><circle cx="10" cy="10" r="7.5" pathLength="1" className="via" /><circle key={iso} cx="10" cy="10" r="7.5" pathLength="1" className="va" style={{ strokeDashoffset: 1 - Math.min(1, Math.max(0, ahora - Date.parse(iso)) / (ritmoS * 1000)) }} /></svg>
    {mudo && largo ? `Última lectura, ${hace(iso, ahora)}` : hace(iso, ahora)}
  </span>
)

function Dentro({ lugares, m, alIr, vista, cinta, perfil, cortada }: Fuera & { vista: Vista | null | undefined; cinta: Cinta; perfil: Perfil | null; cortada: boolean }) {
  const medidas = useMedidas(), sitio = useSitioCable(), quieto = useReducedMotion(), { jornada, lugar, minuto, fase: luzDia } = useReloj()
  const [pieza, abrirPieza] = useState<Pieza | null>(null), [bus, abrirBus] = useState(false), [eligiendo, elegir] = useState(false), [copiada, avisar] = useState(false)
  const v = vista ?? null, paso: Paso = v?.fase ?? 'sin_link', noche = esOscura(luzDia), suyo = lugares.real, escena = suyo?.escena ?? 'casa'

  // La edad de las cosas se cuenta con la hora del Link: la del teléfono puede ir a otra.
  const desfase = useRef(0), [, tic] = useState(0)
  useMemo(() => { if (v) desfase.current = Date.now() - Date.parse(v.ts) }, [v])
  useEffect(() => { const t = setInterval(() => tic((n) => n + 1), 1000); return () => clearInterval(t) }, [])
  // Si el Link se apaga, lo último que dijo sigue a la vista, con su hora y apagado.
  const previa = useRef<Vista | null>(null)
  if (v) previa.current = v
  const u = v ?? previa.current, ahora = Date.now() - desfase.current, l = useMemo(() => leer(u, perfil, ahora), [u, perfil, Math.floor(ahora / 1000)]) // eslint-disable-line react/exhaustive-deps
  const ultima = u?.ultima?.ts ?? (l.todos.length ? new Date(Math.max(...l.todos.map((d) => d.ts))).toISOString() : null), ritmoS = u?.ritmoS ?? 5, mudo = !!ultima && (!v || ahora - Date.parse(ultima) > paciencia(ritmoS)), hay = l.todos.length > 0
  const radio = v?.enlace?.via === 'bluetooth' || v?.adaptador?.ruta === 'bluetooth'

  // Mientras vuelve a conectar, el Link no dice de quién son los valores que guarda: se recuerda aquí.
  const ultimo = useRef<Vista['equipo']>(null)
  if (v?.equipo) ultimo.current = v.equipo
  else if (v && !Object.keys(v.valores).length) ultimo.current = null
  const equipo = v?.equipo ?? ultimo.current, conPerfil = equipo?.perfil ?? null
  const hayBateria = perfil ? perfil.registros.some((r) => r.clave === 'bateria.soc') : conPerfil ? l.de('bateria.soc') !== null : true
  const foto = !conPerfil || !m ? null : m.piezas[conPerfil] ? conPerfil : Object.entries(m.piezas).find(([, p]) => p.variante && equipo?.marca && p.variante.marca.toLowerCase().startsWith(equipo.marca.toLowerCase()))?.[0] ?? (hayBateria ? 'inversor-hibrido' : 'inversor-red')
  // Sin estado leído se supone que marcha: la luz se apaga con lo demás cuando no hay lecturas. Quedarse sin calle no es una falla suya.
  const estado = l.de('inversor.estado'), dice = { estado: esEstado(estado?.valor) ? estado.valor : 'en_red' as const, avisos: (v?.avisos ?? []).map((a) => (a.codigo === 'red.sin_red' ? { ...a, gravedad: 'aviso', clase: 'red' } : a)) }, luz = luzDe(m, foto, dice), marca = gravedadDe(dice), lucecita: LuzLink = luzLink(v)

  const usadas = useRef<{ de: string | null; k: Set<number> }>({ de: null, k: new Set() })
  if (usadas.current.de !== conPerfil) usadas.current = { de: conPerfil, k: new Set() }
  for (let k = 1; k <= 8; k++) if (usada(l, k)) usadas.current.k.add(k)
  const dia = useDiaReal(ultima ?? undefined)
  for (const k of dia?.entradas ?? []) usadas.current.k.add(k)
  const e = entradas(l, usadas.current.k), cuantas = Math.min(4, Math.max(1, e.length))

  const esAncho = medidas.ancho >= 900 && medidas.escala <= 1.4 && medidas.alto >= 520, lado = esAncho && bus && sitio.donde === 'lado' ? sitio.ancho : 0, abajo = esAncho && bus && sitio.donde === 'bajo' ? sitio.alto : 0
  const r = useMemo(() => repartir({ ...medidas, ancho: medidas.ancho - lado, alto: esAncho ? Math.max(520, medidas.alto - abajo) : medidas.alto }), [medidas, esAncho, lado, abajo]), ancha = r.forma === 'ancho', k = medidas.escala, alto = Math.max(ancha ? 520 : 0, medidas.alto - abajo)
  const bajita = r.forma === 'movil' && medidas.alto < 520, apartado = useApartado(bajita)
  const plano = useMemo<PlanoSala>(() => {
    const p = planoSala({ ancho: r.anchoSala, alto: r.libreSala, strings: cuantas, bateria: hayBateria, aparatos: ancha ? 1 : 0, tactil: medidas.tactil, escala: k })
    if (!ancha) return p
    // A la derecha no hay aparatos que enseñar, porque no se leen: van la casa y lo de hoy.
    const x = Math.max(p.tablero.x + 44, p.calle.x + p.calle.ancho + 20), h = Math.min(p.inversor.alto, 122 * k), ancho = Math.max(180, r.anchoSala - x - (r.anchoSala >= 1100 ? 40 : 20))
    return { ...p, cuchilla: null, aparatos: [{ x, y: p.tablero.y - h / 2, ancho, alto: h }, { x, y: p.calle.y, ancho, alto: p.calle.alto }] }
  }, [r, cuantas, hayBateria, ancha, medidas.tactil, k])

  // ── El día y el cielo ──
  const puntos = useMemo(() => ratos(dia, l, jornada), [dia, u, mudo, jornada]), enElCielo = useMemo(() => puntos.map((q) => ({ t: q.t, pv: null, carga: null, soc: q.soc })), [puntos]), hoy = hoyDe(l, lugar.zonaHoraria, hayBateria) // eslint-disable-line react/exhaustive-deps
  const ya = (clave: string) => { const d = l.de(clave); return d && !d.viejo && !mudo && typeof d.valor === 'number' ? d.valor : null }
  const pv = ya('pv.potencia'), carga = ya('carga.potencia'), red = ya('red.potencia'), bateria = ya('bateria.potencia'), soc = ya('bateria.soc'), volt = ya('red.tension') ?? ya('red.1.tension'), sinLuz = volt !== null && volt < 50
  const mayor = Math.max(3000, (dia?.mayor ?? 0) * 1.05, pv ?? 0), etapa = useMemo(() => etapaDe(r, alto, plano.alto, k), [r, alto, plano.alto, k]), cielo = useCielo({ escena, kwp: 1, puntos: enElCielo }, etapa) // el sol va a su hora; lo que dan los paneles lo dice la curva
  const tipo = hayBateria ? 'hibrido' as const : 'inyeccion' as const, ed = EDIFICIOS[escena]
  // Cuánto le cabe a la batería y hasta dónde baja no se leen: sin los dos datos del `.env`, no se dice cuánto durará.
  const salud = l.n('bateria.soh') ?? 100, guarda = paraLaFrase(soc, suyo?.bateriaKwh ? (suyo.bateriaKwh * salud) / 100 : null, suyo?.bateriaReserva ?? null)
  const sit = situar({ pv, carga, red, bateria, soc: guarda.soc }, { tipo, sinLuz, bateriaKwh: hayBateria ? guarda.bateriaKwh : 0, nube: null, minuto, escena, falla: estado?.valor === 'falla' })

  // Sin una sola lectura no hay casa que dibujar: se ve qué está haciendo el Link.
  const H = etapa.alto, W = etapa.ancho, x0 = etapa.dos ? etapa.x : 0, pisa = H - (ancha ? 54 : r.forma === 'acostado' ? 176 : 112), sitioBanco = { x: x0, ancho: W - x0, alto: pisa - (ancha ? 40 : 62), suelo: pisa }
  const dial = useMemo(() => (v && !radio && (paso === 'buscando' || paso === 'no_contesta') ? probadas(cinta.lista, paso === 'buscando' ? Date.parse(v.desde) : Date.parse(v.desde) - 40_000) : []), [v, radio, paso, cinta])
  const lee = paso === 'leyendo' && hay, titulo = vista === undefined ? '' : lee ? (mudo ? 'Sin lecturas nuevas' : sit.fraseCampo) : (radio && POR_RADIO[paso]) || TITULO[paso]

  // Al bajar, la barra de arriba recuerda de quién es todo esto y de cuándo.
  const heroe = useRef<HTMLDivElement>(null), delDia = useRef<HTMLElement>(null), [ido, irse] = useState(false)
  useEffect(() => { const o = new IntersectionObserver((avisos) => irse(!avisos.at(-1)!.isIntersecting), { rootMargin: '-64px 0px 0px' }); if (heroe.current) o.observe(heroe.current); return () => o.disconnect() }, [])
  const suave = quieto ? 'auto' as const : 'smooth' as const

  const abrir = useCallback((p: Pieza) => abrirPieza((a) => (a === p ? null : p)), []), cable = () => { abrirPieza(null); abrirBus((b) => !b) }, hilo = radio ? 'Bluetooth' : 'Cable', nombre = suyo?.nombre ?? 'Inversor real'
  const punto = <i className="punto" style={{ background: mudo ? 'var(--calle)' : lucecita ? TONO_LUZ[lucecita] : 'var(--calle)' }} data-late={(paso === 'leyendo' && !mudo) || lucecita === 'luz-vinculando' || undefined} />
  const ficha = <button type="button" className="sitio" onClick={() => { abrirPieza(null); elegir(true) }} aria-label={`${nombre}, de verdad${equipo?.marca ? `, ${equipo.marca}` : ''}. Cambiar de planta`}>{punto}<span><b>{nombre}</b><small>{equipo?.marca ?? 'Sin reconocer'}</small></span><DeVerdad /><Signo n="abajo" t={16} /></button>
  const edad = ultima && hay ? <Edad iso={ultima} ahora={ahora} ritmoS={ritmoS} mudo={mudo} largo={!ancha} /> : null, desde = v && !hay ? haceTanto(v.desde, ahora) : null
  const orden = paso === 'sin_link' && vista === null ? <button type="button" className="orden" onClick={() => void copiar(ORDEN).then((si) => { avisar(si); setTimeout(() => avisar(false), 1600) })}><code>{ORDEN}</code><Signo n={copiada ? 'listo' : 'copiar'} t={18} /></button> : null
  const nadie = <div className="nadie"><Signo n={cinta.lista[0] && dormido(cinta.lista[0]) ? 'dormido' : radio ? 'bluetooth' : 'oir'} t={34} /><b>{lee ? 'Esperando la siguiente lectura' : titulo}</b></div>
  const instrumento = (formas: 'pila' | 'columnas') => <Instrumento cinta={cinta} perfil={perfil} real formas={formas} nadie={nadie} />
  // La curva cabe junto a las palabras si el cielo es alto; si no, va en la ficha de la casa.
  const altoCurva = Math.min(170, H - (sit.fraseCampo.length > 24 ? 392 : 356)), conCurva = ancha && altoCurva >= 64, curva = (h: number) => <DiaLeido p={puntos} jornada={jornada} alto={h} />
  const p = { mudo, v, l, e, m, cinta, luz, luzLink: lucecita, hoy, radio }, capacidad = suyo?.bateriaKwh ?? null
  return (
    <main className="consola" data-forma={r.forma} data-real data-bajita={bajita || undefined} data-apartado={apartado || undefined} data-mudo={mudo || undefined} data-cortada={cortada || undefined} style={{ '--lado': `${lado}px`, '--abajo': `${abajo}px`, '--heroe': `${r.heroe}px` } as CSSProperties}>
      <div ref={heroe} className="escenario">
        <section className="heroe" aria-label={hay ? 'La casa, en dibujo' : 'El Link y el inversor'} data-funde={(hay && !etapa.dos) || undefined} style={{ height: H }}>
          {/* Es un dibujo, no su casa: no se acerca a unos equipos que no son los suyos. */}
          {hay ? <Paisaje e={etapa} cielo={cielo} escena={escena} tipo={tipo} flujos={mudo ? null : flujosDe({ pv, carga, red, bateria }, tipo)} luces={!(sinLuz && carga !== null && carga < 1)} nubes={0} foco={null} sol={pv === null ? null : vatios(pv)} luna={soc === null ? null : porciento(soc)} apagada={mudo} sinArco etiqueta={`Dibujo: ${ed.nombre.toLowerCase()} con paneles${hayBateria ? ' y batería' : ''}`} /> : (
            <>
              <Cielo ancho={W} alto={H} horizonte={pisa - 20} astros={cielo.astros as never} nubes={0} />
              <Astro astros={cielo.astros} tamano={etapa.sol} />
              {vista === undefined ? null : <Banco radio={radio} fase={paso} m={m} pieza={foto} luz={luz} luzLink={lucecita} cinta={cinta} {...sitioBanco} vieja={mudo} />}
            </>
          )}
          {ancha ? (
            <>
              <div className="palabras">
                {ficha}<h1 aria-live="polite">{titulo}</h1>
                <div className="momento"><b className="hora">{horaDe(minuto)}</b><small>{fechaLarga(jornada.dia)}</small></div>
                <div className="fila">{edad}{desde ? <span className="solo-lectura"><Signo n="reloj" t={16} />{desde}</span> : null}<span className="solo-lectura"><Signo n="mirar" t={16} />Solo lectura</span></div>
                {dial.length ? <Dial p={dial} /> : null}{orden}
                {conCurva && hay ? <section className="curva" aria-label="El día">{curva(altoCurva)}</section> : null}
              </div>
              <div className="mandos"><button type="button" className="bt boton-cable" aria-expanded={bus} aria-label={radio ? 'El Bluetooth' : 'El cable'} onClick={cable}><Signo n={radio ? 'bluetooth' : 'cable'} t={20} /><Latidos cinta={cinta} vueltas={v?.enlace?.reciente} cuantos={24} /></button></div>
            </>
          ) : (
            <>
              <div className="arriba">{ficha}<span className="reloj"><b>{horaDe(minuto)}</b><small>{fechaCorta(jornada.dia).replace(/ \d+$/, '')}</small></span></div>
              <div className="pasa" data-casa={hay || undefined}>{dial.length ? <Dial p={dial} /> : null}{orden}
                {hay && (!lee || (!mudo && sit.tono !== 'bien')) ? <p className="frase" data-tono={sit.tono === 'urgente' && !mudo ? 'urgente' : 'aviso'} aria-live="polite">{titulo}</p> : null}
                {hay ? edad : <p className="fase" aria-live="polite"><b>{titulo}</b>{desde ? <small aria-live="off">{desde}</small> : null}</p>}
              </div>
            </>
          )}
        </section>
      </div>
      <div className={ancha ? undefined : 'debajo'}>
        <SalaReal {...p} marca={marca} mayor={mayor} plano={plano} astros={cielo.astros} pieza={foto} hayBateria={hayBateria} abierta={pieza} alAbrir={abrir} />
        {ancha || !hay && !puntos.length ? null : <section ref={delDia} className="hoy-movil" aria-labelledby="hoy"><h2 id="hoy">Hoy</h2><Totales h={hoy} hayBateria={hayBateria} />{curva(150)}</section>}
      </div>
      {ancha ? null : (
        <>
          <button type="button" className="barra-chica" data-si={(ido && r.forma === 'movil') || undefined} tabIndex={ido ? 0 : -1} aria-hidden={!ido} aria-label="Volver arriba" onClick={() => scrollTo({ top: 0, behavior: suave })}>
            <span className="donde"><DeVerdad />{ultima ? <small>{hace(ultima, ahora)}</small> : null}</span>
            {([['sol', 'sol', pv === null ? null : vatios(pv)], ['casa', 'casa', carga === null ? null : vatios(carga)], ['bateria', 'bateria', soc === null ? null : porciento(soc)]] as const).map(([de, n, c]) => (c ? <span key={de} data-de={de}><Signo n={n} t={16} /><Cifra c={c} /></span> : null))}
          </button>
          <nav className="muelle" aria-label="Más">
            {hay || puntos.length ? <button type="button" className="al-dia" aria-label={`Hoy${hoy.producido ? `: ${energia(Number(hoy.producido.valor)).valor} kilovatios hora` : ''}`} onClick={() => delDia.current?.scrollIntoView({ behavior: suave, block: 'start' })}><Signo n="energia" t={22} /><b>{hoy.producido ? <>{energia(Number(hoy.producido.valor)).valor}<i>kWh</i></> : 'Hoy'}</b></button> : null}
            <button type="button" className="al-cable" aria-label={radio ? 'El Bluetooth' : 'El cable'} onClick={cable}><Signo n={radio ? 'bluetooth' : 'cable'} t={24} /><Latidos cinta={cinta} vueltas={v?.enlace?.reciente} cuantos={hay ? 14 : 28} /><b>{!v ? 'Apagado' : lee && mudo ? 'Sin lecturas' : FASES[v.fase]}</b></button>
          </nav>
        </>
      )}
      {pieza ? <FichaReal key={pieza} {...p} capacidad={capacidad} reserva={suyo?.bateriaReserva ?? null} perfil={perfil} pieza={pieza} foto={foto} curva={ancha && !conCurva ? curva(140) : null} alCable={() => { abrirPieza(null); abrirBus(true) }} alCerrar={() => abrirPieza(null)} /> : null}
      {bus ? ancha ? <PanelCable titulo={hilo} sitio={sitio} alCerrar={() => abrirBus(false)}>{instrumento(sitio.donde === 'lado' ? 'pila' : 'columnas')}</PanelCable>
        : <Hoja titulo={<>{hilo}<small>{equipo?.modelo ?? equipo?.marca ?? TITULO[paso]}</small></>} cabecera={<DeVerdad />} clase="cable" entera alCerrar={() => abrirBus(false)}>{instrumento(r.forma === 'acostado' ? 'columnas' : 'pila')}</Hoja> : null}
      {eligiendo ? <Elegir lugares={lugares} planta={REAL} combinacion={null} cambiandoA={null} noche={noche} m={m} alElegir={alIr} alCerrar={() => elegir(false)} /> : null}
      {cortada ? <div className="aviso" role="status"><Signo n="aviso" t={18} />Sin conexión con el emulador</div> : null}
    </main>
  )
}
