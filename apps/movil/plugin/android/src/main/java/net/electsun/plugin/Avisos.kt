package net.electsun.plugin

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.security.MessageDigest
import java.time.Instant
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

private const val TRABAJO = "electsun.avisos"
private const val RELOJ = "electsun.avisos.reloj"
private const val PREFERENCIAS = "electsun.avisos"
private const val GRUPO = "electsun.avisos"
private const val RESUMEN = "electsun.resumen"
/** Cada aviso se distingue por su etiqueta, que es su número. */
private const val ID = 1
/** Desde dos: si no los agrupa la app, los agrupa Android a su manera, y al tocar ese grupo los borra sin decirlo. */
private const val AGRUPA = 2
/** Android deja hasta 50 avisos por app: se ponen los más nuevos. */
private const val TOPE = 24
/** En el intent con el que un aviso abre la app. */
internal const val AVISO = "net.electsun.aviso"
/** Si el servidor perdió el apunte (una copia vuelta atrás), se le repite al día. */
private const val APUNTE_DURA_MS = 24 * 3600_000L
/** Sin red se vuelve a probar solo unas veces: después queda el reloj. */
private const val INTENTOS = 6

private class Canal(val id: String, val nombre: String, val importancia: Int)

/** Uno por cómo suena, no por de qué va (`docs/avisos.md`). El tema se elige en la app. */
private val CANALES = listOf(
    Canal("mio", "Lo mío", NotificationManagerCompat.IMPORTANCE_HIGH),
    Canal("grave", "Fallas graves", NotificationManagerCompat.IMPORTANCE_HIGH),
    Canal("aviso", "Avisos", NotificationManagerCompat.IMPORTANCE_DEFAULT),
    Canal("trabajo", "Trabajo", NotificationManagerCompat.IMPORTANCE_DEFAULT),
    Canal("silencio", "En silencio", NotificationManagerCompat.IMPORTANCE_LOW),
)

/**
 * Los avisos del teléfono. Un solo camino: despertar (Firebase, el reloj, el arranque o las pantallas), pedir los que siguen sin
 * ver con la sesión guardada, poner los que vengan y quitar los que ya no. Sin pantalla ni WebView: qué se pone lo decide
 * `nucleo::avisos`, y aquí solo se pinta.
 */
object Avisos {
    /** Poner, quitar y olvidar, de uno en uno. */
    private val candado = Any()
    /** El reloj y el suelto pueden coincidir: una vuelta cada vez, para que una lista vieja no tape a la nueva. */
    private val vuelta = Any()
    /** Sube al entrar y al salir: lo que se pidió antes ya no se pone. */
    @Volatile private var tanda = 0

    private fun caja(c: Context) = c.getSharedPreferences(PREFERENCIAS, Context.MODE_PRIVATE)

    /** Con la que Firebase despierta este teléfono. Nula: pregunta él. */
    fun ficha(c: Context): String? = if (Mensajeria.hay) caja(c).getString("ficha", null) else null

    fun ponFicha(c: Context, ficha: String?) {
        if (ficha == caja(c).getString("ficha", null)) return
        caja(c).edit().putString("ficha", ficha).commit()
        if (!Secreto(c).tiene(SESION)) return
        reloj(c)
        mira(c, false)
    }

    private fun nucleo(c: Context, orden: String, datos: JSONObject = JSONObject()) =
        JSONObject(Nucleo.avisos(orden, datos.put("carpeta", c.filesDir.absolutePath).toString()))

    private fun fallo(r: JSONObject): String? = if (r.isNull("fallo")) null else r.getString("fallo")

    fun canales(c: Context) = NotificationManagerCompat.from(c).createNotificationChannelsCompat(
        CANALES.map { NotificationChannelCompat.Builder(it.id, it.importancia).setName(it.nombre).build() },
    )

    fun canalPuesto(c: Context, id: String) =
        NotificationManagerCompat.from(c).getNotificationChannelCompat(id)?.importance != NotificationManagerCompat.IMPORTANCE_NONE

    fun nombresDeCanal() = CANALES.map { it.id }

    /** El teléfono deja poner avisos de la app. */
    fun seVe(c: Context) = NotificationManagerCompat.from(c).areNotificationsEnabled()

    /** Con sesión: canales, reloj, ficha y preguntar. Sin ella no queda nada en marcha. Fuera del hilo de la interfaz. */
    fun arranca(c: Context, urgente: Boolean) {
        canales(c)
        if (!Secreto(c).tiene(SESION)) return paraReloj(c)
        reloj(c)
        Mensajeria.registra(c)
        mira(c, urgente)
    }

    /**
     * Se guardó una sesión. Con otra distinta, lo puesto se va ya, sin esperar a que el servidor diga de quién es: puede ser de
     * otra persona. Si es la misma, la vuelta siguiente lo pone otra vez sin sonar.
     */
    fun cambia(c: Context, otra: Boolean) = synchronized(candado) {
        tanda++
        if (otra) {
            NotificationManagerCompat.from(c).cancelAll()
            caja(c).edit().remove("barra").commit()
        }
    }

    /** Se salió: fuera los avisos puestos, la ficha y lo que quedara en marcha. */
    fun sale(c: Context) {
        synchronized(candado) {
            tanda++
            olvida(c)
        }
        WorkManager.getInstance(c).cancelUniqueWork(TRABAJO).result.get()
        paraReloj(c)
    }

    private fun olvida(c: Context) {
        NotificationManagerCompat.from(c).cancelAll()
        nucleo(c, "olvida")
        caja(c).edit().clear().commit()
    }

    /** Preguntar ya, en cuanto haya red. */
    @Synchronized fun mira(c: Context, urgente: Boolean) {
        if (!Secreto(c).tiene(SESION)) return
        val w = WorkManager.getInstance(c)
        val hay = w.getWorkInfosForUniqueWork(TRABAJO).get().filter { !it.state.isFinished }
        // Ya hay uno detrás del que corre: verá lo nuevo.
        if (hay.any { it.state == WorkInfo.State.BLOCKED }) return
        val como = if (hay.any { it.state == WorkInfo.State.RUNNING }) ExistingWorkPolicy.APPEND_OR_REPLACE else ExistingWorkPolicy.REPLACE
        val uno = OneTimeWorkRequestBuilder<MiraAvisos>()
            .setConstraints(conRed())
            .addTag(TRABAJO)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            // Como en `Subida`: antes de Android 12 un trabajo urgente llevaría un aviso fijo.
            .apply { if (urgente && Build.VERSION.SDK_INT >= 31) setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST) }
            .build()
        w.enqueueUniqueWork(TRABAJO, como, uno).result.get()
    }

    private fun conRed() = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    /** El de repuesto: cada 15 minutos (lo mínimo que deja Android) sin ficha; con ella, cada hora. */
    private fun reloj(c: Context) {
        val minutos = if (ficha(c) == null) 15L else 60L
        WorkManager.getInstance(c).enqueueUniquePeriodicWork(
            RELOJ, ExistingPeriodicWorkPolicy.UPDATE,
            PeriodicWorkRequestBuilder<MiraAvisos>(minutos, TimeUnit.MINUTES).setConstraints(conRed()).build(),
        ).result.get()
    }

    private fun paraReloj(c: Context) {
        WorkManager.getInstance(c).cancelUniqueWork(RELOJ).result.get()
    }

    /** La sesión ya no vale: fuera todo y no se insiste. */
    private fun vencida(c: Context): String {
        synchronized(candado) { olvida(c) }
        paraReloj(c)
        Reloj.publica(c)
        return "sesion"
    }

    /** Una vuelta entera. Contesta cómo fue: `bien`, `red`, `sesion`, `otro`. */
    fun pregunta(c: Context): String = synchronized(vuelta) { unaVuelta(c) }

    private fun unaVuelta(c: Context): String {
        val secreto = Secreto(c)
        if (!secreto.tiene(SESION)) {
            synchronized(candado) { olvida(c) }
            paraReloj(c)
            return "sin sesión"
        }
        // Está y no se pudo leer: un fallo pasajero del teléfono.
        val sesion = secreto.lee(SESION) ?: return "red"
        val mia = tanda
        // Si al entrar no hubo señal, se vuelve a pedir: llega a `ponFicha` cuando la den.
        if (ficha(c) == null) Mensajeria.registra(c)
        if (apunta(c, sesion) == "sesion" && mia == tanda) return vencida(c)
        val r = nucleo(c, "pide", JSONObject().put("sesion", sesion))
        synchronized(candado) {
            // Mientras tanto se salió o entró otro: esto ya no es de nadie.
            if (mia != tanda || secreto.lee(SESION) != sesion) return "cambió"
            if (fallo(r) == null) {
                pinta(c, nucleo(c, "aplica", JSONObject().put("sesion", sesion).put("respuesta", r).put("se_ve", seVe(c))))
                return "bien"
            }
        }
        return if (fallo(r) == "sesion") vencida(c) else fallo(r)!!
    }

    /** `POST /yo/aparatos`: al entrar, al cambiar la ficha, al actualizar la app y una vez al día. Contesta el fallo, si lo hubo. */
    private fun apunta(c: Context, sesion: String): String? {
        val ficha = ficha(c)
        val version = c.packageManager.getPackageInfo(c.packageName, 0).versionName
        val marca = MessageDigest.getInstance("SHA-256").digest("$sesion|$ficha|$version".toByteArray()).joinToString("") { "%02x".format(it) }
        val caja = caja(c)
        if (caja.getString("apuntado", null) == marca && System.currentTimeMillis() - caja.getLong("apuntadoA", 0) in 0 until APUNTE_DURA_MS) return null
        val f = fallo(nucleo(c, "apunta", JSONObject().put("sesion", sesion).put("ficha", ficha ?: JSONObject.NULL)))
        // Con «otro» el servidor no lo admite: repetirlo enseguida no lo cambia.
        if (f == null || f == "otro") caja.edit().putString("apuntado", marca).putLong("apuntadoA", System.currentTimeMillis()).commit()
        return f
    }

    /** Tocado o descartado (sin número, todos). Se apunta y se le dice al servidor cuando haya red. */
    fun visto(c: Context, numero: Long?) {
        synchronized(candado) {
            val datos = JSONObject().put("numeros", numero?.let { JSONArray().put(it) } ?: JSONObject.NULL)
            val quedan = nucleo(c, "visto", datos).optInt("quedan")
            val nm = NotificationManagerCompat.from(c)
            if (numero != null) nm.cancel(numero.toString(), ID)
            if (quedan == 0) nm.cancel(RESUMEN, ID)
        }
        mira(c, false)
    }

    /** Cambia cuando el teléfono vacía la barra él solo: al reiniciarse y al actualizar la app. */
    private fun barra(c: Context): String {
        val arranques = Settings.Global.getInt(c.contentResolver, Settings.Global.BOOT_COUNT, 0)
        return "$arranques|${c.packageManager.getPackageInfo(c.packageName, 0).lastUpdateTime}"
    }

    /**
     * `{ pon, quita }` a la barra del teléfono. El que ya estaba y no cambió ni se toca ni vuelve a sonar. El que falta solo se
     * repone si lo quitó el teléfono o el cambio de sesión: si no, lo quitó quien lo tiene en la mano.
     */
    @SuppressLint("MissingPermission")
    private fun pinta(c: Context, plan: JSONObject) {
        val nm = NotificationManagerCompat.from(c)
        val quita = plan.getJSONArray("quita")
        for (i in 0 until quita.length()) nm.cancel(quita.getLong(i).toString(), ID)
        val pon = plan.getJSONArray("pon")
        // Empezó o terminó algo: que la esfera del reloj no espere a su turno. El aviso en sí lo pasa Android solo.
        if (quita.length() > 0 || (0 until pon.length()).any { pon.getJSONObject(it).getBoolean("nuevo") }) Reloj.cambia(c)
        if (pon.length() == 0) return nm.cancel(RESUMEN, ID)
        if (!seVe(c)) return
        canales(c)
        val esta = barra(c)
        val repone = caja(c).getString("barra", null) != esta
        val puestos = c.getSystemService(NotificationManager::class.java).activeNotifications.mapNotNullTo(HashSet()) { it.tag }
        val seVen = JSONArray()
        // Vienen del más nuevo al más viejo: se ponen al revés para que el último quede arriba.
        for (i in pon.length() - 1 downTo 0) {
            val a = pon.getJSONObject(i)
            val numero = a.getLong("numero")
            if (i >= TOPE) {
                nm.cancel(numero.toString(), ID)
                continue
            }
            val nuevo = a.getBoolean("nuevo")
            val puesto = numero.toString() in puestos
            if (nuevo || (repone && !puesto)) nm.notify(numero.toString(), ID, aviso(c, numero, a, nuevo))
            if (nuevo || repone || puesto) seVen.put(a)
        }
        if (repone) caja(c).edit().putString("barra", esta).commit()
        if (seVen.length() >= AGRUPA) nm.notify(RESUMEN, ID, resumen(c, seVen)) else nm.cancel(RESUMEN, ID)
    }

    private fun base(c: Context, canal: String) = NotificationCompat.Builder(c, canal)
        .setSmallIcon(icono(c))
        .setGroup(GRUPO)
        // Suena cada aviso, no el resumen.
        .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)

    private fun aviso(c: Context, numero: Long, a: JSONObject, nuevo: Boolean): Notification {
        val canal = a.getString("canal")
        val texto = a.getString("texto")
        val cuando = runCatching { Instant.parse(a.getString("hora")).toEpochMilli() }.getOrDefault(System.currentTimeMillis())
        // En la pantalla bloqueada, si el teléfono esconde lo delicado: que hay un aviso y nada más.
        val publica = base(c, canal).setContentTitle("Aviso nuevo").setWhen(cuando).setShowWhen(true).build()
        return base(c, canal)
            .setContentTitle(a.getString("titulo"))
            .apply { if (texto.isNotEmpty()) setContentText(texto).setStyle(NotificationCompat.BigTextStyle().bigText(texto)) }
            .setWhen(cuando)
            .setShowWhen(true)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publica)
            .setContentIntent(abre(c, numero, a.getString("enlace")))
            .setDeleteIntent(fuera(c, numero))
            .setAutoCancel(true)
            .setSilent(!nuevo)
            .build()
    }

    /** Va en el canal que más avisa de los que agrupa, para no quedar en la parte callada. */
    private fun resumen(c: Context, pon: JSONArray): Notification {
        val suyos = (0 until pon.length()).mapTo(HashSet()) { pon.getJSONObject(it).getString("canal") }
        val canal = CANALES.firstOrNull { it.id in suyos }?.id ?: "aviso"
        val cuantos = pon.length()
        return base(c, canal)
            .setContentTitle("$cuantos avisos")
            .setGroupSummary(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(PendingIntent.getActivity(c, 0, c.packageManager.getLaunchIntentForPackage(c.packageName)!!, PendingIntent.FLAG_IMMUTABLE))
            .setDeleteIntent(fuera(c, null))
            .build()
    }

    /** Abre la app como un enlace de nuestro servidor: la recoge `ElectsunPlugin` y sigue por `enlace.toma()`. */
    private fun abre(c: Context, numero: Long, enlace: String): PendingIntent {
        val i = c.packageManager.getLaunchIntentForPackage(c.packageName)!!
        i.action = Intent.ACTION_VIEW
        i.removeCategory(Intent.CATEGORY_LAUNCHER)
        i.data = Uri.parse(enlace)
        i.putExtra(AVISO, numero)
        return PendingIntent.getActivity(c, numero.hashCode(), i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private fun fuera(c: Context, numero: Long?): PendingIntent {
        // La dirección distingue un aviso de otro: con los extras, Android daría el mismo para todos.
        val i = Intent(c, AvisoFuera::class.java).setData(Uri.parse("electsun-aviso:${numero ?: "todos"}"))
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    /** El de una tinta, que está en la app y se nombra en su manifiesto. */
    private fun icono(c: Context): Int =
        c.packageManager.getApplicationInfo(c.packageName, PackageManager.GET_META_DATA).metaData?.getInt("net.electsun.icono_aviso")?.takeIf { it != 0 }
            ?: c.applicationInfo.icon
}

class MiraAvisos(c: Context, p: WorkerParameters) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val dice = try { Avisos.pregunta(applicationContext) } catch (e: Exception) { e.javaClass.simpleName }
        // Cómo fue y nada más: ni qué llegó ni de quién.
        Log.i("electsun", "avisos: $dice, intento $runAttemptCount")
        // El reloj vuelve solo a su hora. El suelto reintenta un rato.
        if (dice == "red" && TRABAJO in tags && runAttemptCount < INTENTOS) Result.retry() else Result.success()
    }
}

/** Descartó un aviso, o el grupo entero. */
class AvisoFuera : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val numero = i.data?.schemeSpecificPart
        val espera = goAsync()
        Thread {
            try {
                if (numero == "todos") Avisos.visto(c.applicationContext, null)
                else numero?.toLongOrNull()?.let { Avisos.visto(c.applicationContext, it) }
            } catch (e: Exception) {
                Log.w("electsun", "avisos: ${e.javaClass.simpleName}")
            } finally {
                espera.finish()
            }
        }.start()
    }
}
