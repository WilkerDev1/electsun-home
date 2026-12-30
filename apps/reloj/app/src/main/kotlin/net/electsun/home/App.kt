package net.electsun.home

import android.app.Activity
import android.app.RemoteInput
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.semantics.ScrollAxisRange
import androidx.compose.ui.semantics.horizontalScrollAxisRange
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Velocity
import androidx.wear.compose.foundation.pager.PagerDefaults
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.first
import net.electsun.home.nucleo.LATITUD
import net.electsun.home.nucleo.LONGITUD
import net.electsun.home.nucleo.Nodo
import net.electsun.home.nucleo.RUIDO_W
import net.electsun.home.nucleo.alturaSol
import net.electsun.home.nucleo.DIAS_ATRAS
import net.electsun.home.nucleo.Momento
import net.electsun.home.nucleo.TRAMOS
import net.electsun.home.nucleo.diaDeStrings
import net.electsun.home.nucleo.stringsDe
import net.electsun.home.ui.graficas.*
import java.time.LocalDate
import kotlin.math.abs
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.concurrent.futures.await
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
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
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.OpenOnPhoneDialog
import androidx.wear.compose.material3.OpenOnPhoneDialogDefaults
import androidx.wear.compose.material3.PagerScaffoldDefaults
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
import net.electsun.home.fuera.Calma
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
    LaunchedEffect(dormida, minuto) { if (dormida && mirado != null) v.dormida(mirado) }
    LaunchedEffect(dormida) { if (dormida) v.asienta() }
    LaunchedEffect(v.quitados) { if (v.quitados > 0) nav.popBackStack("raiz", false) }
    LaunchedEffect(dormida) { if (!dormida) vida.repeatOnLifecycle(Lifecycle.State.STARTED) { while (true) { v.ahora = v.central.ahora(); delay(60_000 - v.ahora % 60_000) } } }
    LaunchedEffect(v.puerta) { if (v.puerta != null && en?.destination?.route !in listOf("codigo", "correo")) nav.popBackStack("raiz", false) }

    val es = v.estreno; val velo = remember { Animatable(1f) }
    // Abrir en frío: arranca en cuanto se quita el icono del sistema, sin esperar a nadie. Si no hay portada a la que llegar, se aparta.
    LaunchedEffect(es, es?.anda) { if (es != null) { if (sinMover || dormida) v.finEstreno() else if (es.anda) es.k.animateTo(1f, Muelle.lento()) } }
    LaunchedEffect(es) { if (es != null) { delay(4_000); es.sobra = true } }
    LaunchedEffect(es, es?.sobra) { if (es?.sobra == true) { if (es.tapa) velo.animateTo(0f, Muelle.lento()); v.finEstreno() } }
    LaunchedEffect(v.nacido) { if (v.nacido != null) { delay(2_000); v.nacido = null } }

    // El reloj va justo, recién encendido o sin memoria: se mira cada poco hasta que pasa.
    var calma by remember { mutableStateOf(Calma.hace(ctx)) }; LaunchedEffect(Unit) { vida.repeatOnLifecycle(Lifecycle.State.STARTED) { while (true) { calma = Calma.hace(ctx); if (!calma) break; delay(20_000) } } }

    CompositionLocalProvider(LocalCalma provides calma, LocalAhora provides v.ahora, LocalQuieto provides (dormida || sinMover), LocalEstreno provides es, LocalNacido provides v.nacido) {
        AppScaffold(timeText = { }) {
            SwipeDismissableNavHost(nav, "raiz") {
                composable("raiz") { Raiz(v, nav) }
                composable("casa/{id}") { e -> Sistema(v, e.arguments!!.getString("id")!!, nav, dormida) }
                composable("ver/{id}/{que}") { e -> val q = v.casa(e.arguments!!.getString("id")!!); if (e.arguments!!.getString("que") == "avisos") AvisosDetalle(q) else InversorDetalle(q) }
                composable("codigo") { Emparejar(v, nav) }
                composable("correo") { Entrar(v, nav) }
                composable("cuenta") { Mas(v, null, nav) }
            }
            if (es != null && es.tapa) Esfera(Modifier.graphicsLayer { alpha = velo.value; val e = 0.9f + 0.1f * velo.value; scaleX = e; scaleY = e }) { Arranque(es) }
            if (dormida) Box(Modifier.fillMaxSize().background(C.negro)) { mirado?.let { Siempre(v.casa(it), minuto) } ?: SoloHora() }
        }
    }
}

@Composable private fun Raiz(v: Vista, nav: NavHostController) {
    val puerta = v.puerta; val filas = v.filas; val ahora = LocalAhora.current; val abre = abreEnTelefono(); val busca = dicta("Buscar") { v.buscado = it }; val a = rememberCoroutineScope()
    LaunchedEffect(filas, v.mio, v.vez) { val m = v.mio; if (!v.abierto && filas != null && puerta == null) { v.abierto = true; if (filas.size > 1 && filas.any { it.id == m }) nav.navigate("casa/$m") } }
    val es = LocalEstreno.current; val vaAlMio = filas != null && filas.size > 1 && filas.any { it.id == v.mio }
    LaunchedEffect(es, puerta, filas, vaAlMio) { if (es != null && (puerta != null || (filas != null && filas.size != 1 && !vaAlMio))) es.sobra = true }
    when {
        puerta != null -> Falta(puerta, { abre("$WEB/") }, { a.launch { v.central.cambio.value++ } }) { nav.navigate("codigo") }
        filas?.size == 1 -> Sistema(v, filas[0].id, nav, false)
        else -> Lista(filas, v.mio, v.buscado, v.falla, ahora, busca, { v.buscado = "" }, { nav.navigate("casa/$it") }, if (v.aMano) ({ nav.navigate("cuenta") }) else null)
    }
}

/** Si el bloque de arriba le entrega una pieza al de abajo: solo cuando los dos tienen qué dibujar. Si no, uno se hunde y el otro sale. */
private fun lazo(a: Bloque?, b: Bloque?, q: Casa, c: Centro): Boolean {
    val s = q.sistema ?: return false; val h = q.ahora; val hay = s.tieneBateria && h.soc != null; val fuera = q.alertas?.let { porGravedad(it).firstOrNull() }
    return when (a) {
        Bloque.Portada -> when (b) { Bloque.Flujo -> nodoDe(c, q).let { it != null && (it != Nodo.Bateria || s.tieneBateria) }; Bloque.Urge -> c.cual != Cual.Mudo && fuera?.gravedad == "critica"; else -> false }
        Bloque.Urge -> b == Bloque.Flujo && fuera?.asunto == "apagon" && fuera.gravedad == "critica" && s.situacion.calle == "sin_luz"
        Bloque.Flujo -> b == Bloque.Dia && q.diaAbre?.hayAlgo() == true
        Bloque.Dia -> b == Bloque.Semana && q.diaAbre?.hayAlgo() == true && q.semana?.puntos?.lastOrNull()?.pv != null
        Bloque.Semana -> b == Bloque.Bateria && hay && q.semana?.puntos?.any { it.pv != null } == true
        Bloque.Bateria -> b == Bloque.Paneles && hay
        Bloque.Paneles -> b == Bloque.Inversor && !h.vieja && (h.sol ?: 0.0) > RUIDO_W
        else -> false
    }
}

/**
 * Un sistema entero, de arriba abajo. El bisel es del paginador: una muesca, un bloque, desde el primer giro. Los bloques no se deslizan: cada uno se
 * vuelve el siguiente al paso del giro ([Paso]). El detalle se abre en el mismo sitio ([Abre]) y, mientras está abierto, el bisel recorre su gráfica.
 */
@Composable private fun Sistema(v: Vista, id: String, nav: NavHostController, dormida: Boolean) {
    val q = v.casa(id); val bloques = bloquesDe(q).filter { it != Bloque.Mas || v.aMano || (v.filas?.size ?: 0) > 1 }; val e = key(v.vez) { rememberPagerState { bloques.size } }; val a = rememberCoroutineScope(); val quieto = LocalQuieto.current; val vista = LocalView.current; val ahora = LocalAhora.current
    val sitios = remember { Sitios() }; val centro = centroDe(q, alturaSol(ahora, q.sistema?.latitud ?: LATITUD, q.sistema?.longitud ?: LONGITUD))

    // El arranque se quita cuando debajo ya está la portada; si se llegó navegando, al acabar de entrar.
    val es = LocalEstreno.current; val raiz = nav.currentDestination?.route == "raiz"
    LaunchedEffect(es) { if (es != null) { if (!raiz) delay(450); es.tapa = false } }
    val puesta = es != null && !es.tapa && q.sistema != null; LaunchedEffect(puesta) { if (puesta) { es.k.let { k -> snapshotFlow { k.value > 0.97f && !k.isRunning }.first { it } }; v.finEstreno() } }

    // Se fue la luz o volvió mientras se mira: se nota en la muñeca, una vez.
    val calle = q.sistema?.situacion?.calle; var habia by remember(id) { mutableStateOf<String?>(null) }
    LaunchedEffect(calle) { if (!dormida && habia == "con_luz" && calle == "sin_luz") vista.corte(true); if (!dormida && habia == "sin_luz" && calle == "con_luz") vista.corte(false); if (calle == "con_luz" || calle == "sin_luz") habia = calle }

    // ── El detalle ──
    var abierto by rememberSaveable(v.vez) { mutableStateOf<Bloque?>(null) }; var mes by rememberSaveable(v.vez) { mutableStateOf(false) }; var i by rememberSaveable(v.vez, abierto, mes) { mutableStateOf<Int?>(null) }
    // El día que se mira en las gráficas que siguen de un día al otro; los paneles pueden abrir en otro que lo demás.
    var dia by rememberSaveable(v.vez, abierto) { mutableStateOf<Long?>(null) }; val hoy = q.hoy; fun suDia(b: Bloque?) = (if (b == Bloque.Paneles) diaDeStrings(q) else null) ?: if (b == Bloque.Paneles) hoy else q.abreEn
    val gd = graficaDe(abierto, false)?.takeIf { it.porDias }; val ve = (dia?.let(LocalDate::ofEpochDay) ?: suDia(abierto)).coerceIn(hoy.minusDays(DIAS_ATRAS), hoy)
    val o = remember(v.vez) { Animatable(if (abierto != null) 1f else 0f) }; val g = graficaDe(abierto, mes); val p = if (g == null) null else pasosDe(g, q, if (g.porDias) ve else hoy)
    if (mes && abierto == Bloque.Semana) LaunchedEffect(Unit) { try { q.mes(v.central) } catch (e: Falla) { v.perdio(q.id, e) } }
    // Los strings de hoy se piden al llegar a los paneles, para que al tocar ya estén.
    val enPaneles = !dormida && q.sistema?.strings?.isNotEmpty() == true && bloques.getOrNull(e.settledPage) == Bloque.Paneles
    if (enPaneles) LaunchedEffect(hoy) { try { q.strings(v.central); if (stringsDe(q) == null) q.stringsPasado(v.central, hoy.minusDays(1)) } catch (x: Falla) { v.perdio(q.id, x) } }
    // El día que se mira y el de antes, para que al girar ya esté.
    if (gd != null && !mes && !dormida) LaunchedEffect(gd, ve, hoy) { try { for (f in listOf(ve, ve.minusDays(1))) if (f < hoy && f >= hoy.minusDays(DIAS_ATRAS)) { if (gd == Grafica.Strings) q.stringsPasado(v.central, f) else q.pasado(v.central, f) } } catch (x: Falla) { v.perdio(q.id, x) } }
    // Mientras se cierra, el bisel ya es otra vez del paginador, y un toque lo vuelve a abrir desde donde esté.
    var cerrando by remember(v.vez) { mutableStateOf(false) }; val va = remember(v.vez) { arrayOf<Job?>(null) }
    fun mueve(hasta: Float, luego: () -> Unit = {}) { va[0]?.cancel(); va[0] = a.launch { if (quieto) o.snapTo(hasta) else o.animateTo(hasta, Muelle.normal()); luego() } }
    fun cierra() { cerrando = true; /* Vuelve al día que enseña el bloque mientras se cierra. */ suDia(abierto).let { if (gd != null && ve != it) { dia = it.toEpochDay(); i = null } }; mueve(0f) { abierto = null; mes = false; cerrando = false } }
    fun abre(b: Bloque) { if (abierto != b) { va[0]?.cancel(); a.launch { o.snapTo(0f) }; /* Sin lo de los strings, los paneles abren en lo previsto. */ mes = b == Bloque.Paneles && diaDeStrings(q) == null }; cerrando = false; abierto = b; mueve(1f) }
    fun pulsa(b: Bloque) { val que = b.detalle?.takeIf { hayDetalle(q, b) } ?: return; if (graficaDe(b, false) != null) abre(b) else nav.navigate("ver/$id/$que") }
    fun suelta() = mueve(1f)
    // El día se recorre de veinte en veinte minutos: tres vueltas del bisel.
    val salto = if (g == Grafica.Dia || g == Grafica.Carga) 2 else 1
    fun gira(n: Int): Boolean {
        val x = i; val s = p ?: return false
        if (g?.porDias != true) { val b = s.mueve(x, n * salto); i = b; return b != x }
        // Mientras llega, se espera en él: al llegar se abre por donde se entró.
        if (cuantosDe(g, q, ve) == null) return false
        val antes = Momento(ve, (x ?: s.abre).coerceIn(0, s.n - 1)); val b = antes.gira(n * salto, hoy) { cuantosDe(g, q, it) }; dia = b.dia.toEpochDay(); i = b.i; return b != antes
    }
    val cursor = key(abierto, mes) { haciaF((i ?: p?.abre ?: 0) + 0.5f, Muelle.rapido()) }
    // Al pasar de la medianoche se corre el día entero. En ciento cuarentaicuatroavos: el muelle se para donde ya no se nota.
    val carril = if (gd == null) null else key(abierto) {
        val base = remember { ve }; val d = (ve.toEpochDay() - base.toEpochDay()) * 144f; val s = pasosDe(gd, q, ve); val pasa = haciaF(d, Muelle.bloque()); val mira = haciaF(d + (((i.takeIf { !mes } ?: s.abre) + 0.5f) / (if (gd == Grafica.Strings) s.n else TRAMOS)).coerceAtMost(1f) * 144f, Muelle.rapido())
        Carril(base, ve, { pasa.value / 144 }, { mira.value / 144 }, ve < hoy.minusDays(1) || (ve < hoy && (cuantosDe(gd, q, hoy) ?: 0) > 0)) { n -> if (i == null) i = s.abre; dia = ve.plusDays(n.toLong()).toEpochDay() }
    }
    val m = remember { Muescas(1f) }; val pasoDedo = with(LocalDensity.current) { 14.dp.toPx() }
    LaunchedEffect(e, abierto) { if (abierto != null) snapshotFlow { bloques.getOrNull(e.currentPage) }.first { it != abierto }.let { cierra() } }
    // El dedo hacia la derecha lo va cerrando, y lo deja donde quiera. En Wear OS 6 lo cuenta el sistema; antes, se mide aquí.
    val porSistema = Build.VERSION.SDK_INT > Build.VERSION_CODES.VANILLA_ICE_CREAM
    PredictiveBackHandler(abierto != null && !cerrando) { dedo -> try { dedo.collect { if (!quieto) o.snapTo(1 - it.progress) }; cierra() } catch (x: CancellationException) { suelta(); throw x } }
    val lado = if (porSistema || abierto == null || cerrando) Modifier else Modifier.semantics { horizontalScrollAxisRange = ScrollAxisRange({ 1f }, { 2f }) }.then(if (Build.VERSION.SDK_INT > Build.VERSION_CODES.TIRAMISU) Modifier.systemGestureExclusion() else Modifier)
        .draggable(rememberDraggableState { d -> a.launch { o.snapTo((o.value - d / vista.width).coerceIn(0f, 1f)) } }, Orientation.Horizontal, onDragStopped = { vel -> if (o.value < 0.5f || vel > 900) cierra() else suelta() })

    // ── Los topes: el primero y el último ceden y vuelven ──
    val tira = remember { Animatable(0f) }
    fun topa(haciaAbajo: Boolean) { if (!quieto) a.launch { tira.animateTo(0f, Muelle.rapido(), if (haciaAbajo) -2.6f else 2.6f) } }
    val elastico = remember(e) { object : NestedScrollConnection {
        override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset { val x = tira.value; if (x == 0f || source != NestedScrollSource.UserInput || available.y == 0f || (available.y > 0) == (x > 0)) return Offset.Zero
            val n = (x + available.y / vista.height * 0.4f).let { if ((it > 0) != (x > 0)) 0f else it }; a.launch { tira.snapTo(n) }; return Offset(0f, available.y) }
        override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset { if (available.y == 0f || source != NestedScrollSource.UserInput) return Offset.Zero
            a.launch { tira.snapTo((tira.value + available.y / vista.height * 0.4f * (1 - abs(tira.value) * 4).coerceAtLeast(0f)).coerceIn(-0.22f, 0.22f)) }; return Offset(0f, available.y) }
        override suspend fun onPreFling(available: Velocity): Velocity { if (tira.value == 0f) return Velocity.Zero; a.launch { tira.animateTo(0f, Muelle.rapido()) }; return available }
    } }

    // El bisel deja al paginador asentándose un buen rato, y mientras tanto se queda con los toques. Si ya se ve quieto, el toque vale.
    val alTocar by rememberUpdatedState<(Bloque) -> Unit> { if (abierto == null || cerrando) pulsa(it) }; val vistos by rememberUpdatedState(bloques)
    val sinEsperar = Modifier.pointerInput(e) { awaitEachGesture {
        val d = awaitFirstDown(false, PointerEventPass.Initial); if (!e.isScrollInProgress || abs(e.currentPageOffsetFraction) > 0.06f) return@awaitEachGesture
        while (true) { val c = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == d.id } ?: break; if ((c.position - d.position).getDistance() > viewConfiguration.touchSlop || c.uptimeMillis - d.uptimeMillis > 400) break; if (!c.pressed) { vistos.getOrNull(e.currentPage)?.let(alTocar); break } }
    } }

    CompositionLocalProvider(LocalSitios provides sitios) { Box(Modifier.fillMaxSize().then(sinEsperar).then(lado).nestedScroll(elastico)
        .bisel(e, { abierto != null && !cerrando }, ::topa) { gira(it) }) {
        // En el flujo, los puntos caerían sobre la cifra de la casa.
        VerticalPagerScaffold(e, pageIndicator = { if (bloques.getOrNull(e.currentPage) != Bloque.Flujo) Box(Modifier.graphicsLayer { alpha = 1 - o.value.coerceIn(0f, 1f) }.clipToBounds()) { VerticalPageIndicator(e) } }, pageIndicatorAnimationSpec = PagerScaffoldDefaults.FadeOutAnimationSpec) {
            VerticalPager(e, beyondViewportPageCount = 1, flingBehavior = PagerDefaults.snapFlingBehavior(e, snapAnimationSpec = Muelle.bloque(), snapPositionalThreshold = PagerScaffoldDefaults.HighSnapPositionalThreshold), key = { bloques.getOrNull(it) ?: it }) { n ->
                val b = bloques.getOrNull(n) ?: return@VerticalPager; val seVe = e.currentPage == n && !dormida; val antes = bloques.getOrNull(n - 1); val luego = bloques.getOrNull(n + 1)
                val entra = antes.takeIf { lazo(it, b, q, centro) }; val sale = luego.takeIf { lazo(b, it, q, centro) }
                val paso = remember(e, n, b, entra, sale, quieto) { if (quieto) Paso(null, null, null) { 0f } else Paso(b, entra, sale) { (n - e.currentPage - e.currentPageOffsetFraction).coerceIn(-1f, 1f) } }
                val toca = remember { MutableInteractionSource() }; val hunde = pulsado(toca)
                CompositionLocalProvider(LocalPaso provides paso) {
                    // La capa deshace el desplazamiento del paginador: el bloque está quieto y lo que cambia es él. Los vecinos esperan hechos, sin dibujarse.
                    Box(Modifier.fillMaxSize().graphicsLayer {
                        val t = paso.crudo; val x = tira.value; val h = 1 - 0.035f * hunde.value; translationY = if (abs(t) < 1f) -t * size.height else 0f; alpha = if (abs(paso.t) < 1f) 1f else 0f; scaleX = h; scaleY = h
                        if (x != 0f && abs(t) < 0.5f) { transformOrigin = TransformOrigin(0.5f, if (x > 0) 0f else 1f); scaleY = h * (1 + abs(x) * 0.7f); scaleX = h * (1 - abs(x) * 0.12f); translationY += x * 0.35f * size.height }
                    }) {
                        val detalle = b.detalle?.takeIf { hayDetalle(q, b) }; val suyo = abierto == b
                        val x = if (suyo) Abre({ o.value }, true, i, { cursor.value }, mes, { mes = !mes }, carril) else Cerrado
                        Box(Modifier.fillMaxSize().then(if (suyo) Modifier.draggable(rememberDraggableState { d -> val k = m.gira(-d / pasoDedo, SystemClock.uptimeMillis()); if (k != 0 && gira(k)) vista.paso() }, Orientation.Vertical) else if (detalle == null) Modifier else Modifier.clickable(toca, null, onClickLabel = "Ver más", role = Role.Button) { pulsa(b) })) {
                            when (b) {
                                Bloque.Portada -> Inicio(q, seVe) { nav.navigate("ver/$id/avisos") }
                                Bloque.Urge, Bloque.Avisos -> PaginaAvisos(q, centro.cual.takeIf { entra == Bloque.Portada })
                                Bloque.Flujo -> Flujo(q, seVe, x, when (entra) { Bloque.Portada -> Viene(nodoDe(centro, q)!!, centro.cual); Bloque.Urge -> Viene(Nodo.Calle, null, sitios.de(Bloque.Urge, "insignia")); else -> null })
                                Bloque.Dia -> PaginaDia(q, x); Bloque.Semana -> PaginaSemana(q, x); Bloque.Bateria -> BateriaTanque(q, seVe, x)
                                Bloque.Paneles -> PaginaPaneles(q, seVe, x); Bloque.Inversor -> PaginaInversor(q, seVe); Bloque.Calle -> PaginaCalle(q, x); Bloque.Mas -> Mas(v, q, nav)
                            }
                        }
                    }
                }
            }
        }
    } }
}
/** La gráfica que se abre sobre el propio bloque. Los avisos y el inversor son listas: esos van en su pantalla. */
private fun graficaDe(b: Bloque?, mes: Boolean) = when (b) { Bloque.Flujo -> Grafica.Origen; Bloque.Dia -> Grafica.Dia; Bloque.Semana -> if (mes) Grafica.Mes else Grafica.Semana; Bloque.Bateria -> Grafica.Carga; Bloque.Paneles -> if (mes) Grafica.Dias else Grafica.Strings; Bloque.Calle -> Grafica.Cortes; else -> null }
/** Sin nada dentro, el bloque no se abre. */
private fun hayDetalle(q: Casa, b: Bloque) = when (b) {
    Bloque.Dia -> q.diaAbre?.hayAlgo() == true; Bloque.Bateria -> q.ahora.soc != null && q.diaAbre?.soc?.any { !it.isNaN() } == true; Bloque.Flujo -> q.historia?.origenConsumo?.let { it.solar + it.bateria + it.red + it.generador + it.sinOrigen > 0.05 } == true
    Bloque.Semana -> q.semana?.puntos?.any { it.pv != null } == true; Bloque.Paneles -> hayEspera(q) || diaDeStrings(q) != null; Bloque.Calle -> q.calle?.let { it.motivo == null && it.puntos.isNotEmpty() } == true; Bloque.Inversor -> q.lectura != null; else -> true
}

@Composable private fun Mas(v: Vista, q: Casa?, nav: NavHostController) {
    val a = rememberCoroutineScope(); var seguro by remember { mutableStateOf(false) }; if (seguro) LaunchedEffect(Unit) { delay(4_000); seguro = false }
    val varios = (v.filas?.size ?: 0) > 1
    PaginaMas(if (q != null) q.sistema?.nombre.orEmpty() else v.usuario?.nombre?.ifBlank { null } ?: "Cuenta", buildList {
        if (q != null && varios) { add(Accion(Iconos.Equipos, "Mis sistemas") { nav.popBackStack("raiz", false) }); add(if (v.mio == q.id) Accion(Iconos.Hecho, "En la esfera") { v.fija(null) } else Accion(Iconos.Chincheta, "Poner en la esfera") { v.fija(q.id) }) }
        if (v.aMano) add(Accion(Iconos.Salir, if (seguro) "Toca para salir" else "Salir") { if (seguro) a.launch { v.cierra() } else seguro = true })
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
