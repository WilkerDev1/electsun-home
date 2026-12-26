"""Medidor de la calle con su pinza de corriente, tablero de protecciones y generador."""
import math

import kit
from taller import *  # noqa: F403
import taller as TA

R90 = Matrix.Rotation(math.pi / 2, 4, "Z")


def medidor():
    """Base de medidor con aro y campana de vidrio, tubo de acometida arriba, y la pinza abrazando un conductor."""
    t = Foto("medidor")
    F, w, h = FRENTE, .212, .340
    zc = .30
    C = T(0, 0, zc)
    t.placa("caja_gris", w, h, .092, .012, C @ F, canto=.0030, seg=5)
    t.placa("caja_gris", w - .020, h - .020, .0032, .009, C @ F @ T(0, 0, .0918), canto=.0020, seg=4)
    X = C @ F @ T(0, .040, .0944)
    t.torno("caja_gris", [(.0980, -.001), (.0980, .0020), (.0945, .0065), (.0915, .0085)], X, 96)
    t.torno("niquel", [(.0900, .006), (.0930, .0070), (.0938, .0088), (.0938, .0190), (.0928, .0206), (.0885, .0212), (.0868, .0205)], X, 128)
    t.caja("niquel", (0, -.0975, .0130), (.026, .012, .0130), .0018, 3, X)
    torx(t, X @ Vector((.006, -.0975, .0196)), (0, -1, 0), .0036)
    t.arandela("rojo", .0085, .0011, X @ T(-.006, -.1080, .0125) @ Matrix.Rotation(math.pi / 2, 4, "Y"), 28)      # precinto
    t.placa("rojo", .0115, .0150, .0032, .002, X @ T(-.006, -.1210, .0110), canto=.0008)
    v = vidrio("F_cristal")
    t.torno(v, [(.0852, .0190), (.0850, .0600), (.0838, .0665), (.0805, .0720), (.0755, .0750), (.0690, .0762), (.0480, .0772), (.0240, .0777), (.0004, .0778)], X, 128)
    t.torno("gris_claro", [(.0835, .0170), (.0835, .0240), (.0785, .0250), (.0780, .0500), (.0760, .0520), (.0002, .0522)], X, 96)
    t.torno("blanco_liso", [(.0725, .0518), (.0725, .0540), (.0715, .0548), (.0002, .0549)], X, 96)
    t.placa("negro", .1000, .0440, .0050, .0045, X @ T(0, .0210, .0545), canto=.0012)
    lcd = liso("F_lcd", (.33, .37, .31), .22, barniz=.6)
    t.placa(lcd, .0880, .0330, .0004, .0018, X @ T(0, .0210, .0595), canto=.0001, seg=1)
    t.calco(emisor("F_lcd_luz", "pantalla", .42, color=(.45, .85, .62), apagado=(.33, .37, .31), rug=.22, barniz=.6), .0880, .0330, X @ T(0, .0210, .0601), r=.0018)
    t.calco(calcomania("F_lcd_tinta", "lcd-medidor.png", .4, color=(.010, .013, .012)), .0800, .0324, X @ T(0, .0205, .0604))
    luz = emisor("F_luz", "luz", 4.0, apagado=(.115, .12, .13), rug=.3)
    for x in (-.0260, .0260):
        t.torno(luz, [(.0024, 0), (.0024, .0008), (.0016, .0014), (.0001, .0015)], X @ T(x, -.0160, .0549), 24)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .0250, .0361, X @ T(0, -.0330, .0552))
    t.torno("aluminio", [(.0050, 0), (.0050, .0040), (.0042, .0050), (.0001, .0050)], X @ T(-.0420, -.0330, .0549), 32)
    # Tapa inferior con tornillo y candado de precinto; tubo de subida y dos de salida.
    t.placa("caja_gris", w - .040, .066, .0030, .006, C @ F @ T(0, -.118, .0950), canto=.0012)
    torx(t, C @ F @ Vector((0, -.141, .0980)), (0, -1, 0), .0052)
    for (x, s, l, r) in ((0, 1, .070, .024), (-.055, -1, .055, .017), (.055, -1, .055, .017)):
        Y = C @ T(x, -.046, s * h/2) @ (I if s > 0 else ABAJO)
        t.torno("zinc", [(r * 1.34, 0), (r * 1.40, .001), (r * 1.40, .008), (r * 1.34, .009)], Y, 6)
        t.torno("zinc", [(r * 1.16, .0085), (r * 1.20, .010), (r * 1.20, .024), (r * 1.03, .026), (r, .0262), (r, l), (r * .9, l), (r * .9, l - .01)], Y, 56)
    # Pinza de corriente: núcleo partido azul y negro, abrazando la fase que baja a la casa, con su cable de señal.
    px, py, pz = .055, -.046, .012
    zt = zc - h/2 - .050
    t.cable("goma", [(px, py, zt), (px, py, -.070)], .0088, lados=28)
    t.cable("cobre", [(px, py, -.069), (px, py, -.090)], .0066, lados=24)
    for i, (dx, dy, m) in enumerate(((-.0065, .004, "goma"), (.0065, .004, "rojo"), (0, -.0070, "gris_claro"))):      # acometida de los otros tres hilos
        t.cable(m, [(-.055 + dx, py + dy, zt), (-.055 + dx * 1.3, py + dy, -.045 - .012 * i)], .0056, lados=20)
        t.cable("cobre", [(-.055 + dx * 1.3, py + dy, -.044 - .012 * i), (-.055 + dx * 1.3, py + dy, -.060 - .012 * i)], .0042, lados=18)
    P = T(px, py, pz)
    aro_ = lambda e, r=.010: kit.poligono_redondeado(.062 - 2*e, .058 - 2*e, max(r - e, .001), 10)
    agu = [(.0125 * math.cos(a), .0125 * math.sin(a)) for a in [2 * math.pi * k / 44 for k in range(44)]]
    for z0, z1, m in ((-.021, .021, "azul"),):
        an = [[(x, y, z) for x, y in aro_(e)] for e, z in ((.0018, z0), (.0005, z0 + .0006), (0, z0 + .0018), (0, z1 - .0018), (.0005, z1 - .0006), (.0018, z1))]
        t.loft(m, an, P)
    t.torno("negro", [(.0190, -.0216), (.0194, -.0212), (.0194, .0212), (.0190, .0216), (.0118, .0216), (.0112, .0205), (.0112, -.0205), (.0118, -.0216), (.0190, -.0216)], P, 48)
    t.caja("negro", (0, -.0045, 0), (.0632, .0010, .0428), 0, 1, P)
    t.placa("negro", .020, .030, .0060, .003, P @ T(0, -.0285, 0) @ F, canto=.0016)
    t.caja("blanco_mate", (0, -.0348, .0040), (.0110, .0004, .0024), 0, 1, P)
    t.prisma("tinta_clara", [(-.0040, -.0022), (.0040, -.0022), (0, .0040)], .0004, P @ T(0, -.0343, -.0060) @ F, bisel=0)
    for sx in (-1, 1):
        t.placa("negro", .010, .024, .0038, .0025, P @ T(sx * .0305, .004, 0) @ Matrix.Rotation(sx * math.pi / 2, 4, "Z") @ F, canto=.0012)
    s0 = P @ Vector((.0315, .013, -.012))
    fin_ = s0 + Vector((.058, -.030, -.088))
    t.cable("goma", [s0 - Vector((.006, 0, 0)), s0 + Vector((.016, 0, 0)), s0 + Vector((.050, -.006, .010)), s0 + Vector((.064, -.016, -.040)), fin_], .0026, codo=.022, lados=14, paso=.003)
    dr = (fin_ - (s0 + Vector((.064, -.016, -.040)))).normalized()
    t.torno("negro", [(.0032, 0), (.0042, .0006), (.0042, .012), (.0034, .014)], T(*fin_) @ hacia(dr), 24)
    la = dr.cross(Vector((0, 1, 0))).normalized()
    for i, m in enumerate(("blanco_mate", "negro")):
        q, w_ = fin_ + dr * .012, la * (i * 2 - 1)
        t.cable(m, [q + w_ * .0012, q + dr * .012 + w_ * .004, q + dr * .028 + w_ * .007], .0013, codo=.02, lados=10)
    t.fin()
    return dict(nombre="Medidor de la calle", apoyo="pared", medidas=[212, 340, 175], brillo=.10,
                catalogo=dict(type="meter", category=["Medidor de la calle", "Pinza de corriente"]),
                anclas=dict(pantalla=(0, -.158, zc + .061), luz=(.026, -.150, zc + .024), calle=(0, -.046, zc + h/2 + .07), casa=(px, py, -.075), pinza=(px, py - .035, pz)))


I = TA.Q.I4


def interruptor(t, X, polos=1, on=True, mat="blanco_mate", luz=None, alto=.082):
    """Interruptor de riel: cuerpo escalonado, bornes con tornillo y maneta."""
    a = polos * .0178
    t.caja(mat, (0, 0, .022), (a - .0006, alto, .044), .0008, 2, X)
    t.caja(mat, (0, 0, .054), (a - .0006, .045, .024), .0010, 2, X)
    for i in range(polos):
        x = (i - (polos - 1) / 2) * .0178
        for s in (-1, 1):
            t.torno("hueco", [(.0040, 0), (.0001, 0)], X @ T(x, s * .0320, .0442), 20)
            t.torno("zincado", [(.0033, 0), (.0033, .0002), (.0001, .0003)], X @ T(x, s * .0320, .0442), 16)
            t.caja("hueco", (0, 0, .0004), (.0050, .0008, .0004), 0, 1, X @ T(x, s * .0320, .0442) @ Matrix.Rotation(.5 + i + s, 4, "Z"))
        t.caja("hueco", (x, .002, .0662), (.0090, .0240, .0004), 0, 1, X)
    t.placa("azul" if on else "negro", a - .0090, .0100, .0110, .0014, X @ T(0, .0075 if on else -.004, .0655), canto=.0018, seg=3)
    t.caja("serigrafia", (0, -.0170, .0662), (min(a - .006, .020), .0022, .0002), 0, 1, X)
    t.caja("verde" if on else "rojo", (0, -.0080, .0663), (.0060, .0040, .0003), 0, 1, X)
    t.caja("serigrafia", (0, .0190, .0662), (min(a - .008, .014), .0012, .0002), 0, 1, X)


def dps(t, X, luz, polos=3):
    """Protector de sobretensión: cartuchos enchufables rojos con ventanilla de estado."""
    a = polos * .0178
    t.caja("gris_claro", (0, 0, .022), (a - .0006, .090, .044), .0008, 2, X)
    for i in range(polos):
        x = (i - (polos - 1) / 2) * .0178
        t.placa("rojo", .0164, .050, .0240, .0016, X @ T(x, 0, .0440), canto=.0016, seg=3)
        t.placa("hueco", .0098, .0098, .0004, .0010, X @ T(x, .0110, .0680), canto=.0001, seg=1)
        t.placa(luz, .0078, .0078, .0006, .0008, X @ T(x, .0110, .0681), canto=.0002, seg=1)
        t.caja("blanco_mate", (x, -.0080, .0682), (.0110, .0140, .0003), 0, 1, X)
        t.prisma("negro", [(.0010, .0045), (-.0028, -.0006), (-.0002, -.0006), (-.0010, -.0045), (.0028, .0006), (.0002, .0006)], .0003, X @ T(x, -.0080, .0683), bisel=0)
        for s in (-1, 1):
            t.torno("hueco", [(.0040, 0), (.0001, 0)], X @ T(x, s * .0360, .0442), 20)
            t.torno("zincado", [(.0033, 0), (.0033, .0002), (.0001, .0003)], X @ T(x, s * .0360, .0442), 16)


def tablero(abierto=False):
    W, H, D = .400, .520, .135
    t = Foto("tablero")
    zc = H/2 + .015
    C = T(0, 0, zc)
    F = FRENTE
    luz = emisor("F_luz", "luz", 2.2, apagado=(.115, .12, .13), rug=.3)
    # Caja de chapa blanca con labio, prensaestopas arriba y abajo.
    e, r = .0018, .010
    aro = lambda q: kit.poligono_redondeado(W - 2*q, H - 2*q, max(r - q, .001), 8)
    yb = D - .022
    t.loft("blanco", [[(x, y, z) for x, y in aro(q)] for q, z in ((.004, 0), (0, .003), (0, yb - .001), (.001, yb), (.012, yb), (.012, yb - .008), (e, yb - .008), (e, .004))], C @ F, (True, False), duro=True)
    t.placa("blanco_mate", W - .006, H - .006, .003, .008, C @ F @ T(0, 0, .002), canto=.0005, seg=1)
    for x, k in ((-.13, 1.5), (-.07, 1.2), (-.015, 1.2), (.04, 1.2), (.11, 1.7)):
        prensa(t, (x, -.060, zc - H/2), (0, 0, -1), k * .55, "plastico")
    for x, k in ((-.10, 1.5), (0, 1.5), (.10, 1.5)):
        t.torno("plastico", [(.012 * k, 0), (.012 * k, .002), (.010 * k, .004), (.0001, .0045)], T(x, -.060, zc + H/2), 40)
    # Puerta: con mirilla ahumada, cierre de cuarto de vuelta y bisagras a la izquierda.
    ang = math.radians(-112) if abierto else 0
    bis = Vector((-W/2 + .003, -yb - .004, zc))
    G = T(*bis) @ Matrix.Rotation(ang, 4, "Z") @ T(*(-bis)) @ T(0, -yb - .0015, zc) @ F
    vw, vh, vy = .286, .300, .030
    ext, hue = kit.poligono_redondeado(W, H, r, 8), kit.poligono_redondeado(vw, vh, .012, 8)
    prf = D - yb - .0015
    t.loft("blanco", [[(x, y, 0) for x, y in kit.poligono_redondeado(W - .003, H - .003, r - .0015, 8)], [(x, y, .0008) for x, y in ext], [(x, y, prf - .0025) for x, y in ext], [(x * (W/2 - .0008) / (W/2), y * (H/2 - .0008) / (H/2), prf - .0008) for x, y in ext],
                     [(x * (W/2 - .0025) / (W/2), y * (H/2 - .0025) / (H/2), prf) for x, y in ext], [(x * 1.012, y * 1.012 + vy, prf) for x, y in hue], [(x, y + vy, prf - .0012) for x, y in hue], [(x, y + vy, .0008) for x, y in hue], [(x * 1.01, y * 1.01 + vy, 0) for x, y in hue]], G, (False, False), duro=True)
    if abierto:                                                        # contratapa y junta de goma
        t.loft("goma", [[(x * k, y * k2, z) for x, y in ext] for k, k2, z in ((.955, .965, -.0002), (.955, .965, -.0042), (.925, .942, -.0042), (.925, .942, -.0002))], G, (False, False), duro=True)
        t.loft("blanco_mate", [[(x, y, .0002) for x, y in kit.poligono_redondeado(W - .004, H - .004, r - .002, 8)], [(x * 1.01, y * 1.01 + vy, .0002) for x, y in hue]], G, (False, False), duro=True)
    hum = vidrio("F_ahumado", (.80, .82, .85), .03)
    t.placa(hum, vw - .001, vh - .001, .0030, .0115, G @ T(0, vy, prf - .0060), canto=.0008)
    cx, cy = W/2 - .028, -.020
    t.torno("niquel", [(.0135, 0), (.0135, .0012), (.0125, .0022), (.0100, .0024), (.0098, .0014), (.0001, .0014)], G @ T(cx, cy, prf), 48)
    t.placa("negro", .0030, .0120, .0030, .0010, G @ T(cx, cy, prf + .0010) @ Matrix.Rotation(.25, 4, "Z"), canto=.0008)
    t.calco(calcomania("F_aviso", "aviso.png", .35), .092, .046, G @ T(0, -.196, prf + .0003))
    for z in (-.18, .18):
        t.torno("zinc", [(.0048, -.026), (.0052, -.0255), (.0052, .0255), (.0048, .026)], T(bis.x - .004, bis.y + .002, zc + z), 28)
    # Dentro: contrafrente con dos ventanas de rieles y los aparatos.
    zf = .040
    fil = (.115, -.045)
    t.caja("gris_claro", (0, 0, zf - .012), (W - .030, H - .030, .0012), 0, 1, C @ F)
    for y in fil:
        t.caja("aluminio_x", (0, y, zf - .006), (.330, .035, .0070), .0008, 1, C @ F)
    Y = lambda x, y: C @ F @ T(x, y, zf - .012)
    x = -.153
    for n, on in ((2, True), (1, True), (1, True), (1, True), (1, True), (2, True)):
        a = n * .0178
        interruptor(t, Y(x + a/2, fil[0]), n, on)
        x += a
    xd = x + .010
    dps(t, Y(xd + .0267 + .036, fil[0]), luz)
    x = -.153
    for k, (n, on) in enumerate(((3, True), (1, True), (1, True), (1, False), (1, True), (1, True), (2, True), (1, True), (1, True), (2, True), (1, True), (1, True))):
        a = n * .0178
        interruptor(t, Y(x + a/2, fil[1]), n, on, "gris_claro" if n == 3 else "blanco_mate")
        x += a
    # Contrafrente: marco alrededor de las dos filas.
    zp = zf + .042
    y0, y1 = H/2 - .016, -H/2 + .016
    b = [(y0, fil[0] + .026), (fil[0] - .026, fil[1] + .026), (fil[1] - .026, y1)]
    for a_, b_ in b:
        t.caja("blanco_mate", (0, (a_ + b_) / 2, zp), (W - .034, a_ - b_, .0016), .0006, 2, C @ F)
    for sx in (-1, 1):
        for y in fil:
            t.caja("blanco_mate", (sx * (.166 + (W/2 - .017 - .166) / 2), y, zp), (W/2 - .017 - .166, .0520, .0015), 0, 1, C @ F)
    for sx in (-1, 1):
        for y in (y0 - .020, y1 + .020):
            torx(t, C @ F @ Vector((sx * (W/2 - .040), y, zp + .0008)), (0, -1, 0), .0050)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .070, .101, C @ F @ T(-.100, -.165, zp + .0010))
    for i in range(12):                                                # etiquetas de circuito
        t.placa("blanco_liso", .0145, .0070, .0003, .001, C @ F @ T(-.144 + i * .0178, fil[1] + .037, zp + .0009), canto=.0001, seg=1)
        t.caja("serigrafia", (-.144 + i * .0178, fil[1] + .037, zp + .0013), (.0085, .0014, .0001), 0, 1, C @ F)
    for sx in (-1, 1):
        t.torno("goma", [(.012, 0), (.0125, .001), (.0125, .010), (.010, .015)], T(sx * .16, -.060, 0), 32)
    t.fin()
    return dict(nombre="Tablero de protecciones", medidas=[400, 520, 135], brillo=.25,
                catalogo=dict(type="protection", category=["Tablero de protecciones", "Interruptores", "Protector de sobretensión"]),
                anclas=dict(luz=Y(xd + .0627, fil[0] + .011) @ Vector((0, 0, .07)), interruptores=Y(-.09, fil[1]) @ Vector((0, 0, .07)), sobretension=Y(xd + .0627, fil[0]) @ Vector((0, 0, .07)), calle=(-.0385, -.060, zc - H/2 - .02), casa=(.11, -.060, zc - H/2 - .02), general=Y(-.126, fil[1]) @ Vector((0, 0, .07))))


def generador():
    """Generador insonorizado de respaldo: cabina de chapa sobre bancada, rejillas, tablero de mando con visor y escape."""
    W, H, D = 1.120, .780, .620                                        # x: largo, el frente mira a -Y
    t = Foto("generador")
    F = FRENTE
    zb = .110
    K = T(0, 0, zb)
    hc = H - zb
    # Bancada con huecos de montacargas y tacos.
    for y in (-D + .050, -.050):
        t.caja("negro", (0, y, .068), (W + .030, .060, .074), .006, 3)
    for x in (-W/2 - .002, W/2 + .002):
        t.caja("negro", (x, -D/2, .068), (.050, D - .060, .074), .006, 3)
    for sx in (-1, 1):
        t.placa("hueco", .150, .046, .0010, .010, T(sx * .250, -D + .0196, .068) @ F, canto=.0003, seg=1)
        for y in (-D + .060, -.060):
            t.torno("goma", [(.036, 0), (.037, .002), (.037, .022), (.032, .031)], T(sx * (W/2 - .070), y, 0), 40)
    # Cabina: cuerpo grafito, techo blanco volado con canto redondo, y puertas blancas.
    t.placa("grafito", W - .012, D - .012, hc - .070, .040, T(0, -D/2, zb), canto=.002)
    t.placa("blanco", W, D, .078, .046, T(0, -D/2, H - .070), canto=.030, seg=10, n=14)
    t.placa("hueco", W - .020, D - .020, .008, .038, T(0, -D/2, H - .077), canto=.001, seg=1)
    yf = -D + .006
    Y = lambda x, z, d=0: T(x, yf - d, z) @ F
    zp, hp = zb + (hc - .070) / 2, hc - .070 - .044
    # Panel izquierdo: rejilla grande de aire. Centro: puerta con cierres. Derecha: mando.
    rejilla(t, Y(-.360, zp, .0012), .330, hp - .030, 15, "blanco_mate", 34, .80)
    for (x, z, w, h) in ((-.360, zp + (hp - .015) / 2, .3560, .016), (-.360, zp - (hp - .015) / 2, .3560, .016)):
        t.placa("blanco", w, h, .012, .003, Y(x, z), canto=.002)
    for sx in (-1, 1):
        t.placa("blanco", .016, hp + .001, .012, .003, Y(-.360 + sx * .170, zp), canto=.002)
    t.placa("blanco", .382, hp, .014, .012, Y(.020, zp), canto=.005, seg=6)
    for z in (zp + hp/2 - .090, zp - hp/2 + .090):                     # cierres de presión
        t.placa("negro", .036, .078, .0050, .008, Y(.172, z, .014), canto=.0015)
        t.placa("zincado", .022, .050, .0050, .005, Y(.172, z + .004, .019), canto=.0018)
        t.torno("negro", [(.0075, 0), (.0075, .012), (.0065, .013), (.0001, .013)], Y(-.158, z, .008), 28)
    t.calco(calcomania("F_aviso", "aviso.png", .35), .150, .075, Y(.010, zp - .150, .0145))
    # Mando: marco negro con visor, pulsadores, parada de emergencia y tomas.
    t.placa("negro", .256, hp, .012, .012, Y(.390, zp), canto=.004)
    t.placa("vidrio_negro", .200, .116, .0030, .008, Y(.390, zp + .150, .012), canto=.0015)
    t.calco(emisor("F_pantalla_gen", "pantalla", 1.0, apagado=(.0050, .0065, .0100), rug=.06, foto="pantalla-generador.png", barniz=1), .176, .0922, Y(.390, zp + .150, .0154), r=.003)
    luz = emisor("F_luz", "luz", 3.2, apagado=(.115, .12, .13), rug=.3)
    for i, x in enumerate((.322, .366)):
        Z = Y(x, zp + .052, .012)
        t.torno("zincado", [(.0165, 0), (.0168, .0008), (.0168, .0040), (.0150, .0052), (.0142, .0050)], Z, 48)
        t.torno(luz if i == 0 else "verde", [(.0140, .003), (.0140, .0062), (.0130, .0070), (.0001, .0072)], Z, 40)
    Z = Y(.446, zp + .050, .012)
    t.torno("amarillo", [(.0330, 0), (.0332, .0008), (.0332, .0030), (.0320, .0036), (.0170, .0036), (.0160, .0120)], Z, 56)
    t.torno("rojo", [(.0130, .010), (.0230, .0165), (.0245, .0190), (.0245, .0240), (.0225, .0275), (.0140, .0290), (.0001, .0294)], Z, 56)
    for x in (.338, .442):                                             # tomas con tapa
        Z = Y(x, zp - .052, .012)
        t.placa("gris_claro", .084, .084, .0050, .010, Z, canto=.002)
        t.torno("negro", [(.0310, .004), (.0315, .0060), (.0315, .0120), (.0300, .0132), (.0265, .0132), (.0255, .0105), (.0001, .0105)], Z, 64)
        for k in range(4):                                             # toma de giro de 240 V: cuatro ranuras curvas
            G_ = Z @ Matrix.Rotation(math.radians(45 + 90 * k), 4, "Z")
            for j in range(5):
                q = math.radians(-20 + 10 * j)
                t.caja("hueco", (0, 0, 0), (.0030, .0036, .0004), 0, 1, G_ @ T(.0170 * math.cos(q), .0170 * math.sin(q), .0107) @ Matrix.Rotation(q, 4, "Z"))
            if k == 0:
                t.caja("laton", (0, 0, 0), (.0050, .0018, .0004), 0, 1, G_ @ T(.0205, .0060, .0107))
    interruptor(t, Y(.352, zp - .160, -.034), 3, True)
    interruptor(t, Y(.424, zp - .160, -.034), 2, True)
    # Costado derecho: salida de aire, escape y tapa de combustible en el techo.
    xs = W/2 - .006
    S = lambda y, z, d=0: T(xs + d, y, z) @ R90 @ F
    rejilla(t, S(-D/2, zp + .030, .0012), .400, .300, 11, "blanco_mate", 34, .80)
    for z in (-1, 1):
        t.placa("blanco", .424, .016, .012, .003, S(-D/2, zp + .030 + z * .158), canto=.002)
    for y in (-1, 1):
        t.placa("blanco", .016, .330, .012, .003, S(-D/2 + y * .206, zp + .030), canto=.002)
    for y in (-D/2 - .15, -D/2 + .15):
        torx(t, (xs + .0002, y, zp - .205), (1, 0, 0), .0080)
    E = T(.360, -.170, H + .006)
    t.torno("negro", [(.050, 0), (.050, .004), (.034, .006), (.031, .010)], E, 48)
    t.torno("zincado", [(.0290, .004), (.0290, .070), (.0270, .070), (.0270, .020)], E, 48)
    t.placa("zincado", .066, .066, .0030, .030, E @ T(0, .006, .078) @ Matrix.Rotation(math.radians(18), 4, "X"), canto=.001, n=14)
    Z = T(-.330, -D/2, H + .006)
    t.torno("negro", [(.046, 0), (.046, .003), (.040, .005), (.038, .008), (.038, .024), (.034, .027), (.0001, .028)], Z, 72, (24, .05, .008, .025))
    for sx in (-1, 1):                                                 # argollas de izaje
        Z = T(sx * .085, -D/2, H + .006)
        t.torno("zincado", [(.020, 0), (.020, .006), (.012, .008), (.010, .012)], Z, 36)
        t.arandela("zincado", .020, .0052, Z @ T(0, 0, .032) @ Matrix.Rotation(math.pi / 2, 4, "X"), 40, 12)
    t.fin()
    return dict(nombre="Generador", medidas=[1120, 780, 620], brillo=.10,
                catalogo=dict(type="generator", category=["Generador"]),
                anclas=dict(pantalla=(.390, -D - .02, zp + .150), luz=(.322, -D - .02, zp + .052), parada=(.446, -D - .03, zp + .05), inversor=(.424, -D - .02, zp - .160), escape=(.360, -.170, H + .07), combustible=(-.330, -D/2, H + .03)))


PIEZAS = {"medidor": medidor, "tablero": tablero, "tablero-abierto": lambda: tablero(True), "generador": generador}
