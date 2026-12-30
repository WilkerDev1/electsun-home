package net.electsun.home.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.LastBaseline
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.min
import kotlin.math.roundToInt

/** Una pantalla redonda que no se desplaza. Da la medida a todo lo que lleva dentro. Los bloques de un sistema no llevan fondo: debajo se ve el que se va. */
@Composable fun Esfera(modifier: Modifier = Modifier, fondo: Color = C.negro, contenido: @Composable BoxScope.() -> Unit) = BoxWithConstraints(modifier.fillMaxSize().then(if (LocalPaso.current.yo == null) Modifier.background(fondo) else Modifier), Alignment.Center) {
    val d = min(maxWidth, maxHeight)
    val ancla = remember { Ancla() }
    CompositionLocalProvider(LocalDiametro provides d, LocalAncla provides ancla) { Box(Modifier.size(d).onPlaced { ancla.c = it }, content = contenido) }
}

/** Pone el centro del componente en ese punto de la esfera, en doscientos cuarentavos desde arriba a la izquierda. */
@Composable fun Modifier.en(x: Number, y: Number, ancho: Number = 240): Modifier {
    val px = x.u; val py = y.u; val w = ancho.u
    return this.layout { m, c ->
        val p = m.measure(Constraints(maxWidth = w.roundToPx().coerceAtMost(c.maxWidth), maxHeight = c.maxHeight))
        layout(0, 0) { p.place((px.toPx() - p.width / 2f).roundToInt(), (py.toPx() - p.height / 2f).roundToInt()) }
    }
}

@Composable fun Icono(i: ImageVector, color: Color, t: Dp, modifier: Modifier = Modifier) = Image(i, null, modifier.size(t), colorFilter = ColorFilter.tint(color))
@Composable fun Texto(t: String, estilo: TextStyle, modifier: Modifier = Modifier, lineas: Int = 1, centro: Boolean = true) =
    BasicText(t, modifier, estilo.copy(textAlign = if (centro) TextAlign.Center else TextAlign.Start, lineBreak = if (lineas > 1) LineBreak.Heading else LineBreak.Simple), maxLines = lineas, overflow = TextOverflow.Ellipsis)
/** Una línea que se encoge antes que cortarse. */
@Composable fun TextoJusto(t: String, estilo: TextStyle, modifier: Modifier = Modifier, menor: TextUnit = estilo.fontSize * 0.7f, lineas: Int = 1) =
    BasicText(t, modifier, estilo.copy(textAlign = TextAlign.Center, lineBreak = LineBreak.Heading), maxLines = lineas, overflow = TextOverflow.Ellipsis, autoSize = TextAutoSize.StepBased(menor, estilo.fontSize))

/**
 * Una cifra que rueda: cada dígito sube o baja hasta su valor. Va dibujada en un solo nodo, con la línea base del texto quieto. (Con un
 * `AnimatedContent` por dígito, pedir la línea base a medio giro tumba Compose 1.12.) `deCero`: la primera vez, cada dígito rueda desde el cero.
 */
@Composable fun Rueda(t: String, estilo: TextStyle, modifier: Modifier = Modifier, deCero: Boolean = false) {
    if (LocalQuieto.current) { BasicText(t, modifier, estilo, maxLines = 1, softWrap = false); return }
    val mide = rememberTextMeasurer(1); val letras = remember(estilo, mide) { HashMap<Char, TextLayoutResult>() }; fun letra(c: Char) = letras.getOrPut(c) { mide.measure(c.toString(), estilo, maxLines = 1, softWrap = false) }
    var par by remember { mutableStateOf((if (deCero) DIGITO.replace(t, "0") else t) to t) }; val p = remember { Animatable(if (deCero) 0f else 1f) }
    LaunchedEffect(Unit) { if (p.value < 1f) p.animateTo(1f, Muelle.lento()) }
    LaunchedEffect(t) { if (t != par.second) { p.snapTo(0f); par = par.second to t; p.animateTo(1f, Muelle.normal()) } }
    // Se cuentan desde la derecha: al pasar de 9.9 a 10.2, las décimas siguen siendo las décimas.
    fun hueco(i: Int, k: Float): Float { val (a, b) = par; val x = a.getOrNull(a.length - 1 - i)?.let { letra(it).size.width } ?: 0; val y = b.getOrNull(b.length - 1 - i)?.let { letra(it).size.width } ?: 0; return x + (y - x) * k }
    Layout(modifier.drawBehind {
        val (a, b) = par; val k = p.value; val v = k.coerceIn(0f, 1f); var x = size.width
        for (i in 0 until maxOf(a.length, b.length)) {
            val w = hueco(i, v); x -= w; val de = a.getOrNull(a.length - 1 - i); val es = b.getOrNull(b.length - 1 - i)
            if (de == es) { if (es != null) drawText(letra(es), topLeft = Offset(x, 0f)); continue }
            val s = if ((es ?: '0') > (de ?: '0')) 1 else -1
            if (de != null && v < 1f) letra(de).let { drawText(it, topLeft = Offset(x + (w - it.size.width) / 2, -s * k * size.height * 0.8f), alpha = 1 - v) }
            if (es != null) letra(es).let { drawText(it, topLeft = Offset(x + (w - it.size.width) / 2, s * (1 - k) * size.height * 0.8f), alpha = v) }
        }
    }) { _, _ ->
        val v = p.value.coerceIn(0f, 1f); val q = letra('0'); val base = q.firstBaseline.roundToInt(); var w = 0f; for (i in 0 until maxOf(par.first.length, par.second.length)) w += hueco(i, v)
        layout(w.roundToInt(), q.size.height, mapOf(FirstBaseline to base, LastBaseline to base)) { }
    }
}
private val DIGITO = Regex("\\d")
/** La cifra con su unidad pegada, a menos de la mitad. `sola` y `resto`: para que la cifra viaje a otro bloque y la unidad se quede. */
@Composable fun CifraUnidad(t: String, unidad: String, tam: TextUnit, color: Color, modifier: Modifier = Modifier, tenue: Color = color, parte: Float = 0.46f, rueda: Boolean = true, sola: Modifier = Modifier, resto: Modifier = Modifier, deCero: Boolean = false) = Row(modifier.clearAndSetSemantics { }) {
    if (rueda) Rueda(t, cifra(tam, color), Modifier.alignByBaseline().then(sola), deCero) else BasicText(t, Modifier.alignByBaseline(), cifra(tam, color), maxLines = 1, softWrap = false)
    if (t != "—" && unidad.isNotEmpty()) BasicText("\u2009$unidad", Modifier.alignByBaseline().then(resto), cifra(tam * parte, tenue), maxLines = 1, softWrap = false)
}
