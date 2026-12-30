package net.electsun.home.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

private class Trazos(val b: ImageVector.Builder) {
    private val c = SolidColor(Color.White)
    /** Mancha al 26 %. */ fun m(d: String) { b.addPath(addPathNodes(d), fill = c, fillAlpha = 0.26f) }
    /** Relleno entero. */ fun f(d: String) { b.addPath(addPathNodes(d), fill = c) }
    /** Trazo. */ fun t(d: String, w: Float = 1.9f) { b.addPath(addPathNodes(d), stroke = c, strokeLineWidth = w, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round) }
}
private fun icono(n: String, f: Trazos.() -> Unit) = ImageVector.Builder(n, 24.dp, 24.dp, 24f, 24f).also { Trazos(it).f() }.build()

/** Los iconos propios de Electsun Home (`apps/web/src/iconos.tsx`): trazo de 1,9 y una mancha del mismo color. */
object Iconos {
    val Calle = icono("Calle") { t("M12 3v18M8.500 21h7M5 7.500h14M7 11.500h10"); t("M6.500 5.500v2m11-2v2M8.500 9.700v1.800m7-1.800v1.800"); t("M2 9.500c1.500 1 2.500 1 3-.5M22 9.500c-1.500 1-2.500 1-3-.500") }
    val SinLuz = icono("SinLuz") { m("M9 4v4M15 4v4M7 8h10v3a5 5 0 0 1-10 0Z"); t("M9 4v4m6-4v4M7 8h10v3a5 5 0 0 1-8.300 3.700M12 16v2.500a2 2 0 0 0 2 2h1M3.500 3.500l17 17") }
    val Rayo = icono("Rayo") { m("M13 3 5.500 13.500H11L10 21l8-11h-5.700Z"); t("M13 3 5.500 13.500H11L10 21l8-11h-5.700Z") }
    val Sol = icono("Sol") { f("M7.8 12a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0 -8.4 0Z"); t("M12 2.800v1.700m0 15v1.700M2.800 12h1.700m15 0h1.700M5.500 5.500l1.200 1.200m10.600 10.600 1.200 1.200m0-13-1.200 1.200M6.700 17.300l-1.200 1.200") }
    val Casa = icono("Casa") { m("M4.500 11 12 4.500 19.500 11v7a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2Z"); t("M3 12.200 12 4.300l9 7.900M5.500 10.500V18a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-7.500"); t("M10 20v-4a2 2 0 0 1 4 0v4") }
    val Bateria = icono("Bateria") { t("M9.5 5h5a3.5 3.5 0 0 1 3.5 3.5v9a3.5 3.5 0 0 1 -3.5 3.5h-5a3.5 3.5 0 0 1 -3.5 -3.5v-9a3.5 3.5 0 0 1 3.5 -3.5Z"); t("M10 2.800h4"); f("M9.9 12h4.2a1.6 1.6 0 0 1 1.6 1.6v3.5a1.6 1.6 0 0 1 -1.6 1.6h-4.2a1.6 1.6 0 0 1 -1.6 -1.6v-3.5a1.6 1.6 0 0 1 1.6 -1.6Z"); m("M9.5 7.5h5a1.2 1.2 0 0 1 1.2 1.2v0.8a1.2 1.2 0 0 1 -1.2 1.2h-5a1.2 1.2 0 0 1 -1.2 -1.2v-0.8a1.2 1.2 0 0 1 1.2 -1.2Z") }
    val Buscar = icono("Buscar") { m("M4.5 10.8a6.3 6.3 0 1 0 12.6 0a6.3 6.3 0 1 0 -12.6 0Z"); t("M4.5 10.8a6.3 6.3 0 1 0 12.6 0a6.3 6.3 0 1 0 -12.6 0Z"); t("m15.600 15.600 4.400 4.400") }
    val Chincheta = icono("Chincheta") { m("M9 3.500h6l-.700 6 3.200 3.500v1.500h-11V13l3.200-3.500Z"); t("M9 3.500h6l-.700 6 3.200 3.500v1.500h-11V13l3.200-3.500ZM12 14.500v6") }
    val Salir = icono("Salir") { t("M14 4.500H8A2.500 2.500 0 0 0 5.500 7v10A2.500 2.500 0 0 0 8 19.500h6M11 12h9.500M17 8.500l3.500 3.500-3.500 3.500") }
    val Alerta = icono("Alerta") { m("M10.200 5 3.500 17a2.100 2.100 0 0 0 1.800 3h13.400a2.100 2.100 0 0 0 1.800-3L13.800 5a2.100 2.100 0 0 0-3.600 0Z"); t("M10.200 5 3.500 17a2.100 2.100 0 0 0 1.800 3h13.400a2.100 2.100 0 0 0 1.800-3L13.800 5a2.100 2.100 0 0 0-3.600 0ZM12 9.500V13m0 3.300h.01") }
    val Reloj = icono("Reloj") { m("M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0Z"); t("M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0Z"); t("M12 7.500V12l3 2") }
    val Sube = icono("Sube") { t("M12 19V5.500M6.500 11 12 5.500l5.500 5.500") }
    val Baja = icono("Baja") { t("M12 5v13.500M6.500 13l5.500 5.500 5.500-5.500") }
    val Atras = icono("Atras") { t("M14.500 6 8.500 12l6 6") }
    val Adelante = icono("Adelante") { t("M9.500 6l6 6-6 6") }
    val Hecho = icono("Hecho") { t("m5 12.800 4.600 4.700L19 7.500") }
    val SinDatos = icono("SinDatos") { t("M7 18.500a4 4 0 0 1-.5-8 5.500 5.500 0 0 1 1-2.500M11 5.700a5.500 5.500 0 0 1 6.200 3.800 4.500 4.500 0 0 1 2.600 6.500M3.500 3.500l17 17M10.500 18.500H13") }
    val Calendario = icono("Calendario") { t("M7.5 5.5h9a3.5 3.5 0 0 1 3.5 3.5v8a3.5 3.5 0 0 1 -3.5 3.5h-9a3.5 3.5 0 0 1 -3.5 -3.5v-8a3.5 3.5 0 0 1 3.5 -3.5Z"); m("M4 9.500A4 4 0 0 1 8 5.500h8a4 4 0 0 1 4 4v1H4Z"); t("M4 10.500h16M8.500 3.500v4m7-4v4"); f("M7.7 15a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0Z") }
    val Inversor = icono("Inversor") { m("M8 3h8a3.5 3.5 0 0 1 3.5 3.5v7.5a3.5 3.5 0 0 1 -3.5 3.5h-8a3.5 3.5 0 0 1 -3.5 -3.5v-7.5a3.5 3.5 0 0 1 3.5 -3.5Z"); t("M8 3h8a3.5 3.5 0 0 1 3.5 3.5v7.5a3.5 3.5 0 0 1 -3.5 3.5h-8a3.5 3.5 0 0 1 -3.5 -3.5v-7.5a3.5 3.5 0 0 1 3.5 -3.5Z"); t("M8.300 10.300c1-2.700 2.700-2.700 3.700 0s2.700 2.700 3.700 0"); t("M8.500 17.500V21m3.500-3.500V20m3.500-2.500V21") }
    val Termometro = icono("Termometro") { t("M10 14V5.500a2.500 2.500 0 0 1 5 0V14a4.200 4.200 0 1 1-5 0Z"); f("M10.5 17.3a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z"); t("M12.500 15.500V9") }
    val Equipos = icono("Equipos") { m("M5.5 4h3.5a2 2 0 0 1 2 2v5a2 2 0 0 1 -2 2h-3.5a2 2 0 0 1 -2 -2v-5a2 2 0 0 1 2 -2Z"); t("M5.5 4h3.5a2 2 0 0 1 2 2v5a2 2 0 0 1 -2 2h-3.5a2 2 0 0 1 -2 -2v-5a2 2 0 0 1 2 -2Z"); t("M7.200 13v3.500h6.300"); t("M15.5 11h3a2 2 0 0 1 2 2v5.5a2 2 0 0 1 -2 2h-3a2 2 0 0 1 -2 -2v-5.5a2 2 0 0 1 2 -2Z"); t("M16 14h2m-2 3h2M14.500 7h5.500") }
    val Cerrar = icono("Cerrar") { t("m6.500 6.500 11 11m0-11-11 11") }
    val Documento = icono("Documento") { m("M7 3.500h6.500L18.500 8v10a2.500 2.500 0 0 1-2.500 2.500H8A2.500 2.500 0 0 1 5.500 18V6A2.500 2.500 0 0 1 7 3.500Z"); t("M13.500 3.500H8A2.500 2.500 0 0 0 5.500 6v12A2.500 2.500 0 0 0 8 20.500h8a2.500 2.500 0 0 0 2.500-2.500V8.500ZM13.500 3.500v5h5M9 13h6m-6 3.500h4") }
}
