/**
 * Lo que se ve antes de que cargue la app: el cielo de esa hora y el logo, sin esperar a nada. Lo escribe en public/index.html
 * a partir de los tokens, del mismo cálculo del sol que usa la app y de las fuentes. node herramientas/arranque.mjs
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { posicionSol, SANTO_DOMINGO } from '../src/reloj/sol.ts'

const raiz = (r) => fileURLToPath(new URL(`../${r}`, import.meta.url)), leer = (r, c = 'utf8') => readFileSync(raiz(r), c)
const { cielos } = JSON.parse(leer('../../packages/tokens/src/tokens.json'))
// Metro nombra los archivos con el md5 de su contenido, así que la precarga acierta siempre que esto se haya corrido.
const fuentes = ['Normal', 'Media', 'Fuerte'].map((n) => { const f = `assets/fuentes/Figtree-${n}.ttf`; return `<link rel="preload" as="font" type="font/ttf" crossorigin href="/assets/${f.replace('.ttf', '')}.${createHash('md5').update(leer(f, null)).digest('hex')}.ttf" />` })
const logo = leer('assets/marca/logo-color.svg').trim().replace(' role="img" aria-label="Electsun"', '')

export const pagina = () => `<!DOCTYPE html>
<html lang="es-DO">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="description" content="La energía de tu casa, en vivo." />
    <title>%WEB_TITLE%</title>
    ${fuentes.join('\n    ')}
    <style>html,body,#root{height:100%}body{margin:0}#root{display:flex;flex:1}#arranque{position:fixed;inset:0;z-index:-1;display:grid;place-items:center}#arranque svg{width:168px;height:auto}.oscuro #arranque svg{filter:brightness(0) invert(1)}</style>
    <script>
      // Generado por herramientas/arranque.mjs: el cielo de ahora mismo, antes de que llegue la app.
      (function () {
        var G = Math.PI / 180, DIA = 864e5, C = ${JSON.stringify(cielos.map((c) => [c.altura, c.cenit, c.medio, c.horizonte, c.suelo]))}
        ${posicionSol.toString().replace(/\s*\n\s*/g, '; ').replace('{; ', '{ ').replace('; }', ' }')}
        var modo = null; try { modo = localStorage.getItem('electsun.tema') } catch (e) {}
        var a = modo === 'dia' ? 50 : modo === 'noche' ? -40 : posicionSol(Date.now(), ${JSON.stringify({ latitud: SANTO_DOMINGO.latitud, longitud: SANTO_DOMINGO.longitud })}).altura
        var i = 1; while (i < C.length - 1 && C[i][0] < a) i++
        var k = (a - C[i - 1][0]) / (C[i][0] - C[i - 1][0])
        var m = function (n) { return 'rgb(' + [1, 3, 5].map(function (p) { var x = parseInt(C[i - 1][n].substr(p, 2), 16), y = parseInt(C[i][n].substr(p, 2), 16); return Math.round(x + (y - x) * k) }).join(',') + ')' }
        var d = document.documentElement
        d.style.background = m(4) + ' linear-gradient(' + m(1) + ' 0,' + m(2) + ' 30%,' + m(3) + ' 55%,' + m(4) + ' 75%) fixed'
        if (a < -1.19) d.className = 'oscuro'
      })()
    </script>
  </head>
  <body>
    <noscript>Activa JavaScript para usar Electsun Home.</noscript>
    <div id="arranque" aria-hidden="true">${logo}</div>
    <div id="root"></div>
  </body>
</html>
`
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(raiz('public/index.html'), pagina())
