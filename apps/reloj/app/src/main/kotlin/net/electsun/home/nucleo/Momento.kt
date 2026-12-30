package net.electsun.home.nucleo

import java.time.LocalDate

/** Hasta dónde se va hacia atrás. */ const val DIAS_ATRAS = 30L
/** El último paso de un día que aún no ha llegado: se ajusta cuando llega. */ const val AL_FINAL = 1_000_000

/** Lo que se mira en una gráfica de días seguidos: el día y su paso. */
data class Momento(val dia: LocalDate, val i: Int) {
    /**
     * Gira [n] pasos; pasada la medianoche sigue en el día de al lado. [cuantos] dice los pasos de un día: 0, no tiene lecturas, y se para en él un paso;
     * nulo, aún no ha llegado, y de él no se pasa. A hoy se vuelve solo si ya tiene algo.
     */
    fun gira(n: Int, hoy: LocalDate, cuantos: (LocalDate) -> Int?): Momento {
        var d = dia; var hay = (cuantos(d) ?: return this).coerceAtLeast(1); var b = i.coerceIn(0, hay - 1) + n
        while (b < 0) {
            if (d <= hoy.minusDays(DIAS_ATRAS)) return Momento(d, 0)
            d = d.minusDays(1); hay = cuantos(d) ?: return Momento(d, AL_FINAL); if (hay == 0) return Momento(d, 0); b += hay
        }
        while (b >= hay) {
            val c = if (d < hoy) cuantos(d.plusDays(1)) else 0
            if (d >= hoy || (d.plusDays(1) == hoy && (c ?: 0) == 0)) return Momento(d, hay - 1)
            d = d.plusDays(1); if (c == null || c == 0) return Momento(d, 0); b -= hay; hay = c
        }
        return Momento(d, b)
    }
}
