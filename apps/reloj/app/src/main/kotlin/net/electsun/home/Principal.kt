package net.electsun.home

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.runtime.CompositionLocalProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.wear.compose.foundation.LocalAmbientModeManager
import androidx.wear.compose.foundation.rememberAmbientModeManager
import net.electsun.home.ui.Tema

class Principal : ComponentActivity() {
    private val v by viewModels<Vista>()
    override fun onCreate(b: Bundle?) {
        installSplashScreen(); super.onCreate(b); if (b == null) escena(intent)
        setContent { CompositionLocalProvider(LocalAmbientModeManager provides rememberAmbientModeManager()) { Tema { App(v) } } }
    }
    /** Desde una tarjeta o la esfera, estando ya abierta: a la portada. */
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); escena(i); v.alInicio() }
    override fun onStop() { super.onStop(); v.sale() }
    /** `--es escena apagon`: datos de mentira, solo en depuración. `--es escena no` vuelve a los de verdad. */
    private fun escena(i: Intent) { if (BuildConfig.DEBUG) i.getStringExtra("escena")?.let { e -> v.ponEscena(e.takeIf { it != "no" }); v.central.cambio.value++ } }
}
