package net.electsun.home.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.MotionScheme
import androidx.wear.compose.material3.Typography
import net.electsun.home.R
import net.electsun.home.nucleo.ZONA
import java.time.ZoneId

/** Los tonos de noche de `apps/web/tokens.ts` sobre negro. El rojo, solo para fallas y apagones. */
object C {
    val negro = Color(0xFF000000)
    val celda = Color(0xFF141D2C); val celda2 = Color(0xFF101827); val celda3 = Color(0xFF212C3E); val celda4 = Color(0xFF2F3B50)
    val tinta = Color(0xFFECF2FC); val tinta2 = Color(0xFFAAB8CF); val linea = Color(0x29BED4FF); val rejilla = Color(0x1ABED4FF)
    val sol = Color(0xFFF7A230); val solClaro = Color(0xFFFFC56B); val solTrazo = Color(0xFFFFB865); val solCaja = Color(0xFF553300); val sobreSol = Color(0xFF2B1700); val sobreSolCaja = Color(0xFFFFE4C9)
    val bateria = Color(0xFF35B7EF); val bateriaTrazo = Color(0xFF5CC6F7); val bateriaCaja = Color(0xFF0B4660); val sobreBateria = Color(0xFF001E2C); val sobreBateriaCaja = Color(0xFFDDF1FF)
    val casa = Color(0xFFE4ECFA); val sobreCasa = Color(0xFF0F2C64)
    val calle = Color(0xFF8593AA); val calleCaja = Color(0xFF2B3648); val sobreCalle = Color(0xFFDCE5F3)
    val bien = Color(0xFF85D8A6); val bienCaja = Color(0xFF0F4A2D); val aviso = Color(0xFFFFC78A)
    val falla = Color(0xFFFFB4A8); val fallaViva = Color(0xFFFF725F); val fallaCaja = Color(0xFF6E1710); val sobreFalla = Color(0xFFFFDAD5)
    val primario = Color(0xFF7AD0FF); val sobrePrimario = Color(0xFF00263A); val marino = Color(0xFF1A3F86); val luna = Color(0xFFDCE8FF)
}

val Cifra = FontFamily(Font(R.font.cifra_500, FontWeight.Medium), Font(R.font.cifra_650, FontWeight.SemiBold))
val Texto = FontFamily(Font(R.font.texto_400, FontWeight.Normal), Font(R.font.texto_500, FontWeight.Medium), Font(R.font.texto_600, FontWeight.SemiBold), Font(R.font.texto_700, FontWeight.Bold))

/** El diámetro de la esfera. Todo lo que no se desplaza se mide en doscientos cuarentavos de él, y así entra igual en 192 que en 240. */
val LocalDiametro = compositionLocalOf { 227.dp }
/** Doscientos cuarentavos del diámetro. */
val Number.u: Dp @Composable get() = LocalDiametro.current * (this.toFloat() / 240f)
/** Las cifras son dibujo: crecen con la esfera, no con la letra del sistema. */
@Composable fun cifraU(t: Number): TextUnit = with(LocalDensity.current) { t.u.toSp() }
/** El texto de una esfera fija: sigue a la letra del sistema hasta donde cabe y nunca baja de 11.5. */
@Composable fun textoU(t: Number, crece: Float = 1.12f): TextUnit {
    val d = LocalDensity.current; val base = maxOf(t.u.value, minOf(t.toFloat(), 11.5f))
    return with(d) { (base * d.fontScale.coerceIn(1f, crece)).dp.toSp() }
}

private val justa = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.Both)
fun cifra(t: TextUnit, color: Color = C.tinta) = TextStyle(color = color, fontFamily = Cifra, fontWeight = FontWeight.SemiBold, fontSize = t, letterSpacing = (-0.025).em, lineHeight = 1.0.em, lineHeightStyle = justa)
fun letra(t: TextUnit, color: Color = C.tinta, peso: FontWeight = FontWeight.Medium) = TextStyle(color = color, fontFamily = Texto, fontWeight = peso, fontSize = t, lineHeight = 1.22.em)

private val colores = ColorScheme(
    primary = C.primario, primaryDim = C.bateriaTrazo, primaryContainer = C.bateriaCaja, onPrimary = C.sobrePrimario, onPrimaryContainer = C.sobreBateriaCaja,
    secondary = C.sol, secondaryDim = C.sol, secondaryContainer = C.solCaja, onSecondary = C.sobreSol, onSecondaryContainer = C.sobreSolCaja,
    tertiary = C.bien, tertiaryDim = C.bien, tertiaryContainer = C.bienCaja, onTertiary = C.negro, onTertiaryContainer = C.bien,
    surfaceContainerLow = C.celda2, surfaceContainer = C.celda, surfaceContainerHigh = C.celda3, onSurface = C.tinta, onSurfaceVariant = C.tinta2,
    outline = C.calle, outlineVariant = C.celda4, background = C.negro, onBackground = C.tinta,
    error = C.falla, errorDim = C.fallaViva, errorContainer = C.fallaCaja, onError = Color(0xFF690001), onErrorContainer = C.sobreFalla,
)
private val base = Typography()
private fun TextStyle.con(f: FontFamily, p: FontWeight) = copy(fontFamily = f, fontWeight = p, fontVariationSettings0 = Unit)
private fun TextStyle.copy(fontFamily: FontFamily, fontWeight: FontWeight, @Suppress("UNUSED_PARAMETER") fontVariationSettings0: Unit) = TextStyle(color = color, fontFamily = fontFamily, fontWeight = fontWeight, fontSize = fontSize, lineHeight = lineHeight, letterSpacing = 0.sp)
private val letras = Typography(
    defaultFontFamily = Texto,
    displayLarge = base.displayLarge.con(Cifra, FontWeight.SemiBold), displayMedium = base.displayMedium.con(Cifra, FontWeight.SemiBold), displaySmall = base.displaySmall.con(Cifra, FontWeight.SemiBold),
    titleLarge = base.titleLarge.con(Cifra, FontWeight.SemiBold), titleMedium = base.titleMedium.con(Texto, FontWeight.SemiBold), titleSmall = base.titleSmall.con(Texto, FontWeight.SemiBold),
    labelLarge = base.labelLarge.con(Texto, FontWeight.SemiBold), labelMedium = base.labelMedium.con(Texto, FontWeight.SemiBold), labelSmall = base.labelSmall.con(Texto, FontWeight.Medium),
    bodyLarge = base.bodyLarge.con(Texto, FontWeight.Medium), bodyMedium = base.bodyMedium.con(Texto, FontWeight.Medium), bodySmall = base.bodySmall.con(Texto, FontWeight.Medium), bodyExtraSmall = base.bodyExtraSmall.con(Texto, FontWeight.Medium),
)

/** Qué hora es para la pantalla: la de verdad, o la de la escena. Cambia cada minuto. */
val LocalAhora = compositionLocalOf { System.currentTimeMillis() }
val LocalZona = staticCompositionLocalOf<ZoneId> { ZONA }
/** Nada se mueve: «quitar animaciones», siempre encendida o una vista previa. */
val LocalQuieto = compositionLocalOf { false }

@Composable fun Tema(contenido: @Composable () -> Unit) = MaterialTheme(colorScheme = colores, typography = letras, motionScheme = MotionScheme.expressive()) { CompositionLocalProvider(content = contenido) }
