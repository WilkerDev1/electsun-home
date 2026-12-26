"""Variantes que recuerdan a los equipos instalados: medidas de las fichas oficiales, y forma, colores, pantalla y conexiones mirados en ellas.
Sin logotipos ni nombres. Cada una dice en `variante` a qué marca y serie acompaña y qué genérica la sustituye."""
import math

import kit
from taller import *  # noqa: F403
import taller as TA

F = FRENTE
abomba = TA.Q._abombar


def mas():
    """Pinturas propias de estas piezas."""
    return dict(azul_acero=liso("F_azul_acero", (.105, .125, .160), .36, .35, piel=.22, escala=420, barniz=.12, brillo_barniz=.25),
                acero_oscuro=liso("F_acero_oscuro", (.045, .050, .066), .40, .3, piel=.2, escala=420),
                gris_perla=liso("F_gris_perla", (.53, .54, .555), .38, piel=.16, escala=420, barniz=.12, brillo_barniz=.25),
                gris_calido=liso("F_gris_calido", (.47, .47, .455), .42, piel=.2, escala=420, barniz=.05, brillo_barniz=.3),
                plata=liso("F_plata", (.60, .61, .63), .30, .7),
                negro_mate=liso("F_negro_mate", (.022, .023, .025), .46, piel=.24, escala=520),
                blanco_frio=liso("F_blanco_frio", (.71, .72, .73), .36, piel=.14, escala=420, barniz=.12, brillo_barniz=.22))


def taller(n):
    t = Foto(n)
    t.m.update(mas())
    return t


def lado(xs, y, z, s=1):
    """Marco sobre un costado, mirando hacia fuera."""
    return T(s * (xs + .0003), y, z) @ Matrix.Rotation(s * math.pi / 2, 4, "Z") @ F


def asa(t, X, largo, sal=.032, r=.0048, mat="zincado"):
    """Asa de varilla: pletinas, y barra paralela a la pared del equipo. +Z local hacia fuera, a lo largo de Y local."""
    for s in (-1, 1):
        t.placa(mat, .018, .030, .0022, .004, X @ T(0, s * largo / 2, 0), canto=.0005, seg=2)
    t.cable(mat, [X @ Vector((0, s * largo / 2, z)) for s, z in ((-1, .001), (-1, sal), (1, sal), (1, .001))], r, codo=.012, lados=20, paso=.004)


def tapon(t, X, r=.0155, mat="plastico"):
    """Pasacables ciego: base, cuello y tapa moleteada."""
    t.torno(mat, [(r, 0), (r * 1.04, .0006), (r * 1.04, .005), (r * .86, .0058), (r * .86, .008)], X, 44)
    t.torno(mat, [(r * .94, .0078), (r, .0086), (r, .0190), (r * .92, .0210), (.0001, .0212)], X, 72, (20, .05, .0088, .0186))


def antena(t, X, k=1.0):
    """Módulo inalámbrico enchufado: caja y mástil, a lo largo de +Z local."""
    t.placa("plastico", .034 * k, .026 * k, .058 * k, .006 * k, X, canto=.004 * k)
    t.torno("plastico", [(.0085 * k, .056 * k), (.0085 * k, .066 * k), (.0070 * k, .070 * k), (.0064 * k, .128 * k), (.0050 * k, .131 * k), (.0001, .1315 * k)], X, 28)
    return X @ Vector((0, 0, .10 * k))


def tecla(t, V, x, y, z, r=.0042, mat="serigrafia"):
    t.torno(mat, [(r, 0), (r, .0001), (r * .82, .0001), (r * .82, 0)], V @ T(x, y, z), 28)


def panel_negro(t, V, w, h, r, prof=.0026):
    t.placa("hueco", w + .0028, h + .0028, .0002, r + .0013, V, canto=.0001, seg=1)
    t.placa("vidrio_negro", w, h, prof, r, V, canto=min(.0014, prof * .5), seg=5, n=14)
    return prof


def lcd(t, V, foto, w, h, x, y, z, nombre, r=.0015, fuerza=.82, apagado=(.030, .034, .036)):
    t.calco(emisor(nombre, "pantalla", fuerza, apagado=apagado, rug=.08, foto=foto, barniz=1), w, h, V @ T(x, y, z + .0002), r=r)


def led():
    return emisor("F_luz", "luz", 4.0, apagado=(.115, .12, .13), rug=.3)


def testigo(t, luz, V, x, y, z, r=.0022):
    t.torno(luz, [(r, 0), (r, .0003), (r * .7, .0005), (.0001, .0005)], V @ T(x, y, z), 24)


def junta(t, W, prof, zf, z, canto, curva, g=.0016):
    """Unión fina entre dos tapas enrasadas: una línea oscura que sigue el perfil del canto."""
    p = [(W/2 + .0002, zf + .001)] + [(W/2 + .0002 - canto * curva * (1 - math.cos(a)), zf + prof + .0002 - canto * (1 - math.sin(a))) for a in [math.pi / 2 * i / 12 for i in range(13)]]
    p += [(-x, y) for x, y in p[::-1]]
    t.loft("hueco", [[(x, -y, z + s * g / 2) for x, y in p] for s in (-1, 1)])


def frente(W, H, D, zc=0.0, m=.010):
    """Zona del frente donde una vista puede pintar el nivel de carga."""
    a, b = W/2 - m, H/2 - m
    return [(-a, -D, zc - b), (a, -D, zc - b), (a, -D, zc + b), (-a, -D, zc + b)]


def ficha(nombre, m, tipo, marca, series, ids, generica, anclas, aprox=(), **kw):
    d = dict(nombre=nombre, medidas=m, muro=.0004, catalogo=dict(type=tipo, brand=marca),
             variante=dict(marca=marca, series=series, catalogoIds=ids, catalogoIdsAproximados=list(aprox), generica=generica), anclas=anclas)
    d.update(kw)
    return d


HIB, RED, BPA, BRA = "inversor-hibrido", "inversor-red", "bateria-pared", "bateria-apilable"


# ================================================================ Inversores
def luxpower_lxp():
    """Mitad blanca y mitad negra, módulo de vidrio bajo con pantalla clara, asas de varilla y tres pasacables en el costado."""
    W, H, D = .520, .870, .285
    t = taller("lxp")
    t.caja("zinc", (0, -.003, .20), (.36, .006, .12), .001)
    t.placa("grafito", W - .040, H - .050, .100, .012, F @ T(0, 0, .006), canto=.003)
    xl = (W - .040) / 2
    for z in (.30, .20, .10):
        X = lado(xl, -.056, z)
        ventilador(t, X, .036)
    for i in range(14):
        t.placa("hueco", .070, .0050, .0004, .0024, lado(xl, -.056, -.06 - i * .0125), canto=.0001, seg=1)
    zf, hue = .104, .0024
    cs = H / 4 + hue / 4
    t.placa("hueco", W - .012, H - .012, .006, .014, F @ T(0, 0, zf - .001), canto=.0004)
    for m, c, rr in (("blanco_frio", cs, (.017, .017, .002, .002)), ("negro_mate", -cs, (.002, .002, .017, .017))):
        t.tapa(m, W, H/2 - hue/2, D - zf - .004, rr, F @ T(0, c, zf + .004), canto=.0055, seg=8, n=12, curva=1.1)
    t.placa("hueco", W - .012, .012, D - zf - .010, .001, F @ T(0, 0, zf), canto=.0004)
    V, luz = F @ T(0, .130, D), led()
    p = panel_negro(t, V, .162, .130, .0050)
    lcd(t, V, "lcd-claro.png", .0960, .0600, -.0060, .0100, p, "F_lcd_claro")
    for i in range(4):
        tecla(t, V, -.045 + i * .026, -.0430, p)
    for i in range(3):
        testigo(t, luz, V, .0620, .0300 - i * .0200, p)
        t.placa("serigrafia", .0100, .0016, .0001, .0004, V @ T(.0620, .0240 - i * .0200, p), canto=.00003, seg=1, n=2)
    xs, y = W / 2, -.190
    for s in (-1, 1):
        asa(t, lado(xs, y, .110, s), .130)
    pc = []
    for z in (-.075, -.220, -.362):                                    # pasacables del costado derecho
        X = lado(xs, y, z)
        tapon(t, X, .0190)
        pc.append(X @ Vector((0, 0, .021)))
    for z in (.36, .24, -.02, -.29, -.41):
        torx(t, (xs, -.130, z), (1, 0, 0), .0038)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .060, .0866, lado(xs, -.196, .300))
    X = lado(xs, y, .052, -1)                                          # costado izquierdo: seccionador, tapón y módulo inalámbrico
    t.placa("plastico", .046, .046, .026, .006, X @ T(0, 0, 0), canto=.003)
    t.placa("plastico", .014, .040, .018, .004, X @ T(0, 0, .024) @ Matrix.Rotation(.6, 4, "Z"), canto=.003)
    tapon(t, lado(xs, y, -.060, -1), .0190)
    t.placa("plastico", .040, .052, .034, .005, lado(xs, y, -.135, -1), canto=.003)
    an = antena(t, T(-xs - .022, y, -.155) @ ABAJO, .85)
    b = [prensa(t, (x, y, -H/2), (0, 0, -1), k, "plastico") for x, k in ((-.170, 1.6), (-.110, 1.6), (-.040, 1.1), (.010, 1.1), (.080, 2.0), (.160, 2.0))]
    t.fin()
    return ficha("Híbrido blanco y negro, pantalla baja", [520, 870, 285], "inverter", "LuxpowerTek", ["LXP-LB-US", "GEN-LB-US"],
                 ["eq-inv-luxpowertek-lxp-lb-us-12k", "eq-inv-luxpower-8k", "eq-inv-luxpower-10k"], HIB,
                 dict(pantalla=(-.006, -D - .003, .140), luz=(.062, -D - .003, .140), bateria=(b[0] + b[1]) / 2, paneles=(b[2] + b[3]) / 2, calle=pc[0], generador=pc[1], casa=pc[2], antena=an),
                 aprox=["eq-inv-luxpowertek-gen-lb-us-16k"], apoyo="pared")


def luxpower_sna():
    """Cuerpo plano, tapa inferior negra y mando en píldora con pantalla monocroma y botones redondos."""
    W, H, D = .450, .650, .150
    t = taller("sna")
    t.caja("zinc", (0, -.003, .14), (.30, .006, .10), .001)
    t.placa("gris_claro", W - .016, H - .016, .074, .012, F @ T(0, 0, .006), canto=.002)
    xl = (W - .016) / 2
    for i in range(18):
        t.placa("hueco", .044, .0044, .0004, .0021, lado(xl, -.044, .27 - i * .0105), canto=.0001, seg=1)
    zf, corte = .080, -.117
    hs, hi = H/2 - corte - .001, corte + H/2 - .001
    t.placa("hueco", W - .012, H - .012, .005, .012, F @ T(0, 0, zf - .002), canto=.0004)
    t.placa("hueco", W - .012, .010, D - zf - .008, .001, F @ T(0, corte, zf), canto=.0004)
    t.tapa("blanco_frio", W, hs, D - zf - .003, (.022, .022, .0016, .0016), F @ T(0, corte + .001 + hs/2, zf + .003), canto=.0070, seg=8, curva=1.2)
    t.tapa("negro_mate", W, hi, D - zf - .003, (.0016, .0016, .022, .022), F @ T(0, corte - .001 - hi/2, zf + .003), canto=.0070, seg=8, curva=1.2)
    V, luz = F @ T(0, .008, D), led()
    TA.Q.pildora(t, .210, .084, V, .0026, mat="vidrio_negro")
    lcd(t, V, "lcd-mono.png", .0760, .0465, -.0330, .0020, .0026, "F_lcd_mono")
    for x, y, r in ((.0420, 0, .0135),):
        t.torno("plastico", [(r, 0), (r, .0016), (r * .9, .0024), (.0001, .0024)], V @ T(x, y, .0024), 48)
        t.arandela("plata", r * 1.1, .0007, V @ T(x, y, .0028), 56, 8)
    for x, y in ((.0180, .0160), (.0180, -.0160), (.0660, .0160), (.0660, -.0160)):
        t.torno("plastico", [(.0062, 0), (.0062, .0012), (.0055, .0018), (.0001, .0018)], V @ T(x, y, .0024), 36)
        t.arandela("plata", .0066, .0004, V @ T(x, y, .0028), 40, 6)
    for i in range(3):
        testigo(t, luz, V, .0310 + i * .0110, .0300, .0026, .0019)
    xs, y = W / 2, -.115
    for s in (-1, 1):                                                  # pestañas de sujeción blancas
        t.placa("blanco_mate", .046, .012, .020, .003, lado(xs - .001, y, .100, s), canto=.003)
        t.placa("blanco_mate", .046, .034, .004, .004, lado(xs - .001, y, .091, s) @ T(0, 0, .018), canto=.0015)
    mando(t, lado(xs, y, -.262), .0165)
    for z in (.26, .02, -.16, -.305):
        torx(t, (xs, -.100, z), (1, 0, 0), .0034)
    t.placa("plastico", .040, .046, .032, .005, lado(xs, y, -.215, -1), canto=.003)
    an = antena(t, T(-xs - .018, y, -.232) @ ABAJO, .72)
    zb = -H/2 + .002
    pv = [mc4(t, (x, y, zb), (0, 0, -1)) for x in (-.180, -.154, -.122, -.096)]
    b = [prensa(t, (x, y, zb), (0, 0, -1), 1.5, "plastico") for x in (-.048, -.004)]
    c = [prensa(t, (x, y, zb), (0, 0, -1), 1.25, "plastico") for x in (.052, .100, .148)]
    t.fin()
    return ficha("Híbrido compacto con mando en píldora", [450, 650, 150], "inverter", "LuxpowerTek", ["SNA-US"], ["eq-inv-luxpower-sna-us-6k"], HIB,
                 dict(pantalla=(-.033, -D - .003, .010), luz=(.042, -D - .003, .038), paneles=(pv[1] + pv[2]) / 2, bateria=(b[0] + b[1]) / 2, calle=c[0], casa=c[1], generador=c[2], antena=an, seccionador=lado(xs, y, -.262) @ Vector((0, 0, .03))), apoyo="pared")


def deye(us=False):
    """Frente blanco de esquinas amplias con junta fina, módulo negro casi cuadrado de cuatro relojes y cuerpo trasero oscuro."""
    W, H, D = .386, .6065, .240
    t = taller("deye")
    t.caja("zinc", (0, -.003, .12), (.26, .006, .16), .001)
    t.placa("grafito", W - .040, H - .070, .110, .010, F @ T(0, .012, .008), canto=.003)
    xl = (W - .040) / 2
    for i in range(33):
        t.caja("grafito", (-.150 + .30 * i / 32, -.060, .012 + (H - .070) / 2 + .006), (.0024, .090, .016), .0006, 1)
    for z in (.185, .080):
        ventilador(t, lado(xl, -.062, z), .038)
    for i in range(9):
        t.caja("grafito", (xl + .005, -.060, -.02 - i * .018), (.014, .092, .0028), .0008, 1)
    z0 = .116
    t.placa("grafito", W - .012, H - .012, .040, .034, F @ T(0, 0, z0), canto=.0015)
    t.placa("hueco", W - .018, H - .018, .006, .032, F @ T(0, 0, z0 + .038), canto=.0004)
    zf, corte = .158, -.116 if us else -.121
    t.tapa("blanco", W, H, D - zf, (.042,) * 4, F @ T(0, 0, zf), canto=.0125, seg=12, n=18, curva=1.2)
    junta(t, W, D - zf, zf, corte, .0125, 1.2)
    zp = .092 if us else .030
    V, luz = F @ T(0, zp, D), led()
    p = panel_negro(t, V, .132, .140, .0060)
    lcd(t, V, "lcd-relojes.png", .0790, .0658, 0, .0140, p, "F_lcd_relojes")
    for i in range(4):
        tecla(t, V, -.0345 + i * .023, -.0470, p, .0050)
        testigo(t, luz, V, -.0345 + i * .023, -.0325, p, .0019)
    xs = (W - .012) / 2
    for z in (.225, .02, -.225):
        torx(t, (xs, -z0 - .020, z), (1, 0, 0), .0036)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .050, .0722, lado(xl, -.062, -.215))
    X = lado(xl, -.075, .02, -1)                                       # seccionador en el costado izquierdo
    t.placa("plastico", .060, .070, .020, .006, X, canto=.003)
    mando(t, X @ T(0, 0, .020), .0165, placa=False, mat="plastico")
    zb, y = -H/2 + .010, -.150
    t.placa("grafito", W - .070, .080, .012, .008, T(0, y, zb + .004) @ ABAJO, canto=.002)
    zc = zb - .007
    if us:                                                             # serie americana: tubo rígido, pasos más grandes
        b = [prensa(t, (x, y, zc), (0, 0, -1), 2.0, "plastico") for x in (-.140, -.084)]
        pv = [mc4(t, (x, y + d, zc), (0, 0, -1)) for x in (-.040, -.014) for d in (-.015, .015)]
        c = [prensa(t, (x, y, zc), (0, 0, -1), 1.75, "plastico") for x in (.028, .080, .134)]
    else:
        b = [prensa(t, (x, y, zc), (0, 0, -1), 1.55, "plastico") for x in (-.146, -.104)]
        pv = [mc4(t, (x, y + d, zc), (0, 0, -1)) for x in (-.066, -.040) for d in (-.015, .015)]
        c = [prensa(t, (x, y, zc), (0, 0, -1), 1.25, "plastico") for x in (-.004, .034, .072, .108)]
        tapon(t, T(.146, y, zc) @ ABAJO, .013)
    t.fin()
    a = dict(pantalla=(0, -D - .003, zp + .014), luz=(0, -D - .003, zp - .0325), bateria=(b[0] + b[1]) / 2, paneles=(pv[0] + pv[3]) / 2, calle=c[0], casa=c[1], generador=c[2], ventilacion=(xl, -.062, .132), seccionador=X @ Vector((0, 0, .05)))
    if us:
        return ficha("Híbrido blanco de fase dividida, módulo negro alto", [386, 607, 240], "inverter", "Deye", ["SUN-SG05LP2-US"], ["eq-inv-deye-sun-10k-sg05lp2-us-sm3", "eq-inv-deye-sun-12k-sg05lp2-us-sm3"], HIB, a, apoyo="pared")
    return ficha("Híbrido blanco, módulo negro centrado", [386, 607, 240], "inverter", "Deye", ["SUN-SG05LP1-EU", "SUN-SG03LP1-EU"], ["eq-inv-deye-sun-7k-sg05lp1-eu-sm2", "eq-inv-deye-sun-7-6k-sg05lp1-eu-sm2", "eq-inv-deye-sun-8k-sg05lp1-eu-sm2"], HIB, a,
                 aprox=["eq-inv-deye-sun-3-6k-sg03lp1-eu", "eq-inv-deye-sun-5k-sg03lp1-eu", "eq-inv-deye-sun-6k-sg03lp1-eu"], apoyo="pared")


def weco(xts=False):
    """Chapa azul acero de canto vivo con tornillos a la vista y una línea de luz vertical; ventiladores y seccionador rojo a la izquierda."""
    W, H, D = (.450, .846, .280) if xts else (.430, .710, .225)
    t = taller("weco")
    k = D / .225
    t.caja("zinc", (0, -.003, .10), (.32, .006, .14), .001)
    z0 = .098 * k
    t.placa("acero_oscuro", W - .050, H * .80, z0 - .006, .008, F @ T(0, H * .06, .006), canto=.002)
    xl = (W - .050) / 2
    for i in range(int(H * .74 / .0125)):                              # aletas del disipador
        t.caja("acero_oscuro", (xl + .006, -z0 / 2, H * .43 - i * .0125), (.016, z0 - .020, .0024), .0006, 1)
    zf, corte = z0 + .004, (-.072 if xts else -.190)
    t.placa("acero_oscuro", W, H, .030, .012, F @ T(0, 0, z0 - .002), canto=.001)
    za = z0 + .029
    t.placa("hueco", W - .010, H - .010, .004, .010, F @ T(0, 0, za - .001), canto=.0004)
    hs, hi = H/2 - corte - .001, corte + H/2 - .001
    t.placa("hueco", W - .012, .010, D - za - .006, .001, F @ T(0, corte, za), canto=.0004)
    t.tapa("azul_acero", W, hs, D - za - .002, (.014, .014, .001, .001), F @ T(0, corte + .001 + hs/2, za + .002), canto=.0032, seg=6)
    t.tapa("azul_acero", W, hi, D - za - .002, (.001, .001, .014, .014), F @ T(0, corte - .001 - hi/2, za + .002), canto=.0032, seg=6)
    luz = emisor("F_luz", "luz", 4.0, apagado=(.30, .32, .34), rug=.35)
    a, b_ = (.085, .325) if xts else (-.040, .240)
    V = F @ T(0, (a + b_) / 2, D)
    t.placa("hueco", .0092, b_ - a + .005, .0002, .0045, V, canto=.0001, seg=1)
    t.placa(luz, .0052, b_ - a, .0010, .0025, V, canto=.0004, seg=2)
    x = W/2 - .016
    zs = [H/2 - .018, corte + .52 * hs, corte + .016, corte - .016, -H/2 + .018] + ([corte - .5 * hi] if xts else [])
    for z in zs:
        for s in (-1, 1):
            t.torno("hueco", [(.0066, 0), (.0066, .0002), (.0001, .0002)], T(s * x, -D, z) @ F, 28)
            torx(t, (s * x, -D - .0002, z), (0, -1, 0), .0052)
    xs, y = W / 2, -(z0 + .013)
    for z in (H * .40, H * .15, -H * .12, -H * .38):
        torx(t, (xs, y, z), (1, 0, 0), .0036)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .060, .0866, lado(xs, -(za + D) / 2, H * .30))
    for z in ((-.250, -.365) if xts else (-.262, -.312)):              # tomas ciegas del costado derecho
        tapon(t, lado(xs, -(za + D) / 2, z), .0130)
    for i in range(4):                                                 # costado izquierdo
        ventilador(t, lado(xl + .014, -z0 / 2 - .002, H * .39 - i * .086, -1), .0360)
    zr = .055 if xts else -.095
    mando(t, lado(xs, -(za + D) / 2, zr, -1), .0205, placa=False)
    X = lado(xs, -(za + D) / 2, zr - .070, -1)
    t.torno("plastico", [(.0165, 0), (.0170, .0008), (.0170, .006), (.0155, .0075), (.0118, .0076)], X, 48)
    t.torno("rojo", [(.0112, .0060), (.0112, .0120), (.0100, .0135), (.0001, .0138)], X, 40)
    zb, yb = -H/2, -(za + D) / 2 + .010
    P = prensa(t, (-W/2 + .070, yb, zb), (0, 0, -1), 2.7, "plata")
    q = [prensa(t, (-W/2 + .150 + i * .044, yb, zb), (0, 0, -1), 1.45, "plata") for i in range(5)]
    q2 = [prensa(t, (-W/2 + .172 + i * .044, yb + .036, zb), (0, 0, -1), 1.15, "plata") for i in range(4)]
    t.fin()
    m = [round(v * 1000) for v in (W, H, D)]
    an = dict(luz=(0, -D - .001, (a + b_) / 2), bateria=P, paneles=(q[0] + q2[0]) / 2, calle=q[2], casa=q[3], generador=q[4], seccionador=lado(xs, -(za + D) / 2, zr, -1) @ Vector((0, 0, .03)), ventilacion=(-xl - .02, -z0 / 2, H * .24))
    if xts:
        return ficha("Híbrido azul acero grande, línea de luz", m, "inverter", "WeCo", ["XTS"], ["eq-inv-weco-xts-8k", "eq-inv-weco-xts-10k", "eq-inv-weco-xts-12k"], HIB, an, apoyo="pared")
    return ficha("Híbrido azul acero, línea de luz", m, "inverter", "WeCo", ["XT"], ["eq-inv-weco-xt-6k"], HIB, an, apoyo="pared")


def huawei_l1():
    """Cuadrado blanco de esquinas muy redondas con visor en píldora mitad negro, mitad plata."""
    W, H, D = .365, .365, .156
    t = taller("l1")
    t.caja("zinc", (0, -.003, .04), (.22, .006, .12), .001)
    t.placa("gris_claro", W - .014, H - .016, .072, .040, F @ T(0, 0, .008), canto=.003)
    xl = (W - .014) / 2
    for i in range(27):
        t.caja("disipador", (-.140 + .28 * i / 26, -.044, H/2 - .012), (.0022, .060, .014), .0006, 1)
    for i in range(16):
        t.caja("gris_claro", (xl + .001, -.044, .115 - i * .0125), (.008, .062, .0030), .0009, 2)
    t.placa("hueco", W - .014, H - .014, .006, .048, F @ T(0, 0, .079), canto=.0004)
    zf, b = .083, .0035
    R, z1 = .015, D - b
    aro = lambda e: kit.poligono_redondeado(W - 2*e, H - 2*e, max(.056 - e, .004), 18)
    per = [(.0012, zf), (0, zf + .001), (.0006, z1 - R)] + [(.0006 + R * 1.25 * (1 - math.cos(a)), z1 - R + R * math.sin(a)) for a in [math.pi / 2 * i / 12 for i in range(1, 13)]]
    an, e0 = [[(x, y, z) for x, y in aro(e)] for e, z in per], per[-1][0]
    for k in range(1, 17):
        f = 1 - k / 16 * .985
        an.append([(x * f, y * f, z1 + abomba(x * f, y * f, W/2 - e0, H/2 - e0, b)) for x, y in aro(e0)])
    t.loft("blanco_frio", an, F)
    V, luz = F @ T(0, .004, D - .0004), led()
    w, h = .096, .046
    t.placa("hueco", w + .0024, h + .0024, .0003, h/2 + .0011, V, canto=.0001, seg=1, n=18)
    t.tapa("plata", w, h/2 - .0002, .0022, (.0004, .0004, h/2 - .0005, h/2 - .0005), V @ T(0, -h/4, 0), canto=.0008, seg=3, n=18)
    t.tapa("vidrio_negro", w, h/2 - .0002, .0022, (h/2 - .0005, h/2 - .0005, .0004, .0004), V @ T(0, h/4, 0), canto=.0008, seg=3, n=18)
    for x in (-.0130, 0, .0130):
        t.placa(luz, .0070, .0022, .0003, .0010, V @ T(x, .0120, .0021), canto=.0001, seg=1, n=5)
    for z in (.10, -.10):
        torx(t, (xl + .0045, -.044, z + .035), (1, 0, 0), .0034)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .040, .0578, lado(xl, -.046, -.115))
    zb, y = -H/2 + .010, -.050
    t.placa("plastico", .270, .054, .014, .006, T(0, y, zb + .004) @ ABAJO, canto=.002)
    zc = zb - .009
    pv = [mc4(t, (x, y, zc), (0, 0, -1)) for x in (-.118, -.094, -.066, -.042)]
    ba = [mc4(t, (x, y, zc), (0, 0, -1)) for x in (-.010, .014)]
    ca = prensa(t, (.056, y, zc), (0, 0, -1), 1.55, "plastico")
    at = antena(t, T(.106, y, zc) @ ABAJO, .95)
    t.fin()
    return ficha("Híbrido cuadrado con visor en píldora", [365, 365, 156], "inverter", "Huawei", ["SUN2000 KTL-L1", "SUN2000 KTL-M1", "SUN2000 LC0"],
                 [f"eq-inv-huawei-sun2000-{p}ktl-l1" for p in ("2", "3", "3-68", "4", "4-6", "5", "6")], HIB,
                 dict(luz=(0, -D - .002, .016), pantalla=(0, -D - .002, .004), paneles=(pv[1] + pv[2]) / 2, bateria=(ba[0] + ba[1]) / 2, calle=ca, casa=ca, antena=at),
                 aprox=["eq-inv-huawei-sun2000-8ktl-m1", "eq-inv-huawei-sun2000-10ktl-m1", "eq-inv-huawei-sun2000-8k-lc0", "eq-inv-huawei-sun2000-10k-lc0"], apoyo="pared")


def solis_s6():
    """Frente abombado de cantos superior e inferior en arco, con mando negro enmarcado en naranja."""
    W, H, D = .310, .543, .160
    t = taller("s6")
    t.caja("zinc", (0, -.003, .10), (.20, .006, .14), .001)
    t.placa("gris_perla", W - .036, H - .080, .076, .010, F @ T(0, .002, .006), canto=.003)
    xl = (W - .036) / 2
    for i in range(31):
        t.caja("disipador", (-.125 + .25 * i / 30, -.042, (H - .080) / 2 + .006), (.0022, .062, .014), .0006, 1)
    for z in (.18, .02, -.17):
        torx(t, (xl, -.050, z), (1, 0, 0), .0038)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .046, .0664, lado(xl, -.044, .100))
    g, n = .024, 26                                                    # flecha del arco
    ch = H/2 - g
    R = (W*W/4 + g*g) / (2*g)
    arco = lambda x: ch - (R - g) + math.sqrt(R*R - x*x)
    r = .012
    cx = W/2 - r
    cz = arco(cx) - r * 1.05
    cont = [(W/2 * math.cos(0) - r + r * math.cos(a), cz + r * math.sin(a)) for a in [math.radians(4 + 74 * i / 8) for i in range(9)]]
    q = cont[-1][0]
    cont += [(x, arco(x)) for x in [q - 2*q * i / n for i in range(1, n)]]
    cont += [(-x, z) for x, z in cont[:9][::-1]]
    cont += [(-x, -z) for x, z in cont]
    aro = lambda e: [(x * (W/2 - e) / (W/2), z * (H/2 - e) / (H/2)) for x, z in cont]
    zf, b, rc = .078, .020, .013
    pan = lambda x: b * (1 - abs(x / (W/2)) ** 2.0)                    # abombado de lado a lado
    z1 = D - b
    per = [(.0020, zf), (0, zf + .0015), (.0004, z1 - rc)] + [(.0004 + rc * 1.1 * (1 - math.cos(a)), z1 - rc + rc * math.sin(a)) for a in [math.pi / 2 * i / 10 for i in range(1, 11)]]
    e0 = per[-1][0]
    an = [[(x, z, y + pan(x) * max(0, (y - zf) / (z1 - zf)) ** 3) for x, z in aro(e)] for e, y in per]
    for k in range(1, 21):
        f = 1 - k / 20 * .985
        an.append([(x * f, z * f, z1 + pan(x * f)) for x, z in aro(e0)])
    t.loft("blanco_frio", an, F)
    t.loft("hueco", [[(x, z, y) for x, z in aro(.010)] for y in (zf - .004, zf + .002)], F)
    zp = -.128
    V, luz = F @ T(0, zp, z1 + pan(.064) + .0014), led()
    t.placa("naranja", .128, .098, .0052, .0080, V, canto=.0018, seg=5)
    p = .0056
    t.placa("negro_mate", .117, .078, p, .0050, V @ T(0, .0045, 0), canto=.0006, seg=3)
    lcd(t, V, "lcd-renglones.png", .0720, .0188, 0, .0110, p, "F_lcd_renglones", fuerza=.75, apagado=(.060, .072, .040))
    t.placa("hueco", .0760, .0226, .0001, .0012, V @ T(0, .0110, p), canto=.00005, seg=1, n=3)
    for i in range(3):
        testigo(t, luz, V, -.0300 + i * .0300, .0330, p, .0022)
        t.placa("serigrafia", .0130, .0015, .0001, .0004, V @ T(-.0300 + i * .0300, .0280, p), canto=.00003, seg=1, n=2)
    for i in range(4):
        t.torno("plastico", [(.0052, 0), (.0052, .0008), (.0045, .0013), (.0001, .0013)], V @ T(-.0390 + i * .0260, -.0160, p), 32)
        t.arandela("tinta_clara", .0056, .0003, V @ T(-.0390 + i * .0260, -.0160, p + .0002), 32, 6)
    zb, y = -H/2 + .040, -.052
    t.placa("plastico", .230, .050, .020, .006, T(0, y, zb + .006) @ ABAJO, canto=.002)
    zc = zb - .013
    pv = [mc4(t, (x, y, zc), (0, 0, -1)) for x in (-.096, -.074, -.048, -.026)]
    mando(t, T(.012, y - .026, zc + .004) @ F, .0095, placa=False, mat="plastico")
    t.torno("plastico", [(.0125, 0), (.0125, .026), (.0105, .030), (.0001, .0302)], T(.052, y, zc) @ ABAJO, 40)
    ca = prensa(t, (.092, y, zc), (0, 0, -1), 1.7, "plastico")
    t.fin()
    return ficha("Inversor de red en arco, mando naranja", [310, 543, 160], "inverter", "Solis", ["S6-GR1P"], [f"eq-inv-solis-s6-gr1p{p}k" for p in ("2-5", "3", "3-6", "4", "4-6", "5", "6")], RED,
                 dict(pantalla=(0, -D, zp + .011), luz=(0, -D, zp + .033), paneles=(pv[1] + pv[2]) / 2, calle=ca, casa=ca, antena=(.052, y, zc - .03)), apoyo="pared")


# ================================================================ Baterías de pared
def borne(t, X, mat, k=1.0):
    """Borne de potencia sobre un costado o un techo, con funda acodada."""
    t.torno("plastico", [(.0175 * k, 0), (.0180 * k, .0008), (.0180 * k, .005), (.0150 * k, .0060)], X, 44)
    t.torno(mat, [(.0145 * k, .0050), (.0152 * k, .0060), (.0152 * k, .0240), (.0138 * k, .0262), (.0001, .0264)], X, 60, (16, .05, .0062, .0236))
    return X @ Vector((0, 0, .026 * k))


def deye_f16():
    """Frente gris claro, liso y de canto fino, con visor redondo de base recta y los bornes arriba."""
    W, H, D = .400, .708, .233
    t = taller("f16")
    t.caja("zinc", (0, -.004, .20), (.30, .008, .10), .001)
    t.placa("gris_perla", W - .008, H - .008, D - .034, .010, F @ T(0, 0, .008), canto=.002)
    t.placa("hueco", W - .014, H - .014, .006, .010, F @ T(0, 0, D - .029), canto=.0004)
    t.placa("gris_perla", W, H, .0235, .013, F @ T(0, 0, D - .0235), canto=.0050, seg=8)
    zv, r = .186, .056
    V = F @ T(0, zv, D)
    a0 = math.asin(.83)
    c = lambda q: [(q * math.cos(a), q * math.sin(a)) for a in [-a0 + (math.pi + 2*a0) * i / 60 for i in range(61)]]
    t.loft("hueco", [[(x, y, z) for x, y in c(r + .0014)] for z in (0, .0002)], V, duro=True)
    t.loft("vidrio_negro", [[(x, y, z) for x, y in c(q)] for q, z in ((r, 0), (r, .0016), (r - .0004, .0023), (r - .0014, .0026))], V, duro=True)
    lcd(t, V, "redonda.png", .0820, .0820, 0, .0030, .0026, "F_redonda", r=.040, fuerza=1.0, apagado=(.004, .005, .007))
    luz = led()
    for i in range(3):
        testigo(t, luz, V, -.009 + i * .009, -.0405, .0026, .0017)
    xs = (W - .008) / 2
    for z in (.31, .02, -.31):
        for y in (-.030, -.180):
            torx(t, (xs, y, z), (1, 0, 0), .0034)
    for s in (-1, 1):
        X = lado(xs, -.105, .180, s)
        t.placa("negro", .110, .040, .0016, .018, X, canto=.0008)
        t.placa("hueco", .096, .026, .0003, .013, X @ T(0, 0, .0016), canto=.0001, seg=1)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .060, .0866, lado(xs, -.105, .045))
    zt, y = H/2 - .006, -.110
    U = lambda x, yy=y: T(x, yy, zt)
    t.placa("negro", .260, .080, .004, .008, U(.0) @ T(0, 0, .001), canto=.0015)
    b = [borne(t, U(x) @ T(0, 0, .004), m, 1.15) for x, m in ((.052, "rojo"), (.096, "rojo"), (-.052, "plastico"), (-.096, "plastico"))]
    for i in range(3):
        rj45(t, U(-.020 + i * .020) @ T(0, 0, .005))
    t.fin()
    return ficha("Batería de pared gris con visor redondo", [400, 708, 233], "battery", "Deye", ["SE-F"], ["eq-bat-deye-se-f16"], BPA,
                 dict(pantalla=(0, -D - .003, zv), luz=(0, -D - .003, zv - .0405), inversor=(b[0] + b[2]) / 2, comunicacion=(0, y, zt + .006)), apoyo="pared", zonas=dict(carga=frente(W, H, D)))


def deye_rw():
    """Delgada: caja gris oscura, frente blanco con una franja vertical hundida, asas de varilla y bornes al costado."""
    W, H, D = .460, .720, .143
    t = taller("rw")
    t.caja("zinc", (0, -.003, .18), (.34, .006, .10), .001)
    t.placa("gris", W - .020, H - .020, D - .034, .004, F @ T(0, 0, .008), canto=.0015)
    t.placa("hueco", W - .024, H - .024, .006, .004, F @ T(0, 0, D - .028), canto=.0004)
    t.placa("blanco", W, H, .0225, .009, F @ T(0, 0, D - .0225), canto=.0036, seg=6)
    V, luz = F @ T(0, 0, D), led()
    zc, h = .040, .470
    t.placa("gris_perla", .0310, h + .003, .0002, .0025, V @ T(0, zc, 0), canto=.0001, seg=1)
    t.placa("blanco_liso", .0270, h, .0006, .0020, V @ T(0, zc, 0), canto=.0003, seg=2)
    for i in range(6):
        testigo(t, luz, V, 0, .140 - i * .0110, .0006, .0021)
    tecla(t, V, 0, .158, .0007, .0042)
    xs = (W - .020) / 2
    for s in (-1, 1):
        asa(t, lado(xs, -.060, .115, s), .100, .030)
    for z in (.33, .20, .02, -.16, -.33):
        torx(t, (xs, -.090, z), (1, 0, 0), .0032)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .052, .0751, lado(xs, -.056, -.045))
    for i in range(10):
        t.placa("hueco", .060, .0045, .0004, .0021, lado(xs, -.056, -.16 - i * .011), canto=.0001, seg=1)
    b = [borne(t, lado(xs, -.058, z, -1), m) for z, m in ((.300, "rojo"), (.252, "plastico"))]
    c = [borne(t, lado(xs, -.058, z), m) for z, m in ((.300, "rojo"), (.252, "plastico"))]
    for s in (-1, 1):
        t.caja("gris", (s * .150, -.060, -H/2 + .004), (.050, .080, .014), .002, 2)
    t.fin()
    return ficha("Batería de pared delgada con franja", [460, 720, 143], "battery", "Deye", ["RW-M6.1"], [], BPA,
                 dict(luz=(0, -D - .002, .112), inversor=(c[0] + c[1]) / 2, comunicacion=(c[1] + Vector((0, 0, -.04)))), apoyo="pared", zonas=dict(carga=frente(W, H, D)))


def gema(modo):
    """Familia de cuerpo blanco liso con botón redondo y visor vertical en píldora: PowerGem Plus y Luxpower de pared."""
    W, H, D = dict(pie=(.475, .900, .238), lux=(.450, .680, .1715))[modo]
    t = taller("gema")
    zc = H/2 + .034
    C = T(0, 0, zc)
    mat = "blanco_frio"
    t.placa("gris_claro", W - .012, H - .012, .040, .012, C @ F @ T(0, 0, .006), canto=.002)
    t.placa("hueco", W - .016, H - .016, .006, .012, C @ F @ T(0, 0, .044), canto=.0004)
    t.placa(mat, W, H, D - .049, .020, C @ F @ T(0, 0, .049), canto=.0100, seg=12)
    V = C @ F @ T(0, 0, D)
    luz = led()
    lux = modo == "lux"
    y0, h, w = (.036, .212, .030) if lux else (.040, .292, .032)
    t.placa("hueco", w + .0030, h + .0030, .0002, w/2 + .0014, V @ T(0, y0, 0), canto=.0001, seg=1, n=16)
    t.placa("gris", w, h, .0018, w/2 - .0001, V @ T(0, y0, 0), canto=.0008, seg=3, n=16)
    n = 8 if lux else 7
    for i in range(n):
        t.placa(luz, .0066, h / n * .56, .0004, .0024, V @ T(0, y0 + h/2 - h * (i + .5 + .12) / (n + .24), .0017), canto=.0001, seg=1, n=5)
    yb = y0 + h/2 + (.034 if lux else .044)
    t.arandela("plata", .0112, .0011, V @ T(0, yb, .0006), 48, 8)
    t.torno("aluminio_x" if not lux else "plastico", [(.0100, 0), (.0100, .0022), (.0090, .0030), (.0001, .0028)], V @ T(0, yb, 0), 44)
    xs = W / 2
    X = lambda y, z, s=1: C @ lado(xs, y, z, s)
    ym = -(D + .049) / 2
    for z in (H * .30,):                                               # rejilla redonda de taladros
        for i in range(7):
            for j in range(7):
                u, v = (i - 3) * .0085, (j - 3) * .0085
                if u*u + v*v < .029**2:
                    t.torno("hueco", [(.0029, .0001), (.0001, .0001)], X(ym, z) @ T(u, v, 0), 14)
    t.placa("gris_claro", .084, .058, .0014, .006, X(ym, H * .055), canto=.0006, seg=2)      # asa embutida
    t.placa("hueco", .070, .032, .0003, .004, X(ym, H * .055) @ T(0, .004, .0014), canto=.0001, seg=1)
    t.placa("gris_claro", .070, .009, .0036, .003, X(ym, H * .055) @ T(0, .0165, .0012), canto=.0014)
    t.placa("gris_claro", .110, .190 if not lux else .150, .0024, .006, X(ym, -H * .25), canto=.0010, seg=2)
    b = [borne(t, X(ym + .022, -H * .25 + z) @ T(0, 0, .0024), m, .95) for z, m in ((.042, "rojo"), (-.002, "plastico"))]
    for i in range(3):
        rj45(t, X(ym - .024, -H * .25 + .044 - i * .022) @ T(0, 0, .0026))
    t.placa("negro", .024, .040, .008, .002, X(ym - .024, -H * .25 - .042) @ T(0, 0, .0024), canto=.001)
    for z in (H * .46, H * .16, -H * .10, -H * .46):
        torx(t, C @ Vector((xs, -.066, z)), (1, 0, 0), .0034)
    # Pies de chapa plegada.
    for s in (-1, 1):
        x = s * W * .32
        for q in (-1, 1):
            t.caja("gris_claro", (x + q * .030, -D * .52, .020), (.0030, D * .94, .030), .0008, 1)
        t.caja("gris_claro", (x, -D * .52, .0036), (.063, D * 1.06, .0032), .0008, 1)
        t.caja("gris_claro", (x, -D * .52, .0335), (.063, D * .94, .0030), .0008, 1)
        for y in (-D * .10, -D * .97):
            torx(t, (x, y, .0052), (0, 0, 1), .0050)
    if modo == "pie":                                              # escuadra de anclaje a la pared
        t.caja("gris_claro", (xs + .002, -.030, zc + .02), (.004, .040, .34), .001, 1)
    t.fin()
    an = dict(luz=C @ Vector((0, -D - .003, y0)), inversor=(b[0] + b[1]) / 2, comunicacion=X(ym - .024, -H * .25 + .022) @ Vector((0, 0, .004)), interruptor=C @ Vector((0, -D - .003, yb)))
    m, z = [round(v * 1000) for v in (W, H, D)], dict(carga=frente(W, H, D, zc))
    if lux:
        return ficha("Batería blanca con visor vertical", m, "battery", "LuxpowerTek", ["Li (pared)"], [], BPA, an, aprox=["eq-bat-luxpower-li-15e"], zonas=z)
    return ficha("Batería blanca de pie, visor vertical", m, "battery", "HinaESS", ["PowerGem Plus"], ["eq-bat-hinaess-powergem-plus-14-3-kwh"], BPA, an, aprox=["eq-bat-hinaess-hi-15e"], zonas=z)


def powergem_max():
    """Blanca y lisa, con tapa superior aparte, módulo negro pequeño arriba a la derecha y asas a los lados. Colgada, sin sus pies."""
    W, H, D = .445, .900, .230
    t = taller("max")
    t.caja("zinc", (0, -.004, .26), (.34, .008, .10), .001)
    t.caja("zinc", (0, -.004, -.30), (.34, .008, .06), .001)
    t.placa("gris_claro", W - .012, H - .012, .040, .010, F @ T(0, 0, .006), canto=.002)
    t.placa("hueco", W - .016, H - .016, .006, .010, F @ T(0, 0, .044), canto=.0004)
    t.placa("blanco_frio", W, H, D - .049, .012, F @ T(0, 0, .049), canto=.0070, seg=10)
    junta(t, W, D - .049, .049, H/2 - .048, .0070, 1.0)
    V, luz = F @ T(.143, .322, D), led()
    p = panel_negro(t, V, .034, .080, .0110)
    for i in range(5):                                                 # nivel, estado y botón
        t.placa(luz, .0110, .0030, .0004, .0014, V @ T(0, .0240 - i * .0074, p), canto=.0001, seg=1, n=4)
    t.arandela("tinta_clara", .0066, .0004, V @ T(0, -.0240, p), 36, 6)
    t.caja("tinta_clara", (0, -.0215, p + .0002), (.0009, .0060, .0002), 0, 1, V)
    xs, ym = W / 2, -(D + .049) / 2
    X = lambda y, z, s=1: lado(xs, y, z, s)
    for s in (-1, 1):                                                  # asas de los costados
        t.placa("gris_claro", .110, .066, .0060, .006, X(ym, .068, s), canto=.0022)
        t.placa("hueco", .088, .030, .0003, .005, X(ym, .060, s) @ T(0, 0, .0060), canto=.0001, seg=1)
        t.placa("gris_claro", .088, .012, .0090, .004, X(ym, .082, s) @ T(0, 0, .0045), canto=.0030)
        t.placa("negro", .016, .030, .0050, .004, X(-.082, -H/2 + .030, s), canto=.0015)
    t.placa("gris_claro", .110, .190, .0024, .006, X(ym, -H * .25), canto=.0010, seg=2)
    b = [borne(t, X(ym + .022, -H * .25 + z) @ T(0, 0, .0024), m, .95) for z, m in ((.042, "rojo"), (-.002, "plastico"))]
    for i in range(3):
        rj45(t, X(ym - .024, -H * .25 + .044 - i * .022) @ T(0, 0, .0026))
    t.placa("negro", .024, .040, .008, .002, X(ym - .024, -H * .25 - .042) @ T(0, 0, .0024), canto=.001)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .060, .0866, X(ym, .230))
    for z in (H * .47, H * .33, -H * .07, -H * .46):
        for y in (-.066, -D + .026):
            torx(t, (xs, y, z), (1, 0, 0), .0034)
    t.fin()
    return ficha("Batería blanca colgada, módulo negro pequeño", [445, 900, 230], "battery", "HinaESS", ["PowerGem Max"], ["eq-bat-hinaess-16k"], BPA,
                 dict(luz=(.143, -D - .003, .331), pantalla=(.143, -D - .003, .322), interruptor=(.143, -D - .003, .298), inversor=(b[0] + b[1]) / 2, comunicacion=X(ym - .024, -H * .25 + .022) @ Vector((0, 0, .004))),
                 apoyo="pared", zonas=dict(carga=frente(W, H, D)))


def weco_16k():
    """Torre sobre ruedas: frente gris con tornillos en todo el borde, techo y zócalo blancos, costados oscuros y ranura de luz."""
    W, H, D = .480, 1.000, .262
    t = taller("16k")
    zr, zb = .058, .046                                                # ruedas y alto de las tapas
    h = H - zr
    for sx in (-1, 1):
        for y in (-.050, -D + .050):
            x = sx * (W/2 - .075)
            for q in (-1, 1):
                t.torno("goma", [(.022, -.010), (.025, -.008), (.025, .008), (.022, .010), (.0001, .0101)], T(x + q * .014, y, .025) @ hacia((1, 0, 0)), 36)
            t.torno("plastico", [(.016, 0), (.016, .020), (.022, .022), (.022, .030)], T(x, y, .029), 36)
            t.torno("plastico", [(.010, -.024), (.010, .024)], T(x, y, .025) @ hacia((1, 0, 0)), 24)
    for z, alto in ((zr, .038), (H - zb, zb)):
        t.placa("blanco", W, D, alto, .020, T(0, -D/2, z), canto=.010 if z > .5 else .006, seg=8)
    zm, hm = (zr + .038 + H - zb) / 2, H - zb - zr - .038 + .002
    t.placa("azul_acero", W - .010, hm, D - .020, .006, T(0, 0, zm) @ F @ T(0, 0, .006), canto=.001)
    t.placa("hueco", W - .016, hm, .004, .004, T(0, 0, zm) @ F @ T(0, 0, D - .015), canto=.0004)
    hf = hm - .006
    t.placa("gris_calido", W - .010, hf, .0080, .003, T(0, 0, zm) @ F @ T(0, 0, D - .0115), canto=.0012, seg=3)
    V = T(0, 0, zm) @ F @ T(0, 0, D - .0035)
    xb, yb = W/2 - .019, hf/2 - .014
    for x, y in [(s * xb, -yb + 2*yb * i / 7) for s in (-1, 1) for i in range(8)] + [(x, s * yb) for s in (-1, 1) for x in (-xb/3, xb/3)]:
        torx(t, V @ Vector((x, y, 0)), (0, -1, 0), .0044)
    luz = emisor("F_luz", "luz", 4.0, apagado=(.30, .32, .34), rug=.35)
    L = V @ T(-W * .26, hf/2 - .076, 0)
    t.placa("negro", .112, .020, .0016, .0099, L, canto=.0006, seg=2, n=12)
    t.placa(luz, .086, .0046, .0005, .0022, L @ T(0, 0, .0015), canto=.0002, seg=1, n=6)
    xs, ym = (W - .010) / 2, -D/2
    for s in (-1, 1):
        t.placa("negro", .110, .046, .0014, .004, lado(xs, ym, zm + .180, s), canto=.0005, seg=2)
        t.placa("hueco", .096, .032, .0003, .003, lado(xs, ym, zm + .180, s) @ T(0, 0, .0014), canto=.0001, seg=1)
    X = lambda y, z: lado(xs, y, z)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .070, .1011, X(ym, zm + .040))
    for z in (.40, .27, .08, -.10, -.28, -.40):
        for y in (-.024, -D + .034):
            torx(t, (xs, y, zm + z), (1, 0, 0), .0034)
    Y = lambda y, z: lado(xs, y, z, -1)                                # hueco de conexiones arriba a la izquierda
    t.placa("negro", .130, .190, .0020, .006, Y(-.085, zm + hf/2 - .115), canto=.0008, seg=2)
    b = [borne(t, Y(-.060, zm + hf/2 - .060 - i * .048) @ T(0, 0, .002), m) for i, m in enumerate(("rojo", "plastico"))]
    for i in range(3):
        rj45(t, Y(-.118, zm + hf/2 - .056 - i * .022) @ T(0, 0, .0022))
    t.fin()
    return ficha("Batería en torre gris con ruedas", [480, 1000, 262], "battery", "WeCo", ["16K0-LV"], ["eq-bat-weco-16k0-lv"], BPA,
                 dict(luz=L @ Vector((0, 0, .003)), inversor=(b[0] + b[1]) / 2, comunicacion=Y(-.118, zm + hf/2 - .078) @ Vector((0, 0, .004))), zonas=dict(carga=frente(W - .010, hf, D - .0035, zm, .004)))


# ================================================================ Baterías de rack
def doble(t, F_, x, y, mat, k=1.0):
    """Borne doble de rack: bloque de color con dos bocas y sus tornillos."""
    t.placa(mat, .058 * k, .030 * k, .0120 * k, .002, F_ @ T(x, y, 0), canto=.0012, seg=3, n=4)
    for s in (-1, 1):
        t.placa("tinta_clara", .0170 * k, .0150 * k, .0016, .0012, F_ @ T(x + s * .0130 * k, y, .0120 * k), canto=.0004, seg=2, n=3)
        t.torno("hueco", [(.0038 * k, .0001), (.0001, .0001)], F_ @ T(x + s * .0130 * k, y, .0120 * k + .0016), 20)
    for s in (-1, 1):
        t.torno("zincado", [(.0032, 0), (.0032, .0012), (.0001, .0014)], F_ @ T(x + s * .0265 * k, y, .0118 * k), 16)
    return F_ @ Vector((x, y, .014 * k))


def modulo(t, X, luz, tipo):
    """Módulo de rack según la marca. Devuelve positivo y negativo."""
    W, A, D = dict(deye=(.440, .133, .540), lux=(.4526, .165, .481), hina=(.481, .165, .4526))[tipo]
    P, b = X @ F, A - .002
    m = dict(deye="blanco_frio", lux="blanco_frio", hina="negro_mate")[tipo]
    we = .482 if tipo != "hina" else W
    t.placa("gris_claro" if tipo != "hina" else "negro_mate", W - .034, b - .002, D - .010, .002, P @ T(0, 0, -(D - .010)), canto=.0008, seg=2)
    t.placa(m, we, b, .0032, .0025, P, canto=.0008, seg=3)
    z = .0032
    for s in (-1, 1):
        for q in (-1, 1):
            torx(t, P @ Vector((s * (we/2 - .0085), q * (b/2 - .022), z)), (0, -1, 0), .0046)
        x = s * (we/2 - .034)
        h = .050 if tipo == "deye" else .062
        y = 0 if tipo == "deye" else .010
        t.cable("niquel" if tipo == "hina" else "aluminio", [P @ Vector((x, y - h, z - .001)), P @ Vector((x, y - h, .036)), P @ Vector((x, y + h, .036)), P @ Vector((x, y + h, z - .001))], .0046, codo=.012, lados=20, paso=.004)
    N = P @ T(0, 0, z)
    if tipo == "deye":                                                 # tapones negros a la izquierda; rojo y amarillo a la derecha
        for q in (.026, -.022):
            t.torno("plastico", [(.0130, 0), (.0132, .004), (.0112, .005), (.0112, .018), (.0100, .0196), (.0001, .0198)], N @ T(-.158, q, 0), 40)
        r = []
        for q in (.026, -.022):
            t.placa("rojo", .036, .036, .0140, .003, N @ T(.094, q, 0), canto=.0016, seg=3)
            t.torno("hueco", [(.0090, .0001), (.0001, .0001)], N @ T(.094, q, .0140), 28)
            r.append(N @ Vector((.094, q, .015)))
            t.torno("amarillo", [(.0062, 0), (.0062, .009), (.0052, .0100), (.0001, .0102)], N @ T(.140, q, 0), 6)
        t.placa("vidrio_negro", .040, .018, .0014, .002, N @ T(-.010, -.036, 0), canto=.0005, seg=2)
        for i in range(2):
            rj45(t, N @ T(-.056 + i * .018, -.036, 0)), rj45(t, N @ T(.030 + i * .018, -.036, 0))
        for i in range(6):
            t.placa(luz, .0080, .0040, .0005, .0012, N @ T(-.030 + i * .0115, .040, 0), canto=.0001, seg=1, n=3)
        t.placa("plastico", .024, .016, .006, .002, N @ T(.158, .044, 0), canto=.001)
        return r[0], N @ Vector((-.158, .026, .02))
    k = 1.0
    if tipo == "lux":
        a = doble(t, N, -.148, -.050, "rojo"), doble(t, N, -.086, -.050, "plastico")
        px, py = -.030, -.052
        for i in range(5):
            t.placa(luz, .0070, .0036, .0005, .0010, N @ T(.012 + i * .0130, -.036, 0), canto=.0001, seg=1, n=3)
        t.torno("plastico", [(.0088, 0), (.0088, .003), (.0078, .0040), (.0001, .0038)], N @ T(.150, .050, 0), 36)
        t.arandela("plata", .0096, .0008, N @ T(.150, .050, .001), 40, 6)
        t.placa("verde", .024, .010, .0040, .001, N @ T(px, py, 0), canto=.0006, seg=1, n=2)
        for i in range(5):
            rj45(t, N @ T(.012 + i * .0215, -.055, 0))
        t.placa("hueco", .020, .012, .0004, .001, N @ T(.134, -.055, 0), canto=.0001, seg=1)
        return a
    a = doble(t, N, -.148, -.052, "rojo", 1.12), doble(t, N, -.072, -.052, "plastico", 1.12)
    t.placa("rojo", .018, .012, .0040, .0014, N @ T(-.186, .054, 0), canto=.0010)
    t.torno("blanco_liso", [(.0088, 0), (.0088, .0040), (.0078, .0050), (.0001, .0048)], N @ T(.186, .054, 0), 40)
    t.torno(luz, [(.0092, 0), (.0114, 0), (.0114, .0026), (.0092, .0026)], N @ T(.186, .054, 0), 48)
    t.placa("rojo", .017, .010, .0030, .001, N @ T(.010, -.052, 0), canto=.0005, seg=1, n=2)
    t.placa("verde", .019, .011, .0060, .001, N @ T(.036, -.052, 0), canto=.0006, seg=1, n=2)
    for i in range(5):
        t.placa("plata", .0170, .0155, .0010, .0010, N @ T(.062 + i * .0195, -.052, 0), canto=.0003, seg=1, n=2)
        t.caja("hueco", (.062 + i * .0195, -.052, .0011), (.0122, .0092, .0006), 0, 1, N)
    for i in range(5):
        testigo(t, luz, N, .008 + i * .0070, -.069, 0, .0016)
    t.torno("zincado", [(.0062, 0), (.0062, .003), (.0040, .0034), (.0040, .008), (.0001, .0082)], N @ T(.188, -.056, 0), 6)
    return a


def puente(t, a, b, mat, sal=.034, r=.0046):
    """Cable entre bornes de dos módulos."""
    u = Vector((0, -sal, 0))
    t.cable(mat, [a, a + u, b + u, b], r, codo=.018, lados=18, paso=.004)


def rack_deye():
    """Armario blanco con puerta de vidrio y cuatro módulos de frente claro."""
    n, A, p = 4, .133, .158
    W, D, zc = .590, .660, .150
    H = zc + n * p + .090
    t = taller("rdeye")
    luz = led()
    yf = -D + .070
    t.placa("blanco_frio", W + .010, D + .006, zc - .030, .006, T(0, -D/2, 0), canto=.002)
    t.placa("hueco", W - .010, D - .020, .034, .004, T(0, -D/2, zc - .032), canto=.0004)
    for s in (-1, 1):
        t.placa("hueco", .200, .046, .0003, .004, lado((W + .010) / 2, -D * .5, .060, s), canto=.0001, seg=1)
        t.caja("blanco_frio", (s * (W/2 - .010), -D/2 + .010, (zc + H) / 2 - .012), (.020, D - .020, H - zc - .020), .003, 2)
    t.caja("blanco_frio", (0, -.012, (zc + H) / 2 - .010), (W - .010, .010, H - zc - .024), .001, 1)
    t.placa("blanco_frio", W + .012, D + .012, .032, .012, T(0, -D/2, H - .032), canto=.007, seg=6)
    t.placa("blanco_frio", W, D, .012, .006, T(0, -D/2, zc), canto=.002)
    xs = W / 2
    for z in (H - .085,):                                              # pasos de cable
        for y, r in ((-.150, .021), (-.210, .015)):
            t.torno("goma", [(r * 1.25, 0), (r * 1.25, .002), (r, .003), (r, .001)], lado(xs, y, z), 40)
            t.torno("hueco", [(r, .0012), (.0001, .0012)], lado(xs, y, z), 40)
    for i in range(12):
        t.placa("hueco", .100, .0050, .0003, .0024, lado(xs, -D * .5, zc + .040 + i * .013), canto=.0001, seg=1)
    for s in (-1, 1):                                                  # montantes de rack
        t.caja("gris_claro", (s * .2455, yf + .010, (zc + H) / 2 - .012), (.022, .030, H - zc - .030), .001, 1)
    g = lambda i: zc + .040 + p * (i + .5) - .012
    M = [modulo(t, T(0, yf, g(i)), luz, "deye") for i in range(n)]
    zp, hp = (zc + H) / 2 - .010, H - zc - .036
    Y = T(0, 0, zp) @ F @ T(0, 0, D - .018)                            # puerta: marco y vidrio
    m = .046
    for s in (-1, 1):
        t.placa("blanco_frio", m, hp, .018, .004, Y @ T(s * (W/2 - m/2 - .001), 0, 0), canto=.002)
        t.placa("blanco_frio", W - 2*m, m, .0176, .002, Y @ T(0, s * (hp/2 - m/2), 0), canto=.002)
    t.placa(vidrio(), W - 2*m + .010, hp - 2*m + .010, .0030, .002, Y @ T(0, 0, .007), canto=.0004, seg=1, n=2)
    t.torno("zincado", [(.0110, 0), (.0110, .004), (.0095, .005), (.0095, .014), (.0085, .0150), (.0001, .0150)], Y @ T(W/2 - m/2, 0, .018), 36)
    t.placa("hueco", .0020, .0080, .0002, .0006, Y @ T(W/2 - m/2, 0, .0331), canto=.0001, seg=1, n=2)
    t.fin()
    f = lambda i: [(-.225, yf, g(i) - A/2), (.225, yf, g(i) - A/2), (.225, yf, g(i) + A/2), (-.225, yf, g(i) + A/2)]
    z = {f"modulo{i + 1}": f(i) for i in range(n)}
    z["carga"] = [f(0)[0], f(0)[1], f(n-1)[2], f(n-1)[3]]
    return ficha("Armario blanco con puerta de vidrio, 4 módulos", [round(v * 1000) for v in (W, H, D)], "battery", "Deye", ["SE-G5.1 Pro-B"], ["eq-bat-deye-se-g5-1-pro-b"], BRA,
                 dict(luz=(0, yf, g(n-1) + .040), inversor=lado(xs, -.150, H - .085) @ Vector((0, 0, .003)), comunicacion=lado(xs, -.210, H - .085) @ Vector((0, 0, .003)), **{f"modulo{i + 1}": (0, yf - .004, g(i)) for i in range(n)}), zonas=z, brillo=.03)


def rack_lux():
    """Armario negro abierto con techo volado y ranurado y cuatro módulos blancos de bornes rojos y negros."""
    n, A, p = 4, .165, .176
    W, D, zc = .600, .600, .096
    H = zc + n * p + .070
    t = taller("rlux")
    luz = led()
    yf = -D + .060
    t.placa("negro_mate", W + .024, D + .024, .060, .008, T(0, -D/2, .012), canto=.004)
    for sx in (-1, 1):
        for y in (-.07, -D + .07):
            t.torno("goma", [(.022, 0), (.022, .010), (.012, .013)], T(sx * .24, y, 0), 32)
    for i in range(30):
        t.placa("hueco", .0050, .030, .0003, .0024, T(-.246 + i * .017, -D - .012, .042) @ F, canto=.0001, seg=1, n=4)
    for s in (-1, 1):
        t.caja("negro_mate", (s * (W/2 - .012), -D/2, (.07 + H) / 2 - .015), (.022, D - .016, H - .100), .002, 2)
        for z in (zc + .10, H - .16):
            for y in (-.05, -D + .05):
                torx(t, (s * (W/2 - .001), y, z), (s, 0, 0), .0042)
        t.placa("negro_mate", D - .130, H - .260, .0016, .006, lado(W/2 - .001, -D/2, (zc + H) / 2 - .010, s), canto=.0006, seg=2)
        t.caja("negro", (s * .2520, yf + .008, (zc + H) / 2 - .020), (.030, .024, H - zc - .050), .001, 1)
        for i in range(int((H - zc - .08) / .022)):
            t.placa("hueco", .0085, .0085, .0003, .001, T(s * .2570, yf - .0042, zc + .012 + i * .022) @ F, canto=.0001, seg=1, n=2)
    t.caja("negro", (0, -.010, (zc + H) / 2 - .010), (W - .030, .004, H - zc - .020), 0)
    aro = lambda e: kit.poligono_redondeado(W + .050 - 2*e, D + .050 - 2*e, max(.010 - e * .2, .003), 6)      # techo en tronco de pirámide
    t.loft("negro_mate", [[(x, y - D/2, z) for x, y in aro(e)] for e, z in ((.002, H - .046), (0, H - .044), (0, H - .030), (.0008, H - .028), (.048, H - .002), (.050, H))], None, duro=True)
    for i in range(34):
        q = T(-.231 + i * .014, -D - .0005, H - .0148) @ Matrix.Rotation(math.radians(61.5), 4, "X") @ T(0, 0, .0003)
        t.placa("hueco", .0045, .026, .0003, .0021, q @ Matrix.Rotation(math.radians(-90), 4, "X") @ F.inverted() @ F, canto=.0001, seg=1, n=4)
    g = lambda i: zc + p * (i + .5)
    M = [modulo(t, T(0, yf, g(i)), luz, "lux") for i in range(n)]
    for i in range(n - 1):
        for j, m in ((0, "rojo"), (1, "goma")):
            d = Vector((-.0146 if j == 0 else .0146, 0, 0))
            puente(t, M[i][j] + d, M[i + 1][j] + d, m)
    t.fin()
    f = lambda i: [(-.226, yf, g(i) - A/2), (.226, yf, g(i) - A/2), (.226, yf, g(i) + A/2), (-.226, yf, g(i) + A/2)]
    z = {f"modulo{i + 1}": f(i) for i in range(n)}
    z["carga"] = [f(0)[0], f(0)[1], f(n-1)[2], f(n-1)[3]]
    return ficha("Armario negro abierto, 4 módulos blancos", [round(v * 1000) for v in (W, H, D)], "battery", "LuxpowerTek", ["Li-5"], ["eq-bat-luxpower-li-5"], BRA,
                 dict(luz=(.040, yf - .004, g(n-1) - .036), inversor=(M[n-1][0] + M[n-1][1]) / 2, comunicacion=(.055, yf - .004, g(n-1) - .055), interruptor=(.150, yf - .006, g(n-1) + .050), **{f"modulo{i + 1}": (0, yf - .004, g(i)) for i in range(n)}), aprox=["eq-bat-luxpower-li-11-8"], zonas=z)


def rack_hina():
    """Dos módulos negros apilados con asas cromadas y bornes rojos y negros."""
    n, A, D = 2, .165, .4526
    t = taller("rhina")
    luz = led()
    zc, p = .014, .1665
    yf = -D
    for sx in (-1, 1):
        for y in (-.05, -D + .05):
            t.torno("goma", [(.016, 0), (.017, .002), (.017, .010), (.012, .0145)], T(sx * .190, y, 0), 32)
    g = lambda i: zc + p * i + A / 2
    M = [modulo(t, T(0, yf, g(i)), luz, "hina") for i in range(n)]
    for i in range(n):
        for k in range(11):
            t.placa("hueco", .0060, .074, .0003, .0028, lado(.2235, -.090 - k * .022, g(i)), canto=.0001, seg=1, n=4)
        for y in (-.030, -D + .040):
            for q in (-.055, .055):
                torx(t, (.2235, y, g(i) + q), (1, 0, 0), .0030)
    for j, m in ((0, "rojo"), (1, "goma")):
        d = Vector((-.0146 if j == 0 else .0146, 0, 0))
        puente(t, M[0][j] + d, M[1][j] + d, m)
    t.fin()
    f = lambda i: [(-.240, yf, g(i) - A/2), (.240, yf, g(i) - A/2), (.240, yf, g(i) + A/2), (-.240, yf, g(i) + A/2)]
    z = {f"modulo{i + 1}": f(i) for i in range(n)}
    z["carga"] = [f(0)[0], f(0)[1], f(n-1)[2], f(n-1)[3]]
    return ficha("Módulos negros de rack, 2 apilados", [481, round((zc + p + A) * 1000), 453], "battery", "HinaESS", ["Hi-5"], ["eq-bat-hinaess-hi-5"], BRA,
                 dict(luz=(.186, yf - .008, g(1) + .054), inversor=(M[1][0] + M[1][1]) / 2, comunicacion=(.100, yf - .004, g(1) - .052), **{f"modulo{i + 1}": (0, yf - .004, g(i)) for i in range(n)}), aprox=["eq-bat-hinaess-hi-7-5e"], zonas=z)


PIEZAS = {"luxpower-lxp": luxpower_lxp, "luxpower-sna": luxpower_sna, "deye-sg05lp1": deye, "deye-sg05lp2-us": lambda: deye(True),
          "luxpower-bateria-pared": lambda: gema("lux"), "luxpower-bateria-rack": rack_lux, "deye-bateria-se-f16": deye_f16, "deye-bateria-rw": deye_rw, "deye-bateria-rack": rack_deye,
          "weco-xt": weco, "weco-xts": lambda: weco(True), "huawei-l1": huawei_l1, "solis-s6": solis_s6,
          "hinaess-bateria-pie": lambda: gema("pie"), "hinaess-bateria-pared": powergem_max, "hinaess-bateria-rack": rack_hina, "weco-bateria-16k": weco_16k}
