package net.electsun.home.ui.pantallas

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.graphics.shapes.RoundedPolygon
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.ScreenScaffold
import net.electsun.home.Bloque
import net.electsun.home.datos.Alerta
import net.electsun.home.datos.Casa
import net.electsun.home.nucleo.*
import net.electsun.home.ui.*
import net.electsun.home.ui.graficas.Cual
import net.electsun.home.ui.graficas.colorNodo
import net.electsun.home.ui.graficas.desdePortada
import net.electsun.home.ui.graficas.tinteAstro

fun iconoAsunto(a: String): ImageVector = when (a) {
    "apagon" -> Iconos.SinLuz; "voltaje_calle", "suelto_de_calle" -> Iconos.Calle; "sin_conexion" -> Iconos.SinDatos; "bateria_baja", "bateria_sin_lectura" -> Iconos.Bateria
    "bateria_caliente", "inversor_caliente" -> Iconos.Termometro; "garantia", "contrato" -> Iconos.Documento; else -> Iconos.Alerta
}
/** Un icono sobre su forma: el estallido, solo para lo grave. */
@Composable fun Insignia(i: ImageVector, forma: RoundedPolygon, fondo: Color, tinta: Color, t: Dp, modifier: Modifier = Modifier) = Box(modifier.size(t).background(fondo, ConForma(forma)), Alignment.Center) { Icono(i, tinta, t * 0.52f) }
@Composable private fun DeAlerta(a: Alerta, t: Dp, modifier: Modifier = Modifier) = if (a.gravedad == "critica") Insignia(iconoAsunto(a.asunto), Formas.estallido, C.fallaCaja, C.falla, t, modifier) else Insignia(iconoAsunto(a.asunto), Formas.galleta4, C.solCaja, C.solTrazo, t, modifier)
fun porGravedad(l: List<Alerta>) = l.sortedWith(compareBy<Alerta> { when (it.gravedad) { "critica" -> 0; "aviso" -> 1; else -> 2 } }.thenByDescending { it.desde })

/** Lo que mandaba en la portada se rompe en el estallido del aviso. Solo se dibuja de camino; al llegar queda la insignia de verdad. */
@Composable private fun Estalla(cual: Cual) {
    val paso = LocalPaso.current; val s = LocalSitios.current; val sitio = remember(s) { s.de(Bloque.Urge, "insignia") }; val a = remember { Banda() }; val b = remember { Banda() }; val p = remember { Path() }
    Spacer(Modifier.fillMaxSize().drawWithCache { val u = size.minDimension / 240; val tinta = tinteAstro(cual, u); onDrawBehind {
        if (paso.t <= 0f || sitio[0].isNaN()) return@onDrawBehind; val k = paso.llega
        a.desdePortada(cual, s, u, 0f); b.astro(sitio[0], sitio[1], sitio[2] / 2, Contorno.circulo, Contornos.estallido, 1f, 0f, 0f); p.mezcla(a, b, k); /* Recién salida, deja ver debajo la cifra de la portada. */ drawPath(p, tinta, tramo(k, 0f, 0.06f)); drawPath(p, C.fallaCaja, tramo(k, 0.05f, 0.75f))
    } })
}
/** El aviso que más importa, con su hora y lo que lleva; o que no hay ninguno. [antes]: quién manda en la portada, si se vuelve su insignia. */
@Composable fun PaginaAvisos(q: Casa, antes: Cual? = null) = Esfera {
    val l = q.alertas; if (l == null) { Hueco(q, false, "", "/alertas"); return@Esfera }
    val ahora = LocalAhora.current
    if (l.isEmpty()) Column(Modifier.en(120, 118, 190).then(Modifier.hondo()), Arrangement.spacedBy(10.u), Alignment.CenterHorizontally) { Insignia(Iconos.Hecho, Formas.galleta12, C.bienCaja, C.bien, 92.u); Texto("Sin avisos", cifra(cifraU(24))) }
    else { val a = porGravedad(l).first()
        val paso = LocalPaso.current; val s = LocalSitios.current; val ancla = LocalAncla.current; val sitio = remember(s) { s.de(Bloque.Urge, "insignia") }; val fondo = Modifier.hondo()
        if (antes != null) Estalla(antes)
        Column(Modifier.en(120, 120, 186), Arrangement.spacedBy(5.u), Alignment.CenterHorizontally) {
            DeAlerta(a, 66.u, Modifier.onPlaced { c -> ancla.c?.takeIf { it.isAttached }?.localBoundingBoxOf(c, false)?.let { sitio[0] = it.center.x; sitio[1] = it.center.y; sitio[2] = it.width; sitio[3] = it.height } }.graphicsLayer { val t = paso.t; if (t > 0 && antes != null) alpha = tramo(1 - t, 0.8f, 0.97f) else if (t < 0 && paso.sale != null) alpha = 0f else if (t != 0f) { alpha = 1 - tramo(kotlin.math.abs(t), 0f, 0.5f); val e = 1 - 0.4f * kotlin.math.abs(t); scaleX = e; scaleY = e } }); TextoJusto(a.titulo, cifra(cifraU(21)).copy(lineHeight = 1.12f.em()), fondo, lineas = 2)
            msDe(a.desde)?.let { d -> Texto("${conHora(d, ahora, q.zona)},\n${lapso(d, null, ahora)}", letra(textoU(13), C.tinta2), fondo, lineas = 2) }
        }
        if (l.size > 1) Texto("y ${l.size - 1} más", letra(textoU(12.5), C.tinta2, FontWeight.SemiBold), Modifier.en(120, 212).then(fondo)) }
}
private fun Float.em() = androidx.compose.ui.unit.TextUnit(this, androidx.compose.ui.unit.TextUnitType.Em)

/** Todos los activos, enteros. */
@Composable fun AvisosDetalle(q: Casa) {
    val s = rememberTransformingLazyColumnState(); val l = porGravedad(q.alertas.orEmpty()); val ahora = LocalAhora.current
    ScreenScaffold(scrollState = s) { p ->
        TransformingLazyColumn(state = s, contentPadding = p, verticalArrangement = Arrangement.spacedBy(20.dp)) {
            items(l, key = { it.id }) { a ->
                Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp), Arrangement.spacedBy(6.dp), Alignment.CenterHorizontally) {
                    DeAlerta(a, 46.dp); Texto(a.titulo, cifra(18.sp).copy(lineHeight = 1.15f.em()), lineas = 4)
                    msDe(a.desde)?.let { Texto(cuandoAviso(it, msDe(a.hasta), ahora, q.zona), letra(13.sp, if (a.gravedad == "critica") C.falla else C.solTrazo, FontWeight.SemiBold), lineas = 3) }
                    if (a.detalle.isNotBlank()) Texto(a.detalle, letra(14.sp, C.tinta2), lineas = 12); a.tecnico?.let { Texto(it, letra(12.sp, C.tinta2), lineas = 6) }
                }
            }
        }
    }
}

/** Todo lo del inversor, una cosa por renglón: primero lo que pasa por él, y después lo que mide. */
@Composable fun InversorDetalle(q: Casa) {
    val s = rememberTransformingLazyColumnState(); val a = q.ahora; val v = inversorDe(q.lectura, q.sistema, a.vieja); val t = trabajoDe(a, q.sistema, v.estado); fun n(k: String) = if (a.vieja) null else q.lectura?.numero(k)
    class Renglon(val icono: ImageVector, val que: String, val valor: String?, val tinta: Color = C.tinta)
    val filas = buildList {
        // Cuánto va de cada sitio a cada otro no se mide: se reparte.
        for (x in listOf(Nodo.Sol, Nodo.Bateria, Nodo.Calle)) t.de(x).let { if (it > 0) add(Renglon(iconoNodo(x), if (x == Nodo.Sol) "Entra del sol" else "Entra de la ${nombreNodo(x)}", "${kw(it, t.casi)} kW", colorNodo(x))) }
        for (x in listOf(Nodo.Casa, Nodo.Bateria, Nodo.Calle)) t.a(x).let { if (it > 0) add(Renglon(iconoNodo(x), "Sale a la ${nombreNodo(x)}", "${kw(it, true)} kW", colorNodo(x))) }
        val tope = q.sistema?.potenciaInversorKw?.let { "${numero(it, if (it % 1 == 0.0) 0 else 1)} kW" }; if (tope != null) add(if (t.parte != null) Renglon(Iconos.Rayo, "de sus $tope", "${if (t.casi) "≈" else ""}${parte(t.parte)} %") else Renglon(Iconos.Inversor, "Tamaño", tope))
        add(Renglon(Iconos.Termometro, "Temperatura", v.grados?.let { "${numero(it, 0)} °C" })); n("inversor.disipador.temperatura")?.let { add(Renglon(Iconos.Termometro, "Disipador", "${numero(it, 0)} °C")) }
        add(Renglon(Iconos.Calle, "Tensión", v.voltios?.let { "${numero(it, 0)} V" })); add(Renglon(Iconos.Reloj, "Frecuencia", v.hz?.let { "${numero(it, 2)} Hz" })); v.horas?.let { add(Renglon(Iconos.Calendario, "En marcha", "${numero(it, 0)} h")) }
    }
    ScreenScaffold(scrollState = s) { p ->
        TransformingLazyColumn(state = s, contentPadding = p, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            item { Texto(v.modelo ?: "Inversor", letra(14.sp, C.tinta2, FontWeight.SemiBold), Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 6.dp), 2) }
            items(filas.size) { i -> val f = filas[i]
                Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 5.dp), Arrangement.spacedBy(9.dp), Alignment.CenterVertically) { Insignia(f.icono, Formas.cuadrado, C.celda, f.tinta, 36.dp); Column { Texto(f.valor ?: NADA, cifra(19.sp), centro = false); Texto(f.que, letra(12.5.sp, C.tinta2), centro = false) } } }
        }
    }
}
