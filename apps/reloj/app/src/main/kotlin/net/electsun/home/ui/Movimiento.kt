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
import androidx.compose.foundation.focusable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.rotary.onPreRotaryScrollEvent
import androidx.compose.ui.input.rotary.onRotaryScrollEvent
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnState
import androidx.wear.compose.foundation.pager.PagerState
import androidx.wear.compose.foundation.requestFocusOnHierarchyActive
import androidx.wear.compose.foundation.rotary.RotaryScrollableBehavior
import androidx.wear.compose.foundation.rotary.RotaryScrollableDefaults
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
    /** De un bloque a otro: rápido y sin pasarse. */ fun <T> bloque() = spring<T>(1f, 420f)
    fun <T> efecto() = spring<T>(1f, 1600f)
}

/** Va hasta `v` con su muelle, o salta si nada debe moverse. */
@Composable fun haciaF(v: Float, con: AnimationSpec<Float> = Muelle.lento()): State<Float> = animateFloatAsState(v, if (LocalQuieto.current) snap() else con, label = "hacia")

/** De 0 a 1 la primera vez que se ve: las gráficas entran una vez y ya. */
@Composable fun entrada(activa: Boolean = true, con: AnimationSpec<Float> = Muelle.calmo()): () -> Float {
    val quieto = LocalQuieto.current; val a = remember { Animatable(if (quieto) 1f else 0f) }
    LaunchedEffect(activa, quieto) { if (quieto) a.snapTo(1f) else if (activa) a.animateTo(1f, con) }
    return { a.value }
}
/** Segundos que pasan solo mientras se mira: parado, no pide ni un cuadro. */
@Composable fun segundos(corre: Boolean): () -> Float {
    val t = remember { mutableFloatStateOf(0f) }; val va = corre && !LocalQuieto.current
    LaunchedEffect(va) { if (va) { var antes = 0L; while (true) withFrameNanos { n -> if (antes != 0L) t.floatValue += ((n - antes) / 1e9f).coerceAtMost(0.1f); antes = n } } }
    return { t.floatValue }
}

/** Un toque por paso del bisel, y uno más seco en los topes. */
fun View.paso() { performHapticFeedback(if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.SEGMENT_TICK else HapticFeedbackConstants.CLOCK_TICK) }
fun View.tope() { performHapticFeedback(HapticFeedbackConstants.REJECT) }

/** Compose solo cree que hay muescas si el reloj declara esto. El Watch 6 Classic las tiene y no lo declara. */
private fun declaraMuescas(ctx: Context) = ctx.packageManager.hasSystemFeature("android.hardware.rotaryencoder.lowres")
/** Un marco que gira a golpes, como el del Classic, y no una corona fina. */
fun tieneMuescas(ctx: Context) = declaraMuescas(ctx) || InputDevice.getDeviceIds().any { id -> InputDevice.getDevice(id)?.let { it.supportsSource(InputDevice.SOURCE_ROTARY_ENCODER) && it.name.contains("detent", true) } == true }
/** Una muesca vale lo que mueve la rueda de un ratón; una corona fina, un chorro de píxeles. */
private fun muescasDe(ctx: Context) = Muescas(if (tieneMuescas(ctx)) ViewConfiguration.get(ctx).scaledVerticalScrollFactor * 0.99f else 42f)

/**
 * Una muesca, un bloque. Se lo lleva antes que el paginador, que a este marco lo toma por una corona fina: se arrastra despacio y vuelve a su sitio.
 * Con giros seguidos el destino se va sumando. A una corona de verdad no se le toca nada.
 */
@Composable fun Modifier.bloqueABloque(e: PagerState): Modifier {
    val v = LocalView.current; val ctx = LocalContext.current; val a = rememberCoroutineScope(); val quieto by rememberUpdatedState(LocalQuieto.current)
    val m = remember { if (tieneMuescas(ctx)) muescasDe(ctx) else null } ?: return this
    val va = remember(e) { object { var job: Job? = null; var destino = 0 } }
    return onPreRotaryScrollEvent { x ->
        val n = m.gira(x.verticalScrollPixels, x.uptimeMillis)
        if (n != 0) {
            val de = if (va.job?.isActive == true) va.destino else e.currentPage; val hasta = (de + n).coerceIn(0, (e.pageCount - 1).coerceAtLeast(0))
            if (hasta == de) v.tope() else { v.paso(); va.destino = hasta; va.job = a.launch { if (quieto) e.scrollToPage(hasta) else e.animateScrollToPage(hasta, animationSpec = Muelle.bloque()) } }
        }
        true
    }
}
/** Las listas: a saltos de fila donde Compose sabe contar muescas o hay corona, y de corrido en el marco que no se declara. */
@Composable fun giroDeLista(s: TransformingLazyColumnState): RotaryScrollableBehavior {
    val ctx = LocalContext.current; val corrido = remember { tieneMuescas(ctx) && !declaraMuescas(ctx) }
    return if (corrido) RotaryScrollableDefaults.behavior(s) else RotaryScrollableDefaults.snapBehavior(s)
}

/** El bisel o la corona, en pasos. `gira` devuelve si se movió algo: si no, es el tope. */
@Composable fun Modifier.bisel(activo: Boolean = true, gira: (Int) -> Boolean): Modifier {
    val foco = remember { FocusRequester() }; val v = LocalView.current; val ctx = LocalContext.current; val hace by rememberUpdatedState(gira)
    val m = remember { muescasDe(ctx) }
    if (!activo) return this
    return this.requestFocusOnHierarchyActive().onRotaryScrollEvent { e ->
        val n = m.gira(e.verticalScrollPixels, e.uptimeMillis)
        if (n != 0) { if (hace(n)) v.paso() else if (abs(n) > 0) v.tope() }
        true
    }.focusRequester(foco).focusable()
}
