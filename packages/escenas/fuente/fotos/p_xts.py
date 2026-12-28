"""WeCo XTS (8, 10 y 12 kW), a medida: cotas del plano del manual (425,4 mm de ancho, 792 de alto sin prensaestopas y 843,2 con ellos, 280 de
fondo y 295 con el soporte); color y acabado, del equipo real. La tabla de la ficha (450 x 846 x 280) y su dibujo (420 x 789) no coinciden con
el plano: manda el plano. x = derecha, z = arriba con el cero en el centro de la tapa, d = distancia a la pared (y = -d).

Cada pieza es un objeto con nombre; la tapa inferior tiene el origen en su bisagra y el módulo Wi-Fi, en su enchufe."""
import math

import bmesh
import bpy
import kit
import xts_dibujos as DB
from taller import *  # noqa: F403
import taller as TA

F = FRENTE
W, ZT, ZB, ZJ = .4254, .396, -.396, -.0605                             # tapa: ancho, arriba, abajo y junta
D0, REB, SAL, XS = .2493, .0246, .0211, .0966                          # dorso de la tapa, canto, lo que sobresale el centro y dónde quiebra
EI = .000305                                                          # metros por píxel del dibujo del interior: cuadra con el ancho de la caja y los prensaestopas
HOL = .0024                                                            # media holgura de la junta
BX, BD0, BD1, BZ0, BZ1 = .376, .1023, .2400, -.3975, .3878             # caja principal
RX, RD0, RZ0 = .372, .0146, -.1220                                     # caja trasera del disipador
BIS = (-W/2 - .0030, -.2445)                                           # eje de las bisagras (x, y)
SC = "_sin_confirmar"                                                  # detrás de la contratapa: del dibujo del manual, con colores supuestos
RITMOS = {"luz-bien": dict(dice="Con red", color="verde", ritmo="fija", sin_calle=dict(enciende=3, apaga=1)), "luz-aviso": dict(dice="Aviso", color="rojo", enciende=1, apaga=1),
          "luz-falla": dict(dice="Falla", color="rojo", ritmo="fija"), "luz-espera": dict(dice="Espera, bypass o apagado parcial", color="azul", ritmo="fija", actualizando=dict(enciende=.5, apaga=.5))}


def mas():
    return dict(tapa=liso("XTS_tapa", (.735, .757, .785), .62, piel=.05, escala=900),
                chapa=liso("XTS_chapa", (.037, .0385, .041), .46, piel=.34, escala=520),
                dentro=liso("XTS_dentro", (.088, .095, .105), .46, piel=.40, escala=520),
                brillo=liso("XTS_nailon", (.012, .012, .013), .20, piel=.04, escala=700),
                mate=liso("XTS_plastico", (.021, .022, .024), .44, piel=.12, escala=900),
                tuerca_gris=liso("XTS_tuerca_gris", (.21, .215, .22), .34),
                junta=liso("XTS_junta", (.36, .335, .275), .72, piel=.2, escala=300),
                letra=liso("XTS_letra", (.0075, .0085, .0125), .40),
                visor=liso("XTS_visor", (.0035, .0038, .0045), .06, barniz=1, brillo_barniz=.02),
                cierre=liso("XTS_cierre", (.014, .0145, .016), .66, piel=.25, escala=700),
                cromo=liso("XTS_cromo", (.72, .73, .74), .34, .75),
                tornillo=liso("XTS_tornillo", (.60, .56, .44), .28, 1.0),
                conector=liso("XTS_conector", (.010, .16, .055), .42),
                placa=liso("XTS_placa", (.006, .045, .030), .38, barniz=.4),
                porcelana=liso("XTS_aislante", (.035, .036, .038), .40))


def taller(n, base=None):
    t = Foto(n, base)
    t.m.update(mas())
    return t


def junta_en_uno(nombre, origen=None, padre=None, de="xts"):
    """Todo lo suelto que hizo un taller, en un solo objeto con sus materiales y su origen donde gira o se enchufa."""
    s = bpy.context.scene
    obs = [o for o in s.collection.all_objects if o.get("de") is None and not o.name.startswith("estudio_") and o.type in ("MESH", "CURVE")]
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.convert(target="MESH")
    obs = list(bpy.context.selected_objects)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    if origen:
        M_ = Matrix.Translation(-Vector(origen))
        o.data.transform(M_ @ o.matrix_world)
        o.matrix_world = Matrix.Translation(Vector(origen))
    o.name = o.data.name = nombre
    o["de"] = de
    return o


def sin(o, vistas):
    o["no_en"] = vistas
    return o


# ---------------------------------------------------------------- tapa con facetas
def hondura(x, v, H):
    """Cuánto sobresale la cara: la menor de dos rampas, con la arista suavizada. v: distancia desde el borde de fuera hacia la junta."""
    a, b, k = SAL * v / H, SAL * (W/2 - abs(x)) / (W/2 - XS), .0009
    return max(0, min(a, b) - max(k - abs(a - b), 0) ** 2 / (4 * k))


def cara(x, z):
    """Marco apoyado en la cara de la tapa, con +Z hacia fuera (paño central)."""
    arriba = z > ZJ
    H = (ZT - ZJ if arriba else ZJ - ZB) - HOL
    v = ZT - z if arriba else z - ZB
    s = SAL / H * (1 if arriba else -1)
    return F @ T(x, z, D0 + REB + hondura(x, v, H)) @ Matrix.Rotation(-math.atan(s), 4, "X")


def media_tapa(t, arriba, mat="tapa", halo=None):
    """Media tapa: cara, cantos y hueco por detrás. `halo`: material con la luz difusa del logo, solo en el paño central."""
    H = (ZT - ZJ if arriba else ZJ - ZB) - HOL
    rf, r1, r2 = .0042, .0110, .0075
    ang = [math.pi / 2 * i / 5 for i in range(6)]
    fil = [rf * (1 - math.cos(a)) for a in ang]
    rr = [rf + (r1 - rf) * q for q in (.25, .5, .75, 1.0)]
    V = fil + rr + [r1 + (H - r1 - r2 - rf) * q for q in (.04, .12, .25, .4, .55, .7, .85, .95)]
    V += [H - x for x in ([r2 + rf] + [rf + (r2 - rf) * q for q in (1.0, .66, .33)] + fil[::-1])]
    V = sorted(set(round(v, 7) for v in V))

    def borde(px, v):
        pv, r = (v, r1) if v < H / 2 else (H - v, r2)
        return r - math.hypot(r - px, r - pv) if px < r and pv < r else min(px, pv)

    def ancho(v):
        pv, r = (v, r1) if v < H / 2 else (H - v, r2)
        return W/2 - r + math.sqrt(max(0, r*r - (r - pv) ** 2)) if pv < r else W/2
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    zl = .1738
    filas = []
    for v in V:
        w, xc = ancho(v), W/2 - (W/2 - XS) * v / H
        A = w - fil[-1]
        C = min(xc, A - .0012)
        q = min(.0032, (A - C) / 2.6)
        X = [w - e for e in fil] + [A + (C + 2*q - A) * k for k in (.33, .66)] + [C + 2*q, C + q, C, C - q, C - 2*q] + [(C - 2*q) * k for k in (.8, .55, .28)]
        X = X + [0.0] + [-x for x in X[::-1]]
        fila = []
        for x in X:
            b = max(0.0, borde(W/2 - abs(x), v))
            baja = rf - math.sqrt(max(0, rf*rf - (rf - b) ** 2)) if b < rf else 0
            z = ZT - v if arriba else ZB + v
            fila.append(bm.verts.new((x, z, D0 + REB + hondura(x, v, H) - baja)))
        filas.append(fila)
    n = len(filas[0])
    m2 = []
    for i in range(len(filas) - 1):
        for j in range(n - 1):
            q = [filas[i][j], filas[i][j + 1], filas[i + 1][j + 1], filas[i + 1][j]]
            if len({tuple(round(c, 7) for c in p.co) for p in q}) < 4:
                if len({tuple(round(c, 7) for c in p.co) for p in q}) < 3:
                    continue
            f = bm.faces.new(q)
            f.smooth = True
            for lp in f.loops:
                lp[uv].uv = (lp.vert.co.x / .240 + .5, (lp.vert.co.y - zl) / .096 + .5)
    ct = [filas[0][j] for j in range(n)] + [f[-1] for f in filas[1:]] + [filas[-1][j] for j in range(n - 2, -1, -1)] + [f[0] for f in filas[-2:0:-1]]
    g = .0026                                                          # canto hacia atrás, vuelta y fondo del hueco
    cen = Vector((0, (ZT - H/2) if arriba else (ZB + H/2), 0))
    an = [ct]
    for e, d in ((0, D0), (g, D0), (g, D0 + REB - g)):
        an.append([bm.verts.new(((p.co.x * (1 - e / (W/2))), cen.y + (p.co.y - cen.y) * (1 - e / (H/2)), d)) for p in ct])
    for a, b in zip(an, an[1:]):
        for j in range(len(ct)):
            k = (j + 1) % len(ct)
            f = bm.faces.new((a[j], a[k], b[k], b[j]))
            f.smooth = True
    bm.faces.new(an[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-7, edges=bm.edges)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.transform(t.M @ F)
    o = kit.objeto(f"{t.n}_cascara", bm, halo or t._mat(mat), t.col)
    o.data.set_sharp_from_angle(angle=math.radians(40))
    return o


def poligonos(t, mat, P, X, prof=.0002):
    """Figuras planas con un poco de cuerpo."""
    bm = bmesh.new()
    for p in P:
        q = [bm.verts.new((x, y, prof)) for x, y in p]
        r = [bm.verts.new((x, y, -.0004)) for x, y in p]
        k = len(p)
        a = sum(p[i][0] * p[(i + 1) % k][1] - p[(i + 1) % k][0] * p[i][1] for i in range(k))
        o = 1 if a > 0 else -1
        bm.faces.new(q[::o])
        for i in range(k):
            j = (i + 1) % k
            bm.faces.new((r[i], r[j], q[j], q[i])[::o])
    return t.suelta(bm, mat, X)


def tiras(t, mat, P, X, z=.00025):
    """Letras de trazo: cada polígono viene como ida y vuelta de la ruta y se cierra en cuadriláteros."""
    bm = bmesh.new()
    for p in P:
        k = len(p) // 2
        a, b = [bm.verts.new((x, y, z)) for x, y in p[:k]], [bm.verts.new((x, y, z)) for x, y in p[k:][::-1]]
        for i in range(k - 1):
            bm.faces.new((b[i], b[i + 1], a[i + 1], a[i]))
    return t.suelta(bm, mat, X)


def rot(t, n, alto, X, lineas=1.0, ancla=.5):
    """Rótulo impreso; `alto` es el de la letra."""
    im = imagen(f"xts-{n}.png")
    h = alto * im.size[1] / 60 * 1.32
    w = h * im.size[0] / im.size[1]
    t.calco(calcomania(f"XTS_r_{n}", f"xts-{n}.png", .5), w, h, X @ T(w * (.5 - ancla), 0, .0003))


def lado(d, z, s=1, x=BX/2):
    """Marco sobre un costado, +Z hacia fuera; s = -1 es el izquierdo."""
    return T(s * x, -d, z) @ Matrix.Rotation(s * math.pi / 2, 4, "Z") @ F


# ---------------------------------------------------------------- piezas menudas
def prensa_xts(t, X, k=1.0, tuerca="brillo"):
    """Prensaestopas de nailon: base hexagonal, rosca a la vista, tuerca de paños lisos y estriados, y su goma. k = 1 es PG29 (45 mm); BAT, 1,6."""
    n = 60
    def con(r, hexa, estria=0.0):
        o = []
        for j in range(n):
            a = 2 * math.pi * j / n
            u = ((a + math.pi / 6) % (math.pi / 3)) - math.pi / 6
            q = r * ((1 - hexa) + hexa * math.cos(math.pi / 6) / math.cos(u) / .955)
            if estria and int((a + math.pi / 6) / (math.pi / 3)) % 2 and j % 2:
                q -= estria
            o.append((q * math.cos(a), q * math.sin(a)))
        return o
    S = X @ Matrix.Scale(k, 4)
    L = lambda m, P, fin=True: t.loft(m, [[(x, y, z) for x, y in con(*c)] for z, *c in P], S, (True, fin), duro=True)
    L("brillo", [(0, .0218, 1), (.0004, .0222, 1), (.0064, .0222, 1), (.0070, .0216, 1)])
    t.torno("brillo", [(.0170, .0068)] + [q for i in range(4) for q in ((.0184, .0076 + i * .0017), (.0172, .0084 + i * .0017))], S, 36)
    L(tuerca, [(.0132, .0212, .75), (.0138, .0222, .75, .0), (.0142, .0222, .75, .0008), (.0282, .0220, .7, .0008), (.0290, .0214, .55), (.0318, .0204, .15), (.0342, .0186, 0), (.0350, .0166, 0)], False)
    t.torno("goma", [(.0166, .0349), (.0160, .0356), (.0146, .0352), (.0140, .0318), (.0001, .0312)], S, 40)
    return S @ Vector((0, 0, .035))


def rejilla_ranuras(t, X, nx, nz, px, pz, w, h, mat="hueco"):
    for i in range(nx):
        for j in range(nz):
            t.placa(mat, w, h, .0003, w * .48, X @ T((i - (nx - 1) / 2) * px, ((nz - 1) / 2 - j) * pz, 0), canto=.0001, seg=1, n=3)


def rosca(t, p, d=(0, -1, 0), r=.0040, mat="tornillo"):
    """Tornillo de estrella con arandela."""
    X = T(*p) @ hacia(d)
    t.torno(mat, [(r * 1.5, 0), (r * 1.5, .0007), (r, .0008), (r, .0026), (r * .75, .0034), (r * .10, .0036)], X, 18)
    for a in (0, math.pi / 2):
        t.caja("hueco", (0, 0, .0036), (r * 1.05, r * .24, .0003), 0, 1, X @ Matrix.Rotation(a, 4, "Z"))


def marco_redondo(t, mat, w, h, r, prof, X):
    """Placa cuadrada con agujero redondo."""
    e = kit.poligono_redondeado(w, h, .003, 11)
    c = [(r * x / math.hypot(x, y), r * y / math.hypot(x, y)) for x, y in e]
    an = [[(x, y, z) for x, y in p] for p, z in ((e, 0), (e, prof), (c, prof), (c, -.024))]
    t.loft(mat, an, X, (False, False), duro=True)


# ---------------------------------------------------------------- conjuntos
def cuerpo():
    """Caja principal, abierta por delante en la mitad de abajo, con su reborde."""
    t = taller("caja")
    e = .0016
    zc, hc = (BZ0 + BZ1) / 2, BZ1 - BZ0
    prof = BD1 - BD0
    t.caja("chapa", (0, -BD0 - e/2, zc), (BX, e, hc), .0004, 1)
    for s in (-1, 1):
        t.caja("chapa", (s * (BX/2 - e/2), -(BD0 + BD1) / 2, zc), (e, prof, hc), .0007, 2)
    for z in (BZ0 + e/2, BZ1 - e/2, ZJ + .004):
        t.caja("chapa", (0, -(BD0 + BD1) / 2, z), (BX, prof, e), .0007, 2)
    t.caja("chapa", (0, -BD1 + .002, (ZJ + BZ1) / 2), (BX - .004, .003, BZ1 - ZJ - .008), .0004, 1)      # mitad de arriba, cerrada
    # Reborde de abajo con la junta de espuma.
    WR, H, c = .4032, .3170, -.2326
    X = F @ T(0, c, BD1 - .0040)
    a = lambda w, h, r: kit.poligono_redondeado(w, h, r, 9)
    A, B = a(WR, H, .0100), a(WR - .0244, H - .0244, .0230)
    t.loft("chapa", [[(x, y, z) for x, y in q] for q, z in ((B, -.030), (B, .0060), (A, .0060), (A, -.0030), (a(BX - .002, H - .004, .004), -.0030))], X, (False, False), duro=True)
    C, D = a(WR - .0030, H - .0030, .0120), a(WR - .0224, H - .0224, .0240)
    q = lambda p, z, k: [(x * (1 - k) + u * k, y * (1 - k) + v * k, z) for (x, y), (u, v) in zip(C, D)]
    t.loft("junta", [q(0, .0060, 0), q(0, .0082, .06), q(0, .0088, .3), q(0, .0080, .5), q(0, .0088, .7), q(0, .0082, .94), q(0, .0060, 1)], X, (False, False))
    for s in (-1, 1):                                                  # pestañas que sujetan la tapa de arriba
        x = s * (BX/2 + .0075)
        t.caja("chapa", (x, -D0 + .0055, .182), (.016, .0018, .372), .0004, 1)
        t.caja("chapa", (s * (BX/2 + .0010), -D0 + .0100, .182), (.0018, .0110, .372), .0004, 1)
        for z in (.350, .240, .130, .021):
            rosca(t, (s * (BX/2 + .0018), -D0 + .0100, z), (s, 0, 0), .0036, "zincado")
        for d, z in ((.1815, .3020), (.2285, .0468)):
            t.torno("hueco", [(.0042, .0002), (.0001, .0002)], lado(d, z, s), 18)
    for x in (-.148,):                                                 # respiradero del fondo
        t.torno("brillo", [(.0085, 0), (.0085, .0045), (.0075, .0055), (.0001, .0056)], T(x, -.1220, BZ0) @ ABAJO, 6)
    t.fin()
    return junta_en_uno("caja")


def rotulos():
    t = taller("rotulos")
    U = lambda x, d: T(x, -d, BZ0) @ ABAJO
    prueba = U(0, .2) @ Vector((1, 0, 0)) - U(0, .2) @ Vector((0, 0, 0))
    assert prueba.x > .9, prueba
    for n, x, d in (("bat", -.1130, .2260), ("pv", -.0375, .2260), ("com1", .0430, .2260), ("gen", .1160, .2260), ("backup", .1590, .2040), ("pv", -.0375, .1620), ("com2", .0430, .1620), ("grid", .1160, .1620)):
        rot(t, n, .0062, U(x, d))
    L = lambda d, z: lado(d, z, -1)
    rot(t, "pv-switch", .0095, L(.2018, -.0640)), rot(t, "off", .0050, L(.2018, .0035)), rot(t, "on", .0050, L(.2300, -.0260)), rot(t, "on-off", .0048, L(.1415, -.2985))
    return junta_en_uno("rotulos")


def disipador():
    """Caja trasera con el disipador, sus ranuras y los tres ventiladores por debajo."""
    t = taller("trasera")
    e, z1 = .0014, BZ1 - .002
    zc, hc, dc, pr = (RZ0 + z1) / 2, z1 - RZ0, (RD0 + BD0) / 2, BD0 - RD0
    t.caja("chapa", (0, -RD0 - e/2, zc), (RX, e, hc), .0005, 1)
    for s in (-1, 1):
        t.caja("chapa", (s * (RX/2 - e/2), -dc, zc), (e, pr, hc), .0006, 2)
        rejilla_ranuras(t, lado(.0595, .333, s, RX/2), 6, 2, .0102, .0300, .0052, .0270)
        for d, z in ((.0890, .268), (.0890, -.042)):
            rosca(t, (s * RX/2, -d, z), (s, 0, 0), .0034, "zincado")
    t.caja("chapa", (0, -dc, z1 - e/2), (RX, pr, e), .0006, 2)
    rejilla_ranuras(t, T(0, -dc, z1) @ Matrix.Identity(4), 38, 3, .0088, .0230, .0052, .0180)
    A = T(0, -RD0, .315) @ Matrix.Rotation(math.pi, 4, "Z") @ F
    rejilla_ranuras(t, A, 37, 3, .0091, .0300, .0052, .0260)
    for x in (-.166, .166):
        rosca(t, (x, -RD0, RZ0 + .005), (0, 1, 0), .0030, "zincado")
    t.caja("hueco", (0, -dc, RZ0 + .030), (RX - .004, pr - .003, .002), 0, 1)
    for i in range(3):
        X = T((i - 1) * .1005, -dc, RZ0) @ ABAJO
        marco_redondo(t, "mate", .0990, pr - .0040, .0385, .0010, X)
        t.torno("mate", [(.0140, -.022), (.0140, -.004), (.0125, -.003), (.0001, -.003)], X, 30)
        for k in range(7):
            t.caja("mate", (0, 0, 0), (.0250, .0170, .0014), .0004, 1, X @ Matrix.Rotation(2 * math.pi * k / 7, 4, "Z") @ T(.0258, 0, -.010) @ Matrix.Rotation(math.radians(34), 4, "X"))
        for q in (.0100, .0170, .0240, .0310, .0375):
            t.arandela("cromo", q, .00105, X @ T(0, 0, .0036), 40, 6)
        for a in (45, 135):
            t.caja("cromo", (0, 0, .0028), (.0980, .0020, .0014), .0004, 1, X @ Matrix.Rotation(math.radians(a), 4, "Z"))
        for a in (45, 135, 225, 315):
            rosca(t, X @ Vector((.0490 * math.cos(math.radians(a)), .0490 * math.sin(math.radians(a)) * .86, .0008)), (0, 0, -1), .0030, "zincado")
    for x in (-.1585, .1585):
        rosca(t, (x, -dc, RZ0), (0, 0, -1), .0036, "zincado")
    for s in (-1, 1):
        t.caja("mate", (s * .1680, -dc, RZ0 + .0010), (.034, pr - .003, .002), .0003, 1)
    t.fin()
    return junta_en_uno("caja_trasera")


def soporte():
    """Soporte de pared: dos largueros con ojales, dos travesaños y los ganchos de los costados."""
    t = taller("soporte")
    z0, z1 = .0745, .2955
    for s in (-1, 1):
        x = s * (.2180 - .0135)
        t.caja("mate", (x, -.0016, (z0 + z1) / 2), (.0270, .0032, z1 - z0), .0008, 2)
        for z in (.2755, .0905):
            t.placa("hueco", .018 if s < 0 else .008, .008, .0002, .0039, T(s * .2032, -.0032, z) @ F, canto=.0001, seg=1, n=5)
        q = [(.0, .2955), (.0180, .2955), (.0180, .2660), (.0450, .2660), (.0450, .1830), (.0180, .1830), (.0180, .1430), (.0400, .1430), (.0400, .1070), (.0, .1070)]
        t.prisma("mate", [(-d, z) for d, z in q], .0024, T(s * .1925 - .0012, 0, 0) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))), .0004, 1)
        for z in (.2560, .1350):
            t.torno("zincado", [(.0062, 0), (.0062, .0050), (.0050, .0062), (.0001, .0063)], lado(.0245, z, s, .1938), 6)
            t.torno("zincado", [(.0036, -.008), (.0036, .001)], lado(.0245, z, s, .1938), 16)
    for z in (.2025, .0875):
        t.caja("mate", (0, -.0045, z), (.4000, .0030, .0290), .0006, 2)
    t.fin()
    return junta_en_uno("soporte_pared")


def asas():
    t = taller("asas")
    for s in (-1, 1):
        x = s * (RX/2 + .0125)
        for z in (.1800, .0560):
            t.caja("mate", (s * (RX/2 + .0065), -.0925, z), (.0150, .0150, .0210), .0030, 3)
            rosca(t, (s * (RX/2 + .0140), -.0925, z), (s, 0, 0), .0036, "zincado")
        t.cable("mate", [(x, -.0925, .1800), (x, -.0660, .1800), (x, -.0540, .1640), (x, -.0540, .0720), (x, -.0660, .0560), (x, -.0925, .0560)], .0062, codo=.012, lados=14, paso=.010)
    t.fin()
    return junta_en_uno("asas")


def mandos():
    """Interruptor de paneles y botón de encendido, en el costado izquierdo."""
    t = taller("interruptor")
    X = lado(.2018, -.0260, -1)
    t.torno("mate", [(.0205, 0), (.0210, .0008), (.0210, .0050), (.0195, .0065), (.0170, .0068), (.0170, .0095), (.0155, .0105), (.0001, .0106)], X, 48)
    t.placa("brillo", .0130, .0420, .0170, .0040, X @ T(0, -.0060, .0095), canto=.0030, seg=4, n=6)
    t.caja("tinta_clara", (0, -.0190, .0266), (.0022, .0100, .0003), 0, 1, X)
    t.fin()
    a = junta_en_uno("interruptor_pv")
    t = taller("boton")
    X = lado(.1415, -.2760, -1)
    t.torno("zincado", [(.0122, 0), (.0126, .0006), (.0126, .0022), (.0114, .0032), (.0096, .0033), (.0095, .0024)], X, 48)
    t.torno("mate", [(.0094, .0010), (.0094, .0038), (.0086, .0046), (.0001, .0048)], X, 40)
    t.fin()
    return a, junta_en_uno("boton_encendido")


def cierres():
    """Dos cierres de palanca en el costado derecho."""
    t = taller("cierres")
    for z in (-.1080, -.3440):
        t.caja("cierre", (BX/2 + .0090, -.2200, z), (.0180, .0300, .0330), .0015, 2)
        q = [(.2030, .0175), (.2030, .0245), (.2100, .0275), (.2380, .0305), (.2600, .0310), (.2660, .0290), (.2660, .0262), (.2500, .0245), (.2360, .0180)]
        t.prisma("cierre", [(-d, x) for d, x in q], .0300, T(BX/2, 0, z - .0150) @ Matrix(((0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1))), .0014, 2)
        t.torno("zincado", [(.0030, 0), (.0030, .0008), (.0001, .0009)], T(BX/2 + .0250, -.2150, z + .0150) @ hacia((0, 0, 1)), 16)
        t.torno("cierre", [(.0062, 0), (.0062, .0012), (.0050, .0016), (.0001, .0016)], lado(.2200, z, 1, BX/2 + .0290), 24)
        t.caja("hueco", (0, 0, .0017), (.0012, .0060, .0003), 0, 1, lado(.2200, z, 1, BX/2 + .0290))
    t.fin()
    return junta_en_uno("cierres")


def bisagras():
    t = taller("bisagras")
    for z in (-.1110, -.3440):
        t.caja("mate", (-BX/2 - .0012, -.2300, z), (.0024, .0260, .0400), .0005, 1)
        t.caja("mate", (-BX/2 - .0110, -.2400, z), (.0200, .0024, .0400), .0005, 1)
        t.torno("mate", [(.0036, -.0200), (.0036, .0200)], T(BIS[0] + .0035, BIS[1] + .0030, z), 16)
        for q in (-.0105, .0105):
            rosca(t, (-BX/2 - .0024, -.2270, z + q), (-1, 0, 0), .0036, "zincado")
    t.fin()
    return junta_en_uno("bisagras")


def tapa_superior():
    t = taller("tapa")
    m = liso("XTS_tapa_halo", (.735, .757, .785), .62, piel=.05, escala=900)
    if not m.get("grupo"):
        nt = m.node_tree
        p, im = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED"), nt.nodes.new("ShaderNodeTexImage")
        im.image, im.extension = imagen("xts-halo.png", True), "CLIP"
        nt.links.new(im.outputs[0], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = 0
        m["grupo"], m["fuerza"] = "luz", .75
    media_tapa(t, True, halo=m)
    t.fin()
    a = junta_en_uno("tapa_superior")
    t = taller("logo")
    X = cara(0, .1738)
    poligonos(t, emisor("XTS_logo", "luz", 130.0, apagado=(.50, .53, .55), rug=.30), [[(x * .1224, y * .0245) for x, y in p] for p in DB.LOGO], X)
    return a, junta_en_uno("logo_luz")


def tapa_inferior():
    """Con letras y pegatina colgadas de ella: giran juntas."""
    t = taller("tapa2")
    media_tapa(t, False)
    for z in (-.1110, -.3440):
        t.caja("mate", (-W/2 + .0120, -D0 - .0030, z), (.0220, .0030, .0400), .0005, 1)
    for z in (-.1080, -.3440):                                         # donde muerden los cierres
        t.caja("mate", (W/2 - .0060, -D0 - .0040, z), (.0100, .0050, .0300), .0008, 1)
    t.fin()
    o = (BIS[0], BIS[1], (ZJ + ZB) / 2)
    a = junta_en_uno("tapa_inferior", o)
    t = taller("letras")
    tiras(t, "letra", DB.palabra("XTS", .0907, .0190, .0034, .0046), cara(.0015, -.2520))
    tiras(t, "letra", DB.palabra("SERIES", .0935, .0118, .0021, .0030), cara(.0018, -.2768))
    b = junta_en_uno("letras_xts_series", o)
    t = taller("pegatina")
    t.calco(liso_foto("XTS_pegatina", "xts-pegatina.png"), .0650, .0180, cara(-.0520, -.3790) @ T(0, 0, .0004), r=.0006)
    c = junta_en_uno("pegatina_aviso", o)
    for h in (b, c):
        m = h.matrix_world.copy()
        h.parent = a
        h.matrix_world = m
    return a, b, c


def liso_foto(nombre, foto, rug=.45):
    m = bpy.data.materials.get(nombre)
    if m:
        return m
    m = liso(nombre, (1, 1, 1), rug)
    nt = m.node_tree
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = imagen(foto)
    nt.links.new(t.outputs[0], next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED").inputs["Base Color"])
    return m


GL = dict(bat=(-.1374, .1740, 1.60), pv1=(-.0630, .2060, 1), pv2=(-.0630, .1400, 1), com2=(.0122, .1400, 1), gen=(.0866, .2060, 1), grid=(.0866, .1400, 1), backup=(.1474, .1750, 1))
COM1 = (.0122, .2050)


def conexiones():
    P = {}
    for n, (x, d, k) in GL.items():
        t = taller("prensa")
        P[n] = prensa_xts(t, T(x, -d, BZ0) @ ABAJO, k, "tuerca_gris" if n == "bat" else "brillo")
        t.fin()
        junta_en_uno("prensa_" + n)
    t = taller("com1")
    X = T(COM1[0], -COM1[1], BZ0) @ ABAJO
    t.placa("mate", .0420, .0340, .0050, .0030, X, canto=.0012)
    for x in (-.0165, .0165):
        for y in (-.0125, .0125):
            rosca(t, X @ Vector((x, y, .0050)), (0, 0, -1), .0024, "zincado")
    t.placa("brillo", .0270, .0140, .0080, .0068, X @ T(0, 0, .0048), canto=.0012)
    t.caja("hueco", (0, 0, .0129), (.0140, .0062, .0002), 0, 1, X), t.caja("zincado", (0, -.0008, .0128), (.0118, .0020, .0008), 0, 1, X)
    t.fin()
    junta_en_uno("enchufe_com1")
    return P


def wifi():
    """Módulo Wi-Fi: cuerpo mate con visor en píldora, cuello con pestañas y tuerca de cable. Etiqueta de muestra, sin serie."""
    t = taller("wifi")
    o = (COM1[0], -COM1[1], BZ0 - .0050)
    X = T(*o) @ ABAJO               # +Z local hacia abajo; +Y local, hacia el frente
    Y = T(*o) @ F                                                      # de frente: x, z (negativo hacia abajo), +Z local hacia fuera
    c = lambda w, h, r: kit.poligono_redondeado(w, h, r, 7)
    t.loft("mate", [[(x, y, z) for x, y in c(w, h, r)] for z, w, h, r in ((.0010, .0320, .0220, .004), (.0110, .0320, .0220, .004))], X, duro=True)
    t.loft("mate", [[(x, y, z) for x, y in c(w, h, r)] for z, w, h, r in ((.0090, .0420, .0300, .006), (.0100, .0436, .0316, .007), (.0700, .0440, .0320, .007), (.0860, .0440, .0320, .009), (.0950, .0405, .0300, .010), (.0985, .0384, .0290, .010), (.1120, .0384, .0290, .010), (.1126, .0376, .0282, .010))], X, duro=True)
    t.caja("mate", (0, -.0030, .0170), (.0120, .0130, .0030), .0008, 2, Y)                    # pestaña de arriba
    t.caja("mate", (0, -.0100, .0165), (.0140, .0030, .0040), .0008, 2, Y)
    V = Y @ T(0, -.0660, .0150)
    t.placa("mate", .0250, .0560, .0030, .0124, V, canto=.0012, seg=4, n=12)
    t.placa("visor", .0228, .0538, .0036, .0113, V, canto=.0008, seg=3, n=12)
    t.calco(calcomania("XTS_visor_letras", "xts-visor.png", .4), .0226, .0538, V @ T(0, 0, .00375))
    t.calco(emisor("XTS_visor_luz", "pantalla", 5.0, apagado=(.004, .0044, .005), rug=.08, foto="xts-visor-luz.png", barniz=1), .0150, .0357, V @ T(0, 0, .00368))
    t.placa("blanco_liso", .0170, .0180, .0002, .0008, Y @ T(0, -.0265, .0157), canto=.0001, seg=1, n=2)
    t.calco(liso_foto("XTS_qr", "link-qr.png"), .0130, .0130, Y @ T(0, -.0260, .0160))
    for s in (-1, 1):                                                  # ranuras de los costados y brazos del cuello
        for i in range(4):
            t.placa("hueco", .0130, .0020, .0002, .0006, T(o[0] + s * .0219, o[1], o[2] - .0650 - i * .0042) @ Matrix.Rotation(s * math.pi / 2, 4, "Z") @ F, canto=.0001, seg=1, n=2)
        t.caja("mate", (s * .0168, 0, .1230), (.0026, .0120, .0240), .0008, 2, X)
    t.loft("mate", [[(x, y, z) for x, y in c(w, h, r)] for z, w, h, r in ((.1110, .0240, .0220, .006), (.1370, .0240, .0220, .006))], X, duro=True)
    t.torno("brillo", [(.0135, .1350), (.0150, .1362), (.0150, .1384), (.0140, .1392), (.0140, .1410)], X, 40)
    t.torno("brillo", [(.0140, .1405), (.0148, .1412), (.0148, .1590), (.0140, .1625), (.0118, .1655), (.0080, .1668), (.0060, .1670), (.0055, .1640), (.0001, .1640)], X, 72, (24, .05, .1413, .1600))
    t.fin()
    return junta_en_uno("modulo_wifi", o)


# ---------------------------------------------------------------- por dentro
def q_(px, py):
    """Punto del dibujo del interior (figura 2-3 ampliada) -> x, z."""
    return (px - 742) * EI, BZ0 + (1135 - py) * EI


def Q(px, py, d):
    x, z = q_(px, py)
    return F @ T(x, z, d)


def r_(t, mat, x0, y0, x1, y1, d, prof, r=.0008, **k):
    """Placa entre dos esquinas del dibujo, apoyada en la hondura d."""
    (a, b), (c, e) = q_(x0, y0), q_(x1, y1)
    t.placa(mat, abs(c - a), abs(b - e), prof, r, F @ T((a + c) / 2, (b + e) / 2, d), **{**dict(canto=.0005, seg=2, n=3), **k})


def palanca(t, X, on=True, mat="brillo", w=.0085):
    """Maneta de interruptor automático."""
    t.placa("hueco", w, .0260, .0002, .0010, X, canto=.0001, seg=1, n=2)
    t.caja(mat, (0, .0055 if on else -.0055, .0050), (w * .86, .0085, .0105), .0012, 2, X)


def interior():
    P = {}
    d0 = .1060
    t = taller("fondo")
    r_(t, "dentro", 133, 128, 1355, 1100, .1040, .0020)
    x0, z0 = q_(742, 1040)
    t.caja("dentro", (0, -.1500, z0 - .0005), (BX - .006, .0700, .0014), .0003, 1)
    for x, y in ((189, 945), (1294, 945), (156, 878), (1327, 878), (531, 422), (543, 461), (1294, 567), (742, 945)):
        rosca(t, Q(x, y, d0) @ Vector((0, 0, 0)), r=.0036)
    t.placa("zinc", .0370, .0410, .0140, .0010, Q(753, 305, d0), canto=.0006, seg=1, n=2)       # carril para accesorios
    t.fin()
    junta_en_uno("placa_fondo" + SC)

    t = taller("bat")                                                  # interruptor y bornes de batería
    r_(t, "dentro", 135, 128, 528, 306, d0, .0560)
    r_(t, "brillo", 147, 130, 335, 248, .1600, .0520, r=.0015)
    for i, x in enumerate((178, 240, 301)):
        palanca(t, Q(x, 188, .2120), True)
        rosca(t, Q(x, 283, .1620) @ Vector((0, 0, 0)), r=.0030)
    t.caja("brillo", (*[a for a in ((q_(240, 172)[0]),)], -.2235, q_(240, 172)[1]), (.0560, .0050, .0060), .0016, 2)
    t.fin()
    junta_en_uno("automatico_bateria")
    t = taller("bornes_bat")
    r_(t, "porcelana", 135, 318, 528, 446, d0, .0300, r=.0015)
    for x, y in ((156, 346), (236, 332), (329, 331), (423, 332), (164, 410), (329, 410), (482, 410)):
        rosca(t, Q(x, y, .1360) @ Vector((0, 0, 0)), r=.0036)
    for i, x in enumerate((236, 424)):
        r_(t, "porcelana", x - 88, 446, x + 88, 555, d0, .0180, r=.0010)
        r_(t, "cobre", x - 48, 452, x + 48, 545, .1240, .0060, r=.0008)
        X = Q(x, 514, .1300)
        t.torno("zincado", [(.0098, 0), (.0098, .0012), (.0084, .0014)], X, 28)
        t.torno("zincado", [(.0082, .0012), (.0082, .0076), (.0074, .0084), (.0046, .0084), (.0046, .0150), (.0038, .0158), (.0001, .0158)], X, 6)
        for s in (-1, 1):
            rosca(t, Q(x + s * 69, 489, .1240) @ Vector((0, 0, 0)), r=.0042)
        P["borne_bat_mas" if i == 0 else "borne_bat_menos"] = Q(x, 514, .1460) @ Vector((0, 0, 0))
    rot(t, "battery", .0110, Q(314, 592, d0))
    t.calco(calcomania("XTS_r_polos", "xts-polos.png", .5), .0800, .0200, Q(314, 657, d0 + .0003))
    t.fin()
    junta_en_uno("bornes_battery" + SC)

    t = taller("ca")                                                   # automáticos y bornes de alterna
    r_(t, "dentro", 966, 326, 1352, 548, d0, .0800)
    t.fin()
    junta_en_uno("base_automaticos")
    t = taller("ca2")
    r_(t, "placa", 990, 130, 1320, 320, d0, .0060)
    for a, b, c, e, h in ((1066, 130, 1228, 198, .030), (1047, 204, 1151, 276, .024), (1156, 204, 1259, 276, .024)):
        r_(t, "porcelana", a, b, c, e, d0 + .0060, h, r=.0012)
    t.fin()
    junta_en_uno("tarjeta_potencia" + SC)
    t = taller("auto")
    for i in range(6):
        x = 1003 + i * 62.4
        r_(t, "brillo", x - 30, 368, x + 30, 488, .1860, .0260, r=.0012)
        palanca(t, Q(x, 425, .2120), i > 1)
        for y in (353, 525):
            rosca(t, Q(x, y, .1860) @ Vector((0, 0, 0)), r=.0030)
    for k in range(3):
        x, z = q_(1034 + k * 124.8, 425)
        t.caja("brillo", (x, -.2235, z + (.0055 if k else -.0055)), (.0270, .0050, .0060), .0016, 2)
    t.fin()
    junta_en_uno("automaticos_gen_grid_backup")
    t = taller("ca3")
    r_(t, "porcelana", 950, 640, 1343, 776, d0, .0200, r=.0015)
    for i in range(7):
        x = 1003 + i * 47.7
        r_(t, "porcelana", x - 22, 616, x + 22, 742, d0, .0280, r=.0008)
        r_(t, "niquel", x - 15, 618, x + 15, 660, .1330, .0030, r=.0005)
        t.torno("zincado", [(.0064, 0), (.0064, .0034), (.0054, .0040), (.0001, .0040)], Q(x, 681, .1340), 24)
        for a in (.785, 2.356):
            t.caja("hueco", (0, 0, .0041), (.0092, .0013, .0003), 0, 1, Q(x, 681, .1340) @ Matrix.Rotation(a, 4, "Z"))
        t.torno("zincado", [(.0036, 0), (.0036, .0018), (.0001, .0020)], Q(x, 722, .1340), 16)
        t.caja("hueco", (0, 0, .0021), (.0056, .0009, .0003), 0, 1, Q(x, 722, .1340) @ Matrix.Rotation(.6, 4, "Z"))
    for n, x in (("borne_gen", 1027), ("borne_grid", 1146), ("borne_backup", 1265)):
        P[n] = Q(x, 681, .1390) @ Vector((0, 0, 0))
    for x in (963, 1329):
        rosca(t, Q(x, 702, .1260) @ Vector((0, 0, 0)), r=.0040)
    w = 7 * 47.7 * EI                                                  # algo mayor que en el original, para que se lea en la app
    t.calco(calcomania("XTS_r_circuitos", "xts-circuitos.png", .5), w, w * 150 / 1400, Q(1146, 759, .1264))
    t.fin()
    junta_en_uno("bornes_gen_grid_backup" + SC)

    t = taller("neutro")
    r_(t, "porcelana", 1012, 790, 1276, 850, d0, .0060, r=.0060)
    r_(t, "niquel", 1070, 797, 1216, 843, d0 + .0060, .0100, r=.0008)
    for x in (1098, 1143, 1187):
        t.torno("zincado", [(.0060, 0), (.0060, .0040), (.0050, .0046), (.0030, .0046), (.0028, .0020), (.0001, .0020)], Q(x, 820, .1220), 24)
    for x in (1047, 1239):
        rosca(t, Q(x, 820, .1120) @ Vector((0, 0, 0)), r=.0044)
    rot(t, "gen", .0034, Q(1094, 784, .1080)), rot(t, "backup", .0034, Q(1187, 784, .1080))
    P["neutro"] = Q(1143, 820, .1260) @ Vector((0, 0, 0))
    t.fin()
    junta_en_uno("barra_neutro" + SC)
    t = taller("tierra")
    r_(t, "niquel", 944, 877, 1307, 920, d0, .0080, r=.0008)
    for i in range(6):
        t.torno("zincado", [(.0060, 0), (.0060, .0040), (.0050, .0046), (.0030, .0046), (.0028, .0020), (.0001, .0020)], Q(1015 + i * 44.4, 898, .1140), 24)
    for x in (963, 1288):
        rosca(t, Q(x, 898, .1140) @ Vector((0, 0, 0)), r=.0044)
    S = Q(1037, 954, d0 + .0002)
    t.arandela("tinta_clara", .0080, .0004, S, 36, 6)
    for y, l in ((.0005, .0092), (-.0022, .0062), (-.0048, .0032)):
        t.caja("tinta_clara", (0, y, 0), (l, .0010, .0003), 0, 1, S)
    t.caja("tinta_clara", (0, .0032, 0), (.0010, .0055, .0003), 0, 1, S)
    P["tierra"] = Q(1126, 898, .1180) @ Vector((0, 0, 0))
    t.fin()
    junta_en_uno("barra_tierra" + SC)

    t = taller("placa")                                                # tarjeta de comunicaciones
    d1 = d0 + .0120
    r_(t, "placa", 528, 531, 922, 768, d1, .0016, r=.0020)
    for x, y in ((545, 603), (907, 557), (545, 751), (904, 748)):
        t.torno("laton", [(.0030, -.0120), (.0030, 0)], Q(x, y, d1), 6)
        rosca(t, Q(x, y, d1 + .0016) @ Vector((0, 0, 0)), r=.0034)
    d2 = d1 + .0016
    r_(t, "blanco_mate", 638, 550, 826, 571, d2, .0060)

    def regleta(x0, x1, y, n, mat="conector"):
        r_(t, mat, x0, y - 13, x1, y + 13, d2, .0100, r=.0005)
        for i in range(n):
            x = x0 + (x1 - x0) * (i + .5) / n
            t.caja("hueco", (0, 0, .0101), ((x1 - x0) / n * EI * .66, .0048, .0002), 0, 1, Q(x, y, d2))
            t.caja("laton", (0, 0, .0100), (.0010, .0010, .0008), 0, 1, Q(x, y, d2))
    regleta(642, 692, 622, 4), regleta(719, 827, 622, 9), regleta(642, 692, 667, 4), regleta(540, 590, 663, 4)
    t.fin()
    junta_en_uno("tarjeta_comunicaciones" + SC)
    t = taller("rs485")
    regleta(719, 769, 667, 4)
    t.fin()
    junta_en_uno("borne_rs485" + SC)
    P["rs485"] = Q(744, 667, d2 + .0100) @ Vector((0, 0, 0))
    t = taller("puertos")
    for x0, x1 in ((632, 685), (704, 757), (775, 828)):                # BMS, CT/medidor y DRMS
        r_(t, "zincado", x0, 696, x1, 766, d2, .0135, r=.0005)
        (a, b) = q_((x0 + x1) / 2, 766)
        t.caja("hueco", (a, -d2 - .0066, b - .00015), (.0118, .0090, .0004), 0, 1)
        t.caja("laton", (a, -d2 - .0100, b - .0004), (.0080, .0016, .0004), 0, 1)
    P["bms"] = Q(658, 740, d2 + .0135) @ Vector((0, 0, 0))
    P["medidor"] = Q(730, 740, d2 + .0135) @ Vector((0, 0, 0))
    r_(t, "negro", 883, 608, 910, 673, d2, .0085), r_(t, "blanco_mate", 850, 667, 870, 707, d2, .0060), r_(t, "blanco_mate", 575, 684, 594, 715, d2, .0050)
    r_(t, "rojo", 603, 711, 612, 749, d2, .0030, r=.0003), r_(t, "negro", 841, 627, 862, 650, d2, .0040)
    t.torno("mate", [(.0018, .0040), (.0018, .0060), (.0001, .0060)], Q(851, 638, d2), 18)
    for n, x, y in (("paral", 617, 622), ("paral", 617, 667), ("rs485", 797, 667), ("rsd", 552, 690), ("afci", 897, 688)):
        rot(t, n, .0026 if n == "paral" else .0030, Q(x, y, d2))
    t.fin()
    junta_en_uno("puertos_y_rotulos" + SC)

    t = taller("pv")                                                   # bornes de paneles: doce, de muelle
    r_(t, "dentro", 528, 780, 932, 925, d0, .0100, r=.0010)
    r_(t, "porcelana", 533, 838, 928, 872, .1160, .0200, r=.0010)
    for i in range(12):
        x = 550 + i * 33
        r_(t, "naranja" if False else "porcelana", x - 13, 846, x + 13, 894, .1360, .0060, r=.0012)
        r_(t, "gris_claro", x + 1, 838, x + 13, 862, .1420, .0050, r=.0008)
        t.torno("hueco", [(.0030, .0001), (.0001, .0001)], Q(x - 3, 882, .1420), 14)
        t.torno("niquel", [(.0014, .0002), (.0001, .0002)], Q(x + 10, 792, .1160), 8)
    for x in (545, 737, 917):
        rosca(t, Q(x, 906, .1160) @ Vector((0, 0, 0)), r=.0036)
    rot(t, "pv", .0070, Q(690, 950, d0))
    P["borne_pv"] = Q(730, 870, .1440) @ Vector((0, 0, 0))
    t.fin()
    junta_en_uno("bornes_pv" + SC)
    return P


def contratapa():
    """Chapa de dentro, que se quita para llegar a los bornes. Deja a la vista los automáticos."""
    t = taller("contra")
    d, e = .1960, .0014
    def trozo(x0, y0, x1, y1):
        (a, b), (c, z) = q_(x0, y0), q_(x1, y1)
        t.caja("dentro", ((a + c) / 2, -d, (b + z) / 2), (c - a, e, b - z), .0002, 1)
    trozo(140, 300, 510, 985), trozo(140, 128, 146, 300), trozo(340, 128, 510, 300), trozo(510, 160, 962, 985), trozo(962, 160, 1345, 340), trozo(962, 535, 1345, 985), trozo(1340, 340, 1345, 535)
    (a, b), (c, z) = q_(140, 985), q_(1345, 1055)                      # faldón inclinado de abajo
    ang = math.atan2(.2300 - d, b - z)
    t.caja("dentro", (0, -(d + .2300) / 2, (b + z) / 2), (c - a, e, math.hypot(b - z, .2300 - d)), .0002, 1, T(0, 0, 0))if False else t.caja("dentro", (0, 0, 0), (c - a, e, math.hypot(b - z, .2300 - d)), .0002, 1, T((a + c) / 2, -(d + .2300) / 2, (b + z) / 2) @ Matrix.Rotation(-ang, 4, "X") @ Matrix.Rotation(0, 4, "Z"))
    r_(t, "dentro", 510, 132, 1320, 160, .2080, .0016)
    for x, y in ((156, 330), (1328, 176), (150, 878), (1335, 878)):
        rosca(t, Q(x, y, d + e/2) @ Vector((0, 0, 0)), r=.0044)
    rot(t, "battery", .0125, Q(290, 372, d + e/2))
    t.calco(calcomania("XTS_r_recuadro", "xts-recuadro.png", .5), .1120, .0187, Q(1150, 592, d + e/2 + .0003))
    t.fin()
    return junta_en_uno("contratapa")


def cable_tierra(abre):
    """Hilo de tierra de la tapa, a la vista con ella abierta."""
    t = taller("cable")
    a = Vector(Q(118, 700, .2360) @ Vector((0, 0, 0)))
    t.cable(liso("XTS_verde_amarillo", (.46, .52, .02), .4), [a, a + Vector((-.012, -.020, .050)), Vector((-W/2 - .030, -.2900, -.180)), Vector((-W/2 - .022, -.3300, -.200))], .0026, codo=.03, lados=10, paso=.008)
    rosca(t, a, r=.0044)
    t.fin()
    return junta_en_uno("cable_tierra_tapa")


FRENTE_XTS = dict(az=0, el=-10, dist=5.0)                              # desde algo más abajo que el resto, como se ve en la pared: a nivel, el quiebro de la junta no se nota


def xts(estado="cerrada"):
    kit_ = {}
    cuerpo(), rotulos(), disipador(), soporte(), asas(), mandos(), cierres(), bisagras()
    G = conexiones()
    sin(wifi(), "inferior")                                            # se quita para enseñar COM1 y COM2
    P = interior()
    con = contratapa()
    tapa_superior()
    tapa, _, _ = tapa_inferior()
    if estado != "cerrada":
        tapa.rotation_euler = (0, 0, -math.radians(112))
        cable_tierra(tapa)
    if estado == "bornes":
        bpy.data.objects.remove(con)
    bpy.context.view_layer.update()
    e = lambda z: Vector(cara(0, z) @ Vector((0, 0, .0004)))
    an = dict(luz=e(.1738), bateria=G["bat"], paneles=(G["pv1"] + G["pv2"]) / 2, calle=G["grid"], casa=G["backup"], generador=G["gen"], comunicacion=G["com2"], com1=(COM1[0], -COM1[1], BZ0 - .005),
              antena=(COM1[0], -COM1[1] - .019, BZ0 - .0710), seccionador=lado(.2018, -.0260, -1) @ Vector((0, 0, .026)), encendido=lado(.1415, -.2760, -1) @ Vector((0, 0, .005)), ventilacion=(0, -.0585, RZ0), cierre=(BX/2 + .031, -.2300, -.1080))
    if estado == "bornes":
        an.update(P)
    d = dict(nombre="WeCo XTS", apoyo="pared", medidas=[425, 792, 280], muro=.0004, anclas=an, brillo=.004, mesa=dict(ventana=((-3.0, -1.7, 1.25), 1.0), relleno=(None, .14), rebote=(None, .4), contra_d=(None, .5), ambiente=.24),
             mesas={"tres-cuartos": dict(ventana=((-3.0, -1.7, 1.25), .80), contra_i=(None, .25), contra_d=(None, .4)), "frontal": dict(ventana=((-2.7, -2.0, 1.0), 1.04), rebote=(None, 1.6), relleno=(None, .8), contra_i=(None, .15), ambiente=.35)},
             catalogo=dict(type="inverter", brand="WeCo"),
             variante=dict(marca="WeCo", series=["XTS"], catalogoIds=["eq-inv-weco-xts-8k", "eq-inv-weco-xts-10k", "eq-inv-weco-xts-12k"], catalogoIdsAproximados=[], generica="inversor-hibrido"),
             tintes=dict(bien=(.03, 1.0, .30), aviso=(1.0, .035, .025), falla=(1.0, .035, .025), espera=(.03, .22, 1.0)), luces=RITMOS)
    if estado == "cerrada":
        d["extra"] = {"frontal": FRENTE_XTS, "inferior": dict(az=0, el=-88, dist=3.5, luz_sigue=True, sin_luz=True, mesa=dict(ventana=(None, 1.7), relleno=(None, 2.0), rebote=(None, 2.4), ambiente=.75))}
        d["marcos"] = {"inferior": [(x, y, z) for x in (-W/2, W/2 + .006) for y in (-.004, -.296) for z in (BZ0, BZ0 - .055)] + [(s * .19, -.02, RZ0) for s in (-1, 1)]}
    else:                                                              # luz casi de frente, para que entre en la caja
        d["mesa"] = dict(ventana=((-1.9, -2.9, 1.3), .66), relleno=(None, .9), rebote=(None, 1.5), contra_i=(None, .25), contra_d=(None, .4), ambiente=.42)
        d["extra"] = {"frontal": FRENTE_XTS}
        d["mesas"] = {"detalle": dict(ventana=((-1.5, -3.1, 1.1), 1.1), ambiente=.6)}
    if estado == "bornes":
        d["extra"]["detalle"] = dict(az=0, el=1, dist=9)
        d["marcos"] = {"detalle": [(x, -.25, z) for x in (-W/2 - .006, W/2 + .008) for z in (BZ0 - .058, ZJ + .030)]}
        d["fundido_vista"] = {"detalle": ["arr"]}
    return d


PIEZAS = {"weco-xts": xts, "weco-xts-abierta": lambda: xts("abierta"), "weco-xts-bornes": lambda: xts("bornes")}
