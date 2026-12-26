"""«fabrica»: nave con una sola cubierta de paneles, oficinas de vidrio en la esquina y muelles de carga al costado."""
import kit
import math
from mathutils import Vector

import estudio as E
import piezas as Q
from estudio import bloque, muro, pon

ESCENA = dict(id="fabrica", nombre="Fábrica", centro=(.4, -2.0, 5.2), ancho=57.0, sube=.045, suelo=((.6, -4.0), (30.0, 26.0), .60))
X0, X1, Y0, Y1 = -19, 15, -10, 12


def construir(raiz):
    C = lambda n: kit.coleccion(n, raiz)
    c, j = C("cuerpo"), C("jardin")
    es, co, br = E.estuco(suelo=.2), E.coralina(z0=.2, pw=1.8, ph=.9), Q.bronce()
    ch = E.chapa("fachada", (.60, .57, .51), .15, .5)
    Q.suelo(j, E.cesped_suelo())
    bloque("patio", (X0 - 3, -21, -.05), (28, 14, .10), E.losas("patio", (.36, .345, .32), 4, 4, .02), j, 0)
    cb = Q.Cubierta(X0 - .6, X1 + .6, Y0 - .8, Y1 - Y0 + 1.6, 8.3, 5, .42).hacer(C("cubierta"), paso=.8)
    zt = lambda u: cb.bajo(u) + .02
    muelles = [(-6.4 + 5.2 * i, -2.6 + 5.2 * i) for i in range(3)]
    muro("frente", "X", X0, X1, .3, .1, cb.bajo(Y0) + .04, ch, c, [(1.5, 13.5, 5.6, 6.7)], cara=Y0)
    E.ventana("cinta", "X", 1.5, 13.5, 5.6, 6.7, Y0 + .1, c, hojas=8, corredera=False)
    muro("der", "Y", Y0 + .3, Y1, .3, .1, zt, ch, c, [(a, b, 1.2, 5.0) for a, b in muelles], cara=X1)
    muro("fondo", "X", X0, X1 - .3, .3, .1, cb.bajo(Y1) + .02, ch, c, cara=Y1 - .3)
    muro("izq", "Y", Y0 + .3, Y1 - .3, .3, .1, zt, ch, c, cara=X0 + .3)
    # Nervios de la fachada: escala.
    kit.cajas("nervios", [((X0 + .5 + i, Y0 - .03, (.1 + cb.bajo(Y0)) / 2), (.06, .06, cb.bajo(Y0) - .15)) for i in range(20, 34)] +
              [((X1 + .03, Y0 + .5 + i, (.1 + zt(Y0 + .5 + i)) / 2 + (2.45 if any(a - .1 < Y0 + .5 + i < b + .1 for a, b in muelles) else 0)), (.06, .06, zt(Y0 + .5 + i) - .15 - (4.9 if any(a - .1 < Y0 + .5 + i < b + .1 for a, b in muelles) else 0))) for i in range(22)], ch, c, bisel=0)
    # Muelles: plataforma, abrigos, puertas y marquesina.
    bloque("anden", (X1, -7.4, 0), (X1 + 1.2, 9.4, 1.2), E.hormigon(), c, .02)
    for i, (a, b) in enumerate(muelles):
        kit.cajas(f"puerta{i}", [((X1 - .12, (a + b) / 2, 1.2 + .48 * (q + .5)), (.08, b - a, .47)) for q in range(8)], E.liso("puerta", (.50, .49, .46), .45, .3), c, bisel=.01)
        kit.cajas(f"abrigo{i}", [((X1 + .12, y, 3.2), (.24, .30, 4.0)) for y in (a - .1, b + .1)] + [((X1 + .12, (a + b) / 2, 5.1), (.24, b - a + .5, .35))], E.liso("goma", (.012, .012, .013), .7), c, bisel=.03)
    bloque("marquesina", (X1 - .1, -8.0, 5.9), (X1 + 3.4, 10.0, 6.12), Q.remate(), c, .02)
    # Camión atracado.
    cam = E.liso("furgon", (.62, .61, .58), .4, var=.03)
    bloque("camion_caja", (X1 + 1.4, 4.1, 1.15), (X1 + 9.2, 6.6, 3.95), cam, j, .04)
    bloque("camion_chasis", (X1 + 1.6, 4.5, .55), (X1 + 11.2, 6.2, .95), E.liso("goma", (.012, .012, .013), .7), j, .02)
    E.prisma("camion_cab", [(X1 + 9.6, .7), (X1 + 9.6, 3.3), (X1 + 11.0, 3.3), (X1 + 11.7, 2.1), (X1 + 11.8, .7)], "Y", 4.15, 6.55, E.liso("cabina", (.10, .16, .30), .25, barniz=1.0), j, .08, 3)
    for x in (2.6, 3.9, 8.0, 10.6):
        for y in (4.4, 6.3):
            kit.cilindro("rueda", .5, .32, (X1 + x, y, .5), E.liso("goma", (.012, .012, .013), .7), j, eje="Y", lados=28, bisel=.03)
    # Oficinas: dos plantas de vidrio en la esquina delantera izquierda.
    ox0, ox1, oy = X0 - 1.2, -1.4, Y0 - 4.6
    for k in range(2):
        z = .1 + 3.5 * k
        E.ventana(f"of{k}", "X", ox0 + .5, ox1 - .5, z, z + 3.2, oy + .8, c, hojas=11, prof=.14, corredera=False)
        E.ventana(f"ofd{k}", "Y", oy + .8, Y0, z, z + 3.2, ox1 - .5, c, hojas=3, prof=.14, corredera=False)
        bloque(f"of_f{k}", (ox0, oy, z + 3.2), (ox1, Y0, z + 3.5), Q.remate(), c, .02)
        bloque(f"of_n{k}", (ox0 + 5, -10.6, z), (ox1 - 5, Y0, z + 3.2), co, c, 0)
    Q.lamas(c, "of_lamas", "X", ox0 + .5, ox0 + 7.2, 3.62, 6.8, oy + .4, .28, ancho=.08, prof=.2)
    a, b = E.palma_real("palma_a", 8.6, 3, 15, 3.0), E.palma_real("palma_b", 7.4, 8, 14, 2.8)
    for i, (x, y) in enumerate(((-20.2, -17.2), (-14.4, -18.6), (-22.0, -2.5), (4, 16), (-8, 16))):
        pon((a, b)[i % 2], x, y, 0, 1.25, i, j)
    Q.coche(j, .6, -18.6, 0, (.55, .54, .52)), Q.coche(j, -2.0, -16.8, math.pi / 2, (.08, .10, .15))
    pv = E.paneles(C("paneles"), cb.M, 13, 10, s0=1.6, x0=X0 + 1.0)
    E.paneles(C("paneles"), cb.M, 13, 10, s0=1.6, x0=X0 + 1.0 + 13 * 1.154 + 1.6)
    # Patio de equipos delante, a la derecha: pared propia y contenedor de baterías.
    bloque("muro_eq", (2.6, Y0 - 1.6, .1), (14.2, Y0 - 1.3, 3.3), co, c, .02)
    eq = Q.equipos_ci(E.columnas(raiz), Vector((3.0, Y0 - 1.6, .10)), 0, 6, 3, 1.05)
    return Q.flujos(pv, eq, Vector((17, -19, .1)), Vector((-9, oy + .8, 4)), [cb.M @ Vector((3.6, .5, .2)), Vector((3.6, Y0 - 1.5, 7.6))])
