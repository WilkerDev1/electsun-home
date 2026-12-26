"""«finca»: casa de campo pintada, con galería corrida, mecedoras y hamaca; al lado, la nave de los equipos y los paneles en el suelo.
Detrás, un flamboyán en flor, los plátanos y las palmas reales; delante, el conuco."""
import math
import random

import bmesh
import kit
from mathutils import Matrix, Vector

import estudio as E
import muebles as U
import piezas as Q
import vehiculos as V
from estudio import area, bloque, foco, muro, pon

ESCENA = dict(id="finca", nombre="Finca", centro=(-.75, -1.7, 2.5), ancho=27.6, sube=.075, suelo=((.3, -2.0), (15.2, 14.0), .66))
K = 1.32
ON = Vector((3.72, .2, 0))
NAVE = (1.5, 9.6)
YP, XP, NP = -8.5, 5.0, 9                      # mesa de paneles: arista baja, centro y módulos a lo ancho


def dos_aguas(col, n, x0, x1, y0, y1, z, zc, m):
    """Techo de zinc a dos aguas con la cumbrera a lo largo de X y canto fino."""
    ym = (y0 + y1) / 2
    e = .10
    E.prisma(n, [(y0, z), (ym, zc), (y1, z), (y1, z - e), (ym, zc - e), (y0, z - e)], "X", x0, x1, m, col, .01)
    a = math.atan2(zc - z, ym - y0)
    l = math.hypot(zc - z, ym - y0)
    k = round((x1 - x0) / .30)
    for s in (-1, 1):
        o = kit.cajas(n + "_nerv", [((x0 + (x1 - x0) * i / k, l / 2, .012), (.045, l - .02, .028)) for i in range(k + 1)], m, col, bisel=.01, seg=2)
        o.matrix_world = Matrix.Translation((0, y0 if s < 0 else y1, z)) @ Matrix.Rotation(0 if s < 0 else math.pi, 4, "Z") @ (Matrix.Rotation(a, 4, "X")) @ (Matrix.Identity(4) if s < 0 else Matrix.Translation((-(x0 + x1), 0, 0)))
    kit.cajas(n + "_cumb", [(((x0 + x1) / 2, ym, zc + .02), (x1 - x0 + .04, .34, .03))], m, col, bisel=.01)


def mecedora(col, x, y, z, r):
    t = E.madera("nogal", "Z", (.20, .105, .055))
    o = [kit.cajas("mec", [((s * .27, .02, .40), (.045, .05, .72)) for s in (-1, 1)] + [((s * .27, .40, .62), (.045, .05, 1.16), Matrix.Rotation(-.22, 3, "X")) for s in (-1, 1)] + [((s * .29, .18, .70), (.07, .56, .03)) for s in (-1, 1)] +
                   [((-.20 + .10 * q, .43, .80), (.055, .02, .66), Matrix.Rotation(-.22, 3, "X")) for q in range(5)] + [((0, .56, 1.16), (.60, .035, .13), Matrix.Rotation(-.22, 3, "X"))] + [((0, .20, .44), (.54, .52, .035))], t, col, bisel=.008)]
    P = [((s * .27, math.sin(a) * .95 + .22, 1.0 - math.cos(a) * .95), (.045, .13, .035), Matrix.Rotation(a, 3, "X")) for s in (-1, 1) for a in [-.45 + .10 * i for i in range(10)]]
    o.append(kit.cajas("mec_b", P, t, col, bisel=0))
    return U._en(col, o, x, y, z, r)


def hamaca(col, a, b, cae, ancho, m):
    """Tela colgada entre dos puntos."""
    a, b = Vector(a), Vector(b)
    d = b - a
    l = Vector((-d.y, d.x, 0)).normalized()
    bm = bmesh.new()
    n, k = 28, 8
    V_ = []
    for i in range(n + 1):
        t = i / n
        w = ancho * math.sin(math.pi * min(max(t, .03), .97)) ** .55
        c = a + d * t - Vector((0, 0, cae * 4 * t * (1 - t)))
        V_.append([bm.verts.new(c + l * w * (j / k - .5) + Vector((0, 0, .16 * w * (2 * j / k - 1) ** 2 + .012 * math.sin(j * 2.1 + i)))) for j in range(k + 1)])
    for A, B in zip(V_, V_[1:]):
        for j in range(k):
            bm.faces.new((A[j], A[j + 1], B[j + 1], B[j]))
    return kit.objeto("hamaca", bm, m, col)


def casa(c, g):
    pinta, bl = E.estuco("pintada", (.235, .40, .37), suelo=.45, sucio=.8), E.liso("blanco_p", (.70, .68, .62), .6, var=.05)
    co, pi, te, br = E.coralina(z0=0), E.losas("piso", (.52, .42, .33), .5, .5), E.madera("teca", "Z"), Q.bronce()
    bloque("zocalo", (-11.6, -3.4, -.05), (-.2, 6.6, .42), co, c, .02)
    bloque("piso", (-11.7, -3.5, .40), (-.1, 6.7, .47), pi, c)
    H = 3.25
    hue = [(-9.6, -8.4, 1.25, 2.75), (-7.2, -5.6, .47, 2.85), (-4.6, -3.4, 1.25, 2.75)]
    hd = [(.6, 1.8, 1.25, 2.75), (3.4, 4.6, 1.25, 2.75)]
    muro("frente", "X", -11.0, -2.4, .22, .47, H + .5, pinta, c, hue, cara=-1.0)
    muro("der", "Y", -.78, 5.8, .22, .47, H + .5, pinta, c, hd, cara=-2.4)
    muro("fondo", "X", -11.0, -2.62, .22, .47, H + .5, pinta, c, cara=5.6)
    muro("izq", "Y", -.78, 5.6, .22, .47, H + .5, pinta, c, cara=-10.78)
    # Guarniciones claras, postigos abiertos y puerta de dos hojas.
    G = []
    for a, b, z0, z1 in hue:
        G += [(((a + b) / 2, -1.02, z1 + .07), (b - a + .30, .06, .14)), ((a - .07, -1.02, (z0 + z1) / 2), (.13, .05, z1 - z0)), ((b + .07, -1.02, (z0 + z1) / 2), (.13, .05, z1 - z0))]
        if z0 > 1:
            G.append((((a + b) / 2, -1.05, z0 - .05), (b - a + .34, .12, .09)))
            E.ventana("v", "X", a, b, z0, z1, -.95, c, hojas=2, m=bl)
            kit.cajas("post", [((u + s * .46, -1.05, z0 + .08 + .088 * q), (.62, .02, .066), Matrix.Rotation(.5, 3, "X")) for s, u in ((-1, a), (1, b)) for q in range(17)] + [((u + s * (.46 + e * .31), -1.05, (z0 + z1) / 2), (.05, .04, z1 - z0)) for s, u in ((-1, a), (1, b)) for e in (-1, 1)], te, c, bisel=0)
    for a, b, z0, z1 in hd:
        E.ventana("vd", "Y", a, b, z0, z1, -2.46, c, hojas=2, m=bl)
        G += [((-2.38, (a + b) / 2, z1 + .07), (.06, b - a + .30, .14)), ((-2.36, (a + b) / 2, z0 - .05), (.12, b - a + .34, .09))] + [((-2.38, u, (z0 + z1) / 2), (.05, .13, z1 - z0)) for u in (a - .07, b + .07)]
        kit.cajas("post_d", [((-2.35, u + s * .40, z0 + .08 + .088 * q), (.02, .50, .066), Matrix.Rotation(.5, 3, "Y")) for s, u in ((-1, a), (1, b)) for q in range(17)] + [((-2.35, u + s * (.40 + e * .25), (z0 + z1) / 2), (.04, .05, z1 - z0)) for s, u in ((-1, a), (1, b)) for e in (-1, 1)], te, c, bisel=0)
    kit.cajas("guarn", G, bl, c, bisel=.008)
    kit.cajas("hoja", [((-6.4 + s * .98, -1.35, 1.66), (.05, .74, 2.34)) for s in (-1, 1)] + [((-6.4 + s * .98, -1.35, z), (.075, .60, .5)) for s in (-1, 1) for z in (1.0, 1.7, 2.35)], te, c, bisel=.01)
    zi = E.chapa("zinc", (.40, .385, .36), .55, .38)
    dos_aguas(c, "techo", -12.2, -1.7, -1.6, 6.4, 3.7, 6.0, zi)
    E.prisma("hastial", [(-1.0, 3.6), (5.8, 3.6), (2.4, 5.62)], "X", -2.62, -2.42, pinta, c, 0)
    E.calado("hast_c", "Y", 1.75, 3.05, 4.05, 4.75, -2.36, bl, c, paso=.32, prof=.07)
    kit.cajas("tapajuntas", [((-1.72, 2.4 + s * 2.05, 4.80), (.05, 4.72, .22), Matrix.Rotation(-s * .521, 3, "X")) for s in (-1, 1)], bl, c, bisel=.01)
    P = [(x, -3.25) for x in (-11.4, -8.65, -5.9 - .75, -5.9 + 1.0, -2.6, -.4)]
    kit.cajas("pies", [((x, y, (.47 + g.bajo(y)) / 2), (.14, .14, g.bajo(y) - .47)) for x, y in P] + [((x, -3.25, g.bajo(-3.25) - .10), (.62, .08, .14)) for x, _ in P], bl, c, bisel=.01)
    kit.cajas("carrera", [((-5.9, -3.25, g.bajo(-3.25) - .02), (11.4, .12, .14))], bl, c, bisel=.01)
    B = []
    for a, b in ((-11.33, -8.72), (-8.58, -6.72), (-4.83, -2.67), (-2.53, -.47)):
        n = round((b - a) / .13)
        B += [(((a + b) / 2, -3.25, z), (b - a, .06, .06)) for z in (.62, 1.34)] + [((a + (b - a) * (i + .5) / n, -3.25, .98), (.04, .04, .68)) for i in range(n)]
    n = 17
    B += [((-.4, (-3.18 - 1.05) / 2, z), (.06, 2.13, .06)) for z in (.62, 1.34)] + [((-.4, -3.18 + 2.13 * (i + .5) / n, .98), (.04, .04, .68)) for i in range(n)]
    kit.cajas("barandal", B, bl, c, bisel=0)
    kit.cajas("escalones", [((-5.78, -3.7 - .3 * i, .32 - .15 * i), (1.6, .32, .15)) for i in range(3)], pi, c, bisel=.01)
    mecedora(c, -9.9, -2.3, .47, .35), mecedora(c, -8.7, -2.2, .47, -.25)
    hamaca(c, (-4.3, -1.5, 2.0), (-.75, -2.9, 2.05), .95, 1.15, E.liso("tela_ham", (.52, .10, .035), .95, var=.05))
    kit.cilindro("mesita", .22, .50, (-9.3, -2.55, .72), te, c, lados=32, bisel=.01)


def nave(c, n):
    co, es, bl = E.coralina(z0=0), E.estuco(suelo=0), E.liso("blanco_p", (.70, .68, .62), .6, var=.05)
    a, b = NAVE
    zt = lambda u: n.bajo(u) + .02
    muro("nave_f", "X", a + .4, 6.75, .22, 0, n.bajo(.2) + .03, co, c, cara=.2)
    muro("nave_d", "Y", .42, 5.4, .2, 0, zt, es, c, [(1.4, 4.2, 0, 2.7)], cara=b - .4)
    muro("nave_t", "X", a + .4, b - .6, .2, 0, n.bajo(5.2) + .02, es, c, cara=5.2)
    muro("nave_i", "Y", .42, 5.2, .2, 0, zt, es, c, cara=a + .6)
    Q.lamas(c, "nave_p", "X", 6.85, b - .45, .03, n.bajo(.3), .3, .125, prof=.05, ancho=.112)
    kit.cajas("nave_pie", [((b - .5, .28, n.bajo(.3) / 2), (.14, .14, n.bajo(.3)))], bl, c, bisel=.01)
    bloque("nave_s", (a + .2, -.75, -.05), (b, 5.4, .06), E.hormigon(), c, .01)
    # Dentro se ve algo: estante, sacos y una luz.
    kit.cajas("sacos", [((b - 1.4, 3.3 + .1 * (i % 2), .22 + .26 * i), (.95, .62, .25)) for i in range(4)], U.tela("yute", (.42, .32, .20)), c, bisel=.09, seg=4)
    kit.cajas("estante_n", [((b - 2.4, 4.9, z), (2.4, .4, .04)) for z in (.6, 1.2, 1.8)], E.madera("teca", "X"), c, bisel=0)


def mesa_paneles(col):
    M = Matrix.Translation((XP, YP, .85)) @ Matrix.Rotation(math.radians(15), 4, "X")
    pv = E.paneles(col, M, NP, 2, 0, alza=.10)
    w = pv["ancho"]
    an, t = E.liso("anodizado", (.50, .505, .52), .34, 1.0, .03), math.tan(math.radians(15))
    kit.cajas("mesa_p", [((XP - w / 2 + .7 + (w - 1.4) * i / 4, YP + s, (.83 + s * t) / 2), (.09, .09, .83 + s * t)) for i in range(5) for s in (.6, 2.8)], an, col, bisel=0)
    o = kit.cajas("mesa_v", [((-w / 2 + .7 + (w - 1.4) * i / 4, 1.72, .0), (.07, 3.3, .09)) for i in range(5)], an, col, bisel=0)
    o.matrix_world = M
    return pv


def paisaje(j):
    pas = [(-5.7 + .05 * i * i, -5.05 - .74 * i) for i in range(7)]
    pi = E.losas("piso_c", (.50, .43, .34), .9, .9)
    for i, (x, y) in enumerate(pas):
        bloque(f"paso{i}", (x - .62, y - .27, -.02), (x + .62, y + .27, .05), pi, j, .015)
    mz = (-11.9, -9.9, -7.0, -5.0)
    Q.verde(j, ESCENA, [(-11.8, -4.35, -.1, 6.7), (NAVE[0] + .1, -.8, NAVE[1] + .1, 5.5), mz] + [(x - .62, y - .27, x + .62, y + .27) for x, y in pas], .25, .075)
    kit.cajas("surcos", [(((mz[0] + mz[2]) / 2, mz[1] + .55 + .95 * a, .04), (mz[2] - mz[0], .58, .17)) for a in range(5)], E.tierra(), j, bisel=.07, seg=3)
    bloque("conuco", (mz[0], mz[1], -.05), (mz[2], mz[3], .025), E.tierra(), j, 0)
    P = Q.plantas()
    f = E.espada("maiz", .95, 6, 24, .020, None, .7)
    rnd = random.Random(5)
    for a in range(5):
        for b in range(10):
            x, y = mz[0] + .3 + b * .49 + rnd.uniform(-.05, .05), mz[1] + .55 + .95 * a
            pon(f if a % 2 == 0 else P["ca"][0], x, y, .10, rnd.uniform(.75, 1.05) if a % 2 == 0 else rnd.uniform(1.0, 1.3), rnd.uniform(0, 6), j)
    te = E.madera("teca", "X")
    kit.cajas("cerca", [((-12.6 + 1.6 * i, -10.7, .55), (.10, .10, 1.15)) for i in range(5)] + [((-9.4, -10.68, z), (6.6, .045, .10)) for z in (.45, .90)], te, j, bisel=.006)
    pl = E.platanera("plat_a", 2.5, 2)
    for i, (x, y) in enumerate([(-9.5 + 1.8 * i, 8.4) for i in range(5)] + [(-8.6 + 1.9 * i, 10.2) for i in range(4)] + [(.3, 7.0)]):
        pon(pl, x, y, 0, rnd.uniform(.95, 1.25), i, j)
    a_, b_ = E.palma_real("palma_a", 8.6, 3, 15, 3.0), E.palma_real("palma_b", 7.4, 8, 14, 2.8)
    for k, x, y, r in ((a_, -12.6, -1.6, .4), (b_, -13.4, 1.8, 2), (a_, -9.0, 12.4, 1)):
        pon(k, x, y, 0, 1.0, r, j)
    fl = Q.arbol("flamboyan", "copa", ((.055, .11, .02), (.10, .16, .035)), ((.56, .028, .008), (.72, .085, .012)), .85, (.35, .35, .33))
    pon(fl, 1.7, 10.6, 0, 1, .8, j)
    # Tinaco sobre torre, detrás de la casa.
    kit.cajas("torre", [((8.1 + a * .62, 7.3 + b * .62, 1.6), (.12, .12, 3.2)) for a in (-1, 1) for b in (-1, 1)] + [((8.1, 7.3, 3.25), (1.7, 1.7, .10))] + [((8.1, 7.3 + b * .62, z), (1.3, .07, .10)) for b in (-1, 1) for z in (1.3, 2.7)], te, j, bisel=.006)
    kit.cilindro("tinaco", .74, 1.35, (8.1, 7.3, 3.98), E.liso("tinaco", (.05, .055, .06), .45, var=.03), j, lados=48, bisel=.06)
    kit.cilindro("tinaco_t", .74, .28, (8.1, 7.3, 4.78), E.liso("tinaco", (.05, .055, .06), .45, var=.03), j, lados=48, r2=.26, bisel=.03)
    Q.corro(j, P["tr"], [(-11.9, -3.9), (.35, -3.6), (-.1, 6.9), (NAVE[1] + .6, .2)], (.95, 1.3))
    Q.corro(j, P["le"], Q.fila((-11.4, -3.75), (-7.0, -3.75), 9), (1.0, 1.3))
    Q.corro(j, P["an"] + P["ca"], [(-4.4, -3.8), (-3.6, -3.75), (-2.7, -3.8), (-1.8, -3.75), (-.9, -3.8), (.25, -2.4), (.2, -1.2), (.3, .2), (NAVE[1] + .5, 1.0), (NAVE[1] + .7, 5.2), (-12.2, .4), (-12.1, 1.6)], (1.5, 2.1))
    Q.corro(j, P["fu"], [(.9, -.6), (XP - 5.9, YP + .3), (XP + 5.8, YP + 1.2), (XP + 5.6, YP + 2.9), (-3.6, -9.6), (-4.0, -7.2), (-6.7, -6.0), (-1.2, -5.8), (.5, -5.2)], (.9, 1.4))
    pon(E.trae("potted_plant_01", unir=True)[0], -10.8, -1.7, .47, 1.0, 1, j)
    Q.balizas(j, [(-4.75, -5.4), (-4.55, -7.6), (-3.5, -9.4)])


def luces(c, g, n):
    area("sala", (-6.6, 2.2, 3.5), (-6.6, 2.2, 0), (6.5, 4.5), 420)
    area("sala_f", (-6.6, .2, 3.4), (-6.6, -1.0, 1.6), (6.0, .3), 90)
    area("lado", (-3.6, 2.6, 3.3), (-2.4, 2.6, 2.0), (1.0, 4.0), 95)
    area("nave", (7.6, 2.6, 3.4), (7.6, 2.6, 0), (2.8, 3.4), 170)
    U.lamparas(c, [(-10.2, -2.2, 2.55), (-6.4, -2.2, 2.6), (-2.6, -2.2, 2.55)], capa="exterior", w=26, r=.13, techo=3.15, fuerza=9.0)
    area("galeria", (-6, -2.2, g.bajo(-2.2) - .05), (-6, -2.0, 0), (11, .3), 65, capa="exterior")
    Q.linea_led(c, "equipos", NAVE[0] + .5, 6.7, -.22, n.bajo(-.22) - .008, 135, (4.2, .17, .3))
    foco("flamboyan", (.4, 7.8, .1), (1.7, 10.6, 5.2), 1500, 95, E.CALIDA2)
    foco("flamboyan2", (4.2, 8.2, .1), (2.0, 10.6, 5.2), 1000, 95, E.CALIDA2)
    for i, (x, y, h) in enumerate(((-12.6, -1.6, 7.2), (-13.4, 1.8, 6.2))):
        foco(f"palma{i}", (x + .3, y - .8, .1), (x, y, h), 1050, 44, E.CALIDA2)
    area("mesa", (XP, YP + 1.9, .95), (XP, YP + 2.4, 0), (8.5, .05), 26, E.CALIDA, "exterior")


def construir(raiz):
    C = lambda n: kit.coleccion(n, raiz)
    c = C("cuerpo")
    cu = C("cubierta")
    zi = E.chapa("zinc", (.40, .385, .36), .55, .38)
    g = Q.Cubierta(-12.4, .3, -3.95, 2.62, 2.98, 15, .10).hacer(cu, "gal", .30, chapa=zi)
    n = Q.Cubierta(*NAVE, -.55, 6.3, 3.42, 10, .14).hacer(cu, "nave", .30, chapa=zi)
    casa(c, g), nave(c, n), paisaje(C("jardin")), luces(C("luminarias"), g, n)
    pv = mesa_paneles(C("paneles"))
    zt = n.bajo(.2) - .02
    eq = E.pared_equipos(E.columnas(raiz), ON, K, z_inv=1.80, dc=(-1.05, -.03), tab=1.40, med=2.04, zcasa=zt / K)
    # Los paneles bajan por el pie de la mesa y van bajo tierra; la casa se alimenta por un cable al aire desde la nave.
    xb = ON.x - 1.05 * K
    a, b = pv["x"]
    s1, z = pv["s"][1], pv["alza"] + .045
    xq = xb - XP
    sube = [pv["M"] @ Vector(p) for p in ((b, s1 + .05, z), (xq, s1 + .05, z), (xq, s1 + .06, 0))]
    kit.cajas("mesa_baja", [((xb, sube[-1].y, sube[-1].z / 2), (.05, .05, sube[-1].z))], E.liso("tubo_z", (.30, .303, .314), .34, 1.0), c, bisel=.02, seg=4)
    sube += [Vector((xb, sube[-1].y - .04, .02)), Vector((xb, sube[-1].y, -.25)), Vector((xb, .1, -.25))]
    t = eq["rutas"]["casa"][-1]
    p, q = Vector((NAVE[0] + .10, -.62, 3.38)), Vector((.22, -1.7, g.bajo(-1.7) + .14))
    aire = [p.lerp(q, i / 8) - Vector((0, 0, .22 * 4 * (i / 8) * (1 - i / 8))) for i in range(9)]
    kit.tubo("acometida", aire, .022, E.liso("cable_n", (.014, .014, .015), .5), c, lados=10)
    kit.tubo("acometida2", [Vector((t.x, .13, zt - .1)), Vector((t.x, -.12, zt - .06)), Vector((t.x, -.63, 3.36)), p], .022, E.liso("cable_n", (.014, .014, .015), .5), c, lados=10, codo=.06)
    return Q.flujos(pv, eq, Vector((-6.4, -1.0, 1.9)), sube, [Vector((t.x, -.70, 3.36)), *[v + Vector((0, -.03, .02)) for v in aire], Vector((-1.5, -1.9, 3.0)), Vector((-6.4, -1.9, 2.9))], 1 + len(aire))
