package net.electsun.home.ui.pantallas

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.text.font.FontWeight
import net.electsun.home.datos.Casa
import net.electsun.home.nucleo.*
import net.electsun.home.ui.*
import net.electsun.home.ui.graficas.Cual

/** Siempre encendida: solo contornos y la última lectura con su hora. Se mueve un poco cada minuto para no quemar la pantalla. */
@Composable fun Siempre(q: Casa, minuto: Int) = Esfera {
    val ahora = LocalAhora.current; val s = q.sistema; val c = centroDe(q, alturaSol(ahora, s?.latitud ?: LATITUD, s?.longitud ?: LONGITUD)); val a = q.ahora; val gris = Color(0xFFB8C2D6); val tenue = Color(0xFF7C889E)
    val (dx, dy) = listOf(0 to 0, 3 to 2, -2 to 3, -3 to -2, 2 to -3, 0 to 3)[minuto.mod(6)]
    val forma = remember(c.cual) { (when (c.cual) { Cual.Sol -> Formas.galleta12; Cual.Bateria -> Formas.galleta4; Cual.Oscuro -> Formas.estallido; else -> Formas.circulo }).trazo() }
    Box(Modifier.fillMaxSize().offset(dx.u, dy.u)) {
        Spacer(Modifier.fillMaxSize().drawWithCache { val u = size.minDimension / 240; onDrawBehind { withTransform({ translate(120 * u, 104 * u); scale(54 * u, 54 * u, Offset.Zero) }) { drawPath(forma, when (c.cual) { Cual.Sol -> C.sol; Cual.Bateria -> C.bateria; Cual.Oscuro -> C.fallaViva; else -> tenue }, 0.8f, Stroke(1.6f / 54)) } } })
        Texto(relojMs(ahora, q.zona), letra(cifraU(15), gris, FontWeight.Medium), Modifier.en(120, 26))
        Column(Modifier.en(120, 104, 100), horizontalAlignment = Alignment.CenterHorizontally) { if (c.cual == Cual.Oscuro) Icono(Iconos.SinLuz, gris, 40.u) else { Texto(c.cifra, cifra(cifraU(if (c.cifra.length > 4) 28 else 38), gris).copy(fontWeight = FontWeight.Medium)); if (c.nota.isNotEmpty()) Texto(c.nota, letra(cifraU(12), tenue)) } }
        Row(Modifier.en(120, 181, 170), Arrangement.spacedBy(14.u)) { if (s?.tieneBateria != false) Texto("${pct(a.soc)} %", cifra(cifraU(18), gris).copy(fontWeight = FontWeight.Medium)); if (c.cual != Cual.Luna || s?.situacion?.autonomiaMin != null) Texto("${kw(a.casa, a.casaCasi)} kW", cifra(cifraU(18), gris).copy(fontWeight = FontWeight.Medium)) }
        if (a.ms != null) Texto("Leído: ${horaODia(a.ms, ahora, q.zona)}", letra(cifraU(12), tenue), Modifier.en(120, 205))
    }
}
/** Sin ningún sistema a la vista, solo la hora. */
@Composable fun SoloHora() = Esfera { Texto(relojMs(LocalAhora.current, LocalZona.current), letra(cifraU(30), Color(0xFFB8C2D6), FontWeight.Medium), Modifier.en(120, 120)) }
