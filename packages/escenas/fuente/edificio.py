"""«edificio»: cuatro plantas de apartamentos. Forjados claros que vuelan, persianas de teca que corren y una pérgola solar en la azotea."""
import kit
import math
import random
from mathutils import Vector

import estudio as E
import piezas as Q
from estudio import bloque, muro, pon

ESCENA = dict(id="edificio", nombre="Edificio", centro=(.8, -1.4, 7.0), ancho=34.0, sube=.040, suelo=((1.0, -2.6), (16.5, 15.0), .58))
X0, X1, Y0, Y1, H = -7.6, 6.4, -5.0, 5.6, 3.15


def construir(raiz):
    C = lambda n: kit.coleccion(n, raiz)
    c, j = C("cuerpo"), C("jardin")
    es, co, pi, br = E.estuco(suelo=.2), E.coralina(z0=.2, pw=1.2, ph=.6), E.losas("piso", (.52, .47, .40), 1.2, 1.2), Q.bronce()
    Q.suelo(j, E.cesped_suelo())
    bloque("acera", (-10.4, -10.4, -.05), (14.2, -5.2, .12), pi, j)
    bloque("base", (X0 - .6, -7.0, -.05), (13.4, 6.4, .20), pi, c)
    rnd = random.Random(4)
    for k in range(4):
        z = .20 + H * k + (.5 if k else 0)
        hh = H + (.5 if k == 0 else 0)
        zt = z + hh - .28
        bloque(f"forjado{k}", (X0 - 1.0, Y0 - 1.9, zt), (X1 + 1.1, Y1 + .4, zt + .28), Q.remate(), c, .015)
        muro(f"der{k}", "Y", Y0 + .3, Y1, .25, z, zt, es if k else co, c, [(-3.0, -1.4, z + .9, z + 2.4), (1.4, 3.6, z + .9, z + 2.4)], cara=X1)
        E.ventana(f"vd{k}a", "Y", -3.0, -1.4, z + .9, z + 2.4, X1 - .08, c, hojas=2)
        E.calado(f"vd{k}b", "Y", 1.42, 3.58, z + .92, z + 2.38, X1 - .05, E.liso("calado", (.62, .56, .47), .8, var=.04), c, paso=.36)
        muro(f"fondo{k}", "X", X0, X1 - .25, .25, z, zt, es, c, cara=Y1 - .25)
        muro(f"izq{k}", "Y", Y0 + .3, Y1 - .25, .25, z, zt, es, c, cara=X0 + .25)
        E.ventana(f"frente{k}", "X", X0 + .25, X1 - .25, z, zt, Y0 + .3, c, hojas=10 if k else 8, prof=.12)
        if k:
            bloque(f"medianera{k}", (-.75, Y0 - 1.6, z), (-.45, Y0 + .4, zt), es, c)
            Q.baranda(c, f"bar{k}", [(X0 - .85, Y0 - 1.75), (X1 + .95, Y0 - 1.75), (X1 + .95, Y0 + .3)], z)
            for a, w in ((rnd.uniform(-6.9, -5.6), 2.2), (rnd.uniform(-3.6, -2.9), 1.5), (rnd.uniform(.2, 1.4), 1.5), (rnd.uniform(3.4, 4.4), 2.2)):
                Q.lamas(c, f"persiana{k}", "X", a, a + w, z + .05, zt - .04, Y0 - 1.25, .12, prof=.05)
            bloque(f"jardinera{k}", (X1 - .6, Y0 - 1.6, z), (X1 + .8, Y0 - 1.15, z + .5), Q.remate(), c)
            for q in range(3):
                pon(E.espada("lengua", .7, 4, 20, .034, None, .25), X1 - .3 + q * .4, Y0 - 1.38, z + .45, .9, q, c)
        else:
            kit.cajas("pilares", [((x, Y0 - 1.5, z + hh / 2 - .14), (.30, .30, hh - .28)) for x in (X0 - .5, -4.0, -.6, 2.9, X1 + .6)], co, c, bisel=0)
    za = .20 + H * 4 + .5
    bloque("peto", (X0 - .4, Y0 - .3, za - .3), (X1 + .5, Y1 + .2, za + .02), Q.remate(), c)
    bloque("casetón", (-6.6, 2.2, za), (-2.8, 5.2, za + 2.5), es, c)
    # Pérgola solar: el mismo plano fino e inclinado de la casa, aquí sobre pies de acero.
    cb = Q.Cubierta(X0 - .7, X1 + .8, Y0 - 1.2, 10.0, za + 2.35, 8, .16)
    kit.cajas("perg_pies", [((x, y, (za + cb.bajo(y)) / 2), (.12, .12, cb.bajo(y) - za)) for x in (X0 + .3, -2.9, 1.7, X1 - .2) for y in (Y0 + .3, 1.6)], br, c, bisel=0)
    o = kit.cajas("perg_vigas", [((x, 5.0, -.12), (.10, 9.9, .20)) for x in (X0 + .3, -2.9, 1.7, X1 - .2)] + [((-.55, s, -.05), (14.6, .08, .12)) for s in (.1, 3.3, 6.6, 9.9)], br, c, bisel=0)
    o.matrix_world = cb.M
    # Anexo de equipos a la derecha, a nivel de calle.
    bloque("anexo", (X1 + .9, -3.4, .20), (13.0, 2.6, 3.35), co, c, .02)
    bloque("anexo_t", (X1 + .7, -4.9, 3.35), (13.3, 2.8, 3.60), Q.remate(), c, .02)
    a, b = E.palma_real("palma_a", 8.6, 3, 15, 3.0), E.palma_real("palma_b", 7.4, 8, 14, 2.8)
    for k, x, y, r in ((a, -10.6, -7.6, .4), (b, -11.6, -3.6, 2), (a, 14.4, 1.2, 1), (b, 11.2, 5.0, 4)):
        pon(k, x, y, 0, 1.15, r, j)
    Q.arbol(j, -11.0, 2.8, 7.0, 2.6, 3)
    Q.coche(j, 3.2, -11.8, math.pi, (.55, .54, .52)), Q.coche(j, -3.4, -11.8, math.pi, (.10, .12, .16))
    pv = E.paneles(C("paneles"), cb.M, 12, 5, s0=.25, x0=-.55 - 6 * E.MW - 5.5 * E.GAP, alza=.10)
    eq = Q.equipos_ci(E.columnas(raiz), Vector((X1 + 1.05, -3.4, .20)), 0, 2, 2)
    return Q.flujos(pv, eq, Vector((13.2, -10.8, .15)), Vector((-1.0, Y0 - 1.6, 5.2)), [cb.M @ Vector((X1 + .4, 2.0, .1)), Vector((X1 + .1, -3.2, za)), Vector((X1 + .1, -3.2, 3.7))])
