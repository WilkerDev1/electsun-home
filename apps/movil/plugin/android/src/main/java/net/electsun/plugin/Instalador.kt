package net.electsun.plugin

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import java.io.File
import java.security.MessageDigest

private const val ACCION = "net.electsun.home.INSTALA"

/**
 * Pone un APK ya bajado y con la huella comprobada. Además, tiene que ser esta misma app, más nueva y firmada con el
 * **mismo certificado** que la puesta. Desde Android 12 puede entrar sin preguntar; si el teléfono pide confirmar, se le enseña.
 */
class Instalador(private val activity: Activity, private val avisa: (String, String?) -> Unit) {
    private var oyendo = false

    fun instala(ruta: String) {
        val apk = File(ruta).canonicalFile
        require(apk.path.startsWith(activity.dataDir.canonicalPath + File.separator) && apk.isFile) { "fuera de la app" }
        comprueba(apk)
        oye()

        val instalador = activity.packageManager.packageInstaller
        val parametros = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        parametros.setAppPackageName(activity.packageName)
        parametros.setSize(apk.length())
        if (Build.VERSION.SDK_INT >= 31) parametros.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        val id = instalador.createSession(parametros)
        instalador.openSession(id).use { sesion ->
            try {
                sesion.openWrite("electsun.apk", 0, apk.length()).use { a ->
                    apk.inputStream().use { it.copyTo(a) }
                    sesion.fsync(a)
                }
                val aviso = Intent(ACCION).setPackage(activity.packageName)
                val banderas = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                sesion.commit(PendingIntent.getBroadcast(activity, id, aviso, banderas).intentSender)
            } catch (e: Exception) {
                sesion.abandon()
                throw e
            }
        }
    }

    private fun comprueba(apk: File) {
        val pm = activity.packageManager
        val nuevo = pm.getPackageArchiveInfo(apk.path, PackageManager.GET_SIGNING_CERTIFICATES) ?: error("no es un APK")
        val puesto = pm.getPackageInfo(activity.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        require(nuevo.packageName == activity.packageName) { "es otra app" }
        require(version(nuevo) > version(puesto)) { "no es más nuevo" }
        val firmas = certificados(puesto)
        require(firmas.isNotEmpty() && certificados(nuevo) == firmas) { "certificado distinto" }
    }

    private fun version(p: PackageInfo): Long = if (Build.VERSION.SDK_INT >= 28) p.longVersionCode else @Suppress("DEPRECATION") p.versionCode.toLong()

    private fun certificados(p: PackageInfo): Set<String> = p.signingInfo?.apkContentsSigners
        ?.map { f -> MessageDigest.getInstance("SHA-256").digest(f.toByteArray()).joinToString("") { "%02x".format(it) } }
        ?.toSet() ?: emptySet()

    private fun oye() {
        if (oyendo) return
        val receptor = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                when (val estado = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                    PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                        val pregunta: Intent? = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                        else @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_INTENT)
                        if (pregunta != null) activity.startActivity(pregunta)
                        avisa("pide", null)
                    }
                    PackageInstaller.STATUS_SUCCESS -> avisa("bien", null)
                    else -> {
                        val mensaje = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
                        Log.w("electsun", "instalar: $estado $mensaje")
                        avisa("mal", mensaje)
                    }
                }
            }
        }
        ContextCompat.registerReceiver(activity.applicationContext, receptor, IntentFilter(ACCION), ContextCompat.RECEIVER_NOT_EXPORTED)
        oyendo = true
    }
}
