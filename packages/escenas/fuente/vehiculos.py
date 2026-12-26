"""Vehículos propios: jeepeta y camión de reparto levantados por secciones, con chapa barnizada, lunas y ruedas de verdad."""
import math

import bmesh
import kit
from mathutils import Matrix, Vector

import estudio as E

GOMA = lambda: E.liso("goma", (.012, .012, .013), .75)
LUNA = lambda: E.liso("luna", (.010, .012, .014), .06, barniz=1.0)
NEGRO = lambda: E.liso("plastico_n", (.016, .016, .017), .55)


def _cr(T, x):
    """Catmull-Rom sobre una tabla [(x, v...)]; devuelve la fila interpolada."""
    if x <= T[0][0]:
        return T[0][1:]
    if x >= T[-1][0]:
        return T[-1][1:]
    i = next(j for j in range(len(T) - 1) if T[j][0] <= x <= T[j + 1][0])
    a, b = T[i], T[i + 1]
    p, q = T[max(i - 1, 0)], T[min(i + 2, len(T) - 1)]
    h = b[0] - a[0]
    t = (x - a[0]) / h
    out = []
    for k in range(1, len(a)):
        m0 = (b[k] - p[k]) / max(b[0] - p[0], 1e-6) * h
        m1 = (q[k] - a[k]) / max(q[0] - a[0], 1e-6) * h
        out.append((2 * t ** 3 - 3 * t * t + 1) * a[k] + (t ** 3 - 2 * t * t + t) * m0 + (-2 * t ** 3 + 3 * t * t) * b[k] + (t ** 3 - t * t) * m1)
    return out


def _piel(nombre, anillos, mats, cual, col):
    """Une anillos cerrados de puntos; `cual(centro, normal)` elige el material de cada cara."""
    bm = bmesh.new()
    V = [[bm.verts.new(p) for p in a] for a in anillos]
    n = len(V[0])
    for A, B in zip(V, V[1:]):
        for j in range(n):
            bm.faces.new((A[j], A[(j + 1) % n], B[(j + 1) % n], B[j]))
    bm.faces.new(V[0][::-1]), bm.faces.new(V[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    for f in bm.faces:
        f.material_index = cual(f.calc_center_median(), f.normal)
    o = kit.objeto(nombre, bm, None, col)
    for m in mats:
        o.data.materials.append(m)
    return o


def _rueda(col, x, y, r, w, lado):
    """Goma con hombro, llanta de cinco radios y su hueco oscuro."""
    kit.cilindro("rueda", r, w, (x, y, r), GOMA(), col, eje="Y", lados=48, bisel=.035)
    an = E.liso("llanta", (.42, .425, .44), .28, .9, .03)
    kit.cilindro("aro_h", r * .70, .01, (x, y + lado * w * .505, r), NEGRO(), col, eje="Y", lados=40, bisel=0)
    f = y + lado * w * .515
    kit.cajas("radios", [((x + math.cos(a) * r * .36, f, r + math.sin(a) * r * .36), (r * .62, .022, r * .15), Matrix.Rotation(-a, 3, "Y")) for a in [math.tau * i / 5 + .3 for i in range(5)]], an, col, bisel=.004, seg=1)
    bm = bmesh.new()
    n = 48
    A = [[bm.verts.new((x + math.cos(math.tau * i / n) * q, y + lado * (w * .5 + d), r + math.sin(math.tau * i / n) * q)) for i in range(n)] for q, d in ((r * .72, .004), (r * .71, .016), (r * .64, .016), (r * .62, .0))]
    for P, Q in zip(A, A[1:]):
        for j in range(n):
            bm.faces.new((P[j], P[(j + 1) % n], Q[(j + 1) % n], Q[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    kit.objeto("aro", bm, an, col)
    kit.cilindro("buje", r * .13, .03, (x, f, r), an, col, eje="Y", lados=20, bisel=.004)


def jeepeta(nombre, color, metal=.35):
    """Colección para instanciar. Morro hacia +X, centro en el origen, 4,45 m de largo."""
    c = bpy_col(nombre)
    if c.objects:
        return c
    pin = E.liso("pint_" + nombre, color, .24, metal, .02, barniz=1.0)
    #          x     abajo  cubierta  semiancho
    T = [(-2.22, .52, .86, .70), (-2.17, .36, .98, .82), (-2.02, .27, 1.05, .885), (-1.6, .22, 1.075, .925), (-.6, .20, 1.045, .935), (.5, .20, 1.03, .935),
         (1.05, .21, 1.02, .93), (1.6, .23, .965, .915), (1.95, .27, .90, .875), (2.14, .33, .80, .79), (2.22, .46, .68, .66)]
    xs = [-2.22 + 4.44 * (.5 - .5 * math.cos(math.pi * i / 64)) for i in range(65)]
    A = []
    for x in xs:
        zb, zt, w = _cr(T, x)
        h = zt - zb
        sec = [(.0, zb), (w * .80, zb), (w * .955, zb + .06), (w * .985, zb + .16), (w * 1.0, zb + h * .48), (w * .992, zb + h * .72), (w * .965, zb + h * .86), (w * .90, zt - .015), (w * .80, zt + .006), (.0, zt + .035)]
        A.append([(x, -y, z) for y, z in sec] + [(x, y, z) for y, z in sec[-2:0:-1]])
    _piel("carroceria", A, [pin, NEGRO()], lambda p, n: 1 if p.z < _cr(T, p.x)[0] + .13 else 0, c)
    #          x    techo  semiancho abajo  arriba
    G = [(-2.02, 1.06, .74, .70), (-1.90, 1.32, .80, .68), (-1.74, 1.53, .825, .665), (-1.45, 1.625, .84, .655), (-.7, 1.67, .85, .655), (.0, 1.655, .85, .655), (.40, 1.59, .845, .65), (.78, 1.36, .82, .66), (1.12, 1.06, .77, .70)]
    xs = [-2.02 + 3.14 * i / 56 for i in range(57)]
    A = []
    for x in xs:
        zt, wb, wt = _cr(G, x)
        z0 = 1.0
        h = max(zt - z0, .02)
        sec = [(.0, z0), (wb, z0), (wb + (wt - wb) * .30, z0 + h * .33), (wb + (wt - wb) * .62, z0 + h * .66), (wt + .008, z0 + h * .87), (wt - .035, z0 + h * .95), (wt - .13, z0 + h * .985), (.0, zt + .012)]
        A.append([(x, -y, z) for y, z in sec] + [(x, y, z) for y, z in sec[-2:0:-1]])

    def cual(p, n):
        zt = _cr(G, p.x)[0]
        if abs(n.y) > .55:                                     # costado: luna con pilares finos
            if zt - .17 < p.z or p.x > .93 or p.x < -1.82:
                return 0
            return 1 if min(abs(p.x - q) for q in (-1.12, -.16)) < .045 else 2
        if p.x > .42 or p.x < -1.72:                           # parabrisas y luneta
            return 2 if abs(p.y) < .60 and p.z > 1.07 else 0
        return 0
    _piel("cabina", A, [pin, NEGRO(), LUNA()], cual, c)
    kit.cajas("racas", [((-.72, s * .56, 1.685), (1.75, .03, .025)) for s in (-1, 1)] + [((-.72 + d, s * .56, 1.665), (.06, .025, .05)) for s in (-1, 1) for d in (-.8, .8)], NEGRO(), c, bisel=.008)
    for s in (-1, 1):
        for x in (-1.36, 1.36):
            kit.cilindro("paso_r", .405, .03, (x, s * .915, .37), NEGRO(), c, eje="Y", lados=48, bisel=0)
            _rueda(c, x, s * .845, .345, .20, s)
        kit.caja("espejo", (.12, .16, .11), (.62, s * .98, 1.12), pin, c, bisel=.03)
        kit.cajas("manillas", [((x, s * .935, .90), (.16, .025, .022)) for x in (-.95, .02)], pin, c, bisel=.006)
    lz = E.liso("faro", (.62, .64, .66), .12, .2, barniz=1.0)
    kit.cajas("faros", [((2.085, s * .60, .76), (.13, .34, .075), Matrix.Rotation(s * -.32, 3, "Z")) for s in (-1, 1)], lz, c, bisel=.02)
    kit.cajas("parrilla", [((2.20, 0, .60), (.05, .84, .13)), ((2.17, 0, .40), (.08, 1.2, .10))], NEGRO(), c, bisel=.02)
    kit.cajas("pilotos", [((-2.14, s * .60, .92), (.10, .36, .075), Matrix.Rotation(s * .25, 3, "Z")) for s in (-1, 1)], E.liso("piloto", (.30, .010, .008), .2, barniz=1.0), c, bisel=.02)
    return c


def bpy_col(n):
    return kit.biblioteca("V_" + n)


def camion(nombre="camion", largo=5.2, color=(.66, .65, .62), cabina=(.05, .10, .20)):
    """Camión de reparto: caja cerrada con costillas y cabina adelantada. Parte trasera en x=0, morro hacia +X."""
    c = bpy_col(nombre)
    if c.objects:
        return c
    b, neg, al = E.liso("furgon", color, .42, var=.03), NEGRO(), E.liso("anodizado", (.50, .505, .52), .34, 1.0, .03)
    pin = E.liso("pint_" + nombre, cabina, .24, .2, .02, barniz=1.0)
    w, z0, z1 = 1.20, 1.05, 3.55
    kit.caja("caja", (largo, 2 * w, z1 - z0), (largo / 2, 0, (z0 + z1) / 2), b, c, bisel=.03)
    n = int(largo / .42)
    kit.cajas("costillas", [((.22 + (largo - .44) * i / n, s * (w + .008), (z0 + z1) / 2), (.035, .03, z1 - z0 - .24)) for i in range(n + 1) for s in (-1, 1)], b, c, bisel=0)
    kit.cajas("cantos", [((largo / 2, s * w, z), (largo + .02, .07, .09)) for s in (-1, 1) for z in (z0 + .02, z1 - .02)] + [((x, s * w, (z0 + z1) / 2), (.07, .07, z1 - z0)) for x in (0, largo) for s in (-1, 1)], al, c, bisel=.012)
    kit.cajas("bastidor", [(((largo + 1.6) / 2, s * .42, .80), (largo + 1.5, .10, .22)) for s in (-1, 1)] + [((largo * .5, s * 1.05, .72), (1.3, .20, .42)) for s in (-1, 1)] + [((.05, 0, .62), (.10, 2.2, .12))], neg, c, bisel=.02)
    kit.cajas("pilotos_c", [((-.01, s * .95, .64), (.03, .28, .09)) for s in (-1, 1)], E.liso("piloto", (.30, .010, .008), .2, barniz=1.0), c, bisel=.01)
    x0 = largo + .22
    T = [(x0, .62, 2.55, 1.04), (x0 + .10, .55, 2.68, 1.07), (x0 + .9, .50, 2.72, 1.08), (x0 + 1.25, .48, 2.62, 1.07), (x0 + 1.42, .46, 2.30, 1.06), (x0 + 1.62, .45, 1.72, 1.04), (x0 + 1.72, .45, 1.35, 1.02), (x0 + 1.76, .50, .98, .97), (x0 + 1.77, .60, .82, .92)]
    A = []
    for i in range(41):
        x = x0 + 1.77 * i / 40
        zb, zt, q = _cr(T, x)
        h = zt - zb
        sec = [(0, zb), (q * .94, zb), (q, zb + .08), (q, zb + h * .5), (q * .975, zb + h * .82), (q * .93, zt - .06), (q * .84, zt), (0, zt + .03)]
        A.append([(x, -y, z) for y, z in sec] + [(x, y, z) for y, z in sec[-2:0:-1]])

    def cual(p, n):
        zt = _cr(T, p.x)[1]
        if p.z < .72:
            return 1
        if abs(n.y) > .6:
            return 2 if x0 + .30 < p.x < x0 + 1.36 and 1.62 < p.z < min(2.38, zt - .12) else 0
        return 2 if p.x > x0 + 1.24 and 1.55 < p.z < 2.52 and abs(p.y) < .95 else 0
    # más caras a lo alto para que la luna tenga su sitio
    A = [[Vector(p) for p in a] for a in A]
    A = [[a[i].lerp(a[(i + 1) % len(a)], t / 4) for i in range(len(a)) for t in range(4)] for a in A]
    _piel("cabina_c", A, [pin, neg, LUNA()], cual, c)
    kit.cajas("parrilla_c", [((x0 + 1.75, 0, .98), (.05, 1.3, .22))], neg, c, bisel=.02)
    kit.cajas("faros_c", [((x0 + 1.74, s * .78, .82), (.08, .32, .13)) for s in (-1, 1)], E.liso("faro", (.62, .64, .66), .12, .2, barniz=1.0), c, bisel=.03)
    kit.cajas("espejos_c", [((x0 + 1.30, s * 1.24, 2.0), (.09, .20, .40)) for s in (-1, 1)], neg, c, bisel=.03)
    for s in (-1, 1):
        for x in (1.15, x0 + .95):
            kit.cilindro("paso_c", .54, .03, (x, s * 1.075, .50), neg, c, eje="Y", lados=48, bisel=0)
            _rueda(c, x, s * .98, .46, .28, s)
    return c
