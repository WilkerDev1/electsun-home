package net.electsun.home.fuera

import android.app.ActivityManager
import android.content.Context
import android.os.SystemClock

/**
 * Los primeros minutos tras encenderlo, el reloj arranca todo lo suyo a la vez y casi no le queda procesador ni memoria: en un Watch 6 se cuelga hasta
 * el propio sistema. Mientras dura, la app abre igual, pero sin lo que no hace falta: ni el arranque dibujado, ni lo que gira sin parar, ni trabajo de fondo.
 */
object Calma {
    private const val RATO = 4 * 60_000L
    fun recienEncendido(desdeElArranque: Long = SystemClock.elapsedRealtime()) = desdeElArranque < RATO
    fun hace(ctx: Context) = recienEncendido() || ActivityManager.MemoryInfo().also { ctx.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }.lowMemory
}
