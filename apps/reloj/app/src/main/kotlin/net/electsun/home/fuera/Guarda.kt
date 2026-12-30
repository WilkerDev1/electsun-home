package net.electsun.home.fuera

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import net.electsun.home.datos.Central

/**
 * Cuatro veces al día, con red y batería: la semana del sistema de la esfera queda guardada, y si el reloj aún no tiene su sesión, la consigue. Si no
 * puede, espera a la siguiente: nunca reintenta. No se pide que esté cargando ni que haya wifi: con el teléfono cerca el reloj apaga el suyo, y lo que se
 * guardara de noche llegaría viejo a la tarde.
 *
 * Con el `JobScheduler` de Android y no con WorkManager: el sistema recuerda el encargo al apagarse, y la app no tiene que levantarse con el reloj ni abrir
 * una base de datos en cada arranque para volver a apuntarlo.
 */
class Guarda : JobService() {
    private val aparte = CoroutineScope(SupervisorJob() + Dispatchers.Default); private var va: Job? = null
    override fun onStartJob(p: JobParameters): Boolean {
        // Tocaba con el reloj apagado y cae justo al encenderlo: que espere.
        if (Calma.recienEncendido()) { jobFinished(p, true); return true }
        va = aparte.launch {
            try { withTimeoutOrNull(45_000) { Central.de(applicationContext).entraSolo() }; Fuera.guarda(applicationContext) } finally { jobFinished(p, false) }
        }
        return true
    }
    override fun onStopJob(p: JobParameters): Boolean { va?.cancel(); return false }
    override fun onDestroy() { aparte.cancel(); super.onDestroy() }

    companion object {
        private const val CUAL = 1; private const val HORA = 3_600_000L
        /** Con tres horas de margen, Android lo junta con otro trabajo en vez de despertar el reloj para esto. */
        fun pon(ctx: Context) {
            val s = ctx.getSystemService(JobScheduler::class.java); if (s.getPendingJob(CUAL) != null) return
            // Lo que dejaron apuntado la 0.3.0 y las de antes, que iban con WorkManager, y su base de datos.
            s.cancelAll(); for (n in listOf("", "-shm", "-wal", "-journal")) java.io.File(ctx.noBackupFilesDir, "androidx.work.workdb$n").delete()
            s.schedule(JobInfo.Builder(CUAL, ComponentName(ctx, Guarda::class.java)).setPeriodic(6 * HORA, 3 * HORA).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setRequiresBatteryNotLow(true).setPersisted(true).setBackoffCriteria(15 * 60_000, JobInfo.BACKOFF_POLICY_LINEAR).build())
        }
    }
}
