/** Hacerse una gráfica: qué mide, cuánto tiempo y cómo se dibuja, viéndola cambiar arriba. */
import type { ConfigGrafica } from '@electsun/vistas'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { usarQuieto } from '../contexto'
import { medidasDe } from '../datos/propias.ts'
import { cambiaG, cuadra, FORMAS_G, PERIODOS_G } from '../graficas/propia.ts'
import { Icono } from '../iconos'
import { Grupo } from '../ui/base'
import { Capa } from '../ui/Navegacion'
import { PiePrevia } from './Previa'

const TOPE_MEDIDAS = 3
export function AjustaGrafica({ config, cerrar, pinta, ancha, nueva }: { config: ConfigGrafica | null; /** Aún no está puesta: se elige y se añade. */ nueva?: boolean; /** Con lo elegido, o nulo si no cambió nada. `hecho`: con el botón, y no al cerrar la hoja. */ cerrar: (c: ConfigGrafica | null, hecho: boolean) => void; pinta: (c: ConfigGrafica) => ReactNode; ancha: boolean }) {
  const [c, poner] = useState<ConfigGrafica | null>(config)
  useEffect(() => { if (config) poner(config) }, [config])
  const sale = (hecho: boolean) => cerrar(c && JSON.stringify(c) !== JSON.stringify(config) ? c : null, hecho)
  return <Capa abierta={!!config} cerrar={() => sale(false)} lado={ancha ? 'der' : 'abajo'} nombre="Tu gráfica" clase="gh" entera>{c && <Elige c={c} poner={poner} pinta={pinta} que={nueva ? 'Añadir' : 'Listo'} listo={() => sale(true)} />}</Capa>
}
function Elige({ c: crudo, poner, pinta, que, listo }: { que: string; c: ConfigGrafica; poner: (c: ConfigGrafica) => void; pinta: (c: ConfigGrafica) => ReactNode; listo: () => void }) {
  const { sistema: s, estado } = usarQuieto(), M = useMemo(() => medidasDe(s, estado), [s, estado]), enKwh = (k: string) => !!M.find((m) => m.clave === k)?.energiaDe, c = cuadra(crudo, enKwh), G = [...new Set(M.map((m) => m.grupo))], lleno = c.medidas.length >= TOPE_MEDIDAS, [todas, verTodas] = useState(false)
  const cambia = (q: Partial<ConfigGrafica>) => poner(cambiaG(c, q, enKwh)), alterna = (k: string) => cambia({ medidas: c.medidas.includes(k) ? (c.medidas.length > 1 ? c.medidas.filter((x) => x !== k) : c.medidas) : [...c.medidas, k] })
  return <div className="gh-d aj-g"><div className="aj-v"><div className="bloque">{pinta(c)}</div></div>
    <div className="aj-fi"><Grupo bajo nombre="Periodo" v={c.periodo} poner={(periodo) => cambia({ periodo })} de={PERIODOS_G} /><Grupo bajo nombre="Dibujo" v={c.forma} poner={(forma) => cambia({ forma })} de={FORMAS_G.filter(([f]) => f !== 'barras' || c.medidas.some(enKwh))} /></div>
    {G.map((g) => { const L = M.filter((m) => m.grupo === g), V = L.length > 8 && !todas ? L.filter((m, i) => i < 5 || c.medidas.includes(m.clave)) : L; return <section key={g} role="group" aria-label={g}><h3 className="etiqueta tinta2">{g}</h3><div className="aj-m">{V.map((m) => { const si = c.medidas.includes(m.clave); return <button type="button" key={m.id} role="checkbox" aria-checked={si} disabled={!si && lleno} onClick={() => alterna(m.clave)}><i style={{ ['--c' as string]: m.color }}>{si && <Icono n="hecho" t={13} />}</i>{m.nombre}<small className="tinta2">{m.u}</small></button> })}{V.length < L.length && <button type="button" onClick={() => verTodas(true)}><Icono n="mas" t={16} />{L.length - V.length} más</button>}</div></section> })}
    <PiePrevia nombre="Gráfica propia" icono="curva" que={que} hace={listo} /></div>
}
