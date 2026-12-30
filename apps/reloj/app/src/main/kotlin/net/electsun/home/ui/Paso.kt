package net.electsun.home.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.platform.LocalDensity
import net.electsun.home.Bloque
import net.electsun.home.nucleo.Banda
import net.electsun.home.nucleo.mezcla
import net.electsun.home.nucleo.suave
import net.electsun.home.nucleo.tramo
import java.time.LocalDate
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.sign

/**
 * Dónde va un bloque del camino. Los bloques no se deslizan: se quedan en su sitio y se transforman según lo que ha girado el bisel o el dedo. Por eso
 * todo se puede parar y deshacer a la mitad. Se lee al dibujar, nunca al componer.
 */
@Stable class Paso(val yo: Bloque?, /** El de arriba, si le entrega una pieza. */ val entra: Bloque?, /** El de abajo, si recibe una suya. */ val sale: Bloque?, private val donde: () -> Float) {
    /** Lo que dice el paginador, tal cual. */ val crudo get() = donde()
    /** 1: todavía debajo. 0: en su sitio. −1: ya pasó. En el último suspiro del muelle ya se da por llegado: los relevos no esperan a que se pare del todo. */
    val t: Float get() { val c = donde(); return ((abs(c) - 0.03f) / 0.94f).coerceIn(0f, 1f) * sign(c) }
    /** Cuánto ha llegado y cuánto se ha ido, de 0 a 1. */ val llega get() = suave(1 - t.coerceAtLeast(0f)); val seVa get() = suave((-t).coerceAtLeast(0f))
}
val LocalPaso = compositionLocalOf { Paso(null, null, null) { 0f } }

/** El detalle de un bloque, abierto sobre él mismo: 0 es el bloque y 1 el detalle, y el dedo lo deja donde quiera. */
@Stable class Abre(val a: () -> Float, /** Hay que dibujar lo del detalle. */ val monta: Boolean, val sel: Int? = null, val cursor: (() -> Float)? = null, val mes: Boolean = false, val cambia: () -> Unit = {}, val carril: Carril? = null) {
    /** Lo mismo, con el cursor puesto en ese día, que tiene [n] pasos. */
    fun para(f: LocalDate, n: Int) = carril?.let { Abre(a, monta, sel, it.cursor(f, n), mes, cambia, it) } ?: this
}
val Cerrado = Abre({ 0f }, false)

/**
 * Los días, uno al lado del otro: al pasar de la medianoche se corre todo y el cursor va con lo suyo. [ve] es el que se mira. [donde], por cuál va, y
 * [momento], lo que se señala, en días desde [base]. [salta]: al de al lado, a la misma hora.
 */
@Stable class Carril(val base: LocalDate, val ve: LocalDate, val donde: () -> Float, private val momento: () -> Float, val hayMas: Boolean, val salta: (Int) -> Unit) {
    private fun dias(f: LocalDate) = (f.toEpochDay() - base.toEpochDay()).toFloat()
    /** A cuánto está del centro, en anchos: los de antes, a la izquierda. */ fun x(f: LocalDate) = dias(f) - donde()
    fun cursor(f: LocalDate, n: Int): () -> Float { val d = dias(f); return { ((momento() - d) * n).coerceIn(0f, n.toFloat()) } }
}
/** El sitio de un día en el carril. [ancho]: lo que mide la gráfica, en doscientos cuarentavos, para que la medianoche de uno toque la del otro. */
@Composable fun Modifier.enCarril(c: Carril?, f: LocalDate, ancho: Float): Modifier { val u = uPx(); return if (c == null) this else graphicsLayer { val x = c.x(f); translationX = x * ancho * u; alpha = (1 - abs(x)).coerceIn(0f, 1f) } }
/** Los días que asoman además de [suyo], el del bloque: uno, o dos mientras se corre. Llegan ya hechos y sin tocar lo que viaja entre bloques. */
@Composable fun BoxScope.OtrosDias(x: Abre, suyo: LocalDate, ancho: Float, dia: @Composable BoxScope.(LocalDate) -> Unit) {
    val c = x.carril ?: return; val cual by remember(c.base) { derivedStateOf { val d = c.donde(); floor(d + 0.004f).toLong() to ceil(d - 0.004f).toLong() } }; val nada = remember { Paso(null, null, null) { 0f } }
    CompositionLocalProvider(LocalQuieto provides true, LocalPaso provides nada) {
        for (d in cual.first..cual.second) { val f = c.base.plusDays(d); if (f != suyo) key(d) { CompositionLocalProvider(LocalSitios provides remember { Sitios() }) { Box(Modifier.fillMaxSize().seAbre(x).enCarril(c, f, ancho)) { dia(f) } } } }
    }
}

/** Dónde está cada cosa que viaja de un bloque a otro. No es estado: se apunta al colocar y se lee al dibujar. */
class Sitios {
    /** Centro x, centro y, ancho y alto, en píxeles de la esfera. */ private val m = HashMap<String, FloatArray>()
    fun de(b: Bloque?, que: String): FloatArray = m.getOrPut("$b $que") { FloatArray(4) { Float.NaN } }
    /** Lo que ha girado el sol y lo abierto que está. */ var giro = 0f; var puntas = 1f
    /** El cerro del día, para que la semana lo recoja. */ val cerro = Banda(); var hayCerro = false
    /** El cable del sol en el inversor, en una esfera de 240: centro, largo y grueso. */ val cable = floatArrayOf(60.5f, 122f, 39f, 8f)
    /** Escribe el agua del tanque tal como está en este cuadro (ancho y alto): lo que asoma por encima es lo que se ve del bloque siguiente. */ var agua: ((Path, Float, Float) -> Unit)? = null
}
val LocalSitios = staticCompositionLocalOf { Sitios() }
class Ancla { var c: LayoutCoordinates? = null }
val LocalAncla = compositionLocalOf { Ancla() }
@Composable fun uPx(): Float = with(LocalDensity.current) { LocalDiametro.current.toPx() } / 240f

/** Lo que no tiene pareja en el bloque de al lado se hunde un poco y se va antes de la mitad: nunca hay dos textos uno encima del otro. */
@Composable fun Modifier.hondo(desliza: Float = 26f, menos: Float = 0.10f): Modifier {
    val p = LocalPaso.current; val u = uPx(); if (p.yo == null) return this
    return graphicsLayer { val t = p.t; if (t != 0f) { alpha = 1 - tramo(abs(t), 0f, 0.5f); translationY = t * desliza * u; val s = 1 - menos * abs(t); scaleX = s; scaleY = s } }
}
/** El dibujo entero de un bloque, solo por el lado en que no entrega ni recibe nada. */
@Composable fun Modifier.lienzo(): Modifier {
    val p = LocalPaso.current; val u = uPx(); if (p.yo == null) return this
    return graphicsLayer { val t = p.t; if ((t > 0 && p.entra == null) || (t < 0 && p.sale == null)) { alpha = 1 - tramo(abs(t), 0.05f, 0.62f); translationY = t * 18 * u; val s = 1 - 0.14f * abs(t); scaleX = s; scaleY = s } }
}
/**
 * Una cifra o un icono que también está en el bloque de al lado: va de un sitio al otro cambiando de tamaño. Los dos dibujos hacen el mismo camino y se
 * relevan casi al llegar, cuando ya hay pieza debajo; con `igual` (mismo color en los dos) hace todo el camino el de abajo, que va por encima.
 */
@Composable fun Modifier.viaja(que: String, igual: Boolean = false): Modifier {
    val p = LocalPaso.current; if (p.yo == null) return this
    val s = LocalSitios.current; val ancla = LocalAncla.current; val u = uPx()
    val mio = remember(s, p.yo, que) { s.de(p.yo, que) }; val antes = remember(s, p.entra, que) { p.entra?.let { s.de(it, que) } }; val luego = remember(s, p.sale, que) { p.sale?.let { s.de(it, que) } }
    return onPlaced { c -> ancla.c?.takeIf { it.isAttached }?.localBoundingBoxOf(c, false)?.let { mio[0] = it.center.x; mio[1] = it.center.y; mio[2] = it.width; mio[3] = it.height } }.graphicsLayer {
        val t = p.t; if (t == 0f) return@graphicsLayer
        val otro = if (t > 0) antes else luego; val f = abs(t)
        if (otro == null || otro[0].isNaN() || mio[3] <= 0f) { alpha = 1 - tramo(f, 0f, 0.5f); translationY = t * 26 * u; return@graphicsLayer }
        val k = suave(f); translationX = (otro[0] - mio[0]) * k; translationY = (otro[1] - mio[1]) * k; val e = mezcla(1f, otro[3] / mio[3], k); scaleX = e; scaleY = e
        alpha = if (igual) (if (t > 0) 1f else 0f) else if (t > 0) tramo(1 - f, 0.62f, 0.86f) else 1 - tramo(f, 0.62f, 0.86f)
    }
}
/** Lo del bloque, que se aparta al abrirse el detalle; y lo del detalle, que llega cuando la gráfica ya casi está en su sitio. */
@Composable fun Modifier.seCierra(x: Abre): Modifier { val u = uPx(); return graphicsLayer { val a = x.a(); if (a > 0f) { compositingStrategy = CompositingStrategy.ModulateAlpha; alpha = 1 - tramo(a, 0f, 0.45f); translationY = -10 * u * a } } }
@Composable fun Modifier.seAbre(x: Abre): Modifier { val u = uPx(); return graphicsLayer { val a = x.a(); if (a < 1f) { alpha = tramo(a, 0.5f, 0.95f); translationY = (1 - a) * 12 * u } } }

/** Escribe la mezcla de dos cintas en un trazo que ya existe. */
fun Path.mezcla(a: Banda, b: Banda, k: Float): Path {
    val p = asAndroidPath(); val n = Banda.N; val m = 2 * n; val x = a.v; val y = b.v; p.rewind()
    // El borde de dentro se recorre al revés, para cerrar la vuelta. Entre punto y punto, una curva: con rectas se verían los lados.
    fun i(j: Int) = if (j < n) j else m - 1 - (j - n)
    fun px(j: Int) = i(j % m).let { x[2 * it] + (y[2 * it] - x[2 * it]) * k }
    fun py(j: Int) = i(j % m).let { x[2 * it + 1] + (y[2 * it + 1] - x[2 * it + 1]) * k }
    var ax = px(0); var ay = py(0); var bx = px(1); var by = py(1); p.moveTo((ax + bx) / 2, (ay + by) / 2)
    for (j in 1..m) { ax = bx; ay = by; bx = px(j + 1); by = py(j + 1); p.quadTo(ax, ay, (ax + bx) / 2, (ay + by) / 2) }
    p.close(); return this
}
