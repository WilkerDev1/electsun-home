package net.electsun.plugin

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.io.ByteArrayInputStream
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

private const val TRABAJO = "electsun.subir"
private const val ORIGEN = "https://tauri.localhost"
/** Entre un intento y el siguiente: un minuto más cada vez. */
private const val PASO_S = 60L
/** Android corta un trabajo a los diez minutos. Antes, y ordenadamente. */
private const val TOPE_MS = 9 * 60_000L
/** Lo que tiene la página para dar señales de vida. */
private const val ARRANCA_MS = 30_000L

/**
 * Subir lo pendiente con la app cerrada. Las pantallas dicen si queda algo; con algo hay un trabajo único que espera a que haya
 * red, y sin nada no hay trabajo. Lo que se manda, en qué orden y qué pasa si no entra lo sabe la cola de siempre, en `subir.html`.
 */
object Subida {
    /** La app está delante: ya sube ella, y el trabajo espera. */
    @Volatile var delante = false
        private set
    private var queda = false
    /** Cuántas veces se dijo que quedaba algo. Si sube mientras se trabaja, lo nuevo puede no haberse visto. */
    private var pedidos = 0
    /** Cuántos corren. Uno anulado puede estar cerrando cuando empieza el siguiente. */
    private var trabajando = 0
    /** Lo paró la app: ya no queda nada, o salió quien estaba dentro. */
    private var anulado = false

    @Synchronized fun empieza(): Int { trabajando++; anulado = false; return pedidos }
    /** Verdadero si nadie pidió nada desde que empezó. */
    @Synchronized fun acaba(desde: Int): Boolean { trabajando--; return pedidos == desde }

    fun vuelve() { delante = true }

    /** La app deja de verse, quizá para siempre: con algo por subir, el trabajo empieza de cero y sin espera. */
    fun seVa(c: Context) {
        delante = false
        if (queda) Thread { try { if (!corre()) pendiente(c, true) } catch (e: Exception) { Log.w("electsun", "subir: ${e.javaClass.simpleName}") } }.start()
    }

    @Synchronized private fun corre() = trabajando > 0 && !anulado

    /** Si quedaba trabajo, empieza de cero: sin la espera que llevara acumulada. */
    @Synchronized fun repasa(c: Context) {
        if (WorkManager.getInstance(c).getWorkInfosForUniqueWork(TRABAJO).get().any { !it.state.isFinished } && !corre()) deNuevo(c)
    }

    /** Escribe en la base de WorkManager: fuera del hilo de la interfaz. */
    @Synchronized fun pendiente(c: Context, si: Boolean) {
        val w = WorkManager.getInstance(c)
        queda = si
        if (!si) {
            anulado = true
            w.cancelUniqueWork(TRABAJO).result.get()
            return
        }
        pedidos++
        // El que está en marcha lo verá al acabar, y no se le corta una foto a medias.
        if (corre()) return
        val acabando = w.getWorkInfosForUniqueWork(TRABAJO).get().any { it.state == WorkInfo.State.RUNNING }
        w.enqueueUniqueWork(TRABAJO, if (acabando) ExistingWorkPolicy.APPEND_OR_REPLACE else ExistingWorkPolicy.REPLACE, nuevo()).result.get()
    }

    /** Se fue la red a mitad. Uno nuevo en lugar del que corre: un reintento esperaría su turno aunque la red vuelva enseguida. */
    @Synchronized fun deNuevo(c: Context) {
        if (!anulado) WorkManager.getInstance(c).enqueueUniqueWork(TRABAJO, ExistingWorkPolicy.REPLACE, nuevo()).result.get()
    }

    private fun nuevo() = OneTimeWorkRequestBuilder<SubeLoPendiente>()
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        .setBackoffCriteria(BackoffPolicy.LINEAR, PASO_S, TimeUnit.SECONDS)
        // Lo pidió alguien y es corto: sin esto Android lo junta con otros y puede tardar media hora. Antes de Android 12 llevaría un aviso fijo.
        .apply { if (Build.VERSION.SDK_INT >= 31) setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST) }
        .build()
}

/**
 * El teléfono se reinició o se actualizó la app: vuelve lo pendiente por subir y vuelven los avisos. WorkManager tiene su propio receptor, pero lo enciende y lo apaga, y Android tarda unos
 * segundos en escribir ese cambio: si el teléfono se apaga de golpe justo después, el trabajo no vuelve. Este está siempre.
 */
class AlArrancar : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val espera = goAsync()
        Thread {
            try {
                try { Subida.repasa(c.applicationContext) } catch (_: Exception) { }
                try { Avisos.arranca(c.applicationContext, false) } catch (_: Exception) { }
            } finally {
                espera.finish()
            }
        }.start()
    }
}

class SubeLoPendiente(c: Context, p: WorkerParameters) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result {
        if (Subida.delante) return Result.retry()
        val desde = Subida.empieza()
        val t = SystemClock.elapsedRealtime()
        var dice = "cortado"
        var nadaNuevo = true
        try {
            val cual = Paginas.abre(applicationContext.dataDir.absolutePath)
            dice = if (cual == 0L) "para" else try {
                withContext(Dispatchers.Main) { withTimeoutOrNull(TOPE_MS) { sube(cual) } ?: "queda" }.also {
                    // La página se entera antes que Android de que no hay red: se le da un momento.
                    if (it == "queda") { delay(1500); if (sinRed()) Subida.deNuevo(applicationContext) }
                }
            } catch (e: CancellationException) {
                // Lo paró Android por quedarse sin red.
                if (sinRed()) withContext(NonCancellable + Dispatchers.IO) { Subida.deNuevo(applicationContext) }
                throw e
            } finally {
                Paginas.suelta(cual)
            }
        } finally {
            nadaNuevo = Subida.acaba(desde)
            // Cómo fue y nada más: ni qué se mandó ni de quién.
            Log.i("electsun", "subir: $dice en ${SystemClock.elapsedRealtime() - t} ms, intento $runAttemptCount")
        }
        // Si mientras tanto entró alguien o se anotó algo, lo que dijo la página ya es viejo.
        return if (dice == "queda" || !nadaNuevo) Result.retry() else Result.success()
    }

    private fun sinRed(): Boolean {
        val cm = applicationContext.getSystemService(ConnectivityManager::class.java)
        return cm.getNetworkCapabilities(cm.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) != true
    }

    /** Un WebView sin pantalla con esa página y nada más, hasta que conteste. */
    @SuppressLint("SetJavaScriptEnabled")
    private suspend fun sube(cual: Long): String {
        // Sin esto no hay forma de darle la sesión solo a nuestra página.
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return "para"
        val web = WebView(applicationContext)
        try {
            return suspendCancellableCoroutine { sigue ->
                val (servidor, politica) = Paginas.reglas(cual).split("\n", limit = 2)
                web.settings.apply {
                    javaScriptEnabled = true
                    domStorageEnabled = true
                    allowFileAccess = false
                    allowContentAccess = false
                    if (applicationContext.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                }
                web.webViewClient = Encierro(cual, servidor, politica, sigue)
                var arranco = false
                WebViewCompat.addWebMessageListener(web, "electsunSubida", setOf(ORIGEN)) { _, mensaje, _, principal, contesta ->
                    if (!principal) return@addWebMessageListener
                    when (val m = mensaje.data) {
                        "sesion" -> {
                            arranco = true
                            val caja = Secreto(applicationContext)
                            val sesion = caja.lee(SESION)
                            // Está y no se pudo leer: un fallo pasajero del teléfono, no que nadie haya entrado.
                            if (sesion == null && caja.tiene(SESION)) { if (sigue.isActive) sigue.resume("queda") } else contesta.postMessage(sesion ?: "")
                        }
                        "listo", "queda", "para" -> if (sigue.isActive) sigue.resume(m)
                    }
                }
                web.loadUrl("$ORIGEN/subir.html")
                // Unas pantallas rotas no tienen al teléfono despierto hasta el tope.
                Handler(Looper.getMainLooper()).postDelayed({ if (!arranco && sigue.isActive) sigue.resume("queda") }, ARRANCA_MS)
            }
        } finally {
            web.destroy()
        }
    }
}

/** La página solo carga lo suyo y solo habla con nuestra API. */
private class Encierro(private val cual: Long, private val servidor: String, private val politica: String, private val sigue: CancellableContinuation<String>) : WebViewClient() {
    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        val u = request.url
        if ("${u.scheme}://${u.encodedAuthority}" == ORIGEN) {
            val ruta = u.path ?: ""
            val b = Paginas.lee(cual, ruta) ?: return no()
            val tipo = if (ruta.endsWith(".html")) "text/html" else "text/javascript"
            return WebResourceResponse(tipo, "utf-8", 200, "OK", mapOf("Content-Security-Policy" to politica, "Cache-Control" to "no-store"), ByteArrayInputStream(b))
        }
        return if (u.toString().startsWith("$servidor/api/")) null else no()
    }

    private fun no() = WebResourceResponse("text/plain", null, 403, "Forbidden", emptyMap(), ByteArrayInputStream(ByteArray(0)))

    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

    /** Sin contestar que sí, al morir el proceso de la página Android cierra la app entera. */
    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        if (sigue.isActive) sigue.resume("queda")
        return true
    }
}
