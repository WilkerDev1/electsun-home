package net.electsun.home

import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import net.electsun.home.datos.Rutas
import net.electsun.home.datos.json
import java.time.Instant
import java.time.LocalDate
import kotlin.random.Random

/**
 * Las respuestas de las escenas con todo lo demás que manda la API (`packages/contracts`) y el reloj no usa, para medir lo guardado con su peso de verdad.
 * Todo inventado y siempre igual. El día va entero, hasta la medianoche: es cuando más pesa.
 */
class Parecido(escena: String = "noche", private val n: Int = 14, /** Las entradas de los inversores: 2 en una casa, decenas en una nave. */ private val entradas: Int = 2) {
    private val m = Mentira(escena).apply { quieta = true }; private val az = Random(7)
    private fun id(i: Int) = "%08x-0000-4000-8000-%012x".format(az.nextInt(), i)
    private fun lee(r: String) = runBlocking { m.lee(r) }.let(json::parseToJsonElement)
    private fun d(a: Double, b: Double, dec: Int = 1) = Math.pow(10.0, dec.toDouble()).let { k -> Math.round(az.nextDouble(a, b) * k) / k }
    private fun JsonObject.con(que: JsonObjectBuilder.() -> Unit) = JsonObject(this + buildJsonObject(que))
    private fun JsonObjectBuilder.medido(k: String, v: Double) = putJsonObject(k) { put("valor", v); put("tipo", "medido") }
    private fun JsonObjectBuilder.link(i: Int) = putJsonObject("monitoreo") { put("linkId", "EL-DEMO-%04d".format(i)); put("enLinea", true); put("origen", "real"); put("metodo", "bluetooth"); put("inversorDetectado", "Marca Demo 8K"); put("ultimaLectura", "2026-12-30T00:35:${10 + i % 50}.${100 + i}Z"); put("desde", "2026-12-28T11:02:33.120Z"); put("salida", "wifi"); put("version", "0.9.4"); put("via", "rs485"); put("senalDbm", -40 - az.nextInt(40)); put("enCola", 0); putJsonObject("llegaron") { put("hoy", d(0.8, 1.0, 3)); put("dias30", d(0.8, 1.0, 3)) } }

    private fun dia(o: JsonObject): JsonObject {
        val p = o["puntos"]!!.jsonArray.map { it.jsonObject }; val s = json.parseToJsonElement(m.dice()).jsonObject; val inicio = Instant.parse(p[0]["ts"]!!.jsonPrimitive.content)
        return o.con { putJsonArray("puntos") { for (i in 0 until 288) { val x = if (i < p.size) p[i] else p[i % p.size]; add(x.con { put("ts", inicio.plusSeconds(300L * i).toString().replace("Z", ".000Z")); putJsonObject("situacion") { for (k in listOf("frase", "fraseCampo", "tono", "calle", "casa", "bateria")) put(k, s[k]!!) } }) } }; reparto() }
    }
    private fun dias(o: JsonObject) = o.con { putJsonArray("puntos") { for (x in o["puntos"]!!.jsonArray) add(x.jsonObject.con { put("red", d(-9.0, 9.0)); put("bateria", d(-2.0, 2.0)); put("cargaBateria", d(3.0, 12.0)); put("descargaBateria", d(3.0, 12.0)); put("soc", JsonNull); put("cargaCalculada", false); put("sinLuzMin", az.nextInt(90)) }) }; reparto() }
    private fun JsonObjectBuilder.reparto() { putJsonObject("destinoSolar") { for (k in listOf("casa", "bateria", "calle", "resto")) put(k, d(0.0, 90.0, 3)) }; putJsonObject("repartoEnergia") { for (a in listOf("sol", "calle", "bateria", "sinOrigen")) putJsonObject(a) { for (k in listOf("casa", "bateria", "calle", "resto")) put(k, d(0.0, 90.0, 3)) }; put("diasFuera", 0) } }
    private fun ficha(o: JsonObject) = o.con {
        link(0); put("salud", 96); put("conPinza", true); put("foto", "/fotos/${id(1)}.jpg")
        putJsonArray("equipos") { for ((i, t) in listOf("panel", "panel", "inversor", "bateria", "monitoreo").withIndex()) add(buildJsonObject { put("id", id(i)); put("catalogoId", "demo-$t"); put("tipo", t); put("marca", "Marca Demo"); put("modelo", "Demo $t 8K"); put("cantidad", 1 + i); put("serie", "SERIE-DEMO-$i"); put("instalado", "2025-03-1$i"); put("instaladoPor", "Persona Demo")
            putJsonArray("garantias") { for (g in listOf("Producto", "Rendimiento")) add(buildJsonObject { put("concepto", g); put("vence", "2037-03-1$i"); put("condiciones", "Mantener conectado a internet"); put("estado", "vigente") }) }; putJsonArray("ficha") { for (e in listOf("Potencia", "Eficiencia", "Peso", "Medidas", "Tensión")) add(buildJsonObject { put("etiqueta", e); put("valor", "${d(1.0, 900.0)} u") }) }; put("notas", "Nota de demostración, con lo que apuntó quien lo instaló.") }) }
        putJsonObject("contacto") { put("nombre", "Persona Demo"); put("telefono", "809-555-0101"); put("direccion", "Calle de demostración 1") }; put("tarifaKwh", 11.4); put("instalado", "2025-03-12")
    }
    private fun lectura(o: JsonObject) = o.con { putJsonObject("valores") { for ((k, v) in o["valores"]!!.jsonObject) put(k, v); for (i in 1..2) put("pv.$i.corriente", d(0.0, 13.0, 2)); for (k in listOf("bateria.tension", "bateria.corriente", "bateria.temperatura", "bateria.soh", "bateria.ciclos", "bateria.celda.max", "bateria.celda.min", "respaldo.potencia", "respaldo.frecuencia", "inversor.tensionBus", "energia.pv.hoy", "energia.pv.total", "energia.carga.hoy", "energia.red.importada.hoy", "energia.red.exportada.hoy", "energia.bateria.cargada.hoy", "energia.bateria.descargada.hoy")) put(k, d(0.0, 400.0, 2)) } }

    val lista by lazy { JsonArray(List(n) { i -> lee(Rutas.SISTEMAS).jsonArray[0].jsonObject.con { put("id", id(i)); put("nombre", "Sistema Demo ${i + 1}"); put("sector", "Sector ${az.nextInt(40)}"); put("cliente", "Cliente Demo ${az.nextInt(900)}"); put("potenciaKwp", d(3.0, 15.0, 2)); put("foto", "/fotos/${id(i)}.jpg"); put("conPinza", true); link(i) } }) }
    val flota by lazy {
        val f = runBlocking { Mentira("varios").apply { quieta = true }.lee(Rutas.FLOTA) }.let(json::parseToJsonElement).jsonObject; val s = f["sistemas"]!!.jsonArray
        f.con { putJsonArray("sistemas") { for (i in 0 until n) add(s[i % s.size].jsonObject.con {
            put("id", id(i)); put("nombre", "Sistema Demo ${i + 1}"); put("sector", "Sector ${az.nextInt(40)}"); put("latitud", d(17.8, 19.9, 6)); put("longitud", d(-71.6, -68.4, 6)); put("salud", az.nextInt(60, 100)); put("equipoDistinto", false); medido("rendimiento", d(0.5, 1.1, 3)); medido("socPct", d(20.0, 100.0, 0)); medido("produccionW", d(0.0, 8000.0, 0)); medido("consumoW", d(200.0, 4000.0, 0)); medido("hoyKwh", d(0.0, 45.0, 2))
            putJsonArray("chispa") { for (h in 0 until 24) add(if (h in 7..18) d(100.0, 7000.0, 0) else 0.0) }; putJsonObject("dia") { for (k in listOf("pvKw", "esperadoKw")) putJsonArray(k) { for (h in 0 until 48) add(if (h in 13..37) d(0.1, 7.0, 2) else 0.0) } }
            putJsonObject("tecnico") { put("id", id(i % 4)); put("nombre", "Persona Demo") }; put("zonaHoraria", "America/Santo_Domingo"); put("almacenamientoKwh", 15.0); putJsonObject("inversor") { put("marca", "Marca Demo"); put("modelo", "Demo 8K"); put("potenciaKw", 8.0) }; put("mantenimiento", "2027-03-01"); put("foto", "/fotos/${id(i)}.jpg"); link(i)
        }) } }
    }
    val yo = """{"id":"u1","nombre":"Persona Demo","correo":"demo@demo.electsun.test","rol":"administrador","telefono":null}"""

    /** Las diez rutas de un sistema, con lo que contestan. */
    fun sistema(id: String, hoy: LocalDate = HOY): Map<String, String> = listOf(Rutas.sistema(id), Rutas.ahora(id), Rutas.historia(id, "dia", hoy), Rutas.alertas(id), Rutas.bateria(id), Rutas.pronostico(id), Rutas.historia(id, "semana", hoy, true), Rutas.historia(id, "mes", hoy, true), Rutas.calle(id), Rutas.strings(id, hoy)).associateWith { r ->
        val o = lee(r)
        when { r.endsWith("/ahora") -> lectura(o.jsonObject); "periodo=dia&fecha" in r && "historia" in r -> dia(o.jsonObject); "historia" in r -> dias(o.jsonObject); r == Rutas.sistema(id) -> ficha(o.jsonObject.con { put("id", id) }); "/strings" in r && entradas > 2 -> o.jsonObject.con { val e = o.jsonObject["entradas"]!!.jsonArray; putJsonArray("entradas") { for (i in 0 until entradas) add(e[i % e.size].jsonObject.con { put("mppt", i % 8 + 1); put("inversorId", id(i / 8)); putJsonArray("potenciaW") { for (h in 0 until 24) add(if (h in 7..18) d(500.0, 9000.0, 0) else 0.0) }; putJsonArray("diferencia") { for (h in 0 until 24) add(if (h in 8..17) JsonPrimitive(d(-0.3, 0.1, 3)) else JsonNull) } }) } }; else -> o }.toString()
    }
    companion object { val HOY: LocalDate = LocalDate.of(2026, 12, 29) }
}
