package net.electsun.home.datos

import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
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
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.nullable
import net.electsun.home.nucleo.Ahora
import net.electsun.home.nucleo.Dia
import net.electsun.home.nucleo.LATITUD
import net.electsun.home.nucleo.LONGITUD
import net.electsun.home.nucleo.ahoraDe
import net.electsun.home.nucleo.diaDe
import net.electsun.home.nucleo.fechaDe
import net.electsun.home.nucleo.horaDe
import net.electsun.home.nucleo.medianoche
import net.electsun.home.nucleo.msDe
import net.electsun.home.nucleo.saleYPone
import net.electsun.home.nucleo.zonaDe
import java.time.LocalDate
import java.util.concurrent.ConcurrentHashMap

interface Pide {
    fun ahora(): Long
    suspend fun <T> deAntes(ruta: String, de: KSerializer<T>): Leido<T>?
    suspend fun <T> pide(ruta: String, de: KSerializer<T>): Leido<T>
}

private const val DIAS_EN_MEMORIA = 12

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
    private val lat get() = sistema?.latitud ?: LATITUD; private val lon get() = sistema?.longitud ?: LONGITUD
    val dia: Dia? by derivedStateOf { historia?.let { h -> diaDe(h, pronostico, zona, reloj, lat, lon) } }
    /** Los días de antes que se han ido mirando. */ private val pasados = mutableStateMapOf<LocalDate, Dia>(); private val stringsPasados = mutableStateMapOf<LocalDate, StringsDia>()
    val hoy: LocalDate get() = diaDe(reloj, zona)
    fun diaEn(f: LocalDate): Dia? = if (f == hoy) dia else pasados[f]
    fun stringsEn(f: LocalDate): StringsDia? = if (f == hoy) strings else stringsPasados[f]
    /** ¿Se pidió ese día y no hubo manera? */
    fun perdido(f: LocalDate, deStrings: Boolean) = (if (deStrings) Rutas.strings(id, f) else Rutas.historia(id, "dia", f)) in perdidas
    private val amanece: Boolean by derivedStateOf { horaDe(reloj, zona) >= saleYPone(medianoche(hoy, zona), lat, lon).first }
    /** El día que enseñan las gráficas al llegar: hoy o, mientras no ha salido el sol o hoy no se pudo leer, ayer entero. */
    val abreEn: LocalDate by derivedStateOf { hoy.minusDays(1).takeIf { pasados[it]?.hayAlgo() == true && (!amanece || (falla != null && dia?.hayAlgo() != true)) } ?: hoy }
    val diaAbre: Dia? get() = diaEn(abreEn)
    val frase: String get() = sistema?.situacion?.let { if (campo) it.fraseCampo.ifBlank { it.frase } else it.frase }.orEmpty()
    /** El tope con el que se mide el sol: el inversor, o los paneles si no se sabe. */
    val topeSolW: Double get() = ((listOfNotNull(sistema?.potenciaInversorKw, sistema?.potenciaKwp).minOrNull() ?: 5.0) * 1000).coerceAtLeast(500.0)

    /** Negaron una ruta: ¿es solo esa o el sistema entero? */
    private suspend fun negado(p: Pide): Falla? = try { p.pide(Rutas.sistema(id), Sistema.serializer()); null } catch (e: Falla) { e.takeIf { it.sinAcceso || it.fuera } }
    /** Ya no se puede ver: aquí no queda nada suyo. */
    private fun vacia() { sistema = null; lectura = null; historia = null; pronostico = null; bateria = null; alertas = null; semana = null; mes = null; calle = null; strings = null; pasados.clear(); stringsPasados.clear(); visto = null; llego.clear() }

    /** Pasa el tiempo. Al cambiar el día, lo de ayer deja de ser «hoy» aunque lo nuevo no haya llegado. */
    fun pasa(ms: Long) {
        val hoy = diaDe(ms, zona); val antes = if (reloj == 0L) hoy else diaDe(reloj, zona); reloj = ms
        // Lo que era de hoy pasa a su día, para poder volver a él.
        historia?.let { h -> val f = msDe(h.desde)?.let { diaDe(it, zona) }; if (f != hoy) { if (f != null && f !in pasados) pasados[f] = enteroDe(h, f); historia = null } }
        strings?.let { s -> if (s.desde != hoy.toString()) { fechaDe(s.desde)?.let { stringsPasados.putIfAbsent(it, s) }; strings = null } }
        if (hoy != antes) { bateria = bateria?.let(::sinHoy); pronostico = pronostico?.let(::sinHoy) }
    }
    private fun enteroDe(h: Historia, f: LocalDate) = diaDe(h, null, zona, medianoche(f.plusDays(1), zona) - 1, lat, lon)
    private fun sinHoy(b: Bateria) = b.copy(resumen = ResumenBateria())
    private fun sinHoy(p: Pronostico) = p.copy(hoy = HoyPronostico())

    /** Cuándo llegó por última vez cada ruta. */ private val llego = ConcurrentHashMap<String, Long>()
    private fun reciente(ruta: String, cada: Long, ahora: Long) = cada > 0 && llego[ruta]?.let { ahora - it in 0 until cada && diaDe(it, zona) == diaDe(ahora, zona) } == true
    /** Una ruta: primero lo guardado, para no abrir en blanco, y luego lo nuevo. Si llegó hoy hace menos de [cada], también por otro lado, no se pregunta. */
    private suspend fun <T> trae(p: Pide, ruta: String, de: KSerializer<T>, vacia: Boolean, cada: Long, deOtroDia: (T) -> T = { it }, antes: List<String> = emptyList(), pon: (T) -> Unit): Falla? {
        fun Leido<T>.hoy() = if (diaDe(ms, zona) == diaDe(p.ahora(), zona)) v else deOtroDia(v)
        // Lo que se pidió otro día vale mientras no llegue lo de hoy: lleva sus fechas.
        if (vacia) (listOf(ruta) + antes).firstNotNullOfOrNull { r -> p.deAntes(r, de)?.also { llego.putIfAbsent(r, it.ms) } }?.let { pon(it.hoy()); if (visto == null) visto = it.ms }
        if (reciente(ruta, cada, p.ahora())) return null
        return try {
            val r = p.pide(ruta, de); pon(r.hoy()); if (ruta in perdidas) perdidas -= ruta
            r.falla.also { if (it == null) { visto = maxOf(visto ?: 0, r.ms); llego[ruta] = r.ms } }
        } catch (e: CancellationException) { throw e } catch (e: Falla) {
            if (e.fuera) throw e
            if (e.sinAcceso) (if (ruta == Rutas.sistema(id)) e else negado(p))?.let { vacia(); throw it }
            perdidas += ruta; e
        }
    }

    /** Lo que cambia por segundos. Lanza [Falla] si hay que volver a la entrada o si este sistema ya no se puede ver. */
    suspend fun refresca(p: Pide, cada: Long = 0) = coroutineScope {
        pasa(p.ahora())
        falla = listOf(
            async { trae(p, Rutas.sistema(id), Sistema.serializer(), sistema == null, cada) { sistema = it } },
            async { trae(p, Rutas.ahora(id), Lectura.serializer().nullable, lectura == null, cada) { lectura = it } },
        ).awaitAll().firstOrNull { it != null }
    }
    /** Lo que cambia por minutos: el día, los avisos y la batería. */
    suspend fun alDia(p: Pide, cada: Long = 0) = coroutineScope {
        pasa(p.ahora())
        listOf(
            async { trae(p, Rutas.historia(id, "dia", diaDe(p.ahora(), zona)), Historia.serializer(), historia == null, cada) { historia = it } },
            async { trae(p, Rutas.alertas(id), ListSerializer(Alerta.serializer()), alertas == null, cada) { alertas = it } },
            async { if (sistema?.tieneBateria != false) trae(p, Rutas.bateria(id), Bateria.serializer(), bateria == null, cada, ::sinHoy) { bateria = it } },
            async { trae(p, Rutas.pronostico(id), Pronostico.serializer(), pronostico == null, cada, ::sinHoy) { pronostico = it } },
        ).awaitAll()
    }
    private fun periodo(que: String, p: Pide, atras: Long = 0) = Rutas.historia(id, que, diaDe(p.ahora(), zona).minusDays(atras), true)
    /** Las mismas de los días de antes, de la más nueva a la más vieja: sin conexión se enseña la última que se guardó. */
    private fun antes(que: String, p: Pide) = (1L..7L).map { periodo(que, p, it) }
    /** Lo que falta para seguir viendo la semana sin conexión, después de [conPrisa]: solo lo que no llegó hace menos de [cada]. */
    suspend fun guarda(p: Pide, cada: Long) { semana(p, cada); mes(p, cada); if (sistema?.tieneCalle != false) calle(p, cada) }
    /** Lo que se pide al llegar a cada gráfica. */
    suspend fun semana(p: Pide, cada: Long = 0) { conSemana = true; trae(p, periodo("semana", p), Historia.serializer(), semana == null, cada, antes = antes("semana", p)) { semana = it } }
    /** Lo que ya se pidió alguna vez, llegara o no: si falló, también se reintenta. */ private var conSemana = false; private var conMes = false; private var conCalle = false; private var conStrings = false
    /** La semana a la vista: se vuelve a pedir pasados diez minutos o al cambiar el día. */
    suspend fun semanaAlDia(p: Pide) = semana(p, 10 * 60_000)
    suspend fun mes(p: Pide, cada: Long = 0) { conMes = true; trae(p, periodo("mes", p), Historia.serializer(), mes == null, cada, antes = antes("mes", p)) { mes = it } }
    suspend fun calle(p: Pide, cada: Long = 0) { conCalle = true; trae(p, Rutas.calle(id), Calle.serializer(), calle == null, cada) { calle = it } }
    /** Al abrir los paneles. */
    suspend fun strings(p: Pide) { conStrings = true; trae(p, Rutas.strings(id, diaDe(p.ahora(), zona)), StringsDia.serializer(), strings == null, 0) { strings = it } }

    /** Un día de antes, para ir hacia atrás. Si se leyó ya acabado, no se vuelve a pedir. */
    suspend fun pasado(p: Pide, f: LocalDate) = unaVez(p, Rutas.historia(id, "dia", f), f, Historia.serializer(), pasados) { enteroDe(it, f) }
    suspend fun stringsPasado(p: Pide, f: LocalDate) = unaVez(p, Rutas.strings(id, f), f, StringsDia.serializer(), stringsPasados) { it }
    private suspend fun <T, V> unaVez(p: Pide, ruta: String, f: LocalDate, de: KSerializer<T>, en: MutableMap<LocalDate, V>, haz: (T) -> V) {
        // El servidor cierra el día unos minutos después de la medianoche. Ayer no sale de la memoria: de madrugada es donde se abre.
        if (f in en && (llego[ruta] ?: 0) > medianoche(f.plusDays(1), zona) + 10 * 60_000) return
        trae(p, ruta, de, f !in en, 0) { en[f] = haz(it); if (en.size > DIAS_EN_MEMORIA) en.keys.filter { x -> x != hoy.minusDays(1) }.maxByOrNull { x -> kotlin.math.abs(x.toEpochDay() - f.toEpochDay()) }?.let(en::remove) }
    }
    /** Mientras hoy no tiene qué enseñar, lo de ayer. */
    private suspend fun ayer(p: Pide) { if (amanece && historia != null) return; val f = hoy.minusDays(1); pasado(p, f); if (sistema?.strings?.isNotEmpty() == true) stringsPasado(p, f) }

    /** De lo que se pide al llegar, lo que ya se pidió y cambia en el día. */
    suspend fun loVisto(p: Pide) { if (conSemana) semanaAlDia(p); if (conMes) mes(p); if (conCalle) calle(p); if (conStrings) strings(p) }
    /** Todo, con prisa: para las tarjetas. Falso si no dio tiempo; entonces vale lo guardado, mientras no sea viejo. */
    suspend fun conPrisa(p: Pide, ms: Long, cada: Long = 0): Boolean {
        var vino = false
        return try { withTimeout(ms) { refresca(p, cada); vino = true; alDia(p, cada) }; true } catch (_: TimeoutCancellationException) { if (!vino) falla = Falla(Porque.SinRed); false } catch (e: Falla) { falla = e; throw e }
    }

    /** Solo lo guardado, sin preguntar a nadie. */
    suspend fun deAntes(p: Pide) { val solo = object : Pide by p { override suspend fun <T> pide(ruta: String, de: KSerializer<T>): Leido<T> = throw Falla(Porque.SinRed) }; if (sistema == null) { refresca(solo); alDia(solo); semana(solo) } }

    /** Con la pantalla encendida: el vivo si lo hay y, si no, preguntar de vez en cuando. Se cancela al salir. */
    suspend fun vive(p: Pide, escucha: suspend (String, (String, String) -> Unit) -> Boolean, cadaMs: Long) = coroutineScope {
        // Al volver a mirar en seguida, lo que cambia por minutos no se pide otra vez.
        refresca(p); alDia(p, 4 * 60_000)
        async { ayer(p); while (true) { delay(5 * 60_000); alDia(p); loVisto(p); ayer(p) } }
        async { while (true) { delay(30_000); pasa(p.ahora()) } }
        // Se fue o volvió la luz: los cortes ya no son los que se pidieron.
        var luz = sistema?.situacion?.calle
        fun mira() { val l = sistema?.situacion?.calle; if (l != luz) { luz = l; if (conCalle) launch { calle(p) } } }
        var fallos = 0
        while (true) {
            val oye = try { escucha(id) { e, d -> llega(e, d, p.ahora()); mira() } } catch (e: Falla) { if (e.fuera) throw e; false }
            // El vivo se cortó o no hay: se pregunta, y se vuelve a intentar. Si no contesta nadie, cada vez más despacio, hasta un minuto.
            repeat(if (oye) 1 else 6) { delay(cadaMs * (1 + fallos)); refresca(p); fallos = if (falla == null) 0 else minOf(fallos + 1, 5); mira() }
        }
    }
    private fun llega(evento: String, d: String, ms: Long) {
        runCatching {
            when (evento) {
                "lectura" -> { lectura = json.decodeFromString<Lectura>(d); llego[Rutas.ahora(id)] = ms }
                "situacion" -> { sistema = sistema?.copy(situacion = json.decodeFromString(d)); llego[Rutas.sistema(id)] = ms }
                "monitoreo" -> sistema = sistema?.copy(monitoreo = json.decodeFromString<Monitoreo?>(d))
                "alerta" -> { val a = json.decodeFromString<Alerta>(d); alertas = (alertas.orEmpty().filter { it.id != a.id } + listOfNotNull(a.takeIf { it.hasta == null })) }
            }
        }
    }
}
