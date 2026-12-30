package net.electsun.home.fuera

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import net.electsun.home.datos.Central
import java.util.concurrent.TimeUnit

/** Cada tres horas, con red: la semana del sistema de la esfera queda guardada, y si el reloj aún no tiene su sesión, la consigue. */
class Guarda(ctx: Context, p: WorkerParameters) : CoroutineWorker(ctx, p) {
    override suspend fun doWork(): Result {
        Central.de(applicationContext).entraSolo()
        Fuera.guarda(applicationContext)
        return Result.success()
    }
    companion object {
        fun pon(ctx: Context) {
            val como = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).setRequiresBatteryNotLow(true).build()
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("semana", ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<Guarda>(3, TimeUnit.HOURS).setConstraints(como).build())
        }
    }
}
