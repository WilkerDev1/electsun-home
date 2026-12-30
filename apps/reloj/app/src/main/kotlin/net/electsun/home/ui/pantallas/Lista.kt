package net.electsun.home.ui.pantallas

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight
import androidx.compose.ui.graphics.graphicsLayer
import net.electsun.home.datos.Falla
import net.electsun.home.nucleo.*
import net.electsun.home.ui.*

private val ESTADOS = listOf("falla" to C.fallaViva, "aviso" to C.sol, "sin_conexion" to C.calle, "sin_datos" to C.celda4, "bien" to C.bien)
private fun formaDe(e: String) = when (e) { "falla" -> Formas.estallido; "aviso" -> Formas.pentagono; "sin_conexion", "sin_datos" -> Formas.circulo; else -> Formas.galleta12 }

/** Los sistemas: lo que pide ojo, primero. Con cientos, se busca por voz o escribiendo. */
@Composable fun Lista(filas: List<Fila>?, mio: String?, texto: String, falla: Falla?, ahora: Long, buscar: () -> Unit, borrar: () -> Unit, abrir: (String) -> Unit, menu: (() -> Unit)?) {
    if (filas == null) { Esfera { Carga(Modifier.en(120, 120)) }; return }
    if (filas.isEmpty()) { Esfera { Column(Modifier.en(120, 112, 180), Arrangement.spacedBy(9.u), Alignment.CenterHorizontally) { Insignia(Iconos.Casa, Formas.pentagono, C.celda, C.tinta2, 78.u); Texto("Aún no hay sistemas en tu cuenta", letra(textoU(15), C.tinta, FontWeight.SemiBold), lineas = 2) }; if (menu != null) Pildora("Cuenta", Modifier.en(120, 200), menu) }; return }
    val s = rememberTransformingLazyColumnState(); val spec = rememberTransformationSpec()
    val ve = remember(filas, mio, texto) { ordena(busca(filas, texto), mio) }; val cuenta = remember(filas) { filas.groupingBy { it.estado }.eachCount() }
    ScreenScaffold(scrollState = s) { p ->
        TransformingLazyColumn(state = s, contentPadding = p, verticalArrangement = Arrangement.spacedBy(4.dp), rotaryScrollableBehavior = giroDeLista(s)) {
            item(key = "cabeza") { Column(Modifier.fillMaxWidth().padding(bottom = 4.dp), Arrangement.spacedBy(7.dp), Alignment.CenterHorizontally) {
                CifraUnidad(numero(ve.size.toDouble(), 0), if (texto.isNotBlank()) "de ${filas.size}" else if (ve.size == 1) "sistema" else "sistemas", 32.sp, C.tinta, tenue = C.tinta2, parte = 0.45f, rueda = false)
                Tira(cuenta, Modifier.width(128.dp).height(9.dp))
                Row(Modifier.clip(RoundedCornerShape(24.dp)).background(C.celda).clickable(role = Role.Button, onClick = if (texto.isBlank()) buscar else borrar).heightIn(min = 48.dp).padding(horizontal = 18.dp), Arrangement.spacedBy(7.dp), Alignment.CenterVertically) { Icono(if (texto.isBlank()) Iconos.Buscar else Iconos.Cerrar, C.primario, 19.dp); Texto(texto.ifBlank { "Buscar" }, letra(15.sp, C.tinta, FontWeight.SemiBold), Modifier.sizeIn(maxWidth = 120.dp)) }
                if (falla != null) Texto("${sinQue(falla)}. Lo último guardado", letra(12.sp, C.tinta2), lineas = 2)
            } }
            items(ve, key = { it.id }) { f -> Renglon(f, f.id == mio, ahora, Modifier.fillMaxWidth().transformedHeight(this, spec).graphicsLayer { with(spec) { applyContainerTransformation(scrollProgress) } }) { abrir(f.id) } }
            if (ve.isEmpty()) item(key = "nada") { Texto("Nada con «$texto»", letra(14.sp, C.tinta2), Modifier.fillMaxWidth().padding(20.dp), 2) }
            if (menu != null) item(key = "cuenta") { Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).clickable(role = Role.Button, onClick = menu).heightIn(min = 48.dp), Arrangement.Center, Alignment.CenterVertically) { Texto("Cuenta", letra(14.sp, C.tinta2, FontWeight.SemiBold)) } }
        }
    }
}
/** Cuántos hay de cada: la barra entera son todos. */
@Composable private fun Tira(n: Map<String, Int>, modifier: Modifier) = Spacer(modifier.semantics { contentDescription = "${n["falla"] ?: 0} con falla, ${n["aviso"] ?: 0} con aviso, ${n["sin_conexion"] ?: 0} sin conexión, ${n["bien"] ?: 0} bien" }.drawWithCache {
    val hay = ESTADOS.filter { (n[it.first] ?: 0) > 0 }; val junta = 2.dp.toPx(); val total = hay.sumOf { n[it.first]!! }.coerceAtLeast(1); val minimo = size.height; val libre = size.width - junta * (hay.size - 1) - minimo * hay.size
    onDrawBehind { var x = 0f; for ((e, c) in hay) { val w = minimo + libre * n[e]!! / total; drawRoundRect(c, Offset(x, 0f), Size(w, size.height), CornerRadius(size.height / 2)); x += w + junta } }
})
@Composable private fun Renglon(f: Fila, mio: Boolean, ahora: Long, modifier: Modifier, toca: () -> Unit) {
    val mal = f.estado != "bien"; val color = ESTADOS.first { it.first == f.estado || it.first == "bien" }.second; val callado = f.estado == "sin_conexion" || f.estado == "sin_datos"
    val abajo = if (callado && f.ultima != null) "Leído: ${horaODia(f.ultima, ahora, ZONA)}" else if (mal) f.dice else f.lugar
    val cifras = if (mal) emptyList() else vistazo(f); val conSol = (f.solW ?: 0.0) > RUIDO_W
    Row(modifier.clip(RoundedCornerShape(26.dp)).background(if (f.estado == "falla") Color(0xFF2B0F0C) else C.celda2).clickable(role = Role.Button, onClick = toca).heightIn(min = 56.dp).padding(start = 11.dp, end = 13.dp, top = 7.dp, bottom = 7.dp), Arrangement.spacedBy(9.dp), Alignment.CenterVertically) {
        Box(Modifier.size(24.dp).background(if (f.estado == "sin_datos") C.calle else color, ConForma(formaDe(f.estado))), Alignment.Center) { if (mio) Icono(Iconos.Chincheta, C.negro, 14.dp) }
        Column(Modifier.weight(1f)) {
            Texto(f.nombre, letra(15.sp, C.tinta, FontWeight.SemiBold), centro = false)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                if (cifras.isEmpty()) Texto(abajo, letra(12.5.sp, if (f.estado == "falla") C.falla else C.tinta2), Modifier.weight(1f), if (mal && !callado) 2 else 1, false)
                else Row(Modifier.weight(1f), Arrangement.spacedBy(7.dp), Alignment.CenterVertically) { for (c in cifras) DeRenglon(c, f.bateria == "en_uso") }
                // De noche el sitio es para las cifras: el día ya pasado solo sale si sobra.
                if (!mal && f.chispa.size > 4 && (conSol || cifras.count { it.cifra.isNotEmpty() } < 2)) Chispa(f.chispa, Modifier.width(if (cifras.size > 1) 30.dp else 46.dp).height(16.dp))
            }
        }
    }
}
@Composable private fun DeRenglon(c: Cifra, usa: Boolean) = Row(Modifier.clearAndSetSemantics { contentDescription = when (c.que) { Que.Sol -> "Sol"; Que.Casa -> "Casa"; Que.Calle -> "Con la calle"; Que.Bateria -> "Batería"; Que.Cargando -> "Batería cargando" } + if (c.cifra.isEmpty()) "" else " ${c.cifra} ${c.unidad}" }, Arrangement.spacedBy(2.dp), Alignment.CenterVertically) {
    val (i, t) = when (c.que) { Que.Sol -> Iconos.Sol to C.sol; Que.Casa -> Iconos.Casa to C.casa; Que.Calle -> Iconos.Calle to C.calle; Que.Cargando -> Iconos.Rayo to C.bateriaTrazo; Que.Bateria -> Iconos.Bateria to if (usa) C.bateriaTrazo else C.tinta2 }
    Icono(i, t, 12.dp); if (c.cifra.isNotEmpty()) CifraUnidad(c.cifra, c.unidad, 13.5.sp, C.tinta, tenue = C.tinta2, parte = 0.74f, rueda = false)
}
/** Sus últimas 24 horas de sol. */
@Composable fun Chispa(v: List<Double?>, modifier: Modifier) = Spacer(modifier.drawWithCache {
    val g = 1.8.dp.toPx(); val tope = v.maxOf { it ?: 0.0 }.coerceAtLeast(100.0); val p = Path(); var sigue = false
    v.forEachIndexed { i, q -> if (q == null) sigue = false else { val x = g / 2 + (size.width - g) * i / (v.size - 1); val y = (size.height - g / 2 - (size.height - g) * q / tope).toFloat(); if (sigue) p.lineTo(x, y) else p.moveTo(x, y); sigue = true } }
    onDrawBehind { drawPath(p, C.sol, style = Stroke(g, cap = StrokeCap.Round, join = StrokeJoin.Round)) }
})
