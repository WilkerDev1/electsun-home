package net.electsun.home.ui.pantallas

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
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
import net.electsun.home.ui.graficas.*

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

/** A qué pieza del flujo va lo que manda en el centro: la que dice esa misma cifra. */
fun nodoDe(c: Centro, q: Casa): Nodo? = when (c.cual) { Cual.Sol -> Nodo.Sol; Cual.Bateria -> Nodo.Bateria; Cual.Luna -> if (q.sistema?.situacion?.autonomiaMin != null) Nodo.Bateria else Nodo.Casa; else -> null }
/** Lo que cambia de golpe con el estado se releva: lo viejo se encoge y lo nuevo llega con su muelle. */
@Composable private fun <T> Relevo(que: T, clave: (T) -> Any?, contenido: @Composable (T) -> Unit) {
    if (LocalQuieto.current) { contenido(que); return }
    AnimatedContent(que, transitionSpec = { (fadeIn(Muelle.lento()) + scaleIn(Muelle.normal(), 0.7f)) togetherWith (fadeOut(Muelle.efecto()) + scaleOut(Muelle.efecto(), 0.8f)) using null }, contentAlignment = Alignment.Center, contentKey = clave, label = "relevo") { contenido(it) }
}

/** La portada: el sol o la luna, y casi nada más. La frase sale solo cuando hay algo que decir. */
@Composable fun Inicio(q: Casa, seVe: Boolean, avisos: () -> Unit) = Esfera {
    val ahora = LocalAhora.current; val s = q.sistema; val sit = s?.situacion; val a = q.ahora; val z = q.zona
    val altura = alturaSol(ahora, s?.latitud ?: LATITUD, s?.longitud ?: LONGITUD); val c = centroDe(q, altura); val corte = sit?.calle == "sin_luz"; val sinDatos = c.cual == Cual.Mudo
    // Sin datos hay más que decir debajo: el círculo se aparta.
    val yc = if (sinDatos) 90f else ASTRO_Y; val es = LocalEstreno.current; val fondo = Modifier.hondo()
    // Al abrir en frío el fondo es del arranque, que ya está amaneciendo: aquí solo se añaden las cifras cuando el astro casi ha llegado.
    val listo by remember(es) { derivedStateOf { es == null || es.k.value > 0.4f } }; val nace = remember { booleanArrayOf(es != null) }
    if (es != null) { if (s?.tieneBateria != false && listo) ArcoBateria(a.soc, s?.reservaPct, nace = { tramo(es.k.value, 0.4f, 1f) }); Arranque(es, s?.tieneBateria != false); if (s == null || !listo) return@Esfera }
    else Cielo(altura.toFloat(), if (corte) Animo.Apagon else if (sinDatos) Animo.Mudo else Animo.Cielo)
    if (s == null && q.falla == null && q.perdidas.isEmpty()) { Carga(Modifier.en(120, 120)); return@Esfera }
    if (es == null) {
        if (s?.tieneBateria != false) ArcoBateria(a.soc, s?.reservaPct, cargando = sit?.bateria == "cargando", viaja = nodoDe(c, q) != Nodo.Bateria)
        Astro(c.cual, ((a.sol ?: 0.0) / q.topeSolW).toFloat(), remember(ahora / 3_600_000) { luna(ahora) }, ASTRO_X, yc, if (sinDatos) 47f else ASTRO_R, seVe, Modifier.lienzo(), LocalNacido.current)
    }

    // Sin red, arriba va la hora de lo que se ve, no la de ahora.
    if (q.falla != null && a.ms != null && !sinDatos) Row(Modifier.en(120, 21, 130).then(fondo), Arrangement.spacedBy(4.u), Alignment.CenterVertically) { Icono(Iconos.SinDatos, C.tinta, 15.u); Texto(horaODia(a.ms, ahora, z), letra(textoU(12.5), C.tinta, FontWeight.SemiBold)) }
    else Texto(relojMs(ahora, z), letra(textoU(12.5), C.tinta, FontWeight.SemiBold), Modifier.en(120, 21).then(fondo))
    Column(Modifier.en(120, yc, 106).clearAndSetSemantics { contentDescription = "${q.frase}. ${when (c.cual) { Cual.Sol -> "El sol da ${c.cifra} kilovatios"; Cual.Luna, Cual.Bateria -> "${c.cifra} ${c.nota}"; else -> "" }}" }, Arrangement.Center, Alignment.CenterHorizontally) {
        // Si sigue siendo un tiempo, la cifra no se releva: rueda de lo que aguantaba a lo que aguanta ahora.
        Relevo(c, { if (it.nota.startsWith("≈")) "tiempo" else it.cual }) { c -> LaunchedEffect(Unit) { nace[0] = false }; Column(horizontalAlignment = Alignment.CenterHorizontally) {
        if (c.cual == Cual.Oscuro) Icono(Iconos.SinLuz, C.fallaViva, 52.u, fondo)
        else { CifraUnidad(c.cifra, "", cifraU(if (c.cual == Cual.Bateria && c.cifra.length > 4) 27 else if (c.cifra.length > 5) 29 else if (c.cifra.length > 4) 32 else if (c.cifra.length > 3) 38 else if (c.cifra.length == 3 && c.cifra[1] != '.') 41 else 47), c.color, sola = Modifier.viaja(if (c.cual == Cual.Sol || c.nota == "kW en casa") nodoDe(c, q)!!.name else "centro", true), deCero = nace[0]); if (c.nota.isNotEmpty()) Texto(c.nota, letra(cifraU(13), c.color.copy(alpha = 0.78f), FontWeight.SemiBold), fondo) }
        } }
    }
    val habla = corte || sinDatos || sit?.tono == "urgente" || sit?.tono == "aviso" || s == null
    Box(Modifier.en(120, 185, 200)) { Relevo(habla, { it }) { habla -> if (habla) Column(Modifier.widthIn(max = 172.u).then(fondo).clickable(remember { MutableInteractionSource() }, null, enabled = !q.alertas.isNullOrEmpty(), onClick = avisos), Arrangement.spacedBy(2.u), Alignment.CenterHorizontally) {
        TextoJusto(if (sinDatos && q.falla != null) sinQue(q.falla) else q.frase, letra(textoU(14), if (corte || sit?.tono == "urgente") C.sobreFalla else C.tinta, FontWeight.SemiBold), lineas = 2)
        if (sinDatos && a.ms != null) Texto("Leído: ${horaODia(a.ms, ahora, z)}", letra(textoU(11.5), C.tinta2))
    } else Row(Modifier.widthIn(max = 190.u), Arrangement.spacedBy(14.u), Alignment.CenterVertically) {
        if (s?.tieneBateria != false) Dato(Nodo.Bateria, if (sit?.bateria == "cargando") Iconos.Rayo else Iconos.Bateria, C.bateriaTrazo, pct(a.soc), "%")
        // De noche sin autonomía el centro ya es la casa: aquí va la calle, si la hay.
        if (c.cual != Cual.Luna || sit?.autonomiaMin != null) Dato(Nodo.Casa, Iconos.Casa, C.casa, kw(a.casa, a.casaCasi), "kW") else if (s?.tieneCalle != false) Dato(Nodo.Calle, Iconos.Calle, C.calle, kw(a.calle), "kW")
    } } }
}
/** Un dato del pie. Su cifra viaja a la pieza del flujo que dice lo mismo. */
@Composable private fun Dato(n: Nodo, i: ImageVector, color: Color, t: String, unidad: String) = Row(horizontalArrangement = Arrangement.spacedBy(4.u), verticalAlignment = Alignment.CenterVertically) { Relevo(i, { it.name }) { Icono(it, color, 18.u, Modifier.hondo()) }; CifraUnidad(t, unidad, cifraU(22), C.tinta, tenue = C.tinta2, parte = 0.52f, sola = Modifier.viaja(n.name), resto = Modifier.hondo()) }
