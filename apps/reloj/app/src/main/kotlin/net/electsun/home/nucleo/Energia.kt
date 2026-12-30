package net.electsun.home.nucleo

import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import net.electsun.home.datos.Historia
import net.electsun.home.datos.Lectura
import net.electsun.home.datos.Pronostico
import net.electsun.home.datos.Sistema
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.max
import kotlin.math.min

/** Lo de ahora, en W. Batería positiva al entregar; calle positiva al comprar. Nulo: no se leyó. */
data class Ahora(val ms: Long?, val sol: Double?, val casa: Double?, val bateria: Double?, val calle: Double?, val soc: Double?, val vieja: Boolean, /** No lo midió un equipo: lleva «≈». */ val solCasi: Boolean = false, val casaCasi: Boolean = false)

/** Lo que se puede enseñar como de ahora: con la casa apagada en un apagón no hay consumo que decir, y una lectura vieja no es de ahora. */
fun ahoraDe(l: Lectura?, s: Sistema?): Ahora {
    val sit = s?.situacion; val vieja = l == null || l.antigua || sit?.tono == "sin_datos"
    fun v(k: String) = if (vieja) null else l.numero(k)
    return Ahora(
        ms = msDe(l?.ts ?: s?.monitoreo?.ultimaLectura),
        sol = v("pv.potencia"),
        casa = if (sit?.casa == "apagada") null else v("carga.potencia"),
        bateria = if (s?.tieneBateria == false) null else v("bateria.potencia"),
        calle = if (s?.tieneCalle == false) null else if (sit?.calle == "sin_luz") 0.0 else v("red.potencia"),
        soc = if (s?.tieneBateria == false) null else v("bateria.soc"),
        vieja = vieja, solCasi = l?.pvEstimado == true, casaCasi = l?.cargaCalculada == true,
    )
}

/** Lo que mide el inversor de los paneles: una entrada, con su string o los que cuelguen de ella. `w`, lo que da; nulo: no se leyó. */
class Entrada(val nombre: String, val w: Double?, /** Sale de voltios por amperios: el equipo no da los vatios. */ val calculada: Boolean, val paneles: Int, /** Lo que dan sus paneles a pleno sol, en W. Nulo: no se sabe qué panel es. */ val placaW: Double?, val mppt: Int = 0, val inversorId: String? = null) {
    /** De 0 a 1, cuánto está dando de lo que puede. */ val parte: Double? get() = if (w == null || placaW == null || placaW <= 0) null else (w / placaW).coerceIn(0.0, 1.0)
}
/**
 * Las entradas con strings anotados en la ficha, como en la app del teléfono: el inversor informa de todas las que tiene, también de las vacías.
 * Sin strings anotados no hay entradas que enseñar: se enseña el techo entero, que sí se mide.
 */
fun entradasDe(l: Lectura?, s: Sistema?): List<Entrada> = s?.strings.orEmpty().groupBy { it.inversorId to it.mppt }.entries.sortedWith(compareBy({ e -> s!!.strings.indexOfFirst { it.inversorId == e.key.first } }, { it.key.second })).map { (k, S) ->
    val (id, n) = k; val v = l?.takeIf { !it.antigua }?.let { if (id != null && it.porInversor != null) it.porInversor[id]?.takeIf { x -> !x.antigua }?.valores else it.valores }
    fun lee(q: String) = v?.get("pv.$n.$q")?.let { it.doubleOrNull ?: it.contentOrNull?.toDoubleOrNull() }
    val w = lee("potencia"); val va = lee("tension"); val a = lee("corriente"); val placas = S.map { x -> x.panel?.potenciaW?.let { it * x.enSerie } }
    Entrada(S.joinToString(" y ") { it.nombre }, w ?: if (va != null && a != null) va * a else null, w == null && va != null && a != null, S.sumOf { it.enSerie }, if (placas.any { it == null }) null else placas.sumOf { it!! }, n, id)
}

/** El número que se le pone a cada mesa: el de su nombre («String 2»; «1·2» si van juntos) o, si no lo lleva, el de su sitio. */
fun numeroDe(nombre: String, sitio: Int): String = Regex("\\d+").findAll(nombre).map { it.value }.toList().let { if (it.size in 1..2 && it.all { x -> x.length < 3 }) it.joinToString("·") else "${sitio + 1}" }

/** Lo que dice el inversor de sí mismo. */
class Inversor(val estado: String?, val w: Double?, val grados: Double?, val parte: Double?, val voltios: Double?, val hz: Double?, val horas: Double?, val modelo: String?) { val hay get() = estado != null || w != null || grados != null }
fun inversorDe(l: Lectura?, s: Sistema?, vieja: Boolean): Inversor {
    fun v(k: String) = if (vieja) null else l?.numero(k)
    val w = v("inversor.potencia"); val e = s?.equipos?.firstOrNull { it.tipo == "inversor" }
    return Inversor(if (vieja) null else l?.texto("inversor.estado"), w, v("inversor.temperatura") ?: v("inversor.disipador.temperatura"), s?.potenciaInversorKw?.takeIf { it > 0 }?.let { k -> w?.let { kotlin.math.abs(it) / 1000 / k } },
        v("respaldo.tension") ?: v("red.tension"), v("respaldo.frecuencia")?.takeIf { it > 1 } ?: v("red.frecuencia"), v("inversor.horas"), e?.let { listOf(it.marca, it.modelo).filter(String::isNotBlank).joinToString(" ") + if (it.cantidad > 1) " × ${it.cantidad}" else "" }?.ifBlank { null })
}
/** Qué está haciendo, como se habla. */
fun diceInversor(estado: String?): String? = when (estado) {
    "espera" -> "En espera"; "comprobando" -> "Comprobando la red"; "en_red" -> "En marcha"; "autoconsumo" -> "Alimentando la casa"; "cargando" -> "Cargando la batería"; "descargando" -> "Usando la batería"
    "respaldo" -> "Sosteniendo la casa"; "aislado" -> "Por su cuenta"; "falla" -> "En falla"; "actualizando" -> "Actualizándose"; else -> null
}

enum class Nodo { Sol, Casa, Calle, Bateria }
data class Flujo(val de: Nodo, val a: Nodo, val w: Double)

/**
 * Quién le da a quién ahora mismo. El sol va primero a la casa, luego a la batería y lo que sobra a la calle; lo que falte sale
 * de la batería y después de la calle: el mismo orden con el que el servidor reparte el día.
 */
fun flujos(a: Ahora): List<Flujo> {
    var s = max(a.sol ?: 0.0, 0.0); var b = max(a.bateria ?: 0.0, 0.0); var g = max(a.calle ?: 0.0, 0.0)
    var h = max(a.casa ?: 0.0, 0.0); var c = max(-(a.bateria ?: 0.0), 0.0); var x = max(-(a.calle ?: 0.0), 0.0)
    val r = ArrayList<Flujo>(7)
    fun va(de: Nodo, a: Nodo, w: Double) { if (w > RUIDO_W) r += Flujo(de, a, w) }
    min(s, h).let { va(Nodo.Sol, Nodo.Casa, it); s -= it; h -= it }
    min(s, c).let { va(Nodo.Sol, Nodo.Bateria, it); s -= it; c -= it }
    min(s, x).let { va(Nodo.Sol, Nodo.Calle, it); s -= it; x -= it }
    min(b, h).let { va(Nodo.Bateria, Nodo.Casa, it); b -= it; h -= it }
    min(g, h).let { va(Nodo.Calle, Nodo.Casa, it); g -= it; h -= it }
    min(g, c).let { va(Nodo.Calle, Nodo.Bateria, it); g -= it; c -= it }
    min(b, x).let { va(Nodo.Bateria, Nodo.Calle, it) }
    return r
}

/** Tramos de un día en las gráficas: 144, de diez minutos. */
const val TRAMOS = 144
/** Un día listo para dibujar, en W. `NaN` es hueco: ni cero ni línea que lo salte. */
class Dia(
    val fecha: LocalDate, val sol: FloatArray, val casa: FloatArray, val bateria: FloatArray, val calle: FloatArray, val soc: FloatArray, val previsto: FloatArray,
    /** Quién alimentó más a la casa: 0 nadie que se sepa, 1 el sol, 2 la batería, 3 la calle. */
    val quien: ByteArray, val sinLuz: BooleanArray,
    /** Hasta dónde llega el día, en tramos: hoy, hasta ahora. */ val hasta: Int,
    val sale: Double, val pone: Double, val solKwh: Double?, val casaKwh: Double?, val solCasi: Boolean, val casaCasi: Boolean,
    /** Lo que entró y salió de la batería en todo el día. */ val cargoKwh: Double? = null, val dioKwh: Double? = null, val bateriaCasi: Boolean = false,
) {
    fun hayAlgo() = (0 until hasta).any { !sol[it].isNaN() || !casa[it].isNaN() }
    /** Lo que la batería le dio a la casa en cada tramo, en W; lo que no se leyó sigue sin saberse. Nulo: ese día no dio nada. */
    fun deBateria(): FloatArray? = FloatArray(TRAMOS) {
        val b = bateria[it]
        // El mismo orden que en [flujos]: el sol va primero a la casa. Lo que la batería dé de más sale a la calle.
        if (b.isNaN()) b else if (b <= RUIDO_W) 0f else minOf(b, casa[it] - max(sol[it], 0f)).let { w -> if (w < 0f) 0f else w }
    }.takeIf { w -> (0 until hasta).any { w[it] > RUIDO_W } }
    val tope: Float by lazy { max(500f, (sol.asSequence() + casa.asSequence() + previsto.asSequence()).filterNot { it.isNaN() }.maxOrNull() ?: 0f) }
}
private fun nada() = FloatArray(TRAMOS) { Float.NaN }

fun diaDe(h: Historia, p: Pronostico?, z: ZoneId, ahora: Long, lat: Double = LATITUD, lon: Double = LONGITUD): Dia {
    val fecha = diaDe(msDe(h.desde) ?: ahora, z); val ini = medianoche(fecha, z)
    val series = Array(5) { FloatArray(TRAMOS) }; val n = Array(5) { IntArray(TRAMOS) }
    val quien = ByteArray(TRAMOS); val sinLuz = BooleanArray(TRAMOS)
    fun tramo(ms: Long) = ((ms - ini) / 600_000L).toInt()
    for (q in h.puntos) {
        val ms = msDe(q.ts) ?: continue; val i = tramo(ms); if (ms < ini || i >= TRAMOS) continue
        listOf(q.pv, q.carga, q.bateria, q.red, q.soc).forEachIndexed { k, v -> if (v != null) { series[k][i] += v.toFloat(); n[k][i]++ } }
        q.origen?.let { o -> quien[i] = if (o.solar + o.bateria + o.red < 20) 0 else if (o.solar >= o.bateria && o.solar >= o.red) 1 else if (o.bateria >= o.red) 2 else 3 }
        if ((q.sinLuzMin ?: 0) > 0) sinLuz[i] = true
    }
    val c = Array(5) { k -> FloatArray(TRAMOS) { i -> if (n[k][i] > 0) series[k][i] / n[k][i] else Float.NaN } }
    val hasta = tramo(min(ahora, ini + 86_399_000L)).coerceIn(0, TRAMOS - 1) + 1
    // Lo previsto viene por horas y en kWh: su media es la del centro de la hora.
    val previsto = nada()
    if (p != null && p.motivo == null) {
        val horas = p.horas.mapNotNull { x -> val ms = msDe(x.ts); if (ms == null || x.kwh == null) null else ((ms - ini) / 3_600_000.0 + 0.5) to x.kwh * 1000 }.filter { it.first > 0 && it.first < 24 }
        for (i in 0 until TRAMOS) {
            val t = (i + 0.5) / 6; val b = horas.indexOfFirst { it.first >= t }; if (b <= 0) continue
            val (ha, va) = horas[b - 1]; val (hb, vb) = horas[b]; if (hb - ha > 1.01) continue
            previsto[i] = (va + (vb - va) * (t - ha) / (hb - ha)).toFloat()
        }
    }
    val (sale, pone) = saleYPone(ini, lat, lon)
    return Dia(fecha, c[0], c[1], c[2], c[3], c[4], previsto, quien, sinLuz, hasta, sale, pone, h.totales.pv, h.totales.carga, h.totales.pvEstimado, h.totales.cargaCasi, h.totales.cargaBateria, h.totales.descargaBateria, h.totales.bateriaEstimada)
}

/** Lo que pasa ahora por el inversor: de dónde le entra y a dónde sale. */
class Trabajo(/** En W. Nulo: falta alguna medida. */ val w: Double?, val flujos: List<Flujo>, /** Lo que convierte, sin la calle que solo deja pasar, frente a su potencia. */ val parte: Double?, val dice: String?, /** Lo suyo es calculado y va con «≈»: en un híbrido se suma de los demás; en uno de inyección es lo del sol, tal como venga. */ val casi: Boolean, private val soloSol: Boolean) {
    /** Hace algo, se sepa o no a dónde va. */ val trabaja get() = flujos.isNotEmpty() || (w ?: 0.0) > RUIDO_W
    fun de(n: Nodo) = if (soloSol && n == Nodo.Sol) (w ?: 0.0).takeIf { it > RUIDO_W } ?: 0.0 else flujos.filter { it.de == n }.sumOf { it.w }
    fun a(n: Nodo) = flujos.filter { it.a == n }.sumOf { it.w }
}
/**
 * Un híbrido trabaja también de noche: la batería y la calle llegan a la casa a través de él, aunque no produzca nada. Uno de inyección solo lleva
 * lo del sol; la calle va por fuera.
 */
fun trabajoDe(a: Ahora, s: Sistema?, estado: String? = null): Trabajo {
    val soloSol = s?.tipo == "inyeccion"; val f = flujos(a).filter { !soloSol || it.de == Nodo.Sol }
    val sabe = !a.vieja && a.sol != null && (soloSol || (a.casa != null && (s?.tieneBateria == false || a.bateria != null) && (s?.tieneCalle == false || a.calle != null)))
    // En uno de inyección, todo lo del sol pasa por él, se sepa o no a dónde va.
    val w = if (!sabe) null else if (soloSol) a.sol else f.sumOf { it.w }
    val convierte = if (soloSol) w else w?.minus(f.filter { it.de == Nodo.Calle && it.a == Nodo.Casa }.sumOf { it.w })
    fun hay(de: Nodo, x: Nodo) = f.any { it.de == de && it.a == x }
    // «En espera» y «en marcha» no dicen nada de esto; una falla o un respaldo sí mandan.
    val dice = diceInversor(estado).takeIf { estado !in listOf(null, "espera", "en_red") } ?: when {
        a.vieja -> null
        hay(Nodo.Sol, Nodo.Bateria) || hay(Nodo.Calle, Nodo.Bateria) -> "Cargando la batería"
        hay(Nodo.Sol, Nodo.Casa) -> "Alimentando la casa"
        hay(Nodo.Bateria, Nodo.Casa) -> "Usando la batería"
        hay(Nodo.Sol, Nodo.Calle) -> "Mandando a la calle"
        hay(Nodo.Calle, Nodo.Casa) -> "Pasando la calle a la casa"
        soloSol && (w ?: 0.0) > RUIDO_W -> "Produciendo"
        else -> diceInversor(estado)
    }
    return Trabajo(w, f, s?.potenciaInversorKw?.takeIf { it > 0 }?.let { k -> convierte?.let { it / 1000 / k } }, dice, if (soloSol) a.solCasi else f.isNotEmpty(), soloSol)
}
