package net.electsun.home.ui.pantallas

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import net.electsun.home.datos.Casa
import net.electsun.home.nucleo.*
import net.electsun.home.ui.*
import net.electsun.home.ui.graficas.ArcoBateria
import net.electsun.home.ui.graficas.Astro
import net.electsun.home.ui.graficas.Cual

/** Lo que manda en el centro, y su cifra. */
class Centro(val cual: Cual, val cifra: String, val nota: String, val color: Color)
/** De día, lo que da el sol; de noche, lo que aguanta la batería o lo que gasta la casa; en un apagón, lo que queda. */
fun centroDe(q: Casa, altura: Double): Centro {
    val s = q.sistema; val sit = s?.situacion; val a = q.ahora; val haySol = (a.sol ?: 0.0) > RUIDO_W; val aguanta = sit?.autonomiaMin; val nota = if (sit?.reservaSupuesta == true) "≈ supuesta" else "≈ batería"
    return when {
        sit?.casa == "apagada" -> Centro(Cual.Oscuro, "", "", C.falla)
        a.vieja && sit?.tono != "descanso" -> Centro(Cual.Mudo, NADA, "", C.tinta2)
        sit?.calle == "sin_luz" && s.tieneBateria && !haySol -> if (aguanta != null) Centro(Cual.Bateria, autonomia(aguanta), nota, C.sobreBateria) else Centro(Cual.Bateria, pct(a.soc), "%", C.sobreBateria)
        haySol || altura > 4 -> Centro(Cual.Sol, kw(a.sol, a.solCasi), "kW", C.sobreSol)
        aguanta != null -> Centro(Cual.Luna, autonomia(aguanta), nota, C.sobreCasa)
        else -> Centro(Cual.Luna, kw(a.casa, a.casaCasi), "kW en casa", C.sobreCasa)
    }
}

/** La portada: el sol o la luna, y casi nada más. La frase sale solo cuando hay algo que decir. */
@Composable fun Inicio(q: Casa, seVe: Boolean, avisos: () -> Unit) = Esfera {
    val ahora = LocalAhora.current; val s = q.sistema; val sit = s?.situacion; val a = q.ahora; val z = q.zona
    val altura = alturaSol(ahora, s?.latitud ?: LATITUD, s?.longitud ?: LONGITUD); val c = centroDe(q, altura); val corte = sit?.calle == "sin_luz"; val sinDatos = c.cual == Cual.Mudo
    // Sin datos hay más que decir debajo: el círculo se aparta.
    val yc = if (sinDatos) 90f else 101f
    Cielo(altura.toFloat(), if (corte) Animo.Apagon else if (sinDatos) Animo.Mudo else Animo.Cielo)
    if (s == null && q.falla == null && q.perdidas.isEmpty()) { Carga(Modifier.en(120, 120)); return@Esfera }
    if (s?.tieneBateria != false) ArcoBateria(a.soc, s?.reservaPct)
    Astro(c.cual, ((a.sol ?: 0.0) / q.topeSolW).toFloat(), remember(ahora / 3_600_000) { luna(ahora) }, 120f, yc, if (sinDatos) 47f else 57f, seVe)

    // Sin red, arriba va la hora de lo que se ve, no la de ahora.
    if (q.falla != null && a.ms != null && !sinDatos) Row(Modifier.en(120, 21, 130), Arrangement.spacedBy(4.u), Alignment.CenterVertically) { Icono(Iconos.SinDatos, C.tinta, 15.u); Texto(horaODia(a.ms, ahora, z), letra(textoU(12.5), C.tinta, FontWeight.SemiBold)) }
    else Texto(relojMs(ahora, z), letra(textoU(12.5), C.tinta, FontWeight.SemiBold), Modifier.en(120, 21))
    Column(Modifier.en(120, yc, 106).clearAndSetSemantics { contentDescription = "${q.frase}. ${when (c.cual) { Cual.Sol -> "El sol da ${c.cifra} kilovatios"; Cual.Luna, Cual.Bateria -> "${c.cifra} ${c.nota}"; else -> "" }}" }, Arrangement.Center, Alignment.CenterHorizontally) {
        if (c.cual == Cual.Oscuro) Icono(Iconos.SinLuz, C.fallaViva, 52.u)
        else { CifraUnidad(c.cifra, "", cifraU(if (c.cual == Cual.Bateria && c.cifra.length > 4) 27 else if (c.cifra.length > 5) 29 else if (c.cifra.length > 4) 32 else if (c.cifra.length > 3) 38 else if (c.cifra.length == 3 && c.cifra[1] != '.') 41 else 47), c.color); if (c.nota.isNotEmpty()) Texto(c.nota, letra(cifraU(13), c.color.copy(alpha = 0.78f), FontWeight.SemiBold)) }
    }
    val habla = corte || sinDatos || sit?.tono == "urgente" || sit?.tono == "aviso" || s == null
    if (habla) Column(Modifier.en(120, 185, 172).clickable(remember { MutableInteractionSource() }, null, enabled = !q.alertas.isNullOrEmpty(), onClick = avisos), Arrangement.spacedBy(2.u), Alignment.CenterHorizontally) {
        TextoJusto(if (sinDatos && q.falla != null) sinQue(q.falla) else q.frase, letra(textoU(14), if (corte || sit?.tono == "urgente") C.sobreFalla else C.tinta, FontWeight.SemiBold), lineas = 2)
        if (sinDatos && a.ms != null) Texto("Leído: ${horaODia(a.ms, ahora, z)}", letra(textoU(11.5), C.tinta2))
    } else Row(Modifier.en(120, 185, 190), Arrangement.spacedBy(14.u), Alignment.CenterVertically) {
        if (s.tieneBateria) Dato(if (sit?.bateria == "cargando") Iconos.Rayo else Iconos.Bateria, C.bateriaTrazo, pct(a.soc), "%")
        // De noche sin autonomía el centro ya es la casa: aquí va la calle, si la hay.
        if (c.cual != Cual.Luna || sit?.autonomiaMin != null) Dato(Iconos.Casa, C.casa, kw(a.casa, a.casaCasi), "kW") else if (s.tieneCalle) Dato(Iconos.Calle, C.calle, kw(a.calle), "kW")
    }
}
@Composable private fun Dato(i: ImageVector, color: Color, t: String, unidad: String) = Row(horizontalArrangement = Arrangement.spacedBy(4.u), verticalAlignment = Alignment.CenterVertically) { Icono(i, color, 18.u); CifraUnidad(t, unidad, cifraU(22), C.tinta, tenue = C.tinta2, parte = 0.52f) }
