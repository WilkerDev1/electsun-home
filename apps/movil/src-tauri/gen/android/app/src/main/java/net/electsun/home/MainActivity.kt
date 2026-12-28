package net.electsun.home

import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import net.electsun.plugin.Tema

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Antes que la ventana: con qué tema nace.
    Tema.alAbrir(this)
    // Debajo está el mismo logotipo: la de arranque se quita de golpe. Con la animación de Android desaparecía y volvía a salir.
    if (Build.VERSION.SDK_INT >= 31) splashScreen.setOnExitAnimationListener { it.remove() }
    // Volver desde «recientes», o que Android la vuelva a crear, trae el mismo intent de la primera vez: ese enlace ya se usó.
    if (savedInstanceState != null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) intent.data = null
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }
}
