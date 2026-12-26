"""Equipos del teaser `casa`, modelados desde las fotos de ref/reales y los manuales de ref/manuales.

Convenciones: metros, Z arriba, el frente mira a -Y y la pared es y=0 (todo vive en y<0). Cada función devuelve una
colección de biblioteca (para instanciar) y deja en `P[...]` los puntos de conexión en coordenadas locales, de donde
salen y a donde llegan los cables.
"""
import math

import bmesh
import bpy
import kit
from kit import AMBAR, M, biblioteca, emblema, grupo_energia, material, mat_luz, objeto, poligono_redondeado, tubo
from mathutils import Matrix, Vector

I4 = Matrix.Identity(4)
FRENTE = Matrix.Rotation(math.pi / 2, 4, "X")        # Z local -> -Y (hacia quien mira)
ABAJO = Matrix.Rotation(math.pi, 4, "X")             # Z local -> -Z
YC = -0.038                                          # eje de los tubos rígidos, separado de la pared
P = {}                                               # puntos de conexión por equipo


def T(x=0.0, y=0.0, z=0.0):
    return Matrix.Translation((x, y, z))


def hacia(d):
    """Rotación que lleva Z local a la dirección d."""
    return Vector(d).to_track_quat("Z", "Y").to_matrix().to_4x4()


# -------------------------------------------------------------- materiales ----
def mats():
    """Paleta del teaser: blanco satinado, fundición gris claro, plásticos negros y acero. Nada de color."""
    m = {
        "blanco": dict(color=(0.64, 0.64, 0.628), rugosidad=0.33, variacion=0.02, escala=14, barniz=0.35),
        "blanco_mate": dict(color=(0.60, 0.60, 0.595), rugosidad=0.46, variacion=0.03, escala=14),
        "fundicion": dict(color=(0.42, 0.425, 0.435), metal=0.25, rugosidad=0.44, variacion=0.04, escala=20, relieve=0.04),
        "aleta": dict(color=(0.40, 0.405, 0.415), metal=0.9, rugosidad=0.38, variacion=0.03, escala=9),
        "plastico": dict(color=(0.017, 0.017, 0.019), rugosidad=0.40, variacion=0.05, escala=30),
        "hueco": dict(color=(0.006, 0.006, 0.007), rugosidad=0.7),
        "vidrio": dict(color=(0.0045, 0.0045, 0.006), rugosidad=0.14, barniz=0.0),
        "goma": dict(color=(0.013, 0.013, 0.014), rugosidad=0.42, variacion=0.05, escala=20),
        "zinc": dict(color=(0.30, 0.303, 0.314), metal=1.0, rugosidad=0.34, variacion=0.05, escala=7, relieve=0.03),
        "zincado": dict(color=(0.55, 0.55, 0.56), metal=1.0, rugosidad=0.26),
        "serigrafia": dict(color=(0.30, 0.30, 0.31), rugosidad=0.5),
        "caja_gris": dict(color=(0.36, 0.365, 0.375), rugosidad=0.40, variacion=0.03, escala=12, barniz=0.1),
        "lcd": dict(color=(0.10, 0.11, 0.115), rugosidad=0.25, emision=(0.62, 0.70, 0.74), fuerza=0.55),
        "lcd_tinta": dict(color=(0.01, 0.011, 0.012), rugosidad=0.4),
    }
    m = {k: material("C_" + k, **v) for k, v in m.items()}
    next(n for n in m["vidrio"].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Specular IOR Level"].default_value = 0.10
    return m


def _ops(nt):
    def op(tipo, a, b=None, c=None):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = tipo
        for i, x in enumerate((a, b, c)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                nt.links.new(x, n.inputs[i])
        return n.outputs[0]
    return op


def mat_corriente(nombre, base="goma", nucleo="cable", periodo=1.5, vueltas=2, desfase=0.0, fuerza=4.2, cola=26.0, exp=1.6, resto=0.0):
    """Corriente dentro de un cable o tubo real. El conductor conserva su material (goma o acero); la luz va por el eje:
    en los cables se apaga hacia los bordes (`nucleo='cable'`) y en los tubos rígidos es un filamento fino en la
    generatriz que mira al frente (`nucleo='tubo'`), como una ranura. Misma matemática de pulso que kit.mat_energia()."""
    ya = bpy.data.materials.get(nombre)
    if ya:
        return ya
    b = dict(goma=dict(color=(0.013, 0.013, 0.014), rugosidad=0.40),
             zinc=dict(color=(0.23, 0.233, 0.242), metal=1.0, rugosidad=0.36, variacion=0.05, escala=7),
             negro=dict(color=(0.012, 0.010, 0.008), rugosidad=0.5))[base]
    m = material(nombre, **b)
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    N, L, op = nt.nodes.new, nt.links.new, _ops(nt)
    at, ge = N("ShaderNodeAttribute"), N("ShaderNodeGroup")
    at.attribute_name, ge.node_tree = "largo", grupo_energia()
    u = op("SUBTRACT", op("DIVIDE", at.outputs["Fac"], periodo), op("MULTIPLY", ge.outputs["Fase"], float(vueltas)))
    t = op("FRACT", op("ADD", u, 1000.0 + desfase))
    cabeza = op("SMOOTH_MIN", op("MULTIPLY", op("SUBTRACT", 1.0, t), 22.0), 1.0, 0.3)
    pulso = op("ADD", op("MULTIPLY", op("POWER", t, cola), cabeza), resto)
    if nucleo == "cable":
        lw = N("ShaderNodeLayerWeight")
        lw.inputs["Blend"].default_value = 0.5
        eje = op("POWER", op("SUBTRACT", 1.0, lw.outputs["Facing"]), exp)
    elif nucleo == "tubo":
        g, d = N("ShaderNodeNewGeometry"), N("ShaderNodeVectorMath")
        d.operation = "DOT_PRODUCT"
        d.inputs[1].default_value = (0, -1, 0)
        L(g.outputs["Normal"], d.inputs[0])
        eje = op("POWER", op("MAXIMUM", d.outputs["Value"], 0.0), exp)
    else:
        eje = 1.0
    e = op("MULTIPLY", op("MULTIPLY", op("MULTIPLY", pulso, fuerza), eje), ge.outputs["Nivel"])
    p.inputs["Emission Color"].default_value = (*AMBAR, 1)
    L(e, p.inputs["Emission Strength"])
    return m


def mat_cristal():
    """Vidrio barato: transparente con reflejo de Fresnel. Una sola capa, sin refracción."""
    m = bpy.data.materials.get("C_cristal")
    if m:
        return m
    m = bpy.data.materials.new("C_cristal")
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    o, mx, tr, gl, fr = (N("ShaderNode" + t) for t in ("OutputMaterial", "MixShader", "BsdfTransparent", "BsdfAnisotropic", "Fresnel"))
    tr.inputs[0].default_value = (0.86, 0.88, 0.89, 1)
    gl.inputs["Color"].default_value = (1, 1, 1, 1)
    gl.inputs["Roughness"].default_value = 0.06
    fr.inputs["IOR"].default_value = 1.5
    L(fr.outputs[0], mx.inputs[0]), L(tr.outputs[0], mx.inputs[1]), L(gl.outputs[0], mx.inputs[2]), L(mx.outputs[0], o.inputs[0])
    try:
        m.surface_render_method = "BLENDED"
    except Exception:
        pass
    return m


# ------------------------------------------------------------------ taller ----
class Taller:
    """Acumula piezas por material y las suelta como pocas mallas con cantos biselados y normales limpias.
    Las piezas duras (cajas, prismas) llevan normales ponderadas; las torneadas y abombadas, suavizado directo."""

    def __init__(s, nombre, col, base=None):
        s.n, s.col, s.M, s.b = nombre, col, base or I4, {}
        s.m = mats()

    def _mat(s, m):
        return s.m[m] if isinstance(m, str) else m

    def meter(s, mat, bm, X=None, duro=True):
        mat = s._mat(mat)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        X = s.M @ (X or I4)
        bm.transform(X)
        if X.determinant() < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        me = bpy.data.meshes.new("tmp")
        bm.to_mesh(me)
        bm.free()
        s.b.setdefault((mat.name, duro), (mat, bmesh.new()))[1].from_mesh(me)
        bpy.data.meshes.remove(me)

    def caja(s, mat, c, d, bisel=0.0012, seg=2, X=None):
        """Caja de centro c y tamaño d."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co = Vector((v.co.x * d[0], v.co.y * d[1], v.co.z * d[2]))
        if bisel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bisel, min(d) * 0.45), segments=seg, profile=0.5, affect="EDGES")
        s.meter(mat, bm, (X or I4) @ T(*c))

    def loft(s, mat, anillos, X=None, tapas=(True, True), duro=False):
        """Superficie entre contornos cerrados con el mismo número de puntos."""
        bm = bmesh.new()
        V = [[bm.verts.new(p) for p in a] for a in anillos]
        n = len(V[0])
        for A, B in zip(V, V[1:]):
            for j in range(n):
                bm.faces.new((A[j], A[(j + 1) % n], B[(j + 1) % n], B[j]))
        if tapas[0]:
            bm.faces.new(V[0][::-1])
        if tapas[1]:
            bm.faces.new(V[-1])
        s.meter(mat, bm, X, duro)

    def placa(s, mat, w, h, prof, r, X=None, canto=0.002, seg=4, n=10, atras=0.0004):
        """Placa de esquinas redondeadas en XY local, de z=0 a z=prof, con el canto frontal redondeado."""
        canto = min(canto, prof * 0.95, r * 0.95)
        per = [(atras, 0.0), (0.0, min(atras, prof * 0.2))]
        per += [(canto * (1 - math.cos(a)), prof - canto * (1 - math.sin(a))) for a in [math.pi / 2 * i / seg for i in range(seg + 1)]]
        an = [[(x, y, z) for x, y in poligono_redondeado(w - 2*e, h - 2*e, max(r - e, 0.0002), n)] for e, z in per]
        s.loft(mat, an, X, duro=True)

    def torno(s, mat, perfil, X=None, lados=32, estrias=None):
        """Revolución de [(r, z)] en torno a Z local. estrias=(n, hondura, z0, z1): moleteado entre esas cotas."""
        an = []
        for r, z in perfil:
            a = []
            for j in range(lados):
                f = 1.0
                if estrias and estrias[2] <= z <= estrias[3] and (j * estrias[0] / lados) % 1 >= 0.5:
                    f = 1 - estrias[1]
                t = 2 * math.pi * (j + 0.5) / lados
                a.append((max(r, 1e-5) * f * math.cos(t), max(r, 1e-5) * f * math.sin(t), z))
            an.append(a)
        s.loft(mat, an, X)

    def prisma(s, mat, poli, largo, X=None, bisel=0.001, seg=2):
        """Extruye un polígono (XY local) `largo` metros en +Z, con el contorno de las tapas biselado."""
        bm = bmesh.new()
        f = bm.faces.new([bm.verts.new((x, y, 0)) for x, y in poli])
        ex = bmesh.ops.extrude_face_region(bm, geom=[f])
        for v in ex["geom"]:
            if isinstance(v, bmesh.types.BMVert):
                v.co.z += largo
        if bisel:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bisel, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
        s.meter(mat, bm, X)

    def fin(s, angulo=33):
        for (nm, duro), (mat, bm) in s.b.items():
            ob = objeto(f"{s.n}_{nm}_{'d' if duro else 's'}", bm, mat, s.col)
            ob.data.set_sharp_from_angle(angle=math.radians(angulo))
            if duro:
                w = ob.modifiers.new("Normales", "WEIGHTED_NORMAL")
                w.mode, w.weight, w.keep_sharp = "FACE_AREA", 60, True
        return s.col


def bez(a, b, c, d, n=26):
    a, b, c, d = map(Vector, (a, b, c, d))
    return [a*(1-t)**3 + b*3*t*(1-t)**2 + c*3*t*t*(1-t) + d*t**3 for t in (i / n for i in range(n + 1))]


def largo(pts):
    return sum((Vector(b) - Vector(a)).length for a, b in zip(pts, pts[1:]))


# ------------------------------------------------------------ piezas menudas ----
def mc4(t, p, d, base=True):
    """Pareja MC4 enchufada: base de panel, macho con pestañas, tuerca moleteada y salida de cable. Mide 66 mm."""
    X = T(*p) @ hacia(d)
    if base:
        t.torno("plastico", [(0.0115, 0), (0.0115, 0.0035), (0.0108, 0.0045), (0.0082, 0.0046), (0.0082, 0.016), (0.0090, 0.0165), (0.0090, 0.0185)], X, 36)
    t.torno("plastico", [(0.0078, 0.0186), (0.0078, 0.0200), (0.0096, 0.0204), (0.0100, 0.0210), (0.0100, 0.0350), (0.0094, 0.0362), (0.0082, 0.0364), (0.0082, 0.0385)], X, 36)
    for a in (0, math.pi):
        R = X @ Matrix.Rotation(a, 4, "Z")
        t.caja("plastico", (0.0098, 0, 0.0225), (0.0032, 0.0052, 0.0170), 0.0007, 2, R)
    t.torno("plastico", [(0.0084, 0.0386), (0.0097, 0.0390), (0.0101, 0.0396), (0.0101, 0.0540), (0.0092, 0.0560), (0.0070, 0.0585), (0.0050, 0.0592), (0.0047, 0.0660), (0.0040, 0.0664)],
            X, 60, (15, 0.075, 0.0392, 0.0545))
    return X @ Vector((0, 0, 0.060))


def prensa(t, p, d, k=1.0, mat="blanco_mate"):
    """Prensaestopas: contratuerca hexagonal, cuello y tuerca domo estriada con su goma. `k` escala (1 = M20)."""
    X = T(*p) @ hacia(d) @ Matrix.Scale(k, 4)
    t.torno(mat, [(0.0128, 0), (0.0134, 0.0006), (0.0134, 0.0046), (0.0128, 0.0052)], X, 6)
    t.torno(mat, [(0.0102, 0.0050), (0.0102, 0.0078)], X, 32)
    t.torno(mat, [(0.0112, 0.0076), (0.0120, 0.0082), (0.0120, 0.0175), (0.0113, 0.0205), (0.0094, 0.0245), (0.0074, 0.0268), (0.0060, 0.0272)],
            X, 72, (18, 0.055, 0.0080, 0.0180))
    t.torno("plastico", [(0.0062, 0.0268), (0.0058, 0.0282), (0.0042, 0.0286)], X, 24)
    return X @ Vector((0, 0, 0.024))


def torx(t, p, d, r=0.0045, mat="zincado"):
    """Tornillo de cabeza cilíndrica con hueco hexagonal."""
    X = T(*p) @ hacia(d)
    t.torno(mat, [(r, 0), (r, r*0.55), (r*0.86, r*0.72), (r*0.56, r*0.72), (r*0.50, r*0.62), (r*0.48, r*0.20)], X, 24)
    t.torno("hueco", [(r*0.50, r*0.22), (r*0.01, r*0.21)], X, 6)


def racor(t, p, d, r, mat="zinc"):
    """Terminal de tubo rígido: tuerca hexagonal contra la caja y manguito de compresión."""
    X = T(*p) @ hacia(d)
    t.torno(mat, [(r*1.46, 0), (r*1.52, 0.0008), (r*1.52, 0.0072), (r*1.46, 0.008)], X, 6)
    t.torno(mat, [(r*1.20, 0.0075), (r*1.24, 0.0085), (r*1.24, 0.020), (r*1.33, 0.021), (r*1.33, 0.031), (r*1.24, 0.033), (r*1.05, 0.034)], X, 40)


def abrazadera(t, p, eje, r, fuera=(0, -1, 0), mat="zinc"):
    """Abrazadera de dos orejas con separador: abraza un tubo de radio r con eje `eje`, separado de la pared."""
    e, f = Vector(eje).normalized(), Vector(fuera)
    l = e.cross(f).normalized()
    R = Matrix((l, f, e)).transposed().to_4x4()                      # X = lateral, Y = hacia fuera, Z = eje
    X, an, ep, dy = T(*p) @ R, 0.020, 0.0016, -Vector(p).dot(f)      # dy: del eje del tubo a la pared
    ext, inn = [], []
    for i in range(17):
        a = math.pi * i / 16
        ext.append(((r + ep) * math.cos(a), (r + ep) * math.sin(a)))
        inn.append(((r + 0.0002) * math.cos(a), (r + 0.0002) * math.sin(a)))
    b = -min(r, abs(dy)) + ep if dy else -r
    oreja = r + 0.022
    poli = [(oreja, b + ep), (r + ep, b + ep)] + ext + [(-r - ep, b + ep), (-oreja, b + ep), (-oreja, b), (-r, b)] + inn[::-1] + [(r, b), (oreja, b)]
    t.prisma(mat, poli, an, X @ T(0, 0, -an / 2), bisel=0.0003, seg=1)
    if abs(dy) > r + 0.002:                                          # separador hasta la pared
        t.caja("plastico", (0, (b + dy) / 2, 0), (2 * oreja, b - dy, an + 0.002), 0.0015, 2, X)
    for sx in (-1, 1):
        torx(t, X @ Vector((sx * (r + 0.0125), b + ep, 0)), f, 0.0040)


def peine(t, puntos, eje=(0, 0, 1), r=0.0033, alto=0.0090):
    """Peine que mantiene paralelos varios cables: un anillo por cable y un puente fino entre ellos."""
    X = hacia(eje)
    for p in puntos:
        t.torno("plastico", [(r, 0), (r + 0.0020, 0.0002), (r + 0.0026, 0.0010), (r + 0.0026, alto - 0.0010), (r + 0.0020, alto - 0.0002), (r, alto)], T(*p) @ X @ T(0, 0, -alto/2), 28)
    for a, b in zip(puntos, puntos[1:]):
        d = Vector(b) - Vector(a)
        R = Matrix((d.normalized(), Vector(eje).normalized().cross(d.normalized()), Vector(eje).normalized())).transposed().to_4x4()
        t.caja("plastico", (0, 0, 0), (d.length - 2*r - 0.001, 0.0042, alto * 0.62), 0.0010, 2, T(*((Vector(a) + Vector(b)) / 2)) @ R)


# --------------------------------------------------------------- inversor ----
def _abombar(x, z, a, c, b):
    """Abombado muy leve de la tapa: b metros en el centro, nulo en el borde."""
    return b * (1 - min(1, abs(x / a)) ** 2.4) * (1 - min(1, abs(z / c)) ** 2.4)


def pildora(t, w, h, X, prof=0.0016, aro=None, mat="vidrio"):
    """Visor en píldora de vidrio negro con su junta. `aro`: material de una línea de luz perimetral."""
    g = 0.0016 if aro is None else 0.0030
    t.placa("hueco", w + 2*g, h + 2*g, 0.00025, h/2 + g - 0.0001, X, canto=0.0001, seg=1, n=18)
    if aro:
        e, k = 0.0008, 0.0014
        A = [poligono_redondeado(w + 2*(e+q), h + 2*(e+q), h/2 + e + q - 0.0001, 18) for q in (0, 0, k, k)]
        t.loft(aro, [[(x, y, z) for x, y in a] for a, z in zip(A, (0.0002, 0.0009, 0.0009, 0.0002))], X, (False, False))
    t.placa(mat, w, h, prof, h/2 - 0.0001, X, canto=0.0011, seg=4, n=18)


def inversor(nombre="c_inversor"):
    """Inversor híbrido de pared, 470 x 525 x 147 mm. Origen: centro del cuerpo sobre la pared."""
    c = biblioteca(nombre)
    t = Taller(nombre, c)
    W, H = 0.470, 0.525
    # Soporte de pared y aletas verticales, separadas del muro.
    t.caja("zinc", (0, -0.0012, 0.120), (0.300, 0.0024, 0.070), 0.0006)
    t.caja("zinc", (0, -0.0070, 0.150), (0.300, 0.0120, 0.0024), 0.0006)
    t.caja("zinc", (0, -0.0060, -0.190), (0.120, 0.0120, 0.040), 0.0015)
    n = 43
    for i in range(n):
        x = -0.205 + 0.410 * i / (n - 1)
        corte = 0.0 if abs(x) > 0.16 else 0.006
        t.caja("aleta", (x, -0.0300, 0), (0.0021, 0.0360 - corte, 0.455), 0.0006, 1)
    for sx in (-1, 1):                                               # aletas de flanco, a la vista desde el costado
        for i in range(5):
            t.caja("aleta", (sx * 0.2135, -0.0125 - 0.0074 * i, 0), (0.0170, 0.0020, 0.440), 0.0006, 1)
    # Cuerpo de fundición: brida, faldón con desmoldeo y bandeja de conexiones.
    def aro(e, r0=0.055):
        return poligono_redondeado(W - 2*e, H - 2*e, max(r0 - e, 0.004), 12)
    per = [(0.030, 0.0440), (0.022, 0.0450), (0.020, 0.0470), (0.0195, 0.0560), (0.0185, 0.0575), (0.0140, 0.0580), (0.0125, 0.0592),
           (0.0125, 0.0640), (0.0140, 0.0655), (0.0150, 0.0665), (0.0130, 0.0980), (0.0120, 0.1000), (0.0060, 0.1008), (0.0060, 0.1030)]
    t.loft("fundicion", [[(x, y, z) for x, y in aro(e)] for e, z in per], FRENTE)
    t.loft("hueco", [[(x, y, z) for x, y in aro(0.0085)] for z in (0.1025, 0.1060)], FRENTE)
    # Tapa de una pieza: canto de radio grande y frente abombado.
    per = [(0.0050, 0.1050), (0.0015, 0.1050), (0.0004, 0.1056), (0.0, 0.1068), (0.0010, 0.1270)]
    R, z1 = 0.017, 0.1445
    for i in range(1, 11):
        a = math.pi / 2 * i / 10
        per.append((0.0010 + R * 1.25 * (1 - math.cos(a)), z1 - R + R * math.sin(a)))
    an = [[(x, y, z) for x, y in aro(e)] for e, z in per]
    e0 = per[-1][0]
    for k in range(1, 15):
        f = 1 - (k / 14.0) * 0.985
        an.append([(x * f, y * f, z1 + _abombar(x * f, y * f, W/2 - e0, H/2 - e0, 0.0042)) for x, y in aro(e0)])
    t.loft("blanco", an, FRENTE)
    yf = z1 + 0.0042
    # Visor: vidrio negro, emblema encendido y tres testigos.
    V = FRENTE @ T(0, 0.012, yf - 0.0002)
    pildora(t, 0.150, 0.062, V)
    emblema(nombre + "_emblema", 0.034, 0.0004, (0, -(yf + 0.0016), 0.0065), mat_luz("C_emblema", AMBAR, 2.0, pulso=0.25), c)
    for i, x in enumerate((-0.012, 0.0, 0.012)):
        t.torno(mat_luz("C_led", AMBAR, 5.0) if i == 1 else "serigrafia", [(0.0011, 0), (0.0011, 0.0002), (0.0001, 0.0002)], V @ T(x, 0.0215, 0.0015), 16)
    # Laterales: tornillos de cierre y toma de tierra.
    for sx in (-1, 1):
        for z in (-0.17, 0.0, 0.17):
            torx(t, (sx * (W/2 - 0.0145), -0.0820, z), (sx, 0, 0), 0.0045)
    pe = (W/2 - 0.0145, -0.0700, -0.205)
    t.caja("fundicion", (pe[0] + 0.003, pe[1], pe[2]), (0.008, 0.024, 0.024), 0.0015)
    torx(t, (pe[0] + 0.007, pe[1], pe[2]), (1, 0, 0), 0.0058)
    # Conexiones, todas por abajo.
    zb, y = -H/2 + 0.0135, -0.0800
    t.caja("plastico", (-0.020, y, zb - 0.0015), (0.380, 0.034, 0.005), 0.0015)
    zc = zb - 0.004
    # Seccionador giratorio de CC.
    t.torno("plastico", [(0.0165, 0), (0.0170, 0.0006), (0.0170, 0.005), (0.0160, 0.006), (0.0130, 0.0062), (0.0126, 0.010)], T(-0.192, y, zc) @ ABAJO, 40)
    t.torno("plastico", [(0.0122, 0.0095), (0.0128, 0.0105), (0.0122, 0.0235), (0.0112, 0.0250), (0.0001, 0.0252)], T(-0.192, y, zc) @ ABAJO, 48, (12, 0.07, 0.0100, 0.0236))
    t.caja("plastico", (0, 0, 0.0270), (0.0050, 0.0230, 0.0070), 0.0012, 2, T(-0.192, y, zc) @ ABAJO)
    pto = {}
    for i, x in enumerate((-0.150, -0.122, -0.082, -0.054)):
        pto[f"fv{i}"] = mc4(t, (x, y, zc), (0, 0, -1))
    for i, x in enumerate((-0.010, 0.018)):
        pto[f"bat{i}"] = mc4(t, (x, y, zc), (0, 0, -1))
    # Módem en cápsula.
    t.torno("plastico", [(0.0150, 0), (0.0150, 0.006), (0.0135, 0.007), (0.0135, 0.011)], T(0.060, y, zc) @ ABAJO, 36)
    k = [(0.0002, 0.011), (0, 0.0115), (0, 0.080)] + [(0.0120 * (1 - math.cos(a)), 0.080 + 0.012 * math.sin(a)) for a in [math.pi/2 * i/6 for i in range(1, 7)]]
    t.loft("plastico", [[(x, q, z) for x, q in poligono_redondeado(0.030 - 2*e, 0.026 - 2*e, max(0.0125 - e, 0.0004), 8)] for e, z in k], T(0.060, y, zc) @ ABAJO)
    # Comunicación.
    X = T(0.104, y, zc) @ ABAJO
    t.torno("plastico", [(0.0150, 0), (0.0150, 0.004), (0.0118, 0.0045), (0.0118, 0.012), (0.0130, 0.0125), (0.0130, 0.026), (0.0115, 0.028)], X, 40)
    t.torno("plastico", [(0.0100, 0.0275), (0.0122, 0.0282), (0.0122, 0.0400), (0.0100, 0.0440), (0.0060, 0.0465), (0.0045, 0.0470)], X, 60, (15, 0.06, 0.0280, 0.0405))
    pto["com"] = X @ Vector((0, 0, 0.044))
    # CA: base cuadrada atornillada, cuerpo con palanca, tuerca grande y goma.
    X = T(0.162, y, zc) @ ABAJO
    t.caja("plastico", (0, 0, 0.003), (0.046, 0.044, 0.008), 0.0015, 2, X)
    for sx in (-1, 1):
        for sy in (-1, 1):
            torx(t, X @ Vector((sx * 0.0185, sy * 0.0175, 0.0068)), X.to_3x3() @ Vector((0, 0, 1)), 0.0026)
    t.torno("plastico", [(0.0190, 0.006), (0.0196, 0.007), (0.0196, 0.022), (0.0182, 0.0225), (0.0182, 0.026), (0.0204, 0.0265), (0.0208, 0.0275), (0.0208, 0.047), (0.0196, 0.0485)], X, 48)
    for sx in (-1, 1):
        t.caja("plastico", (sx * 0.0212, 0, 0.0235), (0.0036, 0.0130, 0.0330), 0.0012, 2, X)
        t.torno("plastico", [(0.0042, 0), (0.0042, 0.002), (0.0036, 0.0026), (0.0001, 0.0026)], X @ T(sx * 0.0230, 0, 0.014) @ hacia((sx, 0, 0)), 20)
    t.caja("plastico", (0, 0.0212, 0.0300), (0.030, 0.0030, 0.0120), 0.0010, 2, X)
    t.torno("plastico", [(0.0180, 0.0486), (0.0212, 0.0492), (0.0218, 0.0500), (0.0218, 0.0700), (0.0205, 0.0740), (0.0150, 0.0790), (0.0098, 0.0800)], X, 80, (20, 0.045, 0.0495, 0.0705))
    t.torno("goma", [(0.0100, 0.0795), (0.0095, 0.0880), (0.0082, 0.0885)], X, 32)
    pto["ca"] = X @ Vector((0, 0, 0.080))
    pto["pe"] = Vector((pe[0] + 0.0118, pe[1], pe[2]))
    P[nombre] = pto
    return t.fin()


# ---------------------------------------------------------------- batería ----
BAT_W, BAT_D, BAT_PIE, BAT_MOD, BAT_CTRL, BAT_R = 0.670, 0.165, 0.062, 0.360, 0.240, 0.058


def _perfil_modulo(h, R, e, lados=(1, 1, 1, 1), n=14):
    """Sección (y, z) de un módulo mirando a -Y: frente, canto superior de radio R, techo y espalda; `e` es el
    retranqueo, ponderado por lado (frente, techo, espalda, base)."""
    ef, et, ea, eb = (e * k for k in lados)
    y0, y1, z0, z1 = -BAT_D + ef, -ea, eb, h - et
    r = max(R - max(ef, et), 0.0008)
    q = 0.0008
    p = [(y1 - q, z0), (y0 + q, z0), (y0, z0 + q)]
    p += [(y0 + r - r * math.cos(a), z1 - r + r * math.sin(a)) for a in [math.pi/2 * i / n for i in range(n + 1)]]
    return p + [(y1 - q, z1), (y1, z1 - q), (y1, z0 + q)]


def bateria(nombre="c_bateria", modulos=2, lado_conexion=1):
    """Torre de baterías: base con dos patas, `modulos` de 360 mm y módulo de control con el canto superior redondeado.
    Origen: centro del apoyo, espalda en y=0. `lado_conexion`: costado (+1 derecha, -1 izquierda) con los bornes."""
    c = biblioteca(nombre)
    t = Taller(nombre, c)
    W, D = BAT_W, BAT_D
    AX = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))      # (y, z, x) -> (x, y, z)
    junta = 0.0026
    alturas = [BAT_MOD] * modulos + [BAT_CTRL]
    # Base con patas.
    pat = [(-W/2 + 0.004, 0.0), (-0.215, 0.0), (-0.180, 0.034), (0.180, 0.034), (0.215, 0.0), (W/2 - 0.004, 0.0), (W/2, 0.005), (W/2, BAT_PIE - junta), (-W/2, BAT_PIE - junta), (-W/2, 0.005)]
    t.prisma("blanco", pat, D - 0.004, T(0, -0.002, 0) @ FRENTE, 0.0014, 3)
    z = BAT_PIE
    for i, h in enumerate(alturas):
        ctrl = i == modulos
        R, hh = (BAT_R if ctrl else 0.0032), h - junta
        s = lambda e, l=(1, 1, 1, 1): _perfil_modulo(hh, R, e, l)
        lab = (1.0, 0.55 if not ctrl else 1.0, 0.45, 0.45)         # el labio del costado: ancho delante, fino en las juntas
        an = [(-W/2 + 0.003 * (1 - math.cos(a)), s(0.003 * (1 - math.sin(a)))) for a in [math.pi/2 * k / 4 for k in range(5)]]   # canto vertical de 3 mm
        izq = [(-W/2 + 0.012, s(0.0075, lab)), (-W/2 + 0.0012, s(0.0072, lab)), (-W/2, s(0.0066, lab))] + an
        der = [(-x, p) for x, p in izq[::-1]]
        t.loft("blanco", [[(y, q, x) for y, q in p] for x, p in izq + der], T(0, 0, z) @ AX, (False, False))
        # Costados: fondo oscuro y estrías verticales que siguen el canto.
        for sx in (-1, 1):
            f = s(0.0074, lab)
            t.loft("hueco", [[(y, q, sx * (W/2 - 0.0118)) for y, q in f], [(y, q, sx * (W/2 - 0.0135)) for y, q in f]], T(0, 0, z) @ AX)
            nf = 17
            for j in range(nf):
                y = -D + 0.0145 + (D - 0.0145 - 0.0095) * j / (nf - 1)
                zb = 0.0042
                zt = hh - 0.0050
                if ctrl:
                    zt = hh - 0.0092
                    r = R - 0.0085
                    dy = (-D + 0.0085 + r) - y
                    if dy > 0:
                        zt = hh - 0.0085 - r + math.sqrt(max(r*r - dy*dy, 0)) - 0.0008
                if ctrl and sx == lado_conexion and y > -0.092:
                    zb = 0.172
                if zt - zb > 0.004:
                    t.caja("aleta", (sx * (W/2 - 0.0072), y, z + (zb + zt)/2), (0.0110, 0.0026, zt - zb), 0.0006, 1)
        if not ctrl:                                                 # pernos de unión, discretos, detrás
            for sx in (-1, 1):
                t.caja("zinc", (sx * (W/2 + 0.0012), -0.012, z + hh - 0.014), (0.0024, 0.016, 0.060), 0.0005)
        z += h
    H = z - junta
    zc = H - BAT_CTRL + junta
    # Placa de bornes en el costado.
    sx = lado_conexion
    t.caja("plastico", (sx * (W/2 - 0.0075), -0.0490, zc + 0.0880), (0.0090, 0.0820, 0.1600), 0.0015)
    pto = {}
    for i, zz in enumerate((0.052, 0.084)):
        pto[f"bat{i}"] = mc4(t, (sx * (W/2 - 0.0030), -0.040, zc + zz), (sx, 0, 0))
    pto["com"] = prensa(t, (sx * (W/2 - 0.0030), -0.040, zc + 0.120), (sx, 0, 0), 0.80, "plastico")
    # Anclaje a la pared.
    for s_ in (-1, 1):
        t.caja("zinc", (s_ * 0.24, 0.0055, H - 0.030), (0.040, 0.013, 0.030), 0.0010)
    # Visor en píldora con aro de luz, emblema y nivel de carga.
    respira = mat_luz("C_respira", AMBAR, 5.0, pulso=0.72)
    V = FRENTE @ T(0, zc + 0.108, D - 0.0002)
    pildora(t, 0.150, 0.056, V, aro=respira)
    emblema(nombre + "_emblema", 0.030, 0.0004, (0, -(D + 0.0016), zc + 0.108), t.m["serigrafia"], c)
    t.torno("serigrafia", [(0.0056, 0), (0.0056, 0.0002), (0.0048, 0.0002), (0.0048, 0)], V @ T(-0.047, 0, 0.0015), 32)
    for i in range(5):
        t.placa(mat_luz("C_carga", AMBAR, 3.6, pulso=0.35) if i < 4 else "serigrafia", 0.0017, 0.0095, 0.0003, 0.0008, V @ T(0.0395 + i*0.0040, 0, 0.0014), canto=0.0001, seg=1, n=3)
    pto["alto"] = H
    P[nombre] = pto
    return t.fin()


# ------------------------------------------------------------ cajas de pared ----
def seccionador(nombre="c_seccionador"):
    """Seccionador de CC en envolvente IP65, 124 x 176 x 92 mm, con mando giratorio. Origen: centro sobre la pared."""
    c = biblioteca(nombre)
    t = Taller(nombre, c)
    w, h = 0.124, 0.176
    t.placa("blanco", w, h, 0.052, 0.009, FRENTE, canto=0.0015)
    t.placa("hueco", w - 0.005, h - 0.005, 0.0018, 0.007, FRENTE @ T(0, 0, 0.0515), canto=0.0002, seg=1)
    t.placa("blanco", w, h, 0.034, 0.009, FRENTE @ T(0, 0, 0.0534), canto=0.0050, seg=6)
    for sx in (-1, 1):
        for sy in (-1, 1):
            q = Vector((sx * (w/2 - 0.0135), -0.0868, sy * (h/2 - 0.0135)))
            t.torno("hueco", [(0.0058, 0), (0.0058, 0.0008), (0.0001, 0.0008)], T(*q) @ FRENTE, 24)
            torx(t, q + Vector((0, -0.0007, 0)), (0, -1, 0), 0.0042)
    F = FRENTE @ T(0, 0.006, 0.0872)
    t.placa("plastico", 0.066, 0.066, 0.0050, 0.008, F, canto=0.0012)
    t.torno("plastico", [(0.0262, 0.005), (0.0266, 0.0060), (0.0266, 0.0110), (0.0250, 0.0125), (0.0001, 0.0127)], F, 56)
    t.placa("plastico", 0.0150, 0.0500, 0.0175, 0.0070, F @ T(0, 0, 0.0120), canto=0.0035, seg=5)
    t.caja("serigrafia", (0, 0.0185, 0.0297), (0.0022, 0.0090, 0.0004), 0)
    for i in (-1, 1):                                               # marcas de posición, sin texto
        t.torno("serigrafia", [(0.0016, 0), (0.0016, 0.0002), (0.0001, 0.0002)], F @ T(0.0275 * (i == 1), 0.0275 * (i == -1), 0.0050), 16)
    P[nombre] = dict(arriba=Vector((0, YC, h/2)), abajo=Vector((0, YC, -h/2)))
    return t.fin()


def tablero(nombre="c_tablero"):
    """Tablero de distribución de superficie, 360 x 480 x 105 mm: tapa atornillada con dos filas de
    interruptores a la vista. Origen: centro sobre la pared."""
    c = biblioteca(nombre)
    t = Taller(nombre, c)
    w, h, d = 0.360, 0.480, 0.100
    t.placa("blanco", w, h, 0.074, 0.014, FRENTE, canto=0.0012)
    t.placa("hueco", w - 0.006, h - 0.006, 0.0020, 0.012, FRENTE @ T(0, 0, 0.0735), canto=0.0002, seg=1)
    # Tapa con dos ventanas: bandas macizas alrededor de los huecos.
    zf, ep = 0.0756, 0.0225
    vw, vh, filas = 0.262, 0.056, (0.118, -0.018)
    marco = [(0, h/2 - (h/2 - filas[0] - vh/2)/2, w, h/2 - filas[0] - vh/2),
             (0, (filas[0] - vh/2 + filas[1] + vh/2)/2, w, filas[0] - filas[1] - vh),
             (0, (-h/2 + filas[1] - vh/2)/2, w, filas[1] - vh/2 + h/2)]
    bm = bmesh.new()
    ext = poligono_redondeado(w, h, 0.014, 10)
    f = bm.faces.new([bm.verts.new((x, y, 0)) for x, y in ext])
    ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in ex["geom"]:
        if isinstance(v, bmesh.types.BMVert):
            v.co.z += ep
    tapa = objeto(nombre + "_tapa", bm, t.m["blanco"], c, suave=True)
    tapa.data.transform(FRENTE @ T(0, 0, zf))
    for i, zz in enumerate(filas):
        k = bmesh.new()
        fk = k.faces.new([k.verts.new((x, y + zz, -0.01)) for x, y in poligono_redondeado(vw, vh, 0.005, 5)])
        for v in bmesh.ops.extrude_face_region(k, geom=[fk])["geom"]:
            if isinstance(v, bmesh.types.BMVert):
                v.co.z += 0.06
        bmesh.ops.recalc_face_normals(k, faces=k.faces)
        k.transform(FRENTE @ T(0, 0, zf))
        kit.grabar(tapa, objeto("k", k, t.m["blanco"], None))
    kit.biselar(tapa, 0.0022, 4, 40)
    # Interruptores: cuerpos grises, manetas negras y el general de tres polos.
    for i, zz in enumerate(filas):
        t.caja("hueco", (0, -zf - 0.003, zz), (vw + 0.01, 0.004, vh + 0.01), 0)
        x = -vw/2 + 0.004
        polos = [3] + [1] * 11 if i == 0 else [2, 2] + [1] * 10
        for n in polos:
            a = n * 0.0180
            cx = x + a/2
            t.caja("blanco_mate", (cx, -zf - 0.0100, zz), (a - 0.0007, 0.0160, vh - 0.0050), 0.0007)
            t.caja("blanco_mate", (cx, -zf - 0.0190, zz), (a - 0.0007, 0.0060, 0.0270), 0.0009)
            t.caja("hueco", (cx, -zf - 0.0218, zz), (a - 0.0070, 0.0010, 0.0190), 0)
            t.caja("plastico", (cx, -zf - 0.0265, zz + 0.0035), (a - 0.0078, 0.0110, 0.0085), 0.0014, 3)
            x += a
    # Cierres, bisagras y emblema en relieve.
    for sx in (-1, 1):
        for sz in (-1, 1):
            torx(t, (sx * (w/2 - 0.020), -(zf + ep), sz * (h/2 - 0.020)), (0, -1, 0), 0.0050)
    emblema(nombre + "_emblema", 0.052, 0.0016, (0, -(zf + ep), -0.148), t.m["blanco_mate"], c)
    P[nombre] = dict(abajo=Vector((0, YC, -h/2)), der=Vector((w/2, YC, 0)))
    return t.fin()


def medidor(nombre="c_medidor"):
    """Medidor bidireccional de socket: caja de acero, aro de cierre, campana de vidrio y pantalla. 200 x 300 mm."""
    c = biblioteca(nombre)
    t = Taller(nombre, c)
    w, h = 0.204, 0.300
    t.placa("caja_gris", w, h, 0.086, 0.012, FRENTE, canto=0.0030, seg=4)
    t.placa("caja_gris", w - 0.022, h - 0.022, 0.0030, 0.008, FRENTE @ T(0, 0, 0.0858), canto=0.0016, seg=3)
    X = FRENTE @ T(0, 0.028, 0.0880)
    t.torno("caja_gris", [(0.0960, 0), (0.0960, 0.0020), (0.0930, 0.0060), (0.0905, 0.0080)], X, 72)
    t.torno("zincado", [(0.0900, 0.006), (0.0925, 0.0070), (0.0930, 0.0085), (0.0930, 0.0185), (0.0922, 0.0200), (0.0880, 0.0206), (0.0866, 0.0200)], X, 96)
    t.caja("zincado", (0, -0.0965, 0.0128), (0.0240, 0.0100, 0.0120), 0.0015, 2, X)
    torx(t, X @ Vector((0, -0.1010, 0.0128)), (0, 0, -1), 0.0034)
    # Campana y mecanismo.
    t.torno(mat_cristal(), [(0.0852, 0.0190), (0.0850, 0.0560), (0.0838, 0.0625), (0.0805, 0.0675), (0.0755, 0.0700), (0.0690, 0.0708), (0.0480, 0.0716), (0.0240, 0.0720), (0.0004, 0.0721)], X, 96)
    t.torno("plastico", [(0.0835, 0.0170), (0.0835, 0.0240), (0.0770, 0.0250), (0.0765, 0.0500), (0.0745, 0.0520), (0.0002, 0.0522)], X, 96)
    t.torno("caja_gris", [(0.0705, 0.0518), (0.0705, 0.0532), (0.0695, 0.0538), (0.0002, 0.0539)], X, 72)
    t.placa("plastico", 0.0880, 0.0440, 0.0040, 0.0040, X @ T(0, 0.0170, 0.0536), canto=0.0010)
    t.placa("lcd", 0.0760, 0.0310, 0.0004, 0.0015, X @ T(0, 0.0170, 0.0575), canto=0.0001, seg=1)
    for i in range(12):                                              # nivel de energía en la pantalla: barras, sin cifras
        k = 0.006 + 0.0155 * (0.5 + 0.5 * math.sin(i * 0.62 - 0.9))
        t.caja("lcd_tinta", (-0.0310 + i * 0.00564, 0.0050 + k/2, 0.0580), (0.0034, k, 0.0002), 0, 1, X)
    t.placa("serigrafia", 0.0400, 0.0011, 0.0002, 0.0005, X @ T(0, -0.0190, 0.0539), canto=0.0001, seg=1, n=2)
    for i, x in enumerate((-0.016, 0.0, 0.016)):
        t.torno(mat_luz("C_led", AMBAR, 5.0) if i == 2 else "serigrafia", [(0.0016, 0), (0.0016, 0.0004), (0.0001, 0.0005)], X @ T(x, -0.0320, 0.0539), 16)
    P[nombre] = dict(izq=Vector((-w/2, YC, 0)), abajo=Vector((0, YC, -h/2)))
    return t.fin()


def canaleta(nombre, x0, x1, z, tramos, col, juntas=()):
    """Canaleta horizontal con tapa a presión: base, tapa con junta de sombra corrida y finales. La junta deja salir la
    luz de la corriente: `tramos` = [(xa, xb, material, inicio)] en el sentido del flujo. z = centro."""
    t = Taller(nombre, col)
    H, D, zj = 0.100, 0.076, 0.0225
    g = 0.0026
    cortes = [x0] + sorted(juntas) + [x1]
    t.caja("hueco", ((x0 + x1)/2, -D/2 + 0.002, z), (x1 - x0 - 0.004, D - 0.010, H - 0.006), 0)
    for a, b in zip(cortes, cortes[1:]):
        cx, l = (a + b)/2, b - a - 0.0008
        sup, inf = H/2 - zj - g/2, H/2 + zj - g/2
        t.caja("blanco", (cx, -D/2, z + zj + g/2 + sup/2), (l, D, sup), 0.0022, 3)
        t.caja("blanco", (cx, -D/2, z + zj - g/2 - inf/2), (l, D, inf), 0.0022, 3)
    for s, x in ((-1, x0), (1, x1)):
        t.caja("blanco", (x + s * 0.0005, -D/2 - 0.0006, z), (0.020, D + 0.0024, H + 0.0024), 0.0024, 3)
    t.fin()
    for i, (a, b, mat, ini) in enumerate(tramos):
        n = max(2, int(abs(b - a) / 0.03))
        bm = bmesh.new()
        capa = bm.verts.layers.float.new("largo")
        fila = []
        for k in range(n + 1):
            x = a + (b - a) * k / n
            v = [bm.verts.new((x, -D + 0.0042, z + zj + q)) for q in (-g/2 - 0.0005, g/2 + 0.0005)]
            for q in v:
                q[capa] = ini + abs(b - a) * k / n
            fila.append(v)
        for A, B in zip(fila, fila[1:]):
            bm.faces.new((A[0], B[0], B[1], A[1]))
        objeto(f"{nombre}_luz{i}", bm, mat, col, suave=False)
    return D
