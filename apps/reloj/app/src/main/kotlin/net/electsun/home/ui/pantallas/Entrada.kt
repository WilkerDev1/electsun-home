package net.electsun.home.ui.pantallas

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import com.google.zxing.qrcode.encoder.Encoder
import net.electsun.home.R
import net.electsun.home.datos.Porque
import net.electsun.home.ui.*
import net.electsun.home.ui.graficas.arco

/** Un botón ancho de la esfera, de 48 dp como poco. */
@Composable fun BoxScope.Boton(t: String, y: Number, color: Color, tinta: Color, ancho: Number = 160, activo: Boolean = true, toca: () -> Unit) { val s = remember { MutableInteractionSource() }
    Box(Modifier.en(120, y, ancho).size(ancho.u, 48.dp.coerceAtLeast(42.u)).clickable(s, null, activo, role = Role.Button, onClick = toca), Alignment.Center) { Box(Modifier.cede(s).fillMaxWidth().fondoBoton(s, color).heightIn(min = 40.u).padding(horizontal = 12.u), Alignment.Center) { TextoJusto(t, letra(textoU(14.5), tinta, FontWeight.SemiBold)) } }
}

/** Qué falta para tener los datos, con lo que lo arregla y la otra puerta. */
@Composable fun Falta(porque: Porque, abrir: () -> Unit, reintentar: () -> Unit, codigo: () -> Unit) = Esfera {
    Cielo(-20f, centroY = 0.2f)
    Image(painterResource(R.drawable.simbolo), null, Modifier.en(120, 40).size(38.u))
    val (t, boton) = when (porque) {
        Porque.SinTelefono -> "No veo tu teléfono" to "Reintentar"; Porque.SinApp -> "Falta la app al día en tu teléfono" to "Abrir en el teléfono"
        Porque.Quitado -> "Reloj quitado. Conéctalo en Ajustes" to "Abrir en el teléfono"
        Porque.Vencida -> "Se cerró la sesión del reloj" to "Reintentar"; Porque.NadieDentro -> "Entra en la app de tu teléfono" to "Abrir en el teléfono"; else -> "Sin internet" to "Reintentar"
    }
    TextoJusto(t, cifra(cifraU(20)).copy(lineHeight = androidx.compose.ui.unit.TextUnit(1.15f, androidx.compose.ui.unit.TextUnitType.Em)), Modifier.en(120, 88, 186), lineas = 2)
    Boton(boton, 139, C.primario, C.sobrePrimario, 176, toca = if (boton == "Reintentar") reintentar else abrir)
    Boton("Usar un código", 187, C.celda3, C.tinta, 142, toca = codigo)
}

/** El código para escribir en el teléfono, con lo que le queda por el borde. Al tocarlo, el QR. */
@Composable fun Codigo(codigo: String?, enlace: String, queda: () -> Float, abrir: () -> Unit, correo: () -> Unit) = Esfera {
    var qr by rememberSaveable { mutableStateOf(false) }
    if (codigo == null) { Carga(Modifier.en(120, 105)); Pildora("Correo y clave", Modifier.en(120, 200), correo); return@Esfera }
    Spacer(Modifier.fillMaxSize().drawWithCache { val u = size.minDimension / 240; onDrawBehind { arco(C.celda3, 0f, 360f, 116.5f * u, 3.6f * u, StrokeCap.Butt); arco(C.bateria, 0f, -360f * queda().coerceIn(0f, 1f), 116.5f * u, 3.6f * u) } })
    if (qr) Box(Modifier.fillMaxSize().clickable(remember { MutableInteractionSource() }, null) { qr = false }.semantics { contentDescription = "Código QR para abrir en el teléfono" }) { Qr(enlace, Modifier.en(120, 120).size(154.u)) }
    else {
        Texto("En tu teléfono, Ajustes, Reloj", letra(textoU(12.5), C.tinta2, FontWeight.SemiBold), Modifier.en(120, 47, 130), 2)
        Row(Modifier.en(120, 93, 220).clickable(remember { MutableInteractionSource() }, null) { qr = true }.semantics(mergeDescendants = true) { contentDescription = "Código ${codigo.toList().joinToString(" ")}. Toca para ver el QR" }, Arrangement.spacedBy(9.u)) { for (x in listOf(codigo.take(3), codigo.drop(3))) Texto(x, cifra(cifraU(49))) }
        Boton("Abrir en el teléfono", 147, C.primario, C.sobrePrimario, 178, toca = abrir)
        Row(Modifier.en(120, 195, 170), Arrangement.spacedBy(2.u)) { Pildora("QR", Modifier) { qr = true }; Pildora("Correo", Modifier, correo) }
    }
}
/** Negro sobre blanco, con su margen: se lee mejor que con colores. */
@Composable fun Qr(t: String, modifier: Modifier) {
    val m = remember(t) { Encoder.encode(t, ErrorCorrectionLevel.M, mapOf(EncodeHintType.CHARACTER_SET to "UTF-8")).matrix }
    Spacer(modifier.background(Color.White, RoundedCornerShape(10.u)).drawWithCache { val n = m.width + 5; val c = size.width / n; val p = Path().apply { for (y in 0 until m.height) for (x in 0 until m.width) if (m.get(x, y).toInt() == 1) addRect(androidx.compose.ui.geometry.Rect(Offset((x + 2.5f) * c, (y + 2.5f) * c), Size(c * 1.02f, c * 1.02f))) }; onDrawBehind { drawPath(p, Color.Black) } })
}

/** De repuesto: correo y clave, escritos en el reloj. */
@Composable fun Correo(correo: String, clave: String, error: String?, entrando: Boolean, ponCorreo: (String) -> Unit, ponClave: (String) -> Unit, entrar: () -> Unit) = Esfera {
    if (entrando) { Carga(Modifier.en(120, 120)); return@Esfera }
    val listo = '@' in correo && clave.isNotEmpty()
    TextoJusto(error ?: "Entrar", if (error != null) letra(textoU(13), C.falla, FontWeight.SemiBold) else cifra(cifraU(20)), Modifier.en(120, 38, 140), lineas = 2)
    Campo(correo, "Correo", 84, KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next, autoCorrectEnabled = false), VisualTransformation.None, ponCorreo) { }
    Campo(clave, "Clave", 134, KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done, autoCorrectEnabled = false), PasswordVisualTransformation(), ponClave) { if (listo) entrar() }
    Boton("Entrar", 186, if (listo) C.primario else C.celda2, if (listo) C.sobrePrimario else C.tinta2, 124, listo, entrar)
}
@Composable private fun BoxScope.Campo(v: String, nombre: String, y: Number, teclas: KeyboardOptions, ve: VisualTransformation, pon: (String) -> Unit, listo: () -> Unit) =
    BasicTextField(v, pon, Modifier.en(120, y, 188).size(188.u, 48.dp.coerceAtLeast(42.u)).semantics { contentDescription = nombre }, textStyle = letra(textoU(14.5), C.tinta, FontWeight.SemiBold), singleLine = true, visualTransformation = ve, keyboardOptions = teclas, keyboardActions = KeyboardActions(onDone = { listo(); defaultKeyboardAction(ImeAction.Done) }), cursorBrush = SolidColor(C.primario)) { campo ->
        Box(Modifier.fillMaxSize(), Alignment.Center) { Box(Modifier.fillMaxWidth().background(C.celda3, RoundedCornerShape(24.dp)).heightIn(min = 40.u).padding(horizontal = 16.u), Alignment.CenterStart) { if (v.isEmpty()) Texto(nombre, letra(textoU(14.5), C.tinta2, FontWeight.SemiBold)); campo() } }
    }

/** La cuenta y el sistema: fijarlo, cambiar de uno a otro, salir. */
class Accion(val i: androidx.compose.ui.graphics.vector.ImageVector, val t: String, val hace: () -> Unit)
@Composable fun PaginaMas(nombre: String, acciones: List<Accion>) = Esfera {
    val alto = 48f; val y0 = 128f - (acciones.size - 1) * alto / 2
    TextoJusto(nombre, cifra(cifraU(20)), Modifier.en(120, (y0 - 46).coerceAtLeast(30f), 160).then(Modifier.hondo()))
    // Suben una detrás de otra, con el giro.
    acciones.forEachIndexed { i, a -> val s = remember { MutableInteractionSource() }; Box(Modifier.en(120, y0 + i * alto, 196).then(Modifier.hondo(40f + 26f * i)).clickable(s, null, role = Role.Button, onClick = a.hace).heightIn(min = 46.u), Alignment.Center) { Row(Modifier.cede(s, 0.04f).size(192.u, 42.u).fondoBoton(s, C.celda, 21.u).padding(horizontal = 14.u), Arrangement.spacedBy(9.u), Alignment.CenterVertically) { Icono(a.i, C.primario, 19.u); TextoJusto(a.t, letra(textoU(14.5), C.tinta, FontWeight.SemiBold)) } } }
}
