package net.electsun.home.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import kotlinx.coroutines.delay

private val giro = listOf(Formas.galleta12, Formas.cuadrado, Formas.pentagono, Formas.gema, Formas.soleada).let { f -> f.indices.map { Transforma(f[it], f[(it + 1) % f.size]) } }
/** Cargando: el sol, la batería, la casa y la calle, una forma cada 650 ms. */
@Composable fun Carga(modifier: Modifier = Modifier) {
    var i by remember { mutableIntStateOf(0) }; val k = remember { Animatable(0f) }; val quieto = LocalQuieto.current
    LaunchedEffect(quieto) { if (!quieto) while (true) { k.animateTo(1f, androidx.compose.animation.core.spring(0.6f, 200f)); delay(120); i = (i + 1) % giro.size; k.snapTo(0f) } }
    Spacer(modifier.size(56.u).semantics { contentDescription = "Cargando" }.drawBehind { withTransform({ translate(center.x, center.y); rotate((i + k.value) * 72, Offset.Zero); scale(size.width / 2, size.width / 2, Offset.Zero) }) { drawPath(giro[i].en(k.value.coerceIn(0f, 1.15f)), C.sol) } })
}
