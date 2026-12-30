package net.electsun.home.datos

import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.WearableListenerService
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import net.electsun.home.fuera.Fuera

/**
 * Lo que el teléfono deja dicho, con la app abierta o cerrada. La sesión: si cambió la persona, lo de la anterior se borra. Un cambio: empezó o
 * terminó un aviso, y toca mirar ya. El reloj no pone notificación propia: Android ya copia la del teléfono.
 */
class OyeTelefono : WearableListenerService() {
    override fun onDataChanged(e: DataEventBuffer) {
        for (x in e) {
            // Quitado del todo es que se desinstaló la app del teléfono: no se sabe quién hay y se deja lo guardado.
            if (x.type != DataEvent.TYPE_CHANGED) continue
            when (x.dataItem.uri.path) {
                SESION -> { val s = x.dataItem.data?.let { runCatching { json.decodeFromString<SesionTelefono>(it.decodeToString()) }.getOrNull() } ?: continue; runBlocking { withTimeoutOrNull(20_000) { Central.de(applicationContext).avisa(s) } }; Fuera.refresca(this) }
                CAMBIO -> runBlocking { Fuera.cambio(applicationContext) }
            }
        }
    }
}
