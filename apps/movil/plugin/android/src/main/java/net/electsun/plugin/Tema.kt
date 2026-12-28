package net.electsun.plugin

import android.app.AlarmManager
import android.app.PendingIntent
import android.app.UiModeManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Build
import androidx.appcompat.app.AppCompatDelegate
import java.util.Calendar
import java.util.TimeZone

/** Si a ese minuto del día es de noche. */
internal fun nocheA(minuto: Int, amanece: Int, anochece: Int) = minuto < amanece || minuto >= anochece

/** Cuántos minutos faltan para el próximo cambio, siempre más de cero. */
internal fun faltan(minuto: Int, amanece: Int, anochece: Int) = listOf(amanece, anochece).minOf { ((it - minuto - 1).mod(1440)) + 1 }

/**
 * El tema de la app, para lo que se pinta antes que la página: la ventana, el arranque y `prefers-color-scheme`. Lo dicen las pantallas y aquí se
 * recuerda. Desde Android 12 lo guarda el sistema (`setApplicationNightMode`) y vale también para la pantalla de arranque. Si va según la hora, una
 * alarma sin prisa lo cambia al amanecer y al anochecer con la app cerrada. Antes de Android 12 la primera ventana sigue al teléfono.
 */
object Tema {
    private fun caja(c: Context) = c.getSharedPreferences("tema", Context.MODE_PRIVATE)

    private fun minuto() = Calendar.getInstance(TimeZone.getTimeZone("America/Santo_Domingo")).let { it.get(Calendar.HOUR_OF_DAY) * 60 + it.get(Calendar.MINUTE) }

    /** Nulo: las pantallas aún no lo dijeron nunca, y manda el teléfono. */
    private fun noche(c: Context): Boolean? {
        val p = caja(c)
        if (!p.contains("noche")) return null
        val a = p.getInt("amanece", -1)
        return if (a < 0) p.getBoolean("noche", false) else nocheA(minuto(), a, p.getInt("anochece", 1440))
    }

    /** `ahora`: el que se ve en este momento, que puede tardar un poco en seguir a la hora. */
    fun guarda(c: Context, ahora: Boolean, amanece: Int, anochece: Int) {
        caja(c).edit().putBoolean("noche", ahora).putInt("amanece", amanece).putInt("anochece", anochece).apply()
        pon(c, ahora)
        avisa(c)
    }

    /** Antes de crear la ventana. Desde Android 12 no hay nada que hacer: lo recuerda el sistema, y aquí cada milisegundo se nota. */
    fun alAbrir(c: Context) {
        if (Build.VERSION.SDK_INT < 31) pon(c, noche(c) ?: return)
    }

    /** El de la ventana que se acaba de crear. */
    fun puesto(c: Context) = (if (Build.VERSION.SDK_INT < 31) noche(c) else null)
        ?: (c.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES)

    /** Llegó la hora de cambiar. */
    fun cambia(c: Context) {
        pon(c, noche(c) ?: return)
        avisa(c)
    }

    private fun pon(c: Context, noche: Boolean) {
        if (Build.VERSION.SDK_INT >= 31) {
            c.getSystemService(UiModeManager::class.java).setApplicationNightMode(if (noche) UiModeManager.MODE_NIGHT_YES else UiModeManager.MODE_NIGHT_NO)
        } else {
            AppCompatDelegate.setDefaultNightMode(if (noche) AppCompatDelegate.MODE_NIGHT_YES else AppCompatDelegate.MODE_NIGHT_NO)
        }
    }

    private fun avisa(c: Context) {
        if (Build.VERSION.SDK_INT < 31) return
        val alarmas = c.getSystemService(AlarmManager::class.java)
        val aviso = PendingIntent.getBroadcast(c, 0, Intent(c, CambiaTema::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val p = caja(c)
        val amanece = p.getInt("amanece", -1)
        if (amanece < 0) return alarmas.cancel(aviso)
        alarmas.setWindow(AlarmManager.RTC, System.currentTimeMillis() + faltan(minuto(), amanece, p.getInt("anochece", 1440)) * 60_000L, 15 * 60_000L, aviso)
    }
}

class CambiaTema : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) = Tema.cambia(c)
}
