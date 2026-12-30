package net.electsun.home.fuera

import android.content.ComponentName
import android.content.Context
import androidx.wear.tiles.TileService
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester
import android.os.SystemClock
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.builtins.ListSerializer
import net.electsun.home.datos.Casa
import net.electsun.home.datos.Central
import net.electsun.home.datos.Falla
import net.electsun.home.datos.Rutas
import net.electsun.home.datos.Sistema
import net.electsun.home.nucleo.Freno
import net.electsun.home.nucleo.diaDe

/**
 * Lo que enseñan las tarjetas y la esfera: el sistema fijado, por el mismo camino que la app. Android llama a cada una cada 15 min, a destiempo, y la
 * app, al cerrarse: entre todas comparten una lectura cada [RECIENTE], aunque el proceso muera entre una y otra.
 */
object Fuera {
    const val CADA_MS = 15 * 60_000L
    /** Algo menos que [CADA_MS]: con una sola tarjeta se lee en cada vuelta, y con las siete, a destiempo, una vez cada doce minutos y no siete por vuelta. */
    private const val RECIENTE = 12 * 60_000L
    /** Ni aunque falle se vuelve a salir antes. */ private const val DESCANSO = 5 * 60_000L
    /** La mitad de lo que tarda [Guarda] en volver. */ private const val DE_SOBRA = 3 * 3_600_000L
    private val turno = Mutex(); private var casa: Casa? = null; private var intento = 0L

    /** La app deja aquí lo que ya tiene, y así al cerrarla nadie vuelve a preguntar. */
    fun pon(c: Casa) { casa = c }
    fun refresca(ctx: Context) {
        val u = TileService.getUpdater(ctx); u.requestUpdate(TarjetaAhora::class.java); u.requestUpdate(TarjetaSemana::class.java)
        for (c in listOf(DeBateria::class.java, DeSol::class.java, DeHoy::class.java, DeCasa::class.java, DeFrase::class.java)) ComplicationDataSourceUpdateRequester.create(ctx, ComponentName(ctx, c)).requestUpdateAll()
    }

    private val frena = Freno(60_000)
    /** Empezó o terminó algo: se mira ya, como mucho una vez por minuto. Lo que llega antes espera su turno, no se pierde. */
    suspend fun cambio(ctx: Context) {
        val espera = frena.toca(SystemClock.elapsedRealtime()) ?: return
        if (espera > 0) { aparte.launch { delay(espera); ya(ctx) }; return }
        ya(ctx)
    }
    private suspend fun ya(ctx: Context) { Central.de(ctx).nuevo.value++; lee(ctx, ya = true); refresca(ctx) }
    private val aparte = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    /** Aún no ha entrado nadie, o no hay sistema elegido o ya no se puede ver: no hay nada que enseñar. */
    fun vacio(ctx: Context) = Central.de(ctx).let { !it.deMentira && (it.cofre.quien == null || it.cofre.mio == null) }

    /** El sistema fijado o el único que hay. Nulo si no se sabe cuál. */
    private suspend fun cual(c: Central): String? {
        c.cofre.mio?.let { return it }
        val de = ListSerializer(Sistema.serializer())
        val l = c.deAntes(Rutas.SISTEMAS, de) ?: try { withTimeout(8_000) { c.pide(Rutas.SISTEMAS, de) } } catch (_: TimeoutCancellationException) { null } catch (_: Falla) { null }
        return l?.v?.singleOrNull()?.id
    }
    /** Lo de una semana, para cuando no haya ni teléfono ni wifi. Solo del fijado y solo lo que no llegó ya hace poco; si no contesta nadie, hasta la próxima. */
    suspend fun guarda(ctx: Context) {
        val c = Central.de(ctx); if (c.deMentira) return
        val q = lee(ctx) ?: return; if (q.falla != null) return
        try { withTimeout(60_000) { q.guarda(c, DE_SOBRA) } } catch (_: TimeoutCancellationException) { } catch (_: Falla) { }
        c.asienta()
    }
    /** Nulo si no se pudo saber nada: ni nuevo ni guardado. */
    suspend fun lee(ctx: Context, semana: Boolean = false, ya: Boolean = false): Casa? = turno.withLock {
        val c = Central.de(ctx); val id = cual(c) ?: return@withLock null; val campo = c.cofre.quien?.rol.let { it != null && it != "cliente" }
        val q = casa?.takeIf { it.id == id && it.campo == campo } ?: Casa(id, campo).also { intento = 0 }; val a = c.ahora()
        // Con el día nuevo, lo de ayer deja de valer: se pregunta sin esperar.
        val otroDia = q.reloj != 0L && diaDe(q.reloj, q.zona) != diaDe(a, q.zona); q.pasa(a)
        // Recién encendido, Android las llama a todas a la vez: vale lo guardado, que lleva su hora, y se sale a preguntar a la vuelta siguiente.
        if (!ya && Calma.recienEncendido()) q.deAntes(c)
        else if (ya || otroDia || a - intento !in 0 until DESCANSO) {
            intento = a
            // Con la pantalla apagada la espera es corta: si no contesta nadie, vale lo guardado, que lleva su hora.
            try { q.conPrisa(c, 12_000, if (ya) 0 else RECIENTE) }
            catch (e: CancellationException) { throw e } catch (e: Falla) { if (e.sinAcceso || e.fuera && c.cofre.quien == null) { casa = null; return@withLock null } }
        }
        if (semana && (q.falla == null || q.semana == null)) try { withTimeout(8_000) { q.semana(c, 2 * RECIENTE) } } catch (_: TimeoutCancellationException) { } catch (e: Falla) { if (e.sinAcceso) { casa = null; return@withLock null } }
        c.asienta()
        if (q.sistema == null) return@withLock null
        casa = q; q
    }
}
