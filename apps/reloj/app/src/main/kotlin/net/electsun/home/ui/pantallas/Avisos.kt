package net.electsun.home.ui.pantallas

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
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
import net.electsun.home.datos.Alerta
import net.electsun.home.datos.Casa
import net.electsun.home.nucleo.*
import net.electsun.home.ui.*

fun iconoAsunto(a: String): ImageVector = when (a) {
    "apagon" -> Iconos.SinLuz; "voltaje_calle", "suelto_de_calle" -> Iconos.Calle; "sin_conexion" -> Iconos.SinDatos; "bateria_baja", "bateria_sin_lectura" -> Iconos.Bateria
    "bateria_caliente", "inversor_caliente" -> Iconos.Termometro; "garantia", "contrato" -> Iconos.Documento; else -> Iconos.Alerta
}
/** Un icono sobre su forma: el estallido, solo para lo grave. */
@Composable fun Insignia(i: ImageVector, forma: RoundedPolygon, fondo: Color, tinta: Color, t: Dp, modifier: Modifier = Modifier) = Box(modifier.size(t).background(fondo, ConForma(forma)), Alignment.Center) { Icono(i, tinta, t * 0.52f) }
@Composable private fun DeAlerta(a: Alerta, t: Dp) = if (a.gravedad == "critica") Insignia(iconoAsunto(a.asunto), Formas.estallido, C.fallaCaja, C.falla, t) else Insignia(iconoAsunto(a.asunto), Formas.galleta4, C.solCaja, C.solTrazo, t)
fun porGravedad(l: List<Alerta>) = l.sortedWith(compareBy<Alerta> { when (it.gravedad) { "critica" -> 0; "aviso" -> 1; else -> 2 } }.thenByDescending { it.desde })

/** El aviso que más importa, con su hora y lo que lleva; o que no hay ninguno. */
@Composable fun PaginaAvisos(q: Casa) = Esfera {
    val l = q.alertas; if (l == null) { Hueco(q, false, "", "/alertas"); return@Esfera }
    val ahora = LocalAhora.current
    if (l.isEmpty()) Column(Modifier.en(120, 118, 190), Arrangement.spacedBy(10.u), Alignment.CenterHorizontally) { Insignia(Iconos.Hecho, Formas.galleta12, C.bienCaja, C.bien, 92.u); Texto("Sin avisos", cifra(cifraU(24))) }
    else { val a = porGravedad(l).first()
        Column(Modifier.en(120, 120, 186), Arrangement.spacedBy(5.u), Alignment.CenterHorizontally) {
            DeAlerta(a, 66.u); TextoJusto(a.titulo, cifra(cifraU(21)).copy(lineHeight = 1.12f.em()), lineas = 2)
            msDe(a.desde)?.let { d -> Texto("${conHora(d, ahora, q.zona)},\n${lapso(d, null, ahora)}", letra(textoU(13), C.tinta2), lineas = 2) }
        }
        if (l.size > 1) Texto("y ${l.size - 1} más", letra(textoU(12.5), C.tinta2, FontWeight.SemiBold), Modifier.en(120, 212)) }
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

/** Lo que mide el inversor, una cosa por renglón. */
@Composable fun InversorDetalle(q: Casa) {
    val s = rememberTransformingLazyColumnState(); val a = q.ahora; val v = inversorDe(q.lectura, q.sistema, a.vieja); fun n(k: String) = if (a.vieja) null else q.lectura?.numero(k)
    val filas = buildList {
        add(Triple(Iconos.Termometro, "Temperatura", v.grados?.let { "${numero(it, 0)} °C" })); n("inversor.disipador.temperatura")?.let { add(Triple(Iconos.Termometro, "Disipador", "${numero(it, 0)} °C")) }
        add(Triple(Iconos.Rayo, "Entrega", v.w?.let { "${kw(it)} kW" })); q.sistema?.potenciaInversorKw?.let { add(Triple(Iconos.Inversor, "Tamaño", "${numero(it, if (it % 1 == 0.0) 0 else 1)} kW")) }
        add(Triple(Iconos.Calle, "Tensión", v.voltios?.let { "${numero(it, 0)} V" })); add(Triple(Iconos.Reloj, "Frecuencia", v.hz?.let { "${numero(it, 2)} Hz" })); v.horas?.let { add(Triple(Iconos.Calendario, "En marcha", "${numero(it, 0)} h")) }
    }
    ScreenScaffold(scrollState = s) { p ->
        TransformingLazyColumn(state = s, contentPadding = p, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            item { Texto(v.modelo ?: "Inversor", letra(14.sp, C.tinta2, FontWeight.SemiBold), Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 6.dp), 2) }
            items(filas.size) { i -> val (ic, t, x) = filas[i]
                Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 5.dp), Arrangement.spacedBy(9.dp), Alignment.CenterVertically) { Insignia(ic, Formas.cuadrado, C.celda, C.tinta, 36.dp); Column { Texto(x ?: NADA, cifra(19.sp), centro = false); Texto(t, letra(12.5.sp, C.tinta2), centro = false) } } }
        }
    }
}
