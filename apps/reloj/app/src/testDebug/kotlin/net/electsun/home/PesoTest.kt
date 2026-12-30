package net.electsun.home

import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.nullable
import net.electsun.home.datos.*
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files

/** Lo que pesa lo guardado, con respuestas como las de la API. */
class PesoTest {
    private val id = "11111111-1111-4111-8111-111111111111"
    /** Lo que se guarda de una respuesta, y que de ahí sale lo mismo que se ve. */
    private fun <T> queda(de: KSerializer<T>, t: String): String { val v = json.decodeFromString(de, t); return json.encodeToString(de, v).also { assertEquals(v, json.decodeFromString(de, it)) } }
    private fun queda(r: String, t: String) = when { r == Rutas.FLOTA -> queda(Flota.serializer(), t); r == Rutas.YO -> queda(Usuario.serializer(), t); r == Rutas.SISTEMAS -> queda(ListSerializer(Sistema.serializer()), t); r.endsWith("/ahora") -> queda(Lectura.serializer().nullable, t); "/historia" in r -> queda(Historia.serializer(), t); "/alertas" in r -> queda(ListSerializer(Alerta.serializer()), t); "/bateria" in r -> queda(Bateria.serializer(), t); "/pronostico" in r -> queda(Pronostico.serializer(), t); "/calle" in r -> queda(Calle.serializer(), t); "/strings" in r -> queda(StringsDia.serializer(), t); else -> queda(Sistema.serializer(), t) }
    private fun pesa(cosas: Map<String, String>): Long { val d = Files.createTempDirectory("peso").toFile(); try { val g = Guardado(d); for ((r, t) in cosas) g.escribe(r, queda(r, t), 1); g.asienta(); val f: File = d.listFiles()!!.single(); println("peso ${cosas.size} rutas: ${cosas.values.sumOf { it.toByteArray().size }} → ${f.length()} B"); return f.length() } finally { d.deleteRecursively() } }

    @Test fun `un sistema entero cabe en 12 KB, y una nave con 64 entradas, en 24`() {
        for (e in listOf("noche", "apagon", "dia", "tarde", "sin-bateria", "ausente", "grande")) pesa(Parecido(e).sistema(id)).let { assertTrue("$e: $it", it <= 12 * 1024) }
        pesa(Parecido("grande", entradas = 64).sistema(id)).let { assertTrue("$it", it <= 24 * 1024) }
    }
    @Test fun `la lista de 14 cabe en 4 KB y la de 300 en 40`() { for ((n, kb) in listOf(14 to 4, 300 to 40)) { val p = Parecido(n = n); pesa(mapOf(Rutas.YO to p.yo, Rutas.FLOTA to p.flota.toString())).let { assertTrue("$n: $it", it <= kb * 1024) }; pesa(mapOf(Rutas.YO to p.yo, Rutas.SISTEMAS to p.lista.toString())).let { assertTrue("$n: $it", it <= kb * 1024) } } }
    @Test fun `con 300 en la lista, los sistemas del tope caben en el total`() = assertTrue((40 + Guardado.SISTEMAS * 12) * 1024L <= Guardado.TOTAL)
    @Test fun `ni series, ni teléfonos, ni direcciones se quedan en el reloj`() { val t = Parecido().sistema(id); assertTrue("SERIE-DEMO" in t[Rutas.sistema(id)]!! && "809-555-0101" in t[Rutas.sistema(id)]!!); val q = queda(Rutas.sistema(id), t[Rutas.sistema(id)]!!); for (x in listOf("SERIE-DEMO", "809-555", "Calle de dem", "EL-DEMO")) assertFalse(x, x in q) }
}
