"""«comercio»: local de una planta alta, todo vidrio al frente, con una cochera solar que prolonga su cubierta sobre el parqueo."""
import kit
import math
from mathutils import Vector

import estudio as E
import piezas as Q
from estudio import bloque, muro, pon

ESCENA = dict(id="comercio", nombre="Comercio", centro=(2.6, -3.0, 2.6), ancho=34.0, sube=.060, suelo=((3.2, -4.6), (18.6, 17.0), .64))


def construir(raiz):
    C = lambda n: kit.coleccion(n, raiz)
    c, j = C("cuerpo"), C("jardin")
    es, co, pi, br = E.estuco(suelo=.2), E.coralina(z0=.2, pw=1.2, ph=.6), E.losas("piso", (.52, .47, .40), 1.2, 1.2), Q.bronce()
    Q.suelo(j, E.cesped_suelo())
    bloque("asfalto", (3.4, -14.0, -.05), (20.4, -.4, .05), E.liso("asfalto", (.075, .073, .07), .85, var=.05), j, 0)
    bloque("plaza", (-12.2, -10.2, -.05), (3.4, -3.8, .12), pi, j)
    bloque("base", (-12.0, -4.6, -.05), (5.2, 6.2, .20), pi, c)
    # Local: vidrio de 4,2 m entre dos muros de coralina.
    cb = Q.Cubierta(-12.0, 5.4, -5.6, 11.8, 4.95, 5, .30).hacer(C("cubierta"), paso=.55)
    zt = lambda u: cb.bajo(u) + .02
    muro("izq", "Y", -4.2, 5.6, .35, .20, zt, co, c, cara=-10.65)
    muro("der", "Y", -4.2, 5.6, .35, .20, zt, co, c, cara=4.6)
    muro("fondo", "X", -10.65, 4.25, .25, .20, cb.bajo(5.4) + .02, es, c, cara=5.3)
    E.ventana("escaparate", "X", -10.65, -.9, .20, 4.30, -3.4, c, hojas=6, marco=.07, prof=.14)
    muro("frente_m", "X", -.9, 4.25, .3, .20, cb.bajo(-3.6) + .04, co, c, cara=-3.6)
    bloque("friso", (-10.65, -3.4, 4.30), (-.9, -3.1, cb.bajo(-3.4) + .04), br, c, 0)
    kit.cajas("pilares", [((x, -5.2, (.2 + cb.bajo(-5.2)) / 2), (.14, .14, cb.bajo(-5.2) - .2)) for x in (-11.2, -7.8, -4.4, -1.0)], br, c, bisel=0)
    Q.lamas(c, "lamas", "X", -10.6, -8.2, 2.9, 4.3, -3.6, .16)
    # Interior: mostradores y estantes.
    kit.cajas("estantes", [((x, 1.6 + 1.9 * k, 1.1), (3.2, .5, 1.8)) for x in (-8.2, -4.2) for k in (0, 1)], E.madera("teca", "X"), c, bisel=0)
    kit.cajas("mesas", [((x, -1.2, .62), (1.8, .9, .85)) for x in (-8.6, -5.6, -2.6)], E.madera("teca", "X"), c, bisel=.01)
    # Cochera solar: dos pórticos en Y y el campo de paneles como techo.
    M = Q.Cubierta(7.6, 19.2, -12.4, 6.2, 2.95, 9, .14)
    pies = (9.0, 13.4, 17.8)
    kit.cajas("coch_pies", [((x, -8.8, (M.bajo(-8.8)) / 2), (.22, .30, M.bajo(-8.8))) for x in pies], br, c, bisel=.01)
    o = kit.cajas("coch_vigas", [((x, 3.1, -.16), (.16, 6.0, .26)) for x in pies] + [((13.4, s, -.02), (11.5, .08, .14)) for s in (.35, 1.5, 3.1, 4.6, 5.85)], br, c, bisel=0)
    o.matrix_world = M.M
    kit.cajas("lineas", [((7.9 + 2.78 * i, -9.4, .056), (.10, 5.0, .008)) for i in range(5)], E.liso("pintura_l", (.62, .60, .56), .7), j, bisel=0)
    Q.coche(j, 9.3, -9.5, math.pi / 2, (.55, .54, .52)), Q.coche(j, 14.8, -9.4, math.pi / 2, (.08, .10, .15))
    a, b = E.palma_real("palma_a", 7.6, 3, 15, 2.9), E.palma_real("palma_b", 6.4, 8, 14, 2.7)
    for k, x, y, r in ((a, -13.2, -5.4, .4), (b, -13.8, -1.6, 2), (a, -6.0, 8.6, 1), (b, 2.8, 8.4, 4), (b, 12.6, 3.6, 3)):
        pon(k, x, y, 0, 1.1, r, j)
    bloque("jardinera", (-11.8, -8.6, .1), (-8.6, -7.6, .55), co, j)
    f = E.espada("fuente", .75, 6, 60, .006, None, .85)
    for i in range(5):
        pon(f, -11.4 + i * .62, -8.1, .5, 1.1, i, j)
    pv = E.paneles(C("paneles"), M.M, 10, 3, s0=.42, x0=13.4 - 5 * E.MW - 4.5 * E.GAP, alza=.09)
    pv2 = E.paneles(C("paneles"), cb.M, 12, 4, s0=2.2, x0=-9.6)
    eq = Q.equipos_ci(E.columnas(raiz), Vector((-.45, -3.6, .20)), 0, 2, 1)
    return Q.flujos(pv2, eq, Vector((5.0, -12.4, .05)), Vector((-4.6, -3.4, 2.4)), [cb.M @ Vector((.1, .4, .1)), Vector((.1, -3.8, 4.4))])
