"""Fotos ficticias del informe de la demostración: primeros planos del modelo de la casa, con «antes» y «después».
No guarda el .blend. Desde apps/app, con un solo Blender a la vez:

  ~/render/opt/blender/blender -b <material>/3d/edificios/casa.blend -t 10 -P herramientas/fotos-demo.py -- \
    "$PWD/assets/demo" 640 32 paneles-antes,paneles-despues,suciedad,inversor-antes,equipos-despues,tablero-antes,pantalla,bateria
"""
import bpy, math, random, sys, mathutils
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
salida, lado, muestras, cuales = args[0], int(args[1]), int(args[2]), args[3].split(',')
ORIGEN = bpy.data.filepath

# nombre: (cámara, mira, lente, estado, sol, giro en mano)
TOMAS = {
    'paneles-antes':   ((-5.9, -4.6, 5.7), (-2.7, -1.5, 3.85), 40, 'sucio', 'sol2', 0.0),
    'paneles-despues': ((-5.8, -4.7, 5.6), (-2.7, -1.5, 3.85), 40, None, 'sol2', 0.012),
    'suciedad':        ((-0.55, -3.55, 4.75), (0.15, -2.35, 3.75), 55, 'sucio', 'sol2', -0.03),
    'inversor-antes':  ((1.85, -4.35, 2.35), (2.47, -3.05, 2.14), 45, 'sucio', 'sol2', -0.035),
    'tablero-antes':   ((4.5, -4.2, 2.35), (3.98, -3.05, 2.12), 50, 'sucio', 'sol2', 0.03),
    'pantalla':        ((2.22, -4.02, 2.12), (2.46, -3.08, 2.21), 46, None, 'sol2', 0.01),
    'bateria':         ((1.3, -5.0, 1.45), (2.47, -3.12, 0.84), 44, None, 'sol2', 0.008),
    'equipos-despues': ((1.9, -4.4, 2.33), (2.47, -3.05, 2.12), 43, None, 'sol2', 0.012),
}

def preparar(sol):
    sc = bpy.context.scene
    for o in sc.objects:
        if o.type == 'LIGHT':
            o.hide_render = o.name != sol
    w = sc.world
    w.use_nodes = True
    fondo = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    fondo.inputs['Color'].default_value = (0.52, 0.66, 0.86, 1)
    fondo.inputs['Strength'].default_value = 0.85
    r = sc.render
    r.resolution_x = r.resolution_y = lado
    r.resolution_percentage = 100
    r.film_transparent = False
    r.image_settings.file_format = 'WEBP'
    r.image_settings.color_mode = 'RGB'
    r.image_settings.quality = 80
    r.use_persistent_data = False
    c = sc.cycles
    c.samples, c.use_denoising, c.device = muestras, True, 'CPU'
    sc.view_settings.exposure = 0.0

def ensuciar(nombre, color, fuerza, escala):
    """Mezcla polvo sobre un material, con manchas que cambian según el sitio."""
    m = bpy.data.materials.get(nombre)
    if not m or not m.use_nodes: return
    t = m.node_tree
    sal = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output)
    antes = sal.inputs['Surface'].links[0].from_socket
    geo = t.nodes.new('ShaderNodeNewGeometry')
    ruido = t.nodes.new('ShaderNodeTexNoise')
    ruido.inputs['Scale'].default_value = escala
    ruido.inputs['Detail'].default_value = 9
    ruido.inputs['Roughness'].default_value = 0.72
    t.links.new(geo.outputs['Position'], ruido.inputs['Vector'])
    rampa = t.nodes.new('ShaderNodeMapRange')
    rampa.inputs['From Min'].default_value, rampa.inputs['From Max'].default_value = 0.38, 0.68
    rampa.inputs['To Min'].default_value, rampa.inputs['To Max'].default_value = fuerza * 0.25, fuerza
    t.links.new(ruido.outputs['Fac'], rampa.inputs['Value'])
    polvo = t.nodes.new('ShaderNodeBsdfDiffuse')
    polvo.inputs['Color'].default_value = (*color, 1)
    mezcla = t.nodes.new('ShaderNodeMixShader')
    t.links.new(rampa.outputs['Result'], mezcla.inputs['Fac'])
    t.links.new(antes, mezcla.inputs[1])
    t.links.new(polvo.outputs['BSDF'], mezcla.inputs[2])
    t.links.new(mezcla.outputs['Shader'], sal.inputs['Surface'])

def material(nombre, color, rugoso=0.6):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rugoso
    return m

def moteado(nombre, claro, oscuro, escala, tapa=0.9):
    """Material de dos tonos, un poco translúcido, para que una mancha no parezca un recorte de papel."""
    m = material(nombre, claro, 0.55)
    t = m.node_tree
    b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    geo = t.nodes.new('ShaderNodeNewGeometry')
    ruido = t.nodes.new('ShaderNodeTexNoise')
    ruido.inputs['Scale'].default_value, ruido.inputs['Detail'].default_value = escala, 6
    t.links.new(geo.outputs['Position'], ruido.inputs['Vector'])
    rampa = t.nodes.new('ShaderNodeValToRGB')
    rampa.color_ramp.elements[0].position, rampa.color_ramp.elements[1].position = 0.40, 0.60
    rampa.color_ramp.elements[0].color, rampa.color_ramp.elements[1].color = (*oscuro, 1), (*claro, 1)
    t.links.new(ruido.outputs['Fac'], rampa.inputs['Fac'])
    t.links.new(rampa.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Alpha'].default_value = tapa
    return m

def sobre(x, y, alto=8.0):
    dg = bpy.context.evaluated_depsgraph_get()
    ok, punto, normal, *_ = bpy.context.scene.ray_cast(dg, Vector((x, y, alto)), Vector((0, 0, -1)))
    return (punto, normal) if ok else (None, None)

def mancha(x, y, radio, mat, azar):
    punto, normal = sobre(x, y)
    if punto is None: return
    n = 48
    q = normal.to_track_quat('Z', 'Y')
    f1, f2 = azar.uniform(0, 6.3), azar.uniform(0, 6.3)
    # Borde irregular y algo chorreado hacia la parte baja del panel.
    borde = lambda a: radio * (0.8 + 0.22 * math.sin(3 * a + f1) + 0.14 * math.sin(7 * a + f2) + azar.uniform(-0.09, 0.09)) * (1 + 0.55 * max(0, -math.sin(a)) ** 3)
    verts = [Vector((0, 0, 0))] + [Vector((math.cos(a) * r, math.sin(a) * r, 0)) for a, r in ((a, borde(a)) for a in (2 * math.pi * i / n for i in range(n)))]
    caras = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    malla = bpy.data.meshes.new('mancha'); malla.from_pydata(verts, [], caras); malla.materials.append(mat)
    o = bpy.data.objects.new('mancha', malla)
    o.location = punto + normal * 0.004
    o.rotation_euler = q.to_euler()
    bpy.context.scene.collection.objects.link(o)

def cable(puntos, mat, grosor):
    c = bpy.data.curves.new('cable', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = grosor; c.use_fill_caps = True
    s = c.splines.new('BEZIER'); s.bezier_points.add(len(puntos) - 1)
    for p, q in zip(s.bezier_points, puntos):
        p.co = q; p.handle_left_type = p.handle_right_type = 'AUTO'
    c.materials.append(mat)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new('cable', c))

def sucio(toma):
    azar = random.Random(7)
    ensuciar('E_celda', (0.30, 0.23, 0.15), 0.48, 2.3)
    ensuciar('E_grafito', (0.28, 0.21, 0.13), 0.5, 5.0)
    ensuciar('C_blanco', (0.19, 0.14, 0.085), 0.45, 9.0)
    blanco = moteado('excremento', (0.60, 0.58, 0.50), (0.27, 0.25, 0.19), 55.0, 0.93)
    oscuro = moteado('excremento_centro', (0.16, 0.13, 0.08), (0.04, 0.035, 0.02), 90.0, 0.95)
    hoja = material('hoja_seca', (0.17, 0.085, 0.025), 0.8)
    if toma.startswith('paneles'):
        for _ in range(46):
            x, y = azar.uniform(-4.6, -0.6), azar.uniform(-3.1, 0.3)
            mancha(x, y, azar.uniform(0.014, 0.05), blanco, azar)
        for x, y in [(-3.6, -2.2), (-2.3, -1.4), (-3.1, -0.4), (-1.5, -2.7)]:
            mancha(x, y, 0.085, hoja, azar)
    if toma == 'suciedad':
        for x, y, r in [(0.12, -2.32, 0.085), (0.34, -2.12, 0.04), (-0.12, -2.55, 0.032), (0.30, -2.52, 0.022), (-0.05, -2.08, 0.018)]:
            mancha(x, y, r, blanco, azar)
            mancha(x + r * 0.15, y - r * 0.1, r * 0.34, oscuro, azar)
            for _ in range(5):
                mancha(x + azar.uniform(-1.9, 1.9) * r, y + azar.uniform(-2.4, 1.2) * r, r * azar.uniform(0.07, 0.18), blanco, azar)
    rojo = material('cable_rojo', (0.30, 0.012, 0.008), 0.4)
    negro = material('cable_negro', (0.012, 0.012, 0.012), 0.45)
    cobre = material('punta', (0.55, 0.25, 0.09), 0.3)
    if toma == 'inversor-antes':
        for mat, pts in [
            (rojo, [(2.38, -3.07, 2.02), (2.30, -3.16, 1.82), (2.16, -3.20, 1.74), (2.08, -3.17, 1.86)]),
            (negro, [(2.48, -3.07, 2.02), (2.52, -3.20, 1.76), (2.70, -3.22, 1.66), (2.84, -3.14, 1.80), (2.90, -3.07, 1.92)]),
            (negro, [(2.55, -3.07, 2.02), (2.63, -3.17, 1.90), (2.66, -3.16, 1.74), (2.60, -3.16, 1.58)]),
        ]:
            cable(pts, mat, 0.011)
        cable([(2.08, -3.17, 1.86), (2.07, -3.165, 1.90)], cobre, 0.007)
    if toma == 'tablero-antes':
        tapa = bpy.data.objects.get('c_tablero_tapa')
        if tapa:
            tapa.rotation_mode = 'XYZ'
            tapa.rotation_euler.y += math.radians(13)
            tapa.location.x += 0.035; tapa.location.z -= 0.055; tapa.location.y -= 0.02
        for mat, pts in [
            (rojo, [(3.90, -3.05, 1.97), (3.84, -3.15, 1.82), (3.90, -3.18, 1.72), (4.02, -3.13, 1.76)]),
            (negro, [(4.04, -3.05, 1.97), (4.12, -3.14, 1.84), (4.13, -3.13, 1.64)]),
        ]:
            cable(pts, mat, 0.009)

for nombre in cuales:
    bpy.ops.wm.open_mainfile(filepath=ORIGEN)
    pos, mira, lente, estado, sol, giro = TOMAS[nombre]
    preparar(sol)
    sc = bpy.context.scene
    bpy.context.view_layer.update()
    if estado == 'sucio': sucio(nombre)
    cam = bpy.data.cameras.new('foto'); cam.lens = lente; cam.sensor_width = 36
    cam.dof.use_dof = True; cam.dof.focus_distance = (Vector(mira) - Vector(pos)).length; cam.dof.aperture_fstop = 2.8
    o = bpy.data.objects.new('foto', cam); sc.collection.objects.link(o)
    o.location = pos
    q = (Vector(mira) - Vector(pos)).to_track_quat('-Z', 'Y')
    o.rotation_euler = (q @ mathutils.Quaternion((0, 0, 1), giro)).to_euler()
    sc.camera = o
    sc.render.filepath = f'{salida}/{nombre}.webp'
    bpy.ops.render.render(write_still=True)
    print('LISTA', nombre)
