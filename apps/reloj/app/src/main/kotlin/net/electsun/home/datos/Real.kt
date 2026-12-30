package net.electsun.home.datos

import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withTimeout

/** El teléfono primero. Directo al servidor, solo si el reloj tiene su propia sesión y el teléfono no está o no contesta. */
class Real(private val telefono: Fuente, private val servidor: Fuente, private val conSesion: () -> Boolean, private val reloj: () -> Long = System::currentTimeMillis) : Fuente {
    /** Tras un fallo del teléfono no se le vuelve a esperar en cada petición. */
    @Volatile private var descansa = 0L
    @Volatile var porServidor = false; private set
    fun despierta() { descansa = 0 }

    override suspend fun lee(ruta: String): String {
        val propia = conSesion()
        var falla: Falla? = null
        if (!propia || reloj() >= descansa) try {
            return withTimeout(if (propia) 4_000 else 20_000) { telefono.lee(ruta) }.also { porServidor = false; descansa = 0 }
        } catch (_: TimeoutCancellationException) { falla = Falla(Porque.SinRed) } catch (e: Falla) {
            if (e.porque == Porque.Quitado) throw e
            // Lo que contestó el servidor por boca del teléfono vale igual; solo lo que no cupo se pide por la otra puerta.
            if (e.porque == Porque.No && !(propia && e.estado == 413)) throw e
            falla = e
        }
        if (!propia) throw falla!!
        if (falla?.estado != 413) descansa = maxOf(descansa, if (falla != null) reloj() + 60_000 else 0)
        return try { servidor.lee(ruta).also { porServidor = true } } catch (e: Falla) {
            // Vencida la del reloj, manda lo que dijo el teléfono, si dijo algo.
            throw if (e.porque == Porque.Vencida && falla?.porque == Porque.SinRed) falla else e
        }
    }
    override suspend fun escucha(id: String, llega: (String, String) -> Unit) = if (porServidor && conSesion()) servidor.escucha(id, llega) else false
}
