"""«edificio»: apartamentos sobre locales. Forjados claros que vuelan, persianas de teca que corren a distinta altura cada una, balcones
con plantas y una pérgola solar que hace de quinta fachada; a su sombra, la azotea común."""
import math
import random

import kit
from mathutils import Vector

import estudio as E
import muebles as U
import piezas as Q
import vehiculos as V
from estudio import area, bloque, foco, muro, pon

ESCENA = dict(id="edificio", nombre="Edificio", centro=(1.7, -1.6, 6.9), ancho=38.0, sube=.048, suelo=((1.4, -2.8), (17.6, 15.6), .60))
X0, X1, Y0, Y1, H = -9.2, 5.8, -5.0, 5.4, 3.0
HB = 3.6                                       # planta baja, más alta
K = 1.28
OE = Vector((X1 + .75, -3.6, .20))            # pared de equipos
NIV = lambda k: .20 if k == 0 else .20 + HB + H * (k - 1)
ZA = NIV(4)


def cuerpo(c):
    es, co, br = E.estuco(suelo=.2), E.coralina(z0=.2, pw=1.2, ph=.6), Q.bronce()
    pi = E.losas("piso", (.56, .50, .41), 1.2, 1.2)
    bloque("base", (X0 - .6, -7.0, -.05), (12.9, 6.2, .20), pi, c)
    teca, cal = E.madera("teca", "X"), E.liso("calado", (.62, .56, .47), .8, var=.04)
    rnd = random.Random(4)
    for k in range(4):
        z, zt = NIV(k), NIV(k + 1) - .26
        bloque(f"forjado{k}", (X0 - .9, Y0 - 1.9, zt), (X1 + 1.0, Y1 + .4, zt + .26), Q.remate(), c, .015)
        bloque(f"cielo{k}", (X0 - .8, Y0 - 1.8, zt - .02), (X1 + .9, Y0 + .4, zt + .01), teca, c, 0)
        hue = [(-3.2, -1.6, z + .85, zt - .40), (1.0, 3.4, z + .85, zt - .40)]
        muro(f"der{k}", "Y", Y0 + .3, Y1, .25, z, zt, es if k else co, c, hue, cara=X1)
        E.ventana(f"vd{k}a", "Y", *hue[0], X1 - .08, c, hojas=2)
        E.calado(f"vd{k}b", "Y", 1.02, 3.38, z + .87, zt - .42, X1 - .05, cal, c, paso=.36)
        muro(f"fondo{k}", "X", X0, X1 - .25, .25, z, zt, es, c, cara=Y1 - .25)
        muro(f"izq{k}", "Y", Y0 + .3, Y1 - .25, .25, z, zt, es, c, cara=X0 + .25)
        E.ventana(f"frente{k}", "X", X0 + .25, X1 - .25, z, zt, Y0 + .3, c, hojas=10 if k else 8, prof=.12, corredera=bool(k))
        if k:
            for x in (-4.35, .55):
                bloque(f"medianera{k}{x}", (x - .13, Y0 - 1.55, z), (x + .13, Y0 + .4, zt - .02), es, c)
            Q.baranda(c, f"bar{k}", [(X0 - .75, Y0 - 1.75), (X1 + .85, Y0 - 1.75), (X1 + .85, Y1 + .2)], z)
            kit.cajas(f"guia{k}", [(((X0 + X1) / 2, Y0 - 1.28, q), (X1 - X0, .08, .035)) for q in (z + .02, zt - .04)], br, c, bisel=0)
            for a, w in ((X0 + .2 + rnd.uniform(0, 2.2), 2.1), (-4.1 + rnd.uniform(0, 2.4), 2.1), (.8 + rnd.uniform(.2, 2.6), 2.1)):
                Q.lamas(c, f"persiana{k}", "X", a, a + w, z + .04, zt - .06, Y0 - 1.28, .105, prof=.05, ancho=.045)
        else:
            kit.cajas("pilares", [((x, Y0 - 1.5, z + HB / 2 - .13), (.34, .34, HB - .26)) for x in (X0 - .4, -5.6, -1.9, 1.8, X1 + .5)], co, c, bisel=.01)
    # Azotea: peto bajo, caseta de escalera, maceteros y estar bajo la pérgola.
    bloque("azotea", (X0 - .3, Y0 - 1.2, ZA - .02), (X1 + .4, Y1 - .1, ZA + .05), pi, c, 0)
    kit.cajas("peto", [(((X0 + X1) / 2, y, ZA + .22), (X1 - X0 + 1.7, .16, .46)) for y in (Y0 - 1.78, Y1 + .28)] + [((x, (Y0 + Y1) / 2 - .75, ZA + .22), (.16, Y1 - Y0 + 1.9, .46)) for x in (X0 - .78, X1 + .88)], Q.remate(), c, bisel=.02)
    bloque("caseta", (-7.6, 2.4, ZA), (-4.0, 4.9, ZA + 2.0), es, c)
    bloque("caseta_t", (-7.75, 2.25, ZA + 2.0), (-3.85, 5.05, ZA + 2.12), Q.remate(), c)
    U.mesa(c, 1.2, -2.6, ZA + .05, 0, 2.4, 1.0, 3)
    U.sofa(c, -3.3, -1.0, ZA + .05, 0, 2.6, chaise=1)
    kit.cajas("maceteros", [((x, Y0 - 1.42, ZA + .28), (2.2, .42, .46)) for x in (-7.4, -3.0, 1.4)] + [((X1 + .52, y, ZA + .28), (.42, 2.0, .46)) for y in (-2.8, 1.4)], co, c, bisel=.02)


def pergola(c):
    """El mismo plano fino e inclinado de la casa, aquí en acero y paneles: hace sombra y deja pasar luz entre módulos."""
    br = Q.bronce()
    cb = Q.Cubierta(X0 - .2, X1 + .4, Y0 - 1.1, 9.4, ZA + 2.42, 8, .16)
    xs = (X0 + .4, -5.4, -1.7, 2.0, X1 - .2)
    kit.cajas("perg_pies", [((x, y, (ZA + cb.bajo(y)) / 2), (.12, .12, cb.bajo(y) - ZA)) for x in xs for y in (Y0 - .7, 2.0)], br, c, bisel=.004)
    o = kit.cajas("perg_vigas", [((x, 4.7, -.12), (.10, 9.3, .20)) for x in xs] + [(((X0 + X1) / 2 + .1, s, -.02), (X1 - X0 + .5, .07, .10)) for s in (.06, 1.9, 3.7, 5.5, 7.3, 9.3)], br, c, bisel=0)
    o.matrix_world = cb.M
    return cb


def equipos_pared(c):
    """Anexo a nivel de calle: coralina, cubierta volada con luz y el patio de equipos abierto al frente."""
    co = E.coralina(z0=.2, pw=1.2, ph=.6)
    bloque("anexo", (X1 + .3, -3.6, .20), (12.6, 2.4, 3.52), co, c, .02)
    bloque("anexo_t", (X1 + .1, -4.85, 3.52), (12.85, 2.6, 3.74), Q.remate(), c, .02)
    bloque("anexo_c", (X1 + .2, -4.75, 3.50), (12.75, -3.6, 3.53), E.madera("teca", "X"), c, 0)
    bloque("losa_eq", (X1 + .5, -5.5, .18), (12.7, -3.6, .25), E.hormigon(), c, .01)


def interior(c):
    rnd = random.Random(11)
    nog = E.madera("nogal", "Z", (.20, .105, .055))
    tonos = [(.66, .61, .53), (.46, .40, .33), (.60, .52, .40), (.36, .15, .075)]
    for k in range(1, 4):
        z = NIV(k)
        bloque(f"piso{k}", (X0 + .25, Y0 + .3, z), (X1 - .25, 1.5, z + .004), E.madera("nogal", "X", (.26, .15, .085)), c, 0)
        muro(f"tab{k}", "X", X0 + .25, X1 - .25, .1, z, z + H - .26, E.liso(f"pared{k % 3}", ((.60, .53, .44), (.52, .47, .40), (.46, .44, .37))[k % 3], .9), c, cara=1.4)
        for i, x in enumerate((-6.9, -1.9, 3.1)):
            q = rnd.randrange(3)
            if q == 0:
                U.sofa(c, x, .7, z, 0, 2.2, chaise=rnd.choice((-1, 1)))
                kit.cajas("cuadro", [((x, 1.36, z + 1.65), (1.3, .03, .8))], E.liso("cuadro2", (.36, .15, .075), .8), c)
            elif q == 1:
                U.mesa(c, x, -1.4, z, 0, 1.8, .9, 2)
                kit.cajas("estante", [((x, 1.2, z + 1.1), (2.2, .32, 2.1))], nog, c, bisel=.01)
            else:
                Q.cama(c, x, .1, z)
            U.lamparas(c, [(x + .3, -1.4, z + 1.95)], w=16, r=.15, techo=z + H - .28)
            Q.cortina(c, x - 2.0, x - 2.0 + rnd.uniform(.5, 1.1), Y0 + .75, z + .02, z + H - .34, m=E.liso(f"cort{i}", tonos[rnd.randrange(3)], .95))
    # Locales de la planta baja: café, con barra, estantes iluminados y mesas fuera.
    z = .20
    bloque("piso_l", (X0 + .25, Y0 + .3, z), (X1 - .25, 4.9, z + .004), E.losas("piso_int", (.54, .48, .39), .9, .9, rug=(.14, .26)), c, 0)
    kit.cajas("fondo_l", [((X0 + .5 + .30 * i, .9, z + 1.6), (.292, .05, 3.2)) for i in range(48)], nog, c, bisel=0)
    kit.cajas("barra", [((-5.2, -1.6, z + .55), (4.6, .7, 1.1)), ((-5.2, -1.6, z + 1.12), (4.8, .8, .05))], E.madera("teca", "Z"), c, bisel=.01)
    kit.cajas("baldas", [((x, .72, z + q), (3.0, .30, .04)) for x in (-5.2, 2.4) for q in (1.4, 1.9, 2.4)], E.madera("teca", "X"), c, bisel=0)
    kit.cajas("tarros", [((x + rnd.uniform(-1.4, 1.4), .70, z + q + .12), (rnd.uniform(.08, .2), .14, rnd.uniform(.12, .26))) for x in (-5.2, 2.4) for q in (1.42, 1.92, 2.42) for _ in range(12)], E.liso("barro", (.30, .13, .065), .7), c, bisel=.01)
    U.lamparas(c, [(-7.0 + 1.2 * i, -1.6, 2.5) for i in range(4)], w=12, r=.14, techo=3.5)
    for x in (.2, 2.6):
        U.mesa(c, x, -2.4, z, math.pi / 2, 1.6, .85, 2)
        U.lamparas(c, [(x, -2.4, 2.3)], w=12, r=.16, techo=3.5)


def paisaje(j):
    pi = E.losas("piso", (.56, .50, .41), 1.2, 1.2)
    bloque("acera", (-26, -9.6, -.05), (30, -7.0, .14), pi, j, .01).data.materials[0] = E.losas("acera", (.50, .46, .39), 1.2, 1.2)
    bloque("bordillo", (-26, -9.78, -.05), (30, -9.58, .15), E.hormigon("asfalto_b", (.42, .40, .37)), j, .01)
    bloque("asfalto", (-26, -24, -.05), (30, -9.78, .02), E.liso("asfalto", (.075, .073, .07), .85, var=.05), j, 0)
    kit.cajas("eje", [((-14 + 3.4 * i, -14.3, .024), (1.7, .11, .006)) for i in range(12)], E.liso("asfalto_l", (.55, .53, .48), .7), j, bisel=0)
    Q.verde(j, ESCENA, [(-30, -30, 30, -6.95), (X0 - .7, -7.1, 12.95, 6.3)], .28)
    for x, y, r, m in ((-6.9, -11.1, 0, ("plata", (.42, .43, .44))), (1.6, -11.1, 0, ("noche", (.012, .024, .055)))):
        pon(V.jeepeta(*m), x, y, .02, 1, r, j)
    # Mesas del café en la galería.
    t = E.trae("outdoor_table_chair_set_01", unir=True)[0]
    for x, r in ((-7.4, .2), (-3.7, 1.1)):
        pon(t, x, -6.1, .20, 1.0, r, j)
    a, b = E.palma_real("palma_a", 8.6, 3, 15, 3.0), E.palma_real("palma_b", 7.4, 8, 14, 2.8)
    for k, x, y, r in ((a, -11.6, -5.6, .4), (b, -12.2, -1.8, 2), (a, 9.6, 5.2, 1), (b, 13.6, 3.6, 4)):
        pon(k, x, y, 0, 1.12, r, j)
    kit.cajas("alcorques", [((x, -8.3, .15), (1.3, 1.3, .03)) for x in (-9.0,)], E.tierra(), j, bisel=0)
    ar = Q.arbol("roble", "arbolito", ((.04, .08, .015), (.08, .13, .03)), estira=(1.05, .9, 1.0))
    pon(ar, -9.0, -8.3, .14, 1.0, .6, j)
    P = Q.plantas()
    Q.corro(j, P["le"], Q.fila((X1 + .4, Y0 - 2.4), (X1 + .4, -5.6), 3), (1.0, 1.3), .2)
    Q.corro(j, P["an"] + P["ca"], [(13.3, -3.4), (13.4, -2.0), (13.2, -.6), (13.6, .8), (-10.4, -4.4), (-10.6, -3.0), (-10.4, -1.0)], (1.8, 2.5))
    Q.corro(j, P["fu"], [(13.2, -4.6), (13.8, -4.0), (-10.5, -6.0), (-10.9, -5.0)], (1.1, 1.5))
    Q.corro(j, P["pl"], [(13.6, 1.8), (-10.9, .6)], (1.1, 1.3))
    # Balcones y azotea con verde: maceteros que cuelgan.
    rnd = random.Random(3)
    for k in range(1, 4):
        z = NIV(k)
        pts = [(X0 - .35, Y0 - 1.45), (X1 + .45, Y0 - 1.35), (rnd.uniform(-5.6, -4.8), Y0 - 1.4), (rnd.uniform(-.6, .1), Y0 - 1.4)]
        for i, (x, y) in enumerate(pts):
            kit.cilindro(f"maceta{k}{i}", .20, .40, (x, y, z + .20), E.liso("barro", (.30, .13, .065), .7), j, lados=28, r2=.26, bisel=.01)
            Q.corro(j, (P["an"], P["tr"], P["le"], P["ca"])[(i + k) % 4], [(x, y)], (.75, 1.0) if (i + k) % 4 != 1 else (.55, .7), z + .38, k * 7 + i)
    for x in (-7.4, -3.0, 1.4):
        Q.corro(j, P["fu"] + P["le"], Q.fila((x - .8, Y0 - 1.42), (x + .8, Y0 - 1.42), 4), (.8, 1.1), ZA + .48)
    for y in (-2.8, 1.4):
        Q.corro(j, P["fu"] + P["tr"], Q.fila((X1 + .52, y - .7), (X1 + .52, y + .7), 3), (.6, .8), ZA + .48)


def luces(c, cb):
    for k in range(1, 4):
        z = NIV(k)
        for i, x in enumerate((-6.9, -1.9, 3.1)):
            w = (150, 95, 170, 60, 140, 110, 165, 125, 80)[(k - 1) * 3 + i]
            area(f"apt{k}{i}", (x, -1.6, z + H - .34), (x, -1.6, z), (3.0, 2.4), w * 1.35, (E.CALIDA2, E.CALIDA2, (1.0, .70, .42))[(k + i) % 3])
            area(f"par{k}{i}", (x, 1.0, z + H - .36), (x, 1.36, z + 1.2), (3.6, .10), 42, E.CALIDA)
        area(f"lado{k}", (4.6, 0, z + H - .4), (4.6, 0, z), (1.0, 5.0), 80)
        area(f"balcon{k}", ((X0 + X1) / 2, Y0 - .6, z + H - .31), ((X0 + X1) / 2, Y0 - .9, z), (14.0, .06), 46, capa="exterior")
    for i, x in enumerate((-5.6, 1.8)):
        area(f"local{i}", (x, -1.8, 3.42), (x, -1.8, 0), (6.4, 3.2), 420)
        area(f"localf{i}", (x, .5, 3.42), (x, .85, 1.5), (6.4, .10), 150, E.CALIDA)
    Q.linea_led(c, "galeria", X0 - .4, X1 + .6, Y0 - 1.0, NIV(1) - .29, 230, (-1.7, Y0 - .6, 0))
    Q.linea_led(c, "equipos", X1 + .6, 12.4, -4.15, 3.49, 170, (9.4, -3.62, .2))
    Q.linea_led(c, "azotea", X0 + .2, X1, Y0 + 2.6, cb.bajo(Y0 + 2.6) - .03, 95, (-1.7, Y0 + 2.0, ZA))
    area("caseta", (-5.8, 2.2, ZA + 1.96), (-5.8, 2.38, ZA), (3.4, .05), 22, capa="exterior")
    for i, (x, y, h) in enumerate(((-11.6, -5.6, 7.6), (-12.2, -1.8, 6.6), (13.6, 3.6, 6.6))):
        foco(f"palma{i}", (x + .3, y - .9, .1), (x, y, h), 1400, 42, E.CALIDA2)
    foco("roble", (-8.4, -8.7, .2), (-9.0, -8.3, 3.4), 160, 85, E.CALIDA2)
    for i, y in enumerate((-2.4, 2.2)):
        foco(f"muro_d{i}", (X1 + .7, y, 3.86), (X1 + .02, y, 7.0), 60, 80, E.CALIDA)


def construir(raiz):
    C = lambda n: kit.coleccion(n, raiz)
    c = C("cuerpo")
    cuerpo(c), equipos_pared(c)
    cb = pergola(c)
    interior(C("interior")), paisaje(C("jardin")), luces(C("luminarias"), cb)
    pv = E.paneles(C("paneles"), cb.M, 13, 5, s0=.18, x0=(X0 + X1) / 2 + .1 - 6.5 * E.MW - 6 * E.GAP, alza=.10)
    eq = Q.equipos_ci(E.columnas(raiz), OE, 2, 2, K, 3.28 / K)
    # Bajan por el pie delantero derecho de la pérgola, por la arista de la fachada y entran al patio de equipos.
    xp, xv = X1 - .2, X1 + .92
    e = cb.M @ Vector((xp, .10, -.1))
    sube = [*E.ruta_paneles(pv, xp, .16)[:2], e, Vector((xp, Y0 - .78, ZA + .5)), Vector((xv, Y0 - 1.9, ZA + .3)), Vector((xv, Y0 - 1.92, NIV(1))), Vector((eq["xb"], -4.9, 3.72)), Vector((eq["xb"], -3.7, 3.5))]
    kit.cajas("montante", [((xv, Y0 - 1.93, (ZA + NIV(1)) / 2), (.07, .07, ZA - NIV(1) + .4))], E.liso("tubo_z", (.30, .303, .314), .34, 1.0), c, bisel=.02, seg=4)
    t = eq["rutas"]["casa"][-1]
    return Q.flujos(pv, eq, Vector((1.6, Y0 + .2, 5.3)), sube, [Vector((t.x, -3.0, 3.4)), Vector((X1 - 1, -3.0, 3.6))])
