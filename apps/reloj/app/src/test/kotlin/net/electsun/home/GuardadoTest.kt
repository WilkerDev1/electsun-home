package net.electsun.home

import net.electsun.home.datos.Guardado
import net.electsun.home.datos.Rutas
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.time.LocalDate
import kotlin.random.Random

/** Lo que se queda en el reloj: cuánto, cuándo se escribe y quién sale primero. */
class GuardadoTest {
    private val d = Files.createTempDirectory("guardado").toFile(); private var hora = 1_800_000_000_000L; private var mio: String? = null
    @After fun fuera() { d.deleteRecursively() }
    private fun nuevo() = Guardado(d, { hora }) { mio }
    private val hoy = LocalDate.of(2026, 12, 29)
    private fun semana(id: String, f: LocalDate = hoy) = Rutas.historia(id, "semana", f, true)
    private fun archivos() = d.listFiles().orEmpty().toList()
    private fun peso() = archivos().sumOf(Guardado::enDisco)
    /** Lo que pesa [kb] sin que gzip lo pueda encoger. */
    private fun ruido(kb: Int, s: Int = 1): String { val r = Random(s); return buildString { repeat(kb * 1024 * 4 / 3) { append("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"[r.nextInt(64)]) } } }
    /** Se abre, se guarda y se deja, un minuto después del anterior. */
    private fun usa(g: Guardado, id: String, texto: String = "s$id") { hora += 60_000; g.escribe(semana(id), texto, hora); g.asienta() }

    @Test fun `vuelve lo mismo, con su hora, en otro arranque`() {
        nuevo().run { escribe(Rutas.sistema("a"), """{"n":"Batería ≈"}""", 5); escribe(Rutas.ahora("a"), "null", 6); escribe(Rutas.SISTEMAS, "[]", 7); asienta() }
        val g = nuevo(); assertEquals("""{"n":"Batería ≈"}""" to 5L, g.lee(Rutas.sistema("a"))); assertEquals("null" to 6L, g.lee(Rutas.ahora("a"))); assertEquals("[]" to 7L, g.lee(Rutas.SISTEMAS)); assertNull(g.lee(Rutas.FLOTA)); assertEquals(2, archivos().size)
    }
    @Test fun `pasado el tope sale el que hace más que no se abre, y nunca el fijado ni la lista`() {
        mio = "s0"; val g = nuevo(); g.escribe(Rutas.YO, "yo", hora); g.escribe(Rutas.FLOTA, "lista", hora); for (i in 0 until Guardado.SISTEMAS) usa(g, "s$i")
        // Se vuelve a abrir el segundo, sin red: ya no es el más viejo.
        hora += 60_000; assertNotNull(nuevo().lee(semana("s1")))
        for (i in 100..101) usa(g, "s$i")
        val n = nuevo(); assertEquals(Guardado.SISTEMAS + 1, archivos().size); for (q in listOf("s0", "s1", "s4", "s100", "s101")) assertNotNull(q, n.lee(semana(q))); for (q in listOf("s2", "s3")) assertNull(q, n.lee(semana(q))); assertEquals("yo", n.lee(Rutas.YO)!!.first); assertEquals("lista", n.lee(Rutas.FLOTA)!!.first)
    }
    @Test fun `el disco nunca pasa del total, por mucho que pese cada uno`() {
        mio = "s0"; val g = nuevo(); g.escribe(Rutas.FLOTA, ruido(200), hora); for (i in 0..12) { usa(g, "s$i", ruido(60, i)); assertTrue("${peso()}", peso() <= Guardado.TOTAL) }
        val n = nuevo(); assertNotNull(n.lee(semana("s0"))); assertNotNull(n.lee(semana("s12"))); assertNull(n.lee(semana("s1"))); assertNotNull(n.lee(Rutas.FLOTA))
        // Uno que solo él llena la mitad no entra: queda lo que había.
        g.escribe(Rutas.FLOTA, ruido(400), hora); g.asienta(); assertTrue(peso() <= Guardado.TOTAL); assertEquals(ruido(200), nuevo().lee(Rutas.FLOTA)!!.first)
    }
    @Test fun `de lo que lleva fecha queda solo lo último de cada tipo`() {
        val g = nuevo(); for (i in 0L..9) { val f = hoy.plusDays(i); for (r in listOf(semana("a", f), Rutas.historia("a", "mes", f, true))) g.escribe(r, "$i", hora); hora += 86_400_000; g.asienta() }
        val n = nuevo(); for (r in listOf<(LocalDate) -> String>({ semana("a", it) }, { Rutas.historia("a", "mes", it, true) })) { assertEquals("9", n.lee(r(hoy.plusDays(9)))!!.first); assertNull(n.lee(r(hoy.plusDays(8)))); assertNull(n.lee(r(hoy.plusDays(10)))) }
        assertEquals(1, archivos().size)
    }
    @Test fun `de los días sueltos quedan los dos últimos, y mirar uno más viejo no los echa`() {
        for (r in listOf<(LocalDate) -> String>({ Rutas.historia("a", "dia", it) }, { Rutas.strings("a", it) })) {
            val g = nuevo(); for (i in 0L..5) { g.escribe(r(hoy.plusDays(i)), "$i", hora); hora += 1000 }; g.escribe(r(hoy.minusDays(3)), "viejo", hora); g.asienta()
            val n = nuevo(); assertEquals("5", n.lee(r(hoy.plusDays(5)))!!.first); assertEquals("4", n.lee(r(hoy.plusDays(4)))!!.first); assertNull(n.lee(r(hoy.plusDays(3)))); assertNull(n.lee(r(hoy.minusDays(3))))
        }
    }
    @Test fun `con la app abierta se escribe cada cinco minutos, no cada diez segundos`() {
        val g = nuevo(); var veces = 0; var antes = 0L; val f = { archivos().firstOrNull()?.lastModified() ?: 0L }
        for (i in 1..180) { hora += 10_000; g.escribe(Rutas.ahora("a"), "$i", hora); if (f() != antes) { veces++; antes = f() }; assertEquals("$i", g.lee(Rutas.ahora("a"))!!.first) }
        assertEquals(6, veces); g.asienta(); assertEquals("180", nuevo().lee(Rutas.ahora("a"))!!.first)
    }
    @Test fun `lo mismo otra vez no gasta disco, y nunca lleva una hora más nueva`() {
        val g = nuevo(); val antes = hora; g.escribe(Rutas.ahora("a"), "x", hora); g.asienta(); val f = archivos().single(); val m = f.lastModified()
        hora += 60_000; g.escribe(Rutas.ahora("a"), "x", hora); g.asienta(); assertEquals(m, f.lastModified()); assertEquals(antes, g.lee(Rutas.ahora("a"))!!.second)
        hora += 10 * 60_000; g.escribe(Rutas.ahora("a"), "x", hora); g.asienta(); assertEquals(hora, nuevo().lee(Rutas.ahora("a"))!!.second)
    }
    @Test fun `lo corrupto, lo que quedó a medias y lo de antes cuentan como que no están`() {
        val g = nuevo(); usa(g, "a"); usa(g, "b"); val bien = archivos().associate { it.name to it.readBytes() }
        for ((k, b) in bien) for (malo in listOf(b.copyOf(b.size / 2), ByteArray(0), "{}".toByteArray(), b.copyOf().also { it[b.size - 6] = (it[b.size - 6] + 1).toByte() })) { File(d, k).writeBytes(malo); val n = nuevo(); assertTrue(listOf("a", "b").count { n.lee(semana(it)) == null } == 1); File(d, k).writeBytes(b) }
        // Lo de la 0.3.0, sin comprimir, y uno que no se terminó de escribir: se van a la primera.
        for (x in listOf("0123456789abcdef-0123456789abcdef01234567", "0123456789abcdef01234567", "lista.tmp")) File(d, x).writeText("[]")
        val n = nuevo(); assertNull(n.lee(Rutas.SISTEMAS)); File(d, bien.keys.first()).writeText("roto"); usa(n, "c"); assertTrue(archivos().all { it.name.endsWith(".gz") }); assertNotNull(nuevo().lee(semana("c")))
        // Encima de lo roto se vuelve a guardar.
        for (q in listOf("a", "b")) { usa(n, q); assertEquals("s$q", nuevo().lee(semana(q))!!.first) }
    }
    @Test fun `lo que se borró no vuelve con lo que estaba por llegar ni por escribir`() {
        val g = nuevo(); g.escribe(Rutas.sistema("a"), "a", hora); g.escribe(Rutas.YO, "yo", hora); val vez = g.vez
        g.borraSistema("a"); g.escribe(Rutas.ahora("a"), "a", hora, vez); g.asienta(); assertNull(nuevo().lee(Rutas.sistema("a"))); assertNull(nuevo().lee(Rutas.ahora("a"))); assertNotNull(nuevo().lee(Rutas.YO))
        g.escribe(Rutas.FLOTA, "de antes", hora); val otra = g.vez; g.borra(); g.escribe(Rutas.YO, "yo", hora, otra); g.asienta(); assertFalse(d.exists()); g.escribe(Rutas.YO, "otro", hora, g.vez); g.asienta(); assertEquals("otro", nuevo().lee(Rutas.YO)!!.first); assertNull(nuevo().lee(Rutas.FLOTA))
    }
    @Test fun `borrar una ruta deja las demás`() { val g = nuevo(); g.escribe(Rutas.calle("a"), "c", hora); g.escribe(Rutas.sistema("a"), "s", hora); g.borra(Rutas.calle("a")); assertNull(nuevo().lee(Rutas.calle("a"))); assertNotNull(nuevo().lee(Rutas.sistema("a"))); g.borra(Rutas.sistema("a")); assertTrue(archivos().isEmpty()) }
}
