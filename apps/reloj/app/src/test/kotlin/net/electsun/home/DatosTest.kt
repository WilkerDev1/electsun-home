package net.electsun.home

import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.builtins.ListSerializer
import net.electsun.home.datos.*
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.util.zip.GZIPOutputStream

private fun falla(p: Porque, que: suspend () -> Unit) = try { runBlocking { que() }; fail("tenía que fallar con $p") } catch (e: Falla) { assertEquals(p, e.porque) }

class JsonTest {
    @Test fun `un campo nuevo se ignora y uno que falta queda nulo`() {
        val s = json.decodeFromString<Sistema>("""{"id":"a","nombre":"Casa Demo","algoNuevo":{"x":[1]},"potenciaKwp":null,"situacion":{"frase":"Con la batería","tono":"raro","bateria":"no_tiene","autonomiaMin":null}}""")
        assertEquals("Casa Demo", s.nombre); assertNull(s.potenciaKwp); assertFalse(s.tieneBateria); assertTrue(s.tieneCalle); assertNull(s.situacion.autonomiaMin)
    }
    @Test fun `un dato trae valor o motivo`() { val d = json.decodeFromString<Dato>("""{"valor":null,"motivo":"sin_datos"}"""); assertNull(d.valor); assertEquals("sin_datos", d.motivo); assertTrue(json.decodeFromString<Dato>("""{"valor":3.5,"tipo":"estimado"}""").aproximado) }
    @Test fun `los valores pueden ser números o palabras`() { val l = json.decodeFromString<Lectura>("""{"ts":"2026-12-29T16:00:00Z","valores":{"pv.potencia":4812,"inversor.estado":"en_red","x":true}}"""); assertEquals(4812.0, l.numero("pv.potencia")!!, 0.0); assertEquals("en_red", l.texto("inversor.estado")); assertNull(l.numero("inversor.estado")); assertNull(l.numero("no.esta")) }
    @Test fun `la lista vacía es una lista`() = assertTrue(json.decodeFromString(ListSerializer(Sistema.serializer()), "[]").isEmpty())
}

class SobreTest {
    private fun sobre(t: String) = ByteArrayOutputStream().also { s -> GZIPOutputStream(s).use { it.write(t.toByteArray()) } }.toByteArray()
    @Test fun `lo que contesta el teléfono`() {
        assertEquals("""[{"id":"á"}]""", abreSobre(sobre("""{"v":1,"estado":200,"cuerpo":[{"id":"á"}]}"""))); assertEquals("null", abreSobre(sobre("""{"v":1,"estado":200,"cuerpo":null}""")))
        falla(Porque.SinRed) { abreSobre(sobre("""{"v":1,"estado":0,"cuerpo":null}""")) }; falla(Porque.NadieDentro) { abreSobre(sobre("""{"v":1,"estado":401,"cuerpo":null}""")) }; falla(Porque.SinRed) { abreSobre(sobre("""{"v":1,"estado":503}""")) }; falla(Porque.No) { abreSobre(sobre("""{"v":1,"estado":403,"cuerpo":{"error":"x"}}""")) }
        for (e in listOf(403, 404)) falla(Porque.SinRed) { abreSobre(sobre("""{"v":1,"estado":$e,"cuerpo":null}""")) }
    }
    @Test fun `el teléfono dice que lo quitaron, y no se pregunta por otro lado`() {
        falla(Porque.Quitado) { abreSobre(sobre("""{"v":1,"estado":403,"cuerpo":{"codigo":"quitado"}}""")) }; assertTrue(Falla(Porque.Quitado).fuera)
        assertEquals("""{"v":1,"codigo":"482137"}""", paraVincular("482137").decodeToString())
    }
    @Test fun `la petición lleva la ruta tal cual`() = assertEquals("""{"v":1,"ruta":"/sistemas/a/historia?periodo=dia&fecha=2026-12-29"}""", peticion("/sistemas/a/historia?periodo=dia&fecha=2026-12-29").decodeToString())
    @Test fun `las rutas solo llevan los signos que el teléfono deja pasar`() { val id = "11111111-1111-4111-8111-111111111111"; val f = java.time.LocalDate.of(2026, 12, 29); for (r in listOf(Rutas.YO, Rutas.SISTEMAS, Rutas.FLOTA, Rutas.sistema(id), Rutas.ahora(id), Rutas.historia(id, "mes", f, true), Rutas.bateria(id), Rutas.calle(id), Rutas.strings(id, f), Rutas.pronostico(id), Rutas.alertas(id))) { assertTrue(r, Regex("/[a-z0-9/-]+(\\?[A-Za-z0-9=&_.,-]+)?").matches(r)); assertTrue(r.length <= 256) } }
    @Test fun `quién hay dentro, y cuándo no se sabe`() { val s = json.decodeFromString<SesionTelefono>("""{"v":1,"dentro":true,"usuario":null,"cuando":1}"""); assertTrue(s.dentro); assertNull(s.usuario); assertFalse(json.decodeFromString<SesionTelefono>("""{"v":1,"dentro":false}""").dentro) }
}

/** El camino de los datos: el teléfono primero; la sesión del reloj, solo si él falta. */
class CaminoTest {
    private class De(val nombre: String, var que: () -> String) : Fuente { var veces = 0; override suspend fun lee(ruta: String): String { veces++; return que().also { if (it == "nunca") awaitCancellation() } } }
    private var hora = 0L
    private fun real(t: De, s: De, propia: Boolean) = Real(t, s, { propia }, { hora })
    @Test fun `con teléfono, no se toca el servidor`() { val t = De("t") { "t" }; val s = De("s") { "s" }; assertEquals("t", runBlocking { real(t, s, true).lee("/yo") }); assertEquals(0, s.veces) }
    @Test fun `sin teléfono y con sesión propia, el servidor, y no se le vuelve a esperar en un minuto`() {
        val t = De("t") { throw Falla(Porque.SinTelefono) }; val s = De("s") { "s" }; val r = real(t, s, true)
        runBlocking { assertEquals("s", r.lee("/yo")); r.lee("/yo"); assertEquals(1, t.veces); hora = 61_000; r.lee("/yo"); assertEquals(2, t.veces); r.despierta(); r.lee("/yo"); assertEquals(3, t.veces) }
    }
    @Test fun `sin sesión propia, se dice qué falta`() { for (p in listOf(Porque.SinTelefono, Porque.SinApp, Porque.NadieDentro)) falla(p) { real(De("t") { throw Falla(p) }, De("s") { "s" }, false).lee("/yo") } }
    @Test fun `un teléfono que no contesta deja paso a los cuatro segundos`() { val a = System.nanoTime(); assertEquals("s", runBlocking { real(De("t") { "nunca" }, De("s") { "s" }, true).lee("/yo") }); assertEquals(4.0, (System.nanoTime() - a) / 1e9, 0.7) }
    @Test fun `quitado en el teléfono, su sesión tampoco vale`() { val s = De("s") { "s" }; falla(Porque.Quitado) { real(De("t") { throw Falla(Porque.Quitado, 403) }, s, true).lee("/yo") }; assertEquals(0, s.veces) }
    @Test fun `lo que no deja el servidor por el teléfono tampoco se pide por la otra puerta`() { val s = De("s") { "s" }; falla(Porque.No) { real(De("t") { throw Falla(Porque.No, 403) }, s, true).lee("/flota") }; assertEquals(0, s.veces); assertEquals("s", runBlocking { real(De("t") { throw Falla(Porque.No, 413) }, s, true).lee("/flota") }) }
}

/** Lo que se ve de un sistema cuando algo falla. */
class CasaTest {
    private class De(var hora: Long, var que: (String) -> String) : Pide {
        private val inicio = hora; var nunca = false; var guardado: (String) -> String? = { null }
        override fun ahora() = hora
        override suspend fun <T> deAntes(ruta: String, de: kotlinx.serialization.KSerializer<T>): Leido<T>? = guardado(ruta)?.let { Leido(json.decodeFromString(de, it), inicio) }
        override suspend fun <T> pide(ruta: String, de: kotlinx.serialization.KSerializer<T>): Leido<T> = (if (nunca) awaitCancellation() else que(ruta)).let { t -> if (t.startsWith("!")) Leido(json.decodeFromString(de, t.drop(1)), inicio, Falla(Porque.SinRed)) else Leido(json.decodeFromString(de, t), hora) }
    }
    private val inicio = java.time.Instant.parse("2026-12-29T16:00:00Z").toEpochMilli()
    private fun datos(r: String) = if (r.endsWith("/ahora")) """{"ts":"2026-12-29T16:00:00Z","valores":{"pv.potencia":3000,"bateria.soc":80}}""" else """{"id":"a","situacion":{"frase":"x","fraseCampo":"y","tono":"bien"}}"""
    @Test fun `sin red, lo guardado vale un cuarto de hora y después deja de ser ahora`() = runBlocking {
        val p = De(inicio) { datos(it) }; val c = Casa("a", true); c.refresca(p); assertEquals(3000.0, c.ahora.sol!!, 0.0); assertNull(c.falla); assertEquals("y", c.frase)
        p.que = { "!" + datos(it) }; p.hora = inicio + 10 * 60_000; c.refresca(p); assertNotNull(c.falla); assertEquals(3000.0, c.ahora.sol!!, 0.0)
        p.hora = inicio + 16 * 60_000; c.refresca(p); assertNull(c.ahora.sol); assertNull(c.ahora.soc); assertTrue(c.ahora.vieja); assertEquals(inicio, c.ahora.ms)
    }
    @Test fun `la semana de la tarjeta se renueva a los diez minutos y al cambiar el día`() = runBlocking {
        var veces = 0; val p = De(inicio) { veces++; """{"periodo":"semana","desde":"2026-12-23T04:00:00Z","hasta":"2026-12-30T04:00:00Z","totales":{"pv":$veces}}""" }; val c = Casa("a", false)
        c.semanaAlDia(p); p.hora += 60_000; c.semanaAlDia(p); assertEquals(1, veces)
        p.hora += 15 * 60_000; c.semanaAlDia(p); assertEquals(2, veces); assertEquals(2.0, c.semana!!.totales.pv!!, 0.0)
        p.hora = java.time.Instant.parse("2026-12-30T03:58:00Z").toEpochMilli(); c.semanaAlDia(p); p.hora += 4 * 60_000; c.semanaAlDia(p); assertEquals(4, veces)
    }
    @Test fun `sin conexión, la semana que se guardó otro día sigue a la vista`() = runBlocking {
        val p = De(inicio) { throw Falla(Porque.SinRed) }; p.guardado = { r -> if ("semana" in r && ("2026-12-27" in r || "2026-12-25" in r)) """{"desde":"${if ("12-27" in r) "2026-12-21" else "2026-12-19"}T04:00:00Z","hasta":"2026-12-28T04:00:00Z","totales":{"pv":9}}""" else null }
        val c = Casa("a", false); c.semana(p); assertEquals("2026-12-21T04:00:00Z", c.semana!!.desde)
        p.que = { """{"desde":"2026-12-23T04:00:00Z","hasta":"2026-12-30T04:00:00Z"}""" }; c.semana(p); assertEquals("2026-12-23T04:00:00Z", c.semana!!.desde)
    }
    @Test fun `una semana que no llegó se vuelve a pedir`() = runBlocking {
        var veces = 0; val p = De(inicio) { veces++; """!{"desde":"2026-12-23T04:00:00Z","hasta":"2026-12-30T04:00:00Z"}""" }; val c = Casa("a", false); c.semanaAlDia(p); c.semanaAlDia(p); assertEquals(2, veces)
    }
    @Test fun `una sesión vencida sale hasta la entrada`() = falla(Porque.Vencida) { Casa("a", false).refresca(De(0) { throw Falla(Porque.Vencida, 401) }) }
    @Test fun `al cambiar el día sin red, lo de ayer no pasa por lo de hoy`() = runBlocking {
        val p = De(java.time.Instant.parse("2026-12-30T03:50:00Z").toEpochMilli()) { r -> when {
            "/historia" in r -> """{"desde":"2026-12-29T04:00:00Z","hasta":"2026-12-30T04:00:00Z","totales":{"pv":20}}"""; "alertas" in r -> "[]"
            "/bateria" in r -> """{"ahora":{"socPct":{"valor":60}},"resumen":{"cargadoKwh":{"valor":9}}}"""; "/pronostico" in r -> """{"hoy":{"esperadoKwh":{"valor":25}},"dias":[{"fecha":"2026-12-30"}]}"""; else -> datos(r) } }
        val c = Casa("a", true); c.refresca(p); c.alDia(p); assertEquals(20.0, c.historia!!.totales.pv!!, 0.0); assertEquals(9.0, c.bateria!!.resumen.cargadoKwh.valor!!, 0.0)
        val antes = p.que; p.hora += 20 * 60_000; p.que = { r -> if ("/historia" in r) throw Falla(Porque.SinRed) else "!" + antes(r) }
        c.refresca(p); for (i in 1..2) { assertNull(c.historia); assertNull(c.dia); assertNull(c.bateria!!.resumen.cargadoKwh.valor); assertEquals(60.0, c.bateria!!.ahora.socPct.valor!!, 0.0); assertNull(c.pronostico!!.hoy.esperadoKwh.valor); assertEquals(1, c.pronostico!!.dias.size); c.alDia(p) }
    }
    @Test fun `si no contesta nadie, lo guardado también caduca`() = runBlocking {
        val p = De(inicio) { datos(it) }; val c = Casa("a", true); c.refresca(p); p.hora += 16 * 60_000; p.nunca = true
        assertFalse(c.conPrisa(p, 50)); assertNotNull(c.falla); assertNull(c.ahora.sol); assertTrue(c.ahora.vieja)
        p.nunca = false; c.refresca(p); assertNull(c.falla); assertEquals(3000.0, c.ahora.sol!!, 0.0)
    }
    @Test fun `con la sesión vencida, lo que enseñan las tarjetas también caduca`() = runBlocking {
        val p = De(inicio) { datos(it) }; val c = Casa("a", true); c.refresca(p); p.hora += 16 * 60_000; p.que = { throw Falla(Porque.Vencida, 401) }
        try { c.conPrisa(p, 5_000, 12 * 60_000); fail("tenía que avisar") } catch (e: Falla) { assertEquals(Porque.Vencida, e.porque) }; assertNull(c.ahora.sol); assertTrue(c.ahora.vieja); assertEquals(inicio, c.ahora.ms)
    }
    @Test fun `un error del servidor también caduca lo guardado`() = runBlocking {
        val p = De(inicio) { datos(it) }; val c = Casa("a", true); c.refresca(p); p.hora += 16 * 60_000; p.que = { r -> if ("/ahora" in r) throw Falla(Porque.No, 500) else datos(r) }
        c.refresca(p); assertEquals(500, c.falla!!.estado); assertNull(c.ahora.sol); assertNotNull(c.sistema)
    }
    @Test fun `el mes que se abrió se renueva con lo demás`() = runBlocking {
        val pedidas = mutableListOf<String>(); val p = De(inicio) { pedidas += it; """{"desde":"2026-12-01T04:00:00Z","hasta":"2026-12-30T04:00:00Z"}""" }; val c = Casa("a", true)
        c.loVisto(p); assertTrue(pedidas.isEmpty()); c.mes(p); c.loVisto(p); assertEquals(2, pedidas.count { "periodo=mes" in it })
    }
    @Test fun `lo que falló la primera vez se reintenta`() = runBlocking {
        val p = De(inicio) { throw Falla(Porque.No, 500) }; val c = Casa("a", true); c.semana(p); c.mes(p); c.calle(p); assertEquals(3, c.perdidas.size)
        p.que = { r -> if ("/calle" in r) """{"desde":"2026-12-01","hasta":"2026-12-29"}""" else """{"desde":"2026-12-23T04:00:00Z","hasta":"2026-12-30T04:00:00Z"}""" }
        c.loVisto(p); assertNotNull(c.semana); assertNotNull(c.mes); assertNotNull(c.calle); assertTrue(c.perdidas.isEmpty())
    }
    @Test fun `los strings de hoy se piden al abrirlos, se renuevan y no pasan al día siguiente`() = runBlocking {
        var veces = 0; val p = De(inicio) { r -> if ("/strings" in r) { veces++; assertTrue(r, r.endsWith("fecha=2026-12-29")); """{"desde":"2026-12-29","hasta":"2026-12-29","ts":["2026-12-29T14:00:00Z"],"entradas":[{"mppt":1,"nombre":"String 1","paneles":6,"potenciaW":[1500]},{"mppt":2,"nombre":"String 2","paneles":6,"potenciaW":[null],"diferenciaPeriodo":{"valor":null,"motivo":"sin_datos"}}]}""" } else datos(r) }
        val c = Casa("a", true); c.loVisto(p); assertEquals(0, veces); c.strings(p); c.loVisto(p); assertEquals(2, veces)
        val s = c.strings!!; assertTrue(s.hayAlgo); assertEquals(1500.0, s.entradas[0].potenciaW[0]!!, 0.0); assertNull(s.entradas[1].potenciaW[0])
        p.hora += 13 * 3_600_000; c.refresca(p); assertNull(c.strings)
    }
    private fun deDia(f: String, pv: Int) = """{"desde":"${f}T04:00:00Z","hasta":"2026-12-31T04:00:00Z","puntos":[{"ts":"${f}T05:00:00Z","pv":0,"carga":500}],"totales":{"pv":$pv}}"""
    @Test fun `antes de que salga el sol se abre por ayer, y con el sol por hoy`() = runBlocking {
        val p = De(java.time.Instant.parse("2026-12-30T05:15:00Z").toEpochMilli()) { r -> if ("/historia" in r) { val f = r.substringAfter("fecha="); deDia(f, if (f.endsWith("29")) 21 else 0) } else if ("alertas" in r) "[]" else if ("/pronostico" in r || "/bateria" in r) "{}" else datos(r) }
        val c = Casa("a", true); c.refresca(p); c.alDia(p); val ayer = java.time.LocalDate.of(2026, 12, 29); assertEquals(c.hoy, c.abreEn)
        c.pasado(p, ayer); assertEquals(ayer, c.abreEn); assertEquals(21.0, c.diaAbre!!.solKwh!!, 0.0); assertEquals(144, c.diaAbre!!.hasta); assertEquals(0.0, c.dia!!.solKwh!!, 0.0)
        p.hora += 6 * 3_600_000; c.refresca(p); assertEquals(ayer.plusDays(1), c.abreEn)
    }
    @Test fun `un día acabado se pide una vez, y lo que era de hoy pasa a su día a medianoche`() = runBlocking {
        val pedidas = mutableListOf<String>(); val p = De(java.time.Instant.parse("2026-12-30T03:55:00Z").toEpochMilli()) { r -> pedidas += r; if ("/historia" in r) deDia(r.substringAfter("fecha="), 7) else if ("alertas" in r) "[]" else if ("/pronostico" in r || "/bateria" in r) "{}" else datos(r) }
        val c = Casa("a", true); val f = java.time.LocalDate.of(2026, 12, 29); c.refresca(p); c.alDia(p); p.hora += 10 * 60_000; c.refresca(p)
        assertNull(c.historia); assertEquals(7.0, c.diaEn(f)!!.solKwh!!, 0.0); assertEquals(144, c.diaEn(f)!!.hasta)
        // Lo que se tenía es de antes de acabar el día: se pide otra vez, y desde entonces ya no.
        pedidas.clear(); p.hora += 10 * 60_000; repeat(3) { c.pasado(p, f) }; assertEquals(1, pedidas.count { "/historia" in it })
        p.que = { throw Falla(Porque.SinRed) }; c.pasado(p, f.minusDays(4)); assertNull(c.diaEn(f.minusDays(4))); assertTrue(c.perdido(f.minusDays(4), false)); assertFalse(c.perdido(f, false))
    }
    @Test fun `al ir muy atrás se sueltan días, pero nunca ayer`() = runBlocking {
        val p = De(java.time.Instant.parse("2026-12-30T05:15:00Z").toEpochMilli()) { r -> if ("/historia" in r) deDia(r.substringAfter("fecha="), 7) else if ("alertas" in r) "[]" else if ("/pronostico" in r || "/bateria" in r) "{}" else datos(r) }
        val c = Casa("a", true); c.refresca(p); (1L..20L).forEach { c.pasado(p, c.hoy.minusDays(it)) }
        assertNotNull(c.diaEn(c.hoy.minusDays(1))); assertNull(c.diaEn(c.hoy.minusDays(2))); assertNotNull(c.diaEn(c.hoy.minusDays(20))); assertEquals(c.hoy.minusDays(1), c.abreEn)
    }
    @Test fun `al irse la luz se vuelven a pedir los cortes`() = runBlocking {
        var cortes = 0; var luz = "con_luz"; val p = De(inicio) { r -> when { "/calle" in r -> """{"desde":"2026-12-01","hasta":"2026-12-29","apagones":{"valor":${cortes++}}}"""; "/sistemas/a" == r -> """{"id":"a","situacion":{"calle":"$luz","tono":"bien"}}"""; "/ahora" in r -> datos(r); else -> throw Falla(Porque.No, 500) } }
        val c = Casa("a", true); c.calle(p); assertEquals(1, cortes)
        val v = launch { c.vive(p, { _, _ -> false }, 5) }; delay(60); assertEquals(1, cortes); luz = "sin_luz"; delay(100); assertEquals(2, cortes); assertEquals(1.0, c.calle!!.apagones.valor!!, 0.0); v.cancel()
    }
    @Test fun `si quitan el permiso no queda nada a la vista`() = runBlocking {
        for (negada in listOf("/sistemas/a", "/sistemas/a/historia")) {
            val p = De(inicio) { if ("/historia" in it) """{"desde":"2026-12-29T04:00:00Z","hasta":"2026-12-30T04:00:00Z"}""" else if ("alertas" in it) "[]" else datos(it) }
            val c = Casa("a", true); c.refresca(p); c.semana(p); assertNotNull(c.sistema); assertNotNull(c.semana)
            p.que = { throw Falla(Porque.No, 404) }
            try { if (negada == "/sistemas/a") c.refresca(p) else c.mes(p); fail("tenía que avisar") } catch (e: Falla) { assertTrue(e.sinAcceso) }
            assertNull(c.sistema); assertNull(c.lectura); assertNull(c.semana); assertNull(c.ahora.sol)
        }
    }
    @Test fun `que nieguen una sola ruta no quita el sistema`() = runBlocking {
        val p = De(inicio) { if ("/calle" in it) throw Falla(Porque.No, 404) else datos(it) }; val c = Casa("a", true); c.refresca(p); c.calle(p); assertNotNull(c.sistema); assertEquals(1, c.perdidas.size)
    }
    @Test fun `lo guardado de un sistema se borra entero, y solo lo suyo`() {
        val d = java.nio.file.Files.createTempDirectory("guardado").toFile(); val g = Guardado(d)
        try {
            val suyas = listOf(Rutas.sistema("a"), Rutas.ahora("a"), Rutas.calle("a")); for (r in suyas + Rutas.sistema("ab") + Rutas.SISTEMAS) g.escribe(r, r, 1_000)
            g.borraSistema("a"); for (r in suyas) assertNull(g.lee(r)); assertEquals("/sistemas/ab", g.lee("/sistemas/ab")!!.first); assertNotNull(g.lee(Rutas.SISTEMAS))
        } finally { d.deleteRecursively() }
        assertEquals("a", Rutas.detalle("/sistemas/a")); for (r in listOf("/sistemas", "/sistemas/a/ahora", "/flota", "/sistemas/a?x=1")) assertNull(Rutas.detalle(r))
    }
    @Test fun `lo que otro ya renovó no se vuelve a pedir, y lo que falló sí`() = runBlocking {
        val pedidas = mutableListOf<String>(); var mala = ""
        fun da(r: String) = if ("/historia" in r || "/calle" in r) """{"desde":"2026-12-29T04:00:00Z","hasta":"2026-12-30T04:00:00Z"}""" else if ("/alertas" in r) "[]" else if ("/bateria" in r || "/pronostico" in r) "{}" else datos(r)
        val p = De(inicio) { r -> pedidas += r; if (mala.isNotEmpty() && mala in r) throw Falla(Porque.SinRed); da(r) }; val doce = 12 * 60_000L; val tres = 3 * 3_600_000L; val c = Casa("a", true)
        c.conPrisa(p, 5_000, doce); c.guarda(p, tres); assertEquals(9, pedidas.toSet().size); assertEquals(9, pedidas.size)
        p.hora += 5 * 60_000; c.conPrisa(p, 5_000, doce); c.guarda(p, tres); assertEquals(9, pedidas.size)
        p.hora += 8 * 60_000; mala = "/pronostico"; c.conPrisa(p, 5_000, doce); c.guarda(p, tres); assertEquals(15, pedidas.size)
        pedidas.clear(); c.conPrisa(p, 5_000, doce); assertEquals(listOf(Rutas.pronostico("a")), pedidas)
        // Otro proceso, con lo que quedó en el disco: vale su hora, y al día siguiente ya no.
        pedidas.clear(); mala = ""; p.hora = inicio + 5 * 60_000; p.guardado = ::da; val d = Casa("a", true); d.conPrisa(p, 5_000, doce); d.guarda(p, tres); assertEquals(emptyList<String>(), pedidas); assertEquals(3000.0, d.ahora.sol!!, 0.0); assertEquals(inicio, d.visto)
        p.hora = inicio + 13 * 60_000; d.conPrisa(p, 5_000, doce); assertEquals(6, pedidas.size)
        pedidas.clear(); p.guardado = { null }; p.hora = java.time.Instant.parse("2026-12-30T03:58:00Z").toEpochMilli(); d.conPrisa(p, 5_000, doce); d.guarda(p, tres); pedidas.clear(); p.hora += 4 * 60_000; d.conPrisa(p, 5_000, doce); d.guarda(p, tres); assertEquals(9, pedidas.size)
    }
    @Test fun `sin red, el que mira pregunta cada vez más despacio`() = runBlocking {
        var veces = 0; val p = De(inicio) { r -> if (r == "/sistemas/a") veces++; throw Falla(Porque.SinRed) }; val c = Casa("a", true)
        val v = launch { c.vive(p, { _, _ -> false }, 20) }; delay(700); v.cancel(); assertTrue("$veces", veces in 3..9)
    }
    @Test fun `una gráfica que no llega no tumba las demás`() = runBlocking { val c = Casa("a", false); c.alDia(De(inicio) { if ("alertas" in it) "[]" else throw Falla(Porque.No, 500) }); assertEquals(0, c.alertas!!.size); assertEquals(3, c.perdidas.size) }
}
