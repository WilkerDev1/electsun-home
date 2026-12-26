"""«villa»: dos plantas con piscina. La planta alta es un cajón claro que vuela sobre la terraza; debajo, coralina y vidrio."""
import kit
import math
from mathutils import Vector

import estudio as E
import piezas as Q
from estudio import bloque, muro, pon

ESCENA = dict(id="villa", nombre="Villa", centro=(-.6, -1.6, 3.4), ancho=28.0, sube=.050, suelo=((-.6, -3.0), (14.4, 13.0), .60))


def construir(raiz):
    C = lambda n: kit.coleccion(n, raiz)
    c, j = C("cuerpo"), C("jardin")
    es, co, pi, te, br = E.estuco(suelo=.3), E.coralina(z0=.3), E.losas("piso", (.56, .50, .41), .9, .9), E.madera("teca", "Z"), Q.bronce()
    Q.suelo(j, E.cesped_suelo())
    bloque("plataforma", (-9.2, -6.2, .16), (8.4, 6.0, .30), pi, c)
    bloque("plataforma_b", (-9.0, -6.0, -.05), (8.2, 5.8, .17), E.liso("hueco", (.03, .027, .024), .9), c, 0)
    # Planta baja: núcleo de coralina a la derecha con los equipos, vidrio a la izquierda.
    muro("pb_equipos", "X", 2.4, 7.6, .25, .30, 3.45, co, c, cara=-4.2)
    muro("pb_derecha", "Y", -3.95, 5.4, .25, .30, 3.45, co, c, [(-1.6, .4, .9, 2.9), (2.2, 4.4, .9, 2.9)], cara=7.6)
    E.calado("pb_calado", "Y", 2.22, 4.38, .92, 2.88, 7.55, E.liso("calado", (.62, .56, .47), .8, var=.04), c)
    E.ventana("pb_vent", "Y", -1.6, .4, .9, 2.9, 7.5, c, hojas=2)
    muro("pb_fondo", "X", -6.0, 7.4, .25, .30, 3.45, es, c, cara=5.2)
    muro("pb_izq", "Y", -1.5, 5.2, .25, .30, 3.45, es, c, cara=-5.75)
    muro("pb_div", "Y", -3.95, 5.2, .2, .30, 3.45, es, c, cara=2.6)
    E.ventana("pb_sala", "X", -5.75, 2.4, .30, 3.30, -1.5, c, hojas=6, prof=.12)
    kit.cajas("pb_pilares", [((x, -5.35, 1.87), (.16, .16, 3.15)) for x in (-5.6, -1.6)], br, c, bisel=0)
    # Forjado y planta alta, retranqueada a la derecha y volada a la izquierda.
    bloque("forjado", (-7.4, -5.8, 3.42), (7.9, 5.6, 3.74), Q.remate(), c)
    cb = Q.Cubierta(-7.9, 5.9, -5.4, 11.0, 6.95, 9).hacer(C("cubierta"))
    zt = lambda u: cb.bajo(u) + .02
    muro("pa_marco", "Y", -4.6, 5.2, .28, 3.74, zt, es, c, [(-2.6, -.9, 4.2, 6.2)], cara=5.2)
    E.ventana("pa_vd", "Y", -2.6, -.9, 4.2, 6.2, 5.1, c, hojas=2)
    muro("pa_izq", "Y", -4.6, 5.2, .28, 3.74, zt, es, c, cara=-6.9)
    muro("pa_fondo", "X", -7.1, 5.0, .25, 3.74, cb.bajo(4.9) + .02, es, c, cara=4.9)
    muro("pa_macizo", "X", 1.9, 4.92, .25, 3.74, cb.bajo(-3.6) + .06, es, c, cara=-3.6)
    E.ventana("pa_vidrio", "X", -6.9, 1.9, 3.74, 6.55, -3.0, c, hojas=6, prof=.12)
    bloque("pa_dintel", (-6.9, -3.0, 6.55), (1.9, -2.8, cb.bajo(-3.0) + .04), es, c, 0)
    for a, b in ((-6.8, -4.6), (-.6, 1.8)):
        Q.lamas(c, "pa_lamas", "X", a, b, 3.80, cb.bajo(-4.4), -4.4)
    Q.baranda(c, "pa_baranda", [(-7.2, -5.6), (7.7, -5.6), (7.7, 5.2)], 3.74)
    # Piscina con borde infinito hacia el frente.
    pie = E.coralina("brocal", (.60, .53, .42), .8, .8, eje="XY")
    bloque("piscina_vaso", (-9.2, -11.0, -.1), (.8, -6.4, .30), pie, j)
    bloque("piscina", (-8.9, -11.02, .0), (.5, -6.7, .315), E.agua(), j, 0)
    bloque("deck", (.8, -9.6, .05), (5.2, -6.2, .28), E.madera("teca", "X"), j)
    for i, y in enumerate((-8.9, -7.9, -6.9)):
        kit.cajas(f"tumbona{i}", [((3.0, y, .50), (1.3, .62, .16)), ((2.1, y, .68), (.74, .60, .12), __import__("mathutils").Matrix.Rotation(.6, 3, "Y"))], E.liso("tela_crudo", (.60, .55, .47), .95), j, bisel=.03)
    for i in range(4):
        bloque(f"paso{i}", (5.7, -7.4 - i * .95, .0), (7.5, -6.7 - i * .95, .07), pi, j)
    a, b = E.palma_real("palma_a", 8.6, 3, 15, 3.0), E.palma_real("palma_b", 7.4, 8, 14, 2.8)
    for k, x, y, r in ((a, -10.4, -.5, .4), (b, -11.0, 2.8, 2), (a, -8.6, 6.6, 3), (b, 5.6, 9.6, 1), (b, 1.6, 9.4, 4)):
        pon(k, x, y, 0, 1.1, r, j)
    p = E.platanera("plat_a", 2.6, 2)
    for x, y, r in ((9.0, 1.4, 0), (9.6, 2.8, 2), (-10.0, -4.0, 1)):
        pon(p, x, y, 0, 1, r, j)
    f, e = E.espada("fuente", .75, 6, 60, .006, None, .85), E.espada("lengua", .7, 4, 20, .034, None, .25)
    for i in range(9):
        pon(e if i % 2 else f, 8.75, -5.0 + i * .75, 0, 1.2, i, j)
    pv = E.paneles(C("paneles"), cb.M, 10, 4, s0=.55, x0=-6.75)
    eq = E.pared_equipos(E.columnas(raiz), Vector((4.0, -4.2, .30)), 1.12, z_inv=1.84, dc=(-1.05, 2.72), tab=1.42, med=2.12, mods=2)
    return Q.flujos(pv, eq, Vector((8.5, -10.5, .03)), Vector((-1.6, -1.6, 2.0)), [cb.M @ Vector((2.8, .5, .16)), Vector((2.82, -4.3, 3.6))])
