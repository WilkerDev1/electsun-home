package net.electsun.home

import android.app.Application
import android.os.Build
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.AndroidViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.builtins.ListSerializer
import net.electsun.home.datos.*
import net.electsun.home.fuera.Calma
import net.electsun.home.fuera.Fuera
import net.electsun.home.fuera.Guarda
import net.electsun.home.nucleo.Espera
import net.electsun.home.nucleo.Fila
import net.electsun.home.nucleo.filaDe
import net.electsun.home.ui.graficas.Cual
import net.electsun.home.ui.graficas.Estreno

/** Lo que sabe la app mientras está abierta. Los bucles viven en quien los llama: al apagarse la pantalla, se paran. */
class Vista(app: Application) : AndroidViewModel(app) {
    val central = Central.de(app)
    var usuario by mutableStateOf(central.cofre.quien); private set
    var filas by mutableStateOf<List<Fila>?>(null); private set
    /** Por qué la lista es de antes. */ var falla by mutableStateOf<Falla?>(null); private set
    /** Qué falta para tener datos. Nula: se puede pasar. */ var puerta by mutableStateOf<Porque?>(null); private set
    var mio by mutableStateOf(central.cofre.mio); private set
    var ahora by mutableLongStateOf(central.ahora())
    var buscado by mutableStateOf("")
    /** Ya se abrió solo el sistema fijado: al volver a la lista no se vuelve a abrir. */ var abierto = false

    /** Abriendo en frío: el icono de arranque se está volviendo la portada. */ var estreno by mutableStateOf<Estreno?>(null)
    /** Quién nació al abrir, un momento: si los datos dicen que manda otro, sale de él. */ var nacido by mutableStateOf<Cual?>(null)
    fun finEstreno() { estreno?.let { if (!it.tapa) nacido = it.cual }; estreno = null }

    private val campo get() = usuario?.rol.let { it != null && it != "cliente" }
    private val casas = HashMap<String, Casa>()
    fun casa(id: String) = casas.getOrPut("$id $campo") { Casa(id, campo) }
    fun fija(id: String?) { mio = id; central.cofre.mio = id; Fuera.refresca(getApplication()) }
    fun ponEscena(e: String?) { central.ponEscena(e); if (e != null) central.cofre.mio = null; vacia() }
    /** Sube al empezar de nuevo: la portada vuelve a ser lo primero. */ var vez by mutableIntStateOf(0); private set
    private var salida = 0L
    /** Tras un rato fuera se abre por la portada; si fue un momento, donde se dejó. */
    fun vuelve(): Boolean { val mucho = salida != 0L && SystemClock.elapsedRealtime() - salida > 3 * 60_000; salida = 0; if (mucho) { vez++; abierto = false }; return mucho }
    fun alInicio() { vez++; abierto = false; central.cambio.value++ }
    private fun vacia() { vez++; usuario = central.cofre.quien; filas = null; falla = null; puerta = null; mio = central.cofre.mio; casas.clear(); codigo = null; abierto = false; ahora = central.ahora(); buscado = "" }

    private suspend fun lista(u: Usuario): Leido<List<Fila>> {
        val c = u.rol != "cliente"
        if (c) try { return central.pide(Rutas.FLOTA, Flota.serializer()).let { r -> Leido(r.v.sistemas.map { filaDe(it, true) }, r.ms, r.falla) } } catch (e: Falla) { if (e.porque != Porque.No) throw e }
        return central.pide(Rutas.SISTEMAS, ListSerializer(Sistema.serializer())).let { r -> Leido(r.v.map { filaDe(it, c) }, r.ms, r.falla) }
    }
    private suspend fun deAntes() {
        val u = usuario ?: return
        filas = (if (u.rol != "cliente") central.deAntes(Rutas.FLOTA, Flota.serializer())?.v?.sistemas?.map { filaDe(it, true) } else null) ?: central.deAntes(Rutas.SISTEMAS, ListSerializer(Sistema.serializer()))?.v?.map { filaDe(it, campo) } ?: return
    }
    /** Quién está dentro y qué sistemas tiene. Mientras no se pueda, dice por qué y lo vuelve a intentar. */
    suspend fun corre() {
        val espera = Espera(5_000, 60_000); central.despierta(); if (filas == null) deAntes()
        while (true) {
            ahora = central.ahora()
            try {
                val yo = central.pide(Rutas.YO, Usuario.serializer()); if (yo.falla == null && !central.deMentira) { central.entra(yo.v); alFondo() }
                usuario = yo.v; if (!central.deMentira) mio = central.cofre.mio
                val l = lista(yo.v); filas = l.v; falla = l.falla ?: yo.falla; puerta = null
                // Con uno solo no hay nada que elegir: es el suyo.
                if (falla == null && !central.deMentira) l.v.singleOrNull()?.let { if (mio != it.id) fija(it.id) }
                // El de la esfera no salió en la lista: se le pregunta a él, que es quien sabe si se lo quitaron.
                if (falla == null) mio?.takeIf { m -> l.v.none { it.id == m } }?.let { m -> try { casa(m).refresca(central) } catch (e: Falla) { if (!perdio(m, e)) throw e } }
                espera.bien(); delay(60_000)
                // Mirando un sistema, la lista no se ve: se renueva cada cinco minutos o al volver a ella.
                withTimeoutOrNull(4 * 60_000) { snapshotFlow { mirando }.first { it == 0 } }
            } catch (e: Falla) { if (e.fuera || filas == null) puerta = e.porque; falla = e; central.despierta(); /* Si aparece el teléfono, sin esperar más. */ withTimeoutOrNull(espera.falla()) { central.telefono.aparece() } }
        }
    }
    /** Lo que no corre prisa: conseguir la sesión propia y dejar apuntado lo de guardar la semana. Con el reloj apurado, a la siguiente vuelta. */
    private fun alFondo() { if (!Calma.hace(getApplication())) central.aparte.launch { Guarda.pon(getApplication()); central.entraSolo() } }
    /** Sube cuando a esta persona le quitan un sistema: se vuelve a la lista. */ var quitados by mutableIntStateOf(0); private set
    /** Verdadero si esa falla es que [id] ya no se puede ver: se va de la lista, de la esfera y de las tarjetas. */
    fun perdio(id: String, e: Falla): Boolean {
        if (!e.sinAcceso) return false
        casas.remove("$id $campo"); mio = central.cofre.mio; filas = filas?.filter { it.id != id }; quitados++; Fuera.refresca(getApplication()); return true
    }
    /** Cuántos sistemas se están mirando: uno o ninguno, y al pasar de uno a otro, dos un momento. */ private var mirando by mutableIntStateOf(0)
    suspend fun vive(id: String) { mirando++; try { sigue(id) } finally { mirando-- } }
    private suspend fun sigue(id: String) {
        val q = casa(id)
        while (true) try {
            coroutineScope {
                launch { central.nuevo.drop(1).collect { q.refresca(central); q.alDia(central); q.loVisto(central) } }
                launch { delay(1_500); q.semanaAlDia(central); if (q.sistema?.tieneCalle != false) q.calle(central, 10 * 60_000) }
                q.vive(central, central.fuente::escucha, central.fuente.cadaMs)
            }
        } catch (e: Falla) { if (!perdio(id, e)) puerta = e.porque; return }
    }
    private var aOscuras = 0L
    /** En «siempre encendida», cada diez minutos desde lo último que llegó o se intentó: la pantalla se duerme muchas veces en ese rato. */
    suspend fun dormida(id: String) {
        val q = casa(id); val a = central.ahora(); q.pasa(a)
        if (a - maxOf(q.visto ?: 0, aOscuras) in 0 until 10 * 60_000) return
        aOscuras = a; try { q.refresca(central) } catch (e: Falla) { perdio(id, e) }
    }
    /** Al apagarse la pantalla o salir: lo que se estaba viendo pasa a las tarjetas y a la esfera. */
    fun sale() { salida = SystemClock.elapsedRealtime(); mio?.let { id -> casas["$id $campo"]?.takeIf { it.lectura != null && it.falla == null }?.let(Fuera::pon) }; Fuera.refresca(getApplication()); asienta() }
    fun asienta() { central.aparte.launch { central.asienta() } }

    /** Cambió quién está dentro: se empieza de nuevo. */
    fun otraVez() { if (usuario?.id != central.cofre.quien?.id || puerta != null) vacia() }

    // ── La sesión propia del reloj ──
    /** La abrieron a mano en el reloj: es la única que se cierra aquí. La del teléfono entra y sale con él. */
    val aMano get() = !central.deMentira && central.propia() && !central.cofre.delTelefono
    var codigo by mutableStateOf<CodigoReloj?>(null); private set
    private var pedido = 0L
    /** De 1 a 0 en los diez minutos que vale. Solo es un dibujo: quien decide si venció es el servidor. */
    fun queda() = if (codigo == null) 0f else 1f - (SystemClock.elapsedRealtime() - pedido) / 600_000f
    /** Pide un código y espera a que lo escriban en el teléfono. Verdadero: ya está dentro. Falso: este servidor no da códigos. */
    suspend fun empareja(): Boolean {
        if (central.deMentira) { codigo = CodigoReloj("482913", "x", ""); pedido = SystemClock.elapsedRealtime() - 180_000; kotlinx.coroutines.awaitCancellation() }
        while (true) try {
            // Si la pantalla se apagó mientras lo confirmaban, se recoge el mismo: otro dejaría aquel sin dueño.
            val c = codigo ?: central.servidor.pideCodigo(Build.MODEL ?: "Reloj").also { codigo = it; pedido = SystemClock.elapsedRealtime() }
            while (true) {
                delay(3_000)
                val r = try { central.servidor.recoge(c.secreto) } catch (e: Falla) { if (e.estado == 429) { delay(e.espera.coerceAtLeast(3) * 1000L); continue } else if (e.porque == Porque.SinRed) continue else throw e }
                r.sesion?.let { entro(it); return true }
            }
        } catch (e: CancellationException) { throw e } catch (e: Falla) {
            // Lo da por vencido el servidor; si no contesta, el margen que da para recoger el último ya pasó.
            if (e.estado == 404 || e.estado == 410 || queda() < -0.2f) codigo = null
            when { e.estado == 404 -> return false; e.estado == 410 -> Unit; else -> delay(e.espera.coerceAtLeast(4) * 1000L) }
        }
    }
    /** Nulo si entró; si no, qué decir. */
    suspend fun entra(correo: String, clave: String): String? = try { entro(central.servidor.entra(correo.trim(), clave)); null } catch (e: Falla) {
        when { e.porque == Porque.SinRed -> "Sin internet"; e.estado == 401 || e.estado == 400 -> "Correo o clave incorrectos"; e.estado == 429 -> "Demasiados intentos. Espera un poco"; else -> "No se pudo entrar" }
    }
    private fun entro(s: Sesion) { central.cofre.guarda(s); central.entra(s.usuario); vacia(); central.cambio.value++; Fuera.refresca(getApplication()) }
    suspend fun cierra() { central.servidor.sale(); central.olvida(); vacia(); central.cambio.value++; Fuera.refresca(getApplication()) }
}
