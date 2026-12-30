package net.electsun.home

import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import kotlinx.serialization.json.JsonPrimitive
import net.electsun.home.datos.Falla
import net.electsun.home.datos.Fuente
import net.electsun.home.datos.Porque
import net.electsun.home.nucleo.ZONA
import net.electsun.home.nucleo.alturaSol
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/** Las escenas de mentira, una por estado que hay que dibujar. Todo inventado; no sale en la versión de verdad. */
val ESCENAS = listOf("dia", "nublado", "amanecer", "tarde", "noche", "madrugada", "apagon", "apagon-sol", "apagon-oscuras", "sin-bateria", "sin-calle", "sin-conexion", "sin-internet", "ausente", "grande", "nuevo", "cargando", "varios", "cero", "sin-telefono", "sin-app", "nadie", "vencida", "codigo", "desiguales", "sin-leer", "tres", "noche-calle", "inyeccion-noche", "falla", "huecos")
/** Las que cambian solas, para ver el cambio en vivo: cada estado y los segundos que dura. Vuelven a empezar. (La app mira la hora una vez por minuto: el sol se pone al cumplirse.) */
val VIVAS = mapOf("se-va" to listOf("noche" to 12, "apagon" to 12), "se-va-con-sol" to listOf("tarde" to 12, "apagon" to 12), "anochece" to listOf("tarde" to 52, "noche" to 38), "recorrido" to listOf("tarde" to 23, "apagon" to 8), "carga" to listOf("nublado" to 9, "dia" to 9))
fun fuenteDeMentira(escena: String?): Fuente? = VIVAS[escena]?.let(::Viva) ?: escena?.takeIf { it in ESCENAS }?.let(::Mentira)

/** Va de una escena a otra y lo cuenta como el servidor: por el vivo, sin que nadie pregunte. */
class Viva(fases: List<Pair<String, Int>>) : Fuente {
    private val f = fases.map { Mentira(it.first) to it.second }; private val abierto = System.currentTimeMillis(); private val vuelta = f.sumOf { it.second }
    private fun fase(): Int { var s = ((System.currentTimeMillis() - abierto) / 1000 % vuelta).toInt(); return f.indexOfFirst { s -= it.second; s < 0 } }
    override fun ahora() = f[fase()].first.ahora()
    override val cadaMs = 3_000L
    override suspend fun lee(ruta: String) = f[fase()].first.lee(ruta)
    override suspend fun escucha(id: String, llega: (String, String) -> Unit): Boolean {
        var va = fase(); var avisos = f[va].first.avisos()
        while (true) {
            delay(500); val n = fase(); val m = f[n].first
            if (n != va) { va = n; llega("situacion", m.dice()); llega("lectura", m.mide()); val hay = m.avisos(); for ((k, a) in avisos) if (k !in hay) llega("alerta", a.replace("\"hasta\":null", "\"hasta\":\"2026-12-29T20:00:00Z\"")); for ((_, a) in hay) llega("alerta", a); avisos = hay }
            else if (System.currentTimeMillis() / 500 % 6 == 0L) llega("lectura", m.mide())
        }
    }
}

private val HOY: LocalDate = LocalDate.of(2026, 12, 29)
/** [hoy]: el día que se cuenta. Uno de antes está acabado y tiene sus propias nubes. */
class Mentira(private val escena: String, private val hoy: LocalDate = HOY) : Fuente {
    private val atras = (HOY.toEpochDay() - hoy.toEpochDay()).toInt()
    private val hora = if (atras > 0) 23.99 else when (escena) { "amanecer" -> 7.4; "tarde" -> 16.9; "noche", "sin-calle", "noche-calle", "inyeccion-noche" -> 20.6; "madrugada" -> 3.25; "apagon" -> 21.35; "apagon-oscuras" -> 19.7; "apagon-sol" -> 11.3; "nublado" -> 8.4; else -> 12.7 }
    private val inicio = hoy.atStartOfDay(ZONA).toInstant().toEpochMilli()
    private val abierto = System.currentTimeMillis()
    /** El reloj de la escena anda, para que las cifras cambien al mirarla. */
    override fun ahora() = inicio + (hora * 3_600_000).toLong() + (if (quieta) 0 else System.currentTimeMillis() - abierto)
    var quieta = false
    override val cadaMs = 3_000L

    private val grande = escena == "grande"; private val conBateria = escena !in listOf("sin-bateria", "apagon-oscuras", "inyeccion-noche", "falla") && !grande; private val conCalle = escena != "sin-calle"
    private val kwp = if (grande) 486.0 else 8.6; private val inversor = if (grande) 400.0 else 8.0; private val cabe = 15.0
    /** Lo que da cada string, en proporción. */ private val pesos by lazy { List(cuantos) { if (escena == "desiguales") (if (it == 0) 1.0 else 0.42) else 0.8 + 0.4 * ruido(it, 61) } }
    private val cuantos = if (grande) 9 else if (escena == "sin-bateria") 4 else if (escena == "tres") 3 else 2
    private val apagado = when (escena) { "apagon" -> 18.7..30.0; "apagon-sol" -> 9.6..30.0; "apagon-oscuras" -> 18.9..30.0; "dia" -> 5.2..5.9; else -> 40.0..41.0 }

    private fun ruido(n: Int, s: Int = 0): Double { var h = n * 374761393 + s * 668265263; h = (h xor (h shr 13)) * 1274126177; return ((h xor (h shr 16)) and 0x7fffffff) / 2147483647.0 }
    private fun suave(x: Double, s: Int): Double { val a = Math.floor(x).toInt(); val f = x - a; val k = f * f * (3 - 2 * f); return ruido(a, s) * (1 - k) + ruido(a + 1, s) * k }

    private class Paso(val h: Double, val pv: Double, val casa: Double, val bat: Double, val red: Double, val soc: Double, val oscuro: Boolean)
    /** Un día entero a pasos de 5 minutos: el sol con sus nubes, la casa con sus horas y la batería haciendo cuentas. */
    private val dia: List<Paso> by lazy {
        var soc = if (escena.startsWith("apagon")) 58.0 else 30.0
        List(288) { i ->
            val h = i / 12.0 + 1 / 24.0; val alt = alturaSol(inicio + (h * 3_600_000).toLong()); val claro = if (alt > 0) sin(Math.toRadians(alt)) * exp(-0.1 / sin(Math.toRadians(alt + 1.5))) * 1.36 else 0.0
            val nube = 1 - 0.62 * max(0.0, suave(h * 1.7 + atras * 31, 3) - 0.45) / 0.55 - 0.12 * suave(h * 7, 4)
            var pv = min(inversor * 1000, kwp * 1000 * 0.9 * claro * nube)
            val base = if (grande) 120_000 + 160_000 * bell(h, 13.0, 3.6) else 420 + 900 * bell(h, 7.2, 0.8) + 1500 * bell(h, 12.9, 0.9) + 2300 * bell(h, 19.8, 1.6) + 700 * bell(h, 22.5, 1.0)
            val casa = base * (0.86 + 0.3 * suave(h * 5 + atras * 97, 7)) + if (!grande && ruido(i / 3 + atras * 113, 9) > 0.9) 900 else 0
            val oscuro = h in apagado || !conCalle; val r = pv - casa; var bat = 0.0; var red = 0.0
            if (escena == "falla" && h > 11.5) pv = 0.0; if (escena == "noche-calle" && h > 18) soc = 21.0
            if (conBateria) { bat = if (r > 0) -min(r, if (soc < 99.5) (if (h < 13.5) 2700.0 else 4200.0) else 0.0) else if (soc > 21) min(-r, 5000.0) else 0.0; soc = (soc - bat / 12 / 1000 / cabe * 100 * (if (bat < 0) 0.95 else 1.03)).coerceIn(5.0, 100.0) }
            if (!oscuro) red = casa - pv - bat else if (pv > casa - bat) pv = max(0.0, casa - bat)
            Paso(h, pv, if (oscuro && !conBateria && conCalle) 0.0 else casa, bat, red, soc, h in apagado)
        }
    }
    private fun bell(h: Double, c: Double, a: Double) = exp(-((h - c) / a) * ((h - c) / a))
    private fun en(h: Double) = dia[(h * 12).toInt().coerceIn(0, 287)]
    private fun ts(h: Double) = Instant.ofEpochMilli(inicio + (h * 3_600_000).toLong()).toString()
    private fun hAhora() = (ahora() - inicio) / 3_600_000.0
    private fun JsonObjectBuilder.dato(k: String, v: Double?, tipo: String = "medido", motivo: String = "sin_datos") = putJsonObject(k) { if (v == null) { put("valor", JsonNull); put("motivo", motivo) } else { put("valor", r1(v)); put("tipo", tipo) } }
    private fun r1(v: Double) = Math.round(v * 10) / 10.0

    private val caido = escena == "sin-conexion"; private val hCaida = 9.55
    private val autonomia: Int? get() = if (!conBateria || caido) null else { val p = en(hora); if (p.bat > 60 && p.pv < 60) (((p.soc - 20) / 100 * cabe * 1000) / p.casa * 60).toInt().coerceAtLeast(0) else null }

    private fun situacion() = buildJsonObject {
        val p = en(hora); val noche = p.pv < 40; val cor = p.oscuro && conCalle
        val frase = when (escena) {
            "sin-conexion" -> "Sin conexión con tu sistema"; "apagon-oscuras" -> "Sin red eléctrica. Tu casa está sin energía"
            "apagon" -> "Sin red eléctrica. Con la batería"; "apagon-sol" -> "Sin red eléctrica. Con energía solar y cargando la batería"
            "nuevo" -> "Esperando los primeros datos"; "grande" -> "Con energía solar y la red"; "sin-bateria" -> "Con energía solar y exportando a la red"
            else -> if (noche) "Con la batería" else if (p.bat < -60) "Con energía solar y cargando la batería" else if (p.bat > 60) "Con energía solar y la batería" else "Con energía solar y exportando a la red"
        }
        put("frase", frase); put("fraseCampo", frase.replace("tu ", "el ")); put("tono", when { caido -> "sin_datos"; escena == "nuevo" -> "sin_datos"; cor -> "urgente"; else -> "bien" })
        put("calle", if (!conCalle) "no_tiene" else if (caido) "sin_dato" else if (cor) "sin_luz" else "con_luz"); put("casa", if (caido) "sin_dato" else if (cor && !conBateria) "apagada" else "encendida")
        putJsonArray("fuentes") { }; put("bateria", if (!conBateria) "no_tiene" else if (caido) "sin_dato" else if (p.bat > 60) "en_uso" else if (p.bat < -60) "cargando" else "en_reposo")
        put("autonomiaMin", autonomia); put("reservaSupuesta", escena == "noche"); put("nubosidad", 0.2); put("alertaId", if (cor) "a1" else null as String?)
    }
    fun dice() = situacion().toString(); fun mide() = lectura().toString(); fun avisos() = alertas().associate { (it["id"] as JsonPrimitive).content to it.toString() }
    private fun monitoreo() = buildJsonObject { put("linkId", "EL-DEMO"); put("enLinea", !caido); put("ultimaLectura", if (escena == "nuevo") null as String? else ts(if (caido) hCaida else hAhora())); put("desde", ts(if (caido) hCaida + 0.05 else 1.0)) }
    private fun sistema(detalle: Boolean) = buildJsonObject {
        put("id", ID); put("nombre", if (grande) "Nave Demo Haina" else "Casa Demo"); put("tipo", if (!conCalle) "aislado" else if (conBateria) "hibrido" else "inyeccion"); put("escena", if (grande) "fabrica" else "casa")
        put("sector", if (grande) "Haina" else "Arroyo Hondo"); put("provincia", if (grande) "San Cristóbal" else "Distrito Nacional"); put("potenciaKwp", kwp); put("salud", 96); put("alertasActivas", alertas().size)
        put("situacion", situacion()); put("averiado", JsonNull); put("monitoreo", monitoreo()); put("cliente", JsonNull); put("campoQueNoExiste", 1)
        if (detalle) { put("zonaHoraria", "America/Santo_Domingo"); put("latitud", 18.48); put("longitud", -69.93); put("almacenamientoKwh", if (conBateria) cabe else null as Double?); put("reservaPct", 20); put("potenciaInversorKw", inversor); if (escena != "sin-calle") putJsonArray("strings") { for (i in 1..cuantos) add(buildJsonObject { put("id", "s$i"); put("mppt", i); put("nombre", "String $i"); put("enSerie", Math.round(kwp * 1000 / cuantos / 550)); putJsonObject("panel") { put("marca", "Marca Demo"); put("modelo", "Demo 550"); put("potenciaW", 550) } }) }; putJsonArray("equipos") { add(buildJsonObject { put("tipo", "inversor"); put("marca", "Marca Demo"); put("modelo", if (grande) "Demo 50K" else "Demo 8K"); put("cantidad", if (grande) 8 else 1) }) } }
    }
    private fun lectura(): JsonObject {
        val h = if (caido) hCaida else if (quieta) hora else hAhora().coerceAtMost(23.9); val p = en(h); val m = if (quieta) 1.0 else 0.97 + 0.06 * ruido((ahora() / 3000).toInt())
        return buildJsonObject {
            put("ts", ts(h)); put("origen", "real"); put("antigua", caido); putJsonArray("fallidas") { }
            putJsonObject("valores") {
                put("pv.potencia", Math.round(p.pv * m)); if (escena != "ausente") put("carga.potencia", Math.round(p.casa * m))
                if (conBateria) { put("bateria.potencia", Math.round(p.bat * m)); if (escena != "ausente") put("bateria.soc", Math.round(p.soc)) }
                if (conCalle) put("red.potencia", Math.round(p.red * m)); 
                // El inversor informa de todas sus entradas, también de las vacías.
                if (!grande) for (i in cuantos + 1..7) { put("pv.$i.potencia", 0); put("pv.$i.tension", 0.0) }
                for (i in 1..cuantos) { if (escena == "sin-leer" && i == 2) continue; val w = p.pv * m * pesos[i - 1] / pesos.sum() * (if (cuantos == 4 && i == 3) 0.35 else 1.0); put("pv.$i.potencia", Math.round(w)); put("pv.$i.tension", if (p.pv > 40) 372.4 - i else 0.0) }
                put("inversor.estado", if (escena == "falla") "falla" else if (p.oscuro) "respaldo" else if (p.bat < -60) "cargando" else if (p.bat > 60) "descargando" else if (p.pv > 40) "en_red" else "espera")
                put("inversor.potencia", Math.round((p.pv + p.bat) * m)); put("inversor.temperatura", r1(31 + 22 * (p.pv + abs(p.bat)) / inversor / 1000)); if (!p.oscuro) { put("red.tension", 239.6); put("red.frecuencia", 60.01) } else put("respaldo.tension", 240.1); put("inversor.horas", 9120)
            }
        }
    }
    private fun historiaDia(): JsonObject {
        val hasta = if (escena == "nuevo") 0.0 else if (caido) hCaida else hora; val P = dia.filter { it.h <= hasta && !(escena == "ausente" && it.h in 9.2..10.6) }
        fun suma(f: (Paso) -> Double) = r1(P.sumOf(f) / 12000)
        return buildJsonObject {
            put("periodo", "dia"); put("desde", ts(0.0)); put("hasta", ts(24.0)); put("origen", "real"); put("unidad", "W"); put("cobertura", 1)
            putJsonArray("puntos") { for (p in P) add(buildJsonObject {
                put("ts", ts(p.h - 1 / 24.0)); put("pv", Math.round(p.pv)); put("carga", if (escena == "ausente") null as Long? else Math.round(p.casa)); put("red", Math.round(p.red)); put("bateria", if (conBateria) Math.round(p.bat) else null as Long?); put("soc", if (conBateria) r1(p.soc) else null as Double?)
                val s = min(p.pv, p.casa); val b = min(max(p.bat, 0.0), p.casa - s); putJsonObject("origen") { put("solar", Math.round(s)); put("bateria", Math.round(b)); put("red", Math.round(max(0.0, p.casa - s - b))) }; put("sinLuzMin", if (p.oscuro) 5 else 0)
            }) }
            putJsonObject("totales") {
                put("pv", if (P.isEmpty()) null as Double? else suma { it.pv }); put("carga", if (P.isEmpty() || escena == "ausente") null as Double? else suma { it.casa }); put("importada", suma { max(it.red, 0.0) }); put("exportada", suma { max(-it.red, 0.0) })
                put("cargaBateria", if (conBateria) suma { max(-it.bat, 0.0) } else null as Double?); put("descargaBateria", if (conBateria) suma { max(it.bat, 0.0) } else null as Double?)
                put("autonomia", if (P.isEmpty()) null as Double? else 1 - P.sumOf { max(0.0, it.casa - min(it.pv, it.casa) - max(it.bat, 0.0)) } / max(1.0, P.sumOf { it.casa })); put("ahorroEstimado", JsonNull)
            }
            if (P.isNotEmpty()) putJsonObject("origenConsumo") { val s = suma { min(it.pv, it.casa) }; val b = suma { min(max(it.bat, 0.0), it.casa - min(it.pv, it.casa)) }; put("solar", s); put("bateria", b); put("red", r1(max(0.0, suma { it.casa } - s - b))) } else put("origenConsumo", JsonNull)
        }
    }
    private fun kwhDia(d: LocalDate): Pair<Double, Double> { val n = d.toEpochDay().toInt(); val k = kwp / 8.6; return (18 + 22 * Math.pow(ruido(n, 1), 0.6)) * k to (19 + 11 * ruido(n, 2) + (if (d.dayOfWeek.value >= 6) 5 else 0)) * k }
    private fun historiaDias(n: Int, periodo: String) = buildJsonObject {
        put("periodo", periodo); put("desde", hoy.minusDays(n - 1L).atStartOfDay(ZONA).toInstant().toString()); put("hasta", ts(24.0)); put("origen", "real"); put("unidad", "kWh"); put("cobertura", 0.97)
        var S = 0.0; var Co = 0.0; var B = 0.0; var R = 0.0
        putJsonArray("puntos") { for (i in n - 1 downTo 0) {
            val d = hoy.minusDays(i.toLong()); val (sol, casa) = if (i == 0) historiaDia().let { h -> val t = h["totales"] as JsonObject; (t["pv"] as? JsonPrimitive)?.content?.toDoubleOrNull().let { it ?: 0.0 } to ((t["carga"] as? JsonPrimitive)?.content?.toDoubleOrNull() ?: 0.0) } else kwhDia(d)
            val hueco = (n > 7 && i == 12) || escena == "nuevo"
            add(buildJsonObject {
                put("ts", d.atStartOfDay(ZONA).toInstant().toString())
                if (hueco) { put("pv", JsonNull); put("carga", JsonNull); put("origen", JsonNull) } else {
                    put("pv", r1(sol)); put("carga", r1(casa)); val s = min(sol * 0.48, casa * 0.62); val b = if (conBateria) min(casa - s, sol * 0.32) else 0.0; val r = casa - s - b; S += s; B += b; R += r; Co += casa
                    put("importada", r1(r)); put("exportada", r1(max(0.0, sol - s - b * 1.1))); putJsonObject("origen") { put("solar", r1(s)); put("bateria", r1(b)); put("red", r1(r)) }
                }
            })
        } }
        putJsonObject("totales") { put("pv", if (escena == "nuevo") null as Double? else r1((0 until n).sumOf { kwhDia(hoy.minusDays(it.toLong())).first })); put("carga", r1(Co)); put("importada", r1(R)); put("autonomia", if (Co > 0) (S + B) / Co else null) }
        if (Co > 0) putJsonObject("origenConsumo") { put("solar", r1(S)); put("bateria", r1(B)); put("red", r1(R)) } else put("origenConsumo", JsonNull)
    }
    private fun bateria() = buildJsonObject {
        put("periodo", "dia"); if (!conBateria) put("motivo", "sin_bateria") else put("motivo", JsonNull); dato("capacidadKwh", if (conBateria) cabe else null)
        val p = en(hora); val sabe = conBateria && !caido && escena != "nuevo"; val P = dia.filter { it.h <= hora }
        putJsonObject("ahora") {
            put("estado", if (p.bat < -60) "cargando" else if (p.bat > 60) "en_uso" else "en_reposo"); dato("socPct", p.soc.takeIf { sabe && escena != "ausente" }); dato("sohPct", 98.0.takeIf { sabe }); dato("potenciaW", p.bat.takeIf { sabe }); dato("temperaturaC", 31.5.takeIf { sabe })
            dato("autonomiaMin", autonomia?.toDouble(), "estimado"); putJsonObject("siSeVaLaLuz") { dato("horas", (((p.soc - 20) / 100 * cabe * 1000) / max(400.0, p.casa)).takeIf { sabe }, "estimado") }
            dato("guardadoKwh", (p.soc / 100 * cabe).takeIf { sabe }, "calculado"); putJsonObject("reserva") { put("pct", 20); put("supuesta", escena == "noche") }
            putJsonObject("estimacion") { if (sabe && p.bat < -60) { put("tipo", "llena"); put("ts", ts(hora + (100 - p.soc) / 100 * cabe * 1000 / -p.bat)) } else { put("tipo", JsonNull); put("motivo", "en_reposo") } }
        }
        putJsonObject("resumen") { dato("cargadoKwh", (P.sumOf { max(-it.bat, 0.0) } / 12000).takeIf { sabe }); dato("usadoKwh", (P.sumOf { max(it.bat, 0.0) } / 12000).takeIf { sabe }) }
    }
    private fun calle() = buildJsonObject {
        val d0 = hoy.minusDays(29); put("periodo", "mes"); put("desde", d0.toString()); put("hasta", hoy.toString()); put("motivo", if (conCalle) null as String? else "sin_calle")
        val cortes = (0..28).filter { ruido(it, 21) > 0.62 }.map { val a = if (ruido(it, 22) > 0.35) 17.5 + 4 * ruido(it, 23) else 4 + 9 * ruido(it, 23); Triple(it, a, 0.3 + 2.8 * ruido(it, 24)) } + if (apagado.start < 24) listOf(Triple(29, apagado.start, min(apagado.endInclusive, hora) - apagado.start)) else emptyList()
        dato("horasSinLuz", cortes.sumOf { it.third }); dato("apagones", cortes.size.toDouble()); dato("masLargoMin", cortes.maxOf { it.third } * 60)
        putJsonArray("cortes") { for ((i, a, t) in cortes.reversed()) add(buildJsonObject { val m = d0.plusDays(i.toLong()).atStartOfDay(ZONA).toInstant().toEpochMilli(); put("desde", Instant.ofEpochMilli(m + (a * 3.6e6).toLong()).toString()); put("hasta", if (i == 29 && apagado.endInclusive > hora) null as String? else Instant.ofEpochMilli(m + ((a + t) * 3.6e6).toLong()).toString()); put("minutos", (t * 60).toInt()); put("cubrio", if (conBateria) "si" else "no") }) }
        putJsonArray("puntos") { for (i in 0..29) add(buildJsonObject { val d = d0.plusDays(i.toLong()); val m = d.atStartOfDay(ZONA).toInstant().toEpochMilli(); put("fecha", d.toString()); put("minutosSinLuz", cortes.filter { it.first == i }.sumOf { it.third * 60 }.toInt()); putJsonArray("leido") { if (i != 17) add(buildJsonObject { put("desde", Instant.ofEpochMilli(m).toString()); put("hasta", Instant.ofEpochMilli(m + ((if (i == 29) hora else 24.0) * 3.6e6).toLong()).toString()) }) } }) }
    }
    private fun pronostico() = buildJsonObject {
        put("fuente", "emulador"); put("motivo", JsonNull); val total = dia.sumOf { it.pv } / 12000
        putJsonObject("hoy") { dato("esperadoKwh", total * 1.05, "estimado"); dato("producidoKwh", dia.filter { it.h <= hora }.sumOf { it.pv } / 12000) }
        putJsonArray("horas") { for (h in 0 until 24) { val x = h + 0.5; val alt = alturaSol(inicio + (x * 3.6e6).toLong()); add(buildJsonObject { put("ts", ts(h.toDouble())); put("kwh", r1(if (alt > 0) min(inversor, kwp * 0.86 * sin(Math.toRadians(alt)) * 1.2) * (if (escena == "madrugada" && h == 9) 0.4 else 1.0) else 0.0)) }) } }
        putJsonArray("dias") { val f = listOf(1.0, 1.12, 0.62, 0.38, 0.84, 1.08, 0.95); for (i in 0..6) add(buildJsonObject { put("fecha", hoy.plusDays(i.toLong()).toString()); val v = total * f[i]; dato("kwh", v, "estimado"); put("bajo", r1(v * (0.86 - i * 0.03))); put("alto", r1(v * (1.1 + i * 0.03))) }) }
    }
    private fun alerta(id: String, asunto: String, gravedad: String, titulo: String, detalle: String, desde: Double, accion: String = "ninguna") = buildJsonObject { put("id", id); put("codigo", asunto); put("asunto", asunto); put("gravedad", gravedad); put("titulo", titulo); put("detalle", detalle); put("accion", accion); put("tecnico", JsonNull); put("desde", ts(desde)); put("hasta", JsonNull) }
    private fun alertas(): List<JsonObject> = when (escena) {
        "apagon" -> listOf(alerta("a1", "apagon", "critica", "Sin red eléctrica", "Tu casa sigue con la batería.", apagado.start), alerta("a2", "inversor_caliente", "aviso", "Temperatura alta en el inversor", "Revisa que esté ventilado.", 13.2))
        "apagon-sol", "apagon-oscuras" -> listOf(alerta("a1", "apagon", "critica", "Sin red eléctrica", if (conBateria) "Tu casa sigue con el sol y la batería." else "Vuelve sola cuando regrese la red.", apagado.start))
        "sin-conexion" -> listOf(alerta("a3", "sin_conexion", "aviso", "Sin conexión con tu sistema", "No nos llegan datos. Revisa el internet de la casa.", hCaida, "esperar"))
        "tarde" -> listOf(alerta("a2", "inversor_caliente", "aviso", "Temperatura alta en el inversor", "Revisa que esté ventilado.", 14.6))
        else -> emptyList()
    }
    private fun varios(n: Int = 214) = buildJsonObject {
        val A = listOf("Villa", "Casa", "Finca", "Colmado", "Residencial", "Taller", "Hotel", "Clínica"); val B = listOf("Las Palmas", "Naranjo", "El Limón", "Bella Vista", "Los Robles", "Mirador", "Cayacoa", "La Loma", "Coral", "Aurora", "Jazmín"); val L = listOf("Naco", "Gurabo", "Bávaro", "Haina", "Jarabacoa", "Boca Chica", "Los Alcarrizos")
        val est = IntArray(5); val N = listOf("bien", "aviso", "falla", "sin_conexion", "sin_datos")
        val S = List(n) { i ->
            val r = ruido(i, 40); val e = if (r > 0.965) 2 else if (r > 0.93) 3 else if (r > 0.9) 1 else if (r > 0.885) 4 else 0; est[e]++; val k = 3 + 12 * ruido(i, 41); val callado = e >= 3; val c = 0.4 + 0.6 * ruido(i, 42)
            buildJsonObject {
                put("id", if (i == 0) ID else "00000000-0000-4000-8000-%012d".format(i)); put("nombre", "${A[i % 8]} ${B[(i * 7) % 11]}${if (i > 87) " ${i / 88 + 1}" else ""}"); put("cliente", "Cliente Demo ${i + 1}"); put("sector", L[i % 7]); put("provincia", "Demo"); put("latitud", 18.5); put("longitud", -69.9); put("tipo", "hibrido"); put("escena", "casa"); put("estado", N[e])
                putJsonObject("situacion") { val f = when (e) { 2 -> if (i % 2 == 0) "Sin red eléctrica y batería baja" else "Parte de los paneles no produce"; 3 -> "Sin conexión con el sistema"; 1 -> "Temperatura alta en el inversor"; 4 -> "Esperando los primeros datos"; else -> "Con energía solar y cargando la batería" }; put("frase", f); put("fraseCampo", f); put("tono", if (e == 2) "urgente" else if (callado) "sin_datos" else "bien"); put("calle", "con_luz"); put("casa", "encendida"); put("bateria", "cargando") }
                put("potenciaKwp", r1(k)); put("alertas", if (e in 1..3) 1 else 0); dato("socPct", (30 + 70 * ruido(i, 43)).takeIf { !callado }); dato("produccionW", (k * 700 * c * (if (e == 2) 0.3 else 1.0)).takeIf { !callado }); dato("consumoW", (400 + 2600 * ruido(i, 44)).takeIf { !callado }); dato("hoyKwh", (k * 2.6 * c).takeIf { !callado })
                putJsonArray("chispa") { for (h in 0 until 24) { val x = (h + hora.toInt() + 1) % 24; if (callado && h > 18) add(JsonNull) else add(JsonPrimitive((dia[x * 12 + 6].pv * k / 8.6 * c * (0.7 + 0.5 * ruido(i * 24 + x, 45))).toInt())) } }
                put("ultimaLectura", ts(if (callado) 7.0 - 3 * ruido(i, 46) else hora))
            }
        }
        put("ts", ts(hora)); putJsonObject("resumen") { put("sistemas", n); put("conDatos", n - est[3] - est[4]); dato("produccionW", 812_400.0); dato("hoyKwh", 3_120.0) }; putJsonObject("estados") { N.forEachIndexed { i, x -> put(x, est[i]) } }; put("sistemas", JsonArray(S)); putJsonArray("alertas") { }
    }

    /** Hoy, hora a hora, cada string y lo que se aparta de los otros. */
    private fun strings() = buildJsonObject {
        val hasta = if (caido) hCaida else hora
        fun w(i: Int, h: Int): Double? = if (h > hasta || escena == "nuevo" || (escena == "sin-leer" && i == 1) || (escena == "huecos" && i == 1 && h in 10..11)) null else dia.filter { it.h >= h && it.h < h + 1 && it.h <= hasta }.ifEmpty { null }?.let { P -> P.sumOf { it.pv } / P.size * pesos[i] / pesos.sum() * (0.94 + 0.12 * ruido(h * 7 + i, 77)) }
        put("periodo", "dia"); put("desde", "$hoy"); put("hasta", "$hoy"); putJsonArray("ts") { for (h in 0 until 24) add(JsonPrimitive(ts(h.toDouble()))) }
        putJsonArray("entradas") { if (escena != "sin-calle") for (i in 0 until cuantos) add(buildJsonObject {
            fun otras(h: Int) = (0 until cuantos).filter { it != i }.mapNotNull { w(it, h) }.sorted().let { if (it.isEmpty()) null else it[it.size / 2] }
            fun aparta(h: Int): Double? { val a = w(i, h) ?: return null; val b = otras(h)?.takeIf { it > 200 } ?: return null; return Math.round((a - b) / b * 1000) / 1000.0 }
            put("mppt", i + 1); put("nombre", "String ${i + 1}"); put("paneles", Math.round(kwp * 1000 / cuantos / 550)); putJsonArray("potenciaW") { for (h in 0 until 24) add(w(i, h)?.let { JsonPrimitive(Math.round(it)) } ?: JsonNull) }
            putJsonArray("diferencia") { for (h in 0 until 24) add(aparta(h)?.let(::JsonPrimitive) ?: JsonNull) }
            val d = (0 until 24).mapNotNull(::aparta); putJsonObject("diferenciaPeriodo") { if (d.isEmpty()) { put("valor", JsonNull); put("motivo", "sin_datos") } else { put("valor", Math.round(d.average() * 1000) / 1000.0); put("tipo", "calculado") } }
        }) }
    }
    override suspend fun lee(ruta: String): String {
        when (escena) { "sin-telefono", "vencida", "codigo" -> throw Falla(if (escena == "vencida") Porque.Vencida else Porque.SinTelefono); "sin-app" -> throw Falla(Porque.SinApp); "nadie" -> throw Falla(Porque.NadieDentro) }
        if (escena == "cargando") awaitCancellation()
        if (!quieta) delay(350)
        val varios = escena == "varios"; val otro = ruta.substringAfter("periodo=dia&fecha=", "").takeIf { it.isNotEmpty() }?.let(LocalDate::parse)?.takeIf { it < hoy }
        // Hace cuatro días no hubo lecturas, para ver el hueco.
        if (otro != null) return Mentira(if (escena == "nuevo" || HOY.toEpochDay() - otro.toEpochDay() == 4L) "nuevo" else if (escena in listOf("grande", "sin-bateria", "sin-calle", "tres", "desiguales", "noche-calle", "inyeccion-noche")) escena else "dia", otro).also { it.quieta = true }.lee(ruta)
        return when {
            ruta == "/yo" -> buildJsonObject { put("id", "u1"); put("nombre", "Persona Demo"); put("correo", "demo@demo.electsun.test"); put("rol", if (varios) "administrador" else "cliente") }
            ruta == "/sistemas" -> if (escena == "cero") JsonArray(emptyList()) else if (varios) JsonArray(List(214) { JsonObject(sistema(false) + ("id" to JsonPrimitive(if (it == 0) ID else "00000000-0000-4000-8000-%012d".format(it)))) }) else JsonArray(listOf(sistema(false)))
            ruta == "/flota" -> varios(if (varios) 214 else 1)
            ruta.endsWith("/ahora") -> if (escena == "nuevo") JsonNull else lectura()
            "periodo=dia" in ruta && "historia" in ruta -> historiaDia()
            "periodo=semana" in ruta -> historiaDias(7, "semana")
            "historia?periodo=mes" in ruta -> historiaDias(30, "mes")
            "/bateria" in ruta -> bateria()
            "/calle" in ruta -> calle()
            "/strings" in ruta -> strings()
            "/pronostico" in ruta -> pronostico()
            "/alertas" in ruta -> JsonArray(alertas())
            else -> sistema(true)
        }.toString()
    }
    private companion object { const val ID = "11111111-1111-4111-8111-111111111111" }
}
