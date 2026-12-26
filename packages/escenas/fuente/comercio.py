"""«comercio»: mercado de barrio de una planta alta, todo vidrio al frente, con la fruta en la galería. La cubierta de la familia baja
hacia la calle y una cochera solar la repite, más pequeña, sobre el parqueo."""
import math
import random

import bmesh
import kit
from mathutils import Vector

import estudio as E
import muebles as U
import piezas as Q
import vehiculos as V
from estudio import area, bloque, foco, muro, pon

ESCENA = dict(id="comercio", nombre="Comercio", centro=(1.7, -1.7, 3.0), ancho=28.6, sube=.070, suelo=((1.9, -2.8), (15.4, 13.4), .60))
X0, X1, Y0, Y1 = -9.4, 5.0, -4.2, 5.4
K = 1.17
OE = Vector((-1.42, -3.6, .20))


def cuerpo(c, cb):
    es, co, br = E.estuco(suelo=.2), E.coralina(z0=.2, pw=1.2, ph=.6), Q.bronce()
    bloque("base", (X0 - .5, -5.6, -.05), (X1 + .5, 5.8, .20), E.losas("piso", (.56, .50, .41), 1.2, 1.2), c)
    zt = lambda u: cb.bajo(u) + .02
    cal = E.liso("calado", (.62, .56, .47), .8, var=.04)
    muro("izq", "Y", Y0, Y1, .35, .20, zt, co, c, cara=X0 + .35)
    muro("der", "Y", Y0, 1.2, .35, .20, zt, co, c, [(-2.0, .4, 1.2, 4.2)], cara=X1)
    muro("der2", "Y", 1.2, Y1, .35, .20, zt, co, c, [(2.0, 4.4, 2.9, 4.6)], cara=X1)
    E.ventana("vd", "Y", -2.0, .4, 1.2, 4.2, X1 - .1, c, hojas=2)
    E.calado("vdc", "Y", 2.02, 4.38, 2.92, 4.58, X1 - .06, cal, c, paso=.33)
    muro("fondo", "X", X0 + .35, X1 - .35, .25, .20, cb.bajo(Y1 - .2) + .02, es, c, cara=Y1 - .3)
    E.ventana("escaparate", "X", X0 + .35, -1.75, .20, 3.35, -3.3, c, hojas=5, marco=.07, prof=.14, corredera=False)
    E.ventana("montante", "X", X0 + .35, -1.75, 3.42, 4.45, -3.3, c, hojas=5, marco=.05, prof=.12, corredera=False)
    muro("frente_m", "X", -1.75, X1 - .35, .3, .20, cb.bajo(-3.6) + .04, co, c, cara=-3.6)
    bloque("friso", (X0 + .35, -3.3, 4.45), (-1.75, -3.0, cb.bajo(-3.3) + .04), E.madera("teca", "Z"), c, 0)
    kit.cajas("pilares", [((x, -5.25, (.2 + cb.bajo(-5.25)) / 2), (.13, .13, cb.bajo(-5.25) - .2)) for x in (X0 + .1, -5.6, -1.7)], br, c, bisel=.004)
    # Rótulo sin letras: un disco de teca con aro de luz.
    kit.cilindro("rotulo", .62, .06, (-8.0, -5.15, 3.72), E.madera("teca", "X"), c, eje="Y", lados=64, bisel=.01)
    kit.cilindro("rotulo_l", .67, .025, (-8.0, -5.12, 3.72), E.luz_mat("aro", E.CALIDA2, 9.0, "exterior"), c, eje="Y", lados=64, bisel=0)
    kit.cajas("rotulo_t", [((-8.0 + s * .3, -5.12, 4.42), (.012, .012, .28)) for s in (-1, 1)], br, c, bisel=0)
    # En la cubierta, tras los paneles: extractores.
    kit.cajas("extract", [((x, 11.0, .28), (.8, .8, .5)) for x in (-6.2, 1.9)] + [((x, 11.0, .56), (.95, .95, .06)) for x in (-6.2, 1.9)], Q.remate(), c, bisel=.02).matrix_world = cb.M


COLORES = dict(mango=((.62, .20, .02), (.70, .34, .03)), naranja=((.72, .20, .01), (.75, .27, .02)), aguacate=((.05, .10, .015), (.09, .15, .03)), lechosa=((.42, .28, .03), (.25, .26, .04)),
               platano=((.14, .22, .03), (.30, .32, .04)), tomate=((.48, .03, .012), (.56, .07, .02)), pina=((.32, .17, .03), (.42, .26, .05)))


def frutas(c, x, y, z, w, d, tipo, rnd, r=.055):
    """Una caja inclinada llena de fruta."""
    bm = bmesh.new()
    n, m = int(w / (r * 1.9)), int(d / (r * 1.8))
    for i in range(n):
        for j in range(m):
            for q in range(2):
                if q and rnd.random() < .45:
                    continue
                g = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r * rnd.uniform(.85, 1.12))["verts"]
                o = Vector((x - w / 2 + (i + .5 + rnd.uniform(-.2, .2)) * w / n, y - d / 2 + (j + .5) * d / m, z + (j + .5) * d / m * .42 + q * r * 1.2))
                e = 1.35 if tipo in ("mango", "aguacate", "lechosa", "platano", "pina") else 1.0
                for v in g:
                    v.co = Vector((v.co.x, v.co.y * e, v.co.z)) + o
    kit.objeto("fruta", bm, E.hoja("fruta_" + tipo, list(COLORES[tipo]), .06, .42, .5), c)


def mercado(c):
    """Interior y galería: estantes de género, cajas de fruta y bombillas."""
    rnd = random.Random(21)
    te, teh, z = E.madera("teca", "X"), E.madera("teca", "Z"), .20
    bloque("piso_int", (X0 + .35, -3.2, z), (X1 - .35, 5.1, z + .004), E.losas("piso_int", (.54, .48, .39), .9, .9, rug=(.14, .26)), c, 0)
    kit.cajas("trasdos", [((X0 + .55 + .30 * i, 5.05, 2.5), (.292, .05, 4.6)) for i in range(46)], E.madera("nogal", "Z", (.20, .105, .055)), c, bisel=0)
    gen = [E.liso(f"genero{i}", q, .6, var=.04) for i, q in enumerate(((.58, .50, .38), (.42, .12, .05), (.10, .17, .13), (.60, .36, .10), (.62, .60, .55), (.07, .12, .20)))]
    L = [[] for _ in gen]
    for y, h in ((4.7, 4), (2.6, 3), (.7, 3)):
        for x in (-7.2, -4.0, -.8):
            kit.cajas("estante", [((x, y, z + .12 + .52 * q), (2.7, .46, .035)) for q in range(h + 1)] + [((x + s * 1.35, y, z + .27 * h), (.04, .46, .54 * h + .1)) for s in (-1, 1)], te, c, bisel=0)
            for q in range(h):
                a = x - 1.28
                while a < x + 1.2:
                    w = rnd.uniform(.09, .26)
                    L[rnd.randrange(len(gen))].append(((a + w / 2, y - .02, z + .14 + .52 * q + (al := rnd.uniform(.20, .40)) / 2), (w * .92, .36, al)))
                    a += w
    for m, l in zip(gen, L):
        kit.cajas("genero", l, m, c, bisel=0)
    kit.cajas("caja_m", [((-2.7, -1.5, z + .5), (.8, 2.2, 1.0)), ((-2.7, -1.5, z + 1.02), (.9, 2.3, .05))], teh, c, bisel=.01)
    U.lamparas(c, [(x, -1.6, 3.0) for x in (-8.0, -6.4, -4.8)], w=20, r=.17, techo=4.9)
    # Mesas de fruta: dentro, tras el vidrio, y fuera, en la galería.
    tipos = list(COLORES)
    rnd.shuffle(tipos)
    i = 0
    for x0, y, n in ((-8.2, -1.7, 4), (-8.35, -4.35, 5)):
        for k in range(n):
            x = x0 + 1.06 * k
            pr = [(-.45, 0), (.45, 0), (.45, .34), (-.45, -.04)]
            kit.cajas("expo", [((x, y, z + .32), (.98, .80, .60))], teh, c, bisel=.01)
            o = kit.cajas("expo_c", [((0, 0, 0), (.98, .92, .03)), ((0, -.46, .06), (.98, .03, .14)), ((-.49, 0, .06), (.03, .92, .14)), ((.49, 0, .06), (.03, .92, .14)), ((0, .46, .06), (.98, .03, .14)), ((0, 0, .06), (.03, .92, .14))], te, c, bisel=.004)
            o.location, o.rotation_euler = (x, y, z + .80), (math.atan(.42), 0, 0)
            for s in (-1, 1):
                frutas(c, x + s * .245, y, z + .66 + .02, .43, .84, tipos[i % len(tipos)], rnd, rnd.uniform(.050, .062))
                i += 1


def cochera(c):
    """Dos pórticos en V sobre tres plazas; los paneles son el techo."""
    br = Q.bronce()
    M = Q.Cubierta(7.3, 15.5, -8.4, 6.0, 3.05, 9, .14)
    pies = (8.9, 13.9)
    y = -4.6
    kit.cajas("coch_pies", [((x, y, M.bajo(y) / 2 - .05), (.20, .28, M.bajo(y) - .1)) for x in pies], br, c, bisel=.01)
    kit.cajas("coch_zap", [((x, y, .12), (.55, .65, .16)) for x in pies], E.hormigon(), c, bisel=.02)
    o = kit.cajas("coch_vigas", [((x, 3.0, -.17), (.15, 5.8, .24)) for x in pies] + [((11.4, s, -.03), (8.1, .07, .12)) for s in (.30, 1.6, 3.0, 4.4, 5.7)], br, c, bisel=0)
    o.matrix_world = M.M
    return M


def paisaje(j):
    plaza = E.losas("acera", (.50, .46, .39), 1.2, 1.2)
    bloque("plaza", (-14, -8.6, -.05), (6.4, -5.6, .12), plaza, j, .01)
    bloque("andén", (X1 + .5, -5.6, -.05), (6.4, 6.4, .12), plaza, j, .01)
    bloque("bordillo", (-14, -8.8, -.05), (6.55, -8.6, .13), E.hormigon("asfalto_b", (.42, .40, .37)), j, .01)
    bloque("bordillo2", (6.4, -8.8, -.05), (6.58, 6.4, .13), E.hormigon("asfalto_b", (.42, .40, .37)), j, .01)
    bloque("asfalto", (6.58, -22, -.05), (24, 1.6, .03), E.liso("asfalto", (.075, .073, .07), .85, var=.05), j, 0)
    bloque("asfalto2", (-24, -22, -.05), (6.58, -8.8, .03), E.liso("asfalto", (.075, .073, .07), .85, var=.05), j, 0)
    pin = E.liso("asfalto_l", (.58, .56, .51), .7)
    kit.cajas("plazas", [((7.55 + 2.65 * i, -5.0, .034), (.10, 5.2, .006)) for i in range(4)], pin, j, bisel=0)
    kit.cajas("eje", [((-14 + 3.2 * i, -13.4, .034), (1.6, .11, .006)) for i in range(12)], pin, j, bisel=0)
    pon(V.jeepeta("plata", (.42, .43, .44)), 8.9, -4.9, .03, 1, math.radians(-90), j)
    pon(V.jeepeta("noche", (.012, .024, .055)), 14.2, -4.8, .03, 1, math.radians(90), j)
    pon(V.jeepeta("arena", (.40, .30, .19)), -5.2, -10.2, .03, 1, 0, j)
    Q.verde(j, ESCENA, [(-30, -30, 30, -5.5), (X0 - .6, -5.7, 6.6, 6.0), (5.4, -9, 30, 1.7), (X1, -5.6, 6.6, 6.5)], .26)
    a, b = E.palma_real("palma_a", 8.6, 3, 15, 3.0), E.palma_real("palma_b", 7.4, 8, 14, 2.8)
    for k, x, y, r in ((a, -10.9, -4.6, .4), (b, -11.4, -.8, 2), (a, -4.4, 7.6, 1), (b, 7.6, 4.4, 4)):
        pon(k, x, y, 0, 1.0, r, j)
    # Un flamboyán en flor da la sombra del costado.
    fl = Q.arbol("flamboyan", "copa", ((.055, .11, .02), (.10, .16, .035)), ((.56, .028, .008), (.72, .085, .012)), .85, (.26, .26, .22))
    pon(fl, 9.9, 5.0, 0, 1, 2.2, j)
    co = E.coralina("brocal", (.60, .53, .42), .8, .8, eje="XY")
    bloque("jardinera", (-9.7, -8.2, .1), (-6.4, -7.3, .55), co, j)
    bloque("jardinera_t", (-9.58, -8.08, .5), (-6.52, -7.42, .57), E.tierra(), j, 0)
    bloque("arriate", (5.5, .2, .1), (6.3, 6.0, .16), E.tierra(), j, 0)
    P = Q.plantas()
    Q.corro(j, P["fu"] + P["le"], Q.fila((-9.3, -7.75), (-6.8, -7.75), 7), (.8, 1.1), .55)
    Q.corro(j, P["an"] + P["ca"], [(5.9, .6), (5.8, 2.0), (6.0, 3.4), (5.9, 4.8), (-10.6, -3.4), (-10.4, -2.0), (-10.7, .2), (7.6, 2.6), (9.0, 2.3), (12.2, 2.4)], (1.6, 2.2), .1)
    Q.corro(j, P["le"], Q.fila((5.9, 1.0), (5.9, 5.6), 7), (1.0, 1.4), .12)
    Q.corro(j, P["tr"], [(8.3, 2.5), (-10.5, -5.0), (11.0, 2.2)], (.9, 1.2))
    Q.corro(j, P["pl"], [(6.9, 6.0), (-10.9, 1.6)], (1.0, 1.2))
    kit.cajas("banco", [((4.9 - 9.0, -7.7, .55), (2.0, .45, .06))], E.madera("teca", "X"), j, bisel=.01)
    kit.cajas("banco_p", [((-4.1 + s * .75, -7.7, .32), (.10, .40, .40)) for s in (-1, 1)], co, j, bisel=.01)


def luces(c, cb, M):
    for i, x in enumerate((-7.2, -4.0, -.6)):
        area(f"t{i}", (x, .6, 4.9), (x, .6, 0), (2.4, 5.0), 340)
    area("fondo", (-3.6, 4.6, 4.9), (-3.6, 5.05, 2.0), (11, .10), 260, E.CALIDA)
    area("almacen", (3.6, .4, 4.4), (3.6, .4, 0), (1.6, 5.0), 190)
    Q.linea_led(c, "galeria", X0 + .5, -1.9, -4.95, cb.bajo(-4.95) - .008, 170, (-5.6, -4.3, 0))
    Q.linea_led(c, "equipos", -1.6, X1 - .3, -4.3, cb.bajo(-4.3) - .008, 190, (1.7, -3.64, .4))
    Q.linea_led(c, "cochera", 7.6, 15.2, -4.6, M.bajo(-4.6) - .10, 105, (11.4, -4.9, 0))
    area("zocalo", (-2, -5.62, .10), (-2, -6.6, 0), (14.4, .04), 14, E.CALIDA, "exterior")
    for i, (x, y, h) in enumerate(((-10.9, -4.6, 7), (-11.4, -.8, 6))):
        foco(f"palma{i}", (x + .3, y - .8, .1), (x, y, h), 1050, 44, E.CALIDA2)
    foco("flamboyan", (8.7, 2.7, .1), (9.9, 5.0, 3.6), 520, 92, E.CALIDA2)
    foco("flamboyan2", (11.8, 3.6, .1), (10.2, 5.0, 3.6), 260, 92, E.CALIDA2)
    foco("muro_d", (6.0, 1.4, .2), (5.03, 1.4, 3.2), 60, 80, E.CALIDA)


def construir(raiz):
    C = lambda n: kit.coleccion(n, raiz)
    c = C("cuerpo")
    cb = Q.Cubierta(X0 - .4, X1 + .4, -5.6, 11.7, 4.95, 7, .24).hacer(C("cubierta"), paso=.5)
    cuerpo(c, cb), mercado(C("interior")), paisaje(C("jardin"))
    M = cochera(c)
    luces(C("luminarias"), cb, M)
    pv = E.paneles(C("paneles"), cb.M, 12, 5, s0=.85, x0=(X0 + X1) / 2 - 6 * E.MW - 5.5 * E.GAP)
    E.paneles(C("paneles"), M.M, 7, 3, s0=.36, x0=7.38, alza=.09)
    zt = cb.bajo(-3.6)
    eq = Q.equipos_ci(E.columnas(raiz), OE, 2, 2, K, (zt - .20) / K)
    sube = [*E.ruta_paneles(pv, eq["xb"], .24), Vector((eq["xb"], -3.75, zt - .04))]
    t = eq["rutas"]["casa"][-1]
    return Q.flujos(pv, eq, Vector((-5.6, -1.6, 2.4)), sube, [Vector((t.x, -2.8, zt - .15)), Vector((-5.6, -2.0, 4.8))])
