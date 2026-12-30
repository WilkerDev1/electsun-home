package net.electsun.home

import android.app.Activity
import android.app.RemoteInput
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.concurrent.futures.await
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.navigation.NavHostController
import androidx.wear.compose.navigation.currentBackStackEntryAsState
import androidx.wear.compose.foundation.AmbientMode
import androidx.wear.compose.foundation.AmbientTickEffect
import androidx.wear.compose.foundation.LocalAmbientModeManager
import androidx.wear.compose.foundation.pager.VerticalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.material3.AnimatedPage
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.OpenOnPhoneDialog
import androidx.wear.compose.material3.OpenOnPhoneDialogDefaults
import androidx.wear.compose.material3.PagerScaffoldDefaults
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.VerticalPageIndicator
import androidx.wear.compose.material3.VerticalPagerScaffold
import androidx.wear.compose.material3.openOnPhoneDialogCurvedText
import androidx.wear.compose.navigation.SwipeDismissableNavHost
import androidx.wear.compose.navigation.composable
import androidx.wear.compose.navigation.rememberSwipeDismissableNavController
import androidx.wear.input.RemoteInputIntentHelper
import androidx.wear.remote.interactions.RemoteActivityHelper
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import net.electsun.home.datos.Casa
import net.electsun.home.datos.Falla
import net.electsun.home.nucleo.Muescas
import net.electsun.home.ui.*
import net.electsun.home.ui.pantallas.*

const val WEB = "https://app.electsun.net"

/** Los bloques de un sistema, de arriba abajo. Cada uno, una idea; al tocarlo, su detalle. */
enum class Bloque(val detalle: String?, val dice: String) {
    Portada(null, "Inicio"), Urge("avisos", "Avisos"), Flujo("origen", "Flujo de energía"), Dia("dia", "El día"), Semana("dias", "La semana"), Bateria("carga", "Batería"), Paneles("espera", "Paneles"), Inversor("inversor", "Inversor"), Calle("calle", "La calle"), Avisos(null, "Avisos"), Mas(null, "Más")
}
/** Un aviso activo sube a ser lo segundo. Lo que el sistema no tiene, no sale. */
fun bloquesDe(q: Casa): List<Bloque> = Bloque.entries.filter {
    when (it) { Bloque.Urge -> !q.alertas.isNullOrEmpty(); Bloque.Avisos -> q.alertas?.isEmpty() == true; Bloque.Bateria -> q.sistema?.tieneBateria != false; Bloque.Calle -> q.sistema?.tieneCalle != false; else -> true }
}

@Composable fun App(v: Vista) {
    val nav = rememberSwipeDismissableNavController(); val ctx = LocalContext.current; val vida = LocalLifecycleOwner.current.lifecycle; val ambiente = LocalAmbientModeManager.current
    val dormida = ambiente?.currentAmbientMode is AmbientMode.Ambient; val cambio by v.central.cambio.collectAsState()
    val sinMover = remember { Settings.Global.getFloat(ctx.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    var minuto by remember { mutableIntStateOf(0) }; ambiente?.AmbientTickEffect { minuto++; v.ahora = v.central.ahora() }
    val en by nav.currentBackStackEntryAsState(); val mirado = en?.arguments?.getString("id") ?: v.filas?.singleOrNull()?.id?.takeIf { v.puerta == null }

    LaunchedEffect(cambio) { if (cambio > 0) { v.otraVez(); nav.popBackStack("raiz", false) } }
    LaunchedEffect(Unit) { vida.repeatOnLifecycle(Lifecycle.State.STARTED) { if (v.vuelve()) nav.popBackStack("raiz", false) } }
    // Con la pantalla apagada no se pregunta nada; en «siempre encendida», cada diez minutos.
    LaunchedEffect(cambio, dormida) { if (!dormida) vida.repeatOnLifecycle(Lifecycle.State.STARTED) { v.corre() } }
    LaunchedEffect(cambio, dormida, mirado) { if (mirado != null && !dormida) vida.repeatOnLifecycle(Lifecycle.State.STARTED) { v.vive(mirado) } }
    LaunchedEffect(dormida, minuto / 10) { if (dormida && minuto >= 10 && mirado != null) try { v.casa(mirado).refresca(v.central) } catch (e: Falla) { v.perdio(mirado, e) } }
    LaunchedEffect(v.quitados) { if (v.quitados > 0) nav.popBackStack("raiz", false) }
    LaunchedEffect(dormida) { if (!dormida) vida.repeatOnLifecycle(Lifecycle.State.STARTED) { while (true) { v.ahora = v.central.ahora(); delay(60_000 - v.ahora % 60_000) } } }
    LaunchedEffect(v.puerta) { if (v.puerta != null && en?.destination?.route !in listOf("codigo", "correo")) nav.popBackStack("raiz", false) }

    CompositionLocalProvider(LocalAhora provides v.ahora, LocalQuieto provides (dormida || sinMover)) {
        AppScaffold(timeText = { }) {
            SwipeDismissableNavHost(nav, "raiz") {
                composable("raiz") { Raiz(v, nav) }
                composable("casa/{id}") { e -> Sistema(v, e.arguments!!.getString("id")!!, nav, dormida) }
                composable("ver/{id}/{que}") { e -> Detalle(v, v.casa(e.arguments!!.getString("id")!!), e.arguments!!.getString("que")!!) }
                composable("codigo") { Emparejar(v, nav) }
                composable("correo") { Entrar(v, nav) }
                composable("cuenta") { Mas(v, null, nav) }
            }
            if (dormida) Box(Modifier.fillMaxSize().background(C.negro)) { mirado?.let { Siempre(v.casa(it), minuto) } ?: SoloHora() }
        }
    }
}

@Composable private fun Raiz(v: Vista, nav: NavHostController) {
    val puerta = v.puerta; val filas = v.filas; val ahora = LocalAhora.current; val abre = abreEnTelefono(); val busca = dicta("Buscar") { v.buscado = it }; val a = rememberCoroutineScope()
    LaunchedEffect(filas, v.mio, v.vez) { val m = v.mio; if (!v.abierto && filas != null && puerta == null) { v.abierto = true; if (filas.size > 1 && filas.any { it.id == m }) nav.navigate("casa/$m") } }
    when {
        puerta != null -> Falta(puerta, { abre("$WEB/") }, { a.launch { v.central.cambio.value++ } }) { nav.navigate("codigo") }
        filas?.size == 1 -> Sistema(v, filas[0].id, nav, false)
        else -> Lista(filas, v.mio, v.buscado, v.falla, ahora, busca, { v.buscado = "" }, { nav.navigate("casa/$it") }) { nav.navigate("cuenta") }
    }
}

/**
 * Un sistema entero, de arriba abajo. El bisel es del paginador: una muesca, un bloque, desde el primer giro. Los bloques no piden el foco; una
 * gráfica solo se recorre dentro de su detalle.
 */
@Composable private fun Sistema(v: Vista, id: String, nav: NavHostController, dormida: Boolean) {
    val q = v.casa(id); val bloques = bloquesDe(q); val e = key(v.vez) { rememberPagerState { bloques.size } }
    // En el flujo, los puntos caerían sobre la cifra de la casa.
    Box(Modifier.fillMaxSize().bloqueABloque(e)) { VerticalPagerScaffold(e, pageIndicator = { if (bloques.getOrNull(e.currentPage) != Bloque.Flujo) VerticalPageIndicator(e) }, pageIndicatorAnimationSpec = PagerScaffoldDefaults.FadeOutAnimationSpec) {
        VerticalPager(e, key = { bloques.getOrNull(it) ?: it }) { n ->
            val b = bloques.getOrNull(n) ?: return@VerticalPager; val seVe = e.currentPage == n && !dormida
            AnimatedPage(n, e) { ScreenScaffold(timeText = { }) {
                val detalle = b.detalle?.takeIf { hayDetalle(q, b) }
                Box(if (detalle == null) Modifier.fillMaxSize() else Modifier.fillMaxSize().clickable(remember { MutableInteractionSource() }, null, onClickLabel = "Ver más", role = Role.Button) { nav.navigate("ver/$id/$detalle") }) {
                    when (b) {
                        Bloque.Portada -> Inicio(q, seVe) { nav.navigate("ver/$id/avisos") }
                        Bloque.Urge, Bloque.Avisos -> PaginaAvisos(q)
                        Bloque.Flujo -> Flujo(q, seVe); Bloque.Dia -> PaginaDia(q); Bloque.Semana -> PaginaSemana(q); Bloque.Bateria -> BateriaTanque(q, seVe)
                        Bloque.Paneles -> PaginaPaneles(q, seVe); Bloque.Inversor -> PaginaInversor(q, seVe); Bloque.Calle -> PaginaCalle(q); Bloque.Mas -> Mas(v, q, nav)
                    }
                }
            } }
        }
    } }
}
/** Sin nada dentro, el bloque no se abre. */
private fun hayDetalle(q: Casa, b: Bloque) = when (b) { Bloque.Dia, Bloque.Bateria -> q.dia?.hayAlgo() == true; Bloque.Flujo -> q.historia?.origenConsumo != null; Bloque.Semana -> q.semana != null; Bloque.Paneles -> q.pronostico?.motivo == null && !q.pronostico?.dias.isNullOrEmpty(); Bloque.Calle -> q.calle != null; Bloque.Inversor -> q.lectura != null; else -> true }

@Composable private fun Detalle(v: Vista, q: Casa, que: String) {
    var mes by rememberSaveable { mutableStateOf(false) }
    if (mes) LaunchedEffect(Unit) { try { q.mes(v.central) } catch (e: Falla) { v.perdio(q.id, e) } }
    val g = when (que) { "origen" -> Grafica.Origen; "dia" -> Grafica.Dia; "carga" -> Grafica.Carga; "espera" -> Grafica.Dias; "calle" -> Grafica.Cortes; "dias" -> if (mes) Grafica.Mes else Grafica.Semana; else -> null }
    if (g == null) { if (que == "avisos") AvisosDetalle(q) else InversorDetalle(q); return }
    var i by rememberSaveable(mes) { mutableStateOf<Int?>(null) }; val p = pasosDe(g, q)
    // El día se recorre de veinte en veinte minutos: tres vueltas del bisel.
    val salto = if (g == Grafica.Dia || g == Grafica.Carga) 2 else 1
    fun gira(n: Int): Boolean { val a = i; val b = p.mueve(a, n * salto); i = b; return b != a }
    val vista = LocalView.current; val m = remember { Muescas(1f) }; val paso = with(LocalDensity.current) { 14.dp.toPx() }
    Box(Modifier.fillMaxSize().bisel { gira(it) }.draggable(rememberDraggableState { d -> val n = m.gira(-d / paso, android.os.SystemClock.uptimeMillis()); if (n != 0 && gira(n)) vista.paso() }, Orientation.Vertical)) {
        val c = haciaF((i ?: p.abre) + 0.5f, Muelle.rapido())
        when (g) {
            Grafica.Dia -> DiaPantalla(q, i) { c.value }; Grafica.Carga -> CargaPantalla(q, i) { c.value }; Grafica.Origen -> OrigenPantalla(q, i); Grafica.Cortes -> CallePantalla(q, i); Grafica.Dias -> DiasPantalla(q, i)
            Grafica.Semana, Grafica.Mes -> DiasAtras(q, i, mes) { mes = !mes }
        }
    }
}

@Composable private fun Mas(v: Vista, q: Casa?, nav: NavHostController) {
    val a = rememberCoroutineScope(); var seguro by remember { mutableStateOf(false) }; if (seguro) LaunchedEffect(Unit) { delay(4_000); seguro = false }
    val varios = (v.filas?.size ?: 0) > 1
    PaginaMas(if (q != null) q.sistema?.nombre.orEmpty() else v.usuario?.nombre?.ifBlank { null } ?: "Cuenta", buildList {
        if (q != null && varios) { add(Accion(Iconos.Equipos, "Mis sistemas") { nav.popBackStack("raiz", false) }); add(if (v.mio == q.id) Accion(Iconos.Hecho, "En la esfera") { v.fija(null) } else Accion(Iconos.Chincheta, "Poner en la esfera") { v.fija(q.id) }) }
        if (v.propia) add(Accion(Iconos.Salir, if (seguro) "Toca para salir" else "Salir") { if (seguro) a.launch { v.cierra() } else seguro = true }) else add(Accion(Iconos.Reloj, "Usar sin teléfono") { nav.navigate("codigo") })
    })
}

@Composable private fun Emparejar(v: Vista, nav: NavHostController) {
    val vida = LocalLifecycleOwner.current.lifecycle; val abre = abreEnTelefono(); var late by remember { mutableIntStateOf(0) }
    LaunchedEffect(Unit) { vida.repeatOnLifecycle(Lifecycle.State.RESUMED) { if (!v.empareja()) nav.navigate("correo") { popUpTo("codigo") { inclusive = true } } } }
    LaunchedEffect(Unit) { while (true) { delay(1_000); late++ } }
    val enlace = "$WEB/reloj?c=${v.codigo?.codigo}"
    Codigo(v.codigo?.codigo, enlace, { late; v.queda() }, { abre(enlace) }) { nav.navigate("correo") }
}
@Composable private fun Entrar(v: Vista, nav: NavHostController) {
    val a = rememberCoroutineScope(); var correo by rememberSaveable { mutableStateOf("") }; var clave by remember { mutableStateOf("") }; var error by remember { mutableStateOf<String?>(null) }; var va by remember { mutableStateOf(false) }
    Correo(correo, clave, error, va, { correo = it }, { clave = it }) { va = true; a.launch { error = v.entra(correo, clave); va = false; clave = "" } }
}

/** Abre una dirección en el teléfono y lo enseña; si no hay teléfono, lo dice. */
@Composable private fun abreEnTelefono(): (String) -> Unit {
    val ctx = LocalContext.current; val a = rememberCoroutineScope(); var dice by remember { mutableStateOf<String?>(null) }; val estilo = OpenOnPhoneDialogDefaults.curvedTextStyle
    OpenOnPhoneDialog(dice != null, { dice = null }, curvedText = { openOnPhoneDialogCurvedText(dice ?: "", estilo) })
    return { u -> a.launch { dice = try { RemoteActivityHelper(ctx).startRemoteActivity(Intent(Intent.ACTION_VIEW).addCategory(Intent.CATEGORY_BROWSABLE).setData(Uri.parse(u))).await(); "Mira tu teléfono" } catch (_: Exception) { "No veo tu teléfono" } } }
}
/** Escribir o dictar con la pantalla del propio reloj. */
@Composable private fun dicta(que: String, llega: (String) -> Unit): () -> Unit {
    val l = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r -> if (r.resultCode == Activity.RESULT_OK) r.data?.let { RemoteInput.getResultsFromIntent(it)?.getCharSequence("t")?.toString()?.trim()?.let(llega) } }
    return { l.launch(RemoteInputIntentHelper.createActionRemoteInputIntent().also { RemoteInputIntentHelper.putRemoteInputsExtra(it, listOf(RemoteInput.Builder("t").setLabel(que).build())) }) }
}
