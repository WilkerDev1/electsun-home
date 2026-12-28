import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'
import { color } from '../../../tokens'
import { DENTRO } from './pais.ts'
import letra500 from '../../../fuentes/ElectsunTexto-500.woff2?url'
import letra600 from '../../../fuentes/ElectsunTexto-600.woff2?url'
import letra700 from '../../../fuentes/ElectsunTexto-700.woff2?url'

/** Mezcla dos colores `#rrggbb`: `t` es cuánto del segundo. */
export const mezcla = (a: string, b: string, t: number) => { const n = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16); return `#${[1, 3, 5].map((i) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * t).toString(16).padStart(2, '0')).join('')}` }

/** Los del mapa salen de los tokens. Apagados a propósito: lo que se lee primero son los sistemas. `mapa-grande.css` lleva los mismos en la silueta. */
export function colores(tema: 'dia' | 'noche') {
  const c = color[tema], dia = tema === 'dia'
  // De noche la tierra es más clara que el agua y las vías más claras que la tierra.
  return dia ? {
    agua: mezcla(c.celda3, c.bateriaCaja, 0.45), tierra: c.celda2, verde: mezcla(c.celda2, c.bienCaja, 0.42), poblado: mezcla(c.celda2, c.celda3, 0.45), casa: mezcla(c.celda2, c.celda3, 0.9),
    via: '#FFFFFF', borde: c.celda4, principal: '#FFFFFF', autopista: mezcla(c.celda, c.solCaja, 0.75), bordeAutopista: mezcla(c.celda4, c.sol, 0.3), sendero: c.celda4,
    limite: '#A9B7C9', letra: c.tinta, letra2: c.tinta2, letraAgua: mezcla(c.bateriaTrazo, c.tinta2, 0.45), halo: c.celda2,
  } : {
    agua: mezcla(c.fondo, c.bateriaCaja, 0.22), tierra: mezcla(c.celda, c.celda3, 0.55), verde: mezcla(mezcla(c.celda, c.celda3, 0.55), c.bienCaja, 0.3), poblado: mezcla(c.celda, c.celda3, 0.9), casa: mezcla(c.celda3, c.celda4, 0.35),
    via: mezcla(c.celda4, c.calle, 0.08), borde: c.celda, principal: mezcla(c.celda4, c.calle, 0.3), autopista: mezcla(mezcla(c.celda4, c.calle, 0.3), c.solTrazo, 0.32), bordeAutopista: c.celda, sendero: c.celda4,
    limite: '#566680', letra: c.tinta, letra2: c.tinta2, letraAgua: mezcla(c.bateriaTrazo, c.tinta2, 0.6), halo: c.celda,
  }
}

const NOMBRE = ['coalesce', ['get', 'name:es'], ['get', 'name']] as never, UNA = ['Electsun 500'], DOS = ['Electsun 600']
/** Dónde cabe el nombre de una ciudad: pegado a su punto y, si ahí hay un grupo de sistemas, un poco más lejos. */
const LADOS = [1.85, 2.9].flatMap((d) => { const e = d * 0.72; return ['top', [0, d], 'bottom', [0, -d], 'left', [d, 0], 'right', [-d, 0], 'top-left', [e, e], 'top-right', [-e, e], 'bottom-left', [e, -e], 'bottom-right', [-e, -e]] })
/** Lo de fuera del país no se rotula: el borde lo cortaba por la mitad. */
const AQUI = ['within', { type: 'Polygon', coordinates: [DENTRO] }]
const RANGO = ['coalesce', ['get', 'population_rank'], 0], LUGAR = { 'text-font': DOS, 'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'], 'text-radial-offset': 1.85, 'text-justify': 'auto', 'text-max-width': 8, 'symbol-sort-key': ['coalesce', ['get', 'sort_key'], 0], 'text-padding': 2 }
/** Ancho de una vía: dobla de tamaño con el acercamiento. */
const ancho = (...p: number[]) => ['interpolate', ['exponential', 1.6], ['zoom'], ...p] as never

/** Estilo propio sobre las teselas de Protomaps (esquema 4). Sin comercios, sin iconos y sin nada de otro servidor. */
export function estilo(tema: 'dia' | 'noche'): StyleSpecification {
  const c = colores(tema), url = (u: string) => new URL(u, location.href).href, de = (capa: string) => ({ source: 'calles', 'source-layer': capa })
  const via = (id: string, filtro: unknown, tono: string, an: never, desde: number): LayerSpecification => ({ id, type: 'line', ...de('roads'), minzoom: desde, filter: filtro as never, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': tono, 'line-width': an } })
  const es = (...k: string[]) => ['in', ['get', 'kind'], ['literal', k]], menor = es('minor_road'), mayor = es('major_road'), rapida = es('highway')
  const letra = (id: string, capa: string, filtro: unknown, desde: number, layout: object, tono: string): LayerSpecification => ({ id, type: 'symbol', ...de(capa), minzoom: desde, filter: filtro as never, layout: { 'text-field': NOMBRE, 'text-font': UNA, ...layout }, paint: { 'text-color': tono, 'text-halo-color': c.halo, 'text-halo-width': 1.4 } })
  return {
    version: 8, 'font-faces': { 'Electsun 500': url(letra500), 'Electsun 600': url(letra600), 'Electsun 700': url(letra700) } as never,
    sources: { calles: { type: 'vector', tiles: ['calles://{z}/{x}/{y}'], minzoom: 0, maxzoom: 15 } },
    layers: [
      { id: 'agua-f', type: 'background', paint: { 'background-color': c.agua } },
      { id: 'tierra', type: 'fill', ...de('earth'), filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': c.tierra } },
      { id: 'poblado', type: 'fill', ...de('landcover'), filter: es('urban_area') as never, paint: { 'fill-color': c.poblado } },
      { id: 'verde', type: 'fill', ...de('landuse'), filter: es('national_park', 'park', 'nature_reserve', 'protected_area', 'forest', 'wood', 'golf_course', 'village_green', 'cemetery') as never, paint: { 'fill-color': c.verde, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.6, 12, 1] } },
      { id: 'pista', type: 'fill', ...de('landuse'), filter: es('aerodrome') as never, paint: { 'fill-color': c.poblado } },
      { id: 'agua', type: 'fill', ...de('water'), filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': c.agua } },
      { id: 'rio', type: 'line', ...de('water'), minzoom: 9, filter: es('river', 'stream', 'canal') as never, paint: { 'line-color': c.agua, 'line-width': ancho(9, 0.6, 14, 2, 18, 8) } },
      { id: 'casas', type: 'fill', ...de('buildings'), minzoom: 14.5, paint: { 'fill-color': c.casa, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15.5, 1] } },
      { id: 'provincia', type: 'line', ...de('boundaries'), filter: ['>', ['get', 'kind_detail'], 2], paint: { 'line-color': c.limite, 'line-width': 1, 'line-dasharray': [3, 2.5], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.5, 10, 0.8] } },
      { id: 'pais', type: 'line', ...de('boundaries'), filter: ['<=', ['get', 'kind_detail'], 2], paint: { 'line-color': c.limite, 'line-width': 1.8 } },
      via('sendero', es('path', 'other'), c.sendero, ancho(15, 0.7, 19, 3), 15),
      via('menor-b', menor, c.borde, ancho(12.5, 0.6, 15, 4, 18, 19), 12.5), via('mayor-b', mayor, c.borde, ancho(8, 0.8, 12, 3.4, 15, 8.5, 18, 27), 8), via('rapida-b', rapida, c.bordeAutopista, ancho(6, 1.4, 12, 5.4, 15, 11.5, 18, 33), 6),
      via('menor', menor, c.via, ancho(12.5, 0.2, 15, 2.8, 18, 17), 12.5), via('mayor', mayor, c.principal, ancho(8, 0.3, 12, 2.2, 15, 6.6, 18, 24), 8), via('rapida', rapida, c.autopista, ancho(6, 0.7, 12, 3.8, 15, 9.4, 18, 30), 6),
      letra('n-agua', 'water', ['all', es('ocean', 'sea', 'bay', 'strait', 'lake', 'water'), ['has', 'name']], 5, { 'text-size': 12, 'text-max-width': 7, 'text-letter-spacing': 0.04 }, c.letraAgua),
      letra('n-rio', 'water', es('river'), 12, { 'symbol-placement': 'line', 'text-size': 11.5 }, c.letraAgua),
      letra('n-menor', 'roads', menor, 14.5, { 'symbol-placement': 'line', 'text-size': 11.5 }, c.letra2),
      letra('n-mayor', 'roads', es('major_road', 'highway'), 11.5, { 'symbol-placement': 'line', 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 16, 13] }, c.letra2),
      letra('n-barrio', 'places', ['all', es('neighbourhood', 'macrohood'), AQUI], 12, { 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11.5, 15, 13.5], 'text-max-width': 7, 'symbol-sort-key': ['coalesce', ['get', 'sort_key'], 0] }, c.letra2),
      // Las ciudades van en su capa: así se colocan antes que cualquier pueblo, también si el pueblo cae en otra tesela.
      letra('n-lugar', 'places', ['all', es('locality'), ['<', RANGO, 11], AQUI], 5, { ...LUGAR, 'text-size': ['interpolate', ['linear'], ['zoom'], 6, ['step', RANGO, 11, 9, 12], 12, ['step', RANGO, 13, 9, 15.5]] }, c.letra),
      letra('n-ciudad', 'places', ['all', es('locality'), ['>=', RANGO, 11], AQUI], 4, { ...LUGAR, 'text-variable-anchor-offset': LADOS, 'text-size': ['interpolate', ['linear'], ['zoom'], 6, 13.5, 12, 19] }, c.letra),
    ],
  }
}
