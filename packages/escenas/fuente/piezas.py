"""Piezas que comparten los edificios: la cubierta fina inclinada de la familia, forjados, barandas, equipos comerciales, coches."""
import math

import kit
from mathutils import Matrix, Vector

import estudio as E
from estudio import bloque

bronce = lambda: E.liso("bronce", (0.045, 0.036, 0.028), 0.38, 0.6, 0.05)
remate = lambda: E.liso("remate", (.66, .62, .55), .5, var=.04)


class Cubierta:
    """Plano inclinado hacia la fachada: chapa de junta alzada, canto claro y cielo de teca. `bajo(y)`: cota inferior."""

    def __init__(s, x0, x1, y0, largo, z, grados, canto=.20):
        s.x0, s.x1, s.y0, s.L, s.z, s.a, s.e = x0, x1, y0, largo, z, math.radians(grados), canto
        s.M = Matrix.Translation((0, y0, z)) @ Matrix.Rotation(s.a, 4, "X")

    def bajo(s, y):
        return s.z + (y - s.y0) * math.tan(s.a) - s.e / math.cos(s.a)

    def hacer(s, col, n="cub", paso=.46, cielo=None):
        W, cx, L, e = s.x1 - s.x0, (s.x0 + s.x1) / 2, s.L, s.e
        k = round((W - .16) / paso)
        p, x0 = (W - .16) / k, s.x0 + .08
        o = [kit.cajas(n + "_bandejas", [((x0 + p * (i + .5), L / 2, -.006), (p - .004, L - .12, .012)) for i in range(k)], E.chapa(), col, bisel=0),
             kit.cajas(n + "_juntas", [((x0 + p * i, L / 2, .018), (.012, L - .12, .040)) for i in range(k + 1)], E.chapa(), col, bisel=0),
             kit.caja(n + "_losa", (W - .10, L - .10, e - .03), (0, 0, 0), cielo or E.madera("teca", "X"), col, bisel=0),
             kit.cajas(n + "_canto", [((cx, y, -e / 2 + .015), (W, .07, e + .03)) for y in (0, L)] + [((x, L / 2, -e / 2 + .015), (.07, L, e + .03)) for x in (s.x0, s.x1)], remate(), col, bisel=.008)]
        for q in o:
            q.matrix_world = s.M
        o[2].matrix_world = s.M @ Matrix.Translation((cx, L / 2, -(e - .03) / 2 - .014))
        return s


def baranda(col, n, pts, z, h=1.0):
    """Baranda de vidrio con pasamanos fino por una polilínea (x, y)."""
    B, V = [], []
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        c, l = ((x0 + x1) / 2, (y0 + y1) / 2), max(abs(x1 - x0), abs(y1 - y0))
        d = (l, .05) if abs(x1 - x0) > abs(y1 - y0) else (.05, l)
        B.append(((*c, z + h), (*d, .035)))
        V.append(((*c, z + h / 2), (d[0] if d[0] > .1 else .012, d[1] if d[1] > .1 else .012, h)))
        k = max(1, round(l / 1.2))
        B += [((x0 + (x1 - x0) * i / k, y0 + (y1 - y0) * i / k, z + h / 2), (.03, .03, h)) for i in range(k + 1)]
    kit.cajas(n + "_pasamanos", B, bronce(), col, bisel=0)
    kit.cajas(n + "_paños", V, E.vidrio(), col, bisel=0)


def lamas(col, n, eje, u0, u1, z0, z1, cara, paso=.14, m=None, ancho=.05, prof=.12):
    k = max(2, round((u1 - u0) / paso))
    P = (lambda u: (u, cara, (z0 + z1) / 2)) if eje == "X" else (lambda u: (cara, u, (z0 + z1) / 2))
    D = (ancho, prof, z1 - z0) if eje == "X" else (prof, ancho, z1 - z0)
    return kit.cajas(n, [(P(u0 + (u1 - u0) * i / k), D) for i in range(k + 1)], m or E.madera("teca", "Z"), col, bisel=0)


def equipos_ci(cols, O, giro=0.0, inversores=4, armarios=3, h=1.0):
    """Equipos comerciales: inversores de cadena en fila sobre la pared, armarios de batería y celda de medida, a tamaño real."""
    F, B, R = cols["fijo"], cols["bateria"], cols["red"]
    X = Matrix.Translation(O) @ Matrix.Rotation(giro, 4, "Z")
    bl, ne, zi = E.liso("equipo", (.70, .70, .685), .36, var=.03), E.liso("equipo_n", (.02, .02, .022), .35), E.liso("anodizado", (.50, .505, .52), .34, 1.0, .03)
    led = E.luz_mat("led_eq", kit.AMBAR, 5.0, "exterior")

    def pon(n, L, m, col, b=.02):
        o = kit.cajas(n, L, m, col, bisel=b, seg=3)
        o.matrix_world = X
    w = 1.05
    xs = [w * i + w / 2 for i in range(inversores)]
    pon("inv", [((x, -.19, 1.62 * h), (.90, .34, .68)) for x in xs], bl, F, .04)
    pon("inv_v", [((x, -.365, 1.70 * h), (.26, .012, .09)) for x in xs], ne, F, .005)
    pon("inv_l", [((x, -.374, 1.70 * h), (.05, .008, .03)) for x in xs], led, F, 0)
    pon("inv_c", [((xs[0] + (xs[-1] - xs[0]) / 2, -.10, .98 * h), (w * inversores, .16, .12))], zi, F, .008)
    pon("inv_t", [((x + d, -.12, 1.16 * h), (.05, .05, .30)) for x in xs for d in (-.2, 0, .2)], ne, F, .01)
    x0 = w * inversores + .25
    pon("med", [((x0 + .40, -.30, 1.05), (.80, .60, 2.1))], bl, R, .02)
    pon("med_v", [((x0 + .40, -.606, 1.55), (.30, .012, .22))], ne, R, .005)
    x1 = x0 + 1.05
    pon("bat", [((x1 + 1.05 * i + .5, -.55, 1.12), (1.0, 1.10, 2.10)) for i in range(armarios)], bl, B, .025)
    pon("bat_z", [((x1 + 1.05 * armarios / 2 - .02, -.55, .035), (1.05 * armarios, 1.06, .07))], ne, B, 0)
    pon("bat_r", [((x1 + 1.05 * i + .5, -1.106, .55), (.66, .014, .62)) for i in range(armarios)], E.liso("rejilla", (.10, .10, .105), .5), B, .004)
    pon("bat_l", [((x1 + 1.05 * i + .5, -1.108, 1.86), (.22, .010, .035)) for i in range(armarios)], led, B, 0)
    W = lambda v: X @ Vector(v)
    xi, xb = (xs[0] + xs[-1]) / 2, x1 + 1.05 * armarios / 2
    c = .98 * h
    return dict(inversor=W((xi, -.38, 1.62 * h)), bateria=W((xb, -1.12, 1.2)), medidor=W((x0 + .4, -.62, 1.4)),
                rutas=dict(bajante=[W((xs[0], -.2, 3.4)), W((xs[0], -.38, 1.95 * h))], bateria=[W((xb, -1.12, 1.2)), W((x1, -.62, c)), W((xi, -.20, c)), W((xi, -.38, 1.3 * h))],
                           red=[W((x0 + .4, -.62, .05)), W((x0 + .4, -.62, 1.2)), W((x0, -.20, c)), W((xi, -.20, c)), W((xi, -.38, 1.3 * h))], casa=[W((xi, -.38, 1.95 * h)), W((xi, -.05, 3.2))]))


def coche(col, x, y, r=0.0, color=(.55, .54, .52), z=0.0, largo=4.5):
    """Jeepeta compacta: volúmenes redondeados. Pensada para verse a más de 60 m."""
    m = E.liso("pintura_%d" % int(color[0] * 1000), color, .22, .1, .02, barniz=1.0)
    k = largo / 4.5
    perfil = [(-2.25, .32), (-2.25, .78), (-2.12, 1.00), (-1.95, 1.55), (-1.70, 1.66), (.35, 1.66), (1.10, 1.08), (2.05, .92), (2.25, .74), (2.25, .32)]
    X = Matrix.Translation((x, y, z)) @ Matrix.Rotation(r, 4, "Z") @ Matrix.Scale(k, 4)
    o = [E.prisma("coche", perfil, "Y", -.90, .90, m, col, .07, 4)]
    vid = [(-1.90, 1.07), (-1.78, 1.52), (-1.62, 1.58), (.30, 1.58), (.92, 1.07)]
    o.append(E.prisma("coche_v", vid, "Y", -.908, .908, E.liso("luna", (.015, .017, .02), .08, barniz=1.0), col, .01, 2))
    o.append(kit.cajas("coche_l", [((.83, 0, 1.36), (.012, 1.50, .62), Matrix.Rotation(-.92, 3, "Y")), ((-2.045, 0, 1.30), (.012, 1.46, .42), Matrix.Rotation(.30, 3, "Y"))], E.liso("luna", (.015, .017, .02), .08), col, bisel=0))
    for a in (-1.38, 1.38):
        for b in (-.82, .82):
            o.append(kit.cilindro("rueda", .35, .22, (a, b, .35), E.liso("goma", (.012, .012, .013), .7), col, eje="Y", lados=32, bisel=.03))
            o.append(kit.cilindro("aro", .22, .235, (a, b, .35), E.liso("anodizado", (.50, .505, .52), .34, 1.0, .03), col, eje="Y", lados=24, bisel=.01))
    for q in o:
        q.matrix_world = X @ q.matrix_basis
    return o


def arbol(col, x, y, alto=6, r=2.4, semilla=1, z=0.0):
    """Copa ancha para maqueta: racimos de bolas facetadas. En la versión final la sustituye un árbol escaneado."""
    import random

    import bmesh
    rnd = random.Random(semilla)
    m = E.hoja("copa", E.VERDE_VIVO, .2)
    kit.cilindro("tronco", .16, alto * .55, (x, y, z + alto * .27), E.liso("rama", (.13, .10, .07), .8), col, lados=12, r2=.10)
    bm = bmesh.new()
    for i in range(26):
        a, u = rnd.uniform(0, 6.28), rnd.random() ** .5
        g = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r * rnd.uniform(.28, .46))["verts"]
        c = Vector((math.cos(a) * u * r, math.sin(a) * u * r, alto * .72 + (1 - u * u) * alto * .24 + rnd.uniform(-.2, .2)))
        from mathutils import noise
        for v in g:
            v.co = v.co * (1 + .22 * noise.noise(v.co * 3.1 + c)) + c
    kit.objeto("copa", bm, m, col, (x, y, z))


def suelo(col, m, tam=60):
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=tam)
    return kit.objeto("suelo", bm, m, col, (0, 0, 0), suave=False)


def flujos(pv, eq, red, casa, sube):
    r = eq["rutas"]
    return dict(anclajes=dict(paneles=pv["centro"], inversor=eq["inversor"], bateria=eq["bateria"], medidor=eq["medidor"], casa=casa, red=red),
                flujos=dict(paneles_inversor=[pv["centro"], *sube, *r["bajante"]], bateria_inversor=r["bateria"], red_inversor=[red, *r["red"]], inversor_casa=[*r["casa"], casa]))
