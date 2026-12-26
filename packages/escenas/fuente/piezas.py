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

    def hacer(s, col, n="cub", paso=.46, cielo=None, chapa=None):
        chapa = chapa or E.chapa()
        W, cx, L, e = s.x1 - s.x0, (s.x0 + s.x1) / 2, s.L, s.e
        k = round((W - .16) / paso)
        p, x0 = (W - .16) / k, s.x0 + .08
        o = [kit.cajas(n + "_bandejas", [((x0 + p * (i + .5), L / 2, -.006), (p - .004, L - .12, .012)) for i in range(k)], chapa, col, bisel=0),
             kit.cajas(n + "_juntas", [((x0 + p * i, L / 2, .018), (.012, L - .12, .040)) for i in range(k + 1)], chapa, col, bisel=0),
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
    import bmesh                                              # una sola cara por paño: el vidrio no refracta
    bm = bmesh.new()
    for c, d in V:
        u = (d[0] / 2, 0) if d[0] > d[1] else (0, d[1] / 2)
        bm.faces.new([bm.verts.new((c[0] + a * u[0], c[1] + a * u[1], c[2] + b * d[2] / 2)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    kit.objeto(n + "_paños", bm, E.vidrio("vidrio_claro", (.93, .96, .955), .55), col, suave=False)


def lamas(col, n, eje, u0, u1, z0, z1, cara, paso=.14, m=None, ancho=.05, prof=.12):
    k = max(2, round((u1 - u0) / paso))
    P = (lambda u: (u, cara, (z0 + z1) / 2)) if eje == "X" else (lambda u: (cara, u, (z0 + z1) / 2))
    D = (ancho, prof, z1 - z0) if eje == "X" else (prof, ancho, z1 - z0)
    return kit.cajas(n, [(P(u0 + (u1 - u0) * i / k), D) for i in range(k + 1)], m or E.madera("teca", "Z"), col, bisel=0)


def equipos_ci(cols, O, inversores=4, armarios=3, k=1.0, zt=3.4, patas=.0):
    """Equipos comerciales sobre una pared que mira a -Y: inversores de cadena en fila, cuadro de medida y armarios de batería.

    O: punto del suelo, en la cara de la pared, a la izquierda de la fila. zt: cota (local, ya escalada por k) a la que llegan los tubos.
    Proporciones de equipos reales: inversor de 100 kW, 1,04 × 0,70 m; armario de batería de exterior, 1,00 × 2,15 m."""
    import equipos as eqm
    E.equipos_mod()
    F, B, R = cols["fijo"], cols["bateria"], cols["red"]
    X = Matrix.Translation(O) @ Matrix.Scale(k, 4)
    m = eqm.mats()
    bl, gr = E.liso("equipo", (.70, .70, .685), .34, var=.03), E.liso("equipo_g", (.30, .305, .31), .42, .1)
    ne, al = E.liso("equipo_n", (.018, .018, .020), .30, barniz=.6), E.liso("anodizado", (.50, .505, .52), .34, 1.0, .03)
    led, cd = E.luz_mat("led_eq", kit.AMBAR, 5.0, "exterior"), E.liso("cable_n", (.014, .014, .015), .5)
    emb = E.luz_mat("emb_eq", kit.AMBAR, 2.0, "exterior")

    def pon(n, L, mt, col, b=.02, seg=3):
        o = kit.cajas(n, L, mt, col, bisel=b, seg=seg)
        o.matrix_world = X
        return o

    def tubo(n, pts, r, mt, col, codo=.08):
        o = kit.tubo(n, pts, r, mt, col, codo=codo, lados=14, paso=.05)
        o.matrix_world = X

    def marca(n, alto, p, mt, col):
        kit.emblema(n, alto, .004, (0, 0, 0), mt, col).matrix_world = X @ Matrix.Translation(p)
    # Inversores: tapa clara con hombros, zócalo oscuro de conexiones, disipador a la vista por los lados, visor con luz.
    w, zi, zc = 1.24, 1.72, .98
    xs = [w * i + w / 2 for i in range(inversores)]
    pon("inv_disip", [((x, -.10, zi + .02), (1.00, .16, .60)) for x in xs], gr, F, .015)
    pon("inv_aletas", [((x + s * (.505), -.115, zi - .24 + .052 * i), (.03, .15, .018)) for x in xs for s in (-1, 1) for i in range(11)], gr, F, 0)
    pon("inv_tapa", [((x, -.265, zi + .05), (1.04, .19, .58)) for x in xs], bl, F, .045, 5)
    pon("inv_base", [((x, -.235, zi - .30), (.98, .23, .15)) for x in xs], gr, F, .02)
    pon("inv_visor", [((x, -.362, zi + .13), (.40, .010, .085)) for x in xs], ne, F, .004)
    pon("inv_led", [((x + .06, -.369, zi + .13), (.20, .006, .010)) for x in xs], led, F, 0)
    for i, x in enumerate(xs):
        marca(f"inv_e{i}", .050, (x - .135, -.3685, zi + .13), emb, F)
        for q in range(8):                                    # cadenas de paneles y salida de alterna
            a = x - .40 + .078 * q
            tubo(f"cad{i}{q}", [(a, -.235, zi - .37), (a, -.235, zi - .47), (a + .02, -.16, zc + .12), (a + .02, -.12, zc + .04)], .0085, cd, F, .05)
        tubo(f"ca{i}", [(x + .36, -.235, zi - .37), (x + .36, -.235, zi - .48), (x + .34, -.16, zc + .12), (x + .34, -.12, zc + .04)], .021, cd, F, .05)
        pon(f"mc4{i}", [((x - .40 + .078 * q, -.235, zi - .40), (.024, .024, .07)) for q in range(8)], ne, F, .006)
    L = w * inversores
    x0 = L + .10                                              # cuadro de medida
    pon("bandeja", [((L / 2 + .02, -.09, zc), (L - .06, .17, .13))], al, F, .006)
    pon("bandeja_j", [((x, -.09, zc), (.012, .176, .136)) for x in [.62 * i + .4 for i in range(int((L - .3) / .62) + 1)]], gr, F, 0)
    xb = .14                                                  # tubos que bajan de los paneles
    for q in range(3):
        tubo(f"bajante{q}", [(xb + .075 * q, -.06, zt), (xb + .075 * q, -.06, zc)], .025, al, F, None)
    pon("bajante_ab", [((xb + .075, -.05, z), (.24, .05, .03)) for z in ([zc + .35, zt - .35] if zt < 3.2 else [zc + .35, 2.5, zt - .35])], al, F, .004)
    pon("med", [((x0 + .40, -.24, 1.27), (.78, .46, 1.62))], bl, F, .02)
    pon("med_z", [((x0 + .40, -.22, .24), (.74, .40, .48))], gr, F, .01)
    pon("med_j", [((x0 + .40, -.4715, z), (.70, .004, .006)) for z in (.92,)] + [((x0 + .06, -.473, z), (.03, .012, .10)) for z in (.70, 1.85)] + [((x0 + .71, -.480, 1.30), (.028, .024, .17))], ne, F, .003)
    tubo("casa_sube", [(x0 + .40, -.10, 2.06), (x0 + .40, -.10, zt)], .038, al, F, None)
    pon("cont", [((x0 + .40, -.500, 1.62), (.36, .06, .42))], E.liso("contador", (.46, .47, .47), .35), R, .02)     # contador de la compañía
    pon("cont_v", [((x0 + .40, -.533, 1.68), (.25, .010, .16))], ne, R, .004)
    pon("cont_l", [((x0 + .40, -.540, 1.70), (.15, .004, .045))], E.luz_mat("lcd_eq", (.60, .85, .70), .9, "exterior"), R, 0)
    tubo("red_baja", [(x0 + .40, -.52, 1.42), (x0 + .40, -.52, .02)], .034, al, R, None)
    # Armarios de batería: dos hojas, climatizador en la puerta, tirador, luz de estado.
    x1 = x0 + .96
    a = 1.02
    xa = [x1 + a * (i + .5) for i in range(armarios)]
    if armarios:
        pon("bat_peana", [((x1 + a * armarios / 2, -.55, .05), (a * armarios + .10, 1.16, .10))], E.hormigon(), B, .012)
        pon("bat_cuerpo", [((x, -.55, 1.19), (.99, 1.04, 2.14)) for x in xa], bl, B, .022, 4)
        pon("bat_puerta", [((x, -1.078, 1.21), (.93, .022, 2.02)) for x in xa], bl, B, .008)
        pon("bat_zoc", [((x, -1.074, .155), (.93, .02, .07)) for x in xa], gr, B, 0)
        pon("bat_clima", [((x, -1.115, .62), (.56, .075, .74)) for x in xa], gr, B, .02)
        pon("bat_lamas", [((x, -1.156, .36 + .048 * i), (.46, .012, .022)) for x in xa for i in range(12)], ne, B, 0)
        pon("bat_tir", [((x + .39, -1.105, 1.30), (.035, .035, .26)) for x in xa] + [((x - .455, -1.090, z), (.03, .03, .13)) for x in xa for z in (.42, 1.20, 1.98)], ne, B, .006)
        pon("bat_visor", [((x, -1.093, 1.62), (.44, .010, .10)) for x in xa], ne, B, .004)
        pon("bat_led", [((x + .055 * (q - 1.5) + .06, -1.100, 1.62), (.042, .004, .020)) for x in xa for q in range(4)], led, B, 0)
        for i, x in enumerate(xa):
            marca(f"bat_e{i}", .17, (x, -1.091, 1.90), gr, B)
            marca(f"bat_f{i}", .052, (x - .15, -1.0995, 1.62), emb, B)
        pon("bat_techo", [((x, -.55, 2.275), (1.00, 1.08, .035)) for x in xa], gr, B, .01)
        # Canal de las baterías: por el suelo, delante del cuadro, y sube bajo los inversores.
        xr = xs[len(xs) // 2] + .10
        pon("canal", [(((xr + x1) / 2 + .02, -.64, .06), (x1 - xr + .18, .16, .12)), ((xr, -.36, .06), (.16, .56, .12)), ((xr, -.07, (zc + .06) / 2), (.13, .10, zc - .06))], al, B, .006)
        pon("canal_j", [((x, -.64, .062), (.012, .166, .126)) for x in [xr + .5 + .62 * i for i in range(max(0, int((x1 - xr - .5) / .62)) + 1)]], gr, B, 0)
    W = lambda v: X @ Vector(v)
    xi = xs[len(xs) // 2]
    fr = -.40
    med = (x0 + .40, -.54, 1.62)
    return dict(inversor=W((xi, fr, zi)), bateria=W(((xa[0] + xa[-1]) / 2 if xa else x1, -1.14, 1.4)), medidor=W(med), xb=W((xb + .075, 0, 0)).x,
                rutas=dict(bajante=[W((xb + .075, -.12, zt)), W((xb + .075, -.20, zc)), W((xi - .10, -.20, zc)), W((xi - .10, fr, zi - .38))],
                           bateria=[W((x1 + .10, -1.13, 1.62)), W((x1 + .10, -1.13, .16)), W((x1 - .02, -.66, .16)), W((xi + .10, -.66, .16)), W((xi + .10, -.16, .16)), W((xi + .10, -.18, zc)), W((xi + .10, fr, zi - .38))],
                           red=[W((x0 + .40, -.57, .02)), W(med), W((x0 + .40, -.50, zc)), W((x0, -.20, zc)), W((xi + .10, -.20, zc)), W((xi + .10, fr, zi - .38))],
                           casa=[W((xi + .10, fr, zi - .38)), W((xi + .10, -.20, zc)), W((x0, -.20, zc)), W((x0 + .40, -.50, zc)), W((x0 + .40, -.50, 2.10)), W((x0 + .40, -.16, 2.16)), W((x0 + .40, -.16, zt))]))


def arbol(nombre, idt, verdes, flores=None, cubre=.55, estira=(1, 1, 1)):
    """Árbol escaneado de Poly Haven, aligerado. `flores`: tonos de la floración, que cubre la parte alta de la copa (flamboyán)."""
    import os

    import bpy
    c = bpy.data.collections.get(nombre)
    if c:
        return c
    c = kit.biblioteca(nombre)
    with bpy.data.libraries.load(os.path.join(E.REC, "vegetacion", idt + ".blend")) as (a, b):
        b.objects = [n for n in a.objects if n.endswith("_a")]
    ob = b.objects[0]
    c.objects.link(ob)
    z = [v[2] for v in ob.bound_box]
    ob.location, ob.scale = (0, 0, -min(z) * estira[2]), estira
    alto = (max(z) - min(z))
    m, g, p = E.mat("S_hoja_" + nombre)
    t = g.n("TexImage", image=E.imagen(f"vegetacion/tex/{idt}_hoja.png"))
    az = g.n("NewGeometry").outputs["Random Per Island"]
    q = g.gris(t.outputs[0])
    col = g.mez(g.op("FRACT", g.op("MULTIPLY", az, 7.13)), verdes[0], verdes[1])
    col = g.por(col, g.rango(q, .02, .35, .75, 1.3))
    if flores:
        O = g.n("TexCoord").outputs["Object"]
        h = g.rango(g.xyz(O)["Z"], min(z) + alto * .42, min(z) + alto * .80, 0, 1)
        k = g.op("ADD", g.op("MULTIPLY", h, .55), g.op("MULTIPLY", g.ruido(O, .55, 3), .9))
        f = g.op("LESS_THAN", az, g.rango(k, .55, .95, 0.03, cubre))
        fl = g.mez(g.op("FRACT", g.op("MULTIPLY", az, 31.7)), flores[0], flores[1])
        col = g.mez(f, col, fl)
    g.pon(p.inputs["Base Color"], col)
    p.inputs["Roughness"].default_value = .5
    mx, tr = g.n("MixShader"), g.n("MixShader")
    mx.inputs[0].default_value = .38
    g.pon(mx.inputs[1], p.outputs[0]), g.pon(mx.inputs[2], g.n("BsdfTranslucent", Color=g.mez(1.0, col, (1.3, 1.15, .7), "MULTIPLY")).outputs[0])
    g.pon(tr.inputs[0], t.outputs[1]), g.pon(tr.inputs[1], g.n("BsdfTransparent").outputs[0]), g.pon(tr.inputs[2], mx.outputs[0])
    g.nt.links.new(tr.outputs[0], E.sal(m).inputs[0])
    mt, g, p = E.mat("S_corteza_" + nombre)
    x = g.n("TexImage", image=E.imagen(f"vegetacion/tex/{idt}_corteza.jpg")).outputs[0]
    g.pon(p.inputs["Base Color"], x), g.pon(p.inputs["Normal"], g.n("Bump", Strength=.6, Distance=.03, Height=g.gris(x)).outputs[0])
    p.inputs["Roughness"].default_value = .85
    for i, q in enumerate(ob.data.materials):
        ob.data.materials[i] = m if "hoja" in q.name else mt
    return c


def suelo(col, m, tam=60):
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=tam)
    return kit.objeto("suelo", bm, m, col, (0, 0, 0), suave=False)


def flujos(pv, eq, casa, sube, entra=(), aire=0):
    """sube: puntos entre los paneles y la bajada de la pared; entra: los que van del cuadro al interior (`casa` es el final), con los `aire`
    primeros por fuera."""
    r = eq["rutas"]
    return dict(tapado=dict(inversor_casa=len(r["casa"]) - 1 + aire), anclajes=dict(paneles=pv["centro"], inversor=eq["inversor"], bateria=eq["bateria"], medidor=eq["medidor"], casa=casa, red=r["red"][0]),
                flujos=dict(paneles_inversor=[*sube, *r["bajante"]], bateria_inversor=r["bateria"], red_inversor=r["red"], inversor_casa=[*r["casa"], *entra, casa]))


def verde(col, esc, fuera, paso=.24, alto=.055, caja=None):
    """Césped por toda la isla de suelo menos los rectángulos `fuera` (x0, y0, x1, y1)."""
    suelo(col, E.cesped_suelo())
    return E.cesped(col, lambda x, y: not any(a - .05 < x < c + .05 and b - .05 < y < d + .05 for a, b, c, d in fuera), esc, caja, paso=paso, alto=alto)


def plantas():
    """Las matas del jardín de la familia."""
    return dict(an=E.trae("anthurium_botany_01", sat=1.05, val=.9), he=E.trae("fern_02", val=.9), ca=E.trae("calathea_orbifolia_01", val=.9),
                le=[E.espada("lengua", .62, 4, 20, .030, [(.045, .085, .030), (.075, .115, .045), (.12, .15, .06)], .25)],
                fu=[E.espada("fuente", .75, 6, 90, .0045, [(.10, .14, .045), (.16, .19, .065), (.24, .235, .10)], .85)],
                tr=[E.trinitaria("trinitaria_a", .8, 1.15, 2, .62)], pl=[E.platanera("plat_a", 2.5, 2), E.platanera("plat_b", 2.0, 5, 7)])


def corro(col, lista, pts, e=(.9, 1.2), z=.02, semilla=1, tiembla=.06):
    import random
    rnd = random.Random(semilla + len(pts))
    for x, y in pts:
        E.pon(rnd.choice(lista), x + rnd.uniform(-tiembla, tiembla), y + rnd.uniform(-tiembla, tiembla), z, rnd.uniform(*e), rnd.uniform(0, 6.28), col)


def fila(a, b, n):
    return [(a[0] + (b[0] - a[0]) * i / max(n - 1, 1), a[1] + (b[1] - a[1]) * i / max(n - 1, 1)) for i in range(n)]


def balizas(col, pts, z=0.0):
    m = E.luz_mat("led", E.CALIDA2, 7.0, "exterior")
    for i, (x, y) in enumerate(pts):
        kit.cilindro(f"baliza{i}", .035, .42, (x, y, z + .21), bronce(), col, lados=20)
        kit.cilindro(f"baliza_l{i}", .036, .04, (x, y, z + .37), m, col, lados=20, bisel=0)
        E.punto(f"baliza{i}", (x, y - .05, z + .36), 5, capa="exterior", radio=.04)


def linea_led(col, n, x0, x1, y, z, w, hacia, eje="X"):
    """Tira de luz bajo un alero o un forjado, con su área que alumbra."""
    m = E.luz_mat("led", E.CALIDA2, 7.0, "exterior")
    L = x1 - x0
    c = ((x0 + x1) / 2, y, z) if eje == "X" else (y, (x0 + x1) / 2, z)
    kit.caja("led_" + n, (L, .03, .012) if eje == "X" else (.03, L, .012), c, m, col, bisel=0)
    E.area(n, (c[0], c[1], z - .02), hacia, (L, .05) if eje == "X" else (.05, L), w, capa="exterior")


def cortina(col, u0, u1, y, z0, z1, eje="X", m=None):
    """Lino recogido en pliegues."""
    n = max(4, int((u1 - u0) / .055))
    P = lambda i: (u0 + (u1 - u0) * (i + .5) / n, y + .03 * math.sin(i * 1.9))
    L = [((P(i)[0], P(i)[1], (z0 + z1) / 2) if eje == "X" else (P(i)[1], P(i)[0], (z0 + z1) / 2), (.060, .035, z1 - z0) if eje == "X" else (.035, .060, z1 - z0)) for i in range(n)]
    return kit.cajas("cortina", L, m or E.liso("lino_c", (.66, .61, .53), .95, var=.03), col, bisel=.010)


def cama(col, x, y, z, r=0.0):
    import muebles as U
    te = U.tela("crudo", (.60, .55, .47))
    o = [kit.cajas("cama_b", [((0, 0, .20), (1.9, 2.1, .28))], E.madera("nogal", "X", (.20, .105, .055)), col, bisel=.02), kit.cajas("cama_c", [((0, -.04, .45), (1.84, 2.0, .26))], te, col, bisel=.07, seg=4),
         kit.cajas("cama_m", [((0, -.55, .56), (1.90, .85, .10))], U.tela("barro", (.36, .15, .075)), col, bisel=.04, seg=3),
         kit.cajas("cama_a", [((s * .46, .72, .64), (.76, .42, .17), Matrix.Rotation(.3, 3, "X")) for s in (-1, 1)], te, col, bisel=.07, seg=4),
         kit.cajas("cama_t", [((0, 1.08, .70), (2.3, .08, 1.0))], E.madera("nogal", "X", (.20, .105, .055)), col, bisel=.02)]
    return U._en(col, o, x, y, z, r)
