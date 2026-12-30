package net.electsun.home.datos

import android.content.Context
import android.os.Build
import android.os.SystemClock
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import net.electsun.home.fuenteDeMentira
import net.electsun.home.fuera.Calma
import net.electsun.home.nucleo.Espera
import java.io.File
import java.time.LocalDate

/** Algo leído: cuándo llegó y, si es de antes, por qué no hay uno nuevo. */
data class Leido<T>(val v: T, val ms: Long, val falla: Falla? = null)

/** Una sola por proceso: la comparten la app, las tarjetas y las complicaciones. */
class Central private constructor(ctx: Context) : Pide {
    val app: Context = ctx.applicationContext
    val cofre = Cofre(app)
    val servidor = Servidor(cofre)
    val telefono = Telefono(app)
    private val guardado = Guardado(File(app.filesDir, "guardado")) { cofre.mio }
    private val real = Real(telefono, servidor, conSesion = ::propia)
    @Volatile var fuente: Fuente = fuenteDeMentira(cofre.escena) ?: real; private set
    val deMentira get() = fuente !== real

    fun ponEscena(e: String?) { cofre.escena = e; fuente = fuenteDeMentira(e) ?: real }
    override fun ahora() = fuente.ahora()
    /** Al abrir la app se le vuelve a preguntar al teléfono. */
    fun despierta() = real.despierta()

    /** Lo guardado de esa ruta, sin salir a buscar nada. */
    override suspend fun <T> deAntes(ruta: String, de: KSerializer<T>): Leido<T>? = if (deMentira) null else withContext(Dispatchers.IO) {
        guardado.lee(ruta)?.let { (t, ms) -> runCatching { Leido(json.decodeFromString(de, t), ms) }.getOrNull() }
    }
    /** Lo nuevo; si no se puede, lo guardado con su falla. Lanza [Falla] si no hay ninguno o si hay que volver a la entrada. */
    override suspend fun <T> pide(ruta: String, de: KSerializer<T>): Leido<T> = try {
        val vez = guardado.vez; val t = fuente.lee(ruta); val ms = fuente.ahora()
        withContext(Dispatchers.Default) {
            val v = json.decodeFromString(de, t)
            // Solo lo que el reloj usa: ni series, ni teléfonos, ni direcciones.
            if (!deMentira) guardado.escribe(ruta, json.encodeToString(de, v), ms, vez)
            Leido(v, ms)
        }
    } catch (e: CancellationException) { throw e } catch (e: Exception) {
        val f = e as? Falla ?: Falla(Porque.No)
        if (f.porque == Porque.Quitado) fuera()
        if (f.porque == Porque.Quitado || f.porque == Porque.NadieDentro || f.porque == Porque.Vencida) throw f
        if (f.sinAcceso && !deMentira) { withContext(Dispatchers.IO) { guardado.borra(ruta); Rutas.detalle(ruta)?.let(::pierde) }; throw f }
        deAntes(ruta, de)?.copy(falla = f) ?: throw f
    }

    /** Entró esta persona, por el teléfono o con su código. Si es otra, lo de la anterior se borra. */
    fun entra(u: Usuario) { val q = cofre.quien; if (q != null && (q.id != u.id || q.rol != u.rol)) olvida(); cofre.quien = u }
    fun olvida() { guardado.borra(); cofre.quien = null; cofre.mio = null }
    /** Este sistema ya no se puede ver: se borra lo suyo, las listas donde salía y su sitio en la esfera. */
    private fun pierde(id: String) { guardado.borraSistema(id); guardado.borra(Rutas.SISTEMAS); guardado.borra(Rutas.FLOTA); if (cofre.mio == id) cofre.mio = null }
    /** El teléfono avisa de quién está dentro. `dentro` sin usuario es que aún no lo sabe: no se toca nada. */
    suspend fun avisa(s: SesionTelefono) {
        val u = s.usuario
        // La sesión que consiguió el teléfono se va con él; la que se abrió a mano en el reloj, no.
        if (s.dentro && u != null) entra(u) else if (!s.dentro && (!propia() || cofre.delTelefono)) fuera()
        real.despierta(); proxima = 0; espera.bien(); cambio.value++
        if (s.dentro) entraSolo()
    }
    /** Salieron en el teléfono, o quitaron el reloj: se cierra su sesión y no queda nada. */
    private suspend fun fuera() { olvida(); servidor.sale() }

    private val entrando = Mutex()
    /** Desde cuándo se puede volver a intentar, en tiempo desde el arranque: a los 5 min, a los 10, a los 20… */
    @Volatile private var proxima = 0L
    private val espera = Espera(5 * 60_000, 6 * 3_600_000)
    /**
     * Con el teléfono cerca y sin sesión propia, el reloj consigue la suya: pide un código al servidor y el teléfono lo confirma. No hay nada que
     * tocar. Desde entonces, sin el teléfono sigue por wifi ([Real]). Si no se puede ahora, otra vez será.
     */
    suspend fun entraSolo() {
        if (deMentira || Calma.recienEncendido() || cofre.quien == null || propia() || !entrando.tryLock()) return
        try {
            if (SystemClock.elapsedRealtime() < proxima) return
            proxima = SystemClock.elapsedRealtime() + espera.falla()
            telefono.busca()
            // La que hubiera es de otra persona.
            servidor.sale()
            val c = servidor.pideCodigo(Build.MODEL ?: "Reloj")
            telefono.vincula(c.codigo)
            repeat(4) {
                val s = try { servidor.recoge(c.secreto).sesion } catch (e: Falla) { if (e.porque != Porque.SinRed) throw e; null }
                if (s != null) { cofre.guarda(s, true); espera.bien(); if (cofre.quien?.id != s.usuario.id) servidor.sale(); return }
                delay(2_000)
            }
        } catch (e: Falla) { if (e.porque == Porque.Quitado) { fuera(); cambio.value++ } } finally { entrando.unlock() }
    }
    /** Lo que sigue aunque se apague la pantalla. */
    val aparte = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    /** Sube cuando cambia quién está dentro: la app vuelve a empezar. */
    val cambio = MutableStateFlow(0)
    /** Sube cuando el teléfono avisa de que algo cambió: lo que está a la vista se vuelve a pedir. */
    val nuevo = MutableStateFlow(0)
    /** El reloj tiene su propia sesión y es de quien está dentro. */
    fun propia() = cofre.token() != null && cofre.quien.let { q -> q == null || cofre.quienReloj == q.id }
    /** Lo que llegó y aún está en memoria, al disco. */
    suspend fun asienta() = withContext(Dispatchers.IO) { guardado.asienta() }

    companion object {
        @Volatile private var una: Central? = null
        fun de(ctx: Context): Central = una ?: synchronized(this) { una ?: Central(ctx).also { una = it } }
    }
}

/** Las rutas que el reloj pide, todas de solo leer. */
object Rutas {
    const val YO = "/yo"; const val SISTEMAS = "/sistemas"; const val FLOTA = "/flota"
    fun sistema(id: String) = "/sistemas/$id"
    /** El sistema, si la ruta es su ficha: si esa se niega, se niega todo lo suyo. */
    fun detalle(ruta: String) = ruta.removePrefix("/sistemas/").takeIf { it != ruta && it.none { c -> c == '/' || c == '?' } }
    fun ahora(id: String) = "/sistemas/$id/ahora"
    fun historia(id: String, periodo: String, fecha: LocalDate? = null, corridos: Boolean = false) = "/sistemas/$id/historia?periodo=$periodo${fecha?.let { "&fecha=$it" } ?: ""}${if (corridos) "&corridos=true" else ""}"
    fun bateria(id: String) = "/sistemas/$id/bateria?periodo=dia"
    fun calle(id: String) = "/sistemas/$id/calle?periodo=mes&corridos=true"
    fun strings(id: String, fecha: LocalDate) = "/sistemas/$id/strings?periodo=dia&fecha=$fecha"
    fun pronostico(id: String) = "/sistemas/$id/pronostico"
    fun alertas(id: String) = "/sistemas/$id/alertas?activas=true"
}
