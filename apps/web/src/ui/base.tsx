import { memo, useEffect, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react'
import { muelles } from '../../tokens'
import { trazo, type Forma } from '../formas'
import { Icono, type NombreIcono } from '../iconos'
import { quieto, useAncho, useMuelle, useVisto } from '../movimiento'
import { useForma } from './forma.ts'
import { MarcaViva } from './Marca'
import { deCuantos } from './van.ts'
import { atasco, oyeDatos, reintentar } from '../datos/app.ts'
import type { Van } from '../datos/modelo.ts'

/** Número que rueda: cada dígito es una tira que se desplaza con el muelle. `null` se ve como ausente, nunca como cero. */
/** Lo que falta para que una suma sea el total: «4 de 5» inversores. Va siempre con la cifra. */
export const Faltan = ({ van }: { van: Van | null | undefined }) => (van ? <small className="van" title={`Se leen ${deCuantos(van)} inversores`}>{deCuantos(van)}</small> : null)
export const Cifra = memo(({ v, dec = 1, u, className = '', signo, van, roza }: { /** De la red: lo que no llega a la última cifra se dice «<0.1», no cero. */ roza?: boolean; v: number | null | undefined; dec?: number; u?: string; className?: string; signo?: boolean; /** No es de todos los inversores. */ van?: Van | null }) => {
  const falta = v === null || v === undefined || Number.isNaN(v)
  const casi = !falta && !!roza && Math.abs(+v.toFixed(dec)) === 0, n = falta ? '—' : casi ? `<${(10 ** -dec).toFixed(dec)}` : Math.abs(+v.toFixed(dec)).toLocaleString('es-DO', { minimumFractionDigits: dec, maximumFractionDigits: dec }), s = !falta && signo && +v.toFixed(dec) !== 0 ? (v < 0 ? '−' : '+') : !falta && +v.toFixed(dec) < 0 ? '−' : ''
  return (
    <span className={`cifra ${className}`}>
      <span className="oculto">{falta ? 'Sin lectura' : (casi ? n.replace('<', 'Menos de ') : s + n) + (u ? ' ' + u : '')}{van ? `, ${deCuantos(van)} inversores` : ''}</span>
      <span aria-hidden style={{ display: 'inline-flex' }}>
        {falta ? <span className="ausente">—</span> : [...s + n].map((c, i, a) => /\d/.test(c)
          ? <span className="d" key={a.length - i}><i>{c}</i><span style={{ translate: `0 ${-(+c) * 10}%` }}>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => <em key={k}>{k}</em>)}</span></span>
          : <span key={a.length - i + c}>{c}</span>)}
      </span>
      {u && !falta && <span className="u" aria-hidden>{u}</span>}{van && <span aria-hidden><Faltan van={van} /></span>}
    </span>
  )
})
/** Pieza con forma del sistema y un icono. Al pulsar o pasar por encima se transforma en `a`. */
export function Insignia({ n, de = 'galleta9', a = 'circulo', t = 40, fondo = 'color-mix(in srgb, currentColor 12%, transparent)', tinta, activa, icono }: { n?: NombreIcono; de?: Forma; a?: Forma; t?: number; fondo?: string; tinta?: string; activa?: boolean; icono?: number }) {
  const [dentro, poner] = useState(false), ref = useRef<HTMLSpanElement>(null), k = useMuelle(dentro || activa ? 1 : 0, muelles.espacio.rapido)
  useEffect(() => {
    const p = ref.current?.closest('button, .toca'); if (!p) return
    const si = () => poner(true), no = () => poner(false)
    p.addEventListener('pointerenter', si); p.addEventListener('pointerleave', no); p.addEventListener('focus', si); p.addEventListener('blur', no)
    return () => { p.removeEventListener('pointerenter', si); p.removeEventListener('pointerleave', no); p.removeEventListener('focus', si); p.removeEventListener('blur', no) }
  }, [])
  return <span ref={ref} className="insignia" style={{ width: t, height: t, color: tinta }}><svg viewBox="-50 -50 100 100" aria-hidden><path d={trazo(de, a, k, 50, k * 0.4)} style={{ fill: fondo }} /></svg>{n ? <Icono n={n} t={icono ?? t * 0.54} /> : <svg width="0" height="0" />}</span>
}
export const BotonIcono = ({ n, nombre, chico, claro, className = '', t, aviso, ...r }: { n: NombreIcono; nombre: string; chico?: boolean; claro?: boolean; t?: number; aviso?: number } & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" aria-label={nombre} title={nombre} className={`ic ${chico ? 'chico' : ''} ${claro ? 'claro' : ''} ${className}`} {...r}><Icono n={n} t={t ?? (chico ? 20 : 24)} />{aviso ? <span className="cuenta">{aviso}</span> : null}</button>
)
export const Grupo = <T extends string>({ v, poner, de, nombre, bajo }: { v: T; poner: (v: T) => void; de: readonly (readonly [T, string, NombreIcono?])[]; nombre: string; bajo?: boolean }) => (
  <div className={`grupo ${bajo ? 'bajo' : ''} ${de[0]?.[2] ? 'de-iconos' : ''}`} role="group" aria-label={nombre}>{de.map(([k, t, n]) => <button type="button" key={k} aria-pressed={v === k} aria-label={n && t} title={n && t} onClick={() => poner(k)}>{n ? <Icono n={n} t={19} /> : t}</button>)}</div>
)
/** Los días en barras o seguidos. Va junto al periodo. */
export function ModoGrafica({ bajo }: { bajo?: boolean }) { const [f, poner] = useForma(); return <Grupo bajo={bajo} nombre="Cómo se ve" v={f} poner={poner} de={[['barras', 'Barras', 'grafica'], ['lineas', 'Líneas', 'curva']]} /> }
/** Lo que sobra de alto en una tarjeta, para la gráfica que va dentro. */
export function Llena({ min = 60, children }: { min?: number; children: (alto: number) => ReactNode }) { const [ref, { h }] = useAncho<HTMLDivElement>(); return <div ref={ref} className="libre"><div>{h > 8 && children(Math.max(min, Math.floor(h)))}</div></div> }
/** Entrada escalonada: aparece una vez al llegar a la pantalla. */
export function Brota({ i = 0, children, className = '', style }: { i?: number; children: ReactNode; className?: string; style?: CSSProperties }) {
  const [ref, visto] = useVisto<HTMLDivElement>()
  return <div ref={ref} className={`brota ${visto ? 'ya' : ''} ${className}`} style={{ ...style, ['--i' as string]: i }}>{children}</div>
}
/** Cambio contra otro periodo: flecha, porcentaje y con qué se compara. */
export const Cambio = ({ v, con, alReves }: { v: number; con: string; alReves?: boolean }) => { const sube = v >= 0, bueno = sube !== !!alReves; return <span className={`pildora ${bueno ? 'bien' : 'aviso'}`}><Icono n={sube ? 'arriba' : 'abajo'} t={14} />{Math.abs(Math.round(v))} %<span style={{ fontWeight: 500, opacity: 0.85 }}>{con}</span></span> }

/** Indicador de carga de M3: siete formas encadenadas, una cada 650 ms, girando 90° con un muelle de 0,6 / 200. */
const CADENA: Forma[] = ['estallido', 'galleta9', 'pentagono', 'pastilla', 'soleada', 'galleta4', 'circulo']
export function Carga({ t = 48, avance, gira, marca }: { t?: number; avance?: number; /** No espera datos: nunca dice que fallaron. */ gira?: boolean; /** Al abrir la app: el logotipo. */ marca?: boolean }) {
  const mal = useSyncExternalStore(oyeDatos, atasco)
  const [i, poner] = useState(0)
  useEffect(() => { if (avance !== undefined || marca || quieto()) return; const x = setInterval(() => poner((n) => n + 1), 650); return () => clearInterval(x) }, [avance, marca])
  const x = useMuelle(avance !== undefined ? avance * 3 : i, muelles.carga, 0.005), b = Math.floor(x), k = x - b, n = CADENA.length
  // Lo que no va a llegar no se queda girando: lo dice y deja probar otra vez.
  if (mal && avance === undefined && !gira) return <span className="atasco" role="alert"><span>{mal === 'senal' ? 'Hace falta señal' : mal === 'servidor' ? 'Electsun no responde' : 'No se pudo cargar'}</span><button type="button" className="bt chico tono" onClick={reintentar}>Reintentar</button></span>
  if (marca) return <MarcaViva />
  return <span role="progressbar" aria-label="Cargando" style={{ width: t, height: t, borderRadius: '50%', background: 'var(--solCaja)', color: 'var(--solTrazo)', display: 'grid', placeItems: 'center' }}><svg width={t * 0.79} height={t * 0.79} viewBox="-50 -50 100 100"><path d={trazo(CADENA[((b % n) + n) % n]!, CADENA[(((b + 1) % n) + n) % n]!, k, 44, x * (Math.PI / 2))} fill="currentColor" /></svg></span>
}
