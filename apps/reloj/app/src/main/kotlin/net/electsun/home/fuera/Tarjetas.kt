package net.electsun.home.fuera

import androidx.annotation.DrawableRes
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ColorBuilders.argb
import androidx.wear.protolayout.DimensionBuilders.degrees
import androidx.wear.protolayout.DimensionBuilders.dp
import androidx.wear.protolayout.DimensionBuilders.expand
import androidx.wear.protolayout.DimensionBuilders.sp
import androidx.wear.protolayout.LayoutElementBuilders as L
import androidx.wear.protolayout.ModifiersBuilders as M
import androidx.wear.protolayout.TimelineBuilders.Timeline
import androidx.wear.protolayout.material3.ColorScheme
import androidx.wear.protolayout.material3.MaterialScope
import androidx.wear.protolayout.material3.Typography
import androidx.wear.protolayout.material3.text
import androidx.wear.protolayout.types.argb as tono
import androidx.wear.protolayout.types.layoutString
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.material3.materialScope
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders.Tile
import androidx.wear.tiles.TileService
import androidx.concurrent.futures.CallbackToFutureAdapter
import androidx.concurrent.futures.SuspendToFutureAdapter
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.Dispatchers
import net.electsun.home.BuildConfig
import net.electsun.home.Principal
import net.electsun.home.R
import net.electsun.home.datos.Casa
import net.electsun.home.nucleo.*
import net.electsun.home.ui.C
import net.electsun.home.ui.graficas.Cual
import net.electsun.home.ui.pantallas.centroDe

private val colores = ColorScheme(primary = C.primario.toArgb().tono, onPrimary = C.sobrePrimario.toArgb().tono, onSurface = C.tinta.toArgb().tono, onSurfaceVariant = C.tinta2.toArgb().tono, background = C.negro.toArgb().tono)

/** Lo común: la esfera entera abre la app y se pone al día cada 15 min. */
abstract class Tarjeta(private val semana: Boolean) : TileService() {
    override fun onTileRequest(p: RequestBuilders.TileRequest): ListenableFuture<Tile> = SuspendToFutureAdapter.launchFuture(Dispatchers.Default) {
        val q = Fuera.lee(this@Tarjeta, semana)
        val l = materialScope(this@Tarjeta, p.deviceConfiguration, allowDynamicTheme = false, defaultColorScheme = colores) { if (q == null) abreme() else dibuja(q) }
        Tile.Builder().setResourcesVersion(VERSION).setFreshnessIntervalMillis(Fuera.CADA_MS).setTileTimeline(Timeline.fromLayoutElement(l)).build()
    }
    // Fijas y declaradas aquí: el registro automático de imágenes se pierde en los relojes que piden los recursos aparte.
    override fun onTileResourcesRequest(p: RequestBuilders.ResourcesRequest): ListenableFuture<ResourceBuilders.Resources> = CallbackToFutureAdapter.getFuture { c ->
        c.set(ResourceBuilders.Resources.Builder().setVersion(p.version).apply { for (i in DIBUJOS) addIdToImageMapping("$i", ResourceBuilders.ImageResource.Builder().setAndroidResourceByResId(ResourceBuilders.AndroidImageResourceByResId.Builder().setResourceId(i).build()).build()) }.build())
    }
    abstract fun MaterialScope.dibuja(q: Casa): L.LayoutElement
    private fun MaterialScope.abreme() = esfera("Electsun. Toca para abrir la app") { addContent(columna { addContent(imagen(R.drawable.simbolo, 52f)); addContent(aire(10f)); addContent(letra("Abre la app", C.tinta, Typography.TITLE_MEDIUM)) }) }
}

private val DIBUJOS = intArrayOf(R.drawable.simbolo, R.drawable.tarjeta_sol, R.drawable.tarjeta_luna, R.drawable.tarjeta_bateria, R.drawable.tarjeta_oscuro, R.drawable.ic_sin_luz, R.drawable.ic_rayo, R.drawable.ic_bateria, R.drawable.ic_casa)
/** Los números de los dibujos cambian de una compilación a otra. */
private val VERSION = "${BuildConfig.VERSION_CODE}.${DIBUJOS.contentHashCode()}"

private val MaterialScope.lado get() = minOf(deviceConfiguration.screenWidthDp, deviceConfiguration.screenHeightDp).toFloat()
private fun MaterialScope.esfera(dice: String, que: L.Box.Builder.() -> Unit) = L.Box.Builder().setWidth(expand()).setHeight(expand()).setModifiers(
    M.Modifiers.Builder().setBackground(M.Background.Builder().setColor(argb(C.negro.toArgb())).build()).setSemantics(M.Semantics.Builder().setContentDescription(dice).build()).setClickable(
        M.Clickable.Builder().setId("abre").setOnClick(ActionBuilders.LaunchAction.Builder().setAndroidActivity(ActionBuilders.AndroidActivity.Builder().setPackageName(context.packageName).setClassName(Principal::class.java.name).build()).build()).build()).build()
).apply(que).build()
private fun columna(que: L.Column.Builder.() -> Unit) = L.Column.Builder().setHorizontalAlignment(L.HORIZONTAL_ALIGN_CENTER).apply(que).build()
private fun fila(que: L.Row.Builder.() -> Unit) = L.Row.Builder().setVerticalAlignment(L.VERTICAL_ALIGN_CENTER).apply(que).build()
private fun aire(alto: Float = 0f, ancho: Float = 0f) = L.Spacer.Builder().setHeight(dp(alto)).setWidth(dp(ancho)).build()
private fun imagen(@DrawableRes i: Int, t: Float, tinte: Color? = null) = L.Image.Builder().setResourceId("$i").setWidth(dp(t)).setHeight(dp(t)).apply { if (tinte != null) setColorFilter(L.ColorFilter.Builder().setTint(argb(tinte.toArgb())).build()) }.build()
private fun MaterialScope.letra(t: String, c: Color, tipo: Int, lineas: Int = 1) = text(t.layoutString, color = c.toArgb().tono, typography = tipo, scalable = false, maxLines = lineas)
/** Las cifras, en negrita y sin seguir a la letra del sistema: son dibujo. */
private fun MaterialScope.numero(t: String, c: Color, tam: Float) = L.Text.Builder().setText(t).setMaxLines(1).setFontStyle(L.FontStyle.Builder().setSize(sp(tam / deviceConfiguration.fontScale)).setWeight(L.FONT_WEIGHT_BOLD).setColor(argb(c.toArgb())).build()).build()
private fun MaterialScope.dato(@DrawableRes i: Int, c: Color, t: String, unidad: String) = fila { addContent(imagen(i, 16f, c)); addContent(aire(ancho = 4f)); addContent(numero(if (t == NADA) t else "$t $unidad", C.tinta, lado * 0.076f)) }

/** Lo mismo que la portada: el sol o la luna, la batería por el borde y la casa. */
class TarjetaAhora : Tarjeta(false) {
    override fun MaterialScope.dibuja(q: Casa): L.LayoutElement {
        val s = q.sistema!!; val a = q.ahora; val ahora = q.reloj; val c = centroDe(q, alturaSol(ahora, s.latitud ?: LATITUD, s.longitud ?: LONGITUD)); val u = lado / 240; val corte = s.situacion.calle == "sin_luz"; val tinta = if (c.cual == Cual.Mudo) C.tinta2 else c.color
        val fondo = when (c.cual) { Cual.Sol -> R.drawable.tarjeta_sol; Cual.Luna -> R.drawable.tarjeta_luna; Cual.Bateria -> R.drawable.tarjeta_bateria; Cual.Oscuro -> R.drawable.tarjeta_oscuro; Cual.Mudo -> null }
        return esfera("${q.frase}. Sol ${kw(a.sol, a.solCasi)} kilovatios, batería ${pct(a.soc)} por ciento, casa ${kw(a.casa, a.casaCasi)} kilovatios") {
            if (s.tieneBateria && a.soc != null) addContent(arco((a.soc / 100).toFloat().coerceIn(0f, 1f), 9 * u))
            addContent(columna {
                addContent(L.Box.Builder().setWidth(dp(118 * u)).setHeight(dp(118 * u)).apply {
                    if (fondo != null) addContent(imagen(fondo, 118 * u))
                    addContent(if (c.cual == Cual.Oscuro) imagen(R.drawable.ic_sin_luz, 48 * u, C.falla) else columna { addContent(numero(c.cifra, tinta, u * if (c.cifra.length > 4) 26 else if (c.cifra.length > 3) 36 else 44)); if (c.nota.isNotEmpty()) addContent(letra(c.nota, tinta, Typography.LABEL_SMALL)) })
                }.build())
                addContent(aire(9 * u))
                if (corte || c.cual == Cual.Mudo) { addContent(L.Box.Builder().setWidth(dp(166 * u)).addContent(letra(q.frase, if (corte) C.sobreFalla else C.tinta, Typography.LABEL_MEDIUM, 2)).build()) }
                else addContent(fila { if (s.tieneBateria) { addContent(dato(if (s.situacion.bateria == "cargando") R.drawable.ic_rayo else R.drawable.ic_bateria, C.bateriaTrazo, pct(a.soc), "%")); addContent(aire(ancho = 14 * u)) }; addContent(dato(R.drawable.ic_casa, C.casa, kw(a.casa, a.casaCasi), "kW")) })
                a.ms?.let { addContent(aire(3 * u)); addContent(letra(relojMs(it, q.zona), C.tinta2, Typography.LABEL_SMALL)) }
                addContent(aire(14 * u))
            })
        }
    }
    /** De izquierda a derecha por abajo, como en la app. */
    private fun arco(v: Float, grueso: Float): L.LayoutElement {
        fun linea(largo: Float, c: Color) = L.Arc.Builder().setAnchorAngle(degrees(180f + MEDIO)).setAnchorType(L.ARC_ANCHOR_END)
            .addContent(L.ArcLine.Builder().setLength(degrees(largo)).setThickness(dp(grueso)).setColor(argb(c.toArgb())).setStrokeCap(L.STROKE_CAP_ROUND).build()).build()
        return L.Box.Builder().setWidth(expand()).setHeight(expand()).setModifiers(M.Modifiers.Builder().setPadding(M.Padding.Builder().setAll(dp(3f)).build()).build()).addContent(linea(2 * MEDIO, C.bateriaCaja)).apply { if (v > 0.01f) addContent(linea(2 * MEDIO * v, C.bateria)) }.build()
    }
    private companion object { const val MEDIO = 41f }
}

/** Siete días de sol, el de hoy más claro. */
class TarjetaSemana : Tarjeta(true) {
    override fun MaterialScope.dibuja(q: Casa): L.LayoutElement {
        val h = q.semana; val u = lado / 240; val p = h?.puntos.orEmpty(); val tope = p.maxOfOrNull { it.pv ?: 0.0 } ?: 0.0
        return esfera("En siete días el sol dio ${kwh(h?.totales?.pv, h?.totales?.pvEstimado)} kilovatios hora") {
            addContent(columna {
                addContent(letra("7 días", C.tinta2, Typography.LABEL_MEDIUM)); addContent(numero(if (h?.totales?.pv == null) NADA else "${kwh(h.totales.pv, h.totales.pvEstimado)} kWh", C.tinta, 25 * u)); addContent(aire(10 * u))
                if (tope > 0) addContent(L.Row.Builder().setVerticalAlignment(L.VERTICAL_ALIGN_BOTTOM).apply {
                    p.forEachIndexed { i, x ->
                        val hoy = i == p.lastIndex; val alto = (96 * u * (x.pv ?: 0.0) / tope).toFloat().coerceAtLeast(if (x.pv == null) 0f else 6 * u); if (i > 0) addContent(aire(ancho = 6 * u))
                        addContent(columna {
                            addContent(L.Box.Builder().setWidth(dp(18 * u)).setHeight(dp(alto)).setModifiers(M.Modifiers.Builder().setBackground(M.Background.Builder().setColor(argb((if (hoy) C.solClaro else C.sol).toArgb())).setCorner(M.Corner.Builder().setRadius(dp(8 * u)).build()).build()).build()).build())
                            addContent(aire(4 * u)); addContent(letra(msDe(x.ts)?.let { letraDia(diaDe(it, q.zona)) } ?: "", if (hoy) C.tinta else C.tinta2, Typography.LABEL_SMALL))
                        })
                    }
                }.build())
                addContent(aire(8 * u))
            })
        }
    }
}
