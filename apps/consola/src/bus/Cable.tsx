import { useEffect, useMemo, useRef, useState } from 'react'
import { useReducedMotion } from 'react-native-reanimated'
import { Boton, Icono, Texto } from '@/ui/base'
import { mayuscula } from '@/formato'
import type { Detalle } from '../datos'
import type { Cinta, Intercambio } from './cinta'
import { preguntaDe, respuestaDe, valorDe } from './palabras'
import { bytes, hex, luxDe, PARTES, partesDe, type Lectura, type Parte, type Trozo } from './trama'

/** El cable de verdad: una luz por cada trama que pasa, hacia el inversor o de vuelta. */
function Hilo({ ultimo }: { ultimo: Intercambio | undefined }) {
  const caja = useRef<HTMLDivElement>(null), quieto = useReducedMotion(), n = ultimo?.n, hay = !!ultimo?.responde
  useEffect(() => {
    if (!n || quieto || document.hidden || !caja.current) return
    const el = document.createElement('i')
    el.dataset.vuelve = String(hay)
    caja.current.append(el)
    const ancho = caja.current.clientWidth, a = el.animate([{ transform: `translateX(${hay ? ancho : -70}px)` }, { transform: `translateX(${hay ? -70 : ancho}px)` }], { duration: Math.max(420, ancho * 0.55), easing: 'cubic-bezier(.4,0,.3,1)' })
    a.onfinish = () => el.remove()
    return () => { if (a.playState !== 'running') el.remove() }
  }, [n, hay, quieto])
  return <div ref={caja} className="hilo" aria-hidden />
}

/** Hace cuánto pasó una trama, contado desde la última: la hora del reloj de pared se confundiría con la de la planta. */
const haceTanto = (iso: string, ahora: string) => { const s = Math.round((Date.parse(ahora) - Date.parse(iso)) / 1000); return s < 1 ? 'ahora' : s < 90 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min` }

/** Los bytes tal cual, con cada parte de la trama en su tono. Señalar un registro enciende los suyos, y al revés. */
function Bytes({ titulo, trama, trozos, vivo, alSenalar }: { titulo: string; trama: string; trozos: Trozo[]; vivo: readonly [number, number] | null; alSenalar?: (i: number | null) => void }) {
  const parte = (i: number): Parte => trozos.find((t) => i >= t.desde && i < t.hasta)?.parte ?? 'datos'
  return (
    <div className="bytes" onPointerLeave={() => alSenalar?.(null)}>
      <Texto tipo="minima" color="tinta2">{titulo}</Texto>
      <code>{bytes(trama).map((b, i) => <span key={i} data-parte={parte(i)} data-vivo={(vivo && i >= vivo[0] && i < vivo[1]) || undefined} title={PARTES[parte(i)]} onPointerEnter={() => alSenalar?.(i)}>{hex(b)}</span>)}</code>
    </div>
  )
}

function Registros({ lecturas, cambios, elegida, alElegir }: { lecturas: readonly Lectura[]; cambios: ReadonlySet<string>; elegida: string | null; alElegir: (c: string | null) => void }) {
  return (
    <table className="registros">
      <thead><tr><th scope="col"><Texto tipo="minima" color="tinta2">Registro</Texto></th><th scope="col"><Texto tipo="minima" color="tinta2">Qué es</Texto></th><th scope="col"><Texto tipo="minima" color="tinta2">Vale</Texto></th></tr></thead>
      <tbody>
        {lecturas.map((l) => (
          <tr key={l.clave} data-clave={l.clave} data-vivo={elegida === l.clave || undefined} data-cambio={cambios.has(l.clave) || undefined} data-mal={(/^(alarma|falla)\./.test(l.clave) && l.significa.length > 0) || undefined} onPointerEnter={() => alElegir(l.clave)} onPointerLeave={() => alElegir(null)} onClick={() => alElegir(l.clave)}>
            <td><Texto tipo="minima" color="tinta2" tabular>{String(l.direccion)}</Texto></td>
            <td><Texto tipo="nota">{l.nombre}</Texto></td>
            <td><Texto tipo="nota" tabular color={l.valor === null ? 'tinta2' : 'tinta'}>{valorDe(l)}</Texto></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** El mismo registro del estado, con el texto del fabricante: se cuenta al señalarlo, no como si fuera otro estado. */
const APODO = 'crudo.inversor.estadoDetalle'
/** De la cuenta en bruto al valor: «0x1F3A son 7994, de 0.1 en 0.1 V». */
function Cuenta({ l, apodo }: { l: Lectura; apodo?: string | undefined }) {
  const c = l.crudo
  return <Texto tipo="minima" color="tinta2">{`${l.nombre}${apodo ? `: el fabricante lo llama «${apodo}»` : ''}. ${c === null ? 'Texto, dos letras por registro.' : `En el cable, ${hex(c < 0 ? c + (l.hasta - l.desde > 2 ? 2 ** 32 : 65536) : c, (l.hasta - l.desde) * 2)}: ${c}${l.escala !== 1 ? ` de ${Math.abs(l.escala)} en ${Math.abs(l.escala)}${l.unidad ? ` ${l.unidad}` : ''}` : ''}.`} ${l.confianza === 'equipo_real' ? 'Comprobado con un equipo real.' : 'Según la documentación, sin comprobar con un equipo real.'}`}</Texto>
}

/** Abajo del todo, el cable por el que se lee el inversor. Cerrado cuenta lo último; abierto, cada trama con sus bytes. */
export function Cable({ d, cinta, abierto, alAbrir, preguntar }: { d: Detalle; cinta: Cinta; abierto: boolean; alAbrir: (si: boolean) => void; preguntar: (si: boolean) => void }) {
  const [fijo, fijar] = useState<{ bloque: string; n: number | null } | null>(null), [senal, senalar] = useState<string | null>(null)
  const { lista } = cinta, ultimo = lista[0]
  useEffect(() => { fijar(null); senalar(null) }, [d.nombre])
  // Al abrir se sigue la pregunta que más cuenta; el resto de la conversación queda al lado.
  const bloque = fijo?.bloque ?? lista.find((i) => i.pide.claves.includes('inversor.estado') && i.responde)?.bloque ?? lista.find((i) => i.responde)?.bloque
  const visto = (fijo?.n ? lista.find((i) => i.n === fijo.n) : undefined) ?? lista.find((i) => i.bloque === bloque && (i.responde || i.pide.nota)) ?? ultimo
  const lux = visto ? luxDe(visto.pide) : false
  const trozosP = useMemo(() => (visto ? partesDe(visto.pide, lux) : []), [visto, lux]), trozosR = useMemo(() => (visto?.responde ? partesDe(visto.responde, lux) : []), [visto, lux])
  const lectura = visto?.lecturas.find((l) => l.clave === senal), callado = !lista.length || (!d.lector && Date.now() - Date.parse(ultimo!.pide.ts) > 20_000)
  const crudoEstado = visto?.lecturas.find((l) => l.clave === APODO)?.valor, apodo = typeof crudoEstado === 'string' ? crudoEstado : undefined
  const cerrada = ultimo && (ultimo.responde || ultimo.pide.nota) ? ultimo : lista[1], dicho = cerrada ? respuestaDe(cerrada) : null

  return (
    <section className="cable" aria-label="El cable" data-abierto={abierto || undefined} onKeyDown={(e) => { if (e.key === 'Escape' && abierto) alAbrir(false) }}>
      <div className="tira">
        <span className="punta"><Icono n="monitoreo" tamano={20} color="tinta2" /></span>
        {callado && !d.lector ? <div className="nadie"><Texto tipo="nota" color="tinta2">Nadie está leyendo este inversor</Texto><Boton tono="suave" onPress={() => preguntar(true)} style={{ minHeight: 44 }}>Preguntar</Boton></div> : (
          <button type="button" className="hablado" aria-expanded={abierto} aria-label={`El cable. ${cerrada ? `${preguntaDe(cerrada)}: ${dicho!.partes.join(', ')}` : 'Escuchando'}`} onClick={() => alAbrir(!abierto)}>
            <span className="pregunta"><Texto tipo="nota">{cerrada ? `¿${preguntaDe(cerrada)}?` : 'Escuchando'}</Texto></span>
            <Hilo ultimo={ultimo} />
            <span className="respuesta" data-mal={dicho?.mal || undefined}>{dicho?.partes.map((x) => <Texto key={x} tipo="nota" tabular color={dicho.mal ? 'atencion' : 'tinta'}>{x}</Texto>)}</span>
          </button>
        )}
        <span className="punta"><Icono n="inversor" tamano={20} color="tinta2" /></span>
        <button type="button" className="abrir" aria-label={abierto ? 'Cerrar el cable' : 'Ver cada trama'} aria-expanded={abierto} onClick={() => alAbrir(!abierto)}><Icono n="abajo" tamano={18} /></button>
      </div>

      {abierto ? (
        <div className="dentro">
          <div className="conversacion">
            <ol aria-label="Lo que ha pasado por el cable">
              {lista.map((i) => {
                const r = respuestaDe(i, 2)
                return (
                  <li key={i.n}>
                    <button type="button" aria-pressed={visto?.n === i.n} onClick={() => fijar({ bloque: i.bloque, n: i.n })}>
                      <span><Texto tipo="nota">{preguntaDe(i)}</Texto><Texto tipo="minima" color="tinta2" tabular>{haceTanto(i.pide.ts, ultimo!.pide.ts)}</Texto></span>
                      <Texto tipo="minima" color={r.mal ? 'atencion' : 'tinta2'}>{r.partes.join(', ')}</Texto>
                    </button>
                  </li>
                )
              })}
              {!lista.length ? <li className="vacio"><Texto tipo="nota" color="tinta2">Todavía no ha pasado nada por el cable.</Texto></li> : null}
            </ol>
            <div className="quien">
              <Texto tipo="minima" color="tinta2">{d.lector ? 'Pregunta esta consola' : callado ? 'Nadie pregunta' : 'Pregunta un Electsun Link'}</Texto>
              {d.lector ? <Boton tono="texto" onPress={() => preguntar(false)}>Callar</Boton> : null}
            </div>
          </div>
          {visto ? (
            <div className="trama">
              <header>
                <div><Texto tipo="subtitulo">{preguntaDe(visto)}</Texto><Texto tipo="minima" color="tinta2" tabular>{visto.pide.funcion === null ? haceTanto(visto.pide.ts, ultimo!.pide.ts) : `${visto.pide.cantidad} registros desde el ${visto.pide.direccion}${visto.ms === null ? '' : `, contestó en ${visto.ms} ms`}`}</Texto></div>
                <button type="button" role="switch" aria-checked={!fijo?.n} className="envivo" onClick={() => fijar(fijo?.n ? { bloque: visto.bloque, n: null } : { bloque: visto.bloque, n: visto.n })}><i aria-hidden /><Texto tipo="nota" tabular>{fijo?.n ? mayuscula(haceTanto(visto.pide.ts, ultimo!.pide.ts)) : 'En vivo'}</Texto></button>
              </header>
              <div className="crudo">
                <Bytes titulo="Pregunta" trama={visto.pide.hex} trozos={trozosP} vivo={null} />
                {visto.responde ? <Bytes titulo="Respuesta" trama={visto.responde.hex} trozos={trozosR} vivo={lectura ? [lectura.desde, lectura.hasta] : null} alSenalar={(i) => senalar(i === null ? null : visto.lecturas.find((l) => l.clave !== APODO && i >= l.desde && i < l.hasta)?.clave ?? null)} /> : <Texto tipo="nota" color="atencion">{respuestaDe(visto).partes.join(', ')}</Texto>}
                <div className="cuenta">{lectura ? <Cuenta l={lectura} apodo={lectura.clave === 'inversor.estado' ? apodo : undefined} /> : visto.lecturas.length ? <Texto tipo="minima" color="tinta2">Señala un registro para ver sus bytes.</Texto> : null}</div>
              </div>
              {visto.lecturas.length ? <Registros lecturas={visto.lecturas.filter((l) => l.clave !== APODO)} cambios={visto.cambios} elegida={senal} alElegir={senalar} /> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
