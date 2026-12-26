"""«fabrica»: nave con una sola cubierta de paneles que cae hacia la calle, oficinas de vidrio y teca en la esquina, y el camión
atracado en el primer muelle, pegado al edificio. Los equipos ocupan el zócalo de coralina del frente."""
import math
import random

import kit
from mathutils import Matrix, Vector

import estudio as E
import muebles as U
import piezas as Q
import vehiculos as V
from estudio import area, bloque, foco, muro, pon

ESCENA = dict(id="fabrica", nombre="Fábrica", centro=(-.7, -2.4, 4.3), ancho=44.6, sube=.070, suelo=((-.6, -3.6), (23.4, 20.0), .60))
X0, X1, Y0, Y1 = -14.0, 13.0, -9.0, 7.4
K = 1.42
OE = Vector((1.35, Y0 - .30, .10))
OX0, OX1, OY = -15.0, -1.8, Y0 - 3.4           # oficinas
MUELLES = [(-7.4, -3.8), (-2.2, 1.4), (3.0, 6.6)]


def nave(c, cb):
    es, co, br = E.estuco(suelo=.2), E.coralina(z0=.1, pw=1.8, ph=.9), Q.bronce()
    ch = E.chapa("fachada", (.60, .57, .51), .15, .5)
    zt = lambda u: cb.bajo(u) + .02
    cinta = (1.0, 12.2, 5.35, 6.35)
    muro("frente", "X", X0, X1, .3, .1, cb.bajo(Y0) + .04, ch, c, [cinta], cara=Y0)
    E.ventana("cinta", "X", *cinta, Y0 + .1, c, hojas=8, corredera=False)
    muro("der", "Y", Y0 + .3, Y1, .3, .1, zt, ch, c, [(a, b, 1.2, 4.7) for a, b in MUELLES] + [(-7.6, 6.8, 5.9, 6.7)], cara=X1)
    E.ventana("cinta_d", "Y", -7.6, 6.8, 5.9, 6.7, X1 - .1, c, hojas=10, corredera=False)
    muro("fondo", "X", X0, X1 - .3, .3, .1, cb.bajo(Y1 - .3) + .02, ch, c, cara=Y1 - .3)
    muro("izq", "Y", Y0 + .3, Y1 - .3, .3, .1, zt, ch, c, cara=X0 + .3)
    # Nervios de la chapa: la escala de la nave.
    bajo_der = lambda y: 6.76 if -7.7 < y < 6.9 else .1
    N = [((OX1 + .3 + .62 * i, Y0 - .03, q), (.07, .06, h)) for i in range(24) for q, h in ([((6.4 + cb.bajo(Y0)) / 2, cb.bajo(Y0) - 6.42), (4.42, 1.8)] if cinta[0] - .1 < OX1 + .3 + .62 * i < cinta[1] + .1 else [((.1 + cb.bajo(Y0)) / 2, cb.bajo(Y0) - .12)])]
    N += [((X1 + .03, y, (bajo_der(y) + zt(y)) / 2), (.06, .07, zt(y) - bajo_der(y) - .03)) for y in [Y0 + .5 + .62 * i for i in range(26)]]
    kit.cajas("nervios", N, ch, c, bisel=0)
    kit.cajas("canalon", [((X1 + .12, y, 3.6), (.13, .13, 7.0)) for y in (Y0 + .35,)] + [((OX1 + .1, Y0 - .10, 3.6), (.13, .13, 7.0))], br, c, bisel=.02)
    # Zócalo de equipos: coralina con visera de luz.
    bloque("muro_eq", (.7, Y0 - .30, .1), (X1 + .02, Y0, 4.55), co, c, .02)
    bloque("visera", (.5, Y0 - 1.75, 4.55), (X1 + .25, Y0, 4.76), Q.remate(), c, .02)
    bloque("visera_c", (.6, Y0 - 1.68, 4.53), (X1 + .16, Y0 - .3, 4.56), E.madera("teca", "X"), c, 0)
    bloque("losa_eq", (.7, Y0 - 2.6, .08), (X1, Y0 - .3, .16), E.hormigon(), c, .01)
    # Muelles: andén, abrigos, puertas; la segunda, abierta.
    bloque("anden", (X1, -8.2, 0), (X1 + 1.0, 7.4, 1.2), E.hormigon(), c, .02)
    kit.cajas("topes", [((X1 + 1.03, y, .95), (.10, .30, .42)) for a, b in MUELLES for y in (a + .35, b - .35)], V.GOMA(), c, bisel=.02)
    pu = E.liso("puerta", (.50, .49, .46), .45, .3)
    for i, (a, b) in enumerate(MUELLES):
        kit.cajas(f"puerta{i}", [((X1 - .16, (a + b) / 2, 1.2 + .438 * (q + .5)), (.07, b - a, .428)) for q in range(8) if i != 1 or q > 5], pu, c, bisel=.01)
        kit.cajas(f"abrigo{i}", [((X1 + .14, y, 3.0), (.28, .32, 3.7)) for y in (a - .14, b + .14)] + [((X1 + .14, (a + b) / 2, 4.86), (.28, b - a + .6, .36))], E.liso("lona_n", (.030, .030, .032), .7), c, bisel=.03)
        kit.cajas(f"num{i}", [((X1 + .285, b + .14, 3.9), (.008, .20, .34))], E.liso("ambar", (.62, .26, .03), .5), c, bisel=0)
    bloque("marquesina", (X1 - .1, -8.4, 5.32), (X1 + 2.3, 7.6, 5.52), Q.remate(), c, .02)
    kit.cajas("tirantes", [((X1 + 1.0, y, 5.85), (2.1, .05, .05), Matrix.Rotation(.36, 3, "Y")) for y in (-8.1, -3.0, 2.2, 7.3)], br, c, bisel=0)
    # Sobre la cubierta: lucernarios y extractores tras los paneles.
    o = kit.cajas("extract", [((x, 16.6, .30), (1.0, 1.0, .56)) for x in (-10, -4.5, 1.0, 6.5)] + [((x, 16.6, .62), (1.2, 1.2, .08)) for x in (-10, -4.5, 1.0, 6.5)], Q.remate(), c, bisel=.03)
    o.matrix_world = cb.M


def oficinas(c):
    co, br, te = E.coralina(z0=.1, pw=1.8, ph=.9), Q.bronce(), E.madera("teca", "Z")
    for k in range(2):
        z = .1 + 3.25 * k
        E.ventana(f"of{k}", "X", OX0 + .5, OX1 - .5, z, z + 2.97, OY + .7, c, hojas=10, prof=.14, corredera=False)
        E.ventana(f"ofd{k}", "Y", OY + .7, Y0, z, z + 2.97, OX1 - .5, c, hojas=2, prof=.14, corredera=False)
        E.ventana(f"ofi{k}", "Y", OY + .7, Y0, z, z + 2.97, OX0 + .64, c, hojas=2, prof=.14, corredera=False)
        bloque(f"of_f{k}", (OX0, OY, z + 2.97), (OX1, Y0, z + 3.25), Q.remate(), c, .02)
        bloque(f"of_c{k}", (OX0 + .1, OY + .1, z + 2.95), (OX1 - .1, Y0, z + 2.98), E.madera("teca", "X"), c, 0)
    Q.lamas(c, "of_lamas", "X", OX0 + .5, OX0 + 6.6, 3.38, 6.3, OY + .32, .26, ancho=.07, prof=.2)
    Q.lamas(c, "of_lamas2", "X", OX1 - 2.6, OX1 - .5, 3.38, 6.3, OY + .32, .26, ancho=.07, prof=.2)

    # Dentro: puestos, estantes, sala de reuniones. Al fondo, la pared de la nave forrada en nogal.
    nog = E.madera("nogal", "Z", (.20, .105, .055))
    for k in range(2):
        z = .1 + 3.25 * k
        kit.cajas(f"of_p{k}", [((OX0 + .8 + .30 * i, Y0 - .04, z + 1.48), (.292, .05, 2.9)) for i in range(40)], nog, c, bisel=0)
        bloque(f"of_s{k}", (OX0 + .5, OY + .7, z), (OX1 - .5, Y0, z + .006), E.losas("piso_int", (.54, .48, .39), .9, .9, rug=(.14, .26)), c, 0)
        for i, x in enumerate((-13.0, -10.2, -7.4, -4.4)):
            if (i + k) % 4 == 3:
                U.sofa(c, x, Y0 - .75, z, 0, 2.0)
            else:
                U.mesa(c, x, Y0 - 1.35, z, 0, 2.0, .9, 2)
                kit.cajas("monitor", [((x + s * .45, Y0 - 1.3, z + 1.02), (.55, .03, .34)) for s in (-1, 1)], E.liso("luna", (.010, .012, .014), .06, barniz=1.0), c, bisel=.005)
            U.lamparas(c, [(x, Y0 - 1.35, z + 2.05)], w=16, r=.17, techo=z + 2.95)


def almacen(c):
    """Estanterías con cajas tras la puerta abierta."""
    rnd = random.Random(8)
    bloque("piso_n", (X0 + .3, Y0 + .3, .1), (X1 - .3, Y1 - .3, 1.2), E.hormigon(), c, 0)
    car = [E.liso(f"carton{i}", q, .85, var=.05) for i, q in enumerate(((.36, .23, .12), (.44, .30, .17), (.30, .19, .10)))]
    ram = E.liso("ambar", (.62, .26, .03), .5)
    for y in (-3.2, .4, 3.2):
        kit.cajas("rack", [((9.0 + a * 2.6, y + b * .5, 3.0), (.10, .10, 3.6)) for a in (-1, 0, 1) for b in (-1, 1)] + [((9.0, y + b * .5, z), (5.3, .06, .12)) for z in (1.9, 3.2, 4.5) for b in (-1, 1)], ram, c, bisel=0)
        L = [((6.8 + 1.1 * i, y, z + .07 + (h := rnd.uniform(.6, 1.0)) / 2), (.95, .95, h)) for z in (1.2, 1.95, 3.25) for i in range(5) if rnd.random() < .85]
        for k in range(3):
            kit.cajas("cajas", L[k::3], car[k], c, bisel=.01)


def paisaje(j):
    pi = E.losas("patio", (.36, .345, .32), 4, 4, .02)
    bloque("patio", (OX1 + .2, -30, -.05), (34, 24, .10), pi, j, 0)
    bloque("patio_i", (-34, -30, -.05), (OX1 + .21, -15.9, .10), pi, j, 0)
    bloque("acera", (OX0 - .6, -13.9, -.02), (OX1 + .2, OY + .9, .14), E.losas("acera", (.50, .46, .39), 1.2, 1.2), j, .01)
    pin = E.liso("asfalto_l", (.58, .56, .51), .7)
    kit.cajas("plazas", [((-14.6 + 2.8 * i, -18.2, .104), (.11, 4.6, .006)) for i in range(5)], pin, j, bisel=0)
    kit.cajas("muelle_l", [((X1 + 4.2, y, .104), (5.0, .13, .006)) for a, b in MUELLES for y in (a - .5, b + .5)], E.liso("ambar_l", (.62, .30, .04), .6), j, bisel=0)
    kit.cajas("bolardos", [((X1 + 1.5, y, .55), (.18, .18, .9)) for y in (-8.7,)] + [((x, Y0 - 3.0, .5), (.16, .16, .8)) for x in (.9, 4.0, 7.1, 10.2, 13.2)], E.liso("ambar", (.62, .26, .03), .5), j, bisel=.03)
    Q.verde(j, ESCENA, [(OX1 + .1, -40, 40, 40), (-40, -40, OX1 + .3, -15.85), (OX0 - .7, -14.0, OX1 + .3, Y0), (X0 - .1, Y0 - .1, X1, Y1 + .1)], .30, .065)
    a_, b_ = MUELLES[0]
    pon(V.camion(largo=4.7, cabina=(.022, .045, .10)), X1 + 1.12, (a_ + b_) / 2, .10, 1.18, 0, kit.coleccion("cuerpo"))           # cuenta para el encuadre
    pon(V.jeepeta("plata", (.42, .43, .44)), -10.4, -18.0, .1, 1, math.radians(90), j)
    pon(V.jeepeta("noche", (.012, .024, .055)), -7.6, -18.2, .1, 1, math.radians(90), j)
    pon(V.jeepeta("arena", (.40, .30, .19)), -4.8, -18.0, .1, 1, math.radians(-90), j)
    # Palés junto al muelle abierto.
    te, ca = E.madera("teca", "X"), E.liso("carton1", (.44, .30, .17), .85, var=.05)
    for x, y, h in ((X1 + 3.2, .9, 1.1), (X1 + 3.3, -.8, .7)):
        kit.cajas("pale", [((x, y + s * .42, .24), (1.2, .12, .13)) for s in (-1, 0, 1)] + [((x + .13 * q, y, .32), (.11, 1.0, .03)) for q in range(-4, 5)], te, j, bisel=0)
        kit.cajas("pale_c", [((x + a * .29, y + b * .24, .34 + h / 4 + q * h / 2), (.56, .46, h / 2 - .01)) for a in (-1, 1) for b in (-1, 1) for q in (0, 1)], ca, j, bisel=.01)
    a, b = E.palma_real("palma_a", 8.6, 3, 15, 3.0), E.palma_real("palma_b", 7.4, 8, 14, 2.8)
    for k, x, y, r in ((a, -16.5, -12.3, .4), (b, -17.6, -8.6, 2), (a, -16.6, -2.5, 1), (b, -16.8, 1.6, 3), (a, -8, 10.8, 1), (b, -2.6, 11.4, 4), (a, 4.4, 11.2, 2)):
        pon(k, x, y, 0, 1.18, r, j)
    co = E.coralina("brocal", (.60, .53, .42), .8, .8, eje="XY")
    bloque("jardinera", (OX0 + .2, -15.4, .0), (OX1 - 2.4, -14.1, .55), co, j)
    bloque("jardinera_t", (OX0 + .32, -15.28, .5), (OX1 - 2.52, -14.22, .57), E.tierra(), j, 0)
    P = Q.plantas()
    Q.corro(j, P["le"], Q.fila((OX0 + .7, -14.5), (OX1 - 2.9, -14.5), 16), (1.4, 1.9), .55)
    Q.corro(j, P["fu"], Q.fila((OX0 + .7, -15.0), (OX1 - 2.9, -15.0), 11), (1.1, 1.5), .55)
    Q.corro(j, P["pl"], [(-16.6, -10.4), (-16.2, -6.8), (-16.8, -4.6)], (1.3, 1.6))
    Q.corro(j, P["an"] + P["ca"], [(-16.2, -12.4), (-16.4, -11.4), (-15.9, -9.0), (-16.0, -7.8), (-15.8, -5.4)], (2.2, 3.0))
    Q.corro(j, P["tr"], [(-16.3, -13.6), (-15.8, -8.3)], (1.4, 1.8))


def luces(c, cb):
    for k in range(2):
        z = .1 + 3.25 * k
        for i, x in enumerate((-12.6, -8.4, -4.2)):
            area(f"of{k}{i}", (x, OY + 1.9, z + 2.9), (x, OY + 1.9, 0), (3.4, 1.8), 210)
        area(f"ofp{k}", (-8.4, Y0 - .5, z + 2.88), (-8.4, Y0 - .06, z + 1), (11.6, .10), 230, E.CALIDA)
    area("nave1", (4, -4.5, 6.4), (4, -4.5, 0), (14, 5), 1500)
    area("nave2", (8, 2.4, 6.9), (8, 2.4, 0), (8, 6), 1100)
    Q.linea_led(c, "equipos", 1.0, X1 - .2, Y0 - 1.0, 4.52, 420, (7, Y0 - .32, .3))
    Q.linea_led(c, "muelles", -8.0, 7.2, X1 + 1.5, 5.30, 420, (X1 + 1.2, -.4, 0), "Y")
    Q.linea_led(c, "of_alero", OX0 + .4, OX1 - .4, OY + .16, 6.30, 90, ((OX0 + OX1) / 2, OY + .1, 0))
    area("zocalo", ((OX0 + OX1) / 2, OY + .02, .20), ((OX0 + OX1) / 2, OY - 2, 0), (12.6, .05), 26, E.CALIDA, "exterior")
    for i, (x, y, h) in enumerate(((-16.5, -12.3, 8.4), (-17.6, -8.6, 7.4), (-16.6, -2.5, 8.4))):
        foco(f"palma{i}", (x + .3, y - 1.1, .1), (x, y, h), 1700, 42, E.CALIDA2)
    for i, x in enumerate((-13, -10, -7)):
        foco(f"jard{i}", (x, -15.9, .2), (x, -14.5, 1.0), 40, 95, E.CALIDA)


def construir(raiz):
    C = lambda n: kit.coleccion(n, raiz)
    c = C("cuerpo")
    cb = Q.Cubierta(X0 - .6, X1 + .6, Y0 - .8, Y1 - Y0 + 1.6, 7.45, 6, .38).hacer(C("cubierta"), paso=.66)
    nave(c, cb), oficinas(c), almacen(C("interior")), paisaje(C("jardin")), luces(C("luminarias"), cb)
    n = 11
    w = n * E.MW + (n - 1) * E.GAP
    pv = E.paneles(C("paneles"), cb.M, n, 8, s0=1.0, x0=X1 - .1 - w)
    E.paneles(C("paneles"), cb.M, n, 8, s0=1.0, x0=X0 + .1)
    eq = Q.equipos_ci(E.columnas(raiz), OE, 4, 3, K, 4.42 / K)
    # Del borde de los paneles al alero, por la fachada hasta la visera y a la bandeja de los inversores.
    xb = eq["xb"]
    kit.cajas("bajante_f", [((xb + d, Y0 - .06, (4.76 + cb.bajo(Y0)) / 2), (.06, .06, cb.bajo(Y0) - 4.76)) for d in (-.10, 0, .10)], E.liso("tubo_z", (.30, .303, .314), .34, 1.0), c, bisel=.02, seg=4)
    sube = [*E.ruta_paneles(pv, xb, .38, desde=X1 - .1), Vector((xb, Y0 - .14, cb.bajo(Y0) - .05)), Vector((xb, Y0 - .14, 4.80)), Vector((xb, Y0 - .45, 4.50))]
    t = eq["rutas"]["casa"][-1]
    return Q.flujos(pv, eq, Vector((-5.0, OY + .9, 5.0)), sube, [Vector((t.x, Y0 + .6, 4.6)), Vector((OX1 - 1, Y0 + .3, 5.0))])
