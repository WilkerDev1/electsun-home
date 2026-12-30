package net.electsun.home

import kotlinx.coroutines.launch
import net.electsun.home.fuera.Guarda
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.runtime.CompositionLocalProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.wear.compose.foundation.LocalAmbientModeManager
import androidx.wear.compose.foundation.rememberAmbientModeManager
import net.electsun.home.nucleo.alturaSol
import net.electsun.home.ui.Tema
import net.electsun.home.ui.graficas.Estreno

class Principal : ComponentActivity() {
    private val v by viewModels<Vista>()
    override fun onCreate(b: Bundle?) {
        val icono = installSplashScreen(); super.onCreate(b); if (!v.central.deMentira) v.central.aparte.launch { Guarda.pon(applicationContext) }; if (b == null) { escena(intent); v.estreno = Estreno(alturaSol(v.central.ahora()).toFloat()) }
        // El icono del sistema se quita de golpe: debajo ya está el mismo, dibujado por la app, y de ahí sale la portada.
        icono.setOnExitAnimationListener { s -> v.estreno?.let { e -> val lado = runCatching { s.iconView.width }.getOrDefault(0); if (lado > 0) e.logo = lado / resources.displayMetrics.density; e.anda = true }; s.remove() }
        setContent { CompositionLocalProvider(LocalAmbientModeManager provides rememberAmbientModeManager()) { Tema { App(v) } } }
    }
    /** Desde una tarjeta o la esfera, estando ya abierta: a la portada. */
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); escena(i); v.alInicio() }
    override fun onStop() { super.onStop(); v.sale() }
    /** `--es escena apagon`: datos de mentira, solo en depuración. `--es escena no` vuelve a los de verdad. */
    private fun escena(i: Intent) { if (BuildConfig.ESCENAS) i.getStringExtra("escena")?.let { e -> v.ponEscena(e.takeIf { it != "no" }); v.central.cambio.value++ } }
}
