"""«villa»: dos plantas con piscina. La planta alta es un cajón claro que vuela sobre la terraza; debajo, coralina y vidrio, y un
borde infinito que derrama hacia el jardín."""
import math

import kit
from mathutils import Vector

import estudio as E
import muebles as U
import piezas as Q
from estudio import area, bloque, foco, muro, pon

ESCENA = dict(id="villa", nombre="Villa", centro=(-.75, -1.9, 3.3), ancho=27.6, sube=.055, suelo=((.0, -2.6), (14.7, 13.3), .64))
K = 1.36                                       # los equipos, algo mayores que en la casa: hay pared y se leen en el teléfono
O = Vector((4.22, -4.2, .30))
XB = O.x - 1.05 * K


def cuerpo(c, cb):
    es, co, pi, br, te = E.estuco(suelo=.3), E.coralina(z0=.3), E.losas("piso", (.56, .50, .41), .9, .9), Q.bronce(), E.madera("teca", "Z")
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
    kit.cajas("pb_pilares", [((x, -5.0, 1.87), (.14, .14, 3.15)) for x in (-5.6, -1.6)], br, c, bisel=.004)
    # Forjado con cielo de teca y planta alta, retranqueada a la derecha y volada a la izquierda.
    bloque("forjado", (-7.4, -5.42, 3.44), (7.9, 5.6, 3.74), Q.remate(), c)
    bloque("cielo_t", (-7.3, -5.32, 3.415), (7.8, -1.5, 3.445), E.madera("teca", "X"), c, 0)
    zt = lambda u: cb.bajo(u) + .02
    muro("pa_marco", "Y", -4.6, 5.2, .28, 3.74, zt, es, c, [(-2.6, -.9, 4.2, 6.2), (1.3, 3.9, 5.2, 6.4)], cara=5.2)
    E.ventana("pa_vd", "Y", -2.6, -.9, 4.2, 6.2, 5.1, c, hojas=2)
    E.calado("pa_calado", "Y", 1.32, 3.88, 5.22, 6.38, 5.15, E.liso("calado", (.62, .56, .47), .8, var=.04), c, paso=.32)
    muro("pa_izq", "Y", -4.6, 5.2, .28, 3.74, zt, es, c, cara=-6.9)
    muro("pa_fondo", "X", -7.1, 5.0, .25, 3.74, cb.bajo(4.9) + .02, es, c, cara=4.9)
    muro("pa_macizo", "X", 1.9, 4.92, .25, 3.74, cb.bajo(-3.6) + .06, es, c, cara=-3.6)
    muro("pa_div", "Y", -2.9, 4.9, .16, 3.74, zt, es, c, cara=-2.2)
    E.ventana("pa_vidrio", "X", -6.9, 1.9, 3.74, 6.55, -3.0, c, hojas=6, prof=.12)
    bloque("pa_dintel", (-6.9, -3.0, 6.55), (1.9, -2.8, cb.bajo(-3.0) + .04), es, c, 0)
    for a, b in ((-6.8, -5.0), (-.6, 1.8)):
        Q.lamas(c, "pa_lamas", "X", a, b, 3.80, cb.bajo(-4.4), -4.4, .13)
    kit.cajas("pa_guia", [((-2.5, -4.4, 3.765), (8.8, .09, .04))], br, c, bisel=0)
    Q.baranda(c, "pa_baranda", [(-7.25, -5.28), (7.75, -5.28), (7.75, 5.3)], 3.74)
    kit.cajas("bajante_pa", [((XB, -3.63, (3.74 + cb.bajo(-3.6)) / 2), (.052, .052, cb.bajo(-3.6) - 3.70))], E.liso("tubo_z", (.30, .303, .314), .34, 1.0), c, bisel=.02, seg=4)


def interior(c):
    nog = E.madera("nogal", "Z", (.20, .105, .055))
    z = .30
    bloque("piso_int", (-5.75, -1.4, z), (2.4, 5.2, z + .004), E.losas("piso_int", (.54, .48, .39), .9, .9, rug=(.14, .26)), c, 0)
    kit.cajas("panel_fondo", [((-5.55 + .30 * i, 5.17, 1.86), (.292, .04, 3.1)) for i in range(14)], nog, c, bisel=.003)
    U.alfombra(c, -3.7, 1.1, z, 3.3, 2.4)
    U.sofa(c, -3.7, 2.4, z, 0, 2.9, chaise=-1)
    pon(E.trae("modern_coffee_table_01", unir=True)[0], -3.6, .9, z, 1.0, 0, c)
    pon(E.trae("modern_arm_chair_01", unir=True)[0], -1.9, .6, z, 1.0, math.radians(110), c)
    pon(E.trae("modern_arm_chair_01", unir=True)[0], -5.2, .5, z, 1.0, math.radians(-110), c)
    U.cocina(c, .75, 5.17, z, 3.0)
    U.mesa(c, .6, .4, z, math.pi / 2, 2.3, .95, 3)
    U.lamparas(c, [(.6, -.25, 2.25), (.6, .4, 2.40), (.6, 1.05, 2.25)], w=12, r=.13, techo=3.42)
    pon(E.trae("potted_plant_02", unir=True)[0], -5.35, -.95, z, 1.25, 1, c)
    Q.cortina(c, 2.0, 2.38, -1.2, z, 3.25)
    # Planta alta: dos dormitorios.
    z = 3.74
    bloque("piso_pa", (-6.9, -2.9, z), (4.9, 4.9, z + .004), E.madera("nogal", "X", (.26, .15, .085)), c, 0)
    kit.cajas("panel_pa", [((-6.7 + .30 * i, 2.92, z + 1.45), (.292, .05, 2.9)) for i in range(38)], nog, c, bisel=.003)
    Q.cama(c, -4.6, 1.3, z), Q.cama(c, .3, 1.3, z)
    U.lamparas(c, [(-6.0, 2.3, z + 1.5), (-3.2, 2.3, z + 1.5), (-1.1, 2.3, z + 1.5), (1.7, 2.3, z + 1.5)], w=8, r=.10, techo=z + 3.2)
    Q.cortina(c, -4.8, -4.0, -2.6, z, 6.5), Q.cortina(c, -2.1, -1.2, -2.6, z, 6.5), Q.cortina(c, -2.5, -2.0, 4.95, 4.1, 6.3, "Y")


def paisaje(j):
    pi, pie = E.losas("piso", (.56, .50, .41), .9, .9), E.coralina("brocal", (.60, .53, .42), .8, .8, eje="XY")
    x0, x1, y0, y1, b = -9.2, .8, -10.8, -6.2, .30
    # Piscina: el agua llega al filo por delante y cae a un canal.
    for i, (p, q) in enumerate((((x0, y1 - .02), (x1, y1 + .02)), ((x0, y0 + .1), (x0 + b, y1)), ((x1 - b, y0 + .1), (x1, y1)))):
        bloque(f"brocal{i}", (*p, -.1), (*q, .30), pie, j, .012)
    bloque("vaso_f", (x0, y0 + .02, -.1), (x1, y0 + .10, .275), pie, j, .01)
    bloque("piscina", (x0 + b - .01, y0 - .005, .0), (x1 - b + .01, y1, .285), E.agua("agua_luz", focos=[(-7.8, -6.6), (-5.4, -6.6), (-3.0, -6.6), (-.6, -6.6)]), j, 0)
    bloque("canal", (x0 - .1, y0 - .55, -.05), (x1 + .1, y0 - .10, .05), pie, j, .01)
    bloque("canal_a", (x0, y0 - .46, .0), (x1, y0 - .19, .056), E.agua(), j, 0)
    bloque("deck", (.8, -9.4, .10), (5.4, -6.2, .28), E.madera("teca", "X"), j, .006)
    bloque("deck_b", (.9, -9.3, -.05), (5.3, -6.2, .11), E.liso("hueco", (.03, .027, .024), .9), j, 0)
    for y in (-8.75, -7.85, -6.95):
        U.tumbona(j, 2.6, y, .28, 0)
    # Sombrilla de lona sobre las tumbonas.
    kit.cilindro("somb_m", .03, 2.5, (1.35, -8.9, 1.5), E.madera("teca", "Z"), j, lados=16)
    kit.cilindro("somb_t", 1.35, .42, (1.35, -8.9, 2.62), E.liso("lona", (.66, .61, .52), .9, var=.03), j, lados=8, bisel=.01, r2=.03)
    pasos = [(6.6 + .05 * i * i, -6.75 - .78 * i) for i in range(6)]
    for i, (x, y) in enumerate(pasos):
        bloque(f"paso{i}", (x - .85, y - .29, -.02), (x + .85, y + .29, .065), pi, j, .01)
    # Terraza: comedor y butacas.
    pon(E.trae("mid_century_lounge_chair", unir=True)[0], -4.7, -3.3, .30, .95, math.radians(30), j)
    pon(E.trae("mid_century_lounge_chair", unir=True)[0], -3.3, -3.2, .30, .95, math.radians(-28), j)
    kit.cilindro("mesita", .26, .40, (-4.0, -2.9, .50), E.madera("teca", "Z"), j, lados=40, bisel=.01)
    U.mesa(j, .2, -3.3, .30, 0, 2.2, .95, 3)
    pon(E.trae("potted_plant_01", unir=True)[0], 2.0, -4.6, .30, 1.0, 2, j)
    Q.verde(j, ESCENA, [(-9.35, -11.45, .95, -6.1), (.8, -9.4, 5.4, -6.1), (-9.3, -6.3, 8.5, 6.1), (8.4, -5.6, 9.6, 5.9)] + [(x - .85, y - .29, x + .85, y + .29) for x, y in pasos])
    bloque("arriate", (8.4, -5.6, -.05), (9.5, 5.9, .05), E.tierra(), j, 0)
    P = Q.plantas()
    a, b_ = E.palma_real("palma_a", 8.6, 3, 15, 3.0), E.palma_real("palma_b", 7.4, 8, 14, 2.8)
    for k, x, y, r in ((a, -10.6, -1.0, .4), (b_, -11.2, 2.4, 2), (a, -8.9, 7.4, 3), (b_, 5.9, 9.4, 1)):
        pon(k, x, y, 0, 1.05, r, j)
    Q.corro(j, P["le"], Q.fila((8.75, -5.3), (8.75, 1.0), 13), (1.1, 1.5))
    Q.corro(j, P["fu"], Q.fila((9.25, -5.0), (9.3, .6), 7) + [(-9.8, -5.6), (-9.9, -7.4), (-9.7, -9.4), (-9.6, -10.9), (5.9, -9.5), (6.0, -8.7), (1.3, -10.0), (2.6, -9.95), (3.9, -9.9)], (.9, 1.3))
    Q.corro(j, P["an"] + P["ca"], [(9.1, 1.6), (9.4, 2.4), (8.9, 3.0), (9.5, 3.8), (9.0, 4.6), (-9.9, -4.6), (-10.3, -3.6), (-9.8, -2.6), (-10.6, -2.2)], (1.6, 2.3))
    Q.corro(j, P["he"], [(9.6, 1.9), (9.7, 3.2), (-10.6, -4.9), (-9.7, -1.4)], (1.2, 1.6))
    Q.corro(j, P["pl"], [(9.4, 5.2), (10.3, 4.8), (-10.6, -3.2), (-10.0, .8)], (.95, 1.15))
    Q.corro(j, P["tr"], [(8.95, -5.35), (-9.8, -5.0)], (.9, 1.15))
    Q.balizas(j, [(5.75, -7.0), (7.75, -8.6), (6.0, -10.3)])


def luces(c, cb):
    area("sala1", (-3.6, 1.6, 3.36), (-3.6, 1.6, 0), (3.4, 2.6), 300)
    area("sala2", (.6, 1.6, 3.36), (.6, 1.6, 0), (1.6, 3.4), 210)
    area("fondo", (-1.6, 4.8, 3.36), (-1.6, 5.2, 1.4), (7.4, .10), 170, E.CALIDA)
    area("servicio", (6.4, -.8, 3.2), (6.4, -.8, 0), (1.2, 2.2), 95)
    area("servicio2", (6.4, 3.3, 3.2), (6.4, 3.3, 0), (1.2, 2.2), 110)
    for n, x in (("d1", -4.6), ("d2", .1)):
        area(n, (x, .4, 6.6), (x, .4, 3.7), (2.6, 2.4), 210)
        area(n + "f", (x, 2.7, 6.5), (x, 2.95, 5.0), (3.6, .10), 80, E.CALIDA)
    area("d3", (3.6, -1.6, 6.2), (5.1, -1.7, 5.0), (1.2, 1.4), 70)
    area("d4", (3.6, 2.6, 6.4), (5.1, 2.6, 5.6), (1.0, 2.0), 80)
    Q.linea_led(c, "equipos", 2.5, 7.5, -4.62, 3.405, 125, (5.0, -4.22, 0))
    Q.linea_led(c, "terraza", -7.0, 2.2, -4.9, 3.405, 120, (-2.4, -4.2, 0))
    Q.linea_led(c, "alero_pa", 2.0, 4.8, -4.25, cb.bajo(-4.25) - .008, 48, (3.4, -3.62, 3.7))
    area("galeria_pa", (-2.5, -4.0, cb.bajo(-4.0) - .03), (-2.5, -4.0, 0), (8.0, .08), 55, capa="exterior")
    area("zocalo", (6.9, -6.15, .12), (6.9, -7.2, 0), (2.8, .04), 8, E.CALIDA, "exterior")
    area("zocalo_d", (8.42, 0, .12), (9.6, 0, 0), (.04, 11), 20, E.CALIDA, "exterior")
    area("deck_l", (3.1, -9.32, .10), (3.1, -10.4, 0), (4.3, .04), 9, E.CALIDA, "exterior")
    for i, (x, y, h) in enumerate(((-10.6, -1.0, 6.5), (-11.2, 2.4, 5.6), (5.9, 9.4, 6.4))):
        foco(f"palma{i}", (x + .3, y - .8, .08), (x, y, h), 1050, 44, E.CALIDA2)
    for i, y in enumerate((-2.9, 1.2)):
        foco(f"muro_d{i}", (8.0, y, .12), (7.62, y, 2.8), 34, 78, E.CALIDA)


def construir(raiz):
    C = lambda n: kit.coleccion(n, raiz)
    cb = Q.Cubierta(-7.9, 5.9, -5.4, 11.0, 6.95, 9).hacer(C("cubierta"))
    cuerpo(C("cuerpo"), cb), interior(C("interior")), paisaje(C("jardin")), luces(C("luminarias"), cb)
    pv = E.paneles(C("paneles"), cb.M, 10, 4, s0=.50, x0=-6.78)
    eq = E.pared_equipos(E.columnas(raiz), O, K, z_inv=1.80, dc=(-1.05, 3.115 / K), tab=1.42, med=2.10, mods=2)
    y = -3.68
    sube = [*E.ruta_paneles(pv, XB), Vector((XB, y, cb.bajo(y) - .03)), Vector((XB, y, 3.80)), Vector((XB, y, 3.60)), Vector((XB, -4.3, 3.60))]
    t = eq["rutas"]["casa"][-1]
    return Q.flujos(pv, eq, Vector((-1.6, -1.6, 2.0)), sube, [Vector((t.x, t.y, 3.60)), Vector((t.x, -1.0, 3.60)), Vector((-1.6, -1.0, 3.60))])
