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
      /** El permiso de la cámara. Pedirlo lo hace la página al abrirla; aquí solo se mira y se abren los ajustes. */
      camara: Object.freeze({
        estado: function () { return pide('camara_estado') },
        ajustes: function () { return pide('camara_ajustes') },
      }),
      /** La ruta del enlace con el que se abrió o se llamó a la app, una sola vez. */
      enlace: Object.freeze({ toma: function () { return pide('enlace_toma') } }),
      /** Queda algo por subir, o ya no: el binario lo sube con la app cerrada (`subir.html`). */
      subida: Object.freeze({ pendiente: function (si) { return pide('subida_pendiente', { si: si }) } }),
      /** Los avisos del teléfono. `pide` saca la pregunta de Android; `ajustes`, los de la app o los de un canal. */
      avisos: Object.freeze({
        estado: function () { return pide('avisos_estado') },
        pide: function () { return pide('avisos_pide') },
        ajustes: function (canal) { return pide('avisos_ajustes', { canal: canal || null }) },
        mira: function () { return pide('avisos_mira') },
      }),
      /** Los relojes de este teléfono que tienen la app, y si se llega a ellos. */
      reloj: Object.freeze({
        estado: function () { return pide('reloj_estado') },
        pon: function (id, si) { return pide('reloj_pon', { id: id, si: si }) },
      }),
      /** `abre`: un documento del servidor, por su ruta. `comparte`: algo hecho en las pantallas, en base64. */
      archivos: Object.freeze({
        abre: function (o) { return pide('archivo_abre', { ruta: o.ruta, para: o.para }) },
        comparte: function (o) { return pide('archivo_comparte', { nombre: o.nombre, tipo: o.tipo, datos: o.datos }) },
      }),
      /** Avisos `atras`, `bordes`, `instala`, `enlace` y `reloj`. Devuelve cómo dejar de oír. */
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
  // El logotipo ya está en la ventana de arranque: el de la página no nace otra vez (`apps/web/index.html`).
  var alHaber = function (f) {
    if (document.documentElement) return f(document.documentElement)
    var o = new MutationObserver(function () { if (document.documentElement) { o.disconnect(); f(document.documentElement) } })
    o.observe(document, { childList: true })
  }
  alHaber(function (raiz) { raiz.setAttribute('data-arranque', '') })
  // Mientras las pantallas no digan de qué color van las barras, se siguen de su tema de día o de noche.
  addEventListener('DOMContentLoaded', function () {
    var raiz = document.documentElement
    var sigue = function () { if (!suyas) pide('barras', { fondo: raiz.getAttribute('data-tema') === 'noche' ? 'oscuro' : 'claro' }).catch(function () {}) }
    new MutationObserver(sigue).observe(raiz, { attributes: true, attributeFilter: ['data-tema'] })
    sigue()
    // Con qué tema se abre la próxima vez. `data-tema-horas`: a qué minutos amanece y anochece, si va según la hora; si no está, el puesto.
    var dicho = ''
    var tema = function () {
      var h = (raiz.getAttribute('data-tema-horas') || '').split(' ').map(Number), noche = raiz.getAttribute('data-tema') === 'noche', va = h.length === 2 && h[0] >= 0 && h[1] > h[0]
      var t = { noche: noche, amanece: va ? h[0] : -1, anochece: va ? h[1] : -1 }, clave = JSON.stringify(t)
      if (clave !== dicho) { dicho = clave; pide('tema', t).catch(function () { dicho = '' }) }
    }
    new MutationObserver(tema).observe(raiz, { attributes: true, attributeFilter: ['data-tema', 'data-tema-horas'] })
    tema()
  })
})()
