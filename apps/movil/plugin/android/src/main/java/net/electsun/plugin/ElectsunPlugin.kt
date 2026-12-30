package net.electsun.plugin

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import android.webkit.WebChromeClient
import android.view.HapticFeedbackConstants
import android.view.View
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.activity.BackEventCompat
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONObject
import kotlin.math.roundToInt

/** El WebView más viejo con el que las pantallas se ven bien: `AbortSignal.any` (116) y el CSS anidado (120). */
private const val WEBVIEW_MINIMO = 120
/** Los fondos de la app de día y de noche. */
private const val DIA = "#E8EEF5"
private const val NOCHE = "#0A111E"

@InvokeArg
class Texto {
    var fondo: String = ""
    var tipo: String = ""
    var url: String = ""
    var ruta: String = ""
    var clave: String = ""
    var valor: String = ""
    var para: String = ""
    var atiende: Boolean = false
    var si: Boolean = false
    var noche: Boolean = false
    var amanece: Int = -1
    var anochece: Int = -1
}

@TauriPlugin(permissions = [Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "avisos")])
class ElectsunPlugin(private val activity: Activity) : Plugin(activity) {
    private var web: WebView? = null
    private var suyos = false
    /** Las pantallas no se hicieron cargo de los bordes: los aparta el binario. */
    private var aparta = false
    /** La página ya se ve. Hasta entonces se ve la ventana, con el logotipo del arranque, a través del WebView. */
    private var pintada = false
    private var fondo = 0
    private var bordes = JSONObject().put("arriba", 0).put("abajo", 0).put("izq", 0).put("der", 0).put("teclado", 0)
    private val secreto by lazy { Secreto(activity) }
    private val permiso by lazy { Permiso(activity) }
    private val permisoAvisos by lazy { Permiso(activity, Manifest.permission.POST_NOTIFICATIONS, "electsun.permiso-avisos") }
    /** El enlace con el que se abrió o se llamó a la app, hasta que las pantallas lo cojan. */
    private var enlace: String? = null
    /** Deja de oír qué relojes llegan y se van. */
    private var sinReloj: (() -> Unit)? = null
    private val instalador by lazy { Instalador(activity) { estado, mensaje -> avisa("instala", JSONObject().put("estado", estado).put("mensaje", mensaje)) } }

    /** El gesto de atrás, solo cuando las pantallas tienen algo que cerrar. Si no, manda el sistema. */
    private val atras = object : OnBackPressedCallback(false) {
        private var borde = "izq"

        private fun dice(fase: String, p: Float) = avisa("atras", JSONObject().put("fase", fase).put("borde", borde).put("p", p.toDouble()))

        override fun handleOnBackStarted(backEvent: BackEventCompat) {
            borde = if (backEvent.swipeEdge == BackEventCompat.EDGE_RIGHT) "der" else "izq"
            dice("empieza", backEvent.progress)
        }

        override fun handleOnBackProgressed(backEvent: BackEventCompat) = dice("avanza", backEvent.progress)
        override fun handleOnBackCancelled() = dice("cancela", 0f)
        override fun handleOnBackPressed() = dice("hecho", 1f)
    }

    private fun avisa(nombre: String, dato: JSONObject) {
        val w = web ?: return
        w.post { w.evaluateJavascript("window.electsunNativo&&window.electsunNativo._avisa(${JSONObject.quote(nombre)},$dato)", null) }
    }

    override fun load(webView: WebView) {
        web = webView
        val depurando = activity.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        // En depuración la demo es `http://10.0.2.2` y la página `https`: fuera de ella, nada en claro.
        if (depurando) webView.settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        val noche = Tema.puesto(activity)
        webView.isHapticFeedbackEnabled = true
        WindowCompat.setDecorFitsSystemWindows(activity.window, false)
        if (Build.VERSION.SDK_INT >= 29) {
            activity.window.isNavigationBarContrastEnforced = false
            activity.window.isStatusBarContrastEnforced = false
        }

        fondo = Color.parseColor(if (noche) NOCHE else DIA)
        webView.setBackgroundColor(Color.TRANSPARENT)
        // La ventana todavía se está montando: el WebView aún no tiene padre.
        webView.post { miraBordes(webView) }
        // wry pone el suyo justo después de esto: cuando corra, ya está.
        webView.post { webView.webChromeClient?.let { webView.webChromeClient = Portero(it, permiso) } }
        guardaEnlace(activity.intent)

        (activity as? AppCompatActivity)?.onBackPressedDispatcher?.addCallback(activity, atras)
        miraWebView()
        // Con sesión, deja en marcha los avisos.
        aparte { Avisos.arranca(activity.applicationContext, false) }
        Reloj.publica(activity.applicationContext)
        sinReloj = Reloj.alCambiar(activity) { avisa("reloj", JSONObject()) }
    }

    override fun onDestroy(activity: AppCompatActivity) {
        sinReloj?.invoke()
        sinReloj = null
    }

    /** Fuera del hilo de la interfaz: WorkManager y lo guardado. Un fallo de los avisos no cierra la app. */
    private fun aparte(f: () -> Unit) = Thread {
        try { f() } catch (e: Exception) { Log.w("electsun", "avisos: ${e.javaClass.simpleName}") }
    }.start()

    override fun onResume(activity: AppCompatActivity) {
        // Se vuelve de la ventana del permiso o de los ajustes: se apunta cómo quedó.
        permiso.estado()
        if (Build.VERSION.SDK_INT >= 33) permisoAvisos.estado()
        Subida.vuelve()
        // Lo visto en otro sitio se quita de la barra.
        aparte { Avisos.mira(activity.applicationContext, false) }
    }

    override fun onPause(activity: AppCompatActivity) {
        Subida.seVa(activity.applicationContext)
    }

    /** Con la app abierta. La de arranque se mira en `load`. */
    override fun onNewIntent(intent: Intent) {
        if (guardaEnlace(intent)) avisa("enlace", JSONObject())
    }

    /** Un enlace es un dato: aquí solo se aparta, y quien decide si vale es Rust (`nucleo::enlace`). No se registra. */
    private fun guardaEnlace(intent: Intent?): Boolean {
        if (intent?.action != Intent.ACTION_VIEW) return false
        val url = intent.dataString ?: return false
        // Lleva un código de un solo uso: no se queda en el intent.
        intent.data = null
        enlace = url
        // Se abrió tocando un aviso: queda visto.
        if (intent.hasExtra(AVISO)) {
            val numero = intent.getLongExtra(AVISO, 0)
            intent.removeExtra(AVISO)
            aparte { Avisos.visto(activity.applicationContext, numero) }
        }
        return true
    }

    /**
     * Mientras las pantallas no pidan los bordes, el binario las aparta de las barras y del teclado, pintando el hueco del color
     * de su fondo (el WebView no siempre da `env(safe-area-inset-*)`). Desde que los piden, van de borde a borde.
     */
    private fun miraBordes(webView: WebView) {
        val padre = webView.parent as? View ?: webView
        ViewCompat.setOnApplyWindowInsetsListener(padre) { v, insets ->
            val d = v.resources.displayMetrics.density
            val barras = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val teclado = insets.getInsets(WindowInsetsCompat.Type.ime())
            fun css(px: Int) = (px / d).roundToInt()
            val nuevos = JSONObject().put("arriba", css(barras.top)).put("abajo", css(barras.bottom))
                .put("izq", css(barras.left)).put("der", css(barras.right)).put("teclado", css(teclado.bottom))
            if (nuevos.toString() != bordes.toString()) {
                bordes = nuevos
                avisa("bordes", bordes)
            }
            if (aparta && !suyos) {
                v.setPadding(barras.left, barras.top, barras.right, maxOf(barras.bottom, teclado.bottom))
                WindowInsetsCompat.CONSUMED
            } else {
                v.setPadding(0, 0, 0, 0)
                // Sin el teclado: desde la versión 139 el WebView también se encoge con él, y las pantallas ya se apartan solas.
                WindowInsetsCompat.Builder(insets).setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE).build()
            }
        }
        ViewCompat.requestApplyInsets(padre)
    }

    private fun repinta() {
        val w = web ?: return
        if (!pintada) return ViewCompat.requestApplyInsets((w.parent as? View) ?: w)
        w.setBackgroundColor(fondo)
        ((w.parent as? View) ?: w).let {
            it.setBackgroundColor(fondo)
            activity.window.setBackgroundDrawable(ColorDrawable(fondo))
            ViewCompat.requestApplyInsets(it)
        }
    }

    /** La página está lista: en cuanto se vea, la ventana se queda con el fondo liso, y si nadie pidió los bordes, se apartan. */
    private fun yaPinta() {
        val w = web ?: return
        if (pintada) return
        w.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
            override fun onComplete(id: Long) {
                // El aviso llega un cuadro antes de verse. Quitar entonces el logotipo de la ventana lo hacía parpadear.
                w.postDelayed({ if (!pintada) { pintada = true; repinta() } }, 200)
            }
        })
        w.postDelayed({ if (!suyos) { aparta = true; ViewCompat.requestApplyInsets((w.parent as? View) ?: w) } }, 1000)
    }

    /** Con un WebView viejo la app se vería rota: se dice y se lleva a actualizarlo. */
    private fun miraWebView() {
        val paquete = WebView.getCurrentWebViewPackage() ?: return
        val version = paquete.versionName?.substringBefore('.')?.toIntOrNull() ?: return
        if (version >= WEBVIEW_MINIMO) return
        activity.runOnUiThread {
            AlertDialog.Builder(activity)
                .setTitle("Actualiza Android System WebView")
                .setMessage("Electsun necesita la versión $WEBVIEW_MINIMO o más nueva. Tienes la $version.")
                .setCancelable(false)
                .setPositiveButton("Actualizar") { _, _ -> abreFuera("market://details?id=${paquete.packageName}") }
                .show()
        }
    }

    private fun abreFuera(url: String): Boolean = try {
        activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    } catch (_: ActivityNotFoundException) {
        false
    }

    private fun datos(invoke: Invoke) = invoke.parseArgs(Texto::class.java)

    @Command
    fun barras(invoke: Invoke) {
        val claro = datos(invoke).fondo == "claro"
        activity.runOnUiThread {
            fondo = Color.parseColor(if (claro) DIA else NOCHE)
            yaPinta()
            repinta()
            val c = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
            // Sobre un fondo claro, los iconos van oscuros.
            c.isAppearanceLightStatusBars = claro
            c.isAppearanceLightNavigationBars = claro
            invoke.resolve()
        }
    }

    /** Lo llama el puente, no las pantallas. */
    @Command
    fun tema(invoke: Invoke) {
        val a = datos(invoke)
        Tema.guarda(activity, a.noche, a.amanece, a.anochece)
        invoke.resolve()
    }

    @Command
    fun vibra(invoke: Invoke) {
        val toque = when (datos(invoke).tipo) {
            "toque" -> HapticFeedbackConstants.CONTEXT_CLICK
            "paso" -> HapticFeedbackConstants.CLOCK_TICK
            "umbral" -> if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE else HapticFeedbackConstants.VIRTUAL_KEY
            "confirma" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
            "rechaza" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
            "largo" -> HapticFeedbackConstants.LONG_PRESS
            else -> return invoke.reject("tipo")
        }
        val w = web ?: return invoke.resolve()
        activity.runOnUiThread {
            w.performHapticFeedback(toque)
            invoke.resolve()
        }
    }

    @Command
    fun atras(invoke: Invoke) {
        val si = datos(invoke).atiende
        activity.runOnUiThread {
            atras.isEnabled = si
            invoke.resolve()
        }
    }

    /** Pedirlos es hacerse cargo de ellos. */
    @Command
    fun bordes(invoke: Invoke) {
        activity.runOnUiThread {
            if (!suyos) {
                suyos = true
                repinta()
            }
            invoke.resolve(JSObject.fromJSONObject(bordes))
        }
    }

    @Command
    fun abre(invoke: Invoke) {
        val url = datos(invoke).url
        if (Uri.parse(url).scheme?.lowercase() !in listOf("https", "http", "tel", "mailto", "geo", "sms", "whatsapp", "market")) return invoke.reject("esquema")
        activity.runOnUiThread { if (abreFuera(url)) invoke.resolve() else invoke.reject("nadie lo abre") }
    }

    @Command
    fun camaraEstado(invoke: Invoke) {
        invoke.resolve(JSObject().put("estado", permiso.estado()) as JSObject)
    }

    @Command
    fun camaraAjustes(invoke: Invoke) {
        activity.runOnUiThread {
            try {
                permiso.abreAjustes()
                invoke.resolve()
            } catch (_: ActivityNotFoundException) {
                invoke.reject("no hay ajustes")
            }
        }
    }

    /** No está en la lista de las pantallas: el binario lo recoge y lo comprueba antes de dárselo. */
    @Command
    fun enlaceToma(invoke: Invoke) {
        activity.runOnUiThread {
            val r = JSObject()
            r.put("url", enlace ?: JSONObject.NULL)
            enlace = null
            invoke.resolve(r)
        }
    }

    /** Por la base de datos de WorkManager: fuera del hilo de la interfaz. */
    @Command
    fun subidaPendiente(invoke: Invoke) {
        val si = datos(invoke).si
        Thread {
            try {
                Subida.pendiente(activity.applicationContext, si)
                invoke.resolve()
            } catch (e: Exception) {
                invoke.reject(e.javaClass.simpleName)
            }
        }.start()
    }

    @Command
    fun secretoLee(invoke: Invoke) {
        val r = JSObject()
        r.put("valor", secreto.lee(datos(invoke).clave) ?: JSONObject.NULL)
        invoke.resolve(r)
    }

    @Command
    fun secretoGuarda(invoke: Invoke) {
        val a = datos(invoke)
        val otra = a.clave == SESION && secreto.lee(SESION) != a.valor
        if (!secreto.guarda(a.clave, a.valor)) return invoke.reject("no se pudo guardar")
        if (a.clave != SESION) return invoke.resolve()
        Reloj.publica(activity.applicationContext)
        aparte {
            try { Avisos.cambia(activity.applicationContext, otra) } finally { invoke.resolve() }
            Avisos.arranca(activity.applicationContext, true)
        }
    }

    /** Al salir, los avisos puestos se van antes de contestar: quien entre después no los ve. */
    @Command
    fun secretoBorra(invoke: Invoke) {
        val clave = datos(invoke).clave
        secreto.borra(clave)
        if (clave != SESION) return invoke.resolve()
        Reloj.publica(activity.applicationContext)
        aparte {
            try { Avisos.sale(activity.applicationContext) } finally { invoke.resolve() }
        }
    }

    private fun estadoAvisos(): JSObject {
        Avisos.canales(activity)
        val estado = when {
            Avisos.seVe(activity) -> "dado"
            // Antes de Android 13 no hay pregunta: si no se ven, se apagaron en los ajustes.
            Build.VERSION.SDK_INT < 33 || permisoAvisos.dado() -> "nunca"
            else -> permisoAvisos.estado()
        }
        val canales = JSObject()
        Avisos.nombresDeCanal().forEach { canales.put(it, Avisos.canalPuesto(activity, it)) }
        return JSObject().apply {
            put("permiso", estado)
            put("canales", canales)
            put("despierta", Avisos.ficha(activity) != null)
        }
    }

    @Command
    fun avisosEstado(invoke: Invoke) = invoke.resolve(estadoAvisos())

    @Command
    fun avisosPide(invoke: Invoke) {
        if (Build.VERSION.SDK_INT >= 33 && !permisoAvisos.dado()) return requestPermissionForAlias("avisos", invoke, "avisosPedido")
        invoke.resolve(estadoAvisos())
    }

    @PermissionCallback
    private fun avisosPedido(invoke: Invoke) {
        val estado = estadoAvisos()
        aparte { Avisos.mira(activity.applicationContext, true) }
        invoke.resolve(estado)
    }

    /** `clave`: el canal, o vacío para los de la app. */
    @Command
    fun avisosAjustes(invoke: Invoke) {
        val canal = datos(invoke).clave
        Avisos.canales(activity)
        val i = Intent(if (canal.isEmpty()) Settings.ACTION_APP_NOTIFICATION_SETTINGS else Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
        if (canal.isNotEmpty()) i.putExtra(Settings.EXTRA_CHANNEL_ID, canal)
        activity.runOnUiThread {
            try {
                activity.startActivity(i)
                invoke.resolve()
            } catch (_: ActivityNotFoundException) {
                invoke.reject("no hay ajustes")
            }
        }
    }

    @Command
    fun avisosMira(invoke: Invoke) {
        aparte { Avisos.mira(activity.applicationContext, true) }
        invoke.resolve()
    }

    /** Los relojes de este teléfono con la app. Pregunta a los servicios de Google Play: fuera del hilo de la interfaz. */
    @Command
    fun relojEstado(invoke: Invoke) {
        Thread {
            try {
                invoke.resolve(JSObject().put("relojes", Reloj.puestos(activity)) as JSObject)
            } catch (e: Exception) {
                invoke.reject(e.javaClass.simpleName)
            }
        }.start()
    }

    /** Quita un reloj de este teléfono o lo vuelve a conectar. `clave`: el suyo de `relojEstado`. */
    @Command
    fun relojPon(invoke: Invoke) {
        val a = datos(invoke)
        if (a.clave.isEmpty()) return invoke.reject("reloj")
        Reloj.pon(activity, a.clave, a.si)
        invoke.resolve()
    }

    /** Lo que hace falta para saber si un APK es más nuevo. */
    @Command
    fun info(invoke: Invoke) {
        val p = activity.packageManager.getPackageInfo(activity.packageName, 0)
        val r = JSObject()
        r.put("versionCode", if (Build.VERSION.SDK_INT >= 28) p.longVersionCode else @Suppress("DEPRECATION") p.versionCode.toLong())
        invoke.resolve(r)
    }

    /** No está en la lista de las pantallas: solo lo llama el binario, con un archivo que él dejó en su carpeta. */
    @Command
    fun entregaArchivo(invoke: Invoke) {
        val a = datos(invoke)
        activity.runOnUiThread {
            try {
                val fallo = Entrega(activity).entrega(a.ruta, a.tipo, a.para == "abrir")
                invoke.resolve(JSObject().put("fallo", fallo ?: JSONObject.NULL) as JSObject)
            } catch (e: Exception) {
                invoke.reject(e.message ?: "no se pudo entregar")
            }
        }
    }

    /** No está en la lista de las pantallas: solo lo llama el binario, con un APK que él bajó y comprobó. */
    @Command
    fun instalaApk(invoke: Invoke) {
        val ruta = datos(invoke).ruta
        Thread {
            try {
                instalador.instala(ruta)
                invoke.resolve()
            } catch (e: Exception) {
                invoke.reject(e.message ?: "no se pudo instalar")
            }
        }.start()
    }
}
