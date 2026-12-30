package net.electsun.home.ui

import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.View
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
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.rotary.onRotaryScrollEvent
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.wear.compose.foundation.requestFocusOnHierarchyActive
import net.electsun.home.nucleo.Muescas
import kotlin.math.abs
import kotlin.math.roundToInt

/** Muelles «expressive» de `sistema.md`. Los de espacio se pasan un poco y vuelven; los de efecto, nunca. */
object Muelle {
    fun <T> rapido() = spring<T>(0.6f, 800f)
    fun <T> normal() = spring<T>(0.8f, 380f)
    fun <T> lento() = spring<T>(0.8f, 200f)
    /** Para lo que llena o recorre la esfera entera. */ fun <T> calmo() = spring<T>(0.86f, 60f)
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

/** El bisel o la corona, en pasos. `gira` devuelve si se movió algo: si no, es el tope. */
@Composable fun Modifier.bisel(activo: Boolean = true, gira: (Int) -> Boolean): Modifier {
    val foco = remember { FocusRequester() }; val v = LocalView.current; val ctx = LocalContext.current; val hace by rememberUpdatedState(gira)
    // El bisel del Classic da una muesca por evento; una corona fina, un chorro de píxeles.
    val muescas = remember { ctx.packageManager.hasSystemFeature("android.hardware.rotaryencoder.lowres") }
    val m = remember { Muescas(if (muescas) 1f else 42f) }; val factor = remember { android.view.ViewConfiguration.get(ctx).getScaledVerticalScrollFactor() }
    if (!activo) return this
    return this.requestFocusOnHierarchyActive().onRotaryScrollEvent { e ->
        val n = if (muescas) (e.verticalScrollPixels / factor).roundToInt().let { if (it == 0) (if (e.verticalScrollPixels > 0) 1 else -1) else it } else m.gira(e.verticalScrollPixels, e.uptimeMillis)
        if (n != 0) { if (hace(n)) v.paso() else if (abs(n) > 0) v.tope() }
        true
    }.focusRequester(foco).focusable()
}
