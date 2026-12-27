// El puente entre las pantallas y el binario. Va dentro del binario, no en el paquete de pantallas: así es el de su `capa`.
// Las pantallas solo ven `window.electsunNativo`; en el navegador no existe y cada cosa hace lo que ya hacía.
(function () {
  if (window.top !== window || window.electsunNativo) return
  var pide = function (orden, datos) { return window.__TAURI_INTERNALS__.invoke('plugin:electsun|' + orden, datos) }
  var oyentes = {}
  var suyas = false
  var avisa = function (nombre, dato) { (oyentes[nombre] || []).slice().forEach(function (f) { f(dato) }) }
  Object.defineProperty(window, 'electsunNativo', {
    value: Object.freeze({
      capa: function () { return pide('capa') },
      listo: function () { return pide('listo') },
      barras: function (o) { suyas = true; return pide('barras', o) },
      vibra: function (o) { return pide('vibra', o) },
      atras: function (o) { return pide('atras', o) },
      secreto: Object.freeze({
        lee: function (clave) { return pide('secreto_lee', { clave: clave }) },
        guarda: function (clave, valor) { return pide('secreto_guarda', { clave: clave, valor: valor }) },
        borra: function (clave) { return pide('secreto_borra', { clave: clave }) },
      }),
      actualiza: Object.freeze({
        mira: function () { return pide('actualiza_mira') },
        instala: function () { return pide('actualiza_instala') },
      }),
      /** `abre`: un documento del servidor, por su ruta. `comparte`: algo hecho en las pantallas, en base64. */
      archivos: Object.freeze({
        abre: function (o) { return pide('archivo_abre', { ruta: o.ruta, para: o.para }) },
        comparte: function (o) { return pide('archivo_comparte', { nombre: o.nombre, tipo: o.tipo, datos: o.datos }) },
      }),
      /** Avisos `atras`, `bordes` e `instala`. Devuelve cómo dejar de oír. */
      al: function (nombre, f) {
        (oyentes[nombre] = oyentes[nombre] || []).push(f)
        if (nombre === 'bordes') pide('bordes').then(f, function () {})
        return function () { oyentes[nombre] = (oyentes[nombre] || []).filter(function (g) { return g !== f }) }
      },
      _avisa: avisa,
    }),
  })
  // Página nueva: nada que cerrar todavía, y el gesto de atrás vuelve a ser del sistema.
  setTimeout(function () { pide('atras', { atiende: false }).catch(function () {}) }, 0)
  // Mientras las pantallas no digan de qué color van las barras, se siguen de su tema de día o de noche.
  addEventListener('DOMContentLoaded', function () {
    var raiz = document.documentElement
    var sigue = function () { if (!suyas) pide('barras', { fondo: raiz.getAttribute('data-tema') === 'noche' ? 'oscuro' : 'claro' }).catch(function () {}) }
    new MutationObserver(sigue).observe(raiz, { attributes: true, attributeFilter: ['data-tema'] })
    sigue()
  })
})()
