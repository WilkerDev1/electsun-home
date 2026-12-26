"""«casa»: vivienda dominicana contemporánea de una planta.

Una sola cubierta inclinada, fina, flota sobre la sala abierta a la galería y un cuerpo macizo de piedra coralina que lleva los
equipos justo debajo de los paneles. A la izquierda el plano de la cubierta sigue, ya hueco, como pérgola: una palma la atraviesa y
raya de sombra un muro encalado. La galería vuela sobre un espejo de agua que la duplica."""
import math
import random

import bmesh
import kit
from mathutils import Matrix, Vector

import estudio as E
import muebles as U
from estudio import bloque, foco, area, muro, prisma, pon

ESCENA = dict(id="casa", nombre="Casa", centro=(-1.15, -1.2, 2.0), ancho=20.2, sube=.075, suelo=((-.95, -1.8), (10.5, 9.4), .56))
ANG = math.radians(11)
YE, ZE, ESP = -3.85, 3.34, .20                 # arista del alero, cara superior; canto
LX0, LX1, LARGO = -5.75, 5.45, 7.35
Z = .30                                        # nivel de la casa sobre el césped
CUB = Matrix.Translation((0, YE, ZE)) @ Matrix.Rotation(ANG, 4, "X")
bajo = lambda y: ZE + (y - YE) * math.tan(ANG) - ESP / math.cos(ANG)
MT = -3.0                                      # cara del muro técnico


def cubierta(col):
    ch, bl = E.chapa(), E.liso("remate", (.66, .62, .55), .5, var=.04)
    L, W = LARGO, LX1 - LX0
    cx = (LX0 + LX1) / 2
    n = round((W - .16) / .46)
    p = (W - .16) / n
    x0 = LX0 + .08
    o = kit.cajas("cub_bandejas", [((x0 + p * (i + .5), L / 2, -.006), (p - .004, L - .12, .012)) for i in range(n)], ch, col, bisel=.003, seg=1)
    o.matrix_world = CUB
    o = kit.cajas("cub_juntas", [((x0 + p * i, L / 2, .018), (.012, L - .12, .040)) for i in range(n + 1)], ch, col, bisel=.003, seg=1)
    o.matrix_world = CUB
    o = kit.caja("cub_losa", (W - .10, L - .10, ESP - .03), (cx, L / 2, -(ESP - .03) / 2 - .014), E.madera("teca", "X"), col, bisel=0)
    o.matrix_world = CUB @ o.matrix_basis
    o = kit.cajas("cub_canto", [((cx, 0, -ESP / 2 + .015), (W, .07, ESP + .03)), ((cx, L, -ESP / 2 + .015), (W, .07, ESP + .03)),
                                ((LX0, L / 2, -ESP / 2 + .015), (.07, L, ESP + .03)), ((LX1, L / 2, -ESP / 2 + .015), (.07, L, ESP + .03))], bl, col, bisel=.006)
    o.matrix_world = CUB
    # Canalón oculto y su sombra en el alero, y dos ventilaciones en la parte alta.
    o = kit.cajas("cub_vent", [((-4.2, L - .75, .10), (.11, .11, .22)), ((-4.2, L - .75, .22), (.19, .19, .03)), ((3.9, L - .75, .10), (.11, .11, .22)), ((3.9, L - .75, .22), (.19, .19, .03))], bl, col, bisel=.01)
    o.matrix_world = CUB


PX = -8.15                                     # extremo de la pérgola


def pergola(col):
    """El plano de la cubierta continúa como un marco con lamas; la palma pasa por el centro."""
    bl, te = E.liso("remate", (.66, .62, .55), .5, var=.04), E.madera("teca", "X")
    w, y1 = LX0 - PX, 4.7
    m = (PX + LX0) / 2
    o = kit.cajas("perg_marco", [((m, 0, -ESP / 2 + .015), (w + .07, .07, ESP + .03)), ((m, y1, -ESP / 2 + .015), (w + .07, .07, ESP + .03)), ((PX, y1 / 2, -ESP / 2 + .015), (.07, y1 + .07, ESP + .03))], bl, col, bisel=.006)
    o.matrix_world = CUB
    L = []
    for i in range(27):
        s = .17 + i * .168
        if 2.35 < s < 3.65:                         # hueco de la palma, con su brochal
            continue
        L.append(((m, s, -.09), (w - .07, .045, .13)))
    L += [((m + d, 3.0, -.09), (.05, 1.32, .14)) for d in (-.62, .62)]
    L += [((m + d, s, -.09), (w / 2 - .65, .045, .13)) for d, sg in ((-(w / 4 + .30), 1), (w / 4 + .30, 1)) for s in (2.52, 2.69, 2.86, 3.02, 3.19, 3.36, 3.53)]
    o = kit.cajas("perg_lamas", L, te, col, bisel=.004)
    o.matrix_world = CUB
    br = E.liso("bronce", (0.045, 0.036, 0.028), 0.38, 0.6, 0.05)
    kit.cajas("perg_pilar", [((PX + .10, y, (bajo(y) + .02) / 2), (.07, .07, bajo(y) + .02)) for y in (-3.60, .6)], br, col, bisel=.004)


def cuerpo(col):
    es, co = E.estuco(suelo=Z), E.coralina(z0=Z, u0=.12)
    pi = E.losas("piso", (.56, .50, .41), .90, .90)
    # Plataforma: losa volada con su sombra.
    bloque("plataforma", (-5.30, -4.15, Z - .13), (5.10, 3.15, Z), pi, col, .012)
    bloque("plataforma_base", (-5.10, -3.95, -.05), (4.90, 3.0, Z - .13), E.liso("hueco", (.03, .027, .024), .9), col, 0)
    muro("muro_tecnico", "X", 1.0, 5.0, .24, Z, bajo(MT) + .06, co, col, cara=MT, bisel=.012)
    # Costado derecho: ventana vertical y calado del patio de servicio.
    muro("costado_d", "Y", MT + .242, 2.95, .20, Z, lambda y: bajo(y) + .02, es, col, [(-1.75, -.85, Z + .12, 2.72), (.30, 2.10, 1.05, 2.85)], cara=4.96)
    E.ventana("vent_d", "Y", -1.75, -.85, Z + .12, 2.72, 4.90, col, hojas=1, marco=.045)
    E.calado("calado", "Y", .32, 2.08, 1.07, 2.83, 4.93, E.liso("calado", (.62, .56, .47), .8, var=.04), col, paso=.295, prof=.13)
    # Entre la ventana y el calado, un paño de teca que da relieve al costado cuando queda en sombra por la tarde.
    kit.cajas("costado_t", [((4.985, y, (Z + .02 + bajo(y)) / 2), (.05, .062, bajo(y) - Z - .06)) for y in [-.74 + .098 * i for i in range(10)]], E.madera("teca", "Z"), col, bisel=.004)
    kit.cajas("costado_h", [((4.968, -.30, (Z + bajo(-.74)) / 2), (.012, .98, bajo(-.74) - Z - .06))], E.liso("hueco", (.03, .027, .024), .9), col, bisel=0)
    muro("fondo", "X", -5.0, 4.76, .20, Z, bajo(2.85) + .02, es, col, cara=2.75)
    muro("costado_i", "Y", -1.9, 2.75, .20, Z, lambda y: bajo(y) + .02, es, col, cara=-4.80)
    muro("div", "Y", MT + .24, 2.75, .16, Z, lambda y: bajo(y) + .02, es, col, cara=1.16)
    # Dintel, vidrio de la sala y puerta de teca.
    bloque("dintel", (-5.0, -1.90, 2.86), (1.0, -1.72, bajo(-1.9) + .02), es, col, .008)
    E.ventana("sala", "X", -4.80, -.12, Z, 2.86, -1.88, col, hojas=4, marco=.055, prof=.11)
    te = E.madera("teca", "Z")
    kit.cajas("puerta", [((-.06 + .118 * (i + .5), -1.80, (Z + 2.86) / 2), (.112, .06, 2.86 - Z - .02)) for i in range(9)], te, col, bisel=.004)
    kit.caja("tirador", (.03, .05, 1.1), (.08, -1.90, 1.45), E.liso("laton", (.55, .36, .14), .30, 1.0), col, bisel=.004)
    # Celosía de la galería y pilares finos.
    n = 17
    kit.cajas("celosia", [((-4.92, -3.72 + 1.80 * i / (n - 1), (Z + bajo(-3.72 + 1.80 * i / (n - 1))) / 2), (.13, .045, bajo(-3.72 + 1.80 * i / (n - 1)) - Z)) for i in range(n)], te, col, bisel=.004)
    br = E.liso("bronce", (0.045, 0.036, 0.028), 0.38, 0.6, 0.05)
    kit.cajas("pilares", [((x, -3.60, (Z + bajo(-3.6)) / 2), (.07, .07, bajo(-3.6) - Z)) for x in (-4.70, -1.90, .72)], br, col, bisel=.004)
    # Escalones y pasos.
    for i, (a, b, z) in enumerate(((-4.95, -4.17, .155),)):
        bloque(f"escalon{i}", (-1.05, a, z - .10), (1.00, b, z), pi, col, .010)
    rnd = random.Random(5)
    for i in range(6):
        y = -5.50 - .72 * i
        x = -.02 + .10 * i + .04 * i * i
        o = kit.caja(f"paso{i}", (1.45, .54, .07), (x, y, .030), pi, col, bisel=.010)
        o.rotation_euler = (0, 0, -.03 * i + rnd.uniform(-.01, .01))


def sala(col):
    """Lo que se ve por el vidrio."""
    nog = E.madera("nogal", "Z", (.20, .105, .055))
    kit.cajas("panel_fondo", [((-4.70 + .30 * i, 2.71, 1.75), (.292, .04, 2.88)) for i in range(20)], nog, col, bisel=.003)
    bloque("piso_int", (-4.8, -1.80, Z), (1.0, 2.74, Z + .004), E.losas("piso_int", (.54, .48, .39), .9, .9, rug=(.14, .26)), col, 0)
    U.alfombra(col, -3.15, .15, Z, 2.9, 2.1)
    U.sofa(col, -3.20, 1.25, Z, 0, 2.5, chaise=-1)
    U.mesa(col, -.55, 1.0, Z, math.pi / 2, 2.1, .95, 3)
    c = E.trae("modern_arm_chair_01", unir=True)[0]
    pon(c, -1.92, -.35, Z, 1.0, math.radians(110), col)
    pon(E.trae("modern_coffee_table_01", unir=True)[0], -3.15, -.05, Z, .95, 0, col)
    pon(E.trae("potted_plant_02", unir=True)[0], -4.35, -1.05, Z, 1.15, 1, col)
    kit.cajas("cuadros", [((-3.2, 2.67, 1.95), (1.5, .03, .95))], E.liso("cuadro", (.55, .50, .42), .8), col)
    kit.cajas("cuadros2", [((-3.35, 2.65, 1.90), (.62, .02, .5)), ((-2.85, 2.65, 2.05), (.34, .02, .6))], E.liso("cuadro2", (.36, .15, .075), .8), col)
    U.lamparas(col, [(-.55, .45, 1.95), (-.55, 1.00, 2.10), (-.55, 1.55, 1.95)], w=11, r=.12, techo=bajo(1.0))
    # Lámpara de pie junto al sofá.
    kit.cilindro("pie", .012, 1.35, (-4.45, 1.55, Z + .68), E.liso("bronce", (0.045, 0.036, 0.028), 0.38, 0.6, 0.05), col, lados=12)
    kit.cilindro("pantalla", .20, .30, (-4.45, 1.55, Z + 1.48), E.luz_mat("pantalla", E.CALIDA2, 5.0, "interior"), col, lados=40, r2=.16)
    # Dormitorio, detrás de la ventana del costado: cortina y cama.
    bloque("cama", (2.4, -1.9, Z), (4.3, -.4, Z + .5), U.tela("crudo", (.60, .55, .47)), col, .06, 4)
    n = 22
    kit.cajas("cortina", [((4.60 + .03 * math.sin(i * 1.9), -1.80 + .021 * i, 1.55), (.05, .026, 2.4)) for i in range(n)], U.tela("lino_c", (.66, .61, .53)), col, bisel=.010)


def paisaje(col):
    pie = E.coralina("brocal", (.60, .53, .42), .80, .80, eje="XY")
    # Espejo de agua.
    x0, x1, y0, y1, b = -8.10, -1.30, -6.55, -4.02, .26
    for i, (p, q) in enumerate((((x0, y0), (x1, y0 + b)), ((x0, y1 - b), (-5.32, y1)), ((x0, y0 + b), (x0 + b, y1 - b)), ((x1 - b, y0 + b), (x1, y1)))):
        bloque(f"brocal{i}", (*p, -.1), (*q, .15), pie, col, .012)
    bloque("espejo", (x0 + b - .01, y0 + b - .01, -.05), (x1 - b + .01, y1, .10), E.agua(), col, 0)
    # Muro encalado que alarga la casa, con un hueco que enmarca el jardín.
    muro("muro_patio", "X", -8.05, -5.02, .26, -.05, 2.62, E.estuco("cal", (.74, .69, .605)), col, [(-6.35, -5.55, 1.15, 1.95)], cara=-2.35, bisel=.014)
    # Suelos.
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=16)
    kit.objeto("cesped_suelo", bm, E.cesped_suelo(), col, (0, 0, 0), suave=False)
    gr = E.grava()
    bloque("franja", (-8.05, -4.03, -.05), (-5.28, -2.36, .10), E.losas("piso", (.56, .50, .41), .90, .90), col, .010)
    gravas = [(-1.30, -4.62, 5.45, -3.9), (5.0, -4.62, 5.95, 3.9)]
    for i, (a, b_, c, d) in enumerate(gravas):
        bloque(f"grava{i}", (a, b_, -.05), (c, d, .022 + .002 * i), gr, col, 0)
    bloque("borde_grava", (5.95, -4.62, -.05), (5.99, 3.9, .045), E.liso("bronce", (0.045, 0.036, 0.028), 0.38, 0.6, 0.05), col, 0)
    bloque("arriate", (-8.05, -2.1, -.05), (-5.02, -.2, .06), E.tierra(), col, 0)
    fuera = [(x0 - .02, y0 - .02, x1 + .02, y1 + .02), (-5.3, -4.15, 5.2, 3.2), (-1.3, -4.65, 6.0, 3.9), (-8.1, -4.1, -5.0, -.2), (-1.08, -4.98, 1.03, -4.1)]
    pasos = [(-.02 + .10 * i + .04 * i * i, -5.50 - .72 * i) for i in range(6)]

    def dentro(x, y):
        if any(a - .05 < x < c + .05 and b_ - .05 < y < d + .05 for a, b_, c, d in fuera):
            return False
        return not any(abs(x - a) < .80 and abs(y - b_) < .34 for a, b_ in pasos)
    E.cesped(col, dentro, ESCENA)
    # Palmas: detrás del muro encalado, para que dibujen su sombra en él por la tarde.
    pr, pr2, pr3 = E.palma_real("palma_a", 7.4, 3, 15, 2.9), E.palma_real("palma_b", 6.1, 8, 14, 2.7), E.palma_real("palma_c", 5.2, 12, 13, 2.5)
    pon(pr, (PX + LX0) / 2, YE + 3.0 * math.cos(ANG), 0, 1, .4, col), pon(pr3, -8.9, 2.2, 0, 1.05, 2.1, col)
    pon(pr2, 1.2, 6.2, 0, 1.0, 1.2, col)
    # Tropicales bajos.
    pl, pl2 = E.platanera("plat_a", 2.5, 2), E.platanera("plat_b", 2.0, 5, 7)
    pon(pl, 5.55, 3.75, 0, .85, .3, col), pon(pl2, 6.15, 2.6, 0, .75, 2.2, col), pon(pl2, -9.0, -1.6, 0, 1.05, 1.0, col)
    an, he, ca = E.trae("anthurium_botany_01", sat=1.05, val=.9), E.trae("fern_02", val=.9), E.trae("calathea_orbifolia_01", val=.9)
    es = E.espada("lengua", .62, 4, 20, .030, [(.045, .085, .030), (.075, .115, .045), (.12, .15, .06)], .25)
    fu = E.espada("fuente", .75, 6, 90, .0045, [(.10, .14, .045), (.16, .19, .065), (.24, .235, .10)], .85)
    tr = E.trinitaria("trinitaria_a", .8, 1.15, 2, .62)
    rnd = random.Random(9)

    def corro(lista, pts, e=(.9, 1.2), z=0.02):
        for x, y in pts:
            pon(rnd.choice(lista), x + rnd.uniform(-.05, .05), y + rnd.uniform(-.05, .05), z, rnd.uniform(*e), rnd.uniform(0, 6.28), col)
    # Trinitaria guiada en el costado, tras el calado.
    for y, z, e in ((2.62, .0, .95), (2.70, .75, .80), (2.52, 1.45, .72), (2.66, 2.05, .62), (2.30, 2.55, .50)):
        pon(tr, 5.12, y, z, e, y * 9 + z, col)
    corro([es], [(5.30, -2.6), (5.42, -2.25), (5.28, -.35), (5.38, 0.0), (5.30, .35)], (.85, 1.1))
    corro([fu], [(5.55, -3.6), (5.35, -4.2), (5.60, -3.0), (5.6, -1.4), (5.55, 1.0), (6.35, .9), (6.4, 3.4), (-1.0, -6.85), (-1.45, -6.95), (-8.85, -4.6), (-8.9, -5.4), (-8.75, -6.2)], (.85, 1.2))
    corro(an, [(6.45, 1.9), (6.35, 2.9), (7.1, 2.3), (6.5, .3), (5.45, 1.9), (5.5, 2.6), (-8.7, -2.2)], (1.3, 1.8))
    corro(ca, [(6.3, 1.4), (6.9, .8), (5.45, 3.2), (-8.6, -2.9), (-8.75, -1.2)], (1.5, 2.0))
    corro(he, [(6.7, -.15), (6.25, -.35), (7.3, .4), (-8.6, -3.6), (-8.4, -.3)], (1.1, 1.5))
    corro(an + ca, [(-7.8, -1.7), (-7.5, -1.2), (-7.3, -.6), (-6.4, -1.7), (-6.0, -1.3), (-5.5, -1.6), (-5.6, -.8)], (1.6, 2.2))
    pon(tr, -8.45, -1.7, .0, 1.15, .5, col)
    # Galería: dos tumbonas miran al agua.
    pon(E.trae("mid_century_lounge_chair", unir=True)[0], -3.95, -3.0, Z, .92, math.radians(35), col)
    pon(E.trae("mid_century_lounge_chair", unir=True)[0], -2.75, -3.05, Z, .92, math.radians(-25), col)
    kit.cilindro("mesita", .24, .40, (-3.35, -2.75, Z + .20), E.madera("teca", "Z"), col, lados=40, bisel=.01)
    pon(E.trae("potted_plant_01", unir=True)[0], .55, -2.45, Z, .95, 2, col)


def luces(col):
    # Interior: la luz sale de rincones, no de un plafón.
    area("sala1", (-3.1, .6, bajo(.6) - .05), (-3.1, .6, 0), (3.0, 2.2), 230)
    area("sala2", (-.6, 1.0, bajo(1.0) - .05), (-.6, 1.0, 0), (1.2, 2.2), 115)
    area("fondo", (-2.0, 2.40, bajo(2.4) - .05), (-2.0, 2.75, 1.2), (5.2, .10), 150, E.CALIDA)
    E.punto("pie", (-4.45, 1.55, Z + 1.45), 22, radio=.16)
    area("dorm", (3.2, -1.2, 3.0), (3.6, -1.3, 0), (1.2, 1.2), 90)
    area("servicio", (3.6, 1.2, 2.9), (4.9, 1.2, 1.4), (1.2, 1.8), 85)
    # Exterior: línea bajo el alero que baña la coralina y los equipos, luz rasante bajo la plataforma, jardín y agua.
    m = E.luz_mat("led", E.CALIDA2, 7.0, "exterior")
    kit.caja("led_alero", (3.6, .03, .012), (3.0, MT - .34, bajo(MT - .34) - .008), m, col, bisel=0)
    area("alero", (3.0, MT - .34, bajo(MT - .34) - .03), (3.0, MT - .02, 0), (3.6, .05), 80, capa="exterior")
    area("galeria", (-2.2, -2.9, bajo(-2.9) - .03), (-2.2, -2.9, 0), (4.6, .08), 62, capa="exterior")
    area("zocalo", (-.1, -4.02, .10), (-.1, -5.0, .0), (10.0, .04), 11, E.CALIDA, "exterior")
    area("zocalo_d", (4.98, 0, .10), (6.0, 0, 0), (.04, 6.0), 14, E.CALIDA, "exterior")
    for i, (x, y, h) in enumerate(((-6.75, -1.35, 5.5), (-8.7, 1.8, 4.8), (1.1, 5.7, 5.0))):
        foco(f"palma{i}", (x, y, .08), (x - .1, y + .3, h), 900, 46, E.CALIDA2)
    for i, x in enumerate((-7.4, -6.6, -5.75)):
        foco(f"muro{i}", (x, -2.62, .12), (x, -2.36, 2.6), 40, 80, E.CALIDA)
    foco("platanos", (6.4, 1.9, .08), (6.9, 2.6, 2.2), 24, 80, E.CALIDA2)
    area("agua", (-5.0, -5.8, .16), (-5.0, -5.8, -1), (5.5, .8), 0.01, capa="exterior")
    for i, (x, y) in enumerate(((1.0, -5.9), (-1.0, -7.3))):
        kit.cilindro(f"baliza{i}", .035, .42, (x, y, .21), E.liso("bronce", (0.045, 0.036, 0.028), 0.38, 0.6, 0.05), col, lados=20)
        kit.cilindro(f"baliza_l{i}", .036, .04, (x, y, .37), m, col, lados=20, bisel=0)
        E.punto(f"baliza{i}", (x, y - .05, .36), 5, capa="exterior", radio=.04)


def construir(raiz):
    C = lambda n: kit.coleccion(n, raiz)
    cubierta(C("cubierta")), pergola(C("pergola")), cuerpo(C("cuerpo")), sala(C("interior")), paisaje(C("jardin")), luces(C("luminarias"))
    pv = E.paneles(C("paneles"), CUB, 8, 3, s0=.40, x0=(LX0 + LX1) / 2 - 4 * E.MW - 3.5 * E.GAP)
    k = 1.08
    O = Vector((2.45, MT, Z))
    eq = E.pared_equipos(E.columnas(raiz), O, k, z_inv=1.84, dc=(-1.05, (bajo(MT) - Z) / k + .02))
    r = eq["rutas"]
    fl = dict(paneles_inversor=[*E.ruta_paneles(pv, O.x - 1.05 * k, ESP), *r["bajante"]], bateria_inversor=r["bateria"], red_inversor=r["red"],
              inversor_casa=[*r["casa"], Vector((r["casa"][-1].x, -2.4, 2.95)), Vector((-.4, -2.0, 2.90)), Vector((-1.6, -1.2, 2.3))])
    an = dict(paneles=pv["centro"], inversor=eq["inversor"], bateria=eq["bateria"], medidor=eq["medidor"], casa=Vector((-2.4, -1.9, 1.65)), red=r["red"][0])
    return dict(anclajes=an, flujos=fl, tapado=dict(inversor_casa=len(r["casa"]) - 1))
