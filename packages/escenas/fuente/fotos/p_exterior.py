"""La calle y la casa, como maquetas de estudio con las mismas luces que los equipos."""
import math

import bpy
import kit
from taller import *  # noqa: F403
import taller as TA
import p_paneles as PP

I = TA.Q.I4


def poste():
    """Poste de hormigón con cruceta, aisladores, transformador y acometida. Se corta a 4,5 m para que se lea en pequeño."""
    t = Foto("poste")
    hor = liso("F_hormigon", (.46, .45, .43), .78, piel=1.0, escala=60, manchas=.08)
    por = liso("F_porcelana", (.30, .115, .055), .16, barniz=1.0)
    H = 4.5
    t.torno(liso("F_zocalo", (.60, .60, .59), .7, piel=.6, escala=80), [(.62, 0), (.66, .02), (.66, .10), (.63, .13), (.0001, .13)], I, 72)
    t.torno(hor, [(.150, .12), (.148, .2), (.098, H - .04), (.088, H), (.0001, H + .005)], I, 40)
    zc = H - .42
    # Cruceta metálica con tirantes y aisladores de porcelana.
    t.caja("zinc", (0, -.150, zc), (2.10, .085, .095), .006, 2)
    for sx in (-1, 1):
        a, b = Vector((sx * .62, -.150, zc - .03)), Vector((sx * .02, -.120, zc - .60))
        d = b - a
        t.caja("zinc", (0, 0, d.length/2), (.045, .010, d.length), .002, 1, T(*a) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4())
    t.torno("zinc", [(.118, -.05), (.122, -.045), (.122, .045), (.118, .05)], T(0, 0, zc), 40)
    t.torno("zinc", [(.128, -.03), (.132, -.025), (.132, .025), (.128, .03)], T(0, 0, zc - .60), 40)
    ais = lambda X, k=1: t.torno(por, [(.030 * k, 0), (.034 * k, .010 * k), (.034 * k, .030 * k), (.075 * k, .042 * k), (.078 * k, .050 * k), (.040 * k, .070 * k), (.040 * k, .085 * k), (.066 * k, .097 * k), (.068 * k, .105 * k), (.036 * k, .124 * k), (.036 * k, .140 * k), (.052 * k, .150 * k), (.050 * k, .170 * k), (.030 * k, .190 * k), (.0001, .192 * k)], X, 48)
    P = []
    for x in (-.92, -.46, .46, .92):
        ais(T(x, -.150, zc + .055))
        t.torno("zinc", [(.012, -.13), (.012, .06)], T(x, -.150, zc), 16)
        P.append(Vector((x, -.150, zc + .235)))
    for p in P[:1] + P[1:]:                                            # líneas de media tensión, cortadas a los lados
        t.cable("aluminio", [p + Vector((0, y, -.022 * abs(y) ** 1.5 * 1.6)) for y in (-.62, -.35, -.12, 0, .12, .35, .62)], .0085, lados=12, paso=.05)
    # Transformador de distribución con radiadores, bushings y tapa.
    zt, yt = H - 2.05, -.44
    X = T(.0, yt, zt)
    gr = liso("F_trafo", (.42, .45, .47), .38, piel=.3, escala=120, barniz=.2)
    t.torno(gr, [(.225, 0), (.240, .015), (.240, .70), (.246, .705), (.246, .735), (.236, .745), (.12, .775), (.0001, .78)], X, 72)
    for a in range(-6, 7):
        if abs(a) < 2:
            continue
        R = X @ Matrix.Rotation(math.radians(a * 13), 4, "Z")
        t.caja(gr, (0, -.275, .36), (.012, .080, .54), .004, 2, R)
    t.placa("amarillo", .100, .070, .003, .008, X @ T(0, -.2405, .50) @ FRENTE, canto=.001)
    t.calco(calcomania("F_aviso", "aviso.png", .35), .17, .085, X @ T(0, -.2440, .30) @ FRENTE)
    ais(X @ T(-.08, 0, .765), 1.15)
    t.torno("zincado", [(.012, .97), (.012, 1.03), (.0001, 1.032)], X @ T(-.08, 0, 0), 20)
    for i in range(3):
        Z = X @ T(-.10 + i * .10, -.236, .62) @ FRENTE
        t.torno(por, [(.030, 0), (.034, .008), (.034, .030), (.024, .038), (.024, .055), (.0001, .056)], Z, 32)
        t.torno("cobre", [(.010, .05), (.010, .085), (.0001, .086)], Z, 16)
    for z in (.12, .62):
        t.caja("zinc", (0, -.17, zt + z), (.16, .16, .05), .004, 2)
    # Cortacircuito y bajante a la media tensión.
    F_ = T(-.46, -.215, zc - .16)
    t.torno(por, [(.028, 0), (.040, .03), (.026, .05), (.040, .08), (.026, .10), (.040, .13), (.028, .16)], F_ @ T(0, 0, -.12), 32)
    t.torno("zincado", [(.013, -.16), (.013, .10), (.0001, .101)], F_ @ T(.0, -.075, 0) @ Matrix.Rotation(.16, 4, "X"), 20)
    t.cable("cobre", [P[1], P[1] + Vector((0, -.08, -.10)), F_ @ Vector((0, -.075, .10))], .007, codo=.05, lados=12, paso=.02)
    t.cable("cobre", [F_ @ Vector((0, -.075, -.15)), F_ @ Vector((.10, -.12, -.40)), X @ Vector((-.08, 0, 1.03))], .007, codo=.12, lados=12, paso=.02)
    # Baja tensión: rack de aisladores y acometida trenzada que baja hacia la casa.
    zb = zt - .30
    t.caja("zinc", (0, -.135, zb), (.07, .02, .52), .003, 2)
    for i in range(3):
        t.torno(por, [(.030, -.03), (.040, -.022), (.024, -.008), (.024, .008), (.040, .022), (.030, .03)], T(0, -.185, zb - .18 + i * .18), 32)
    A = Vector((0, -.225, zb + .10))
    for i, m in enumerate(("goma", "goma", "aluminio")):
        o = Vector((.012 * math.cos(i * 2.1), 0, .012 * math.sin(i * 2.1)))
        t.cable(m, [X @ Vector((-.10 + i * .10, -.32, .62)), X @ Vector((-.10 + i * .10, -.36, .30)), A + Vector((0, -.06, .18)) + o, A + o, A + Vector((.40, -.10, -.14)) + o, A + Vector((.80, -.20, -.22)) + o, A + Vector((1.12, -.28, -.25)) + o], .011 if m == "goma" else .008, codo=.14, lados=12, paso=.02)
    # Luminaria.
    Lz = H - 1.15
    t.cable("zinc", [(0, .0, Lz - .25), (-.12, -.10, Lz), (-.55, -.45, Lz + .22), (-.80, -.66, Lz + .25)], .024, codo=.25, lados=20, paso=.03)
    q = T(-.92, -.76, Lz + .25) @ Matrix.Rotation(math.radians(220), 4, "Z")
    t.placa("gris_claro", .46, .17, .060, .07, q @ T(-.03, 0, 0), canto=.025, seg=6)
    t.placa(emisor("F_farola", "pantalla", 3.0, color=(1, .80, .48), apagado=(.55, .56, .58), rug=.2), .36, .125, .008, .05, q @ T(-.03, 0, -.008), canto=.003)
    t.fin()
    return dict(nombre="Red eléctrica", medidas=[2100, 4500, 1300], brillo=0, catalogo=dict(type="grid", category=["Red eléctrica"]),
                margen={"tres-cuartos": (.06, .06, .05, .03), "frontal": (.06, .06, .05, .03)},
                anclas=dict(calle=P[2], transformador=X @ Vector((0, -.24, .4)), casa=A + Vector((1.12, -.28, -.25)), luz=q @ Vector((0, 0, -.01))))


def casa():
    """Casa de una planta con techo a un agua, paneles, ventanales que se encienden y marquesina."""
    t = Foto("casa")
    mad = liso("F_madera", (.33, .145, .058), .45, cepillo="Z", escala=26, barniz=.15)
    muro = liso("F_muro", (.78, .775, .755), .7, piel=.8, escala=90)
    pie = liso("F_piedra", (.42, .37, .31), .75, piel=1, escala=22, manchas=.08)
    sue = liso("F_suelo_casa", (.60, .60, .585), .65, piel=.5, escala=60)
    t.placa(sue, 10.4, 8.2, .16, .28, T(0, -4.1, 0), canto=.04)
    t.placa(sue, 9.4, 7.0, .12, .06, T(0, -3.9, .16), canto=.02)
    z0 = .28
    # Volumen principal (y de -1 a -6.2) y volumen bajo de piedra a la derecha con el equipo.
    x0, x1, yf, yb = -3.9, 2.3, -6.0, -1.3
    alto = lambda y: z0 + 2.75 + (y - yf) / (yb - yf) * 1.30              # el techo sube hacia atrás
    perf = [(yf, z0), (yb, z0), (yb, alto(yb)), (yf, alto(yf))]
    AX = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    t.prisma(muro, perf, .22, T(x0, 0, 0) @ AX, .008, 1)
    t.prisma(muro, perf, .22, T(x1 - .22, 0, 0) @ AX, .008, 1)
    t.caja(muro, ((x0 + x1)/2, yb - .1, z0 + 2.0), (x1 - x0, .2, 4.0), .005, 1)
    t.caja(muro, (x0 + .75, yf + .11, z0 + 1.35), (1.5, .22, 2.7), .008, 1)
    t.caja(muro, ((x0 + x1)/2, yf + .11, z0 + 2.66), (x1 - x0, .22, .22), .006, 1)
    # Interior cálido: piso, pared del fondo, sofá y lámparas; las ventanas se encienden en su propia capa.
    cal = emisor("F_calida", "pantalla", 1.05, color=(1, .62, .27), apagado=(.42, .36, .29), rug=.8)
    t.caja(mad, ((x0 + x1)/2, -3.6, z0 + .012), (x1 - x0 - .4, 4.6, .024), 0)
    t.caja(cal, ((x0 + x1)/2, -2.9, z0 + 1.4), (x1 - x0 - .44, .03, 2.7), 0)
    t.caja(cal, ((x0 + x1)/2, -4.4, z0 + 2.62), (x1 - x0 - .44, 3.0, .02), 0)
    t.placa("gris", 2.1, .85, .40, .12, T(-.6, -4.3, z0 + .02), canto=.06)
    t.placa("gris", 2.1, .24, .78, .10, T(-.6, -3.95, z0 + .02), canto=.06)
    t.placa("naranja", .44, .15, .34, .05, T(-1.25, -4.18, z0 + .42) @ Matrix.Rotation(.2, 4, "Z"), canto=.04)
    gl = emisor("F_globo", "pantalla", 5.0, color=(1, .72, .38), apagado=(.8, .78, .74), rug=.3)
    for x in (.7, 1.15, 1.6):
        t.torno(gl, [(.0001, -.10), (.055, -.083), (.09, -.04), (.10, 0), (.09, .04), (.055, .083), (.0001, .10)], T(x, -4.6, z0 + 1.95), 28)
        t.torno("negro", [(.008, .09), (.008, .62)], T(x, -4.6, z0 + 1.95), 8)
    t.placa(mad, 1.5, .7, .07, .04, T(1.15, -4.6, z0 + .78), canto=.01)
    # Ventanal corredizo con perfiles negros y puerta de madera.
    vx0, vx1 = x0 + 1.52, x1 - .24
    cr = vidrio("F_cristal")
    n = 4
    for i in range(n + 1):
        t.caja("negro", (vx0 + (vx1 - vx0) * i / n, yf + .10, z0 + 1.28), (.055, .09, 2.55), .004, 1)
    for z in (.03, 2.53):
        t.caja("negro", ((vx0 + vx1)/2, yf + .10, z0 + z), (vx1 - vx0, .10, .06), .004, 1)
    t.caja(cr, ((vx0 + vx1)/2, yf + .10, z0 + 1.28), (vx1 - vx0 - .02, .004, 2.48), 0)
    t.caja(mad, (x0 + .78, yf - .010, z0 + 1.08), (.98, .06, 2.12), .006, 1)
    for i in range(6):
        t.caja("hueco", (x0 + .78, yf - .0405, z0 + .28 + i * .32), (.94, .002, .012), 0)
    t.caja("aluminio", (x0 + 1.16, yf - .075, z0 + 1.08), (.03, .03, .9), .008, 2)
    # Cuerpo lateral de piedra: ventana en el costado y pared de equipos al frente.
    lx = 4.35
    t.caja(pie, ((x1 + lx)/2, -3.55, z0 + 1.35), (lx - x1, 4.3, 2.70), .015, 2)
    t.caja("blanco_mate", ((x1 + lx)/2 + .06, -3.60, z0 + 2.76), (lx - x1 + .42, 4.75, .14), .02, 2)
    for i, (y, w) in enumerate(((-4.6, 1.15), (-2.6, .8))):
        t.caja("negro", (lx + .004, y, z0 + 1.55), (.05, w + .10, 1.25), .006, 1)
        t.caja(cal, (lx + .024, y, z0 + 1.55), (.02, w, 1.15), 0)
        t.caja("negro", (lx + .036, y, z0 + 1.55), (.012, .035, 1.15), 0)
    ye = -5.70
    t.placa("blanco_liso", .46, .74, .20, .05, T(2.95, ye, z0 + 1.62) @ FRENTE, canto=.03)
    t.placa("vidrio_negro", .20, .15, .01, .015, T(2.95, ye - .20, z0 + 1.72) @ FRENTE, canto=.004)
    t.placa("blanco_liso", .52, 1.0, .22, .05, T(3.72, ye, z0 + .62) @ FRENTE, canto=.03)
    t.placa(emisor("F_luz", "luz", 3.0, apagado=(.115, .12, .13), rug=.3), .05, .55, .008, .02, T(3.72, ye - .22, z0 + .66) @ FRENTE, canto=.003)
    t.placa("caja_gris", .24, .34, .12, .02, T(3.62, ye, z0 + 1.72) @ FRENTE, canto=.01)
    t.torno("zinc", [(.10, .11), (.10, .20), (.08, .22), (.0001, .222)], T(3.62, ye, z0 + 1.76) @ FRENTE, 40)
    t.cable("zinc", [(2.95, ye - .08, z0 + 1.25), (2.95, ye - .08, z0 + .95), (3.46, ye - .08, z0 + .95)], .022, codo=.08, lados=16)
    t.cable("zinc", [(3.62, ye - .06, z0 + 1.88), (3.62, ye - .06, z0 + 2.70)], .022, lados=16)
    # Techo volado con paneles.
    ang = math.atan2(1.30, yb - yf)
    vol = .75
    G = T((x0 + x1)/2, yf, alto(yf)) @ Matrix.Rotation(ang, 4, "X")
    ly = (yb - yf) / math.cos(ang)
    t.caja("blanco_mate", (0, ly/2 - .15, .11), (x1 - x0 + .9, ly + vol + .55, .20), .02, 2, G)
    t.caja("grafito", (0, ly/2 - .15, .225), (x1 - x0 + .82, ly + vol + .47, .03), .008, 1, G)
    t.fin()
    base = Foto("modulo")
    PP.modulo(base, I, True, 5, detalle=False)
    base.fin()
    obs = [o for o in bpy.context.scene.collection.objects if o.name.startswith("modulo")]
    pos = [((i - 2.5) * (PP.MW + .02), ly/2 - .15 + (j - .5) * (PP.MH + .03)) for i in range(6) for j in range(2)]
    for k, (x, y) in enumerate(pos):
        for o in obs:
            q = o if k == len(pos) - 1 else o.copy()
            q.matrix_world = G @ T(x, y, .30)
            if q is not o:
                bpy.context.scene.collection.objects.link(q)
    PP.tumbados()
    n = G.to_3x3() @ Vector((0, 0, 1))
    g = lambda x, y: G @ Vector((x, y, .33))
    return dict(nombre="Casa", medidas=[10400, 4600, 8200], brillo=.30, espejo=tuple(n), catalogo=dict(type="load", category=["Casa", "Cargas"]),
                camara={"tres-cuartos": dict(el=17), "frontal": dict(el=7)},
                anclas=dict(paneles=g(0, ly/2), inversor=(2.95, ye - .2, z0 + 1.72), bateria=(3.72, ye - .22, z0 + .66), calle=(3.62, ye - .06, z0 + 2.7), medidor=(3.62, ye - .22, z0 + 1.76), casa=(-.2, yf, z0 + 1.3)))


PIEZAS = {"poste": poste, "casa": casa}
