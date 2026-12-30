package net.electsun.home

import net.electsun.home.datos.*
import net.electsun.home.nucleo.*
import net.electsun.home.ui.pantallas.Pasos
import net.electsun.home.ui.pantallas.diasDeCalle
import org.junit.Assert.*
import org.junit.Test
import java.time.Instant
import java.time.LocalDate

private fun ms(s: String) = Instant.parse(s).toEpochMilli()
private val BIEN = Sistema("a", situacion = Situacion(tono = "bien"))
private fun lectura(vararg v: Pair<String, Any>, antigua: Boolean = false) = json.decodeFromString<Lectura>("""{"ts":"2026-12-29T16:00:00Z","antigua":$antigua,"valores":{${v.joinToString { (k, x) -> "\"$k\":${if (x is String) "\"$x\"" else x}" }}}}""")

class FormatoTest {
    @Test fun `la potencia va en kW, sin signo y con una cifra decimal hasta cien`() {
        assertEquals("4.8", kw(4_812.0)); assertEquals("4.8", kw(-4_812.0)); assertEquals("0.0", kw(-20.0)); assertEquals("99.9", kw(99_940.0)); assertEquals("100", kw(99_960.0)); assertEquals("1,240", kw(1_240_400.0))
    }
    @Test fun `lo que no se leyó es una raya, nunca cero`() { for (t in listOf(kw(null), kwh(null), pct(null), parte(null), numero(Double.NaN, 1))) assertEquals(NADA, t); assertEquals("0.0", kw(0.0)) }
    @Test fun `una parte casi entera no es entera`() { assertEquals("99", parte(0.998)); assertEquals("100", parte(1.0)); assertEquals("1", parte(0.002)); assertEquals("0", parte(0.0)) }
    @Test fun duraciones() { assertEquals("menos de 1 min", duracion(0)); assertEquals("59 min", duracion(59)); assertEquals("1 h", duracion(60)); assertEquals("2 h 5", duracion(125)); assertEquals("2 días", duracion(2_900)) }
    @Test fun `la autonomía se redondea hacia abajo`() { assertEquals("7 min", autonomia(7)); assertEquals("40 min", autonomia(44)); assertEquals("2 h 20", autonomia(149)); assertEquals("10 h", autonomia(659)) }
}

class SignosTest {
    @Test fun `la batería entrega en positivo y la calle compra en positivo`() {
        assertEquals("en uso", sentidoBateria(800.0)); assertEquals("cargando", sentidoBateria(-800.0)); assertEquals("en reposo", sentidoBateria(30.0)); assertEquals("cargando", sentidoBateria(null, "cargando")); assertEquals(NADA, sentidoBateria(null))
        assertEquals("comprando", sentidoCalle(500.0)); assertEquals("mandando", sentidoCalle(-500.0)); assertEquals(NADA, sentidoCalle(null))
    }
    private fun de(vararg v: Pair<String, Any>) = flujos(ahoraDe(lectura(*v), BIEN)).map { Triple(it.de, it.a, it.w) }
    @Test fun `de día, el sol va a la casa, a la batería y a la calle`() = assertEquals(
        listOf(Triple(Nodo.Sol, Nodo.Casa, 2000.0), Triple(Nodo.Sol, Nodo.Bateria, 2700.0), Triple(Nodo.Sol, Nodo.Calle, 1300.0)), de("pv.potencia" to 6000, "carga.potencia" to 2000, "bateria.potencia" to -2700, "red.potencia" to -1300))
    @Test fun `de noche, la batería a la casa, y la calle lo que falta`() = assertEquals(
        listOf(Triple(Nodo.Bateria, Nodo.Casa, 900.0), Triple(Nodo.Calle, Nodo.Casa, 600.0)), de("pv.potencia" to 0, "carga.potencia" to 1500, "bateria.potencia" to 900, "red.potencia" to 600))
    @Test fun `la calle también puede cargar la batería`() = assertTrue(Triple(Nodo.Calle, Nodo.Bateria, 1000.0) in de("pv.potencia" to 0, "carga.potencia" to 500, "bateria.potencia" to -1000, "red.potencia" to 1500))
    @Test fun `sin lectura no hay flujo, y lo que falta queda nulo`() { val a = ahoraDe(lectura("pv.potencia" to 3000), BIEN); assertNull(a.casa); assertNull(a.soc); assertEquals(3000.0, a.sol!!, 0.0); assertTrue(flujos(ahoraDe(null, null)).isEmpty()) }
    @Test fun `sin situación no se da nada por actual`() = assertNull(ahoraDe(lectura("pv.potencia" to 3000), Sistema("a")).sol)
    private val dos = json.decodeFromString<Sistema>("""{"id":"a","strings":[{"id":"x","mppt":2,"nombre":"String 2","enSerie":6,"panel":{"marca":"","modelo":"","potenciaW":600}},{"id":"y","mppt":1,"nombre":"String 1","enSerie":6,"panel":{"marca":"","modelo":"","potenciaW":500}}]}""")
    private fun paso(tipo: String, estado: String?, vararg v: Pair<String, Any>) = Sistema("a", tipo = tipo, potenciaInversorKw = 10.0, situacion = Situacion(tono = "bien", bateria = if (tipo == "inyeccion") "no_tiene" else "en_uso", calle = "con_luz")).let { trabajoDe(ahoraDe(lectura(*v), it), it, estado) }
    @Test fun `de noche, por un híbrido pasa lo que gasta la casa`() {
        val b = paso("hibrido", "en_red", "pv.potencia" to 0, "carga.potencia" to 2000, "bateria.potencia" to 2000, "red.potencia" to 0); assertEquals(2000.0, b.w!!, 0.0); assertEquals("Usando la batería", b.dice); assertEquals(0.2, b.parte!!, 1e-9); assertEquals(2000.0, b.a(Nodo.Casa), 0.0); assertTrue(b.casi)
        val c = paso("hibrido", null, "pv.potencia" to 0, "carga.potencia" to 3000, "bateria.potencia" to 0, "red.potencia" to 3000); assertEquals(3000.0, c.w!!, 0.0); assertEquals("Pasando la calle a la casa", c.dice); assertEquals(0.0, c.parte!!, 0.0); assertEquals(3000.0, c.de(Nodo.Calle), 0.0)
    }
    @Test fun `por uno de inyección solo pasa el sol`() {
        val n = paso("inyeccion", "espera", "pv.potencia" to 0, "carga.potencia" to 3000, "red.potencia" to 3000); assertEquals(0.0, n.w!!, 0.0); assertEquals("En espera", n.dice); assertTrue(n.flujos.isEmpty())
        val d = paso("inyeccion", "en_red", "pv.potencia" to 5000, "carga.potencia" to 3000, "red.potencia" to -2000); assertEquals(5000.0, d.w!!, 0.0); assertEquals(0.5, d.parte!!, 1e-9); assertFalse(d.casi); assertFalse(n.trabaja)
        // Sin saber a dónde va, produce igual.
        val s = paso("inyeccion", "en_red", "pv.potencia" to 5000); assertTrue(s.trabaja); assertEquals("Produciendo", s.dice); assertEquals(5000.0, s.de(Nodo.Sol), 0.0); assertFalse(s.casi)
    }
    @Test fun `si falta una medida no se inventa lo que pasa, y una falla manda`() { assertNull(paso("hibrido", null, "pv.potencia" to 1000, "carga.potencia" to 900).w); assertEquals("En falla", paso("hibrido", "falla", "pv.potencia" to 0, "carga.potencia" to 900, "bateria.potencia" to 900, "red.potencia" to 0).dice) }
    @Test fun `solo los strings de la ficha, aunque el inversor informe de más entradas`() {
        val l = lectura("pv.1.potencia" to 1500, "pv.2.tension" to 300, "pv.2.corriente" to 6, "pv.3.potencia" to 0, "pv.4.tension" to 0, "pv.7.potencia" to 0)
        val e = entradasDe(l, dos); assertEquals(listOf("String 1", "String 2"), e.map { it.nombre }); assertEquals(listOf(1500.0, 1800.0), e.map { it.w }); assertEquals(listOf(false, true), e.map { it.calculada }); assertEquals(listOf(0.5, 0.5), e.map { it.parte })
        assertEquals(listOf(null, null), entradasDe(null, dos).map { it.w }); assertTrue(entradasDe(l, Sistema("a")).isEmpty())
    }
    @Test fun `dos strings en la misma entrada se miden juntos, y cada inversor tiene la suya`() {
        val s = json.decodeFromString<Sistema>("""{"id":"a","strings":[{"mppt":1,"inversorId":"p","nombre":"String 1","enSerie":8},{"mppt":1,"inversorId":"p","nombre":"String 2","enSerie":8},{"mppt":1,"inversorId":"q","nombre":"String 3","enSerie":10}]}""")
        val l = json.decodeFromString<Lectura>("""{"ts":"2026-12-29T16:00:00Z","valores":{"pv.potencia":5000},"porInversor":{"p":{"valores":{"pv.1.potencia":3000}},"q":{"valores":{"pv.1.potencia":2000},"antigua":true}}}""")
        val e = entradasDe(l, s); assertEquals(listOf("String 1 y String 2", "String 3"), e.map { it.nombre }); assertEquals(listOf(3000.0, null), e.map { it.w }); assertEquals(listOf(16, 10), e.map { it.paneles }); assertNull(e[0].parte)
    }
    @Test fun `en reposo, lo que no se leyó no es cero`() { val s = Sistema("a", situacion = Situacion(tono = "descanso")); assertNull(ahoraDe(null, s).sol); assertNull(ahoraDe(lectura("pv.potencia" to 0, antigua = true), s).sol); assertEquals(0.0, ahoraDe(lectura("pv.potencia" to 0), s).sol!!, 0.0) }
    @Test fun `una lectura antigua no pasa por la de ahora`() { val a = ahoraDe(lectura("pv.potencia" to 3000, antigua = true), BIEN); assertTrue(a.vieja); assertNull(a.sol); assertNotNull(a.ms) }
}

class TiempoTest {
    private val ahora = ms("2026-12-29T23:00:00Z") // 7:00 pm
    @Test fun `la hora, en la zona de la casa`() { assertEquals("7:00\u00a0pm", relojMs(ahora, ZONA)); assertEquals("12:05\u00a0am", reloj(5 / 60.0)); assertEquals("12:00\u00a0pm", reloj(12.0)); assertEquals("5:16\u00a0pm", reloj(17 + 16.9 / 60)) }
    @Test fun `un aviso dice cuándo empezó y cuánto lleva`() {
        assertEquals("Hoy, 5:16\u00a0pm, lleva 1 h 44", cuandoAviso(ms("2026-12-29T21:16:00Z"), null, ahora, ZONA)); assertEquals("Ayer, 7:20\u00a0pm, duró 40 min", cuandoAviso(ms("2026-12-28T23:20:00Z"), ms("2026-12-29T00:00:00Z"), ahora, ZONA))
        assertEquals("24 dic, 3:00\u00a0pm, lleva 5 días", cuandoAviso(ms("2026-12-24T19:00:00Z"), null, ahora, ZONA)); assertEquals("lleva menos de 1 min", lapso(ahora + 5_000, null, ahora))
    }
    @Test fun `un rango no repite la mitad del día`() { assertEquals("6:42 – 9:21\u00a0pm", rango(18.7, 21.35)); assertEquals("11:00\u00a0am – 1:00\u00a0pm", rango(11.0, 13.0)) }
    @Test fun `como mucho un refresco por minuto, y el último no se pierde`() { val f = Freno(60_000); assertEquals(0L, f.toca(1_000)); assertEquals(40_000L, f.toca(21_000)); assertNull(f.toca(30_000)); assertEquals(0L, f.toca(200_000)) }
    @Test fun `tras cada fallo se espera el doble, con un tope, y al salir bien se empieza de nuevo`() { val e = Espera(5_000, 60_000); assertEquals(listOf(5_000L, 10_000L, 20_000L, 40_000L, 60_000L, 60_000L), List(6) { e.falla() }); e.bien(); assertEquals(5_000L, e.falla()) }
    @Test fun `el sol de diciembre en Santo Domingo`() { val (sale, pone) = saleYPone(medianoche(LocalDate.of(2026, 12, 29), ZONA), LATITUD, LONGITUD); assertEquals(7.2, sale, 0.15); assertEquals(18.2, pone, 0.15); assertTrue(alturaSol(ms("2026-12-29T16:40:00Z")) > 45); assertTrue(alturaSol(ahora) < 0) }
}

class DiaTest {
    private fun historia(puntos: String) = json.decodeFromString<Historia>("""{"periodo":"dia","desde":"2026-12-29T04:00:00Z","hasta":"2026-12-30T04:00:00Z","puntos":[$puntos],"totales":{"pv":12.5}}""")
    @Test fun `un hueco es un hueco, ni cero ni línea`() {
        val d = diaDe(historia("""{"ts":"2026-12-29T14:00:00Z","pv":1000,"carga":500},{"ts":"2026-12-29T14:05:00Z","pv":2000,"carga":null},{"ts":"2026-12-29T15:00:00Z","pv":3000,"sinLuzMin":5}"""), null, ZONA, ms("2026-12-29T15:04:00Z"))
        assertEquals(1500f, d.sol[60], 0f); assertEquals(500f, d.casa[60], 0f); assertTrue(d.sol[61].isNaN()); assertEquals(3000f, d.sol[66], 0f); assertTrue(d.casa[66].isNaN()); assertTrue(d.sinLuz[66]); assertEquals(67, d.hasta); assertEquals(listOf(60..60, 66..66), tramos(d.sol, d.hasta)); assertEquals(12.5, d.solKwh!!, 0.0); assertNull(d.casaKwh)
    }
    @Test fun `una batería que leen varios inversores da totales con casi`() {
        val h = historia(""); fun dia(casi: Boolean) = diaDe(h.copy(totales = h.totales.copy(cargaBateria = 4.2, bateriaEstimada = casi)), null, ZONA, ms("2026-12-29T15:04:00Z"))
        assertEquals("≈4.2", dia(true).let { kwh(it.cargoKwh, it.bateriaCasi) }); assertEquals("4.2", dia(false).let { kwh(it.cargoKwh, it.bateriaCasi) })
    }
    @Test fun `sin puntos no hay nada que dibujar`() = assertFalse(diaDe(historia(""), null, ZONA, ms("2026-12-29T15:04:00Z")).hayAlgo())
    @Test fun `lo que sale de una cuenta lleva ≈, y lo que falta no`() {
        val h = json.decodeFromString<Historia>("""{"desde":"2026-12-29T04:00:00Z","hasta":"2026-12-30T04:00:00Z","puntos":[{"ts":"2026-12-29T04:00:00Z","pv":4,"carga":9,"cargaCalculada":true,"pvEstimado":true}],"totales":{"pv":12.5,"carga":8,"cargaCalculada":false}}""")
        val p = h.puntos[0]; assertEquals("≈4.0", kwh(p.pv, p.pvEstimado)); assertEquals("≈9.0", kwh(p.carga, p.cargaCasi))
        val t = h.totales; assertEquals("12.5", kwh(t.pv, t.pvEstimado)); assertEquals("8.0", kwh(t.carga, t.cargaCasi)); assertEquals(NADA, kwh(null, true)); assertTrue(historia("").totales.cargaCasi)
        assertEquals("≈3.0", kwhDe(Dato(3.0, "estimado"))); assertEquals("3.0", kwhDe(Dato(3.0, "medido"))); assertEquals(NADA, kwhDe(null))
        val a = ahoraDe(json.decodeFromString("""{"ts":"2026-12-29T16:00:00Z","valores":{"pv.potencia":3000,"carga.potencia":1200},"cargaCalculada":true}"""), BIEN); assertEquals("≈1.2", kw(a.casa, a.casaCasi)); assertEquals("3.0", kw(a.sol, a.solCasi))
    }
    @Test fun `sin lecturas no se dice que no hubo cortes`() {
        assertEquals("Cortes: sin lecturas", sinCortes(7, 0, 0, 0)); assertEquals("Sin cortes en 5 de 7 días", sinCortes(7, 5, 0, 0)); assertEquals("7 días sin cortes", sinCortes(7, 7, 0, 0)); assertEquals("menos de 1 min sin luz en 7 días", sinCortes(7, 7, 1, 0))
        assertFalse(DiaCalle("2026-12-28", leido = emptyList()).seSabe); assertFalse(DiaCalle("2026-12-28").seSabe); assertTrue(DiaCalle("2026-12-28", minutosSinLuz = 0).seSabe)
    }
    @Test fun `un corte que cruza la medianoche sale en los dos días`() {
        val c = json.decodeFromString<Calle>("""{"desde":"2026-12-28","hasta":"2026-12-29","cortes":[{"desde":"2026-12-29T03:00:00Z","hasta":"2026-12-29T05:00:00Z","minutos":120}],"puntos":[{"fecha":"2026-12-28"},{"fecha":"2026-12-29"}]}""")
        val d = diasDeCalle(c, ms("2026-12-29T15:00:00Z"), ZONA); assertEquals(listOf(23.0..24.0), d[0].cortes); assertEquals(listOf(0.0..1.0), d[1].cortes); assertTrue(d[0].leido.isEmpty())
    }
}

class GeometriaTest {
    @Test fun `el agua llena esa parte del círculo, no de la altura`() {
        assertEquals(0f, nivelCirculo(0.5f), 0.01f); assertEquals(-nivelCirculo(0.2f), nivelCirculo(0.8f), 0.01f)
        // El área del segmento por debajo de esa altura es la parte pedida.
        val h = nivelCirculo(0.25f).toDouble(); val a = (Math.acos(-h) - -h * Math.sqrt(1 - h * h)) / Math.PI; assertEquals(0.25, a, 0.02)
    }
    @Test fun `una corona fina junta píxeles hasta dar un paso`() { val m = Muescas(42f); assertEquals(0, m.gira(20f, 0)); assertEquals(1, m.gira(25f, 10)); assertEquals(-1, m.gira(-50f, 20)); assertEquals(0, m.gira(40f, 30)); assertEquals(0, m.gira(40f, 900)) }
    @Test fun `recorrer una gráfica se para en los extremos`() {
        val p = Pasos(7, 6); assertEquals(6, p.mueve(null, 1)); assertEquals(5, p.mueve(null, -1)); assertEquals(0, p.mueve(1, -5))
        val l = Pasos(3, 0, libre = true); assertEquals(0, l.mueve(null, 1)); assertNull(l.mueve(0, -1)); assertEquals(2, l.mueve(null, -1)); val v = Pasos(7, 0, vuelta = true); assertEquals(6, v.mueve(null, -1)); assertEquals(0, v.mueve(6, 1))
    }
}

class MomentoTest {
    private val hoy = LocalDate.of(2026, 12, 30); private fun f(n: Long) = hoy.minusDays(n)
    private fun va(d: Long, i: Int, n: Int, cuantos: (Long) -> Int? = { if (it == 0L) 8 else 144 }) = Momento(f(d), i).gira(n, hoy) { cuantos(hoy.toEpochDay() - it.toEpochDay()) }
    @Test fun `pasada la medianoche sigue en el día de al lado`() { assertEquals(Momento(f(0), 5), va(0, 7, -2)); assertEquals(Momento(f(1), 143), va(0, 1, -2)); assertEquals(Momento(f(0), 1), va(1, 143, 2)); assertEquals(Momento(f(2), 140), va(1, 0, -4)) }
    @Test fun `de hoy no se pasa, ni de treinta días atrás`() { assertEquals(Momento(f(0), 7), va(0, 6, 4)); assertEquals(Momento(f(30), 0), va(30, 1, -4)) }
    @Test fun `a hoy no se vuelve si aún no tiene nada`() { assertEquals(Momento(f(1), 143), va(1, 142, 6) { if (it == 0L) 0 else 144 }) }
    @Test fun `un día sin lecturas se cruza en un paso, y por uno que no ha llegado no se pasa de largo`() {
        val c = { d: Long -> when (d) { 2L -> 0; 3L -> null; else -> 144 } }; assertEquals(Momento(f(2), 0), va(1, 0, -2, c)); assertEquals(Momento(f(1), 1), va(2, 0, 2, c))
        assertEquals(Momento(f(3), AL_FINAL), va(2, 0, -2, c)); assertEquals(Momento(f(3), AL_FINAL), va(3, AL_FINAL, -2, c)); assertEquals(Momento(f(3), 142), va(3, AL_FINAL, -1) { 144 })
    }
}

class OrdenTest {
    private fun v(sol: Double?, casa: Double?, soc: Double?, bateria: String = "en_reposo", vararg de: String, hoy: Double? = 24.8) = vistazo(Fila("a", "A", "", null, "bien", "", sol, casa, soc, emptyList(), null, 0, hoyKwh = hoy, bateria = bateria, fuentes = de.toList())).map { it.que to it.cifra }
    @Test fun `de día el sol, y de noche lo que gasta la casa y de dónde`() {
        assertEquals(listOf(Que.Sol to "6.4", Que.Cargando to "80"), v(6400.0, 2000.0, 80.0, "cargando", "sol"))
        assertEquals(listOf(Que.Casa to "2.0", Que.Bateria to "77"), v(0.0, 2000.0, 77.0, "en_uso", "bateria"))
        assertEquals(listOf(Que.Calle to "", Que.Casa to "7.0", Que.Bateria to "99"), v(0.0, 7000.0, 99.0, "en_reposo", "calle"))
        assertEquals(listOf(Que.Sol to "24.8"), v(0.0, null, null)); assertEquals(listOf(Que.Sol to "0.0"), v(0.0, null, null, hoy = null)); assertTrue(v(null, null, null, hoy = null).isEmpty())
    }
    private fun f(id: String, nombre: String, estado: String, cliente: String? = null) = Fila(id, nombre, "Naco", cliente, estado, "", null, null, null, emptyList(), null, 0)
    private val l = listOf(f("1", "Ágora", "bien"), f("2", "Zorzal", "falla"), f("3", "Beta", "bien", "José Demo"), f("4", "Alba", "sin_conexion"), f("5", "Brisa", "falla"), f("6", "Cayena", "estado_nuevo"))
    @Test fun `el mío primero, después lo que falla, y por nombre sin tildes`() { assertEquals(listOf("3", "5", "2", "4", "6", "1"), ordena(l, "3").map { it.id }); assertEquals(listOf("5", "2", "4", "6", "1", "3"), ordena(l, null).map { it.id }) }
    @Test fun `se busca sin tildes ni mayúsculas, en cualquier orden`() { assertEquals(listOf("1"), busca(l, "agora").map { it.id }); assertEquals(listOf("3"), busca(l, "demo jose BETA").map { it.id }); assertEquals(6, busca(l, "  ").size); assertTrue(busca(l, "nada").isEmpty()) }
    @Test fun `con cientos sigue siendo inmediato`() { val m = List(800) { f("$it", "Sistema $it", if (it % 40 == 0) "falla" else "bien") }; assertEquals("falla", ordena(m, null)[19].estado); assertEquals("bien", ordena(m, null)[20].estado) }
}
