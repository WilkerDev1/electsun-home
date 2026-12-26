"""Materiales y piezas menudas para las fotos de producto. Amplía el taller de equipos.py: metros, Z arriba, el frente mira a -Y."""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

import equipos as Q
import kit
from equipos import ABAJO, FRENTE, T, Taller, hacia, mc4, prensa, torx  # noqa: F401 (se usan desde las piezas)

AQUI = os.path.dirname(os.path.abspath(__file__))
G = os.path.join(AQUI, "graficos")
AZUL_MARINO, CELESTE, SOL = (.0048, .0252, .1274), (.0307, .4735, .8632), (.9301, .3613, .0299)      # marca, en lineal


def liso(nombre, color, rug, metal=0.0, barniz=0.0, piel=0.0, escala=500, ior=1.5, cepillo=None, manchas=0.0, brillo_barniz=.06):
    """`piel`: relieve de pintura en polvo o de plástico texturado (0-1), con grano de `escala` por metro."""
    m = bpy.data.materials.get(nombre)
    if m:
        return m
    m, nt, p = kit._mat(nombre)
    I = p.inputs
    I["Base Color"].default_value, I["Roughness"].default_value, I["Metallic"].default_value = (*color, 1), rug, metal
    I["Coat Weight"].default_value, I["Coat Roughness"].default_value, I["IOR"].default_value = barniz, brillo_barniz, ior
    N, L = nt.nodes.new, nt.links.new
    co = N("ShaderNodeTexCoord")
    if piel or cepillo:
        mp, no, b = N("ShaderNodeMapping"), N("ShaderNodeTexNoise"), N("ShaderNodeBump")
        e = [escala] * 3
        if cepillo:
            e = [escala * 3] * 3
            e["XYZ".index(cepillo)] = escala * .02
        mp.inputs["Scale"].default_value, no.inputs["Scale"].default_value, no.inputs["Detail"].default_value = e, 1, 2
        b.inputs["Strength"].default_value, b.inputs["Distance"].default_value = min(1, piel or .12), .00022
        L(co.outputs["Object"], mp.inputs[0]), L(mp.outputs[0], no.inputs["Vector"]), L(no.outputs[0], b.inputs["Height"]), L(b.outputs[0], I["Normal"])
    if manchas:
        n2, r = N("ShaderNodeTexNoise"), N("ShaderNodeMapRange")
        n2.inputs["Scale"].default_value, n2.inputs["Detail"].default_value = 9, 4
        r.inputs[1].default_value, r.inputs[2].default_value, r.inputs[3].default_value, r.inputs[4].default_value = .3, .7, max(.02, rug - manchas), rug + manchas
        L(co.outputs["Object"], n2.inputs["Vector"]), L(n2.outputs[0], r.inputs[0]), L(r.outputs[0], I["Roughness"])
    return m


def imagen(f, datos=False):
    im = bpy.data.images.load(f if os.path.isabs(f) else os.path.join(G, f), check_existing=True)
    if datos:
        im.colorspace_settings.name = "Non-Color"
    return im


def emisor(nombre, grupo, fuerza, color=(1, 1, 1), apagado=(.02, .021, .024), rug=.25, foto=None, barniz=0.0):
    """Lo que se enciende. `grupo`: luz, pantalla o carga; su pasada lo pone a `fuerza` y en las demás está apagado.
    `foto`: imagen de lo que muestra (con mapa UV)."""
    m = bpy.data.materials.get(nombre)
    if m:
        return m
    m = liso(nombre, apagado, rug, barniz=barniz)
    p = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    p.inputs["Emission Color"].default_value = (*color, 1)
    p.inputs["Emission Strength"].default_value = 0
    if foto:
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image, t.interpolation = imagen(foto), "Cubic"
        m.node_tree.links.new(t.outputs[0], p.inputs["Emission Color"])
    m["grupo"], m["fuerza"] = grupo, float(fuerza)
    return m


def calcomania(nombre, foto, rug=.4, barniz=0.0, color=None, metal=0.0):
    """Impresión sobre una superficie: la opacidad de la imagen decide dónde hay tinta. Con `color`, tinta plana."""
    m = bpy.data.materials.get(nombre)
    if m:
        return m
    m = liso(nombre, color or (1, 1, 1), rug, metal, barniz)
    nt = m.node_tree
    p = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image, t.interpolation, t.extension = imagen(foto), "Cubic", "CLIP"
    if not color:
        nt.links.new(t.outputs[0], p.inputs["Base Color"])
    nt.links.new(t.outputs[1], p.inputs["Alpha"])
    return m


def vidrio(nombre="F_cristal", tinte=(.97, .98, .985), rug=.02):
    """Vidrio o acrílico fino, de una capa: transparente con reflejo de Fresnel."""
    m = bpy.data.materials.get(nombre)
    if m:
        return m
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    o, mx, tr, gl, fr = (N("ShaderNode" + t) for t in ("OutputMaterial", "MixShader", "BsdfTransparent", "BsdfAnisotropic", "Fresnel"))
    tr.inputs[0].default_value = (*tinte, 1)
    gl.inputs["Roughness"].default_value, fr.inputs["IOR"].default_value = rug, 1.5
    lp, no, mu = N("ShaderNodeLightPath"), N("ShaderNodeMath"), N("ShaderNodeMath")      # las luces lo atraviesan sin perder nada
    no.operation, mu.operation = "SUBTRACT", "MULTIPLY"
    no.inputs[0].default_value = 1
    L(lp.outputs["Is Shadow Ray"], no.inputs[1]), L(fr.outputs[0], mu.inputs[0]), L(no.outputs[0], mu.inputs[1])
    L(mu.outputs[0], mx.inputs[0]), L(tr.outputs[0], mx.inputs[1]), L(gl.outputs[0], mx.inputs[2]), L(mx.outputs[0], o.inputs[0])
    return m


def paleta():
    d = dict(
        blanco=liso("F_blanco", (.80, .80, .79), .40, piel=.16, escala=420, barniz=.10, brillo_barniz=.25),
        blanco_liso=liso("F_blanco_liso", (.80, .80, .79), .28, barniz=.3, brillo_barniz=.12),
        blanco_mate=liso("F_blanco_mate", (.70, .70, .69), .5, piel=.12, escala=600),
        gris=liso("F_gris", (.36, .37, .385), .42, piel=.2, escala=420),
        grafito=liso("F_grafito", (.030, .034, .042), .42, piel=.26, escala=420),
        negro=liso("F_negro", (.018, .019, .021), .42, piel=.22, escala=700),
        plastico=liso("F_plastico", (.024, .025, .028), .34, piel=.10, escala=900),
        goma=liso("F_goma", (.012, .012, .013), .62),
        hueco=liso("F_hueco", (.004, .004, .005), .8),
        vidrio_negro=liso("F_vidrio_negro", (.0035, .004, .006), .045, barniz=1, brillo_barniz=.02),
        aluminio=liso("F_aluminio", (.74, .75, .77), .34, 1.0, cepillo="Z", escala=300, manchas=.03),
        aluminio_x=liso("F_aluminio_x", (.74, .75, .77), .34, 1.0, cepillo="X", escala=300, manchas=.03),
        disipador=liso("F_disipador", (.50, .51, .53), .40, 1.0, manchas=.05),
        zinc=liso("F_zinc", (.52, .53, .55), .38, 1.0, manchas=.08),
        zincado=liso("F_zincado", (.66, .66, .67), .24, 1.0),
        niquel=liso("F_niquel", (.62, .60, .56), .22, 1.0),
        laton=liso("F_laton", (.75, .52, .20), .26, 1.0),
        cobre=liso("F_cobre", (.86, .37, .20), .24, 1.0, manchas=.04),
        rojo=liso("F_rojo", (.58, .016, .012), .30, barniz=.4),
        amarillo=liso("F_amarillo", (.80, .42, .012), .36, barniz=.2),
        naranja=liso("F_naranja", (.80, .15, .008), .40),
        azul=liso("F_azul", (.010, .085, .36), .34, barniz=.3),
        marino=liso("F_marino", (.0070, .0245, .088), .06, barniz=1, brillo_barniz=.02),
        verde=liso("F_verde", (.004, .060, .022), .35, barniz=.4),
        gris_claro=liso("F_gris_claro", (.55, .56, .57), .42),
        serigrafia=liso("F_serigrafia", (.28, .285, .30), .5),
        tinta_clara=liso("F_tinta_clara", (.62, .64, .67), .45),
        caja_gris=liso("F_caja_gris", (.40, .41, .425), .40, piel=.2, escala=420),
    )
    d["fundicion"] = d["gris"]
    d["aleta"] = d["disipador"]
    return d


class Foto(Taller):
    """El Taller de siempre con la paleta de las fotos, calcomanías y tapas de esquinas distintas."""

    def __init__(s, nombre, base=None):
        Taller.__init__(s, nombre, bpy.context.scene.collection, base)
        s.m = dict(s.m, **paleta())
        s.k = 0

    def suelta(s, bm, mat, X=None, solo=None, menos=None, suave=False):
        bm.transform(s.M @ (X or Q.I4))
        s.k += 1
        o = kit.objeto(f"{s.n}_{s.k}", bm, s._mat(mat), s.col, suave=suave)
        for k, v in (("solo", solo), ("menos", menos)):
            if v:
                o[k] = v
        return o

    def calco(s, mat, w, h, X, r=0.0, **kw):
        """Rectángulo con mapa UV completo, para pantallas e impresiones; `r` redondea las esquinas."""
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")
        pts = kit.poligono_redondeado(w, h, r, 8) if r else [(w/2, h/2), (-w/2, h/2), (-w/2, -h/2), (w/2, -h/2)]
        f = bm.faces.new([bm.verts.new((x, y, 0)) for x, y in pts])
        for lp, (x, y) in zip(f.loops, pts):
            lp[uv].uv = (x / w + .5, y / h + .5)
        return s.suelta(bm, mat, X, **kw)

    def tapa(s, mat, w, h, prof, rr, X=None, canto=.002, seg=6, n=12, curva=1.0, atras=.0003):
        """Como placa(), con un radio por esquina: rr = (arriba dcha., arriba izda., abajo izda., abajo dcha.). `curva` > 1 alarga el canto hacia la cara."""
        per = [(atras, 0.0), (0.0, atras)]
        per += [(canto * curva * (1 - math.cos(a)), prof - canto * (1 - math.sin(a))) for a in [math.pi / 2 * i / seg for i in range(seg + 1)]]
        s.loft(mat, [[(x, y, z) for x, y in esquinas(w, h, rr, e, n)] for e, z in per], X, duro=True)

    def arandela(s, mat, r, g, X, lados=48, sec=8):
        """Anillo de alambre: radio r, grueso g."""
        s.torno_cerrado(mat, [(r + g * math.cos(2 * math.pi * i / sec), g * math.sin(2 * math.pi * i / sec)) for i in range(sec)], X, lados)

    def torno_cerrado(s, mat, perfil, X=None, lados=48):
        bm = bmesh.new()
        V = [[bm.verts.new((r * math.cos(2 * math.pi * j / lados), r * math.sin(2 * math.pi * j / lados), z)) for j in range(lados)] for r, z in perfil]
        for a, b in zip(V, V[1:] + V[:1]):
            for j in range(lados):
                bm.faces.new((a[j], a[(j + 1) % lados], b[(j + 1) % lados], b[j]))
        s.meter(mat, bm, X, False)

    def cable(s, mat, pts, r, codo=None, lados=16, paso=.008):
        """Cable o tubo por una ruta."""
        o = kit.tubo(f"{s.n}_cable{s.k}", [s.M @ Vector(p) for p in pts], r, s._mat(mat), s.col, codo=codo, lados=lados, paso=paso)
        s.k += 1
        return o

    def emblema(s, mat, alto, X, prof=.0003, solo=None):
        o = kit.emblema(f"{s.n}_emblema", alto, prof, (0, 0, 0), s._mat(mat), s.col, plano="XY")
        o.data.transform(s.M @ X)
        if solo:
            o["solo"] = solo
        return o

    def trazos(s, mat, d, alto, X, prof):
        """Los trazos del emblema (sin sus puntos), extruidos en +Z local."""
        cu = bpy.data.curves.new("trazos", "CURVE")
        cu.dimensions, cu.fill_mode, cu.resolution_u, cu.extrude = "2D", "BOTH", 1, prof
        for tr in d["trazos"]:
            sp = cu.splines.new("POLY")
            sp.points.add(len(tr) - 1)
            sp.points.foreach_set("co", [c for x, y in tr for c in (x * alto, y * alto, 0, 1)])
            sp.use_cyclic_u = True
        cu.materials.append(s._mat(mat))
        o = bpy.data.objects.new("trazos", cu)
        s.col.objects.link(o)
        o.matrix_world = s.M @ X
        return o


def esquinas(w, h, rr, e=0.0, n=12):
    """Contorno de rectángulo con un radio por esquina, retranqueado `e`. Mismo número de puntos siempre."""
    pts = []
    for (sx, sy, a0), r in zip(((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)), rr):
        q = max(r - e, .0003)
        cx, cy = sx * (w/2 - e - q), sy * (h/2 - e - q)
        pts += [(cx + q * math.cos(math.radians(a0 + 90*i/n)), cy + q * math.sin(math.radians(a0 + 90*i/n))) for i in range(n + 1)]
    return pts


def ventilador(t, X, r, alambres=5, aspas=9, marco=True):
    """Ventilador con su rejilla de alambre, mirando a +Z local."""
    t.torno("hueco", [(r, -.018), (r, .0006)], X, 56)
    t.torno("hueco", [(r, -.018), (.0001, -.018)], X, 56)
    t.torno("plastico", [(r * .34, -.016), (r * .34, -.004), (r * .30, -.003), (.0001, -.003)], X, 40)
    for i in range(aspas):
        R = X @ Matrix.Rotation(2 * math.pi * i / aspas, 4, "Z") @ T(r * .64, 0, -.009) @ Matrix.Rotation(math.radians(32), 4, "X")
        t.caja("plastico", (0, 0, 0), (r * .60, r * .40, .0012), .0004, 1, R)
    if marco:
        t.torno("negro", [(r, -.001), (r, .0022), (r * 1.03, .0030), (r * 1.09, .0030), (r * 1.11, .0020), (r * 1.11, 0)], X, 64)
    for i in range(alambres):
        t.arandela("zincado", r * (.18 + .82 * i / (alambres - 1)) - .001, .00085, X @ T(0, 0, .0038), 56, 6)
    for a in (45, 135):
        t.caja("zincado", (0, 0, .0028), (2.16 * r, .0018, .0014), .0004, 1, X @ Matrix.Rotation(math.radians(a), 4, "Z"))


def mando(t, X, r=.021, placa=True, mat="rojo"):
    """Seccionador giratorio: placa amarilla, base negra y maneta."""
    if placa:
        t.placa("amarillo", r * 3.2, r * 3.2, .0016, .004, X, canto=.0004)
    t.torno("plastico", [(r * 1.25, .001), (r * 1.25, .008), (r * 1.18, .010), (r * .9, .0105)], X, 56)
    t.torno(mat, [(r, .0100), (r * 1.02, .0112), (r * 1.02, .0150), (r * .95, .0168), (.0001, .0170)], X, 56)
    t.placa(mat, r * .62, r * 2.0, .016, r * .26, X @ Matrix.Rotation(math.radians(0), 4, "Z") @ T(0, 0, .0150), canto=.003, seg=5)
    t.caja("tinta_clara", (0, r * .72, .0312), (.0018, r * .42, .0004), 0, 1, X)


def rejilla(t, X, w, h, n, mat="grafito", inclinada=28, ancho=.62):
    """Persiana: hueco oscuro con lamas inclinadas, mirando a +Z local."""
    t.caja("hueco", (0, 0, -.006), (w, h, .002), 0, 1, X)
    p = h / n
    for i in range(n):
        t.caja(mat, (0, 0, 0), (w, p * ancho, .0016), .0005, 2, X @ T(0, -h/2 + p * (i + .5), -.0005) @ Matrix.Rotation(math.radians(inclinada), 4, "X"))


def conector_bateria(t, p, mat="naranja", k=1.0):
    """Borne grande de batería, hacia abajo: base, cuello moleteado y funda."""
    X = T(*p) @ ABAJO @ Matrix.Scale(k, 4)
    t.torno("plastico", [(.0185, 0), (.0190, .0008), (.0190, .006), (.0165, .0068), (.0165, .010)], X, 48)
    t.torno(mat, [(.0172, .0098), (.0180, .0106), (.0180, .030), (.0166, .0322), (.0120, .0330)], X, 72, (18, .05, .0106, .0301))
    t.torno("goma", [(.0118, .0325), (.0112, .043), (.0090, .044), (.0001, .0441)], X, 32)
    return X @ Vector((0, 0, .044))


def rj45(t, X):
    t.placa("negro", .0160, .0145, .0012, .0010, X, canto=.0004)
    t.caja("hueco", (0, 0, .0010), (.0118, .0085, .0010), 0, 1, X)
    t.caja("laton", (0, .0030, .0013), (.0080, .0016, .0004), 0, 1, X)
