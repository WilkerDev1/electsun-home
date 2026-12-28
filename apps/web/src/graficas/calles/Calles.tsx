/** El mapa con calles: MapLibre con el archivo que sirve nuestra API. Se baja solo al abrir el mapa grande; quien lo usa decide qué enseñar si falla. */
import { addProtocol, LngLat, Map as MapaGl, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import obrero from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { PMTiles } from 'pmtiles'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { enMapa } from '../../datos/mapa.ts'
import { trazo, type Forma } from '../../formas'
import { quieto, useAncho } from '../../movimiento'
import { abre, enGrados, kDe, vecino, zoomDe } from '../andar.ts'
import { agrupa, encuadra, escalon, GRAVE, type Caja, type Grupo, type Vista } from '../grupos.ts'
import { anDe, arma, sitioDe, type Etiqueta } from '../encima.ts'
import { ANCLA, aspecto, nombreDe, type Punto, type PropsMapa } from '../Mapa'
import { estilo } from './estilo.ts'

setWorkerUrl(obrero)
let archivo: PMTiles | null = null
// Las teselas se piden desde aquí, no desde el trabajador: vale la misma política de contenido que para la API.
addProtocol('calles', async ({ url }, corta) => {
  const [z, x, y] = url.slice('calles://'.length).split('/').map(Number), t = await archivo!.getZxy(z!, x!, y!, corta.signal)
  return { data: t ? new Uint8Array(t.data) : new Uint8Array() }
})

const PAIS: Caja = [18, 6, 968, 680], JUNTOS = 40, TOPE = kDe(17.5), NADA = { type: 'FeatureCollection' as const, features: [] }
const enLugar = (g: { x: number; y: number }): [number, number] => { const q = enGrados(g.x, g.y); return [q.lon, q.lat] }
/** Lo que vale ahora mismo una variable del tema: el lienzo no las entiende. */
const valor = (c: string) => (c.startsWith('var(') ? getComputedStyle(document.documentElement).getPropertyValue(c.slice(4, -1)).trim() : c)
type Aspecto = ReturnType<typeof aspecto>
/** Cada dibujo distinto se pinta una vez. Son pocos: estado, fuente y tamaño a medio píxel. */
function sello(map: MapaGl, a: Aspecto, tema: string): string {
  const r = Math.round(a.r * 2) / 2, id = [tema, a.forma, a.relleno, a.borde, r].join('|'); if (map.hasImage(id)) return id
  const D = Math.min(3, Math.max(2, Math.ceil(devicePixelRatio))), t = Math.ceil((r + 3) * 2), n = document.createElement('canvas'); n.width = n.height = t * D
  const c = n.getContext('2d')!, p = new Path2D(trazo(a.forma as Forma, a.forma as Forma, 0, r)); c.scale(D, D); c.translate(t / 2, t / 2)
  c.fillStyle = valor(a.relleno); c.fill(p); if (a.raya) c.setLineDash([2.5, 2.5]); c.strokeStyle = valor(a.borde); c.lineWidth = a.grueso; c.stroke(p)
  map.addImage(id, c.getImageData(0, 0, t * D, t * D), { pixelRatio: D }); return id
}
/** Una etiqueta de otra capa. La misma que en la silueta (`etiquetas.tsx`), en su propia imagen: así los nombres saben cuánto ocupa. */
function sello2(map: MapaGl, e: Etiqueta, tema: string): string {
  const id = [tema, 'e', e.forma, e.t, e.fondo, e.borde, e.icono ? 1 : 0].join('|'); if (map.hasImage(id)) return id
  const an = anDe(e), hoja = e.forma === 'hoja', D = Math.min(3, Math.max(2, Math.ceil(devicePixelRatio))), w = an + 6, h = 26, n = document.createElement('canvas'); n.width = w * D; n.height = h * D
  const c = n.getContext('2d')!; c.scale(D, D); c.translate(w / 2, h / 2); c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.roundRect(-an / 2, -8.5, an, 17, hoja ? 4.5 : 8.5)
  c.fillStyle = valor(e.fondo); c.fill(); c.strokeStyle = valor(e.borde); c.lineWidth = e.grueso; if (e.raya) c.setLineDash([3, 2.5]); c.stroke(); c.setLineDash([])
  if (hoja) { c.lineWidth = 2; c.stroke(new Path2D(`M${-an / 4} -11v4.500M${an / 4} -11v4.500`)) }
  if (e.icono) { c.save(); c.translate(-an / 2 + 4, -6.5); c.scale(0.54, 0.54); c.strokeStyle = valor(e.tinta); c.lineWidth = 2.6; c.stroke(new Path2D(e.icono)); c.restore() }
  c.fillStyle = valor(e.tinta); c.font = "700 11px 'Electsun Sans'"; c.textAlign = 'center'; c.fillText(e.t, e.icono ? 7 : 0, 4)
  map.addImage(id, c.getImageData(0, 0, w * D, h * D), { pixelRatio: D }); return id
}

export function Calles({ url, desde, tema, puntos, sel = null, elegir, encima, margen = [0, 0, 0, 0], tapado = 0, manejo, alCercar, alJuntos, alVacio, alListo, alFallar }: PropsMapa & { url: string; desde: Vista; tema: 'dia' | 'noche'; /** Ya se ve todo: se puede quitar la silueta. */ alListo: () => void; alFallar: () => void }) {
  const [caja, { w, h }] = useAncho<HTMLDivElement>(360), nodo = useRef<HTMLDivElement>(null), map = useRef<MapaGl | null>(null), [vivo, vive] = useState(false), [e, ponE] = useState(() => escalon(desde.k)), [vuelta, da] = useState(0), quiere = useRef<string | null>(null)
  const [ma, md, mb, mi] = margen, aw = Math.max(80, w - mi - md), ah = Math.max(80, (h || 600) - ma - mb), pais = encuadra(PAIS, aw, ah)
  const S = useMemo(() => puntos.map((q) => ({ id: q.x.id, estado: q.x.estado, ...enMapa(q.x.lat, q.x.lon) })), [puntos]), G = useMemo(() => agrupa(S, e, JUNTOS), [S, e]), todos = useMemo(() => G.map((g) => { const L = g.de.map((i) => puntos[i]!); return { g, L, a: aspecto(L), en: enLugar(g) } }), [G, puntos]), dentro = useMemo(() => new Map(G.flatMap((g) => g.de.map((i) => [S[i]!.id, g] as const))), [G]), ve = !encima || encima.sistemas, Z = useMemo(() => { const R = new Map(todos.map((q) => [q.g, ve ? q.a.r : ANCLA.r])); return arma(encima, (id) => dentro.get(id), { k: e, r: (g) => R.get(g) ?? ANCLA.r, G }) }, [encima, dentro]) // eslint-disable-line
  // Con los sistemas apagados queda un punto donde haya algo de otra capa, y el elegido.
  const P = useMemo(() => (ve ? todos : todos.filter((q) => Z.dice.has(q.g) || q.L.some((x) => x.x.id === sel)).map((q) => ({ ...q, a: ANCLA }))), [todos, ve, Z, ve ? null : sel]) // eslint-disable-line
  const f = useRef({ P, alCercar, alListo, alFallar, pais }); f.current = { P, alCercar, alListo, alFallar, pais }
  const vista = (): Vista => { const c = map.current!.getCenter(); return { ...enMapa(c.lat, c.lng), k: kDe(map.current!.getZoom()) } }
  const va = (v: Vista) => { map.current?.easeTo({ center: enLugar(v), zoom: zoomDe(v.k), duration: quieto() ? 0 : 450, essential: true }) }

  useEffect(() => {
    let fuera = false, M: MapaGl | null = null; const falla = () => { if (!fuera) f.current.alFallar() }
    archivo = new PMTiles(url)
    archivo.getHeader().then(() => {
      if (fuera) return
      M = map.current = new MapaGl({
        container: nodo.current!, style: estilo(tema), center: enLugar(desde), zoom: zoomDe(desde.k), transformConstrain: (c, zoom) => { const [x, y] = enLugar({ x: PAIS[0], y: PAIS[3] }), [a, b] = enLugar({ x: PAIS[2], y: PAIS[1] }); return { center: new LngLat(Math.min(a, Math.max(x, c.lng)), Math.min(b, Math.max(y, c.lat))), zoom: Math.min(18.5, Math.max(zoomDe(f.current.pais.k * 0.9), zoom ?? 5)) } }, attributionControl: false, renderWorldCopies: false, dragRotate: false, pitchWithRotate: false, touchPitch: false,
        fadeDuration: quieto() ? 0 : 180, pixelRatio: Math.min(2, devicePixelRatio), maxTileCacheSize: 60, refreshExpiredTiles: false, locale: { 'Map.Title': 'Mapa con calles' },
      })
      M.touchZoomRotate.disableRotation(); M.keyboard.disableRotation(); M.setPadding({ top: ma, right: md, bottom: mb, left: mi })
      let listo = false
      M.on('error', () => { if (!listo) falla() })
      M.on('load', () => { listo = true; if (!fuera) { vive(true); f.current.alListo() } })
      M.on('zoom', () => ponE(escalon(kDe(M!.getZoom()))))
      M.on('moveend', () => { da((n) => n + 1); f.current.alCercar?.(kDe(M!.getZoom()) > f.current.pais.k * 1.06) })
      M.on('mousemove', (q) => { M!.getCanvas().style.cursor = bajo(q.point, 6) ? 'pointer' : '' })
    }).catch(falla)
    return () => { fuera = true; M?.remove(); map.current = null }
  }, [url]) // eslint-disable-line
  /** El que está debajo del dedo: el más cercano a su borde. */
  const bajo = (p: { x: number; y: number }, aire: number) => { let r = null as (typeof P)[number] | null, mejor = aire; for (const q of f.current.P) { const s = map.current!.project(q.en), d = Math.hypot(s.x - p.x, s.y - p.y) - q.a.r; if (d < mejor) { mejor = d; r = q } } return r }
  const toca = (g: Grupo) => {
    if (g.de.length === 1) { elegir(puntos[g.de[0]!]!.x.id); return }
    alVacio?.(); const z = abre(g, S, aw, ah, JUNTOS, TOPE); if (z) va(z); else alJuntos?.(g.de.map((i) => puntos[i]!.x.id))
  }
  const alTocar = useRef<(p: { x: number; y: number }) => void>(() => {}); alTocar.current = (p) => { const q = bajo(p, 14); if (q) toca(q.g); else alVacio?.() }
  useEffect(() => { const M = map.current; if (!vivo || !M) return; const g = (q: { point: { x: number; y: number } }) => alTocar.current(q.point); M.on('click', g); return () => { M.off('click', g) } }, [vivo])

  const puesto = useRef(tema), datos = useRef('')
  // ── Lo que se pinta encima: la ruta, los sistemas y sus nombres ──
  useEffect(() => {
    const M = map.current; if (!M || !vivo) return
    const pon = () => {
      if (M.getSource('sistemas')) return
      M.addSource('ruta', { type: 'geojson', data: NADA }); M.addSource('sistemas', { type: 'geojson', data: NADA }); M.addSource('etiquetas', { type: 'geojson', data: NADA }); M.addSource('manchas', { type: 'geojson', data: NADA })
      M.addLayer({ id: 'ruta', type: 'line', source: 'ruta', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-offset': ['get', 'aparta'], 'line-width': 3, 'line-dasharray': [0, 2.4], 'line-opacity': ['case', ['get', 'pasada'], 0.35, 1] } }, /* Por debajo de los nombres. */ M.getStyle().layers.find((q) => q.type === 'symbol')?.id)
      M.addLayer({ id: 'manchas', type: 'circle', source: 'manchas', paint: { 'circle-radius': ['get', 'r'], 'circle-color': ['get', 'color'], 'circle-opacity': 0.26 } }, 'ruta')
      M.addLayer({ id: 'elegido', type: 'circle', source: 'sistemas', filter: ['==', ['get', 'on'], 1], paint: { 'circle-radius': ['+', ['get', 'r'], 5], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 2.5, 'circle-stroke-color': valor('var(--tinta)') } })
      M.addLayer({ id: 'nombres', type: 'symbol', source: 'sistemas', minzoom: 11, filter: ['has', 'nombre'], layout: { 'text-field': ['get', 'nombre'], 'text-font': ['Electsun 700'], 'text-size': 12.5, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1.15, 'text-justify': 'auto', 'text-max-width': 9 }, paint: { 'text-color': valor('var(--tinta)'), 'text-halo-color': valor('var(--celda)'), 'text-halo-width': 2 } })
      M.addLayer({ id: 'sistemas', type: 'symbol', source: 'sistemas', layout: { 'icon-image': ['get', 'sello'], 'icon-allow-overlap': true, 'symbol-sort-key': ['get', 'orden'] }, paint: { 'icon-opacity': ['get', 'op'] } })
      M.addLayer({ id: 'cuantos', type: 'symbol', source: 'sistemas', filter: ['has', 'n'], layout: { 'text-field': ['to-string', ['get', 'n']], 'text-font': ['Electsun 700'], 'text-size': 13, 'text-allow-overlap': true, 'text-ignore-placement': true, 'symbol-sort-key': ['get', 'orden'] }, paint: { 'text-color': ['get', 'tinta'] } })
      M.addLayer({ id: 'etiquetas', type: 'symbol', source: 'etiquetas', layout: { 'icon-image': ['get', 'sello'], 'icon-offset': ['get', 'sitio'], 'icon-padding': 0, 'icon-allow-overlap': true }, paint: { 'icon-opacity': ['get', 'op'] } })
      datos.current = ''; da((n) => n + 1)
    }
    if (puesto.current !== tema) { puesto.current = tema; M.once('styledata', pon); M.setStyle(estilo(tema), { diff: false }) } else pon()
  }, [vivo, tema]) // eslint-disable-line
  useEffect(() => {
    const M = map.current, fuente = M?.getSource('sistemas') as GeoJSONSource | undefined; if (!M || !fuente) { datos.current = ''; return }
    const F = P.map(({ L, a, en }) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: en }, properties: { sello: sello(M, a, tema), r: a.r, op: a.apagado, orden: -GRAVE[L[0]!.x.estado], tinta: valor(a.tinta), ...(L.length > 1 ? ve && { n: L.length } : { nombre: L[0]!.x.nombre }), ...(sel && L.some((q: Punto) => q.x.id === sel) && { on: 1, orden: 1 }) } }))
    const R = Z.T.map(({ a, b, pasada, color, aparta }) => ({ type: 'Feature' as const, properties: { pasada, aparta, color: valor(color) }, geometry: { type: 'LineString' as const, coordinates: [enLugar(a), enLugar(b)] } }))
    const radio = new Map(P.map((q) => [q.g, q.a.r])), de = (g: Grupo, properties: object) => ({ type: 'Feature' as const, properties, geometry: { type: 'Point' as const, coordinates: enLugar(g) } })
    const N = Z.R.map((q) => de(q.g, { sello: sello2(M, q.e, tema), sitio: sitioDe(q, radio.get(q.g) ?? 5), op: q.e.op ?? 1 })), H = Z.H.map((q) => de(q.g, { r: (radio.get(q.g) ?? 5) + 13, color: valor(q.color) }))
    // Llegan lecturas cada pocos segundos: si no cambia nada de lo que se ve, no se toca.
    const k = tema + JSON.stringify([F, R, N, H]); if (k === datos.current) return; datos.current = k
    fuente.setData({ type: 'FeatureCollection', features: F }); (M.getSource('ruta') as GeoJSONSource).setData({ type: 'FeatureCollection', features: R }); (M.getSource('etiquetas') as GeoJSONSource).setData({ type: 'FeatureCollection', features: N }); (M.getSource('manchas') as GeoJSONSource).setData({ type: 'FeatureCollection', features: H })
  }, [P, Z, sel, tema, vivo, vuelta]) // eslint-disable-line

  useLayoutEffect(() => { if (manejo) manejo.current = { todo: () => va(pais), vista, cerca: () => kDe(map.current!.getZoom()) > pais.k * 1.06, pon: (v) => { map.current?.jumpTo({ center: enLugar(v), zoom: zoomDe(v.k) }) }, acerca: (x) => { map.current?.easeTo({ zoom: map.current.getZoom() + Math.log2(x), duration: quieto() ? 0 : 300 }) }, ocupado: () => !!map.current?.isMoving() } })
  // El elegido no se queda debajo de su tarjeta ni fuera.
  useEffect(() => { const M = map.current, q = sel && P.find((x) => x.L.some((y: Punto) => y.x.id === sel)); if (!M || !vivo || !q) return; const s = M.project(q.en); if (s.x < mi + 28 || s.x > w - md - 28 || s.y < ma + 28 || s.y > h - mb - tapado - 28) M.easeTo({ center: q.en, offset: [0, -tapado / 2], duration: quieto() ? 0 : 400 }) }, [sel, tapado, vivo]) // eslint-disable-line

  // ── Teclado y lector de pantalla: un botón sobre cada uno de los que se ven. Se colocan cuando el mapa para. ──
  const M = map.current, visibles = vivo && M ? P.map((q, i) => ({ q, i, s: M.project(q.en) })).filter(({ s }) => s.x > 0 && s.x < w && s.y > 0 && s.y < h) : [], primero = visibles.find(({ q }) => q.L.some((x) => x.x.id === sel)) ?? visibles[0]
  // Al abrir un grupo se espera a que se separe: su botón desaparece, y el foco pasa al que quede en su sitio.
  useEffect(() => { const id = quiere.current; if (!id) return; const n = caja.current?.querySelector<HTMLElement>(`[data-id="${id}"]`); if (n && n !== document.activeElement) { quiere.current = null; n.focus({ preventScroll: true }) } })
  const tecla = (ev: React.KeyboardEvent, i: number) => { const j = vecino(P.map((q) => q.g), i, ev.key); if (!ev.key.startsWith('Arrow')) return; ev.preventDefault(); const q = P[j]; if (!q) return; const s = M!.project(q.en); quiere.current = q.L[0]!.x.id; if (s.x < mi || s.x > w - md || s.y < ma || s.y > h - mb) M!.easeTo({ center: q.en, duration: quieto() ? 0 : 300 }); else da((n) => n + 1) }
  return <div ref={caja} className="calles"><div ref={nodo} className="calles-m" />
    <div role="group" aria-label="Mapa de sistemas" className="calles-t" onFocus={(ev) => { if ((ev.target as HTMLElement).dataset.id !== quiere.current) quiere.current = null }}>{visibles.map(({ q, i, s }) => <button type="button" key={`${q.L[0]!.x.id}${q.L.length > 1 ? '+' : ''}`} data-id={q.L[0]!.x.id} tabIndex={i === primero?.i ? 0 : -1} aria-label={nombreDe(q.L, Z.dice.has(q.g) ? `, ${Z.dice.get(q.g)}` : '')} aria-pressed={q.L.length > 1 ? undefined : q.L[0]!.x.id === sel} style={{ left: s.x, top: s.y }} onKeyDown={(ev) => tecla(ev, i)} onClick={() => { if (q.L.length > 1) quiere.current = q.L[0]!.x.id; toca(q.g) }} />)}</div></div>
}
