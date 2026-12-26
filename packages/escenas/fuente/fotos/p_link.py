"""Electsun Link: el aparato propio que lee el inversor. Pensado para fabricarse: caja de dos piezas en policarbonato de 124 x 92 x 34 mm
(alto de carril DIN), placa de 108 x 76 mm con ESP32, módem LTE, RS485 aislado, red, USB-C y SIM; borna enchufable de cinco polos,
antena SMA, cuatro tornillos por detrás y respiración por los costados y por arriba. Los puntos del sol de la marca son la luz de estado."""
import math

import bpy
import kit
from taller import *  # noqa: F403
import taller as TA

W, H, R = .124, .092, .0150
ZB, ZT, D = .0165, .0182, .0340                                        # base, junta de luz, frente de la tapa
F = FRENTE
BORNA, RED, USB, SMA = -.0370, -.0105, .0095, .0440                    # posiciones en x
aro = lambda e, w=W, h=H, r=R, n=18: kit.poligono_redondeado(w - 2*e, h - 2*e, max(r - e, .0008), n)


def _luz_puntos():
    m = bpy.data.materials.get("F_link_puntos")
    if m:
        return m
    m = emisor("F_link_puntos", "luz", 2.4, apagado=(.085, .11, .17), rug=.3)
    nt = m.node_tree
    p = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
    a, e = nt.nodes.new("ShaderNodeTexImage"), nt.nodes.new("ShaderNodeTexImage")
    a.image, a.extension, a.interpolation = imagen("link-puntos.png"), "CLIP", "Cubic"
    e.image, e.name, e.extension = imagen("link-en-linea.png"), "estado", "CLIP"
    nt.links.new(a.outputs[1], p.inputs["Alpha"])
    nt.links.new(e.outputs[0], p.inputs["Emission Color"])
    m["estados"] = 1
    return m


def mats():
    return dict(aro=emisor("F_link_aro", "luz", 1.5, apagado=(.30, .32, .36), rug=.3), tinta=(.0052, .0225, .098))


def tapa(t, C):
    m = mats()
    # Tapa blanca satinada: canto suave y rebaje para el vidrio.
    per = [(.0016, ZT + .0002), (.0002, ZT + .0006), (0, ZT + .0016), (.0002, D - .0070)]
    q = .0062
    per += [(.0002 + q * 1.05 * (1 - math.cos(a)), D - q + q * math.sin(a)) for a in [math.pi / 2 * i / 10 for i in range(1, 11)]]
    t.loft("blanco_liso", [[(x, y, z) for x, y in aro(e)] for e, z in per], C)
    # Vidrio marino con el logotipo; su contorno sigue el de la caja.
    gw, gh, gy = .1120, .0590, .0100
    V = C @ T(0, gy, D)
    t.placa("hueco", gw + .0010, gh + .0010, .0001, .0102, V, canto=.00005, seg=1, n=16)
    t.placa("marino", gw, gh, .0010, .0098, V, canto=.0008, seg=5, n=18)
    lw = .1000
    X = V @ T(.0005, 0, .00115)
    t.calco(calcomania("F_link_letras", "link-letras.png", .3, color=(.86, .88, .92)), lw, lw * 612 / 1464, X)
    t.calco(_luz_puntos(), lw, lw * 612 / 1464, X @ T(0, 0, .0001))
    # Faldón de conexiones: rótulos, botón de vincular y QR.
    y = -.0330
    Y = lambda x, dy=0, z=.0001: C @ T(x, y + dy, D + z)
    ink = lambda n, f: calcomania(n, f, .45, color=m["tinta"])
    t.calco(ink("F_link_bornes", "link-bornes.png"), .0270, .0054, Y(BORNA))
    t.calco(ink("F_link_red", "link-red.png"), .0140, .00433, Y(RED))
    t.calco(ink("F_link_usb", "link-usb.png"), .0098, .00425, Y(USB))
    for x, w in ((BORNA, .0254), (RED, .0130), (USB, .0086)):
        t.placa("marino", w, .0005, .0001, .0002, Y(x, -.0040, 0), canto=.00003, seg=1, n=2)
    B = Y(.0245, 0, 0)
    t.torno("hueco", [(.0053, .0001), (.0001, .0001)], B, 48)
    t.torno("aluminio_x", [(.0049, 0), (.0049, .0009), (.0045, .0013), (.0036, .0014), (.0030, .0011), (.0001, .0010)], B, 48)
    q_ = Y(.0432)
    t.calco(calcomania("F_link_qr", "link-qr.png", .4), .0165, .0165, q_, r=.0010)
    # Respiración en los costados de la tapa y sobre el canto de arriba.
    for i in range(9):
        t.placa("hueco", .0010, .0062, .0002, .0005, C @ T(W/2 - .00025, -.020 + i * .0050, .0228) @ Matrix.Rotation(math.pi / 2, 4, "Y") @ Matrix.Rotation(math.pi / 2, 4, "Z"), canto=.00005, seg=1, n=3)


def guia(t, C):
    """Guía de luz: marco de acrílico opalino con el aro que asoma por la junta y una espiga por cada punto del sol."""
    m = mats()
    t.loft(m["aro"], [[(x, y, z) for x, y in aro(e)] for e, z in ((.0030, ZB + .0001), (.0009, ZB + .0003), (.0009, ZT), (.0030, ZT + .0002))], C, (False, False))


def guia_suelta(t, C):
    o = liso("F_opalino", (.80, .83, .88), .28, barniz=.6)
    for a, b in (((0, .042), (.114, .0040)), ((0, -.042), (.114, .0040)), ((.0575, 0), (.0040, .084)), ((-.0575, 0), (.0040, .084))):
        t.placa(o, b[0], b[1], .0040, .0015, C @ T(a[0], a[1], 0), canto=.0008)
    t.placa(o, .0500, .0500, .0016, .0240, C @ T(-.0305, .0100, 0), canto=.0005, n=20)
    t.placa(o, .0420, .0040, .0016, .001, C @ T(.020, .0100, 0), canto=.0005)
    import json
    d = [(181.9, 14.9), (125, 23.6), (238.3, 26.5), (74.5, 50.9), (287.7, 56), (36.3, 94.3), (15.6, 148), (14.3, 205.5), (32.7, 260.1), (68.6, 305.2), (281.7, 310), (115.7, 341.3), (233, 344), (174.1, 352.7)]
    k = .1000 / 976
    lz = emisor("F_link_espiga", "luz", 1.6, apagado=(.55, .60, .68), rug=.25)
    for x, y in d:
        t.torno(lz, [(.00155, .0010), (.00155, .0062), (.0012, .0068), (.0001, .0069)], C @ T(.0005 + (x + 20 - 488) * k, .0100 - (y + 20 - 204) * k, 0), 20)


def base(t, C):
    per = [(.0060, 0), (.0024, .0004), (.0008, .0020), (.0004, .0040), (.0004, ZB - .0004), (.0010, ZB)]
    t.loft("grafito", [[(x, y, z) for x, y in aro(e)] for e, z in per], C)
    for i in range(9):
        t.placa("hueco", .0011, .0085, .0002, .0005, C @ T(W/2 - .00045, -.020 + i * .0050, .0098) @ Matrix.Rotation(math.pi / 2, 4, "Y") @ Matrix.Rotation(math.pi / 2, 4, "Z"), canto=.00005, seg=1, n=3)
    for i in range(12):
        t.placa("hueco", .0011, .0085, .0002, .0005, C @ T(-.048 + i * .0050, H/2 - .00045, .0098) @ Matrix.Rotation(-math.pi / 2, 4, "X"), canto=.00005, seg=1, n=3)


    for y in (-.034, .036):                                            # tornillos imperdibles del costado
        torx(t, C @ Vector((W/2 - .0008, y, .0098)), C.to_3x3() @ Vector((1, 0, 0)), .0020)


def base_abierta(t, C):
    """La base vista por dentro: bandeja con postes roscados, ranuras y huecos de los conectores."""
    g = .0022
    t.loft("grafito", [[(x, y, z) for x, y in aro(e)] for e, z in ((.0060, 0), (.0024, .0004), (.0008, .0020), (.0004, .0040), (.0004, ZB - .0004), (.0008, ZB), (g, ZB), (g + .0002, .0030), (g + .002, .0026))], C, (True, True))
    for sx in (-1, 1):
        for sy in (-1, 1):
            X = C @ T(sx * .0480, sy * .0320, .0026)
            t.torno("grafito", [(.0042, 0), (.0036, .0010), (.0034, .0086)], X, 28)
            t.torno("laton", [(.0034, .0086), (.0033, .0090), (.0018, .0090), (.0018, .0050)], X, 28)
    for i in range(9):
        t.placa("hueco", .0011, .0085, .0002, .0005, C @ T(W/2 - .00045, -.020 + i * .0050, .0098) @ Matrix.Rotation(math.pi / 2, 4, "Y") @ Matrix.Rotation(math.pi / 2, 4, "Z"), canto=.00005, seg=1, n=3)
    for i in range(14):
        t.placa("hueco", .0030, .0240, .0002, .0014, C @ T(-.0325 + i * .0050, .006, .0027), canto=.00005, seg=1, n=5)
    for x, w in ((BORNA, .0270), (RED, .0172), (USB, .0104)):
        t.caja("hueco", (x, -H/2 + .0016, .0118), (w, .0030, .0090), .0004, 1, C)


def clip(t, C):
    """Garra para carril DIN y orejas de pared."""
    t.placa("negro", .0460, .0560, .0032, .004, C @ T(0, 0, -.0036), canto=.0008)
    for s in (-1, 1):
        t.caja("negro", (0, s * .0205, -.0062), (.0460, .0060, .0060), .0010, 2, C)
    t.placa("negro", .0180, .0150, .0026, .003, C @ T(0, -.0350, -.0036), canto=.0008)


def carril(t, C, l=.170):
    pts = [(-.0175, 0), (-.0135, 0), (-.0125, .0010), (-.0125, .0065), (.0125, .0065), (.0125, .0010), (.0135, 0), (.0175, 0), (.0175, .0011), (.0140, .0011), (.0136, .0076), (-.0136, .0076), (-.0140, .0011), (-.0175, .0011)]
    t.prisma("zinc", pts, l, C @ T(-l/2, 0, -.0125) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))), .0002, 1)


def antena(t, C, dy=0.0, alto=.078):
    X = C @ T(SMA, H/2 - .0004 + dy, .0112) @ Matrix.Rotation(-math.pi / 2, 4, "X")
    if dy == 0:
        t.torno("laton", [(.0042, 0), (.0042, .0012), (.0032, .0014), (.0032, .0050)], X, 6)
    t.torno("laton", [(.0044, .0022), (.0047, .0026), (.0047, .0084), (.0044, .0088)], X, 6)
    t.torno("negro", [(.0050, .0088), (.0053, .0092), (.0053, .0170), (.0050, .0176)], X, 40)
    t.torno("negro", [(.0050, .0178), (.0054, .0184), (.0054, .0260), (.0050, .0300), (.0047, alto - .004), (.0040, alto - .001), (.0026, alto), (.0001, alto + .0002)], X, 48)
    t.torno("zincado", [(.0012, -.0056), (.0012, .0056)], X @ T(0, 0, .0220) @ Matrix.Rotation(math.pi / 2, 4, "Y"), 20)
    return X @ Vector((0, 0, alto * .75))


def borna(t, C, dy=0.0, hilos=False):
    """Borna verde enchufable de cinco polos a 5,08 mm. Mira hacia abajo."""
    v = liso("F_borna", (.016, .30, .075), .36, barniz=.15)
    X = C @ T(BORNA, -H/2 + .0010 - dy, .0120)
    t.caja(v, (0, -.0066, 0), (.0262, .0150, .0098), .0006, 2, X)
    t.caja(v, (0, -.0050, .0050), (.0262, .0060, .0014), .0005, 2, X)
    P = []
    for i in range(5):
        x = (i - 2) * .00508
        t.torno("hueco", [(.00185, .0001), (.0001, .0001)], X @ T(x, -.0088, .0049), 20)
        t.torno("zincado", [(.0016, .0001), (.0016, .0004), (.0001, .0004)], X @ T(x, -.0088, .0049), 20)
        t.caja("hueco", (x, -.0088, .0054), (.0026, .0005, .0002), 0, 1, X)
        t.caja("hueco", (x, -.0141, -.0004), (.0034, .0004, .0040), 0, 1, X)
        P.append(X @ Vector((x, -.0141, -.0004)))
    return P


def placa(t, C):
    """Placa con sus partes, mirando al frente. C: plano de la cara de componentes."""
    m = calcomania("F_link_placa", "link-placa.png", .34, barniz=.5)
    t.placa(liso("F_fr4", (.010, .030, .085), .36, barniz=.5), .1080, .0760, .0016, .0030, C @ T(0, 0, -.0016), canto=.0002, seg=1)
    t.calco(m, .1078, .0758, C @ T(0, 0, .0001), r=.0028)
    lata, chip = "niquel", liso("F_chip", (.012, .012, .014), .42)
    Q_ = lambda x, y, z=0: C @ T(x, y, z)
    A = {}
    # ESP32: módulo con blindaje y su antena impresa en zigzag.
    t.placa(liso("F_esp", (.016, .017, .020), .45), .0180, .0255, .0009, .0006, Q_(-.0370, .0215), canto=.0001, seg=1, n=2)
    t.placa(lata, .0158, .0176, .0026, .0010, Q_(-.0370, .0180, .0008), canto=.0005, seg=3, n=4)
    t.caja("serigrafia", (0, 0, 0), (.0100, .0010, .0001), 0, 1, Q_(-.0370, .0200, .00345))
    t.caja("serigrafia", (0, 0, 0), (.0070, .0008, .0001), 0, 1, Q_(-.0370, .0170, .00345))
    for i in range(6):
        t.caja("laton", (-.0436 + i * .0024, .0312, .0010), (.0005, .0042, .0001), 0, 1, C)
        if i < 5:
            t.caja("laton", (-.0424 + i * .0024, .0312 + (.0021 if i % 2 else -.0021), .0010), (.0024, .0005, .0001), 0, 1, C)
    A["esp32"] = Q_(-.0370, .0190, .0035) @ Vector()
    # Módem LTE con su SIM y latiguillo a la antena.
    t.placa(lata, .0240, .0240, .0026, .0012, Q_(.0360, .0130, 0), canto=.0005, seg=3, n=4)
    t.caja("serigrafia", (0, 0, 0), (.0150, .0014, .0001), 0, 1, Q_(.0360, .0170, .0027))
    for i in range(3):
        t.caja("serigrafia", (0, 0, 0), (.0110 - .002 * i, .0008, .0001), 0, 1, Q_(.0360, .0130 - .0026 * i, .0027))
    A["lte"] = Q_(.0360, .0130, .003) @ Vector()
    t.placa("zincado", .0140, .0125, .0014, .0008, Q_(.0400, -.0120), canto=.0003, seg=2, n=3)
    t.placa("blanco_mate", .0110, .0085, .0004, .0010, Q_(.0400, -.0133, .0014), canto=.0001, seg=1, n=3)
    A["sim"] = Q_(.0400, -.0120, .002) @ Vector()
    t.torno("laton", [(.0014, 0), (.0014, .0012), (.0007, .0013), (.0007, .0018)], Q_(.0270, .0295), 20)
    t.cable("negro", [Q_(.0270, .0295, .0018) @ Vector(), Q_(.0300, .0330, .0050) @ Vector(), Q_(SMA - .004, .0345, .0050) @ Vector(), Q_(SMA, .0395, .0040) @ Vector()], .00075, codo=.004, lados=10, paso=.002)
    t.torno("laton", [(.0032, 0), (.0032, .0080), (.0024, .0082)], C @ T(SMA, .0350, .0032) @ Matrix.Rotation(-math.pi / 2, 4, "X"), 6)
    # RS485 aislado: fuente aislada, transceptor ancho y protecciones junto a la borna.
    v = liso("F_borna", (.016, .30, .075), .36, barniz=.15)
    t.caja(v, (BORNA, -.0330, .0046), (.0262, .0120, .0092), .0005, 2, C)
    for i in range(5):
        t.caja("hueco", (BORNA + (i - 2) * .00508, -.0391, .0046), (.0040, .0003, .0060), 0, 1, C)
        t.caja("laton", (BORNA + (i - 2) * .00508, -.0394, .0046), (.0009, .0012, .0009), 0, 1, C)
    t.caja(chip, (-.0460, -.0125, .0036), (.0116, .0098, .0072), .0004, 2, C)
    t.caja("tinta_clara", (-.0460, -.0125, .0073), (.0070, .0010, .0001), 0, 1, C)
    t.caja(chip, (-.0290, -.0130, .0013), (.0104, .0076, .0024), .0003, 2, C)
    for i in range(8):
        for s in (-1, 1):
            t.caja("zincado", (-.0290 - .00444 + i * .00127, -.0130 + s * .0046, .0004), (.0004, .0018, .0005), 0, 1, C)
    t.torno("tinta_clara", [(.0004, 0), (.0004, .0001), (.0001, .0001)], Q_(-.0330, -.0152, .0025), 12)
    A["rs485"] = Q_(-.0290, -.0130, .003) @ Vector()
    for i in range(3):
        t.caja("negro", (-.0465 + i * .0070, -.0225, .0011), (.0044, .0026, .0022), .0002, 1, C)
    # Red: conector metálico con sus luces, controlador y transformador.
    t.caja(lata, (RED, -.0295, .0066), (.0160, .0205, .0132), .0004, 2, C)
    t.caja("hueco", (RED, -.0398, .0062), (.0118, .0004, .0085), 0, 1, C)
    A["red"] = Q_(RED, -.0295, .0133) @ Vector()
    t.caja(chip, (RED + .001, -.0085, .0006), (.0070, .0070, .0012), .0002, 1, C)
    # USB-C, botón, fuente conmutada y supercondensador.
    t.loft(lata, [[(x, y, z) for x, y in kit.poligono_redondeado(.0090, .0032, .00155, 8)] for z in (0, .0076)], C @ T(USB, -.0320, .0017) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    A["usb"] = Q_(USB, -.0360, .0035) @ Vector()
    t.caja(lata, (.0245, -.0330, .0010), (.0062, .0062, .0020), .0003, 2, C)
    t.torno(chip, [(.0017, .0018), (.0017, .0040), (.0001, .0041)], Q_(.0245, -.0330), 24)
    A["boton"] = Q_(.0245, -.0330, .0041) @ Vector()
    t.caja("disipador", (.0110, -.0135, .0022), (.0068, .0068, .0044), .0008, 2, C)
    t.caja("serigrafia", (.0110, -.0135, .0045), (.0034, .0010, .0001), 0, 1, C)
    for x, y, r, h in ((.0210, -.0105, .0032, .0062), (.0210, -.0185, .0032, .0062), (-.0140, .0290, .0040, .0100), (-.0050, .0290, .0040, .0100)):
        t.torno("aluminio", [(r, .0010), (r, h - .0006), (r * .92, h), (.0001, h)], Q_(x, y), 32)
        t.caja("negro", (x, y, .0006), (r * 2.05, r * 2.05, .0012), .0003, 1, C)
    t.caja(chip, (.0050, .0130, .0007), (.0060, .0080, .0014), .0002, 1, C)
    t.caja(chip, (-.0170, .0110, .0006), (.0050, .0050, .0012), .0002, 1, C)
    import random
    r = random.Random(3)
    for _ in range(46):                                               # resistencias y condensadores
        x, y = r.uniform(-.050, .050), r.uniform(-.034, .034)
        if any(abs(x - a) < w and abs(y - b) < h for a, b, w, h in ((-.037, .0215, .012, .016), (.036, .013, .015, .015), (.040, -.012, .010, .009), (BORNA, -.033, .016, .009), (RED, -.0295, .011, .013), (-.046, -.0125, .009, .007), (-.029, -.013, .008, .008), (.011, -.0135, .006, .006), (.021, -.0145, .006, .010), (-.0095, .029, .012, .007), (.005, .013, .005, .006), (USB, -.034, .007, .006), (.0245, -.033, .005, .005))):
            continue
        a = r.choice((0, math.pi / 2))
        X = Q_(x, y) @ Matrix.Rotation(a, 4, "Z")
        t.caja(r.choice(("serigrafia", "cobre", "negro")), (0, 0, .0004), (.0011, .0008, .0008), .0001, 1, X)
        for s in (-1, 1):
            t.caja("zincado", (s * .0007, 0, .0003), (.0004, .0008, .0006), 0, 1, X)
    lz = emisor("F_link_led", "luz", 2.5, apagado=(.70, .70, .66), rug=.3)
    k = .1000 / 976
    for x, y in ((181.9, 14.9), (125, 23.6), (238.3, 26.5), (74.5, 50.9), (287.7, 56), (36.3, 94.3), (15.6, 148), (14.3, 205.5), (32.7, 260.1), (68.6, 305.2), (281.7, 310), (115.7, 341.3), (233, 344), (174.1, 352.7)):
        px, py = .0005 + (x + 20 - 488) * k, .0100 - (y + 20 - 204) * k
        t.caja("blanco_liso", (px, py, .0036), (.0020, .0020, .0008), .0001, 1, C)
        t.caja(lz, (px, py, .0041), (.0014, .0014, .0002), 0, 1, C)
    return A


ESTADOS = {"en-linea": "link-en-linea.png", "vinculando": "link-vinculando.png", "sin-internet": "link-sin-internet.png", "sin-inversor": "link-sin-inversor.png"}
CAT = dict(type="link", category=["Electsun Link"])


def montado(t, C):
    base(t, C), guia(t, C), tapa(t, C), clip(t, C)
    a = antena(t, C)
    b = borna(t, C)
    p = lambda x, y, z=D: C @ Vector((x, y, z))
    return dict(luz=p(-.0305, .0100), pantalla=p(-.0305, .0100), antena=a, inversor=b[2], alimentacion=b[0], red=p(RED, -.0330), usb=p(USB, -.0330), boton=p(.0245, -.0330), qr=p(.0432, -.0330), ventilacion=p(W/2, 0, .0228), nombre=p(.018, .0100)), b


def solo():
    t = Foto("link")
    C = T(0, -.0070, H/2 + .02) @ F
    A, _ = montado(t, C)
    t.fin()
    return dict(nombre="Electsun Link", apoyo="pared", medidas=[124, 92, 34], brillo=.95, estados_luz=ESTADOS, catalogo=CAT, anclas=A)


def despiece():
    """De atrás adelante: garra y tornillos, base, placa, guía de luz y tapa; la antena sube y la borna baja."""
    t = Foto("link")
    C = lambda d: T(0, -d, H/2 + .02) @ F
    ds = dict(clip=-.052, base=0, placa=.064, guia=.120, tapa=.166)
    clip(t, C(ds["clip"] + .02))
    base_abierta(t, C(ds["base"]))
    for sx in (-1, 1):
        for sy in (-1, 1):
            X = C(-.040) @ T(sx * .0480, sy * .0320, 0) @ Matrix.Rotation(math.pi, 4, "Y")
            t.torno("zincado", [(.0028, 0), (.0028, .0020), (.0022, .0026), (.0014, .0026), (.0012, .0012)], X, 28)
            t.torno("zincado", [(.0014, -.0110), (.0014, 0)], X, 16)
    A = placa(t, C(ds["placa"]))
    guia_suelta(t, C(ds["guia"]))
    tapa(t, C(ds["tapa"] - ZT))
    an = antena(t, C(ds["placa"] - .0112), dy=.024)
    b = borna(t, C(ds["placa"] - .0085), dy=.028)
    t.fin()
    A.update(antena=an, borna=b[2] - Vector((0, 0, -.006)), tapa=C(ds["tapa"] + .016) @ Vector((.045, .0100, 0)), luz=C(ds["tapa"] + .016) @ Vector((-.0305, .0100, 0)), qr=C(ds["tapa"] + .016) @ Vector((.0432, -.0330, 0)),
             guia=C(ds["guia"]) @ Vector((.0575, .030, .002)), base=C(0) @ Vector((W/2, .010, .010)), garra=C(ds["clip"] + .016) @ Vector((.023, -.010, 0)), tornillos=C(-.040) @ Vector((.0480, .0320, 0)))
    return dict(nombre="Electsun Link, despiece", vistas=["tres-cuartos"], camara={"tres-cuartos": dict(az=55, el=20)}, medidas=[124, 92, 34], brillo=.30, estados_luz={"en-linea": ESTADOS["en-linea"]}, catalogo=CAT, anclas=A)


def instalado(cerca=False):
    """Junto al inversor, en su carril, con el cable de RS485 y alimentación ya puesto."""
    import p_inversores as I
    d = I.hibrido()
    m = bpy.data.materials["F_luz"]                                    # las luces del inversor van con su pantalla, no con las del Link
    m["grupo"] = "pantalla"
    next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED").inputs["Emission Color"].default_value = (.02, .85, .27, 1)
    t = Foto("link")
    C = T(.372, -.0135, -.045) @ F
    carril(t, C, .176)
    A, b = montado(t, C)
    g = d["anclas"]["generador"]
    p = b[2] - Vector((0, 0, .004))
    for i, (q, c) in enumerate(zip(b, ("rojo", "negro", "naranja", "azul", "gris_claro"))):     # cinco hilos que entran en la manguera
        t.cable(c, [q + Vector((0, 0, .003)), q - Vector((0, 0, .007)), p + Vector(((i - 2) * .0009, 0, -.021)), p + Vector((0, 0, -.034))], .00085, codo=.006, lados=10, paso=.002)
    m0 = p + Vector((0, 0, -.026))
    t.torno("negro", [(.0036, 0), (.0040, .0005), (.0040, .014), (.0034, .016)], T(*m0) @ ABAJO, 28)
    zl = g.z - .070
    ruta = [m0 - Vector((0, 0, .010)), Vector((m0.x, m0.y, zl + .05)), Vector((m0.x, -.014, zl)), Vector((g.x + .030, -.014, zl)), Vector((g.x, g.y, zl + .012)), Vector((g.x, g.y, g.z))]
    t.cable("goma", ruta, .0033, codo=.034, lados=20, paso=.004)
    for x in (.27, .19):                                               # grapas a la pared
        t.caja("blanco_mate", (x, -.0100, zl), (.0090, .0200, .0100), .0022, 3)
        torx(t, (x, -.0125, zl + .0078), (0, -1, 0), .0026)
    t.fin()
    an = {k: v for k, v in A.items() if k in ("luz", "antena", "qr", "boton", "red", "usb")}
    an.update(link=A["nombre"], inversor=d["anclas"]["pantalla"], cable=Vector((.23, -.018, zl)), conexion=g)
    ex = dict(marco_frontal=[(x, y, z) for x in (.096, .478) for y in (0, -.05) for z in (-.490, .190)], marco=[(x, y, z) for x in (-.030, .475) for y in (0, -.05) for z in (-.475, .075)], margen={"tres-cuartos": (0, 0, 0, 0), "frontal": (0, 0, 0, 0)}, fundido=["izq", "arr"]) if cerca else {}
    return dict(nombre="Electsun Link instalado", **ex, apoyo="pared", muro_siempre=True, medidas=[620, 700, 238], brillo=.10, estados_luz=ESTADOS, catalogo=CAT, anclas=an)


PIEZAS = {"electsun-link": solo, "electsun-link-despiece": despiece, "electsun-link-instalado": instalado, "electsun-link-cerca": lambda: instalado(True)}
