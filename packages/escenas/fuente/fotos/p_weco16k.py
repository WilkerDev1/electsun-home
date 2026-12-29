"""WeCo 16K0-LV, a medida: 480 x 262 x 1000 mm con ruedas, medida sobre el plano de la ficha (1,49 mm por punto) y, atrás, sobre el del manual
V2.1. Donde los dos planos no coinciden (logotipo y tapa del costado), manda la ficha. x = derecha, z = altura desde el suelo, d = distancia al
dorso (y = -d). Lo que acaba en `_sin_confirmar` solo sale en el manual: nadie lo ha comprobado en un equipo.

Cada pieza es un objeto con nombre; el logotipo y las letras van aparte y se pueden quitar."""
import math

import bmesh
import bpy
import kit
import p_xts as X2
import p_baterias as PB
import w16_dibujos as DB
from p_xts import poligonos
from taller import *  # noqa: F403
from xts_dibujos import LOGO

F = FRENTE
W, D, H = .480, .262, 1.000
ZF0, ZF1 = .0846, .9628                                                # frente: juntas con el zócalo y con la tapa
DF, ZC, ZR = .2380, .9790, .0589                                       # donde acaba la vuelta blanca del costado, por debajo de la tapa y del faldón
DN, ZN = .0808, .7826                                                  # esquina recortada de atrás: fondo y suelo
XC, G = .2394, .0020                                                   # cara y grueso de los costados
ASA, ASAZ = (.0490, .1890), (.5785, .5940, .6185)                      # asa: de atrás adelante; abajo, quiebro y arriba
TORN = [(s * .2243, z) for s in (-1, 1) for z in (.9472, .1002)] + [(x, z) for x in (-.0718, .0790) for z in (.9508, .0968)] + [(s * .2281, z) for s in (-1, 1) for z in (.7760, .6060, .4362, .2667)]
TAPA = [(d, z) for d in (.2116, .1058) for z in (.9604, .9104, .8297, .7640)] + [(.1587, z) for z in (.9604, .7640)]      # tornillos de la tapa del costado
LUZ, LOGO_X, LOGO_Z = (-.1151, .8805), .0004, .8015
PRENSAS = (.9340, .8918, .8494, .8076)                                 # de arriba abajo; x = .2159
PERFIL = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))      # (y, z) del dibujo de lado; +Z local va hacia +x
SC = "_sin_confirmar"
assert len(TORN) == 16 and len(TAPA) == 10


def mas():
    return dict(chapa_b=liso("W16_blanco", (.775, .800, .850), .36, piel=.03, escala=900, barniz=.12, brillo_barniz=.22),
                chapa=liso("W16_chapa", (.0125, .0130, .0148), .26, piel=.02, escala=900, barniz=.35, brillo_barniz=.13),
                hueco=liso("W16_hueco", (.0045, .0045, .005), .7),
                tinta=liso("W16_tinta", (.0085, .0088, .0095), .42),
                logo=liso("W16_logo", (.215, .222, .235), .45),
                tornillo=liso("W16_tornillo", (.30, .31, .33), .42, .55),
                hexagono=liso("W16_hexagono", (.060, .062, .068), .5),
                cromo=liso("W16_cromo", (.74, .75, .77), .20, 1.0),
                visor=liso("W16_visor", (.0045, .0048, .0055), .22, barniz=.6, brillo_barniz=.08),
                mate=liso("W16_plastico", (.036, .0365, .039), .46, piel=.08, escala=900),
                rueda=liso("W16_rueda", (.020, .0203, .0215), .50),
                prensa=liso("W16_prensa", (.62, .61, .59), .26, 1.0))


def taller():
    t = Foto("w16")
    t.m.update(mas())
    return t


def junta(nombre, origen=(0, 0, 0)):
    return X2.junta_en_uno(nombre, origen, de="w16")


def plana(t, mat, contornos, grosor, X):
    """Chapa o tinta con huecos: contornos cerrados en XY local, de z = 0 a z = grosor. El primero es el de fuera; vale con varios seguidos."""
    cu = bpy.data.curves.new("plana", "CURVE")
    cu.dimensions, cu.fill_mode, cu.resolution_u, cu.extrude = "2D", "BOTH", 1, grosor / 2
    for c in contornos:
        sp = cu.splines.new("POLY")
        sp.points.add(len(c) - 1)
        sp.points.foreach_set("co", [v for x, y in c for v in (x, y, 0, 1)])
        sp.use_cyclic_u = True
    cu.materials.append(t._mat(mat))
    o = bpy.data.objects.new("plana", cu)
    t.col.objects.link(o)
    o.matrix_world = X @ T(0, 0, grosor / 2)
    return o


def corta(t, o, c, d):
    """Resta una caja (centro y tamaño) y deja las normales limpias."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bm.transform(T(*c) @ Matrix.Diagonal((*d, 1)))
    kit.grabar(o, kit.objeto("cortador", bm, None, t.col, suave=False))
    return limpia(o)


def limpia(o):
    o.data.set_sharp_from_angle(angle=math.radians(33))
    w = o.modifiers.new("Normales", "WEIGHTED_NORMAL")
    w.mode, w.weight, w.keep_sharp = "FACE_AREA", 60, True
    return o


def arco(cy, cz, r, a0, a1, n):
    return [(cy + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def lado(d, z, s=1, x=XC):
    """Marco sobre un costado, +Z hacia fuera; s = -1 es el izquierdo. X local va hacia atrás en el derecho y hacia delante en el izquierdo."""
    return T(s * x, -d, z) @ Matrix.Rotation(s * math.pi / 2, 4, "Z") @ F


def atras(x, z, d=DN):
    """Marco que mira hacia atrás; X local va hacia la izquierda del equipo."""
    return T(x, -d, z) @ Matrix.Rotation(math.pi, 4, "Z") @ F


def frontal(x, z, sale=0.0):
    return T(x, -D - sale, z) @ F


def rot(t, n, alto, X):
    im = imagen(f"w16-{n}.png")
    h = alto * im.size[1] / 60 * 1.32
    t.calco(calcomania(f"W16_r_{n}", f"w16-{n}.png", .5), h * im.size[0] / im.size[1], h, X @ T(0, 0, .0003))


def hexa(r, a0=90):
    return [(r * math.cos(math.radians(a0 + 60 * i)), r * math.sin(math.radians(a0 + 60 * i))) for i in range(6)]


# ---------------------------------------------------------------- caja
def frente():
    """Chapa blanca que envuelve los cantos, con la ranura vaciada."""
    t = taller()
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bm.transform(Matrix.Diagonal((W, D - DF, ZF1 - ZF0, 1)))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=.0012, segments=3, profile=.5, affect="EDGES")
    bm.transform(T(0, -(D + DF) / 2, (ZF0 + ZF1) / 2))
    o = kit.objeto("w16_frente", bm, t._mat("chapa_b"), t.col)
    b = bmesh.new()
    p = [b.verts.new((x, y, 0)) for x, y in kit.poligono_redondeado(.1112, .0160, .00799, 14)]
    f = b.faces.new(p)
    for v in bmesh.ops.extrude_face_region(b, geom=[f])["geom"]:
        if isinstance(v, bmesh.types.BMVert):
            v.co.z += .0100
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.transform(frontal(*LUZ) @ T(0, 0, -.0014))
    kit.grabar(o, kit.objeto("cortador", b, None, t.col, suave=False))
    limpia(o)
    junta("frente")
    t = taller()
    t.placa("visor", .1108, .0156, .0010, .0077, frontal(*LUZ, -.0014), canto=.0003, seg=2, n=14)
    t.fin()
    junta("ranura_luz")
    t = taller()
    t.placa(emisor("F_luz", "luz", 1.05, apagado=(.022, .024, .027), rug=.6), .0814, .0026, .0003, .0010, frontal(*LUZ, -.0004), canto=.0001, seg=1, n=5)
    t.fin()
    junta("luz_estado")


def tornillos():
    t = taller()
    for x, z in TORN:
        P = frontal(x, z)
        t.torno("hueco", [(.0053, .0001), (.0001, .0001)], P, 32)
        t.torno("tornillo", [(.0050, .0001), (.0050, .0005), (.0047, .0007), (.0021, .0007), (.0020, .0003), (.0001, .0003)], P, 32)
        t.torno("hexagono", [(.0018, .0004), (.0001, .0004)], P, 6)
    t.fin()
    junta("tornillos_frente")


def rotulos():
    t = taller()
    poligonos(t, "logo", [[(x * .0886, y * .0174) for x, y in p] for p in LOGO], frontal(LOGO_X, LOGO_Z), .0002)
    junta("logo_weco")
    for n, L in (("letras_16k0", DB.LETRAS_16K0), ("letras_battery", DB.LETRAS_BATTERY)):
        t = taller()
        plana(t, "tinta", L, .0002, T(0, -D, 0) @ F)
        junta(n)


def tapa():
    """Tapa de arriba: baja en curva de 40 mm hasta la junta y abraza el costado por dentro con un redondeo menor."""
    t = taller()
    z = ZF1 + .0012
    q = [(-.0025, H)] + arco(-.2220, z, .0400, 115.8, 180, 16) + [(-DF, z)] + arco(-.2270, .9680, .0110, 180, 90, 8) + [(-.0025, ZC)]
    t.prisma("chapa_b", q, W, T(-W/2, 0, 0) @ PERFIL, .0008, 2)
    t.fin(28)
    junta("tapa_superior")


def zocalo():
    """Faldón: labio curvo delante y alas a los lados; por debajo queda hueco para las ruedas."""
    t = taller()
    z = ZF0 - .0012
    q = [(0, z), (0, ZR), (-.2216, ZR)] + arco(-.2180, z, .0440, 230.2, 180, 14)
    t.prisma("chapa_b", q, W, T(-W/2, 0, 0) @ PERFIL, .0008, 2)
    t.fin(28)
    o = next(x for x in t.col.all_objects if x.get("de") is None and x.name.startswith("w16_W16_blanco"))
    corta(t, o, (0, -.1080, .0300), (W - .042, .2600, .0980))
    junta("zocalo")


def cuerpo(abierta=False):
    """Costados oscuros con la esquina de atrás recortada, el asa y la ventana de los bornes; fondo, dorso y nicho. `abierta`: sin el fondo negro
    que hay detrás del frente."""
    t = taller()
    a, b, (z0, zm, z1) = *ASA, ASAZ
    fuera = [(0, ZF0), (-DF + .0004, ZF0)] + arco(-.2272, .9678, .0104, 180, 90, 8) + [(-DN, ZC - .0004), (-DN, ZN), (0, ZN)]
    asa = [(-b, z0), (-a, z0), (-a, z1), (-b, z1)]
    ventana = [(-.2040, .7840), (-.1140, .7840), (-.1140, .9550), (-.2040, .9550)]
    plana(t, "chapa", [fuera, asa, ventana], G, T(XC - G, 0, 0) @ PERFIL)
    plana(t, "chapa", [fuera, asa], G, T(-XC, 0, 0) @ PERFIL)
    x = XC * 2 - .0010
    t.caja("chapa", (0, -.0008, (ZF0 + ZN) / 2), (x, .0016, ZN - ZF0), .0004, 1)                # dorso
    t.caja("chapa", (0, -DN / 2, ZN - .0008), (x, DN, .0016), .0004, 1)                         # suelo del nicho
    t.caja("chapa", (0, -DN - .0008, (ZN + ZC) / 2), (x, .0016, ZC - ZN), .0002, 1)             # pared del nicho
    t.caja("chapa", (0, -DF / 2, .0800), (x, DF, .0016), .0004, 1)                              # fondo
    t.caja("hueco", (0, -.2480, ZF1 + .0006), (W - .0040, .0190, .0050), 0, 1)                  # sombra de las dos juntas
    t.caja("hueco", (0, -.2480, ZF0 - .0006), (W - .0040, .0190, .0050), 0, 1)
    if not abierta:
        t.caja("hueco", (0, -DF, (ZF0 + ZF1) / 2), (W - .0030, .0060, ZF1 - ZF0), 0, 1)
    for x in (-.190, .190):                                            # donde se cuelga la tapa trasera
        t.caja("chapa", (x, .0026, ZN - .0080), (.0220, .0052, .0155), .0008, 2)
    t.fin()
    junta("caja")
    t = taller()
    for s in (-1, 1):                                                  # asa: nicho, y arriba la chapa retranqueada que se agarra
        hondo, c, g = .0450, (a + b) / 2, .0012
        P = lado(c, 0, s, XC - G)
        t.caja("hueco", (0, (z0 + z1) / 2, -hondo), (b - a + .004, z1 - z0 + .004, g), 0, 1, P)
        for q in (z0 - g/2, z1 + g/2):
            t.caja("hueco", (0, q, -hondo / 2), (b - a + .002, g, hondo), 0, 1, P)
        for q in (-1, 1):
            t.caja("hueco", (q * (b - a + g) / 2, (z0 + z1) / 2, -hondo / 2), (g, z1 - z0 + .002, hondo), 0, 1, P)
        t.caja("chapa", (0, (zm + z1) / 2, -.0170), (b - a, z1 - zm, .0020), .0005, 2, P)
    t.fin()
    junta("asas")


def tapa_lateral():
    """Tapa de los bornes de potencia, en el costado derecho: pestaña, paño resaltado y diez tornillos."""
    t = taller()
    P = lado(.1589, .8622)
    t.placa("chapa", .1318, .2248, .0030, .0060, P, canto=.0008, seg=3, n=6)
    t.placa("hueco", .0970, .1892, .0001, .0026, P @ T(0, -.0002, .0030), canto=.00005, seg=1, n=3)
    t.placa("chapa", .0940, .1862, .0030, .0020, P @ T(0, -.0002, .0030), canto=.0016, seg=3, n=3)
    for d, z in TAPA:
        S = lado(d, z) @ T(0, 0, .0030)
        t.torno("cromo", [(.0058, 0), (.0058, .0010), (.0040, .0011), (.0040, .0052), (.0036, .0057), (.0022, .0057), (.0021, .0030), (.0001, .0030)], S, 28)
        t.torno("hueco", [(.0021, .0032), (.0001, .0032)], S, 6)
    t.fin()
    junta("tapa_lateral")


def tapa_trasera():
    t = taller()
    z = H - .2165
    t.placa("chapa", W - .0012, H - z - .0006, .0022, .0020, atras(0, (H + z) / 2, .0022), canto=.0006, seg=2, n=4)
    for x in (-.190, .190):
        t.caja("chapa", (x, .0004, z - .0050), (.0145, .0014, .0130), .0003, 1)
    for x in (-.1925, .1925):
        t.torno("cromo", [(.0050, 0), (.0050, .0008), (.0036, .0022), (.0022, .0022), (.0020, .0010), (.0001, .0010)], atras(x, .9888, 0), 24)
    t.fin()
    junta("tapa_trasera")


def boton():
    t = taller()
    P = lado(.1570, .9175, -1)
    t.torno("cromo", [(.0144, 0), (.0144, .0012), (.0134, .0022), (.0084, .0024), (.0082, .0014)], P, 48)
    t.torno("cromo", [(.0080, .0008), (.0080, .0026), (.0072, .0032), (.0001, .0033)], P, 48)
    t.fin()
    junta("boton_encendido")


def rueda(nombre, x, dc):
    """Rueda con pie nivelador: a la izquierda del dibujo el pie, que se baja con su corona; detrás, la rueda en la horquilla. `dc`: eje del pie."""
    t = taller()
    P, dr = T(x, -dc, 0), .0352
    t.caja("mate", (x, -dc, .0775), (.0720, .0720, .0030), .0008, 2)
    for a in (-1, 1):
        for b in (-1, 1):
            t.torno("tornillo", [(.0050, 0), (.0050, .0024), (.0040, .0030), (.0001, .0030)], T(x + a * .0290, -dc + b * .0290, .0760) @ ABAJO, 6)
    t.torno("mate", [(.0300, .0762), (.0300, .0600), (.0240, .0560), (.0150, .0530), (.0150, .0430)], P, 48)
    t.torno("mate", [(.0150, .0445), (.0262, .0445), (.0274, .0455), (.0274, .0525), (.0262, .0535), (.0150, .0535)], P, 72, (18, .08, .0450, .0530))      # corona que sube y baja el pie
    t.torno("mate", [(.0001, .0425), (.0290, .0425), (.0302, .0415), (.0302, .0392), (.0330, .0389), (.0345, .0380), (.0350, .0364), (.0350, .0222), (.0344, .0203), (.0328, .0194), (.0280, .0192)], P, 72)
    t.torno("goma", [(.0282, .0192), (.0280, .0150), (.0268, .0136), (.0001, .0136)], P, 60)
    yr, r = -dc + dr, .0245
    for s in (-1, 1):                                                  # horquilla: placas a los lados de la rueda, que nacen del pie
        q = [(-dc + .0100, .0392), (-dc + .0100, .0205), (yr - .0060, .0140)] + arco(yr + .0008, .0245, .0120, -90, 0, 6) + arco(yr + .0068, .0385, .0060, 0, 90, 5) + [(yr - .0150, .0445), (yr - .0190, .0392)]
        t.prisma("mate", q, .0105, T(x + (.0140 if s > 0 else -.0245), 0, 0) @ PERFIL, .0016, 3)
        t.prisma("mate", [(yr - .0150, .0400), (yr + .0060, .0400), (yr + .0010, .0760), (yr - .0150, .0760)], .0060, T(x + (.0150 if s > 0 else -.0210), 0, 0) @ PERFIL, .0010, 2)
        t.torno("mate", [(.0046, 0), (.0046, .0016), (.0038, .0024), (.0018, .0024), (.0017, .0010), (.0001, .0010)], T(x + s * .0243, yr, .0245) @ hacia((s, 0, 0)), 24)
    t.caja("mate", (x, yr - .0080, .0640), (.0460, .0150, .0240), .0020, 2)
    R = T(x, yr, r) @ hacia((1, 0, 0))
    t.torno("rueda", [(.0165, -.0122), (.0222, -.0122), (.0240, -.0106), (r, -.0080), (r, .0080), (.0240, .0106), (.0222, .0122), (.0165, .0122)], R, 56)
    t.torno("mate", [(.0001, -.0112), (.0168, -.0112), (.0168, .0112), (.0001, .0112)], R, 40)
    t.fin()
    junta(nombre)


def soportes():
    """Cuatro pestañas en zeta: atornilladas al dorso y, por fuera, a la pared."""
    t = taller()
    for s in (-1, 1):
        for z in (.7385, .1110):
            q = [(.2056, .0002), (.2355, .0002), (.2355, .0115), (.2862, .0115), (.2862, .0140), (.2330, .0140), (.2330, .0027), (.2056, .0027)]
            t.prisma("chapa", [(s * x, y) for x, y in q], .0290, T(0, 0, z - .0145), .0007, 2)
            for x, y, m, n in ((.2206, .0027, 1, "tornillo"), (.2712, .0115, -1, "cromo")):      # el de la batería, por detrás; el de la pared, por delante
                S = T(s * x, y, z) @ hacia((0, m, 0))
                t.torno(n, [(.0066, 0), (.0066, .0010), (.0058, .0012)], S, 32)
                t.torno(n, [(.0054, .0011), (.0054, .0046), (.0044, .0054), (.0001, .0056)], S, 6)
                for a in (0, math.pi / 2):
                    t.caja("hueco", (0, 0, .0056), (.0052, .0010, .0003), 0, 1, S @ Matrix.Rotation(a, 4, "Z"))
    t.fin()
    junta("soportes_pared")


# ---------------------------------------------------------------- nicho de atrás
def prensas():
    t = taller()
    for z in PRENSAS:
        P = atras(.2159, z)
        L = lambda p: t.loft("prensa", [[(x, y, h) for x, y in hexa(r)] for h, r in p], P, duro=True)
        L([(0, .0166), (.0008, .0177), (.0072, .0177), (.0080, .0168)])
        t.torno("prensa", [(.0150, .0078), (.0150, .0102)], P, 40)
        L([(.0100, .0168), (.0108, .0177), (.0180, .0177), (.0188, .0166)])
        t.torno("prensa", [(.0140, .0184), (.0140, .0206), (.0128, .0246), (.0104, .0276), (.0078, .0284), (.0066, .0280)], P, 48)
        t.torno("goma", [(.0068, .0280), (.0060, .0262), (.0001, .0258)], P, 32)
    t.fin()
    junta("prensas_potencia")


def wifi():
    """Módulo Wi-Fi en su caja y, aparte, la antena, que asoma por el costado izquierdo."""
    t = taller()
    x, z = -.1979, .9521
    t.placa("mate", .0820, .0488, .0254, .0040, atras(x, z), canto=.0030, seg=4)
    t.placa("visor", .0165, .0330, .0006, .0015, atras(x + .0040, z, DN - .0254), canto=.0002, seg=1)
    for q in (-.0098, 0, .0098):
        t.torno("tinta_clara", [(.0012, 0), (.0012, .0002), (.0001, .0002)], atras(x + .0040, z + q, DN - .0260), 16)
    P = T(-.1569, -.0690, z) @ hacia((1, 0, 0))
    t.torno("mate", [(.0110, 0), (.0110, .0030), (.0094, .0034), (.0094, .0130), (.0080, .0140), (.0078, .0420), (.0066, .0460), (.0034, .0465), (.0032, .0540), (.0001, .0541)], P, 48, (16, .06, .0036, .0128))
    t.fin()
    junta("modulo_wifi", (-.1979, -DN, .9521))
    t = taller()
    y, zc = -.0700, .9506
    t.torno("cromo", [(.0040, -.0020), (.0040, .0020)], T(-.2389, y, zc) @ hacia((-1, 0, 0)), 24)
    t.torno("mate", [(.0050, 0), (.0056, .0006), (.0056, .0066), (.0044, .0074), (.0044, .0200), (.0001, .0201)], T(-.2400, y, zc) @ hacia((-1, 0, 0)), 40, (14, .06, .0008, .0064))
    n = 28
    an = [[(-.2622 - (z0 - .957) * .012 + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), z0) for i in range(n)]
          for z0, r in ((.9572, .0034), (.9562, .0050), (.9440, .0052), (.9420, .0050), (.8790, .0043), (.8784, .0048), (.8712, .0046), (.8688, .0030))]
    t.loft("mate", an)
    t.fin()
    junta("antena", (-.2389, y, zc))


PUERTOS = {"link-a": (-.2062, .8733), "can": (-.1741, .8463), "link-b": (-.2062, .8228), "operator": (-.1741, .8062)}


def conexiones():
    """Lo que solo enseña el manual: puertos, tierra, válvula, tapa del fusible, polaridades y bornes detrás de la tapa del costado."""
    t = taller()
    for x, z in PUERTOS.values():
        P = atras(x, z)
        t.loft("mate", [[(a, b, h) for a, b in hexa(r, 75)] for h, r in ((0, .0118), (.0006, .0124), (.0036, .0124), (.0042, .0116))], P, duro=True)
        t.torno("mate", [(.0100, .0040), (.0100, .0092), (.0094, .0098), (.0080, .0098), (.0080, .0066)], P, 40)
        t.torno("hueco", [(.0082, .0068), (.0001, .0068)], P, 32)
        t.caja("mate", (0, 0, .0072), (.0122, .0092, .0014), .0003, 1, P)
        t.caja("hueco", (0, .0004, .0080), (.0104, .0066, .0004), 0, 1, P)
        t.caja("laton", (0, -.0022, .0083), (.0078, .0018, .0003), 0, 1, P)
    t.fin()
    junta("puertos_comunicacion" + SC)
    t = taller()
    t.torno("tornillo", [(.0070, 0), (.0070, .0012), (.0050, .0014)], atras(-.2228, .7941), 32)
    t.torno("tornillo", [(.0052, .0012), (.0052, .0046), (.0044, .0052), (.0001, .0054)], atras(-.2228, .7941), 6)
    t.fin()
    junta("borne_tierra" + SC)
    t = taller()
    t.torno("mate", [(.0252, 0), (.0252, .0030), (.0240, .0040), (.0205, .0042), (.0200, .0034), (.0001, .0034)], atras(-.1689, .9000), 56)
    t.fin()
    junta("valvula_alivio" + SC)
    t = taller()
    P = atras(-.0479, .8760)
    t.placa("chapa", .1240, .0786, .0040, .0030, P, canto=.0010, seg=3)
    for x in (-.0550, 0, .0550):
        for y in (-.0317, .0317):
            t.torno("tornillo", [(.0042, .0040), (.0042, .0052), (.0032, .0064), (.0001, .0066)], P @ T(x, y, 0), 6)
    t.fin()
    junta("tapa_fusible" + SC)
    t = taller()
    for i, z in enumerate(PRENSAS):
        rot(t, ("mas", "menos")[i % 2], .0060, atras(.1838, z))
    for n, (x, z) in PUERTOS.items():
        rot(t, n, .0034, atras(x, z + .0162))
    t.calco(calcomania("W16_r_tierra", "w16-tierra.png", .5), .0105, .0105, atras(-.2228, .8073) @ T(0, 0, .0003))
    rot(t, "start", .0056, lado(.1570, .9420, -1))
    t.fin()
    junta("rotulos_conexiones" + SC)
    t = taller()
    P = lado(.1590, .8695, 1, XC - .0360)
    t.caja("chapa", (0, 0, 0), (.0940, .1750, .0020), .0004, 1, P)
    for i, (d, z) in enumerate(((.1814, .9275), (.1366, .8926), (.1814, .8436), (.1366, .8087))):
        S = lado(d, z, 1, XC - .0350)
        m = "plastico" if i % 2 else "naranja"
        t.placa(m, .0340, .0340, .0060, .0030, S, canto=.0010, seg=2, n=4)
        t.torno(m, [(.0130, .0058), (.0130, .0220), (.0118, .0230), (.0092, .0230), (.0092, .0120)], S, 40)
        t.torno("cobre", [(.0060, .0060), (.0060, .0190), (.0052, .0200), (.0001, .0200)], S, 28)
        for a in (-1, 1):
            for b in (-1, 1):
                t.torno("tornillo", [(.0026, .0060), (.0026, .0076), (.0001, .0080)], S @ T(a * .0128, b * .0128, 0), 6)
    t.fin()
    junta("bornes_potencia" + SC)


CW, CH, CD, CSEP, CZ, CY = .174, .072, .200, .0035, .4130, .2050            # celda de 314 Ah: frente, alto, fondo y junta; centro del banco y su cara


def interior():
    """Lo que se ve al volver translúcido el frente. La ficha da 51,2 V y 314 Ah: 16 celdas en serie, de la medida corriente para esa capacidad.
    Su colocación y la electrónica de arriba son ilustrativas: WeCo no publica el interior. No sirve para guiar a nadie."""
    X, alto = T(0, 0, CZ) @ F, 8 * (CH + CSEP)
    t, tp = Foto("celdas"), Foto("tapas")
    PB.late(emisor("F_celda", "carga", .62, apagado=(.020, .115, .30), rug=.34, barniz=.35), CZ, CH + CSEP)
    a, z = PB.banco(t, X @ T(0, 0, CY), 2, 8, CW, CH, CD, sep=CSEP, tapas=tp)
    for ob in tp.fin().objects:
        if ob.name.startswith("tapas"):
            ob["menos"] = "carga"
    t.placa("negro", W - .008, ZF1 - ZF0 - .004, .0020, .004, T(0, 0, (ZF0 + ZF1) / 2) @ F @ T(0, 0, DN + .004), canto=.0004, seg=1)
    for s in (-1, 1):                                                  # largueros que aprietan el banco por los lados y perfil de cada borde
        t.caja("aluminio_x", (s * .2010, 0, CY - .040), (.030, alto + .006, .080), .003, 2, X)
        for q in range(5):
            torx(t, X @ Vector((s * .2010, (q - 2) * .138, CY)), (0, -1, 0), .0044)
    for y in (-alto / 2 - .008, alto / 2 + .008):
        t.caja("aluminio_x", (0, y, CY - .040), (W - .020, .011, .080), .002, 2, X)
    K = T(0, 0, .8480) @ F @ T(0, 0, .1900)                           # electrónica: tapa clara, para que el logotipo y la luz se lean delante
    t.placa("verde", .430, .176, .0020, .003, K, canto=.0004, seg=2)
    t.placa("gris_claro", .300, .160, .0140, .006, K @ T(-.058, 0, .002), canto=.0015)
    for i in range(16):
        t.caja("aluminio", (-.178 + i * .016, .0665, .0175), (.0060, .0140, .0030), .0006, 1, K)
    for y in (.052, .006):
        t.placa("negro", .050, .038, .0220, .003, K @ T(.130, y, .002), canto=.0015)
        for q in (-.014, .014):
            t.torno("laton", [(.0070, 0), (.0070, .0040), (.0062, .0048), (.0001, .0048)], K @ T(.130 + q, y, .024), 6)
    for i in range(6):
        t.torno("aluminio", [(.0045, .002), (.0045, .014), (.0040, .0146), (.0001, .0146)], K @ T(.172 + (i % 2) * .0140, .060 - (i // 2) * .0140, 0), 24)
    t.placa("blanco_mate", .090, .012, .010, .0015, K @ T(.150, -.052, .002), canto=.0008)
    P = lambda x, y, z: X @ Vector((x, y, z))
    n0, u, sube = Vector((0, -.008, 0)), CY + .014, alto / 2
    t.cable("naranja", [a, a + n0 * 1.2, P(-.004, -sube + .034, u), P(-.004, sube + .030, u), P(.116, sube + .046, u), P(.116, .8480 - CZ - .010, u)], .0058, codo=.016)
    t.cable("negro", [z, z + n0 * 1.2, P(.1960, -sube + .034, u), P(.1960, sube + .034, u), P(.144, sube + .050, u), P(.144, .8480 - CZ - .010, u)], .0058, codo=.016)
    t.fin()


def bateria(estado="cerrada"):
    abierta = estado == "abierta"
    cuerpo(abierta), frente(), tapa(), zocalo(), tornillos(), rotulos(), tapa_lateral(), tapa_trasera(), boton(), soportes(), prensas(), wifi(), conexiones()
    for s, n in ((-1, "izquierda"), (1, "derecha")):
        rueda("rueda_delantera_" + n, s * .1722, .1900), rueda("rueda_trasera_" + n, s * .1722, .0460)
    if abierta:                                                        # mismo encuadre que la cerrada: se funden en `entrega.py`. Va al final: `junta` se lleva todo lo suelto
        interior()                                                     # y lo impreso en la chapa no le hace sombra
        for n in ("ranura_luz", "luz_estado", "logo_weco", "letras_16k0", "letras_battery", "tornillos_frente"):
            bpy.data.objects[n].visible_shadow = False
    for n in ("frente", "bornes_potencia" + SC) if abierta else ("tapa_trasera", "tapa_lateral") if estado != "cerrada" else ():
        bpy.data.objects.remove(bpy.data.objects[n])
    bpy.context.view_layer.update()
    a, z0, z1 = CW + CSEP * 1.5, CZ - 4 * (CH + CSEP), CZ + 4 * (CH + CSEP)
    d = dict(nombre="WeCo 16K0-LV", apoyo="suelo", medidas=[480, 1000, 262], muro=.0004, brillo=.02, catalogo=dict(type="battery", brand="WeCo"),
             variante=dict(marca="WeCo", series=["16K0-LV"], catalogoIds=["eq-bat-weco-16k0-lv"], catalogoIdsAproximados=[], generica="bateria-pared"),
             anclas=dict(luz=(LUZ[0], -D - .0005, LUZ[1]), inversor=(W/2, -.0520, sum(PRENSAS) / 4), comunicacion=(-W/2, -.0700, PUERTOS["can"][1])),
             zonas=dict(carga=[(x, -CY, z) for x, z in ((-a, z0), (a, z0), (a, z1), (-a, z1))],
                        ventana=[(x, -D, (ZF0 + ZF1) / 2 + y) for x, y in kit.poligono_redondeado(W - .010, ZF1 - ZF0 - .010, .010, 8)]))
    if estado == "conexiones":
        d["extra"] = {"atras": dict(az=152, el=16, dist=6.2), "detalle": dict(az=180, el=2, dist=9)}
        d["marcos"] = {"detalle": [(x, 0, z) for x in (-.27, .25) for z in (.77, 1.0)]}
    return d


PIEZAS = {"weco-bateria-16k": bateria, "weco-bateria-16k-abierta": lambda: bateria("abierta"), "weco-bateria-16k-conexiones": lambda: bateria("conexiones")}
