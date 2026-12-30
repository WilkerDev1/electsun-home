package net.electsun.home.fuera

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.withTimeoutOrNull
import net.electsun.home.datos.Central
import java.util.concurrent.TimeUnit

/**
 * Cuatro veces al día, con red y batería: la semana del sistema de la esfera queda guardada, y si el reloj aún no tiene su sesión, la consigue. Si no
 * puede, espera a la siguiente: nunca reintenta. No se pide que esté cargando ni que haya wifi: con el teléfono cerca el reloj apaga el suyo, y lo que se
 * guardara de noche llegaría viejo a la tarde.
 */
class Guarda(ctx: Context, p: WorkerParameters) : CoroutineWorker(ctx, p) {
    override suspend fun doWork(): Result {
        withTimeoutOrNull(45_000) { Central.de(applicationContext).entraSolo() }
        Fuera.guarda(applicationContext)
        return Result.success()
    }
    companion object {
        fun pon(ctx: Context) {
            val como = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).setRequiresBatteryNotLow(true).build()
            // Con tres horas de margen, Android lo junta con otro trabajo en vez de despertar el reloj para esto. `UPDATE`: el que dejó la 0.3.0 iba cada tres.
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("semana", ExistingPeriodicWorkPolicy.UPDATE, PeriodicWorkRequestBuilder<Guarda>(6, TimeUnit.HOURS, 3, TimeUnit.HOURS).setConstraints(como).build())
        }
    }
}
