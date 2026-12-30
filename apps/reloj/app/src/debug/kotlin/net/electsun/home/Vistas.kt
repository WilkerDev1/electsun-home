package net.electsun.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.DeserializationStrategy
import net.electsun.home.datos.Casa
import net.electsun.home.datos.Leido
import net.electsun.home.datos.Pide
import net.electsun.home.datos.json
import net.electsun.home.ui.Abre
import net.electsun.home.ui.LocalAhora
import net.electsun.home.ui.LocalQuieto
import net.electsun.home.ui.Tema
import net.electsun.home.ui.pantallas.*

/** Hojas de contacto: varias esferas en una sola imagen, para iterar el diseño sin emulador. */
class PideMentira(val f: Mentira) : Pide {
    override fun ahora() = f.ahora()
    override suspend fun <T> deAntes(ruta: String, de: DeserializationStrategy<T>): Leido<T>? = null
    override suspend fun <T> pide(ruta: String, de: DeserializationStrategy<T>) = Leido(json.decodeFromString(de, f.lee(ruta)), f.ahora())
}
private val hechas = HashMap<String, Pair<Casa, Long>>()
fun casaDe(escena: String): Pair<Casa, Long> = hechas.getOrPut(escena) {
    val p = PideMentira(Mentira(escena).also { it.quieta = true })
    Casa("11111111-1111-4111-8111-111111111111", false).also { c -> runBlocking { if (escena != "cargando") { c.refresca(p); c.alDia(p); c.periodos(p); c.strings(p) } } } to p.ahora()
}
/** Una esfera de tantos dp con su escena. */
@Composable fun Esferita(escena: String, dp: Int = 227, letra: Float = 1f, que: @Composable (Casa) -> Unit) {
    val (c, ms) = casaDe(escena); val d = LocalDensity.current
    CompositionLocalProvider(LocalAhora provides ms, LocalQuieto provides true, LocalDensity provides Density(d.density, letra)) { Box(Modifier.size(dp.dp).clip(CircleShape).background(Color.Black)) { Tema { que(c) } } }
}
@Composable fun Hoja(vararg filas: List<@Composable () -> Unit>) = Column(Modifier.background(Color(0xFF3A3F47)).padding(8.dp), Arrangement.spacedBy(8.dp)) { for (f in filas) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { for (x in f) x() } }

/** Un detalle abierto del todo, con lo que se haya elegido. */
private fun abierta(sel: Int?, mes: Boolean = false) = Abre({ 1f }, true, sel, sel?.let { { it + 0.5f } }, mes)
private const val D = "spec:width=960dp,height=730dp,dpi=320"
private fun fila(vararg e: String, dp: Int = 227, letra: Float = 1f, que: @Composable (Casa) -> Unit): List<@Composable () -> Unit> = e.map { x -> { Esferita(x, dp, letra, que) } }
@Preview(device = D) @Composable fun HojaInicio() = Hoja(fila("dia", "amanecer", "tarde", "noche") { Inicio(it, true) {} }, fila("apagon", "apagon-sol", "apagon-oscuras", "sin-conexion") { Inicio(it, true) {} }, fila("sin-bateria", "sin-calle", "ausente", "grande") { Inicio(it, true) {} })
@Preview(device = D) @Composable fun HojaPaginas() = Hoja(
    fila("dia") { Flujo(it, true) } + fila("tarde", "apagon") { PaginaDia(it) } + fila("dia") { PaginaSemana(it) },
    fila("dia") { BateriaTanque(it, true) } + fila("dia", "sin-bateria", "grande") { PaginaPaneles(it, true) },
    fila("dia", "noche") { PaginaInversor(it, true) } + fila("dia", "apagon") { PaginaCalle(it) },
)
@Preview(device = D) @Composable fun HojaDetalles() = Hoja(
    fila("tarde") { PaginaDia(it, abierta(72)) } + fila("noche") { Flujo(it, true, abierta(null)) } + fila("dia") { PaginaSemana(it, abierta(3, false)) } + fila("dia") { PaginaSemana(it, abierta(20, true)) },
    fila("apagon") { BateriaTanque(it, true, abierta(60)) } + fila("dia") { PaginaPaneles(it, true, abierta(1)) } + fila("dia") { PaginaCalle(it, abierta(null)) } + fila("apagon") { PaginaCalle(it, abierta(29)) },
    fila("noche") { PaginaPaneles(it, true) } + fila("sin-conexion") { PaginaInversor(it, true) } + fila("apagon") { PaginaInversor(it, true) } + fila("noche") { Flujo(it, true, abierta(1)) },
)
@Preview(device = D) @Composable fun HojaMaquina() = Hoja(
    fila("noche", "noche-calle", "dia", "inyeccion-noche") { PaginaInversor(it, true) }, fila("falla", "sin-conexion", "apagon", "tarde") { PaginaInversor(it, true) },
    fila("grande", "amanecer") { PaginaInversor(it, true) } + fila("noche", "noche-calle") { InversorDetalle(it) },
)
@Preview(device = D) @Composable fun HojaStrings() = Hoja(
    fila("dia", "desiguales", "huecos", "noche") { PaginaPaneles(it, true, abierta(null)) },
    fila("tres", "sin-bateria", "grande") { PaginaPaneles(it, true, abierta(4)) } + fila("dia") { PaginaPaneles(it, true, abierta(1, true)) },
    fila("sin-leer", "sin-calle") { PaginaPaneles(it, true, abierta(null)) } + fila("dia", "desiguales") { PaginaPaneles(it, true) },
)
@Preview(device = D) @Composable fun HojaTecho() = Hoja(
    fila("dia", "desiguales", "sin-leer", "tres") { PaginaPaneles(it, true) }, fila("sin-bateria", "grande", "sin-calle", "noche") { PaginaPaneles(it, true) },
    fila("noche", "sin-bateria") { PaginaDia(it) } + fila("apagon") { PaginaDia(it, abierta(123)) } + fila("tarde") { PaginaDia(it, abierta(66)) },
)
private fun filasDe(n: Int): List<net.electsun.home.nucleo.Fila> = runBlocking { val f = Mentira("varios").also { it.quieta = true }; json.decodeFromString<net.electsun.home.datos.Flota>(f.lee("/flota")).sistemas.take(n).map { net.electsun.home.nucleo.filaDe(it, true) } }
@Preview(device = D) @Composable fun HojaResto() = Hoja(
    fila("apagon", "dia") { PaginaAvisos(it) } + fila("apagon") { AvisosDetalle(it) } + fila("dia") { InversorDetalle(it) },
    fila("dia") { Lista(filasDe(214), "11111111-1111-4111-8111-111111111111", "", null, LocalAhora.current, {}, {}, {}, {}) } + fila("dia") { Lista(emptyList(), null, "", null, 0, {}, {}, {}, {}) } + fila("dia") { Codigo("482913", "https://app.electsun.net/reloj?c=482913", { 0.7f }, {}, {}) } + fila("dia") { Falta(net.electsun.home.datos.Porque.SinApp, {}, {}, {}) },
    fila("dia") { Correo("", "", null, false, {}, {}, {}) } + fila("dia") { PaginaMas("Casa Demo", listOf(Accion(net.electsun.home.ui.Iconos.Equipos, "Mis sistemas") {}, Accion(net.electsun.home.ui.Iconos.Chincheta, "Fijar en la esfera") {}, Accion(net.electsun.home.ui.Iconos.Salir, "Salir") {})) } + fila("dia", "noche") { Siempre(it, 0) },
)
/** Todo lo fijo, en el tamaño más chico y con la letra grande: aquí se ve lo que se corta. */
@Composable private fun Todas(dp: Int, letra: Float) {
    fun f(vararg e: String, que: @Composable (Casa) -> Unit) = fila(*e, dp = dp, letra = letra, que = que)
    Hoja(
    f("noche", "apagon-sol", "sin-conexion", "grande") { Inicio(it, true) {} } + f("grande") { Flujo(it, true) },
    f("tarde") { PaginaDia(it) } + f("grande") { PaginaSemana(it) } + f("noche") { BateriaTanque(it, true) } + f("sin-bateria") { PaginaPaneles(it, true) } + f("dia") { PaginaInversor(it, true) },
    f("dia") { PaginaCalle(it) } + f("apagon") { PaginaAvisos(it) } + f("tarde") { PaginaDia(it, abierta(72)) } + f("apagon") { BateriaTanque(it, true, abierta(60)) } + f("noche") { Flujo(it, true, abierta(1)) },
    f("grande") { PaginaSemana(it, abierta(3, false)) } + f("dia") { PaginaPaneles(it, true, abierta(1)) } + f("apagon") { PaginaCalle(it, abierta(29)) } + f("dia") { Codigo("482913", "x", { 0.7f }, {}, {}) } + f("dia") { Falta(net.electsun.home.datos.Porque.SinApp, {}, {}, {}) },
    f("dia") { Correo("persona@demo.electsun.test", "", null, false, {}, {}, {}) } + f("dia") { PaginaMas("Casa Demo", listOf(Accion(net.electsun.home.ui.Iconos.Equipos, "Mis sistemas") {}, Accion(net.electsun.home.ui.Iconos.Chincheta, "Poner en la esfera") {}, Accion(net.electsun.home.ui.Iconos.Reloj, "Usar sin teléfono") {})) } + f("noche") { Siempre(it, 0) } + f("cargando") { Inicio(it, true) {} } + f("nuevo") { PaginaDia(it) },
    )
}
@Preview(device = "spec:width=1024dp,height=1024dp,dpi=320") @Composable fun Hoja192() = Todas(192, 1.24f)
@Preview(device = "spec:width=1264dp,height=1264dp,dpi=240") @Composable fun Hoja240() = Todas(240, 1f)
@Preview(device = "spec:width=1144dp,height=1144dp,dpi=240") @Composable fun Hoja216() = Todas(216, 1.24f)
