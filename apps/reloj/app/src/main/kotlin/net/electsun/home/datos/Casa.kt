package net.electsun.home.datos

import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.nullable
import net.electsun.home.nucleo.Ahora
import net.electsun.home.nucleo.Dia
import net.electsun.home.nucleo.LATITUD
import net.electsun.home.nucleo.LONGITUD
import net.electsun.home.nucleo.ahoraDe
import net.electsun.home.nucleo.diaDe
import net.electsun.home.nucleo.msDe
import net.electsun.home.nucleo.zonaDe

interface Pide {
    fun ahora(): Long
    suspend fun <T> deAntes(ruta: String, de: DeserializationStrategy<T>): Leido<T>?
    suspend fun <T> pide(ruta: String, de: DeserializationStrategy<T>): Leido<T>
}

/** Todo lo que se sabe de un sistema, tal como va llegando. Las pantallas solo leen. */
@Stable class Casa(val id: String, val campo: Boolean) {
    var sistema by mutableStateOf<Sistema?>(null)
    var lectura by mutableStateOf<Lectura?>(null)
    var historia by mutableStateOf<Historia?>(null)
    var pronostico by mutableStateOf<Pronostico?>(null)
    var bateria by mutableStateOf<Bateria?>(null)
    var alertas by mutableStateOf<List<Alerta>?>(null)
    var semana by mutableStateOf<Historia?>(null)
    var mes by mutableStateOf<Historia?>(null)
    var calle by mutableStateOf<Calle?>(null)
    /** Lo de hoy de cada string. Un teléfono con la app de antes no lo deja pasar: entonces no llega nunca. */ var strings by mutableStateOf<StringsDia?>(null)
    /** Por qué lo que se ve es de antes; nula si está al día. */ var falla by mutableStateOf<Falla?>(null)
    /** De cuándo es lo que se ve. */ var visto by mutableStateOf<Long?>(null)
    /** Las rutas que no se pudieron leer nunca: su gráfica lo dice en vez de quedarse cargando. */
    var perdidas by mutableStateOf<Set<String>>(emptySet())
    var reloj by mutableStateOf(0L)

    val zona get() = zonaDe(sistema?.zonaHoraria)
    val ahora: Ahora by derivedStateOf {
        val a = ahoraDe(lectura, sistema)
        // Sin red, lo último guardado sigue a la vista con su hora; pasado un cuarto de hora ya no es «ahora».
        if (falla != null && a.ms != null && reloj - a.ms > 15 * 60_000) a.copy(sol = null, casa = null, bateria = null, calle = null, soc = null, vieja = true) else a
    }
    val dia: Dia? by derivedStateOf { historia?.let { h -> diaDe(h, pronostico, zona, reloj, sistema?.latitud ?: LATITUD, sistema?.longitud ?: LONGITUD) } }
    val frase: String get() = sistema?.situacion?.let { if (campo) it.fraseCampo.ifBlank { it.frase } else it.frase }.orEmpty()
    /** El tope con el que se mide el sol: el inversor, o los paneles si no se sabe. */
    val topeSolW: Double get() = ((listOfNotNull(sistema?.potenciaInversorKw, sistema?.potenciaKwp).minOrNull() ?: 5.0) * 1000).coerceAtLeast(500.0)

    /** Negaron una ruta: ¿es solo esa o el sistema entero? */
    private suspend fun negado(p: Pide): Falla? = try { p.pide(Rutas.sistema(id), Sistema.serializer()); null } catch (e: Falla) { e.takeIf { it.sinAcceso || it.fuera } }
    /** Ya no se puede ver: aquí no queda nada suyo. */
    private fun vacia() { sistema = null; lectura = null; historia = null; pronostico = null; bateria = null; alertas = null; semana = null; mes = null; calle = null; strings = null; visto = null }

    /** Pasa el tiempo. Al cambiar el día, lo de ayer deja de ser «hoy» aunque lo nuevo no haya llegado. */
    private fun pasa(ms: Long) {
        val hoy = diaDe(ms, zona); val antes = if (reloj == 0L) hoy else diaDe(reloj, zona); reloj = ms
        if (historia?.let { h -> msDe(h.desde)?.let { diaDe(it, zona) } != hoy } == true) historia = null
        if (strings?.let { it.desde != hoy.toString() } == true) strings = null
        if (hoy != antes) { bateria = bateria?.let(::sinHoy); pronostico = pronostico?.let(::sinHoy) }
    }
    private fun sinHoy(b: Bateria) = b.copy(resumen = ResumenBateria())
    private fun sinHoy(p: Pronostico) = p.copy(hoy = HoyPronostico())

    /** Una ruta: primero lo guardado, para no abrir en blanco, y luego lo nuevo. */
    private suspend fun <T> trae(p: Pide, ruta: String, de: DeserializationStrategy<T>, vacia: Boolean, deOtroDia: (T) -> T = { it }, antes: List<String> = emptyList(), pon: (T) -> Unit): Falla? {
        fun Leido<T>.hoy() = if (diaDe(ms, zona) == diaDe(p.ahora(), zona)) v else deOtroDia(v)
        // Lo que se pidió otro día vale mientras no llegue lo de hoy: lleva sus fechas.
        if (vacia) (listOf(ruta) + antes).firstNotNullOfOrNull { p.deAntes(it, de) }?.let { pon(it.hoy()); if (visto == null) visto = it.ms }
        return try {
            val r = p.pide(ruta, de); pon(r.hoy()); if (ruta in perdidas) perdidas -= ruta
            r.falla.also { if (it == null) visto = maxOf(visto ?: 0, r.ms) }
        } catch (e: CancellationException) { throw e } catch (e: Falla) {
            if (e.fuera) throw e
            if (e.sinAcceso) (if (ruta == Rutas.sistema(id)) e else negado(p))?.let { vacia(); throw it }
            perdidas += ruta; e
        }
    }

    /** Lo que cambia por segundos. Lanza [Falla] si hay que volver a la entrada o si este sistema ya no se puede ver. */
    suspend fun refresca(p: Pide) = coroutineScope {
        pasa(p.ahora())
        falla = listOf(
            async { trae(p, Rutas.sistema(id), Sistema.serializer(), sistema == null) { sistema = it } },
            async { trae(p, Rutas.ahora(id), Lectura.serializer().nullable, lectura == null) { lectura = it } },
        ).awaitAll().firstOrNull { it != null }
    }
    /** Lo que cambia por minutos: el día, los avisos y la batería. */
    suspend fun alDia(p: Pide) = coroutineScope {
        pasa(p.ahora())
        listOf(
            async { trae(p, Rutas.historia(id, "dia", diaDe(p.ahora(), zona)), Historia.serializer(), historia == null) { historia = it } },
            async { trae(p, Rutas.alertas(id), ListSerializer(Alerta.serializer()), alertas == null) { alertas = it } },
            async { if (sistema?.tieneBateria != false) trae(p, Rutas.bateria(id), Bateria.serializer(), bateria == null, ::sinHoy) { bateria = it } },
            async { trae(p, Rutas.pronostico(id), Pronostico.serializer(), pronostico == null, ::sinHoy) { pronostico = it } },
        ).awaitAll()
    }
    private fun periodo(que: String, p: Pide, atras: Long = 0) = Rutas.historia(id, que, diaDe(p.ahora(), zona).minusDays(atras), true)
    /** Las mismas de los días de antes, de la más nueva a la más vieja: sin conexión se enseña la última que se guardó. */
    private fun antes(que: String, p: Pide) = (1L..7L).map { periodo(que, p, it) }
    /** Lo que hace falta para seguir viendo la semana sin conexión. */
    suspend fun guarda(p: Pide) { refresca(p); alDia(p); semana(p); mes(p); if (sistema?.tieneCalle != false) calle(p) }
    /** Lo que se pide al llegar a cada gráfica. */
    suspend fun semana(p: Pide) { conSemana = true; if (trae(p, periodo("semana", p), Historia.serializer(), semana == null, antes = antes("semana", p)) { semana = it } == null) semanaDe = p.ahora() }
    private var semanaDe = 0L
    /** Lo que ya se pidió alguna vez, llegara o no: si falló, también se reintenta. */ private var conSemana = false; private var conMes = false; private var conCalle = false; private var conStrings = false
    /** La semana para la tarjeta: se vuelve a pedir pasados diez minutos o al cambiar el día. */
    suspend fun semanaAlDia(p: Pide) { val a = p.ahora(); if (semana == null || a - semanaDe > 10 * 60_000 || diaDe(a, zona) != diaDe(semanaDe, zona)) semana(p) }
    suspend fun mes(p: Pide) { conMes = true; trae(p, periodo("mes", p), Historia.serializer(), mes == null, antes = antes("mes", p)) { mes = it } }
    suspend fun calle(p: Pide) { conCalle = true; trae(p, Rutas.calle(id), Calle.serializer(), calle == null) { calle = it } }
    /** Al abrir los paneles. */
    suspend fun strings(p: Pide) { conStrings = true; trae(p, Rutas.strings(id, diaDe(p.ahora(), zona)), StringsDia.serializer(), strings == null) { strings = it } }
    suspend fun periodos(p: Pide) { semana(p); mes(p); if (sistema?.tieneCalle != false) calle(p) }

    /** De lo que se pide al llegar, lo que ya se pidió y cambia en el día. */
    suspend fun loVisto(p: Pide) { if (conSemana) semanaAlDia(p); if (conMes) mes(p); if (conCalle) calle(p); if (conStrings) strings(p) }
    /** Todo, con prisa: para las tarjetas. Falso si no dio tiempo; entonces vale lo guardado, mientras no sea viejo. */
    suspend fun conPrisa(p: Pide, ms: Long): Boolean {
        var llego = false
        return try { withTimeout(ms) { refresca(p); llego = true; alDia(p) }; true } catch (_: TimeoutCancellationException) { if (!llego) falla = Falla(Porque.SinRed); false }
    }

    /** Con la pantalla encendida: el vivo si lo hay y, si no, preguntar de vez en cuando. Se cancela al salir. */
    suspend fun vive(p: Pide, escucha: suspend (String, (String, String) -> Unit) -> Boolean, cadaMs: Long) = coroutineScope {
        refresca(p); alDia(p)
        async { while (true) { delay(5 * 60_000); alDia(p); loVisto(p) } }
        async { while (true) { delay(30_000); pasa(p.ahora()) } }
        // Se fue o volvió la luz: los cortes ya no son los que se pidieron.
        var luz = sistema?.situacion?.calle
        fun mira() { val l = sistema?.situacion?.calle; if (l != luz) { luz = l; if (conCalle) launch { calle(p) } } }
        while (true) {
            val oye = try { escucha(id) { e, d -> llega(e, d); mira() } } catch (e: Falla) { if (e.fuera) throw e; false }
            // El vivo se cortó o no hay: se pregunta, y se vuelve a intentar.
            repeat(if (oye) 1 else 6) { delay(cadaMs); refresca(p); mira() }
        }
    }
    private fun llega(evento: String, d: String) {
        runCatching {
            when (evento) {
                "lectura" -> lectura = json.decodeFromString<Lectura>(d)
                "situacion" -> sistema = sistema?.copy(situacion = json.decodeFromString(d))
                "monitoreo" -> sistema = sistema?.copy(monitoreo = json.decodeFromString<Monitoreo?>(d))
                "alerta" -> { val a = json.decodeFromString<Alerta>(d); alertas = (alertas.orEmpty().filter { it.id != a.id } + listOfNotNull(a.takeIf { it.hasta == null })) }
            }
        }
    }
}
