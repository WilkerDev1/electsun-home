package net.electsun.home

import net.electsun.home.nucleo.Banda
import net.electsun.home.nucleo.Contorno
import net.electsun.home.datos.Dato
import net.electsun.home.datos.StringDia
import net.electsun.home.datos.StringsDia
import net.electsun.home.nucleo.Dia
import net.electsun.home.nucleo.Entrada
import net.electsun.home.nucleo.TRAMOS
import net.electsun.home.nucleo.mezcla
import net.electsun.home.nucleo.numeroDe
import net.electsun.home.nucleo.stringsHoy
import net.electsun.home.nucleo.tramo
import net.electsun.home.ui.Paso
import net.electsun.home.ui.graficas.Techo
import org.junit.Assert.*
import org.junit.Test
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

class MezclaTest {
    private fun Banda.fuera(i: Int) = v[2 * i] to v[2 * i + 1]
    private fun Banda.dentro(i: Int) = v[2 * (Banda.N + i)] to v[2 * (Banda.N + i) + 1]
    /** Un cuadrado de medio lado 1, en ocho puntos y empezando arriba. */
    private val cuadrado = floatArrayOf(0f, -1f, 1f, -1f, 1f, 0f, 1f, 1f, 0f, 1f, -1f, 1f, -1f, 0f, -1f, -1f)

    @Test fun `un tramo empieza y acaba exacto, y no se pasa`() { assertEquals(0f, tramo(0.1f, 0.2f, 0.6f), 0f); assertEquals(0.5f, tramo(0.4f, 0.2f, 0.6f), 1e-5f); assertEquals(1f, tramo(0.9f, 0.2f, 0.6f), 0f) }
    @Test fun `el contorno mide el radio a cada ángulo, empiece donde empiece y gire hacia donde gire`() {
        val alReves = FloatArray(16) { val i = 7 - it / 2; cuadrado[2 * i + it % 2] }
        for (c in listOf(Contorno.de(cuadrado), Contorno.de(alReves))) { for (g in listOf(0f, 90f, 180f, 270f, 360f, -90f)) assertEquals("a $g", 1f, c.en(g), 0.01f); for (g in listOf(45f, 135f, 225f, 315f)) assertEquals("a $g", 1.414f, c.en(g), 0.01f); assertTrue(c.r.none { it.isNaN() }) }
    }
    @Test fun `un astro redondo tiene todos sus puntos a un radio, y mira hacia donde se le dice`() {
        val b = Banda().astro(100f, 50f, 20f, Contorno.circulo, Contorno.circulo, 0f, 0f, 90f)
        for (i in 0 until Banda.N) for ((x, y) in listOf(b.fuera(i), b.dentro(i))) assertEquals(20f, hypot(x - 100, y - 50), 0.01f)
        // Mirando a la derecha, el borde de fuera es la mitad derecha.
        for (i in 0 until Banda.N) { assertTrue(b.fuera(i).first >= 99.9f); assertTrue(b.dentro(i).first <= 100.1f) }
    }
    @Test fun `un trozo de anillo no se sale de sus radios y redondea las esquinas`() {
        val b = Banda().anillo(0f, 0f, 60f, 100f, 0f, 40f, 10f, 8f)
        for (i in 0 until Banda.N) { val (x, y) = b.fuera(i); val (p, q) = b.dentro(i); assertTrue(hypot(x, y) <= 100.01f); assertTrue(hypot(p, q) >= 59.99f); assertTrue(hypot(x, y) >= hypot(p, q)) }
        assertEquals(90f, hypot(b.fuera(0).first, b.fuera(0).second), 0.01f); assertEquals(100f, hypot(b.fuera(Banda.N / 2).first, b.fuera(Banda.N / 2).second), 0.01f)
        assertEquals(-100 * sin(40 * PI / 180).toFloat() * 0.9f, b.fuera(0).first, 0.05f); assertEquals(-90 * cos(40 * PI / 180).toFloat(), b.fuera(0).second, 0.05f)
    }
    @Test fun `una barra ocupa su sitio, aunque sea más baja que sus esquinas`() {
        for (alto in listOf(50f, 6f, 0f)) { val b = Banda().barra(10f, 20f, 16f, alto, 8f); assertTrue(b.v.none { it.isNaN() }); assertEquals(10f, b.fuera(0).first, 0.01f); assertEquals(26f, b.fuera(Banda.N - 1).first, 0.01f)
            for (i in 0 until Banda.N) { assertTrue(b.fuera(i).second >= 19.99f); assertTrue(b.dentro(i).second <= 20.01f + alto); assertTrue(b.fuera(i).second <= b.dentro(i).second + 0.01f) } }
    }
    @Test fun `a mitad de camino, del sol a su pieza, la cinta no se cruza`() {
        val sol = Banda().astro(120f, 100f, 56f, Contorno.circulo, Contorno.circulo, 0f, 0f, 0f); val pieza = Banda().anillo(120f, 120f, 78f, 118f, 0f, 40f, 12f, 10f)
        for (k in listOf(0f, 0.25f, 0.5f, 0.75f, 1f)) for (i in 1 until Banda.N - 1) assertTrue("k=$k, punto $i", mezcla(sol.fuera(i).second, pieza.fuera(i).second, k) < mezcla(sol.dentro(i).second, pieza.dentro(i).second, k))
    }
    @Test fun `un bloque se da por llegado un poco antes de que el paginador pare, y el vecino por ido a la vez`() {
        var raya = 0f; val este = Paso(Bloque.Flujo, null, null) { raya }; val otro = Paso(Bloque.Dia, null, null) { raya + 1 }
        raya = -0.02f; assertEquals(0f, este.t, 0f); assertEquals(1f, otro.t, 0f); assertEquals(1f, este.llega, 0f); assertEquals(0f, este.seVa, 0f)
        raya = -0.5f; assertEquals(-0.5f, este.t, 1e-5f); assertEquals(0.5f, otro.t, 1e-5f)
        raya = -0.98f; assertEquals(-1f, este.t, 0f); assertEquals(0f, otro.t, 0f)
    }

    @Test fun `las mesas no se pisan, no se salen del reloj y las dos de los lados son iguales`() {
        for (n in listOf(1, 2, 3, 4, 9)) for (y in listOf(Techo.ARRIBA, Techo.ABAJO)) {
            for (i in 0 until n) { assertTrue(Techo.x(n, i, 0f, y) < Techo.x(n, i, 1f, y)); if (i > 0) assertTrue("$n", Techo.x(n, i, 0f, y) > Techo.x(n, i - 1, 1f, y) + 0.5f) }
            assertEquals(240f, Techo.x(n, 0, 0f, y) + Techo.x(n, n - 1, 1f, y), 0.01f); assertTrue(hypot(Techo.x(n, 0, 0f, y) - 120, y - 120) < 118)
        }
        assertEquals(Techo.ARRIBA, Techo.fila(0f), 0.01f); assertEquals(Techo.ABAJO, Techo.fila(1f), 0.01f)
    }
    @Test fun `cada mesa lleva el número de su string`() { assertEquals("2", numeroDe("String 2", 0)); assertEquals("1·2", numeroDe("String 1 y String 2", 0)); assertEquals("3", numeroDe("Techo sur", 2)); assertEquals("1", numeroDe("JAM72 550 lado A", 0)) }
    @Test fun `lo que da la batería va bajo la casa, y un hueco sigue siendo un hueco`() {
        fun dia(casa: (Int) -> Float = { 1000f }, sol: (Int) -> Float = { 0f }, b: (Int) -> Float) = Dia(java.time.LocalDate.of(2026, 12, 29), FloatArray(TRAMOS, sol), FloatArray(TRAMOS, casa), FloatArray(TRAMOS, b), FloatArray(TRAMOS), FloatArray(TRAMOS), FloatArray(TRAMOS), ByteArray(TRAMOS), BooleanArray(TRAMOS), 100, 7.0, 18.0, null, null, false, false)
        val d = dia { if (it < 10) 800f else if (it < 20) Float.NaN else if (it < 30) -2000f else if (it < 40) 1300f else 20f }.deBateria()!!
        assertEquals(800f, d[5], 0f); assertTrue(d[15].isNaN()); assertEquals(0f, d[25], 0f); assertEquals(1000f, d[35], 0f); assertEquals(0f, d[50], 0f)
        // Con el sol cubriendo la casa, lo que da la batería sale a la calle.
        assertNull(dia(sol = { 1000f }) { 500f }.deBateria()); assertEquals(300f, dia(sol = { 700f }) { 500f }.deBateria()!![5], 0f); assertNull(dia(sol = { Float.NaN }) { 500f }.deBateria())
        // Sin saber lo que gastó la casa, no se sabe lo que puso la batería.
        dia({ if (it < 10) Float.NaN else 1000f }) { 800f }.deBateria()!!.let { x -> assertTrue(x[5].isNaN()); assertEquals(800f, x[15], 0f) }
        assertNull(dia { -2000f }.deBateria()); assertNull(dia { Float.NaN }.deBateria()); assertNull(dia { if (it > 120) 900f else 0f }.deBateria())
    }
}

class StringsTest {
    private val z = java.time.ZoneId.of("America/Santo_Domingo")
    private fun mesa(n: Int, i: String? = null) = Entrada("String $n", null, false, 6, 3300.0, n, i)
    private fun dia(hasta: Int, vararg e: StringDia) = StringsDia("2026-12-29", "2026-12-29", List(24) { "2026-12-%02dT%02d:00:00Z".format(if (it < 20) 29 else 30, (it + 4) % 24) }, e.map { x -> x.copy(potenciaW = List(24) { h -> x.potenciaW.getOrNull(h).takeIf { h <= hasta } }) })
    private fun w(vararg p: Pair<Int, Double?>) = List(24) { h -> if (p.any { it.first == h }) p.first { it.first == h }.second else 0.0 }

    @Test fun `solo las horas de luz, hasta lo último leído, y en el orden de las mesas`() {
        val s = stringsHoy(dia(12, StringDia(2, nombre = "String 2", potenciaW = w(12 to 900.0)), StringDia(1, nombre = "String 1", potenciaW = w(12 to 2000.0, 9 to null))), listOf(mesa(1), mesa(2)), z, 7.2, 18.1)!!
        assertEquals(listOf(7f, 8f, 9f, 10f, 11f, 12f), s.horas.toList()); assertEquals(7f, s.desde, 0f); assertEquals(19f, s.hasta, 0f); assertEquals(listOf("1", "2"), s.curvas.map { it.numero })
        assertTrue(s.curvas[0].w[2].isNaN()); assertEquals(2000f, s.curvas[0].w[5], 0f); assertEquals(5, s.abre); assertEquals(2000f, s.tope, 0f)
    }
    @Test fun `con el día acabado se abre en la hora de más sol`() { val s = stringsHoy(dia(23, StringDia(1, potenciaW = w(11 to 1000.0, 12 to 2500.0, 13 to 700.0))), listOf(mesa(1)), z, 7.2, 18.1)!!; assertEquals(18f, s.horas.last(), 0f); assertEquals(12f, s.horas[s.abre], 0f) }
    @Test fun `el que va muy por debajo se nota, y es el primero que se mira`() {
        val s = stringsHoy(dia(12, StringDia(1, potenciaW = w(12 to 2000.0), diferencia = List(24) { 1.0 }), StringDia(2, potenciaW = w(12 to 1000.0), diferencia = List(24) { if (it == 12) -0.5 else -0.1 }, diferenciaPeriodo = Dato(-0.4))), listOf(mesa(1), mesa(2)), z, 7.2, 18.1)!!
        assertEquals(1, s.peor); assertTrue(s.curvas[1].flojo(5)); assertFalse(s.curvas[1].flojo(4)); assertFalse(s.curvas[0].flojo(5))
    }
    @Test fun `cada inversor con los suyos, y sin lecturas o con una mesa que no llegó no hay curvas`() {
        val d = dia(12, StringDia(1, "p", "String 1", potenciaW = w(12 to 1.0)), StringDia(1, "q", "String 2", potenciaW = w(12 to 700.0)))
        assertEquals(700f, stringsHoy(d, listOf(mesa(1, "q"), mesa(1, "p")), z, 7.2, 18.1)!!.curvas[0].w.last(), 0f); assertNull(stringsHoy(d, listOf(mesa(3)), z, 7.2, 18.1))
        assertNull(stringsHoy(dia(-1, StringDia(1, potenciaW = w(12 to 5.0))), listOf(mesa(1)), z, 7.2, 18.1)); assertNull(stringsHoy(StringsDia("", ""), emptyList(), z, 7.2, 18.1))
    }
}
