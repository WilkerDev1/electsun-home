"""Módulos fotovoltaicos de 144 medias celdas, 2382 x 1134 x 30 mm (catálogo), y un grupo sobre estructura."""
import math
import random

import bmesh
import bpy
import kit
import numpy as np
from taller import *  # noqa: F403
import taller as TA

MW, MH, ME = 1.134, 2.382, .030
CW, CH = .182, .0950


def mat_celda(nombre, claro, oscuro, plata):
    """Oblea TOPCon de media celda: 16 hilos finos, dedos y pasos de soldadura, bajo vidrio templado con tratamiento antirreflejo."""
    m = bpy.data.materials.get(nombre)
    if m:
        return m
    m = liso(nombre, claro, .32, barniz=1.0, brillo_barniz=.05)
    nt = m.node_tree
    p = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
    p.inputs["Coat IOR"].default_value = 1.38
    im = bpy.data.images.get("celda16")
    if not im:
        W, H = 1456, 760
        x = (np.arange(W) + .5) / W
        y = (np.arange(H) + .5) / H
        d = np.abs(((x * 16) % 1) - .5) / 16 * CW * 1000               # mm al hilo más cercano
        hilo = np.clip((.36 - d) / .16, 0, 1)[None].repeat(H, 0)
        ded = np.clip((.10 - np.abs(((y * 68) % 1) - .5)) / .08, 0, 1)[:, None] * .16
        px, py = d < .85, np.abs(((y * 6) % 1) - .5) / 6 * CH * 1000 < .55
        a = np.maximum(np.maximum(hilo * .85, ded), (px[None] & py[:, None]) * .9).astype(np.float32)
        im = kit._imagen("celda16", a, datos=True)
    N, L = nt.nodes.new, nt.links.new
    uv, tx, at, r, mx = N("ShaderNodeUVMap"), N("ShaderNodeTexImage"), N("ShaderNodeAttribute"), N("ShaderNodeMix"), N("ShaderNodeMix")
    uv.uv_map, tx.image, tx.interpolation, at.attribute_name = "UVMap", im, "Cubic", "tono"
    r.data_type = mx.data_type = "RGBA"
    r.inputs["A"].default_value, r.inputs["B"].default_value, mx.inputs["B"].default_value = (*oscuro, 1), (*claro, 1), (*plata, 1)
    L(uv.outputs[0], tx.inputs[0]), L(at.outputs["Fac"], r.inputs["Factor"]), L(tx.outputs[0], mx.inputs["Factor"])
    L(r.outputs["Result"], mx.inputs["A"]), L(mx.outputs["Result"], p.inputs["Base Color"])
    return m


def tumbados():
    """Los paneles inclinados reciben la luz de lleno: se baja la plata y el azul para que sigan viéndose como vidrio oscuro."""
    for n in ("F_celda_bif", "F_celda_mono"):
        m = bpy.data.materials.get(n)
        for x in (m.node_tree.nodes if m else ()):
            if x.type == "MIX":
                for s in ("A", "B"):
                    c = x.inputs[s]
                    if not c.is_linked:
                        k = .30 if c.default_value[0] > .1 else .55
                        c.default_value = (*(v * k for v in c.default_value[:3]), 1)
            if x.type == "BSDF_PRINCIPLED":
                x.inputs["Coat IOR"].default_value = 1.26


def celdas(t, X, mat, semilla=1):
    gx, gy, centro = .0022, .0016, .016
    rnd = random.Random(semilla)
    bm = bmesh.new()
    uv, ton = bm.loops.layers.uv.new("UVMap"), bm.verts.layers.float.new("tono")
    x0, alto, c = -(6 * CW + 5 * gx) / 2, 24 * CH + 22 * gy + centro, .0068
    for i in range(6):
        for j in range(24):
            x, y = x0 + i * (CW + gx), -alto / 2 + j * (CH + gy) + ((centro - gy) if j >= 12 else 0)
            pts = [(0, 0), (CW, 0), (CW, CH - c), (CW - c, CH), (c, CH), (0, CH - c)] if j % 2 else [(c, 0), (CW - c, 0), (CW, c), (CW, CH), (0, CH), (0, c)]
            k = rnd.random()
            vs = []
            for a, b in pts:
                v = bm.verts.new((x + a, y + b, 0))
                v[ton] = k
                vs.append(v)
            f = bm.faces.new(vs)
            for lp, (a, b) in zip(f.loops, pts):
                lp[uv].uv = (a / CW, b / CH)
    return t.suelta(bm, mat, X)


def modulo(t, X, bifacial=True, semilla=1, detalle=True):
    """Módulo centrado, con el vidrio hacia +Z local y el dorso en z=0."""
    W, H, E, lab = MW, MH, ME, .0105
    marco = "aluminio_marco" if bifacial else "marco_negro"
    t.m.setdefault("aluminio_marco", liso("F_marco", (.70, .71, .73), .30, 1.0, manchas=.03))
    t.m.setdefault("marco_negro", liso("F_marco_negro", (.215, .22, .235), .30, 1.0, manchas=.03))
    t.m.setdefault("fondo_bif", liso("F_fondo_bif", (.62, .64, .66), .5, barniz=1, brillo_barniz=.05))
    t.m.setdefault("fondo_negro", liso("F_fondo_negro", (.0065, .007, .010), .5, barniz=1, brillo_barniz=.05))
    # Marco en L: cara frontal estrecha, costado y ala trasera.
    for s in (-1, 1):
        t.caja(marco, (s * (W/2 - .0010), 0, E/2), (.0020, H, E), .0006, 2, X)
        t.caja(marco, (s * (W/2 - lab/2), 0, E - .0010), (lab, H, .0020), .0006, 2, X)
        t.caja(marco, (s * (W/2 - .014), 0, .0010), (.028, H, .0020), .0005, 1, X)
        t.caja(marco, (0, s * (H/2 - .0010), E/2), (W - .003, .0020, E), .0006, 2, X)
        t.caja(marco, (0, s * (H/2 - lab/2), E - .0010), (W - 2 * lab, lab, .0020), .0006, 2, X)
        t.caja(marco, (0, s * (H/2 - .009), .0010), (W - .050, .018, .0020), .0005, 1, X)
    t.caja("fondo_bif" if bifacial else "fondo_negro", (0, 0, E - .0050), (W - .006, H - .006, .0050), 0, 1, X)
    m = mat_celda("F_celda_bif", (.0052, .0105, .034), (.0034, .0066, .021), (.42, .44, .48)) if bifacial else mat_celda("F_celda_mono", (.0085, .0105, .0190), (.0060, .0074, .0130), (.17, .175, .19))
    celdas(t, X @ T(0, 0, E - .0024), m, semilla)
    if not detalle:
        return
    # Dorso: celdas por la otra cara (bifacial) o lámina, tres cajas de conexión y sus cables.
    D = X @ T(0, 0, E - .0076) @ Matrix.Rotation(math.pi, 4, "Y")
    if bifacial:
        celdas(t, D, mat_celda("F_celda_dorso", (.013, .020, .042), (.009, .014, .030), (.46, .47, .50)), semilla + 7)
    for x in (-.330, 0, .330):
        t.placa("plastico", .092, .046, .0170, .006, D @ T(x, 0, .0002), canto=.0025)
        t.placa("negro", .060, .030, .0010, .004, D @ T(x, 0, .0172), canto=.0004)
    for s in (-1, 1):
        q = [D @ Vector(v) for v in ((s * .376, 0, .010), (s * .420, 0, .012), (s * .455, s * -.10, .012), (s * .440, s * -.34, .012), (s * .400, s * -.52, .012))]
        t.cable("goma", q, .0032, codo=.05, lados=12)
        d = (q[-1] - q[-2]).normalized()
        mc4(t, q[-1] + d * .055, -d, base=False)
    t.calco(calcomania("F_placa_datos", "placa-datos.png", .35), .110, .158, D @ T(-.36, .30, .0006))


def solo(bifacial, dorso=False):
    t = Foto("panel")
    X = T(0, -ME/2, MH/2) @ FRENTE @ T(0, 0, -ME/2)
    if dorso:
        X = Matrix.Rotation(math.pi, 4, "Z") @ X
    modulo(t, X, bifacial)
    t.fin()
    n = "Panel bifacial" if bifacial else "Panel monofacial"
    cat = ["Módulo bifacial N-Type TOPCon", "Módulo bifacial doble vidrio"] if bifacial else ["Módulo monocristalino N-Type", "Módulo monocristalino PERC half-cell", "Módulo monofacial N-Type"]
    y = -ME - .001 if not dorso else -ME
    return dict(brillo=1.9, nombre=n + (" (dorso)" if dorso else ""), medidas=[1134, 2382, 30], catalogo=dict(type="panel", category=cat),
                anclas=dict(paneles=(0, y, MH * .62), celdas=(.2, y, MH * .75), conexion=(0, y - .02, MH/2), marco=(MW/2, -ME/2, MH * .4)))


def grupo():
    """Ocho módulos en dos filas sobre estructura de aluminio con patas, inclinados 18 grados."""
    t = Foto("grupo")
    inc, gx, gy, cols = math.radians(18), .022, .022, 4
    pw, ph = MW + gx, MH + gy
    G = T(0, 0, 1.02) @ Matrix.Rotation(inc, 4, "X")                   # plano de los paneles: Y local sube hacia atrás
    base = Foto("modulo")
    modulo(base, TA.Q.I4, True, 3)
    base.fin()
    obs = [o for o in bpy.context.scene.collection.objects if o.name.startswith("modulo")]
    for i in range(cols):
        for j in range(2):
            X = G @ T((i - (cols - 1) / 2) * pw, (j - .5) * ph, .0)
            for o in obs:
                if i == j == 0:
                    continue
                q = o.copy()
                q.matrix_world = X
                bpy.context.scene.collection.objects.link(q)
    for o in obs:
        o.matrix_world = G @ T(-(cols - 1) / 2 * pw, -.5 * ph, 0)
    tumbados()
    L = cols * pw + .16
    al = "aluminio_x"
    for y in (-ph * .78, -ph * .22, ph * .22, ph * .78):               # rieles con su ranura
        t.caja(al, (0, y, -.024), (L, .040, .044), .003, 2, G)
        t.caja("hueco", (0, y - .0202, -.020), (L - .004, .0006, .010), 0, 1, G)
        for i in range(cols + 1):                                      # grapas
            t.caja("zincado", ((i - cols / 2) * pw, y, .0312), (.030 if 0 < i < cols else .034, .050, .0040), .001, 2, G)
            torx(t, G @ Vector(((i - cols / 2) * pw, y, .0332)), G.to_3x3() @ Vector((0, 0, 1)), .0065)
    for x in (-pw * 1.5, -pw * .5, pw * .5, pw * 1.5):
        t.caja("aluminio", (x, 0, -.078), (.050, ph * 1.80, .062), .003, 2, G)
        for y in (-ph * .62, ph * .62):
            p = G @ Vector((x, y, -.108))
            t.caja("aluminio", (p.x, p.y, p.z / 2 + .006), (.052, .052, p.z), .003, 2)
            t.caja("zinc", (p.x, p.y, .005), (.150, .150, .010), .002, 2)
            for sx in (-1, 1):
                for sy in (-1, 1):
                    t.torno("zincado", [(.011, 0), (.011, .008), (.009, .010), (.005, .010), (.005, .020), (.0001, .021)], T(p.x + sx * .052, p.y + sy * .052, .010), 6)
        a, b = G @ Vector((x, -ph * .10, -.108)), Vector((x, (G @ Vector((x, ph * .62, 0))).y, .16))
        d = b - a
        t.caja("aluminio", (0, 0, d.length / 2), (.034, .034, d.length), .002, 2, T(*a) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4())
    t.fin()
    n = G.to_3x3() @ Vector((0, 0, 1))
    return dict(brillo=.40, nombre="Grupo de paneles", medidas=[round(L * 1000), 4600, 1800], catalogo=dict(type="panel", category=["Grupo de paneles"]),
                camara={"tres-cuartos": dict(el=24), "frontal": dict(el=8)}, espejo=tuple(n),
                anclas=dict(paneles=G @ Vector((-pw, ph * .5, .03)), estructura=G @ Vector((L/2, -ph * .22, -.02)), conexion=G @ Vector((-pw * 1.5, -ph * .62, -.6)), pata=G @ Vector((pw * 1.5, -ph * .62, -.5))))


PIEZAS = {"panel-grupo": grupo, "panel-bifacial": lambda: solo(True), "panel-monofacial": lambda: solo(False), "panel-bifacial-dorso": lambda: solo(True, True)}
