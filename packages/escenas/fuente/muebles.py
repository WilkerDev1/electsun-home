"""Interior que se ve a través del vidrio: muebles sencillos con proporciones reales, a la escala en que los ve la cámara."""
import math

import kit
from mathutils import Matrix, Vector

import estudio as E


def _en(col, obs, x, y, z, r):
    X = Matrix.Translation((x, y, z)) @ Matrix.Rotation(r, 4, "Z")
    for o in obs:
        o.matrix_world = X @ o.matrix_basis
    return obs


def tela(n="lino", c=(.52, .47, .40)):
    return E.liso("tela_" + n, c, .95, var=.03, esc=40)


def sofa(col, x, y, z, r=0.0, w=2.4, chaise=0, m=None):
    """Sofá bajo de módulos; mira a -Y con r=0. chaise: -1 o 1 alarga ese extremo."""
    m = m or tela()
    n = max(2, round(w / .85))
    p = w / n
    L = [((0, 0, .16), (w, .92, .16))]
    o = [kit.cajas("sofa_base", L, m, col, bisel=.03, seg=3)]
    C = [((-w / 2 + p * (i + .5), -.04, .33), (p - .02, .80, .17)) for i in range(n)]
    C += [((-w / 2 + p * (i + .5), .36, .56), (p - .03, .20, .42), Matrix.Rotation(-.18, 3, "X")) for i in range(n)]
    if chaise:
        C += [((chaise * (w / 2 - p / 2), -.80, .33), (p - .02, .80, .17))]
        o.append(kit.cajas("sofa_ch", [((chaise * (w / 2 - p / 2), -.80, .16), (p, .80, .16))], m, col, bisel=.03, seg=3))
    o.append(kit.cajas("sofa_coj", C, m, col, bisel=.055, seg=4))
    o.append(kit.cajas("sofa_br", [((s * (w / 2 + .08), 0, .30), (.16, .94, .44)) for s in (-1, 1)], m, col, bisel=.05, seg=4))
    K = [((-w / 2 + .30, .16, .58), (.44, .14, .42), Matrix.Rotation(.35, 3, "Z") @ Matrix.Rotation(-.35, 3, "X")),
         ((w / 2 - .34, .16, .58), (.44, .14, .42), Matrix.Rotation(-.3, 3, "Z") @ Matrix.Rotation(-.35, 3, "X"))]
    o.append(kit.cajas("sofa_k", K, tela("barro", (.36, .15, .075)), col, bisel=.05, seg=4))
    o.append(kit.cajas("sofa_pat", [((sx * (w / 2 - .1), sy * .36, .04), (.05, .05, .08)) for sx in (-1, 1) for sy in (-1, 1)], E.madera("nogal", "Z", (.16, .085, .045)), col))
    return _en(col, o, x, y, z, r)


def mesa(col, x, y, z, r=0.0, w=2.2, d=.95, sillas=3):
    t = E.madera("nogal", "X", (.20, .105, .055))
    o = [kit.caja("mesa_t", (w, d, .045), (0, 0, .735), t, col, bisel=.008),
         kit.cajas("mesa_p", [((sx * (w / 2 - .25), 0, .355), (.07, d * .7, .71)) for sx in (-1, 1)], t, col, bisel=.006)]
    A, P = [], []
    for s in (-1, 1):
        for i in range(sillas):
            cx, cy = (i - (sillas - 1) / 2) * .66, s * (d / 2 + .16)
            A += [((cx, cy, .46), (.44, .44, .06)), ((cx, cy + s * .21, .72), (.44, .05, .36), Matrix.Rotation(-s * .12, 3, "X"))]
            P += [((cx + a * .18, cy + b * .18, .22), (.028, .028, .44)) for a in (-1, 1) for b in (-1, 1)]
    o += [kit.cajas("sillas_a", A, tela("crudo", (.60, .55, .47)), col, bisel=.02, seg=3), kit.cajas("sillas_p", P, t, col, bisel=.004)]
    o += [kit.cilindro("cuenco", .16, .07, (.1, 0, .795), E.liso("barro", (.30, .13, .065), .7), col, r2=.21, lados=32)]
    return _en(col, o, x, y, z, r)


def lamparas(col, pts, capa="interior", r=.13, w=14, techo=3.2, fuerza=9.0):
    """Globos colgantes: vidrio opal que alumbra."""
    m = E.luz_mat("globo_" + capa, E.CALIDA2, fuerza, capa)
    neg = E.liso("bronce", (0.045, 0.036, 0.028), 0.38, 0.6, 0.05)
    for i, p in enumerate(pts):
        import bmesh
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=r)
        kit.objeto(f"globo{i}", bm, m, col, p)
        kit.cilindro(f"cable{i}", .006, techo - p[2] - r, (p[0], p[1], (techo + p[2] + r) / 2), neg, col, lados=8, bisel=0)
        E.punto(f"globo{i}", p, w, capa=capa, radio=r)


def alfombra(col, x, y, z, w, d, c=(.50, .43, .33)):
    return kit.caja("alfombra", (w, d, .016), (x, y, z + .008), tela("alfombra", c), col, bisel=.005)


def cocina(col, x, y, z, w=2.6):
    """Isla y frente de armarios contra la pared del fondo (y = cara de la pared)."""
    t, p = E.madera("teca", "Z"), E.liso("encimera", (.62, .59, .53), .30, var=.04, esc=3)
    n = 4
    kit.cajas("armario", [((x - w / 2 + w / n * (i + .5), y - .31, z + 1.15), (w / n - .006, .60, 2.28)) for i in range(n)], t, col, bisel=.003)
    kit.caja("isla", (w * .8, .85, .86), (x, y - 1.95, z + .43), t, col, bisel=.004)
    kit.caja("isla_t", (w * .8 + .06, .92, .05), (x, y - 1.95, z + .885), p, col, bisel=.004)
    kit.cajas("banquetas", [((x - w * .25 + i * w * .25, y - 2.65, z + .66), (.36, .34, .05)) for i in range(3)], tela("crudo", (.60, .55, .47)), col, bisel=.018, seg=3)
    kit.cajas("banquetas_p", [((x - w * .25 + i * w * .25 + a * .13, y - 2.65 + b * .13, z + .32), (.022, .022, .64)) for i in range(3) for a in (-1, 1) for b in (-1, 1)],
              E.liso("bronce", (0.045, 0.036, 0.028), 0.38, 0.6, 0.05), col, bisel=0)


def tumbona(col, x, y, z, r=0.0):
    t = E.madera("teca", "X")
    o = [kit.cajas("tumb_m", [((0, s * .32, .24), (1.95, .05, .07)) for s in (-1, 1)] + [((a, s * .30, .11), (.05, .05, .22)) for a in (-.8, .8) for s in (-1, 1)] +
                   [((-.95 + .1 * i, 0, .265), (.07, .60, .02)) for i in range(13)], t, col, bisel=.004),
         kit.cajas("tumb_c", [((-.30, 0, .33), (1.30, .60, .10)), ((.62, 0, .52), (.74, .60, .10), Matrix.Rotation(-.62, 3, "Y"))], tela("crudo", (.60, .55, .47)), col, bisel=.035, seg=3)]
    return _en(col, o, x, y, z, r)
