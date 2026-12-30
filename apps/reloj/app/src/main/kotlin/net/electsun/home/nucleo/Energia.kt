package net.electsun.home.nucleo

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
        sol = v("pv.potencia") ?: 0.0.takeIf { sit?.tono == "descanso" },
        casa = if (sit?.casa == "apagada") null else v("carga.potencia"),
        bateria = if (s?.tieneBateria == false) null else v("bateria.potencia"),
        calle = if (s?.tieneCalle == false) null else if (sit?.calle == "sin_luz") 0.0 else v("red.potencia"),
        soc = if (s?.tieneBateria == false) null else v("bateria.soc"),
        vieja = vieja, solCasi = l?.pvEstimado == true, casaCasi = l?.cargaCalculada == true,
    )
}

/** Una entrada de paneles: su número y lo que da, en W. Nulo: no se leyó. */
class Entrada(val n: Int, val w: Double?, /** Sale de voltios por amperios: el equipo no da los vatios. */ val calculada: Boolean)
private val ENTRADA = Regex("""pv\.(\d+)\.(potencia|tension|corriente)""")
fun entradasDe(l: Lectura?): List<Entrada> {
    if (l == null) return emptyList()
    return l.valores.keys.mapNotNull { ENTRADA.matchEntire(it)?.groupValues?.get(1)?.toInt() }.distinct().sorted().map { n ->
        val w = l.numero("pv.$n.potencia"); val v = l.numero("pv.$n.tension"); val a = l.numero("pv.$n.corriente")
        Entrada(n, w ?: if (v != null && a != null) v * a else null, w == null && v != null && a != null)
    }
}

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
) {
    fun hayAlgo() = (0 until hasta).any { !sol[it].isNaN() || !casa[it].isNaN() }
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
    return Dia(fecha, c[0], c[1], c[2], c[3], c[4], previsto, quien, sinLuz, hasta, sale, pone, h.totales.pv, h.totales.carga, h.totales.pvEstimado, h.totales.cargaCasi)
}
