package net.electsun.home.fuera

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import androidx.annotation.DrawableRes
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationText
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.LongTextComplicationData
import androidx.wear.watchface.complications.data.MonochromaticImage
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.RangedValueComplicationData
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingComplicationDataSourceService
import net.electsun.home.Principal
import net.electsun.home.R
import net.electsun.home.datos.Casa
import net.electsun.home.nucleo.*

/** Lo que cabe en un hueco de la esfera. [parte]: de 0 a 1, para las que llevan arco. */
class Hueco(@param:DrawableRes val icono: Int, val texto: String, val titulo: String?, val dice: String, val parte: Float? = null)

fun abre(ctx: Context): PendingIntent = PendingIntent.getActivity(ctx, 0, Intent(ctx, Principal::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
private fun t(s: String): ComplicationText = PlainComplicationText.Builder(s).build()

/** Una complicación: qué enseña y con qué ejemplo se elige. */
abstract class Complicacion(private val hueco: (Casa) -> Hueco, private val muestra: Hueco) : SuspendingComplicationDataSourceService() {
    override fun getPreviewData(type: ComplicationType) = arma(type, muestra)
    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData? =
        // Nulo deja lo que ya había: un fallo pasajero no borra el último dato.
        (Fuera.lee(this)?.let(hueco) ?: if (Fuera.vacio(this)) Hueco(muestra.icono, NADA, null, "Electsun, abre la app") else null)?.let { arma(request.complicationType, it) }

    private fun arma(tipo: ComplicationType, h: Hueco): ComplicationData? {
        val icono = MonochromaticImage.Builder(Icon.createWithResource(this, h.icono)).build(); val toca = abre(this)
        return when (tipo) {
            ComplicationType.SHORT_TEXT -> ShortTextComplicationData.Builder(t(h.texto), t(h.dice)).setMonochromaticImage(icono).apply { h.titulo?.let { setTitle(t(it)) } }.setTapAction(toca).build()
            ComplicationType.RANGED_VALUE -> RangedValueComplicationData.Builder((h.parte ?: 0f) * 100, 0f, 100f, t(h.dice)).setText(t(h.texto)).setMonochromaticImage(icono).setTapAction(toca).build()
            ComplicationType.LONG_TEXT -> LongTextComplicationData.Builder(t(h.texto), t(h.dice)).setMonochromaticImage(icono).apply { h.titulo?.let { setTitle(t(it)) } }.setTapAction(toca).build()
            else -> null
        }
    }
}

fun deBateria(q: Casa): Hueco { val s = q.ahora.soc; val carga = q.sistema?.situacion?.bateria == "cargando"; return if (q.sistema?.tieneBateria == false) Hueco(R.drawable.ic_bateria, NADA, null, "Sin batería") else Hueco(if (carga) R.drawable.ic_rayo else R.drawable.ic_bateria, if (s == null) NADA else "${pct(s)}%", null, "Batería ${pct(s)} por ciento, ${sentidoBateria(q.ahora.bateria, q.sistema?.situacion?.bateria)}", s?.let { (it / 100).toFloat().coerceIn(0f, 1f) }) }
fun deSol(q: Casa) = Hueco(R.drawable.ic_sol, kw(q.ahora.sol, q.ahora.solCasi), "kW", "El sol da ${kw(q.ahora.sol, q.ahora.solCasi)} kilovatios")
fun deCasa(q: Casa) = Hueco(R.drawable.ic_casa, kw(q.ahora.casa, q.ahora.casaCasi), "kW", "La casa gasta ${kw(q.ahora.casa, q.ahora.casaCasi)} kilovatios")
/** Lo producido hoy contra lo que se esperaba. Sin pronóstico, sin arco. */
fun deHoy(q: Casa): Hueco { val v = q.historia?.totales?.pv; val casi = q.historia?.totales?.pvEstimado; val e = q.pronostico?.hoy?.esperadoKwh?.valor; return Hueco(R.drawable.ic_sol, kwh(v, casi), "kWh", "Hoy el sol dio ${kwh(v, casi)} kilovatios hora", if (v != null && e != null && e > 0) (v / e).toFloat().coerceIn(0f, 1f) else null) }
fun deFrase(q: Casa): Hueco { val s = q.sistema?.situacion; val vieja = q.ahora.vieja; return Hueco(if (s?.calle == "sin_luz") R.drawable.ic_sin_luz else if (vieja) R.drawable.ic_sin_datos else R.drawable.ic_sol, q.frase.ifBlank { NADA }, q.ahora.ms?.takeIf { vieja }?.let { "Leído: ${relojMs(it, q.zona)}" }, q.frase) }

class DeBateria : Complicacion(::deBateria, Hueco(R.drawable.ic_bateria, "87%", null, "Batería 87 por ciento", 0.87f))
class DeSol : Complicacion(::deSol, Hueco(R.drawable.ic_sol, "6.4", "kW", "El sol da 6.4 kilovatios"))
class DeHoy : Complicacion(::deHoy, Hueco(R.drawable.ic_sol, "24.8", "kWh", "Hoy el sol dio 24.8 kilovatios hora", 0.7f))
class DeCasa : Complicacion(::deCasa, Hueco(R.drawable.ic_casa, "2.0", "kW", "La casa gasta 2.0 kilovatios"))
class DeFrase : Complicacion(::deFrase, Hueco(R.drawable.ic_sol, "Con energía solar y cargando la batería", null, "Con energía solar y cargando la batería"))
