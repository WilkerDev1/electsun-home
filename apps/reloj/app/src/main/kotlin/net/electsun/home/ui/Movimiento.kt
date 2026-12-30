package net.electsun.home.ui

import android.content.Context
import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.InputDevice
import android.view.View
import android.view.ViewConfiguration
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.rotary.onPreRotaryScrollEvent
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnState
import androidx.wear.compose.foundation.pager.PagerState
import androidx.wear.compose.foundation.rotary.RotaryScrollableBehavior
import androidx.wear.compose.foundation.rotary.RotaryScrollableDefaults
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import net.electsun.home.nucleo.Muescas
import kotlin.math.abs

/** Muelles «expressive» de `sistema.md`. Los de espacio se pasan un poco y vuelven; los de efecto, nunca. */
object Muelle {
    fun <T> rapido() = spring<T>(0.6f, 800f)
    fun <T> normal() = spring<T>(0.8f, 380f)
    fun <T> lento() = spring<T>(0.8f, 200f)
    /** Para lo que llena o recorre la esfera entera. */ fun <T> calmo() = spring<T>(0.86f, 60f)
    /** El arco de la portada: lo mismo, más deprisa, que al abrir no se espera. */ fun <T> arco() = spring<T>(0.86f, 130f)
    fun <T> efecto() = spring<T>(1f, 1600f)
    /** De bloque en bloque: con el mismo cuerpo que el del bisel y sin pasarse, que del otro lado ya empieza otra cosa. */ fun <T> bloque() = spring<T>(1f, 260f)
}

/** Va hasta `v` con su muelle, o salta si nada debe moverse. */
@Composable fun haciaF(v: Float, con: AnimationSpec<Float> = Muelle.lento()): State<Float> = animateFloatAsState(v, if (LocalQuieto.current) snap() else con, label = "hacia")

/**
 * De 0 a 1 cuando llegan los datos de una gráfica que ya se está viendo. Si se llega a ella girando, quien la dibuja es el giro: ahí esto ya vale 1.
 */
@Composable fun entrada(activa: Boolean = true, con: AnimationSpec<Float> = Muelle.calmo()): () -> Float {
    val quieto = LocalQuieto.current; val p = LocalPaso.current; val a = remember { Animatable(if (quieto || (activa && p.t != 0f)) 1f else 0f) }
    LaunchedEffect(activa, quieto) { if (quieto || (activa && abs(p.t) > 0.5f)) a.snapTo(1f) else if (activa) a.animateTo(1f, con) }
    return { a.value }
}
/** Va de lo que había a lo que hay cuando cambia el estado: devuelve los dos y cuánto lleva. Si cambia a medias, acaba antes lo que estaba haciendo. */
class Vira<T>(primero: T) { var de by mutableStateOf(primero); var a by mutableStateOf(primero); val k = Animatable(1f) }
@Composable fun <T> vira(v: T, con: AnimationSpec<Float> = Muelle.lento(), desde: T = v, igual: (T, T) -> Boolean = { x, y -> x == y }): Vira<T> {
    val r = remember { Vira(desde) }; val quieto = LocalQuieto.current; val meta by rememberUpdatedState(v)
    LaunchedEffect(quieto) { snapshotFlow { meta }.collect { n -> if (quieto || igual(r.a, n)) { r.de = n; r.a = n; r.k.snapTo(1f) } else { r.k.snapTo(0f); r.de = r.a; r.a = n; r.k.animateTo(1f, con) } } }
    return r
}
/** De 0 a 1 mientras el dedo está encima: se lee al dibujar. */
@Composable fun pulsado(s: InteractionSource): State<Float> { val p by s.collectIsPressedAsState(); return haciaF(if (p) 1f else 0f, Muelle.rapido()) }
/** Al tocarlo cede un poco y vuelve con su muelle. */
@Composable fun Modifier.cede(s: InteractionSource, cuanto: Float = 0.05f): Modifier { val h = pulsado(s); return graphicsLayer { val e = 1 - cuanto * h.value; scaleX = e; scaleY = e } }
/** El fondo de un botón: al pulsarlo pierde redondez, como en la app. */
@Composable fun Modifier.fondoBoton(s: InteractionSource, color: Color, redondo: Dp = 24.dp): Modifier { val h = pulsado(s); return drawBehind { val r = minOf(redondo.toPx(), size.height / 2); val e = r + (r * 0.5f - r) * h.value.coerceIn(0f, 1.2f); drawRoundRect(color, cornerRadius = CornerRadius(e, e)) } }
/** El reloj va justo ([net.electsun.home.fuera.Calma]): lo que se mueve porque sí, se queda quieto. Lo que responde al dedo o al bisel, no. */
val LocalCalma = compositionLocalOf { false }
/** Segundos que pasan solo mientras se mira: parado, no pide ni un cuadro. */
@Composable fun segundos(corre: Boolean): () -> Float {
    val t = remember { mutableFloatStateOf(0f) }; val va = corre && !LocalQuieto.current && !LocalCalma.current
    LaunchedEffect(va) { if (va) { var antes = 0L; while (true) withFrameNanos { n -> if (antes != 0L) t.floatValue += ((n - antes) / 1e9f).coerceAtMost(0.1f); antes = n } } }
    return { t.floatValue }
}

/** Un toque por paso del bisel, y uno más seco en los topes. */
fun View.paso() { performHapticFeedback(if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.SEGMENT_TICK else HapticFeedbackConstants.CLOCK_TICK) }
fun View.tope() { performHapticFeedback(HapticFeedbackConstants.REJECT) }

/** Se fue la luz, o volvió: una vez cada cosa, y distintas. */
fun View.corte(seFue: Boolean) { performHapticFeedback(if (seFue) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.CONFIRM) }

/** Compose solo cree que hay muescas si el reloj declara esto. El Watch 6 Classic las tiene y no lo declara. */
private fun declaraMuescas(ctx: Context) = ctx.packageManager.hasSystemFeature("android.hardware.rotaryencoder.lowres")
/** Un marco que gira a golpes, como el del Classic, y no una corona fina. */
fun tieneMuescas(ctx: Context) = declaraMuescas(ctx) || InputDevice.getDeviceIds().any { id -> InputDevice.getDevice(id)?.let { it.supportsSource(InputDevice.SOURCE_ROTARY_ENCODER) && it.name.contains("detent", true) } == true }
/** Una muesca vale lo que mueve la rueda de un ratón; una corona fina, un chorro de píxeles. */
private fun muescasDe(ctx: Context) = Muescas(if (tieneMuescas(ctx)) ViewConfiguration.get(ctx).scaledVerticalScrollFactor * 0.99f else 42f)

/** Lleva el paginador de bloque en bloque. Con giros seguidos el destino se va sumando y no se frena entre uno y otro: conserva la velocidad que traía. */
private class Marcha(val e: PagerState, val a: CoroutineScope) {
    private val donde = Animatable(0f); private var job: Job? = null; private var destino = 0
    /** `false`: ya estaba en el tope. */
    fun gira(n: Int, quieto: Boolean): Boolean {
        val iba = job?.isActive == true; val de = if (iba) destino else e.currentPage; val hasta = (de + n).coerceIn(0, (e.pageCount - 1).coerceAtLeast(0)); if (hasta == de) return false
        val v = if (iba) donde.velocity else 0f; destino = hasta
        job = a.launch {
            if (!quieto) e.scroll {
                donde.snapTo(e.currentPage + e.currentPageOffsetFraction); var antes = donde.value; val alto = e.layoutInfo.pageSize
                donde.animateTo(hasta.toFloat(), Muelle.bloque(), v) { scrollBy((value - antes) * alto); antes = value }
            }
            e.scrollToPage(hasta)
        }
        return true
    }
}
/**
 * El bisel o la corona, antes de que lo oiga el paginador, que al marco del Classic lo toma por una corona fina: se arrastra despacio y vuelve a su sitio.
 * Una muesca, un bloque; pero con un detalle abierto ([suyo]) el giro recorre su gráfica con `gira`, que devuelve si se movió algo. Al llegar al final,
 * `topa`. A una corona de verdad, fuera del detalle, no se le toca nada.
 */
@Composable fun Modifier.bisel(e: PagerState, suyo: () -> Boolean, topa: (abajo: Boolean) -> Unit, gira: (Int) -> Boolean): Modifier {
    val v = LocalView.current; val ctx = LocalContext.current; val a = rememberCoroutineScope(); val quieto by rememberUpdatedState(LocalQuieto.current)
    val hace by rememberUpdatedState(gira); val tope by rememberUpdatedState(topa); val es by rememberUpdatedState(suyo)
    val muescas = remember { tieneMuescas(ctx) }; val m = remember { muescasDe(ctx) }; val marcha = remember(e) { Marcha(e, a) }
    return onPreRotaryScrollEvent { x ->
        val abajo = x.verticalScrollPixels > 0; val dentro = es()
        if (!dentro && !muescas) { if (!e.isScrollInProgress && e.currentPage == (if (abajo) e.pageCount - 1 else 0)) tope(abajo); return@onPreRotaryScrollEvent false }
        val n = m.gira(x.verticalScrollPixels, x.uptimeMillis)
        if (n != 0) { if (if (dentro) hace(n) else marcha.gira(n, quieto)) v.paso() else { v.tope(); if (!dentro) tope(abajo) } }
        true
    }
}
/** Las listas: a saltos de fila donde Compose sabe contar muescas o hay corona, y de corrido en el marco que no se declara. */
@Composable fun giroDeLista(s: TransformingLazyColumnState): RotaryScrollableBehavior {
    val ctx = LocalContext.current; val corrido = remember { tieneMuescas(ctx) && !declaraMuescas(ctx) }
    return if (corrido) RotaryScrollableDefaults.behavior(s) else RotaryScrollableDefaults.snapBehavior(s)
}
