package net.electsun.plugin

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Firebase, solo para despertar: por Google no pasa más que un número. Sin `google-services.json` (el repositorio es público):
 * los cuatro valores entran al compilar (`build.gradle.kts`). Sin ellos no se toca nada de Firebase.
 */
object Mensajeria {
    val hay = listOf(BuildConfig.FIREBASE_PROYECTO, BuildConfig.FIREBASE_APP, BuildConfig.FIREBASE_CLAVE, BuildConfig.FIREBASE_REMITENTE).all { it.isNotEmpty() }

    fun inicia(c: Context) {
        if (!hay || FirebaseApp.getApps(c).isNotEmpty()) return
        FirebaseApp.initializeApp(
            c,
            FirebaseOptions.Builder()
                .setProjectId(BuildConfig.FIREBASE_PROYECTO)
                .setApplicationId(BuildConfig.FIREBASE_APP)
                .setApiKey(BuildConfig.FIREBASE_CLAVE)
                .setGcmSenderId(BuildConfig.FIREBASE_REMITENTE)
                .build(),
        )
    }

    /** Pide (o renueva) la ficha: llega a `Despertador.onRegistered`. Sin Play Services no hay, y el teléfono pregunta solo. */
    fun registra(c: Context) {
        if (!hay) return
        try {
            inicia(c)
            FirebaseMessaging.getInstance().register().addOnFailureListener { Log.w("electsun", "avisos: Firebase no dio ficha (${it.javaClass.simpleName})") }
        } catch (e: Exception) {
            Log.w("electsun", "avisos: Firebase no arrancó (${e.javaClass.simpleName})")
        }
    }
}

/** Arranca Firebase con el proceso, antes que cualquier mensaje. Ocupa el sitio del suyo, que lee un archivo que aquí no hay. */
class ArrancaFirebase : ContentProvider() {
    override fun onCreate(): Boolean {
        try {
            context?.let(Mensajeria::inicia)
        } catch (e: Exception) {
            Log.w("electsun", "avisos: Firebase no arrancó (${e.javaClass.simpleName})")
        }
        return true
    }

    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?) = null
    override fun getType(uri: Uri): String? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = 0
}

/** Lo que llega por Firebase. No trae nada que enseñar: se pregunta a nuestro servidor. */
class Despertador : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        val urgente = message.priority == RemoteMessage.PRIORITY_HIGH
        Log.i("electsun", "avisos: mensaje, ${if (urgente) "urgente" else "sin prisa"}")
        Avisos.mira(applicationContext, urgente)
    }

    override fun onDeletedMessages() = Avisos.mira(applicationContext, false)

    override fun onRegistered(installationId: String) = Avisos.ponFicha(applicationContext, installationId)

    override fun onUnregistered(installationId: String) = Avisos.ponFicha(applicationContext, null)
}
