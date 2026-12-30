package net.electsun.home.nucleo

import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit

val ZONA: ZoneId = ZoneId.of("America/Santo_Domingo")
private val MES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
private val DIA = listOf("lun", "mar", "mié", "jue", "vie", "sáb", "dom")
private val DIA_LARGO = listOf("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")

fun zonaDe(z: String?): ZoneId = z?.let { runCatching { ZoneId.of(it) }.getOrNull() } ?: ZONA
fun msDe(ts: String?): Long? = ts?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
fun diaDe(ms: Long, z: ZoneId): LocalDate = Instant.ofEpochMilli(ms).atZone(z).toLocalDate()
fun fechaDe(f: String): LocalDate? = runCatching { LocalDate.parse(f.take(10)) }.getOrNull()
/** Hora decimal del día en esa zona: 13.5 es la 1:30 pm. */
fun horaDe(ms: Long, z: ZoneId): Double = Instant.ofEpochMilli(ms).atZone(z).toLocalTime().toSecondOfDay() / 3600.0
fun medianoche(d: LocalDate, z: ZoneId): Long = d.atStartOfDay(z).toInstant().toEpochMilli()

/** «3:20 pm». A las 5:16:50 son las 5:16. */
fun reloj(h: Double, minutos: Boolean = true): String {
    val m = Math.floorMod((h * 60 + 1e-6).toInt(), 1440); val H = m / 60; val M = m % 60
    return "${if (H % 12 == 0) 12 else H % 12}${if (minutos || M > 0) ":" + M.toString().padStart(2, '0') else ""}\u00a0${if (H < 12) "am" else "pm"}"
}
/** «6:42 – 9:21 pm»: la mitad del día no se repite. */
fun rango(a: Double, b: Double, minutos: Boolean = true): String { val x = reloj(a, minutos); val y = reloj(b, minutos); return "${if (x.takeLast(2) == y.takeLast(2)) x.dropLast(3) else x} – $y" }
fun relojMs(ms: Long, z: ZoneId) = reloj(horaDe(ms, z))
fun corta(d: LocalDate) = "${d.dayOfMonth} ${MES[d.monthValue - 1]}"
fun semana3(d: LocalDate) = DIA[d.dayOfWeek.value - 1]
fun letraDia(d: LocalDate) = if (d.dayOfWeek == DayOfWeek.WEDNESDAY) "X" else DIA[d.dayOfWeek.value - 1].take(1).uppercase()
fun diaLargo(d: LocalDate) = DIA_LARGO[d.dayOfWeek.value - 1]
/** «Hoy», «Ayer», «Mañana», «sáb 26». */
fun diceDia(d: LocalDate, hoy: LocalDate): String = when (ChronoUnit.DAYS.between(hoy, d)) { 0L -> "Hoy"; -1L -> "Ayer"; 1L -> "Mañana"; else -> "${semana3(d)} ${d.dayOfMonth}" }
/** Cuándo pasó algo, siempre con su hora: «Hoy, 5:16 pm», «Ayer, 7:20 pm», «24 dic, 3:00 pm». */
fun conHora(ms: Long, ahora: Long, z: ZoneId): String {
    val d = diaDe(ms, z); val hoy = diaDe(ahora, z)
    return "${when (d) { hoy -> "Hoy"; hoy.minusDays(1) -> "Ayer"; else -> corta(d) + if (d.year != hoy.year && ChronoUnit.DAYS.between(d, hoy) > 300) " ${d.year}" else "" }}, ${relojMs(ms, z)}"
}
/** La hora si fue hoy; si no, con su día. */
fun horaODia(ms: Long, ahora: Long, z: ZoneId) = if (diaDe(ms, z) == diaDe(ahora, z)) relojMs(ms, z) else conHora(ms, ahora, z)
/** Un aviso entero (sistema.md, «Avisos»): desde cuándo, y cuánto lleva o cuánto duró. */
fun lapso(desde: Long, hasta: Long?, ahora: Long): String { val min = (((hasta ?: ahora) - desde).coerceAtLeast(0) / 60_000).toInt(); return if (hasta == null) "lleva ${duracion(min)}" else "duró ${duracion(min)}" }
fun cuandoAviso(desde: Long, hasta: Long?, ahora: Long, z: ZoneId) = "${conHora(desde, ahora, z)}, ${lapso(desde, hasta, ahora)}"
/** Solo la hora, para enseñarla junto a otras. */
fun LocalTime.decimal() = toSecondOfDay() / 3600.0

/** Cuánto esperar tras cada fallo seguido: el doble que la vez anterior, con un tope. Al salir bien vuelve a empezar. */
class Espera(private val primera: Long, private val tope: Long) {
    private var va = primera
    @Synchronized fun falla(): Long = va.also { va = minOf(va * 2, tope) }
    @Synchronized fun bien() { va = primera }
}

/** Como mucho una vez cada tanto. Dice cuánto hay que esperar (0, ya), o nulo si ya hay una esperando que servirá igual. */
class Freno(private val cada: Long) {
    private var turno = Long.MIN_VALUE / 2
    @Synchronized fun toca(ahora: Long): Long? = when { ahora - turno >= cada -> { turno = ahora; 0 }; turno > ahora -> null; else -> { turno += cada; turno - ahora } }
}
