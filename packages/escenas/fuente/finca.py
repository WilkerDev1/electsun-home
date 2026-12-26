"""«finca»: casa de campo con galería corrida y techo a dos aguas, paneles en suelo junto a un cobertizo y palmas reales."""
import kit
import math
from mathutils import Matrix, Vector

import estudio as E
import piezas as Q
from estudio import bloque, muro, pon

ESCENA = dict(id="finca", nombre="Finca", centro=(.4, -2.4, 2.3), ancho=30.5, sube=.070, suelo=((.6, -3.6), (16.2, 15.0), .60))


def dos_aguas(col, n, x0, x1, y0, y1, z, zc, m):
    """Techo de zinc a dos aguas con la cumbrera a lo largo de X y canto fino."""
    ym = (y0 + y1) / 2
    e = .10
    E.prisma(n, [(y0, z), (ym, zc), (y1, z), (y1, z - e), (ym, zc - e), (y0, z - e)], "X", x0, x1, m, col, .01)
    a = math.atan2(zc - z, ym - y0)
    l = math.hypot(zc - z, ym - y0)
    k = round((x1 - x0) / .42)
    for s in (-1, 1):
        o = kit.cajas(n + "_nerv", [((x0 + (x1 - x0) * i / k, l / 2, .02), (.03, l - .02, .04)) for i in range(k + 1)], m, col, bisel=0)
        o.matrix_world = Matrix.Translation((0, y0 if s < 0 else y1, z)) @ Matrix.Rotation(0 if s < 0 else math.pi, 4, "Z") @ (Matrix.Rotation(a, 4, "X")) @ (Matrix.Identity(4) if s < 0 else Matrix.Translation((-(x0 + x1), 0, 0)))


def construir(raiz):
    C = lambda n: kit.coleccion(n, raiz)
    c, j = C("cuerpo"), C("jardin")
    es, co, pi, te, br = E.estuco(suelo=.45), E.coralina(z0=0), E.losas("piso", (.52, .42, .33), .5, .5), E.madera("teca", "Z"), Q.bronce()
    Q.suelo(j, E.cesped_suelo())
    zi = E.chapa()
    # Casa: cuerpo encalado sobre zócalo de piedra, galería en el frente y el costado.
    bloque("zocalo", (-11.6, -3.4, -.05), (-.2, 6.6, .42), co, c, .02)
    bloque("piso", (-11.7, -3.5, .40), (-.1, 6.7, .47), pi, c)
    H = 3.25
    hue = [(-9.6, -8.4, 1.25, 2.75), (-7.2, -5.6, .47, 2.85), (-4.6, -3.4, 1.25, 2.75)]
    muro("frente", "X", -11.0, -2.4, .22, .47, H + .5, es, c, hue, cara=-1.0)
    muro("der", "Y", -.78, 5.8, .22, .47, lambda u: H + .5, es, c, [(.6, 1.8, 1.25, 2.75), (3.4, 4.6, 1.25, 2.75)], cara=-2.4)
    muro("fondo", "X", -11.0, -2.62, .22, .47, H + .5, es, c, cara=5.6)
    muro("izq", "Y", -.78, 5.6, .22, .47, H + .5, es, c, cara=-10.78)
    for i, (a, b, z0, z1) in enumerate(hue):
        if z0 > 1:
            E.ventana(f"v{i}", "X", a, b, z0, z1, -.95, c, hojas=2)
            for s, u in ((-1, a), (1, b)):
                kit.cajas(f"post{i}{s}", [((u + s * .33, -1.04, z0 + .10 + .118 * q), (.62, .03, .10)) for q in range(13)], te, c, bisel=0)
        else:
            Q.lamas(c, "puerta", "X", a + .06, b - .06, z0, z1, -.92, .12, prof=.05, ancho=.115)
    for a, b in ((.6, 1.8), (3.4, 4.6)):
        E.ventana("vd", "Y", a, b, 1.25, 2.75, -2.46, c, hojas=2)
    dos_aguas(C("cubierta"), "techo", -12.2, -1.7, -1.6, 6.4, 3.7, 6.0, zi)
    E.prisma("hastial", [(-1.0, 3.6), (5.8, 3.6), (2.4, 5.62)], "X", -2.62, -2.42, es, c, 0)
    # Faldón de la galería, más tendido.
    g = Q.Cubierta(-12.4, .3, -3.95, 2.62, 2.98, 15, .10).hacer(C("cubierta"), "gal", .42)
    P = [(x, -3.25) for x in (-11.4, -8.65, -5.9, -3.15, -.4)]
    kit.cajas("pies", [((x, y, (.47 + g.bajo(y)) / 2), (.15, .15, g.bajo(y) - .47)) for x, y in P], te, c, bisel=.006)
    kit.cajas("barandal", [((-10.0 + 2.75 * i * 1.0, -3.25, z), (2.55, .05, .06)) for i in (0, 2, 3) for z in (.62, 1.32)] + [((-11.2 + 2.75 * i + .15 * q, -3.25, .97), (.035, .035, .66)) for i in (0, 2, 3) for q in range(17)], te, c, bisel=0)
    kit.cajas("escalones", [((-6.4, -3.7 - .3 * i, .32 - .15 * i), (2.0, .32, .15)) for i in range(3)], pi, c, bisel=.01)
    # Cobertizo: la nave pequeña con los equipos en su pared, junto a los paneles.
    n = Q.Cubierta(2.6, 10.6, -.4, 6.2, 3.35, 10, .14).hacer(C("cubierta"), "nave")
    zt = lambda u: n.bajo(u) + .02
    muro("nave_f", "X", 3.0, 7.3, .22, 0, n.bajo(.2) + .03, co, c, cara=.2)
    muro("nave_d", "Y", .42, 5.4, .2, 0, zt, es, c, [(1.6, 4.2, 0, 2.6)], cara=10.2)
    muro("nave_t", "X", 3.0, 10.0, .2, 0, n.bajo(5.2) + .02, es, c, cara=5.2)
    muro("nave_i", "Y", .42, 5.2, .2, 0, zt, es, c, cara=3.2)
    Q.lamas(c, "nave_p", "X", 7.4, 10.1, .03, n.bajo(.3), .3, .125, prof=.05, ancho=.118)
    # Paneles en suelo: dos mesas inclinadas 15° sobre pies hincados.
    pvs = []
    for k, (y, m) in enumerate(((-6.3, 6), (-11.0, 6))):
        M = Matrix.Translation((6.6, y, .75)) @ Matrix.Rotation(math.radians(15), 4, "X")
        pvs.append(E.paneles(C("paneles"), M, m, 2, 0, alza=.10))
        w = pvs[-1]["ancho"]
        kit.cajas(f"mesa{k}", [((6.6 - w / 2 + .7 + (w - 1.4) * i / 3, y + s, (.75 + s * math.tan(math.radians(15))) / 2), (.09, .09, .75 + s * math.tan(math.radians(15)))) for i in range(4) for s in (.6, 2.75)], E.liso("anodizado", (.50, .505, .52), .34, 1.0, .03), C("paneles"), bisel=0)
    # Conuco, cerca, palmas y un mango.
    p = E.platanera("plat_a", 2.6, 2)
    for i in range(7):
        pon(p, -9.6 + 1.75 * (i % 4) + .4 * (i // 4), 9.0 + 1.9 * (i // 4), 0, 1, i, j)
    f = E.espada("maiz", .8, 6, 26, .018, None, .7)
    for a in range(4):
        for b in range(10):
            pon(f, -11.0 + b * .62, -7.4 - a * 1.0, 0, .8, a * b, j)
    kit.cajas("surcos", [((-8.2, -7.4 - a, .03), (6.6, .5, .14)) for a in range(4)], E.tierra(), j, bisel=.05)
    kit.cajas("cerca", [((-13 + 2.0 * i, -12.2 + .02 * i, .6), (.10, .10, 1.2)) for i in range(8)] + [((-6, -12.15, z), (14.2, .05, .10)) for z in (.45, .95)], te, j, bisel=0)
    a_, b_ = E.palma_real("palma_a", 8.6, 3, 15, 3.0), E.palma_real("palma_b", 7.4, 8, 14, 2.8)
    for k, x, y, r in ((a_, -13.0, .6, .4), (b_, -14.0, 4.2, 2), (a_, 1.0, 9.6, 1), (b_, 4.0, 11.4, 4)):
        pon(k, x, y, 0, 1.15, r, j)
    Q.arbol(j, 7.0, 10.2, 6.4, 2.9, 5)
    eq = E.pared_equipos(E.columnas(raiz), Vector((4.75, .2, 0)), 1.12, z_inv=1.86, dc=(-1.05, 2.62), tab=1.36, med=1.98)
    return Q.flujos(pvs[0], eq, Vector((12.6, -4.0, .03)), Vector((-6.4, -1.0, 1.9)), [Vector((3.6, -3.0, .4)), Vector((3.6, -.2, .03))])
