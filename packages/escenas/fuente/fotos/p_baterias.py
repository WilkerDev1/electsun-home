"""Batería de pared y baterías apilables, cerradas y abiertas. Celdas prismáticas LFP de 174 x 72 mm con sus bornes al frente, 16 en serie."""
import math

import bmesh
import kit
from taller import *  # noqa: F403
import taller as TA


def late(m, z0, paso):
    """La carga se ve contenida en cada celda: más viva en el centro que en los bordes. `z0`: junta entre dos celdas; `paso`: alto de una."""
    if m.get("late"):
        return m
    m["late"] = 1
    nt = m.node_tree
    N, L = nt.nodes.new, nt.links.new
    p = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
    op = TA.Q._ops(nt)
    g, s = N("ShaderNodeNewGeometry"), N("ShaderNodeSeparateXYZ")
    L(g.outputs["Position"], s.inputs[0])
    f = op("FRACT", op("DIVIDE", op("SUBTRACT", s.outputs[2], z0 - 20 * paso), paso))
    v = op("POWER", op("SUBTRACT", 1.0, op("ABSOLUTE", op("SUBTRACT", op("MULTIPLY", f, 2.0), 1.0))), .8)
    c = N("ShaderNodeCombineColor")
    e = op("ADD", .16, op("MULTIPLY", v, .84))
    for i in range(3):
        L(e, c.inputs[i])
    L(c.outputs[0], p.inputs["Emission Color"])
    return m


def celda(t, X, w, h, d, polo=1, tapas=None):
    """Celda prismática mirando a +Z local: película azul, tapa de aluminio, dos bornes, válvula y su luz de carga."""
    luz = emisor("F_celda", "carga", .62, apagado=(.020, .115, .30), rug=.34, barniz=.35)
    t.placa(luz, w, h, d, .0035, X @ T(0, 0, -d), canto=.0022, seg=3, n=5)
    v = tapas or t                                                     # la tapa de aluminio se aparta en la pasada de carga: se enciende la celda entera
    v.placa("aluminio_x", w - .012, h - .012, .0014, .0025, X, canto=.0005, seg=2, n=4)
    v.placa("blanco_mate", .030, .010, .0006, .0045, X @ T(0, 0, .0014), canto=.0002, seg=1)
    for s in (-1, 1):
        t.placa("naranja" if s * polo > 0 else "negro", .034, h * .62, .0016, .003, X @ T(s * (w/2 - .031), 0, .0014), canto=.0005, seg=2, n=4)
        t.torno("aluminio", [(.0092, .002), (.0092, .0042), (.0086, .0048), (.0001, .0048)], X @ T(s * (w/2 - .031), 0, 0), 32)


def pletina(t, a, b, X, ancho=.020):
    """Puente de cobre niquelado entre dos bornes, con su tuerca."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    l = math.hypot(dx, dy)
    R = X @ T((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, .0050) @ Matrix.Rotation(math.atan2(dy, dx), 4, "Z")
    t.placa("cobre", l + ancho, ancho, .0024, .005, R, canto=.0006, seg=2, n=5)
    for p in (a, b):
        t.torno("zincado", [(.0068, 0), (.0072, .0004), (.0072, .0034), (.0064, .0040), (.0001, .0040)], X @ T(p[0], p[1], .0074), 6)


def banco(t, X, cols, filas, w, h, d, sep=.0035, tapas=None):
    """Banco de celdas en serpentina: cada fila puentea con la siguiente. Devuelve los extremos."""
    N = cols * filas
    P = []
    for k in range(N):
        c, f = k // filas, k % filas
        f = f if c % 2 == 0 else filas - 1 - f
        x, y = (c - (cols - 1) / 2) * (w + sep * 3), (f - (filas - 1) / 2) * (h + sep)
        polo = 1 if (k % 2 == 0) else -1
        celda(t, X @ T(x, y, 0), w, h, d, polo, tapas)
        q = w/2 - .031
        P.append(((x + q * polo, y), (x - q * polo, y)))               # (positivo, negativo)
    for k in range(N - 1):
        pletina(t, P[k][1], P[k + 1][0], X)
    return X @ Vector((*P[0][0], .010)), X @ Vector((*P[-1][1], .010))


def pared(abierta=False):
    W, H, D = .475, .900, .228
    t = Foto("bateria")
    F = FRENTE
    zc = H / 2 + .012                                                  # apoyada en su zócalo
    C = T(0, 0, zc)
    # Bastidor: caja de chapa grafito con asas embutidas y rejilla de respiración en el costado.
    pf = .168                                                          # hasta dónde llega el bastidor
    if abierta:
        g = .0022
        t.placa("grafito", W - .010, H - .010, .006, .036, C @ F @ T(0, 0, .001), canto=.0010)
        aro = lambda e: kit.poligono_redondeado(W - .010 - 2*e, H - .010 - 2*e, .036 - e, 12)
        t.loft("grafito", [[(x, y, z) for x, y in aro(e)] for e, z in ((0, .002), (0, pf - .0008), (.0008, pf), (.014, pf), (.014, pf - g), (g, pf - g), (g, .002))], C @ F, (False, False), duro=True)
        t.placa("negro", W - .018, H - .018, .002, .030, C @ F @ T(0, 0, .007), canto=.0004, seg=1)
    else:
        t.placa("grafito", W - .010, H - .010, pf, .036, C @ F, canto=.0015)
        A = C @ Matrix.Rotation(math.pi, 4, "Z") @ F                   # dorso: enganches a la pared, tapa y nervios
        t.placa("gris_claro", .300, .052, .0030, .004, A @ T(0, .330, 0), canto=.0008)
        for x in (-.115, 0, .115):
            t.placa("hueco", .030, .0100, .0002, .0049, A @ T(x, .330, .0030), canto=.0001, seg=1)
        t.placa("grafito", W - .080, .560, .0022, .012, A @ T(0, -.030, 0), canto=.0009)
        for i in range(9):
            t.placa("grafito", .0070, .440, .0022, .0034, A @ T(-.140 + .035 * i, -.030, .0020), canto=.0010, seg=2, n=4)
        for x in (-.182, .182):
            for z in (.230, -.030, -.290):
                torx(t, A @ Vector((x, z, .0020)), (0, 1, 0), .0044)
    xs = W/2 - .005
    X = lambda y, z: T(xs, y, z) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ F
    for z in (zc + .285,):                                             # asa
        t.placa("negro", .100, .050, .0016, .020, X(-.088, z) @ T(0, 0, 0), canto=.0008)
        t.placa("hueco", .084, .034, .0003, .016, X(-.088, z) @ T(0, 0, .0016), canto=.0001, seg=1)
        t.placa("negro", .084, .010, .0030, .0045, X(-.088, z + .010) @ T(0, 0, .0010), canto=.0012)
    for i in range(12):
        t.placa("hueco", .072, .0050, .0004, .0024, X(-.088, zc + .055 - i * .0125), canto=.0001, seg=1)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .050, .0722, X(-.088, zc + .155) @ T(0, 0, .0006))
    for z in (H - .04, H/2 + .012, .06):
        for y in (-.030, -.146):
            torx(t, (xs, y, z), (1, 0, 0), .0034)
    # Conexiones en el costado, abajo: potencia, comunicación e interruptor con capota.
    t.placa("negro", .120, .150, .0030, .008, X(-.088, zc - .275), canto=.0010)
    b = []
    for i, m in enumerate(("naranja", "plastico")):
        Y = X(-.060 - .044 * 0, zc - .240 - i * .046) @ T(0, 0, .003)
        t.torno("plastico", [(.0165, 0), (.0170, .0006), (.0170, .004), (.0145, .0050), (.0145, .008)], Y, 44)
        t.torno(m, [(.0150, .0075), (.0158, .0083), (.0158, .0230), (.0146, .0250), (.0104, .0258)], Y, 72, (18, .05, .0084, .0226))
        t.torno("goma", [(.0102, .0254), (.0098, .0340), (.0080, .0348), (.0001, .0349)], Y, 28)
        b.append(Y @ Vector((0, 0, .034)))
    for i in range(2):
        rj45(t, X(-.112, zc - .232 - i * .024) @ T(0, 0, .003))
    t.placa("gris_claro", .026, .044, .012, .003, X(-.112, zc - .296) @ T(0, 0, .003), canto=.0015)
    t.placa("negro", .010, .020, .020, .002, X(-.112, zc - .292) @ T(0, 0, .003), canto=.0015)
    # Zócalo y patas niveladoras.
    t.caja("negro", (0, -.098, .017), (W - .060, .150, .014), .003)
    for sx in (-1, 1):
        for y in (-.045, -.155):
            t.torno("goma", [(.018, 0), (.0185, .001), (.0185, .006), (.012, .008), (.012, .014)], T(sx * .165, y, 0), 36)
    luz = emisor("F_luz", "luz", 4.0, apagado=(.115, .12, .13), rug=.3)
    ventana = dict(w=W - .070, a=zc - .050 - .311, b=zc - .050 + .311)
    if not abierta:
        # Tapa frontal blanca de una pieza, envolvente, con franja de vidrio negro de arriba abajo y su columna de estado.
        t.placa("hueco", W - .022, H - .022, .008, .020, C @ F @ T(0, 0, pf - .001), canto=.0004)
        zf = pf + .0055
        t.tapa("blanco", W, H, D - zf, (.040,) * 4, C @ F @ T(0, 0, zf), canto=.026, seg=14, n=18, curva=1.2)
        V = C @ F @ T(0, 0, D)
        t.placa("hueco", .0790, .6590, .0002, .0125, V, canto=.0001, seg=1)
        t.placa("vidrio_negro", .0764, .6564, .0024, .0112, V, canto=.0016, seg=5, n=12)
        for i in range(10):
            t.placa(luz, .0300, .0330, .0004, .0040, V @ T(0, -.232 + i * .0415, .0023), canto=.0002, seg=1, n=6)
        t.torno("tinta_clara", [(.0100, 0), (.0100, .0002), (.0088, .0002), (.0088, 0)], V @ T(0, .270, .0024), 48)
        t.caja("tinta_clara", (0, .2745, .0025), (.0014, .0090, .0002), 0, 1, V)
        t.placa("tinta_clara", .0140, .0230, .0002, .0025, V @ T(0, -.283, .0024), canto=.0001, seg=1, n=4)
        t.placa("vidrio_negro", .0116, .0206, .0003, .0016, V @ T(0, -.283, .0024), canto=.0001, seg=1, n=4)
        t.placa("tinta_clara", .0060, .0024, .0002, .0005, V @ T(0, -.2700, .0024), canto=.0001, seg=1, n=2)
        t.fin()
    else:
        t.fin()
        t, tp = Foto("celdas"), Foto("tapas")
        yb = -.050
        late(emisor("F_celda", "carga", .62, apagado=(.020, .115, .30), rug=.34, barniz=.35), zc + yb, .077)
        a, z = banco(t, C @ F @ T(0, yb, .142), 2, 8, .186, .0735, .126, tapas=tp)
        for o in (tp.fin(), ):
            for ob in o.objects:
                if ob.name.startswith("tapas"):
                    ob["menos"] = "carga"
        for y in (yb - .316, yb + .316):                               # barras de sujeción, bandeja y largueros
            t.caja("aluminio_x", (0, y, .112), (W - .024, .010, .064), .002, 2, C @ F)
        t.placa("gris_claro", W - .050, .040, .060, .004, C @ F @ T(0, yb - .350, .080), canto=.002)
        for x in (-.12, 0, .12):
            torx(t, C @ F @ Vector((x, yb - .350, .140)), (0, -1, 0), .0050)
        for sx in (-1, 1):
            t.caja("aluminio", (sx * .2045, yb, .1460), (.012, .626, .004), .001, 2, C @ F)
        # Tarjeta de control (BMS) arriba, con disipador, fusible, relé y mazos.
        K = C @ F @ T(0, .358, .118)
        t.placa("verde", .400, .112, .0020, .003, K, canto=.0004, seg=2)
        for i in range(13):
            t.caja("disipador", (-.150 + i * .0075, .010, .012), (.0022, .070, .022), .0005, 1, K)
        t.caja("disipador", (-.105, .010, .004), (.100, .074, .004), .0008, 2, K)
        t.placa("negro", .040, .052, .026, .003, K @ T(.010, .012, .002), canto=.0015)
        t.torno("niquel", [(.012, 0), (.012, .040), (.0112, .041), (.0001, .041)], K @ T(.066, .034, .012) @ hacia((0, -1, 0)), 32)
        for y in (-.012, .036):
            t.torno("laton", [(.0135, -.004), (.0138, .0), (.0138, .006), (.0130, .007), (.0001, .007)], K @ T(.066, y, .012) @ hacia((0, -1, 0)), 32)
        for i in range(9):
            t.placa("negro", .008, .006 + .004 * (i % 3), .0030, .0008, K @ T(.098 + .011 * (i % 6), .030 - .022 * (i // 6), .002), canto=.0004, seg=1, n=2)
        for i in range(6):
            t.torno("aluminio", [(.0045, .002), (.0045, .014), (.0040, .0146), (.0001, .0146)], K @ T(.102 + i * .0125, -.010, 0), 24)
        t.placa("blanco_mate", .090, .010, .009, .0015, K @ T(.130, -.040, .002), canto=.0008)
        cz = lambda x, y, z: C @ F @ Vector((x, y, z))
        n0, u = Vector((0, -.008, 0)), .160
        t.cable("naranja", [a, a + n0 * 1.2, cz(0, yb - .2695, u + .004), cz(0, .285, u + .004), cz(-.075, .300, u), cz(-.105, .326, .134)], .0060, codo=.016)
        t.cable("negro", [z, z + n0 * 1.2, cz(.2045, yb - .2695, u + .002), cz(.2045, .288, u + .002), cz(.066, .300, u), cz(.066, .336, .134)], .0060, codo=.016)
        for i in range(8):                                             # mazo de medida: hilos finos hacia la tarjeta
            x, m = .100 + i * .0085, -.2085 + .0024 * i
            t.cable("rojo" if i == 0 else "gris_claro" if i % 2 else "blanco_mate", [cz(x, .316, .130), cz(x, .302 - .001 * i, .152), cz(m, .296 - .002 * i, .152), cz(m, .235 - .072 * i, .150)], .0010, codo=.010, lados=8)
        t.fin()
    q = ventana["w"] / 2
    esq = [(-q, ventana["a"]), (q, ventana["a"]), (q, ventana["b"]), (-q, ventana["b"])]
    return dict(nombre="Batería de pared", brillo=.5 if abierta else .06, apoyo="suelo", medidas=[475, 900, 228], muro=.0004,
                marco=[(sx * W/2, y, z) for sx in (-1, 1) for y in (0, -D) for z in (0, zc + H/2)] + [(xs + .037, -.06, zc - .24)],
                catalogo=dict(type="battery", family=["PowerGem", "16K0-LV"], category=["Batería residencial LiFePO4", "Batería de litio LiFePO4", "Batería de litio de baja tensión"]),
                zonas=dict(carga=[(x, -.144, z) for x, z in esq],
                           ventana=[(x, -.198, zc - .0125 + y) for x, y in kit.poligono_redondeado(.372, .720, .026, 8)]),
                anclas=dict(luz=(0, -D - .003, zc), pantalla=(0, -D - .003, zc + .24), inversor=(b[0] + b[1]) / 2, comunicacion=X(-.112, zc - .244) @ Vector((0, 0, .004)), interruptor=X(-.112, zc - .292) @ Vector((0, 0, .02)), celdas=(0, -.150, zc - .050)))


AW, AH, AD = .482, .165, .455                                          # módulo de rack de 5 kWh


def modulo_rack(t, X, luz, nivel=True, tapa=True, mat="grafito"):
    """Módulo de 51,2 V: frente de chapa con orejas, asas, bornes de potencia, interruptor, indicador de carga y puertos."""
    F = X @ FRENTE
    y = lambda z: T(0, 0, z)
    b = AH - .003
    if tapa:
        t.placa(mat, AW - .044, b, AD - .012, .003, X @ T(0, 0, 0) @ FRENTE @ T(0, 0, -(AD - .012)), canto=.0010)
    t.placa(mat, AW, b, .0040, .004, F, canto=.0010)
    # Franja clara con indicador.
    t.placa("blanco", AW - .150, .050, .0030, .005, F @ T(.0, .036, .0038), canto=.0014)
    t.placa("vidrio_negro", .120, .024, .0014, .006, F @ T(.092, .036, .0068), canto=.0008, seg=3)
    if nivel:
        for i in range(6):
            t.placa(luz, .0110, .0090, .0004, .0016, F @ T(.052 + i * .0160, .036, .0081), canto=.0001, seg=1, n=4)
    t.torno("aluminio_x", [(.0095, 0), (.0095, .0012), (.0085, .0018), (.0001, .0016)], F @ T(-.134, .036, .0068), 40)
    t.arandela("tinta_clara", .0048, .0003, F @ T(-.134, .036, .0086), 32, 6)
    for i in range(20):                                                # respiración
        t.placa("hueco", .0036, .030, .0003, .0017, F @ T(-.036 + i * .0095, -.036, .0040), canto=.0001, seg=1, n=3)
    # Bornes de potencia, dos por polo, y puertos.
    P = {}
    for j, m in enumerate(("naranja", "negro")):
        for k in range(2):
            Z = F @ T(-.176 + j * .052 + k * .024, -.036, .0040)
            t.torno("plastico", [(.0105, 0), (.0108, .0006), (.0108, .0040), (.0090, .0048), (.0090, .0064)], Z, 40)
            t.torno(m, [(.0094, .0060), (.0099, .0066), (.0099, .0150), (.0090, .0165), (.0050, .0168), (.0048, .0120), (.0001, .0120)], Z, 48)
            P[j, k] = Z @ Vector((0, 0, .0165))
    for i in range(3):
        rj45(t, F @ T(-.090 + i * .0185 - .0, .0360 - .0005, .0068))
    t.placa("negro", .034, .052, .0030, .003, F @ T(.186, -.032, .0040), canto=.0010)
    t.placa("gris_claro", .026, .042, .010, .002, F @ T(.186, -.032, .0068), canto=.0012)
    t.placa("negro", .010, .018, .0110, .002, F @ T(.186, -.026, .0160), canto=.0015)
    for s in (-1, 1):                                                  # asas de aluminio y tornillos de rack
        x = s * (AW/2 - .0135)
        t.cable("aluminio", [F @ Vector((x, -.046, .003)), F @ Vector((x, -.046, .034)), F @ Vector((x, .046, .034)), F @ Vector((x, .046, .003))], .0050, codo=.012, lados=20, paso=.004)
        for q in (-.064, .064):
            torx(t, F @ Vector((x, q, .0040)), (0, -1, 0), .0052)
    return P


def rack(n=4, abierta=False, alto=4):
    """Armario abierto para `n` módulos: zócalo, dos costados y techo, con los puentes de potencia entre módulos."""
    t = Foto("rack")
    luz = emisor("F_luz", "luz", 4.0, apagado=(.115, .12, .13), rug=.3)
    W, D, z0 = AW + .044, AD + .040, .085
    g = lambda i: z0 + AH * (i + .5)
    H = z0 + n * AH + .040
    for sx in (-1, 1):
        for y in (-.060, -D + .040):                                   # ruedas con freno
            t.torno("goma", [(.026, -.012), (.029, -.010), (.029, .010), (.026, .012), (.0001, .0121)], T(sx * (W/2 - .060), y, .029) @ hacia((1, 0, 0)), 40)
            t.torno("zincado", [(.012, -.0135), (.012, .0135), (.0001, .0136)], T(sx * (W/2 - .060), y, .029) @ hacia((1, 0, 0)), 28)
            t.caja("zincado", (sx * (W/2 - .060), y + .004, .052), (.036, .044, .0060), .002, 2)
            for q in (-1, 1):
                t.caja("zincado", (sx * (W/2 - .060) + q * .0155, y + .002, .040), (.0026, .034, .026), .001, 1)
    t.placa("grafito", W, D, .024, .010, T(0, -D/2, .056), canto=.004)
    t.placa("blanco", W, D, .030, .012, T(0, -D/2, H - .030), canto=.009, seg=8)
    for sx in (-1, 1):
        t.caja("grafito", (sx * (W/2 - .008), -D/2 + .006, (z0 + H - .030) / 2), (.012, D - .030, H - .030 - z0 + .014), .002, 2)
        for i in range(n):                                             # ranuras del costado
            for k in range(8):
                t.placa("hueco", .0060, .070, .0003, .0028, T(sx * (W/2 - .0019), -.110 - k * .036, g(i)) @ Matrix.Rotation(sx * math.pi / 2, 4, "Z") @ FRENTE, canto=.0001, seg=1, n=4)
    t.caja("negro", (0, -.010, (z0 + H - .030) / 2), (W - .020, .003, H - .030 - z0 + .012), 0)
    t.caja("negro", (0, -D + .030, H - .036), (W - .020, .004, .016), .0008, 1)
    yf = -D + .024
    P = {}
    sale = .275 if abierta else 0
    for i in range(n):
        ab = abierta and i == n - 1
        X = T(0, yf - (sale if ab else 0), g(i))
        P[i] = modulo_rack(t, X, luz, tapa=not ab)
    luz2 = emisor("F_celda", "carga", .62, apagado=(.020, .115, .30), rug=.34, barniz=.35)
    if abierta:                                                        # el de arriba sale como un cajón, sin tapa: se ven sus 16 celdas
        X = T(0, yf - sale, g(n - 1))
        b, w, l = AH - .003, AW - .044, AD - .012
        t.caja("grafito", (0, l/2, -b/2 + .001), (w, l, .002), .0004, 1, X)
        for sx in (-1, 1):
            t.caja("grafito", (sx * (w/2 - .001), l/2, -.014), (.002, l, b - .030), .0005, 1, X)
            t.caja("aluminio", (sx * (w/2 + .008), l/2 + .06, -.030), (.010, l, .036), .001, 1, X)
        t.caja("grafito", (0, l - .001, -.014), (w, .002, b - .030), .0005, 1, X)
        t2, tp = Foto("celdas"), Foto("tapas")
        cw, cd = .052, .148
        Pn = []
        for c in range(2):
            for k in range(8):
                x, yy = (k - 3.5) * (cw + .0012), .150 + c * (cd + .010)
                C = X @ T(x, yy, .046)
                pol = 1 if (k + c) % 2 else -1
                R_ = C @ Matrix.Rotation(math.pi / 2, 4, "Z")
                celda(t2, R_, cd, cw, .118, pol, tp)
                q = cd/2 - .031
                Pn.append((x, yy, pol, q))
        for c in range(2):
            for k in range(7):
                x, yy, pol, q = Pn[c * 8 + k]
                s = -1 if k % 2 == c else 1
                pletina(t2, (x, yy + s * q), (x + cw + .0012, yy + s * q), X @ T(0, 0, .046), .016)
        a, b_ = Pn[7], Pn[15]
        pletina(t2, (a[0], a[1] + a[3]), (b_[0], b_[1] - b_[3]), X @ T(0, 0, .046), .016)
        K = X @ T(0, .038, .044)
        t2.placa("verde", w - .030, .060, .002, .003, K, canto=.0003, seg=1)
        for i in range(12):
            t2.caja("disipador", (-.150 + i * .0075, 0, .010), (.0022, .046, .018), .0004, 1, K)
        for i in range(8):
            t2.placa("negro", .009, .007 + .004 * (i % 3), .003, .0008, K @ T(-.030 + i * .016, .012 - .020 * (i % 2), .002), canto=.0004, seg=1, n=2)
        t2.placa("blanco_mate", .080, .010, .009, .0015, K @ T(.130, .016, .002), canto=.0008)
        t2.fin()
        for o in tp.fin().objects:
            if o.name.startswith("tapas"):
                o["menos"] = "carga"
    for i in range(n - 1):                                             # puentes entre módulos
        if abierta and i == n - 2:
            continue
        for j, m in enumerate(("naranja", "goma")):
            a, b = P[i][j, 1], P[i + 1][j, 0]
            u = Vector((0, -.030, 0))
            t.cable(m, [a + Vector((0, .006, 0)), a + u * .8, a + u + Vector((-.004, 0, .030)), b + u + Vector((.004, 0, -.030)), b + u * .8, b + Vector((0, .006, 0))], .0052, codo=.018, lados=18, paso=.004)
    # Salida hacia el inversor, por arriba y por detrás del frente.
    t.fin()
    f = lambda i: [(-.215, yf, g(i) - AH/2 + .008), (.215, yf, g(i) - AH/2 + .008), (.215, yf, g(i) + AH/2 - .008), (-.215, yf, g(i) + AH/2 - .008)]
    Ha = z0 + alto * AH + .040
    zonas = {f"modulo{i + 1}": f(i) for i in range(n)}
    zonas["carga"] = [f(0)[0], f(0)[1], f(n - 1)[2], f(n - 1)[3]]
    if abierta:
        X = T(0, yf - sale, g(n - 1) + .048)
        zonas = dict(carga=[X @ Vector(q) for q in ((-.215, .070, 0), (.215, .070, 0), (.215, .390, 0), (-.215, .390, 0))])
    an = dict(luz=(.092, yf - .010, g(n - 1) + .036), inversor=(P[n - 1][0, 0] + P[n - 1][1, 1]) / 2, comunicacion=(-.072, yf - .010, g(n - 1) + .036), interruptor=(.186, yf - .020, g(0) - .032), **{f"modulo{i + 1}": (.0, yf - .008, g(i) + .036) for i in range(n)})
    return dict(nombre="Baterías apilables", medidas=[round(W * 1000), round(H * 1000), round(D * 1000)], brillo=.5 if abierta else .12,
                **({} if abierta else dict(marco=[(sx * W/2, y, z) for sx in (-1, 1) for y in (0, -D - .030) for z in (0, Ha)])),
                catalogo=dict(type="battery", family=["Hi"], category=["Batería LFP residencial 51.2 V", "Batería LFP residencial y comercial"]), zonas=zonas, anclas=an)


PIEZAS = {**{f"bateria-apilable-{n}": (lambda n=n: rack(n)) for n in (1, 2, 3, 4)}, "bateria-apilable-abierta": lambda: rack(4, True), "bateria-pared": pared, "bateria-pared-abierta": lambda: pared(True)}
